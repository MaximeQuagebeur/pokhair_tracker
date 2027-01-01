'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ANNOTATIONS_EVENT, db, ingestFile } from '@/lib/db';
import {
  cloudNeedsFullPush,
  getAccessKey,
  isCloudWeb,
  isOffline,
  pullFromCloud,
  pushAllToCloud,
  pushChanges,
  saveOffline,
  syncAnnotations,
} from '@/lib/cloud/client';
import type { Room } from '@/lib/poker/types';
import type { CloudStatus } from '@/types/pokhair';

const ROOMS: Room[] = ['winamax', 'betclic'];
const FOLDER_KEYS: Record<Room, string> = { winamax: 'pokhair.folder', betclic: 'pokhair.folder.betclic' };
const NO_FOLDERS: Record<Room, string | null> = { winamax: null, betclic: null };

export type SyncStatus = 'no-folder' | 'idle' | 'syncing' | 'error';

interface SyncState {
  isDesktop: boolean;
  /** PWA served by Vercel: data comes from Turso. */
  isCloudWeb: boolean;
  /** History folder of each room (null = not configured). */
  folders: Record<Room, string | null>;
  status: SyncStatus;
  progress: { done: number; total: number };
  lastSync: Date | null;
  error: string | null;
  /** Desktop only: Turso connection (null until loaded). */
  cloud: CloudStatus | null;
  cloudError: string | null;
  /** Nothing is exchanged with the cloud: see `isOffline`. */
  offline: boolean;
  setOffline: (offline: boolean) => void;
  chooseFolder: (room?: Room) => Promise<void>;
  resync: (full?: boolean) => Promise<void>;
  refreshCloud: () => Promise<void>;
  pushAll: () => Promise<void>;
  pullCloud: () => Promise<void>;
}

const SyncContext = createContext<SyncState | null>(null);

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used within SyncProvider');
  return ctx;
}

const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0));
const RECENT_MS = 24 * 60 * 60 * 1000;
/** Notes / tags edits are pushed once typing pauses. */
const ANNOTATION_PUSH_DELAY_MS = 1000;
const savedFolders = () =>
  Object.fromEntries(ROOMS.map((room) => [room, localStorage.getItem(FOLDER_KEYS[room])])) as Record<Room, string | null>;

export function SyncProvider({ children }: { children: ReactNode }) {
  const [isDesktop, setIsDesktop] = useState(false);
  const [cloudWeb, setCloudWeb] = useState(false);
  const [folders, setFolders] = useState(NO_FOLDERS);
  const [status, setStatus] = useState<SyncStatus>('no-folder');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloud, setCloud] = useState<CloudStatus | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [offline, setOfflineState] = useState(false);
  const running = useRef(false);
  const pending = useRef(false);
  const cloudOn = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const importRoom = useRef<Room>('winamax');

  /** Cloud failures never block the local sync: they are reported separately. */
  const pushSafely = useCallback(async (push: () => Promise<void>) => {
    if (!cloudOn.current) return;
    try {
      await push();
      setCloudError(null);
    } catch (err) {
      // Turned off on purpose during the transfer: not a failure.
      setCloudError(isOffline() ? null : (err as Error).message);
    }
  }, []);

  /** Desktop: exchanges notes / tags with the other devices. */
  const syncNotes = useCallback(() => pushSafely(() => syncAnnotations()), [pushSafely]);

  /** Incremental import of every configured room folder. */
  const syncFolders = useCallback(async (full = false, rereadRecent = false) => {
    const api = window.pokhair;
    if (!api) return;
    if (running.current) {
      pending.current = true;
      return;
    }
    running.current = true;
    setStatus('syncing');
    setError(null);
    try {
      do {
        pending.current = false;
        if (cloudNeedsFullPush()) await pushSafely(() => pushAllToCloud());
        const dirs = Object.entries(savedFolders()).filter((e): e is [Room, string] => !!e[1]);
        if (full) await db.files.clear();
        const files = (await Promise.all(dirs.map(([room, dir]) => api.openFolder(dir, room)))).flat();
        const known = new Map((await db.files.toArray()).map((f) => [f.path, f]));
        const changed = files.filter((f) => {
          const k = known.get(f.path);
          // Files of active tables may report stale metadata on Windows: a manual refresh re-reads them anyway.
          if (rereadRecent && Date.now() - f.mtimeMs < RECENT_MS) return true;
          return !k || k.size !== f.size || k.mtimeMs !== f.mtimeMs;
        });
        setProgress({ done: 0, total: changed.length });
        for (let i = 0; i < changed.length; i++) {
          const changes = await ingestFile(changed[i], await api.readFile(changed[i].path));
          await pushSafely(() => pushChanges(changes));
          setProgress({ done: i + 1, total: changed.length });
          await yieldToUi();
        }
        full = false;
        rereadRecent = false;
        // Inside the loop: a folder change notified meanwhile triggers another pass.
        await syncNotes();
      } while (pending.current);
      setLastSync(new Date());
      setStatus('idle');
    } catch (err) {
      setError((err as Error).message);
      setStatus('error');
    } finally {
      running.current = false;
    }
  }, [pushSafely, syncNotes]);

  /** PWA: incremental download from Turso through /api/cloud. */
  const pullCloud = useCallback(async () => {
    if (running.current || isOffline() || !getAccessKey()) return;
    running.current = true;
    setStatus('syncing');
    setError(null);
    setProgress({ done: 0, total: 0 });
    try {
      await pullFromCloud((hands) => setProgress({ done: hands, total: 0 }));
      await syncAnnotations();
      setLastSync(new Date());
      setStatus('idle');
    } catch (err) {
      if (isOffline()) return setStatus('idle');
      setError((err as Error).message);
      setStatus('error');
    } finally {
      running.current = false;
    }
  }, []);

  const refreshCloud = useCallback(async () => {
    const api = window.pokhair;
    if (!api) return;
    const next = await api.cloudStatus();
    cloudOn.current = next.configured;
    setCloud(next);
  }, []);

  const pushAll = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setStatus('syncing');
    try {
      await pushSafely(() => pushAllToCloud((done, total) => setProgress({ done, total })));
    } finally {
      running.current = false;
      setStatus('idle');
    }
  }, [pushSafely]);

  /** Browser fallback (no Electron): one-shot import through a directory picker. */
  const importBrowserFiles = useCallback(async (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => f.name.toLowerCase().endsWith('.txt'));
    if (!files.length) return;
    setStatus('syncing');
    setError(null);
    setFolders((prev) => ({ ...prev, [importRoom.current]: files[0].webkitRelativePath.split('/')[0] || 'Import navigateur' }));
    try {
      setProgress({ done: 0, total: files.length });
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        await ingestFile({ path: f.webkitRelativePath || f.name, size: f.size, mtimeMs: f.lastModified }, await f.text());
        setProgress({ done: i + 1, total: files.length });
        await yieldToUi();
      }
      setLastSync(new Date());
      setStatus('idle');
    } catch (err) {
      setError((err as Error).message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const api = window.pokhair;
    setOfflineState(isOffline());
    setIsDesktop(!!api);
    if (isCloudWeb()) {
      setCloudWeb(true);
      void pullCloud();
      // Home-screen apps are resumed rather than reloaded: refresh when brought back to the foreground.
      const onVisible = () => document.visibilityState === 'visible' && void pullCloud();
      document.addEventListener('visibilitychange', onVisible);
      return () => document.removeEventListener('visibilitychange', onVisible);
    }
    if (!api) return;
    const saved = savedFolders();
    const hasFolder = ROOMS.some((room) => saved[room]);
    void refreshCloud().finally(() => {
      if (hasFolder) void syncFolders();
      else void syncNotes();
    });
    setFolders(saved);
    return api.onFolderChanged(() => void syncFolders());
  }, [syncFolders, syncNotes, pullCloud, refreshCloud]);

  // Note / tag edits reach the other devices without waiting for the next sync.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onEdit = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (window.pokhair) void syncNotes();
        // Offline: the edits stay flagged and are pushed by the next pull.
        else if (isCloudWeb() && getAccessKey()) syncAnnotations().catch(() => undefined);
      }, ANNOTATION_PUSH_DELAY_MS);
    };
    window.addEventListener(ANNOTATIONS_EVENT, onEdit);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(ANNOTATIONS_EVENT, onEdit);
    };
  }, [syncNotes]);

  const setOffline = useCallback(
    (next: boolean) => {
      saveOffline(next);
      setOfflineState(next);
      setCloudError(null);
      if (next) return;
      // Back online: what changed meanwhile is exchanged at once.
      if (isCloudWeb()) void pullCloud();
      else if (Object.values(savedFolders()).some(Boolean)) void syncFolders();
      else void syncNotes();
    },
    [pullCloud, syncFolders, syncNotes],
  );

  const chooseFolder = useCallback(
    async (room: Room = 'winamax') => {
      const api = window.pokhair;
      if (!api) {
        importRoom.current = room;
        fileInput.current?.click();
        return;
      }
      const dir = await api.selectFolder(room);
      if (!dir) return;
      localStorage.setItem(FOLDER_KEYS[room], dir);
      setFolders((prev) => ({ ...prev, [room]: dir }));
      await syncFolders();
    },
    [syncFolders],
  );

  const resync = useCallback(
    async (full = false) => {
      if (window.pokhair) await syncFolders(full, true);
    },
    [syncFolders],
  );

  return (
    <SyncContext.Provider
      value={{
        isDesktop,
        isCloudWeb: cloudWeb,
        folders,
        status,
        progress,
        lastSync,
        error,
        cloud,
        cloudError,
        offline,
        setOffline,
        chooseFolder,
        resync,
        refreshCloud,
        pushAll,
        pullCloud,
      }}
    >
      {children}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          void importBrowserFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </SyncContext.Provider>
  );
}

import { ANNOTATION_KINDS, type AnnotationKind, type AnnotationPayload } from '@/lib/annotations';
import { db, localAnnotations, markAnnotationsPushed, mergeAnnotations } from '@/lib/db';
import type { HandRecord, HandText, TournamentRecord } from '@/lib/poker/types';
import type { CloudCursor, CloudPage } from '@/types/pokhair';

/** Browser side of the cloud sync: the desktop pushes through Electron, the PWA pulls through /api/cloud. */

const ACCESS_KEY = 'pokhair.cloudKey';
const CURSOR_KEY = (kind: string) => `pokhair.cloudCursor.${kind}`;
const DIRTY_KEY = 'pokhair.cloudDirty';
const OFFLINE_KEY = 'pokhair.offline';
const PUSH_CHUNK = 500;
const ANNOTATION_POST_CHUNK = 200;
/** A lab carries its ranges: smaller batches stay under the request size limit. */
const LAB_POST_CHUNK = 20;

export interface CloudPayload {
  hands: HandRecord[];
  texts: HandText[];
  tournaments: TournamentRecord[];
}

/** Web build deployed on Vercel (not the Electron app). */
export const isCloudWeb = () => process.env.NEXT_PUBLIC_CLOUD === '1' && typeof window !== 'undefined' && !window.pokhair;

/**
 * Offline mode, chosen in the settings on this device: nothing is sent to the cloud nor read from it. Checked before
 * every request, so that turning it on also stops a transfer under way.
 */
export const isOffline = () => localStorage.getItem(OFFLINE_KEY) === '1';
export function saveOffline(offline: boolean) {
  if (offline) localStorage.setItem(OFFLINE_KEY, '1');
  else localStorage.removeItem(OFFLINE_KEY);
}
function assertOnline() {
  if (isOffline()) throw new Error('Mode hors ligne activé : désactivez-le dans les réglages.');
}

export const getAccessKey = () => localStorage.getItem(ACCESS_KEY);
export const setAccessKey = (key: string) => localStorage.setItem(ACCESS_KEY, key.trim());

export function resetCloudCursors() {
  localStorage.removeItem(CURSOR_KEY('hands'));
  localStorage.removeItem(CURSOR_KEY('tournaments'));
}

async function api<T>(params: Record<string, string>, body?: unknown): Promise<T> {
  assertOnline();
  const key = getAccessKey();
  if (!key) throw new Error('Clé d’accès manquante : renseignez-la dans les réglages.');
  const post = body !== undefined;
  const res = await fetch(`/api/cloud/?${new URLSearchParams(params)}`, {
    method: post ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, ...(post ? { 'Content-Type': 'application/json' } : {}) },
    body: post ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error ?? `Erreur ${res.status}`);
  return payload as T;
}

const readCursor = (kind: string): CloudCursor => JSON.parse(localStorage.getItem(CURSOR_KEY(kind)) ?? '{"stamp":0,"id":""}');

/** Downloads every record changed since the last pull into IndexedDB. Returns the number of hands received. */
export async function pullFromCloud(onProgress?: (hands: number) => void): Promise<number> {
  let received = 0;
  for (const kind of ['tournaments', 'hands'] as const) {
    let cursor = readCursor(kind);
    for (;;) {
      const page = await api<CloudPage<HandRecord | TournamentRecord>>({ kind, stamp: String(cursor.stamp), id: cursor.id });
      if (kind === 'hands') {
        await db.hands.bulkPut(page.rows as HandRecord[]);
        received += page.rows.length;
        onProgress?.(received);
      } else {
        await db.tournaments.bulkPut(page.rows as TournamentRecord[]);
      }
      cursor = page.cursor;
      localStorage.setItem(CURSOR_KEY(kind), JSON.stringify(cursor));
      if (page.done) break;
    }
  }
  return received;
}

/** Raw hand history for the replayer, fetched on demand to keep the phone storage small. */
export async function fetchHandText(id: string): Promise<HandText | null> {
  try {
    const text = await api<HandText>({ kind: 'text', id });
    await db.handTexts.put(text);
    return text;
  } catch {
    return null;
  }
}

/** Raw hand histories in bulk (copy of a filtered selection); not cached locally. */
export async function fetchHandTexts(ids: string[]): Promise<HandText[]> {
  const result: HandText[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    result.push(...(await api<HandText[]>({ kind: 'texts', ids: ids.slice(i, i + 100).join(',') })));
  }
  return result;
}

/** Desktop: every write to the cloud goes through here. */
async function pushFromDesktop(payload: CloudPayload & Partial<AnnotationPayload>) {
  assertOnline();
  await window.pokhair!.pushToCloud(payload);
}

/** Desktop: pushes changed records; on failure or offline, flags a full re-upload for the next sync. */
export async function pushChanges(payload: CloudPayload) {
  const api = window.pokhair;
  if (!api || (!payload.hands.length && !payload.texts.length && !payload.tournaments.length)) return;
  if (isOffline()) return localStorage.setItem(DIRTY_KEY, '1');
  try {
    await pushFromDesktop(payload);
  } catch (err) {
    localStorage.setItem(DIRTY_KEY, '1');
    throw err;
  }
}

export const cloudNeedsFullPush = () => localStorage.getItem(DIRTY_KEY) === '1';

/** Desktop: re-uploads the whole local database (first connection, or after a failed push). */
export async function pushAllToCloud(onProgress?: (done: number, total: number) => void) {
  const api = window.pokhair;
  if (!api || isOffline()) return;
  // Until the end: an upload cut short (error, offline mode, closed window) starts again at the next sync.
  localStorage.setItem(DIRTY_KEY, '1');
  const total = await db.hands.count();
  await pushFromDesktop({ hands: [], texts: [], tournaments: await db.tournaments.toArray(), ...(await localAnnotations(true)) });
  // The cloud may be a new database: pull every note / tag again.
  for (const kind of ANNOTATION_KINDS) localStorage.removeItem(CURSOR_KEY(kind));
  let lastId = '';
  let done = 0;
  for (;;) {
    const hands = await db.hands.where(':id').above(lastId).limit(PUSH_CHUNK).toArray();
    if (!hands.length) break;
    const texts = (await db.handTexts.bulkGet(hands.map((h) => h.id))).filter((t): t is HandText => !!t);
    await pushFromDesktop({ hands, texts, tournaments: [] });
    lastId = hands[hands.length - 1].id;
    done += hands.length;
    onProgress?.(done, total);
  }
  localStorage.removeItem(DIRTY_KEY);
}

async function pushAnnotations(pending: AnnotationPayload) {
  const desktop = window.pokhair;
  if (desktop) {
    await pushFromDesktop({ hands: [], texts: [], tournaments: [], ...pending });
    return;
  }
  for (const kind of ANNOTATION_KINDS) {
    const rows = pending[kind];
    const chunk = kind === 'labs' ? LAB_POST_CHUNK : ANNOTATION_POST_CHUNK;
    for (let i = 0; i < rows.length; i += chunk) {
      await api({ kind }, { rows: rows.slice(i, i + chunk) });
    }
  }
}

function fetchAnnotationChanges(kind: AnnotationKind, cursor: CloudCursor): Promise<CloudPage<unknown>> {
  const desktop = window.pokhair;
  assertOnline();
  return desktop
    ? desktop.cloudChanges(kind, cursor)
    : api<CloudPage<unknown>>({ kind, stamp: String(cursor.stamp), id: cursor.id });
}

async function runAnnotationSync() {
  // Offline, the edits stay flagged: they leave with the next sync.
  if (isOffline() || (window.pokhair && !(await window.pokhair.cloudStatus()).configured)) return;
  const pending = await localAnnotations();
  if (ANNOTATION_KINDS.some((kind) => pending[kind].length)) {
    await pushAnnotations(pending);
    await markAnnotationsPushed(pending);
  }
  for (const kind of ANNOTATION_KINDS) {
    let cursor = readCursor(kind);
    for (;;) {
      const page = await fetchAnnotationChanges(kind, cursor);
      await mergeAnnotations(kind, page.rows);
      cursor = page.cursor;
      localStorage.setItem(CURSOR_KEY(kind), JSON.stringify(cursor));
      if (page.done) break;
    }
  }
}

let annotationSync: Promise<void> | null = null;
let annotationSyncAgain = false;

/**
 * Pushes the local note / tag edits, then pulls the other devices' ones (the most recent edit wins).
 * Calls made while a sync runs are coalesced into one more run.
 */
export function syncAnnotations(): Promise<void> {
  if (annotationSync) {
    annotationSyncAgain = true;
    return annotationSync;
  }
  annotationSync = (async () => {
    try {
      do {
        annotationSyncAgain = false;
        await runAnnotationSync();
      } while (annotationSyncAgain);
    } finally {
      annotationSync = null;
    }
  })();
  return annotationSync;
}

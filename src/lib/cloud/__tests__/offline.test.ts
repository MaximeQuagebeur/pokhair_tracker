import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandRecord } from '@/lib/poker/types';
import { cloudNeedsFullPush, fetchHandText, pullFromCloud, pushAllToCloud, pushChanges, saveOffline, setAccessKey, syncAnnotations } from '../client';

const changes = { hands: [{ id: '1' } as HandRecord], texts: [], tournaments: [] };
const desktop = {
  pushToCloud: vi.fn(async () => 1),
  cloudChanges: vi.fn(async () => ({ rows: [], done: true, cursor: { stamp: 0, id: '' } })),
  cloudStatus: vi.fn(async () => ({ configured: true, url: 'libsql://x' })),
};
const request = vi.fn();

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal('fetch', request);
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

describe('offline mode', () => {
  it('sends nothing from the desktop, and remembers there is something to send', async () => {
    vi.stubGlobal('window', { pokhair: desktop });
    saveOffline(true);
    await pushChanges(changes);
    await pushAllToCloud();
    await syncAnnotations();
    expect(desktop.pushToCloud).not.toHaveBeenCalled();
    expect(desktop.cloudChanges).not.toHaveBeenCalled();
    expect(cloudNeedsFullPush()).toBe(true);

    saveOffline(false);
    await pushChanges(changes);
    expect(desktop.pushToCloud).toHaveBeenCalledOnce();
  });

  it('makes no request from the web version', async () => {
    vi.stubGlobal('window', {});
    setAccessKey('key');
    saveOffline(true);
    await syncAnnotations();
    expect(await fetchHandText('1')).toBeNull();
    await expect(pullFromCloud()).rejects.toThrow(/hors ligne/);
    expect(request).not.toHaveBeenCalled();
  });
});

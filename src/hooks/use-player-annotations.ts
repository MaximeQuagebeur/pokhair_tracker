'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { PlayerNote, PlayerTag } from '@/lib/annotations';
import { db } from '@/lib/db';

/** Existing tags (deleted ones excluded), sorted by name. */
export function usePlayerTags() {
  const all = useLiveQuery(() => db.playerTags.toArray(), []);
  return useMemo(() => {
    const tags = (all ?? []).filter((t) => !t.deleted).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return { tags, byId: new Map<string, PlayerTag>(tags.map((t) => [t.id, t])) };
  }, [all]);
}

/** Notes by player key. */
export function usePlayerNotes() {
  const all = useLiveQuery(() => db.playerNotes.toArray(), []);
  return useMemo(() => new Map<string, PlayerNote>((all ?? []).map((n) => [n.id, n])), [all]);
}

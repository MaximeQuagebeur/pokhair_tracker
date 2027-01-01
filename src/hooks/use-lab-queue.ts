'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { handTagKey, LAB_QUEUE_TAG } from '@/lib/annotations';
import { db, setHandTag } from '@/lib/db';
import type { HandRecord } from '@/lib/poker/types';

/** Hands set aside to be studied in the Lab, most recently added first; undefined while loading. */
export function useLabQueue() {
  const links = useLiveQuery(() => db.handTagLinks.filter((link) => link.tagId === LAB_QUEUE_TAG && !link.deleted).toArray(), []);
  return useMemo(() => links && new Set(links.sort((a, b) => b.updatedAt - a.updatedAt).map((link) => link.handId)), [links]);
}

/** The hands themselves, in the same order. */
export function useLabQueueHands() {
  const queue = useLabQueue();
  return useLiveQuery(async () => queue && (await db.hands.bulkGet([...queue])).filter((hand): hand is HandRecord => !!hand), [queue]);
}

/** Whether one hand is set aside. */
export const useLabQueued = (handId: string) =>
  useLiveQuery(() => db.handTagLinks.get(handTagKey(handId, LAB_QUEUE_TAG)).then((link) => !!link && !link.deleted), [handId]) ?? false;

export const setLabQueued = (handId: string, queued: boolean) => setHandTag(handId, LAB_QUEUE_TAG, queued);

'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { HandTag } from '@/lib/annotations';
import { db } from '@/lib/db';

const byName = (a: HandTag, b: HandTag) => a.name.localeCompare(b.name, 'fr');

/** Existing hand tags (deleted ones excluded), sorted by name. `ready` once they are read from the database. */
export function useHandTags() {
  const all = useLiveQuery(() => db.handTags.toArray(), []);
  return useMemo(() => {
    const tags = (all ?? []).filter((t) => !t.deleted).sort(byName);
    return { tags, byId: new Map<string, HandTag>(tags.map((t) => [t.id, t])), ready: all !== undefined };
  }, [all]);
}

/**
 * Tags and the tags carried by each hand. Links to deleted tags are ignored, and each hand lists its tag ids
 * in the same order as `tags`.
 */
export function useHandTagging() {
  const { tags, byId, ready: tagsReady } = useHandTags();
  const links = useLiveQuery(() => db.handTagLinks.toArray(), []);
  return useMemo(() => {
    const order = new Map(tags.map((t, i) => [t.id, i]));
    const idsByHand = new Map<string, string[]>();
    const handCounts = new Map<string, number>();
    for (const link of links ?? []) {
      if (link.deleted || !byId.has(link.tagId)) continue;
      const ids = idsByHand.get(link.handId);
      if (ids) ids.push(link.tagId);
      else idsByHand.set(link.handId, [link.tagId]);
      handCounts.set(link.tagId, (handCounts.get(link.tagId) ?? 0) + 1);
    }
    for (const ids of idsByHand.values()) ids.sort((a, b) => order.get(a)! - order.get(b)!);
    return { tags, byId, idsByHand, handCounts, ready: tagsReady && links !== undefined };
  }, [tags, byId, tagsReady, links]);
}

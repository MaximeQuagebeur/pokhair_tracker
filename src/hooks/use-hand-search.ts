'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useHandTagging } from '@/hooks/use-hand-tags';
import { db } from '@/lib/db';
import { availableLimits } from '@/lib/poker/filters';
import { searchHands } from '@/lib/poker/hand-search';
import { useHandFilterStore } from '@/stores/useHandFilterStore';
import { useRoomStore } from '@/stores/useRoomStore';
import { useScopeStore } from '@/stores/useScopeStore';

/**
 * Hands matching the history filters (global room, shared scope and hand tags included): shared by the list and
 * the phone replayer. `keepId`: the hand being replayed, which stays in the list while its tags change.
 */
export function useHandSearch(keepId?: string | null) {
  const filters = useHandFilterStore((s) => s.filters);
  const scope = useScopeStore((s) => s.scope);
  const room = useRoomStore((s) => s.room);
  const hands = useLiveQuery(() => db.hands.toArray(), []);
  const tagging = useHandTagging();
  const { byId, idsByHand, ready } = tagging;

  const all = useMemo(() => hands ?? [], [hands]);
  const limits = useMemo(() => availableLimits(all, [], scope.game, room), [all, scope.game, room]);
  const limit = limits.includes(scope.limit) ? scope.limit : 'all';
  // A deleted tag no longer filters anything.
  const tag = !ready || filters.tag === 'all' || filters.tag === 'none' || byId.has(filters.tag) ? filters.tag : 'all';
  const filtered = useMemo(
    () => searchHands(all, { ...scope, ...filters, room, limit, tag }, { tagsByHand: idsByHand, keepId }),
    [all, scope, filters, room, limit, tag, idsByHand, keepId],
  );
  // `hands` stays undefined until the tags are read too, so a tag filter never flashes the unfiltered list.
  return { hands: ready ? hands : undefined, all, filtered, room, scope, limits, limit, tag, tagging };
}

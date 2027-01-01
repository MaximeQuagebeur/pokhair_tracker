'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useScopeFilters } from '@/components/filters/scope-filters';
import { db } from '@/lib/db';
import { availableLimits, filterHands, filterTournaments, matchesRoom } from '@/lib/poker/filters';
import { buildCurves, buildTournamentCurve, computeStats, type Unit } from '@/lib/poker/stats';
import { buildSessions } from '@/lib/poker/tables';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { useRoomStore } from '@/stores/useRoomStore';
import { useScopeStore } from '@/stores/useScopeStore';

export type StatsMode = 'cash' | 'tournament' | 'all';

/**
 * Hands and tournaments of the selected room and of the scope filters (period, game, limit, last N hands unless
 * `lastHands` is false).
 */
export function useScopedHands({ lastHands = true }: { lastHands?: boolean } = {}) {
  const hands = useLiveQuery(() => db.hands.orderBy('timestamp').toArray(), []);
  const tournaments = useLiveQuery(() => db.tournaments.toArray(), []);
  const room = useRoomStore((s) => s.room);
  const game = useScopeStore((s) => s.scope.game);

  const sorted = useMemo(
    () => (hands ?? []).slice().sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)),
    [hands],
  );
  const allTournaments = useMemo(() => tournaments ?? [], [tournaments]);
  const limits = useMemo(() => availableLimits(sorted, allTournaments, game, room), [sorted, allTournaments, game, room]);
  const { scope, limit, filters, resetScope } = useScopeFilters(limits, lastHands);
  const filtered = useMemo(() => filterHands(sorted, { ...scope, limit, room }), [sorted, scope, limit, room]);
  // With "last N hands", tournaments are limited to the time window of those hands.
  const since = scope.lastN > 0 && filtered.length >= scope.lastN ? filtered[0].timestamp : -Infinity;
  const filteredTournaments = useMemo(
    () => filterTournaments(allTournaments, { ...scope, limit, room }, undefined, since),
    [allTournaments, scope, limit, room, since],
  );
  /** Every hand of the room, whatever the filters. */
  const roomHands = useMemo(() => sorted.filter((h) => matchesRoom(h, room)), [sorted, room]);

  const loaded = hands !== undefined && tournaments !== undefined;
  return {
    room,
    scope,
    /** `scope.limit` when it exists for the selected game and room. */
    limit,
    filters,
    resetScope,
    hands: filtered,
    tournaments: filteredTournaments,
    roomHands,
    loaded,
    /** Nothing was ever imported. */
    isEmpty: loaded && !sorted.length && !allTournaments.length,
    /** The filters leave nothing. */
    isFilteredOut: loaded && !filtered.length && !filteredTournaments.length,
  };
}
export type ScopedHands = ReturnType<typeof useScopedHands>;

/** Stats and cumulative curves of the scoped hands. `maxPoints`: detail of the curves. */
export function useResults({ hands, tournaments, scope }: ScopedHands, maxPoints: number) {
  const unit = useDashboardStore((s) => s.unit);
  const sessionGap = useDashboardStore((s) => s.sessionGap);
  const mode: StatsMode = scope.game === 'cash' ? 'cash' : scope.game === 'all' ? 'all' : 'tournament';
  // Tournament profit only exists in € (chip counts are not money).
  const effectiveUnit: Unit = mode === 'tournament' ? 'eur' : unit;
  const stats = useMemo(() => computeStats(hands, tournaments), [hands, tournaments]);
  const curves = useMemo(
    () => (mode === 'tournament' ? buildTournamentCurve(tournaments, maxPoints) : buildCurves(hands, tournaments, effectiveUnit, maxPoints)),
    [mode, hands, tournaments, effectiveUnit, maxPoints],
  );
  const sessions = useMemo(() => buildSessions(hands, sessionGap), [hands, sessionGap]);
  return { mode, unit: effectiveUnit, stats, curves, sessions, tournamentsHidden: effectiveUnit === 'bb' && tournaments.length > 0 };
}
export type Results = ReturnType<typeof useResults>;

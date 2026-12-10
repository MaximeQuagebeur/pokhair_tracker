'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { Info, Settings } from 'lucide-react';
import { FiltersBar } from '@/components/dashboard/filters-bar';
import { PerformanceChart } from '@/components/dashboard/performance-chart';
import { StatCards, type StatsMode } from '@/components/dashboard/stat-cards';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterField, FilterPanel, mobileSelectClass } from '@/components/ui/filter-panel';
import { LastHandsInput } from '@/components/ui/last-hands-input';
import { Segmented } from '@/components/ui/segmented';
import { db } from '@/lib/db';
import {
  availableLimits,
  DATE_OPTIONS,
  filterHands,
  filterTournaments,
  GAME_OPTIONS,
  ROOM_OPTIONS,
} from '@/lib/poker/filters';
import { buildCurves, buildTournamentCurve, computeStats, curveExtremes, type Unit } from '@/lib/poker/stats';
import { useDashboardStore } from '@/stores/useDashboardStore';

const UNIT_OPTIONS = [
  { value: 'eur', label: '€' },
  { value: 'bb', label: 'BB' },
] as const;

export default function DashboardPage() {
  const { unit, setUnit, filters, setFilters, axis, setAxis } = useDashboardStore();
  useEffect(() => {
    useDashboardStore.persist.rehydrate();
  }, []);
  const hands = useLiveQuery(() => db.hands.orderBy('timestamp').toArray(), []);
  const tournaments = useLiveQuery(() => db.tournaments.toArray(), []);

  const sorted = useMemo(
    () => (hands ?? []).slice().sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)),
    [hands],
  );
  const allTournaments = useMemo(() => tournaments ?? [], [tournaments]);
  const room = filters.room ?? 'all';
  const limits = useMemo(
    () => availableLimits(sorted, allTournaments, filters.game, room),
    [sorted, allTournaments, filters.game, room],
  );
  const limit = limits.includes(filters.limit) ? filters.limit : 'all';
  const lastN = filters.lastN ?? 0;
  const filtered = useMemo(
    () => filterHands(sorted, { date: filters.date, game: filters.game, limit, lastN, room }),
    [sorted, filters.date, filters.game, limit, lastN, room],
  );
  // With "last N hands", tournaments are limited to the time window of those hands.
  const since = lastN > 0 && filtered.length >= lastN ? filtered[0].timestamp : -Infinity;
  const filteredTournaments = useMemo(
    () => filterTournaments(allTournaments, { date: filters.date, game: filters.game, limit, room }, undefined, since),
    [allTournaments, filters.date, filters.game, limit, room, since],
  );

  const mode: StatsMode = filters.game === 'cash' ? 'cash' : filters.game === 'all' ? 'all' : 'tournament';
  // Tournament profit only exists in € (chip counts are not money).
  const effectiveUnit: Unit = mode === 'tournament' ? 'eur' : unit;
  const stats = useMemo(() => computeStats(filtered, filteredTournaments), [filtered, filteredTournaments]);
  const curves = useMemo(
    () =>
      mode === 'tournament'
        ? buildTournamentCurve(filteredTournaments, 400)
        : buildCurves(filtered, filteredTournaments, effectiveUnit, 400),
    [mode, filtered, filteredTournaments, effectiveUnit],
  );
  // Full resolution: the downsampled chart may skip the extreme points.
  const extremes = useMemo(
    () =>
      curveExtremes(
        mode === 'tournament'
          ? buildTournamentCurve(filteredTournaments, Infinity)
          : buildCurves(filtered, filteredTournaments, effectiveUnit, Infinity),
      ),
    [mode, filtered, filteredTournaments, effectiveUnit],
  );
  const tournamentsHiddenInBB = effectiveUnit === 'bb' && filteredTournaments.length > 0;
  const isEmpty = hands?.length === 0 && tournaments?.length === 0;
  const axisOptions = [
    { value: 'count', label: mode === 'tournament' ? 'Tournois' : 'Mains' },
    { value: 'date', label: 'Dates' },
  ] as const;
  const summary = [
    room !== 'all' && ROOM_OPTIONS.find((o) => o.value === room)?.label,
    DATE_OPTIONS.find((o) => o.value === filters.date)?.label,
    GAME_OPTIONS.find((o) => o.value === filters.game)?.label,
    limit === 'all' ? 'Toutes limites' : limit,
    lastN > 0 && `${lastN.toLocaleString('fr-FR')} dernières mains`,
    mode !== 'tournament' && (unit === 'eur' ? '€' : 'BB'),
  ]
    .filter(Boolean)
    .join(' · ');
  const activeCount = [room !== 'all', filters.date !== 'all', filters.game !== 'all', limit !== 'all', lastN > 0].filter(Boolean).length;

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-[28px] max-md:font-bold">
            <span className="md:hidden">Statistiques</span>
            <span className="max-md:hidden">Statistiques & Graphiques</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            {room === 'all' ? 'Winamax · Betclic' : ROOM_OPTIONS.find((o) => o.value === room)?.label}
          </p>
        </div>
        <div className="flex items-center gap-3 max-md:hidden">
          <Segmented value={axis} options={axisOptions} onChange={setAxis} />
          {mode !== 'tournament' && <Segmented value={unit} options={UNIT_OPTIONS} onChange={setUnit} />}
        </div>
      </div>

      {isEmpty ? (
        <Card className="flex flex-col items-center gap-4 p-12 text-center max-md:rounded-2xl max-md:p-8">
          <p className="text-muted-foreground">
            Aucune main importée. Sélectionnez votre dossier d&apos;historique Winamax ou Betclic dans les réglages pour commencer.
          </p>
          <Link href="/settings" className={buttonVariants()}>
            <Settings />
            Ouvrir les réglages
          </Link>
        </Card>
      ) : (
        <>
          <div className="max-md:hidden">
            <FiltersBar filters={{ ...filters, limit }} limits={limits} onChange={setFilters} />
          </div>
          <FilterPanel className="md:hidden" summary={summary} activeCount={activeCount}>
            <FilterField label="Room">
              <Segmented fill value={room} options={ROOM_OPTIONS} onChange={(r) => setFilters({ ...filters, room: r })} />
            </FilterField>
            <FilterField label="Période">
              <Segmented fill value={filters.date} options={DATE_OPTIONS} onChange={(date) => setFilters({ ...filters, date })} />
            </FilterField>
            <FilterField label="Jeu">
              <Segmented
                fill
                value={filters.game}
                options={GAME_OPTIONS}
                onChange={(game) => setFilters({ ...filters, game, limit: 'all' })}
              />
            </FilterField>
            <FilterField label="Limite">
              <select
                value={limit}
                onChange={(e) => setFilters({ ...filters, limit: e.target.value })}
                className={mobileSelectClass}
                aria-label="Limite"
              >
                <option value="all">Toutes les limites</option>
                {limits.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField label="Dernières mains">
              <LastHandsInput
                className={mobileSelectClass}
                value={lastN}
                onChange={(n) => setFilters({ ...filters, lastN: n })}
              />
            </FilterField>
            <div className="grid grid-cols-2 gap-3">
              <FilterField label="Axe du graphique">
                <Segmented fill value={axis} options={axisOptions} onChange={setAxis} />
              </FilterField>
              {mode !== 'tournament' && (
                <FilterField label="Unité">
                  <Segmented fill value={unit} options={UNIT_OPTIONS} onChange={setUnit} />
                </FilterField>
              )}
            </div>
          </FilterPanel>
          {tournamentsHiddenInBB && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Info className="size-3.5" />
              En BB, seuls les résultats cash sont affichés : les tournois et Expresso sont comptés en €.
            </p>
          )}
          {filtered.length === 0 && filteredTournaments.length === 0 ? (
            <Card className="p-12 text-center text-muted-foreground max-md:rounded-2xl max-md:p-8">Aucune main pour ces filtres.</Card>
          ) : (
            <>
              <StatCards stats={stats} unit={effectiveUnit} mode={mode} />
              <PerformanceChart
                key={mode}
                data={curves}
                extremes={extremes}
                unit={effectiveUnit}
                xAxis={mode === 'tournament' ? 'tournament' : 'hand'}
                showDates={axis === 'date'}
                series={mode === 'tournament' ? ['net'] : undefined}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

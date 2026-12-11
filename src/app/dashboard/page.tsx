'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Info, Play, Settings } from 'lucide-react';
import { ChartReplayer } from '@/components/dashboard/chart-replayer';
import { FiltersBar } from '@/components/dashboard/filters-bar';
import { PerformanceChart } from '@/components/dashboard/performance-chart';
import { StatCards, type StatsMode } from '@/components/dashboard/stat-cards';
import { StatsTables } from '@/components/dashboard/stats-tables';
import { RoomSelect } from '@/components/layout/room-select';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterField, FilterPanel, mobileSelectClass } from '@/components/ui/filter-panel';
import { LastHandsInput } from '@/components/ui/last-hands-input';
import { Segmented } from '@/components/ui/segmented';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { db } from '@/lib/db';
import {
  availableLimits,
  DATE_OPTIONS,
  filterHands,
  filterTournaments,
  GAME_OPTIONS,
  ROOM_OPTIONS,
} from '@/lib/poker/filters';
import {
  buildCurves,
  buildTournamentCurve,
  computeStats,
  curveExtremes,
  type CurvePoint,
  type Unit,
} from '@/lib/poker/stats';
import { useDashboardStore, type DashboardTab } from '@/stores/useDashboardStore';
import { useHandFilterStore } from '@/stores/useHandFilterStore';
import { useRoomStore } from '@/stores/useRoomStore';

const UNIT_OPTIONS = [
  { value: 'eur', label: '€' },
  { value: 'bb', label: 'BB' },
] as const;

const TAB_OPTIONS: readonly { value: DashboardTab; label: string }[] = [
  { value: 'chart', label: 'Graphique' },
  { value: 'tables', label: 'Tableaux' },
];

const pointDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

export default function DashboardPage() {
  const { unit, setUnit, filters, setFilters, axis, setAxis, tab, setTab, sessionGap, setSessionGap } = useDashboardStore();
  useEffect(() => {
    useDashboardStore.persist.rehydrate();
  }, []);
  const router = useRouter();
  const isMobile = useIsMobile();
  const replayHands = useHandFilterStore((s) => s.replayHands);
  /** Desktop: hand replayed in the modal. Phones: point picked on the chart, waiting for "Rejouer". */
  const [replayId, setReplayId] = useState<string | null>(null);
  const [picked, setPicked] = useState<CurvePoint | null>(null);
  const hands = useLiveQuery(() => db.hands.orderBy('timestamp').toArray(), []);
  const tournaments = useLiveQuery(() => db.tournaments.toArray(), []);

  const sorted = useMemo(
    () => (hands ?? []).slice().sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)),
    [hands],
  );
  const allTournaments = useMemo(() => tournaments ?? [], [tournaments]);
  const room = useRoomStore((s) => s.room);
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
  const showChart = tab === 'chart';
  const axisOptions = [
    { value: 'count', label: mode === 'tournament' ? 'Tournois' : 'Mains' },
    { value: 'date', label: 'Dates' },
  ] as const;

  const onHandClick = (point: CurvePoint) => {
    if (!point.handId) return;
    // Phones have no hover: a tap picks the point, the "Rejouer" button then opens it.
    if (window.matchMedia(MOBILE_QUERY).matches) setPicked(point);
    else setReplayId(point.handId);
  };
  const replayPicked = () => {
    if (!picked?.handId) return;
    replayHands(
      picked.handId,
      filtered.map((h) => h.id),
    );
    router.push('/replayer/');
  };
  useEffect(() => setPicked(null), [curves]);

  const summary = [
    DATE_OPTIONS.find((o) => o.value === filters.date)?.label,
    GAME_OPTIONS.find((o) => o.value === filters.game)?.label,
    limit === 'all' ? 'Toutes limites' : limit,
    lastN > 0 && `${lastN.toLocaleString('fr-FR')} dernières mains`,
    showChart && mode !== 'tournament' && (unit === 'eur' ? '€' : 'BB'),
  ]
    .filter(Boolean)
    .join(' · ');
  const activeCount = [filters.date !== 'all', filters.game !== 'all', limit !== 'all', lastN > 0].filter(Boolean).length;

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-[28px] max-md:font-bold">Statistiques</h1>
          <p className="text-sm text-muted-foreground max-md:hidden">
            {room === 'all' ? 'Winamax · Betclic' : ROOM_OPTIONS.find((o) => o.value === room)?.label}
          </p>
        </div>
        <RoomSelect variant="pill" className="shrink-0 md:hidden" />
        {!isEmpty && (
          <div className="flex items-center gap-3 max-md:hidden">
            <Segmented value={tab} options={TAB_OPTIONS} onChange={setTab} />
            {showChart && (
              <>
                <Segmented value={axis} options={axisOptions} onChange={setAxis} />
                {mode !== 'tournament' && <Segmented value={unit} options={UNIT_OPTIONS} onChange={setUnit} />}
              </>
            )}
          </div>
        )}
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
          <div className="md:hidden">
            <Segmented fill value={tab} options={TAB_OPTIONS} onChange={setTab} />
          </div>
          <div className="max-md:hidden">
            <FiltersBar filters={{ ...filters, limit }} limits={limits} onChange={setFilters} />
          </div>
          <FilterPanel className="md:hidden" summary={summary} activeCount={activeCount}>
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
            {showChart && (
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
            )}
          </FilterPanel>
          {showChart && tournamentsHiddenInBB && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Info className="size-3.5" />
              En BB, seuls les résultats cash sont affichés : les tournois et Expresso sont comptés en €.
            </p>
          )}
          {filtered.length === 0 && filteredTournaments.length === 0 ? (
            <Card className="p-12 text-center text-muted-foreground max-md:rounded-2xl max-md:p-8">Aucune main pour ces filtres.</Card>
          ) : showChart ? (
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
                onHandClick={onHandClick}
                selectedX={picked?.x}
              />
              {picked && (
                <Card className="flex items-center gap-3 p-3 md:hidden max-md:rounded-2xl">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">Main #{picked.x.toLocaleString('fr-FR')}</div>
                    <div className="text-xs text-muted-foreground">{pointDate.format(picked.time)}</div>
                  </div>
                  <Button size="sm" className="h-9 rounded-full px-4" onClick={replayPicked}>
                    <Play />
                    Rejouer
                  </Button>
                </Card>
              )}
            </>
          ) : (
            <StatsTables hands={filtered} sessionGap={sessionGap} onSessionGapChange={setSessionGap} />
          )}
        </>
      )}
      {replayId && isMobile === false && (
        <ChartReplayer hands={filtered} handId={replayId} onSelect={setReplayId} onClose={() => setReplayId(null)} />
      )}
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChartLine, Info, Play, SearchX, Settings, X } from 'lucide-react';
import { ChartReplayer } from '@/components/dashboard/chart-replayer';
import { PerformanceChart } from '@/components/dashboard/performance-chart';
import { StatCards, type StatsMode } from '@/components/dashboard/stat-cards';
import { StatsTables } from '@/components/dashboard/stats-tables';
import { useScopeFilters } from '@/components/filters/scope-filters';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { db } from '@/lib/db';
import { availableLimits, filterHands, filterTournaments } from '@/lib/poker/filters';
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
import { useScopeStore } from '@/stores/useScopeStore';

const UNIT_OPTIONS = [
  { value: 'eur', label: '€' },
  { value: 'bb', label: 'BB' },
] as const;

const TAB_OPTIONS: readonly { value: DashboardTab; label: string }[] = [
  { value: 'chart', label: 'Graphique' },
  { value: 'tables', label: 'Tableaux' },
];

const pointDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

export default function DashboardPage() {
  const { unit, setUnit, axis, setAxis, tab, setTab, sessionGap, setSessionGap } = useDashboardStore();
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
  const game = useScopeStore((s) => s.scope.game);
  const limits = useMemo(() => availableLimits(sorted, allTournaments, game, room), [sorted, allTournaments, game, room]);
  const { scope, limit, filters, resetScope } = useScopeFilters(limits);
  const lastN = scope.lastN;
  const filtered = useMemo(() => filterHands(sorted, { ...scope, limit, room }), [sorted, scope, limit, room]);
  // With "last N hands", tournaments are limited to the time window of those hands.
  const since = lastN > 0 && filtered.length >= lastN ? filtered[0].timestamp : -Infinity;
  const filteredTournaments = useMemo(
    () => filterTournaments(allTournaments, { ...scope, limit, room }, undefined, since),
    [allTournaments, scope, limit, room, since],
  );

  const mode: StatsMode = scope.game === 'cash' ? 'cash' : scope.game === 'all' ? 'all' : 'tournament';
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

  const viewSwitch = (fill?: boolean) => (
    <Segmented aria-label="Vue" fill={fill} value={tab} options={TAB_OPTIONS} onChange={setTab} />
  );

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader
        title="Statistiques"
        subtitle={ROOM_LABELS[room]}
        actions={
          <>
            <RoomSelect variant="pill" className="md:hidden" />
            {!isEmpty && <div className="max-md:hidden">{viewSwitch()}</div>}
          </>
        }
      >
        {!isEmpty && <div className="md:hidden">{viewSwitch(true)}</div>}
      </PageHeader>

      {isEmpty ? (
        <Card>
          <EmptyState
            icon={ChartLine}
            title="Aucune main importée"
            description="Choisissez votre dossier d'historique Winamax ou Betclic dans les réglages pour voir vos statistiques."
          >
            <Link href="/settings" className={buttonVariants({ variant: 'prominent' })}>
              <Settings />
              Ouvrir les réglages
            </Link>
          </EmptyState>
        </Card>
      ) : (
        <>
          <FilterBar filters={filters} onReset={resetScope} />
          {showChart && tournamentsHiddenInBB && (
            <p className="-mt-1 flex items-center gap-2 text-footnote text-muted-foreground">
              <Info className="size-3.5 shrink-0" />
              En BB, seuls les résultats cash sont affichés : les tournois et Expresso sont comptés en €.
            </p>
          )}
          {hands && filtered.length === 0 && filteredTournaments.length === 0 ? (
            <Card>
              <EmptyState icon={SearchX} title="Aucun résultat" description="Aucune main ne correspond à ces filtres.">
                <Button variant="tinted" onClick={resetScope}>
                  Réinitialiser les filtres
                </Button>
              </EmptyState>
            </Card>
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
                controls={
                  <>
                    <Segmented aria-label="Axe horizontal" size="sm" value={axis} options={axisOptions} onChange={setAxis} />
                    {mode !== 'tournament' && (
                      <Segmented aria-label="Unité" size="sm" value={unit} options={UNIT_OPTIONS} onChange={setUnit} />
                    )}
                  </>
                }
              />
            </>
          ) : (
            <StatsTables hands={filtered} sessionGap={sessionGap} onSessionGapChange={setSessionGap} />
          )}
        </>
      )}

      {/* Phones: the point picked on the chart, floating over the tab bar like an accessory. */}
      {picked && (
        <div className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-30 flex animate-pop-in items-center gap-3 rounded-full py-2 pl-5 pr-2 glass md:hidden">
          <div className="min-w-0 flex-1">
            <div className="truncate text-subheadline font-semibold">Main n° {picked.x.toLocaleString('fr-FR')}</div>
            <div className="truncate text-caption text-muted-foreground">{pointDate.format(picked.time)}</div>
          </div>
          <Button variant="prominent" onClick={replayPicked}>
            <Play className="fill-current" />
            Rejouer
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setPicked(null)} aria-label="Annuler">
            <X />
          </Button>
        </div>
      )}
      {replayId && isMobile === false && (
        <ChartReplayer hands={filtered} handId={replayId} onSelect={setReplayId} onClose={() => setReplayId(null)} />
      )}
    </div>
  );
}

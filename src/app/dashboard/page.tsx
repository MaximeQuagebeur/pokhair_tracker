'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Info, Maximize2 } from 'lucide-react';
import { NoHands, NoMatch } from '@/components/dashboard/empty-results';
import { ChartControls, ResultsChart } from '@/components/dashboard/results-chart';
import { MetricRow } from '@/components/dashboard/stat-cards';
import { ActivityWidget, HabitsWidget, LabQueueWidget, LatestLabs, LatestSessions, Records } from '@/components/dashboard/widgets';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { useResults, useScopedHands, type Results, type ScopedHands } from '@/hooks/use-results';
import { buildActivity } from '@/lib/poker/activity';
import { cashMetrics, tournamentMetrics } from '@/lib/poker/metrics';
import { buildSessions } from '@/lib/poker/tables';
import { useDashboardStore } from '@/stores/useDashboardStore';

const CHART_POINTS = 400;

/** Results of the filtered hands: key figures and smoothed chart. */
function ResultsWidget({ scoped, results }: { scoped: ScopedHands; results: Results }) {
  const { filters, resetScope, hands, isFilteredOut } = scoped;
  const { mode, unit, stats, curves, sessions, tournamentsHidden } = results;
  const metrics = useMemo(() => {
    if (mode === 'tournament') return tournamentMetrics(stats);
    const all = cashMetrics({ stats, unit, last: curves.at(-1), played: sessions.total, best: null, hands });
    return [all.net, all.winrate, all.netEv, all.netPerHour, all.handsPerHour, all.rake, all.hands];
  }, [mode, stats, unit, curves, sessions, hands]);

  return (
    <Card className="flex min-w-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <h2 className="text-headline">Résultats</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ChartControls mode={mode} />
          <Link href="/results/" aria-label="Agrandir le graphique" title="Agrandir le graphique" className={buttonVariants({ variant: 'gray', size: 'icon-sm' })}>
            <Maximize2 />
          </Link>
        </div>
      </div>
      <div className="overflow-hidden px-4 pt-2.5">
        <FilterBar filters={filters} onReset={resetScope} />
      </div>
      {isFilteredOut ? (
        <NoMatch onReset={resetScope} />
      ) : (
        <>
          <MetricRow metrics={metrics} lead className="px-4 pt-4" />
          {tournamentsHidden && (
            <p className="flex items-center gap-2 px-4 pt-3 text-caption text-muted-foreground">
              <Info className="size-3.5 shrink-0" />
              En BB, seuls les résultats cash sont affichés : les tournois et Expresso sont comptés en €.
            </p>
          )}
          <ResultsChart results={results} hands={hands} className="mt-3 h-[300px] max-md:h-[260px]" />
        </>
      )}
    </Card>
  );
}

export default function DashboardPage() {
  const scoped = useScopedHands();
  const results = useResults(scoped, CHART_POINTS);
  const { room, roomHands, loaded, isEmpty } = scoped;
  const sessionGap = useDashboardStore((s) => s.sessionGap);
  // The other widgets look at what was played lately: they follow the room, not the filters of the results.
  const sessions = useMemo(() => buildSessions(roomHands, sessionGap), [roomHands, sessionGap]);
  const activity = useMemo(() => buildActivity(roomHands), [roomHands]);

  return (
    // Desktop: at least the height of the window (the bottom padding of the page is given back).
    <div className="flex flex-col gap-4 lg:-mb-5 lg:min-h-[calc(100dvh-2.5rem)]">
      <PageHeader title="Dashboard" subtitle={ROOM_LABELS[room]} actions={<RoomSelect variant="pill" className="md:hidden" />} />
      {isEmpty ? (
        <NoHands />
      ) : (
        loaded && (
          <>
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
              <ResultsWidget scoped={scoped} results={results} />
              <div className="grid content-start gap-3 md:grid-cols-2 xl:flex xl:flex-col">
                <Records sessions={sessions} handsThisMonth={activity.handsThisMonth} />
                <HabitsWidget stats={results.stats} className="xl:flex-1" />
              </div>
            </div>
            <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <LatestSessions sessions={sessions} />
              <div className="flex min-w-0 flex-col gap-3">
                <div className="grid gap-3 xl:grid-cols-2">
                  <ActivityWidget activity={activity} />
                  <LatestLabs />
                </div>
                <LabQueueWidget className="flex-1" />
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}

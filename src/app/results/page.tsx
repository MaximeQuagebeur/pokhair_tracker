'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, Info, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { NoHands, NoMatch } from '@/components/dashboard/empty-results';
import { ChartLegend, useHiddenSeries } from '@/components/dashboard/performance-chart';
import { ChartControls, ResultsChart, seriesOf } from '@/components/dashboard/results-chart';
import { MetricRow } from '@/components/dashboard/stat-cards';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Popover } from '@/components/ui/popover';
import { useResults, useScopedHands } from '@/hooks/use-results';
import { cashMetrics, DEFAULT_METRICS, METRICS, tournamentMetrics } from '@/lib/poker/metrics';
import { buildCurves, buildTournamentCurve, curveExtremes } from '@/lib/poker/stats';
import { sessionRecords } from '@/lib/poker/tables';
import { cn } from '@/lib/utils';
import { useDashboardStore } from '@/stores/useDashboardStore';

/** Enough for every swing to show, without slowing the chart down. */
const CHART_POINTS = 2000;

function MetricPicker() {
  const { metrics, setMetrics } = useDashboardStore();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = (key: (typeof METRICS)[number]['key']) =>
    setMetrics(METRICS.map((m) => m.key).filter((k) => (k === key ? !metrics.includes(k) : metrics.includes(k))));
  return (
    <>
      <Button ref={trigger} variant="gray" size="icon-sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Choisir les indicateurs" title="Choisir les indicateurs">
        <SlidersHorizontal />
      </Button>
      {open && (
        <Popover anchorRef={trigger} title="Indicateurs" align="end" onClose={() => setOpen(false)} className="p-1.5">
          <div className="flex items-center justify-between gap-6 px-2 pb-1 md:w-[220px]">
            <span className="label-caps">Cash game</span>
            <Button variant="ghost" size="sm" onClick={() => setMetrics(DEFAULT_METRICS)}>
              <RotateCcw />
              Rétablir
            </Button>
          </div>
          {METRICS.map(({ key, label }) => {
            const on = metrics.includes(key);
            return (
              <button
                key={key}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(key)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-footnote transition-colors hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 max-md:min-h-11',
                  on ? 'font-medium' : 'text-muted-foreground',
                )}
              >
                <span className={cn('flex size-3.5 items-center justify-center rounded-[3px] border', on ? 'border-transparent bg-primary text-primary-foreground' : 'border-separator-strong')}>
                  {on && <Check className="size-2.5" strokeWidth={4} />}
                </span>
                {label}
              </button>
            );
          })}
        </Popover>
      )}
    </>
  );
}

/** The results chart in full size, with every swing. */
export default function ResultsPage() {
  const scoped = useScopedHands();
  const { room, filters, resetScope, hands, tournaments, loaded, isEmpty, isFilteredOut } = scoped;
  const results = useResults(scoped, CHART_POINTS);
  const { mode, unit, stats, curves, sessions, tournamentsHidden } = results;
  const shown = useDashboardStore((s) => s.metrics);
  const { hidden, toggle } = useHiddenSeries();
  // Full resolution: the chart may skip the extreme points.
  const extremes = useMemo(
    () => curveExtremes(mode === 'tournament' ? buildTournamentCurve(tournaments, Infinity) : buildCurves(hands, tournaments, unit, Infinity)),
    [mode, hands, tournaments, unit],
  );
  const metrics = useMemo(() => {
    if (mode === 'tournament') return tournamentMetrics(stats);
    const all = cashMetrics({ stats, unit, last: curves.at(-1), played: sessions.total, best: sessionRecords(sessions.rows).best, hands });
    return shown.flatMap((key) => all[key] ?? []);
  }, [mode, stats, unit, curves, sessions, hands, shown]);

  return (
    // Desktop: fills the window (the bottom padding of the page is given back).
    <div className="flex flex-col gap-4 md:-mb-5 md:min-h-[calc(100dvh-2.5rem)]">
      <PageHeader
        title="Résultats"
        subtitle={ROOM_LABELS[room]}
        back={{ href: '/dashboard/', label: 'Dashboard' }}
        actions={<RoomSelect variant="pill" className="md:hidden" />}
      />
      {isEmpty ? (
        <NoHands />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FilterBar filters={filters} onReset={resetScope} />
            <div className="flex items-center gap-2">
              <ChartControls mode={mode} />
              {mode !== 'tournament' && <MetricPicker />}
            </div>
          </div>
          {isFilteredOut ? (
            <Card>
              <NoMatch onReset={resetScope} />
            </Card>
          ) : (
            loaded && (
              <>
                <div className="flex justify-between gap-x-8 gap-y-4 max-lg:flex-col">
                  <MetricRow metrics={metrics} className="min-w-0 content-start" />
                  {/* Three per line until there is room for all of them next to the figures. */}
                  <ChartLegend
                    series={seriesOf(mode, true)}
                    hidden={hidden}
                    onToggle={toggle}
                    extremes={extremes}
                    unit={unit}
                    tournament={mode === 'tournament'}
                    className="shrink-0 content-start lg:max-2xl:grid lg:max-2xl:grid-cols-[repeat(3,auto)]"
                  />
                </div>
                {tournamentsHidden && (
                  <p className="flex items-center gap-2 text-footnote text-muted-foreground">
                    <Info className="size-3.5 shrink-0" />
                    En BB, seuls les résultats cash sont affichés : les tournois et Expresso sont comptés en €.
                  </p>
                )}
                <Card className="flex flex-1 flex-col pt-2">
                  <ResultsChart results={results} hands={hands} hidden={hidden} precise className="h-auto min-h-[340px] flex-1" />
                </Card>
              </>
            )
          )}
        </>
      )}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Play, X } from 'lucide-react';
import { ChartReplayer } from '@/components/dashboard/chart-replayer';
import { ChartLegend, PerformanceChart, useHiddenSeries, type SeriesKey } from '@/components/dashboard/performance-chart';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import type { Results } from '@/hooks/use-results';
import type { CurvePoint } from '@/lib/poker/stats';
import type { HandRecord } from '@/lib/poker/types';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const UNIT_OPTIONS = [
  { value: 'eur', label: '€' },
  { value: 'bb', label: 'BB' },
] as const;
const pointDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const CASH_SERIES: readonly SeriesKey[] = ['net', 'ev', 'showdown', 'nonShowdown'];

/** Curves of the chart; `precise` adds the rake. */
export const seriesOf = (mode: Results['mode'], precise = false): readonly SeriesKey[] =>
  mode === 'tournament' ? ['net'] : precise ? [...CASH_SERIES, 'rake'] : CASH_SERIES;

/** Axis and unit of the chart, kept from one page to another. */
export function ChartControls({ mode }: { mode: Results['mode'] }) {
  const { unit, setUnit, axis, setAxis } = useDashboardStore();
  const axisOptions = [
    { value: 'count', label: mode === 'tournament' ? 'Tournois' : 'Mains' },
    { value: 'date', label: 'Dates' },
  ] as const;
  return (
    <>
      <Segmented aria-label="Axe horizontal" size="sm" value={axis} options={axisOptions} onChange={setAxis} />
      {mode !== 'tournament' && <Segmented aria-label="Unité" size="sm" value={unit} options={UNIT_OPTIONS} onChange={setUnit} />}
    </>
  );
}

interface ResultsChartProps {
  results: Results;
  /** Hands behind the curves, in play order. */
  hands: HandRecord[];
  /** Series switched off in a legend shown elsewhere; without it, the chart has its own legend below. */
  hidden?: ReadonlySet<SeriesKey>;
  /** Unsmoothed curves, rake included. */
  precise?: boolean;
  className?: string;
}

/** Cumulative results; a click on a curve replays the hand played there. */
export function ResultsChart({ results, hands, hidden, precise, className }: ResultsChartProps) {
  const { mode, unit, curves } = results;
  const axis = useDashboardStore((s) => s.axis);
  const own = useHiddenSeries();
  const series = seriesOf(mode, precise);
  const router = useRouter();
  const isMobile = useIsMobile();
  const replayHands = useHandFilterStore((s) => s.replayHands);
  /** Desktop: hand replayed in the modal. Phones: point picked on the chart, waiting for "Rejouer". */
  const [replayId, setReplayId] = useState<string | null>(null);
  const [picked, setPicked] = useState<CurvePoint | null>(null);
  useEffect(() => setPicked(null), [curves]);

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
      hands.map((h) => h.id),
    );
    router.push('/replayer/');
  };

  return (
    <>
      <PerformanceChart
        key={mode}
        data={curves}
        hidden={hidden ?? own.hidden}
        unit={unit}
        xAxis={mode === 'tournament' ? 'tournament' : 'hand'}
        showDates={axis === 'date'}
        series={series}
        precise={precise}
        onHandClick={onHandClick}
        selectedX={picked?.x}
        className={className}
      />
      {!hidden && (
        <ChartLegend series={series} hidden={own.hidden} onToggle={own.toggle} unit={unit} tournament={mode === 'tournament'} className="justify-center px-4 pb-3 pt-2" />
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
        <ChartReplayer hands={hands} handId={replayId} onSelect={setReplayId} onClose={() => setReplayId(null)} />
      )}
    </>
  );
}

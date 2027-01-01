'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FloatingTip } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-is-mobile';
import type { CurveExtremes, CurvePoint, Unit } from '@/lib/poker/stats';
import { cn, formatAmount } from '@/lib/utils';

const SERIES = [
  {
    key: 'net',
    label: 'Net',
    color: 'rgb(var(--chart-net))',
    info: 'Gains réels cumulés, rake déduit : ce que vous avez réellement gagné ou perdu.',
  },
  {
    key: 'ev',
    label: 'Net EV',
    color: 'rgb(var(--chart-ev))',
    info: 'Gains attendus : lors d\'un all-in avant la river, le résultat réel est remplacé par votre équité dans le pot. L\'écart avec le net mesure votre chance (variance).',
  },
  {
    key: 'showdown',
    label: 'Net showdown',
    color: 'rgb(var(--chart-showdown))',
    info: 'Gains cumulés des mains allées jusqu\'à l\'abattage (cartes retournées). Reflète la force de vos mains et de vos value bets.',
  },
  {
    key: 'nonShowdown',
    label: 'Net hors showdown',
    color: 'rgb(var(--chart-non-showdown))',
    info: 'Gains cumulés des mains terminées sans abattage (un joueur a tout remporté car les autres se sont couchés). Reflète votre agressivité : vols, bluffs et blindes perdues.',
  },
  {
    key: 'rake',
    label: 'Rake payé',
    color: 'rgb(var(--muted-foreground))',
    info: 'Rake prélevé sur les pots que vous avez remportés, cumulé comme une perte. Il est déjà déduit des autres courbes.',
  },
] as const;

const TOURNAMENT_NET_INFO = 'Bénéfice cumulé tournoi par tournoi : gains encaissés moins buy-in payé.';

export type SeriesKey = (typeof SERIES)[number]['key'];

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const hourFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const AXIS_TICK = { fill: 'rgb(var(--muted-foreground))' };

interface PerformanceChartProps {
  data: CurvePoint[];
  /** Series switched off in the legend. */
  hidden: ReadonlySet<SeriesKey>;
  unit: Unit;
  xAxis: 'hand' | 'tournament';
  /** Label the X axis with the date of each hand / tournament instead of its number. */
  showDates?: boolean;
  series?: readonly SeriesKey[];
  /** Makes the chart clickable (hand curves only): called with the point under the cursor. */
  onHandClick?: (point: CurvePoint) => void;
  /** Hand number marked by a vertical line (the point picked on a phone). */
  selectedX?: number;
  /** Draws every point as it is, instead of a smoothed trend. */
  precise?: boolean;
  /** Height of the plot. */
  className?: string;
}

export function PerformanceChart({
  data,
  hidden,
  unit,
  xAxis,
  showDates: byDate = false,
  series,
  onHandClick,
  selectedX,
  precise = false,
  className,
}: PerformanceChartProps) {
  const mobile = useIsMobile();
  const visibleSeries = SERIES.filter((s) => !series || series.includes(s.key));
  const xLabel = xAxis === 'hand' ? 'Main' : 'Tournoi';
  const clickable = !!onHandClick && xAxis === 'hand';
  const shortRange = byDate && data.length > 0 && data[data.length - 1].time - data[0].time < 2 * DAY_MS;
  // Date of the last point at or before x (points are sorted by x).
  const timeAt = (x: number) => {
    let lo = 0;
    let hi = data.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (data[mid].x <= x) lo = mid;
      else hi = mid - 1;
    }
    return data[lo]?.time ?? 0;
  };
  const formatTick = (v: number) =>
    byDate ? (shortRange ? hourFormat : dayFormat).format(timeAt(v)) : v.toLocaleString('fr-FR');

  return (
    <div className={cn('relative h-[300px]', className)}>
      {/* Out of the flow: a flexible height is not a size percentages can refer to. */}
      <div className="absolute inset-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={mobile ? { top: 12, right: 0, bottom: 0, left: 8 } : { top: 16, right: 4, bottom: 4, left: 12 }}
            style={clickable ? { cursor: 'pointer' } : undefined}
            onClick={
              clickable
                ? (state) => {
                    const point = data[Number(state.activeIndex)];
                    if (point?.handId) onHandClick(point);
                  }
                : undefined
            }
          >
            <CartesianGrid vertical={false} stroke="var(--separator)" />
            <XAxis
              dataKey="x"
              type="number"
              domain={[0, 'dataMax']}
              minTickGap={28}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              tick={{ ...AXIS_TICK, fontSize: mobile ? 10 : 11 }}
              tickFormatter={formatTick}
            />
            <YAxis
              orientation="right"
              width={mobile ? 62 : 84}
              axisLine={false}
              tickLine={false}
              tickMargin={6}
              tick={{ ...AXIS_TICK, fontSize: mobile ? 10 : 11 }}
              tickFormatter={(v: number) => formatAmount(v, unit)}
            />
            <ReferenceLine y={0} stroke="rgb(var(--muted-foreground))" strokeOpacity={0.45} strokeDasharray="4 4" />
            {selectedX !== undefined && (
              <ReferenceLine x={selectedX} stroke="rgb(var(--primary))" strokeWidth={2} strokeDasharray="4 3" />
            )}
            <Tooltip
              cursor={{ stroke: 'rgb(var(--muted-foreground))', strokeOpacity: 0.35, strokeWidth: 1 }}
              contentStyle={{
                background: 'rgb(var(--elevated) / 0.94)',
                border: 'none',
                borderRadius: 12,
                boxShadow: '0 10px 30px rgb(0 0 0 / 0.18), inset 0 0 0 1px var(--glass-edge)',
                backdropFilter: 'blur(20px)',
                fontSize: 12,
                padding: '8px 12px',
              }}
              labelStyle={{ color: 'rgb(var(--muted-foreground))', marginBottom: 4 }}
              itemStyle={{ padding: 0 }}
              labelFormatter={(v) =>
                byDate
                  ? `${xLabel} #${Number(v).toLocaleString('fr-FR')} · ${fullFormat.format(timeAt(Number(v)))}`
                  : `${xLabel} #${Number(v).toLocaleString('fr-FR')}`
              }
              formatter={(v) => formatAmount(Number(v), unit)}
            />
            {/* The net last: it stays visible where it meets another curve. */}
            {[...visibleSeries].reverse().map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={precise ? 1.25 : s.key === 'net' ? 2.5 : 1.75}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0 }}
                type={precise ? 'linear' : 'basis'}
                hide={hidden.has(s.key)}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Series switched off in a legend. */
export function useHiddenSeries() {
  const [hidden, setHidden] = useState<ReadonlySet<SeriesKey>>(new Set());
  const toggle = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return { hidden, toggle };
}

interface ChartLegendProps {
  series: readonly SeriesKey[];
  hidden: ReadonlySet<SeriesKey>;
  onToggle: (key: SeriesKey) => void;
  /** Min / max of each curve over the full selection (the chart data is downsampled). */
  extremes?: CurveExtremes | null;
  unit: Unit;
  tournament?: boolean;
  className?: string;
}

/** Checkboxes showing and hiding the curves. */
export function ChartLegend({ series, hidden, onToggle, extremes, unit, tournament, className }: ChartLegendProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-5 gap-y-1.5', className)}>
      {SERIES.filter((s) => series.includes(s.key)).map((s) => {
        const on = !hidden.has(s.key);
        const range = extremes?.[s.key];
        return (
          <FloatingTip key={s.key} content={tournament && s.key === 'net' ? TOURNAMENT_NET_INFO : s.info}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onToggle(s.key)}
              className="flex items-center gap-2 rounded-[4px] py-0.5 text-left text-footnote font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span
                className={cn('flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border', !on && 'border-separator-strong')}
                style={on ? { backgroundColor: s.color, borderColor: s.color } : undefined}
              >
                {on && <Check className="size-2.5 text-background" strokeWidth={4} />}
              </span>
              <span className={cn(!on && 'text-muted-foreground')}>
                {s.label}
                {range && (
                  <span className="block text-caption-2 font-normal tabular-nums text-muted-foreground">
                    {formatAmount(range.min, unit)} à {formatAmount(range.max, unit)}
                  </span>
                )}
              </span>
            </button>
          </FloatingTip>
        );
      })}
    </div>
  );
}

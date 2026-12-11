'use client';

import { useState, type ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui/card';
import { FloatingTip } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-is-mobile';
import type { CurveExtremes, CurvePoint, Unit } from '@/lib/poker/stats';
import { cn, formatAmount, toneClass } from '@/lib/utils';

const SERIES = [
  {
    key: 'net',
    label: 'Net Won',
    color: 'rgb(var(--chart-net))',
    info: 'Gains réels cumulés, rake déduit : ce que vous avez réellement gagné ou perdu.',
  },
  {
    key: 'ev',
    label: 'All-In EV',
    color: 'rgb(var(--chart-ev))',
    info: 'Gains attendus : lors d\'un all-in avant la river, le résultat réel est remplacé par votre équité dans le pot. L\'écart avec Net Won mesure votre chance (variance).',
  },
  {
    key: 'showdown',
    label: 'Showdown',
    color: 'rgb(var(--chart-showdown))',
    info: 'Gains cumulés des mains allées jusqu\'à l\'abattage (cartes retournées). Reflète la force de vos mains et de vos value bets.',
  },
  {
    key: 'nonShowdown',
    label: 'Non-Showdown',
    color: 'rgb(var(--chart-non-showdown))',
    info: 'Gains cumulés des mains terminées sans abattage (un joueur a tout remporté car les autres se sont couchés). Reflète votre agressivité : vols, bluffs et blindes perdues.',
  },
] as const;

const TOURNAMENT_NET_INFO = 'Bénéfice cumulé tournoi par tournoi : gains encaissés moins buy-in payé.';

type SeriesKey = (typeof SERIES)[number]['key'];

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const hourFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const AXIS_TICK = { fill: 'rgb(var(--muted-foreground))' };

interface PerformanceChartProps {
  data: CurvePoint[];
  /** Min / max of each curve over the full selection (the chart data is downsampled). */
  extremes?: CurveExtremes | null;
  unit: Unit;
  xAxis: 'hand' | 'tournament';
  /** Label the X axis with the date of each hand / tournament instead of its number. */
  showDates?: boolean;
  series?: readonly SeriesKey[];
  /** Makes the chart clickable (hand curves only): called with the point under the cursor. */
  onHandClick?: (point: CurvePoint) => void;
  /** Hand number marked by a vertical line (the point picked on a phone). */
  selectedX?: number;
  /** View options (axis, unit) shown in the header. */
  controls?: ReactNode;
}

export function PerformanceChart({
  data,
  extremes,
  unit,
  xAxis,
  showDates: byDate = false,
  series,
  onHandClick,
  selectedX,
  controls,
}: PerformanceChartProps) {
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());
  const mobile = useIsMobile();
  const last = data[data.length - 1];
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

  const toggle = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3 max-md:p-4 max-md:pb-2">
        <div className="min-w-0">
          <h2 className="text-headline">Performance</h2>
          <p className="mt-0.5 text-footnote text-muted-foreground">
            Gains cumulés par {xAxis === 'hand' ? 'main jouée' : 'tournoi joué'}
            {clickable && (
              <>
                <span className="max-md:hidden"> · cliquez sur la courbe pour rejouer une main</span>
                <span className="md:hidden"> · touchez un point pour rejouer la main</span>
              </>
            )}
          </p>
        </div>
        {controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
      </div>

      <div className="grid grid-cols-2 gap-2 px-5 max-md:px-4 md:flex md:flex-wrap">
        {visibleSeries.map((s) => {
          const off = hidden.has(s.key);
          const value = last?.[s.key];
          return (
            <FloatingTip
              key={s.key}
              content={xAxis === 'tournament' && s.key === 'net' ? TOURNAMENT_NET_INFO : s.info}
              className="min-w-0 max-md:w-full"
            >
              <button
                type="button"
                aria-pressed={!off}
                onClick={() => toggle(s.key)}
                title={off ? `Afficher ${s.label}` : `Masquer ${s.label}`}
                className={cn(
                  'flex w-full min-w-0 flex-col gap-0.5 rounded-xl bg-fill-quaternary px-3 py-2 text-left transition-[opacity,background-color] hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 md:min-w-[11.5rem]',
                  off && 'opacity-40',
                )}
              >
                <span className="flex items-center gap-2 text-footnote">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="truncate font-medium">{s.label}</span>
                  {value !== undefined && (
                    <span className={cn('ml-auto shrink-0 font-medium tabular-nums', toneClass(value))}>{formatAmount(value, unit)}</span>
                  )}
                </span>
                {extremes && (
                  <span className="flex justify-between gap-3 text-caption-2 tabular-nums text-muted-foreground">
                    <span className="truncate">Min {formatAmount(extremes[s.key].min, unit)}</span>
                    <span className="truncate">Max {formatAmount(extremes[s.key].max, unit)}</span>
                  </span>
                )}
              </button>
            </FloatingTip>
          );
        })}
      </div>

      <div className="h-[460px] px-2 pb-3 max-md:h-[290px] max-md:px-0">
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
            {visibleSeries.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={s.key === 'net' ? 2.5 : 1.75}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0 }}
                type="basis"
                hide={hidden.has(s.key)}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

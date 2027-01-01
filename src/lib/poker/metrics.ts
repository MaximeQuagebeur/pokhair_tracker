import { formatAmount, formatNumber, signed } from '../utils';
import { isCashHand, type CurvePoint, type DashboardStats, type Unit } from './stats';
import type { SessionRow } from './tables';
import type { HandRecord } from './types';

/** Cash game figures that can be shown above the results chart, in display order. */
export const METRICS = [
  { key: 'net', label: 'Net' },
  { key: 'winrate', label: 'Winrate' },
  { key: 'netEv', label: 'Net EV' },
  { key: 'netPerHour', label: 'Net / h' },
  { key: 'handsPerHour', label: 'Mains / h' },
  { key: 'rake', label: 'Rake payé' },
  { key: 'hands', label: 'Mains' },
  { key: 'evWinrate', label: 'Winrate EV' },
  { key: 'netShowdown', label: 'Net showdown' },
  { key: 'netNonShowdown', label: 'Net hors showdown' },
  { key: 'bestSession', label: 'Meilleure session' },
  { key: 'mainLimit', label: 'Limite principale' },
] as const;
export type MetricKey = (typeof METRICS)[number]['key'];
export const DEFAULT_METRICS: MetricKey[] = ['net', 'winrate', 'netEv', 'netPerHour', 'handsPerHour', 'rake', 'hands'];

export interface Metric {
  key: string;
  label: string;
  value: string;
  /** Sign of a gain or a loss, null for a neutral figure. */
  tone: number | null;
}

interface MetricSource {
  stats: DashboardStats;
  unit: Unit;
  /** End of the cumulative curves. */
  last: CurvePoint | undefined;
  /** Every session together. */
  played: SessionRow | null;
  best: SessionRow | null;
  hands: HandRecord[];
}

function mainLimit(hands: HandRecord[]) {
  const counts = new Map<string, number>();
  for (const hand of hands) if (isCashHand(hand)) counts.set(hand.limit, (counts.get(hand.limit) ?? 0) + 1);
  return [...counts].reduce<[string, number] | null>((top, entry) => (!top || entry[1] > top[1] ? entry : top), null)?.[0] ?? '—';
}

export function cashMetrics({ stats, unit, last, played, best, hands }: MetricSource): Record<MetricKey, Metric> {
  const inUnit = (eur: number, bb: number) => (unit === 'eur' ? eur : bb);
  const gain = (value: number | null, suffix = '') =>
    value === null ? { value: '—', tone: null } : { value: signed(formatAmount(Math.round(value * 100) / 100, unit) + suffix, value), tone: value };
  const winrate = (value: number | null) => ({ value: value === null ? '—' : signed(formatNumber(value, 1, ' bb/100'), value), tone: value });
  const values: Record<MetricKey, { value: string; tone: number | null }> = {
    net: gain(inUnit(stats.net, stats.netBB)),
    winrate: winrate(stats.winrate),
    netEv: gain(inUnit(stats.ev, stats.evBB)),
    netPerHour: gain((unit === 'eur' ? played?.netPerHour : played?.bbPerHour) ?? null),
    handsPerHour: { value: formatNumber(played?.handsPerHour ?? null, 0), tone: null },
    rake: { value: formatAmount(Math.round(-inUnit(stats.rake, stats.rakeBB) * 100) / 100 || 0, unit), tone: null },
    hands: { value: stats.hands.toLocaleString('fr-FR'), tone: null },
    evWinrate: winrate(stats.evWinrate),
    netShowdown: gain(last?.showdown ?? 0),
    netNonShowdown: gain(last?.nonShowdown ?? 0),
    bestSession: gain(best && inUnit(best.stats.net, best.stats.netBB)),
    mainLimit: { value: mainLimit(hands), tone: null },
  };
  return Object.fromEntries(METRICS.map(({ key, label }) => [key, { key, label, ...values[key] }])) as Record<MetricKey, Metric>;
}

export function tournamentMetrics(stats: DashboardStats): Metric[] {
  return [
    { key: 'net', label: 'Net', value: signed(formatAmount(stats.net, 'eur'), stats.net), tone: stats.net },
    { key: 'roi', label: 'ROI', value: formatNumber(stats.roi, 1, ' %'), tone: stats.roi },
    { key: 'itm', label: 'ITM', value: formatNumber(stats.itm, 1, ' %'), tone: null },
    { key: 'tournaments', label: 'Tournois', value: stats.tournaments.toLocaleString('fr-FR'), tone: null },
    { key: 'hands', label: 'Mains', value: stats.hands.toLocaleString('fr-FR'), tone: null },
  ];
}

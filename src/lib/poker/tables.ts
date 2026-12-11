import { POSITIONS } from './positions';
import { computeStats, isCashHand, type DashboardStats } from './stats';
import type { HandRecord } from './types';

/** Rows of the dashboard tables: cash game hands grouped by session, position or stake. */

export const SESSION_GAP_OPTIONS = [
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 h' },
  { value: '120', label: '2 h' },
] as const;
export const DEFAULT_SESSION_GAP = 30;

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

export interface GroupRow {
  key: string;
  label: string;
  /** Natural position of the row: action order for positions, smallest stakes first for stakes. */
  order: number;
  stats: DashboardStats;
}

export interface SessionRow {
  key: string;
  /** Epoch ms of the first / last hand. */
  start: number;
  end: number;
  /** end - start: 0 for a one-hand session. */
  durationMs: number;
  /** Cash net in big blinds per hour of play (null when the duration is unknown). */
  bbPerHour: number | null;
  stats: DashboardStats;
}

const bbPerHour = (netBB: number, durationMs: number) => (durationMs > 0 ? netBB / (durationMs / HOUR_MS) : null);

function sessionRow(key: string, start: number, end: number, durationMs: number, hands: HandRecord[]): SessionRow {
  const stats = computeStats(hands);
  return { key, start, end, durationMs, bbPerHour: bbPerHour(stats.netBB, durationMs), stats };
}

export interface SessionTable {
  /** Chronological. */
  rows: SessionRow[];
  /** All the sessions together: `durationMs` is the time actually played, breaks excluded. */
  total: SessionRow | null;
}

/** A session ends when no hand was dealt for more than `gapMinutes`. */
export function buildSessions(hands: HandRecord[], gapMinutes = DEFAULT_SESSION_GAP): SessionTable {
  const cash = hands.filter(isCashHand).sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  const groups: HandRecord[][] = [];
  for (const hand of cash) {
    const current = groups.at(-1);
    if (current && hand.timestamp - current[current.length - 1].timestamp <= gapMinutes * MINUTE_MS) current.push(hand);
    else groups.push([hand]);
  }
  const rows = groups.map((group) => {
    const start = group[0].timestamp;
    const end = group[group.length - 1].timestamp;
    return sessionRow(String(start), start, end, end - start, group);
  });
  if (!rows.length) return { rows, total: null };
  const played = rows.reduce((sum, r) => sum + r.durationMs, 0);
  return { rows, total: sessionRow('total', rows[0].start, rows[rows.length - 1].end, played, cash) };
}

function groupBy(hands: HandRecord[], keyOf: (hand: HandRecord) => string): Map<string, HandRecord[]> {
  const groups = new Map<string, HandRecord[]>();
  for (const hand of hands.filter(isCashHand)) {
    const key = keyOf(hand);
    const group = groups.get(key);
    if (group) group.push(hand);
    else groups.set(key, [hand]);
  }
  return groups;
}

const UNKNOWN_POSITION = '?';

/** One row per position played, in preflop action order. */
export function positionRows(hands: HandRecord[]): GroupRow[] {
  const groups = groupBy(hands, (h) => h.heroPosition ?? UNKNOWN_POSITION);
  return [...POSITIONS, UNKNOWN_POSITION].flatMap((position, order) => {
    const group = groups.get(position);
    if (!group) return [];
    return [{ key: position, label: position === UNKNOWN_POSITION ? 'Inconnue' : position, order, stats: computeStats(group) }];
  });
}

/** 0,01 · 0,10 · 0,025 · 1 · 1,50 */
const formatBlind = (value: number) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 3 });

/** "NL2 - 0,01/0,02€ (5 max)": the table size is left out of records that do not have it. */
export function stakeLabel(hand: HandRecord): string {
  const size = hand.maxSeats ? ` (${hand.maxSeats} max)` : '';
  return `${hand.limit} - ${formatBlind(hand.smallBlind)}/${formatBlind(hand.bigBlind)}€${size}`;
}

/** One row per stake and table size, smallest stakes first. */
export function stakeRows(hands: HandRecord[]): GroupRow[] {
  const groups = [...groupBy(hands, (h) => `${h.limit}|${h.maxSeats ?? 0}`).entries()];
  return groups
    .sort(
      ([, a], [, b]) =>
        a[0].bigBlind - b[0].bigBlind || a[0].limit.localeCompare(b[0].limit) || (a[0].maxSeats ?? 0) - (b[0].maxSeats ?? 0),
    )
    .map(([key, group], order) => ({ key, label: stakeLabel(group[0]), order, stats: computeStats(group) }));
}

/** Every cash hand together, for the last row of the position and stake tables. */
export function totalRow(hands: HandRecord[]): GroupRow | null {
  const cash = hands.filter(isCashHand);
  return cash.length ? { key: 'total', label: 'Total', order: 0, stats: computeStats(cash) } : null;
}

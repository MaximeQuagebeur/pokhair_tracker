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

/** Size of the rows of the sessions table. */
export type SessionGrouping = 'session' | 'day' | 'month' | 'year';

/** One session, or the sessions started the same day / month / year. */
export interface SessionRow {
  key: string;
  /** Epoch ms of the first / last hand. */
  start: number;
  end: number;
  /** Time played, breaks between sessions excluded: 0 for a one-hand session. */
  durationMs: number;
  sessions: number;
  /** Distinct tables. */
  tables: number;
  /** Per hour of play (null when the duration is unknown). */
  bbPerHour: number | null;
  netPerHour: number | null;
  handsPerHour: number | null;
  stats: DashboardStats;
}

const perHour = (value: number, durationMs: number) => (durationMs > 0 ? value / (durationMs / HOUR_MS) : null);

const sessionDuration = (session: HandRecord[]) => session[session.length - 1].timestamp - session[0].timestamp;

/** Row of one or several chronological sessions. */
function sessionRow(key: string, sessions: HandRecord[][]): SessionRow {
  const hands = sessions.flat();
  const stats = computeStats(hands);
  const durationMs = sessions.reduce((sum, session) => sum + sessionDuration(session), 0);
  return {
    key,
    start: hands[0].timestamp,
    end: hands[hands.length - 1].timestamp,
    durationMs,
    sessions: sessions.length,
    tables: new Set(hands.map((h) => h.table)).size,
    bbPerHour: perHour(stats.netBB, durationMs),
    netPerHour: perHour(stats.net, durationMs),
    handsPerHour: perHour(stats.hands, durationMs),
    stats,
  };
}

/** Local day, month or year of a date. */
function periodKey(time: number, grouping: Exclude<SessionGrouping, 'session'>) {
  const date = new Date(time);
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.slice(0, { year: 1, month: 2, day: 3 }[grouping]).join('-');
}

export interface SessionTable {
  /** Chronological. */
  rows: SessionRow[];
  /** All the sessions together: `durationMs` is the time actually played, breaks excluded. */
  total: SessionRow | null;
}

/**
 * A session ends when no hand was dealt for more than `gapMinutes`. Grouped by period, a session belongs to the one
 * it started in, even when it goes past midnight.
 */
export function buildSessions(hands: HandRecord[], gapMinutes = DEFAULT_SESSION_GAP, grouping: SessionGrouping = 'session'): SessionTable {
  const cash = hands.filter(isCashHand).sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  const groups: HandRecord[][] = [];
  for (const hand of cash) {
    const current = groups.at(-1);
    if (current && hand.timestamp - current[current.length - 1].timestamp <= gapMinutes * MINUTE_MS) current.push(hand);
    else groups.push([hand]);
  }
  if (!groups.length) return { rows: [], total: null };
  const periods = new Map<string, HandRecord[][]>();
  for (const group of groups) {
    const start = group[0].timestamp;
    const key = grouping === 'session' ? String(start) : periodKey(start, grouping);
    const period = periods.get(key);
    if (period) period.push(group);
    else periods.set(key, [group]);
  }
  return { rows: [...periods].map(([key, sessions]) => sessionRow(key, sessions)), total: sessionRow('total', groups) };
}

export interface SessionRecords {
  best: SessionRow | null;
  /** Longest run of winning sessions. */
  winStreak: number;
}

/** `rows`: one per session, chronological. */
export function sessionRecords(rows: SessionRow[]): SessionRecords {
  let best: SessionRow | null = null;
  let streak = 0;
  let winStreak = 0;
  for (const row of rows) {
    if (row.stats.net > (best?.stats.net ?? 0)) best = row;
    streak = row.stats.net > 0 ? streak + 1 : 0;
    winStreak = Math.max(winStreak, streak);
  }
  return { best, winStreak };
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

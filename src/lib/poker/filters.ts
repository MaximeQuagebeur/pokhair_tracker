import type { GameType, HandRecord, Room, TournamentRecord } from './types';

export type DateRange = 'all' | 'today' | 'yesterday' | '24h' | '48h' | '7d' | '30d' | '90d' | 'month' | 'lastMonth' | 'year' | 'custom';
export type GameFilter = 'all' | GameType;
export type RoomFilter = 'all' | Room;

/** Choice of a filter control. */
export interface FilterOption<T extends string> {
  value: T;
  label: string;
  /** Text of the active filter chip when `label` needs more context. */
  short?: string;
}

export interface HandFilters {
  date: DateRange;
  /** `YYYY-MM-DD` (local), used when `date === 'custom'`. */
  from?: string;
  to?: string;
  game: GameFilter;
  /** `'all'` or a value of `HandRecord.limit`. */
  limit: string;
  /** Keep only the N most recent matching hands (0 / undefined = all). */
  lastN?: number;
  /** Undefined (filters persisted before Betclic support) = all rooms. */
  room?: RoomFilter;
}

/** Filters shared by the dashboard and the hand history (the room is global too, see useRoomStore). */
export interface ScopeFilters {
  date: DateRange;
  from: string;
  to: string;
  game: GameFilter;
  limit: string;
  lastN: number;
}

export const DEFAULT_SCOPE: ScopeFilters = { date: 'all', from: '', to: '', game: 'all', limit: 'all', lastN: 0 };

export const ROOM_OPTIONS: FilterOption<RoomFilter>[] = [
  { value: 'winamax', label: 'Winamax' },
  { value: 'betclic', label: 'Betclic' },
  { value: 'all', label: 'Toutes' },
];

export const roomOf = (item: { room?: Room }): Room => item.room ?? 'winamax';
export const matchesRoom = (item: { room?: Room }, room: RoomFilter = 'all') => room === 'all' || roomOf(item) === room;

export const DATE_OPTIONS: FilterOption<DateRange>[] = [
  { value: 'all', label: 'Toutes les dates' },
  { value: 'today', label: "Aujourd'hui" },
  { value: 'yesterday', label: 'Hier' },
  { value: '24h', label: 'Dernières 24 h' },
  { value: '48h', label: 'Dernières 48 h' },
  { value: '7d', label: '7 derniers jours' },
  { value: '30d', label: '30 derniers jours' },
  { value: '90d', label: '90 derniers jours' },
  { value: 'month', label: 'Ce mois-ci' },
  { value: 'lastMonth', label: 'Mois dernier' },
  { value: 'year', label: 'Cette année' },
  { value: 'custom', label: 'Personnalisée' },
];

export const GAME_OPTIONS: FilterOption<GameFilter>[] = [
  { value: 'all', label: 'Tous les jeux' },
  { value: 'cash', label: 'Cash Game' },
  { value: 'tournament', label: 'Tournoi', short: 'Tournois' },
  { value: 'expresso', label: 'Expresso' },
];

const DAY_MS = 86_400_000;

/** [start, end) in epoch ms, using the local timezone. `from` / `to` (`YYYY-MM-DD`) bound the custom range. */
export function dateBounds(range: DateRange, now: Date, from = '', to = ''): [number, number] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const parseDay = (s: string, offset = 0) => {
    const [yy, mm, dd] = s.split('-').map(Number);
    return yy ? new Date(yy, mm - 1, dd + offset).getTime() : NaN;
  };
  switch (range) {
    case 'today':
      return [new Date(y, m, d).getTime(), Infinity];
    case 'yesterday':
      return [new Date(y, m, d - 1).getTime(), new Date(y, m, d).getTime()];
    case '24h':
      return [now.getTime() - DAY_MS, Infinity];
    case '48h':
      return [now.getTime() - 2 * DAY_MS, Infinity];
    case '7d':
      return [new Date(y, m, d - 6).getTime(), Infinity];
    case '30d':
      return [new Date(y, m, d - 29).getTime(), Infinity];
    case '90d':
      return [new Date(y, m, d - 89).getTime(), Infinity];
    case 'lastMonth':
      return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
    case 'month':
      return [new Date(y, m, 1).getTime(), Infinity];
    case 'year':
      return [new Date(y, 0, 1).getTime(), Infinity];
    case 'custom': {
      const start = parseDay(from);
      const end = parseDay(to, 1);
      return [Number.isNaN(start) ? -Infinity : start, Number.isNaN(end) ? Infinity : end];
    }
    default:
      return [-Infinity, Infinity];
  }
}

/** The `n` most recent hands, oldest first (all of them when `n` is 0). */
export function lastHands<T extends HandRecord>(hands: T[], n = 0): T[] {
  if (!(n > 0) || hands.length <= n) return hands;
  return hands
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
    .slice(-n);
}

export function filterHands(hands: HandRecord[], filters: HandFilters, now = new Date()): HandRecord[] {
  const [start, end] = dateBounds(filters.date, now, filters.from, filters.to);
  const matching = hands.filter(
    (h) =>
      h.timestamp >= start &&
      h.timestamp < end &&
      matchesRoom(h, filters.room) &&
      (filters.game === 'all' || h.gameType === filters.game) &&
      (filters.limit === 'all' || h.limit === filters.limit),
  );
  return lastHands(matching, filters.lastN);
}

/** `since`: tournaments ending before it are dropped (time window of the last N hands). */
export function filterTournaments(
  tournaments: TournamentRecord[],
  filters: HandFilters,
  now = new Date(),
  since = -Infinity,
): TournamentRecord[] {
  const [start, end] = dateBounds(filters.date, now, filters.from, filters.to);
  return tournaments.filter(
    (t) =>
      t.startTime >= start &&
      t.startTime < end &&
      t.endTime >= since &&
      matchesRoom(t, filters.room) &&
      (filters.game === 'all' || t.gameType === filters.game) &&
      (filters.limit === 'all' || t.limit === filters.limit),
  );
}

const GAME_ORDER: Record<GameType, number> = { cash: 0, expresso: 1, tournament: 2 };
const limitValue = (limit: string) => Number.parseFloat(limit.replace(/^\D+/, '').replace(',', '.')) || 0;

/** Distinct limits present in hands and tournaments for the selected game and room, sorted by game then stake. */
export function availableLimits(
  hands: HandRecord[],
  tournaments: TournamentRecord[],
  game: GameFilter,
  room: RoomFilter = 'all',
): string[] {
  const limits = new Map<string, GameType>();
  for (const item of [...hands, ...tournaments]) {
    if ((game === 'all' || item.gameType === game) && matchesRoom(item, room)) limits.set(item.limit, item.gameType);
  }
  return [...limits.entries()]
    .sort(([a, ga], [b, gb]) => GAME_ORDER[ga] - GAME_ORDER[gb] || limitValue(a) - limitValue(b) || a.localeCompare(b))
    .map(([limit]) => limit);
}

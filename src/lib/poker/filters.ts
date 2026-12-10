import type { GameType, HandRecord, Room, TournamentRecord } from './types';

export type DateRange = 'today' | 'yesterday' | 'month' | 'year' | 'all';
export type GameFilter = 'all' | GameType;
export type RoomFilter = 'all' | Room;

export interface HandFilters {
  date: DateRange;
  game: GameFilter;
  /** `'all'` or a value of `HandRecord.limit`. */
  limit: string;
  /** Keep only the N most recent matching hands (0 / undefined = all). */
  lastN?: number;
  /** Undefined (filters persisted before Betclic support) = all rooms. */
  room?: RoomFilter;
}

export const ROOM_OPTIONS: { value: RoomFilter; label: string }[] = [
  { value: 'winamax', label: 'Winamax' },
  { value: 'betclic', label: 'Betclic' },
  { value: 'all', label: 'Toutes' },
];

export const roomOf = (item: { room?: Room }): Room => item.room ?? 'winamax';
export const matchesRoom = (item: { room?: Room }, room: RoomFilter = 'all') => room === 'all' || roomOf(item) === room;

export const DATE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: 'today', label: "Aujourd'hui" },
  { value: 'yesterday', label: 'Hier' },
  { value: 'month', label: 'Ce mois' },
  { value: 'year', label: 'Cette année' },
  { value: 'all', label: 'Tout' },
];

export const GAME_OPTIONS: { value: GameFilter; label: string }[] = [
  { value: 'cash', label: 'Cash Game' },
  { value: 'tournament', label: 'Tournoi' },
  { value: 'expresso', label: 'Expresso' },
  { value: 'all', label: 'Tout' },
];

/** [start, end) in epoch ms, using the local timezone. */
function dateBounds(range: DateRange, now: Date): [number, number] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (range) {
    case 'today':
      return [new Date(y, m, d).getTime(), Infinity];
    case 'yesterday':
      return [new Date(y, m, d - 1).getTime(), new Date(y, m, d).getTime()];
    case 'month':
      return [new Date(y, m, 1).getTime(), Infinity];
    case 'year':
      return [new Date(y, 0, 1).getTime(), Infinity];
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
  const [start, end] = dateBounds(filters.date, now);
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
  const [start, end] = dateBounds(filters.date, now);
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

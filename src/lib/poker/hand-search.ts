import { handClass } from './cards';
import {
  dateBounds,
  DEFAULT_SCOPE,
  lastHands,
  matchesRoom,
  type DateRange,
  type FilterOption,
  type GameFilter,
  type RoomFilter,
  type ScopeFilters,
} from './filters';
import { POSITIONS } from './positions';
import type { EndStreet, HandRecord, Position } from './types';

export type ResultFilter = 'all' | 'won' | 'lost';
export type PreflopFilter = 'all' | 'vpip' | 'pfr' | 'threeBet' | 'foldToThreeBet' | 'steal' | 'allIn';
export type EndingFilter = 'all' | EndStreet;
export type PotFilter = 'all' | 'small' | 'medium' | 'large';
export type PlayersFilter = 'all' | 'headsUp' | 'multiway';
export type SortKey = 'date' | 'net' | 'netBB';
export type SortDir = 'asc' | 'desc';

export interface HandSearchFilters {
  /** Global room selection (useRoomStore); undefined = all rooms. */
  room?: RoomFilter;
  game: GameFilter;
  limit: string;
  result: ResultFilter;
  position: 'all' | Position;
  preflop: PreflopFilter;
  ending: EndingFilter;
  pot: PotFilter;
  players: PlayersFilter;
  /** `all`, `none` (hands without any tag) or the id of a hand tag. */
  tag: string;
  /** Starting hand classes ("AA", "AKs", "T9o"); empty = every hand. */
  startingHands: string[];
  /** Free text: hand ID, starting hand ("AKs", "AK"), player or table name. */
  query: string;
  /** Only the N most recent matching hands (0 = all). */
  lastN: number;
  date: DateRange;
  /** `YYYY-MM-DD` (local), used when `date === 'custom'`. */
  from: string;
  to: string;
  sortKey: SortKey;
  sortDir: SortDir;
}

/** Filters of the hand history only (the scope filters are shared with the dashboard). */
export type HandOnlyFilters = Omit<HandSearchFilters, 'room' | keyof ScopeFilters>;

export const DEFAULT_HAND_FILTERS: HandOnlyFilters = {
  result: 'all',
  position: 'all',
  preflop: 'all',
  ending: 'all',
  pot: 'all',
  players: 'all',
  tag: 'all',
  startingHands: [],
  query: '',
  sortKey: 'date',
  sortDir: 'desc',
};

export const DEFAULT_HAND_SEARCH: HandSearchFilters = { ...DEFAULT_SCOPE, ...DEFAULT_HAND_FILTERS };

export const RESULT_OPTIONS: FilterOption<ResultFilter>[] = [
  { value: 'all', label: 'Tous les résultats' },
  { value: 'won', label: 'Gagnantes', short: 'Mains gagnantes' },
  { value: 'lost', label: 'Perdantes', short: 'Mains perdantes' },
];

export const POSITION_OPTIONS: FilterOption<'all' | Position>[] = [
  { value: 'all', label: 'Toutes les positions' },
  ...POSITIONS.map((p) => ({ value: p, label: p })),
];

export const PREFLOP_OPTIONS: FilterOption<PreflopFilter>[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'vpip', label: 'Limp / call', short: 'VPIP sans relance' },
  { value: 'pfr', label: 'Relance (PFR)', short: 'Relance préflop' },
  { value: 'threeBet', label: '3-Bet' },
  { value: 'foldToThreeBet', label: 'Fold au 3-Bet', short: 'Fold face au 3-Bet' },
  { value: 'steal', label: 'Steal', short: 'Vol de blinds' },
  { value: 'allIn', label: 'All-in' },
];

export const ENDING_OPTIONS: FilterOption<EndingFilter>[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'preflop', label: 'Préflop', short: 'Finies préflop' },
  { value: 'flop', label: 'Flop', short: 'Finies au flop' },
  { value: 'turn', label: 'Turn', short: 'Finies à la turn' },
  { value: 'river', label: 'River', short: 'Finies à la river' },
  { value: 'showdown', label: 'Abattage', short: 'Abattage' },
];

export const POT_OPTIONS: FilterOption<PotFilter>[] = [
  { value: 'all', label: 'Tous' },
  { value: 'small', label: '< 10 bb', short: 'Petits pots' },
  { value: 'medium', label: '10 – 50 bb', short: 'Pots moyens' },
  { value: 'large', label: '> 50 bb', short: 'Gros pots' },
];

export const PLAYERS_OPTIONS: FilterOption<PlayersFilter>[] = [
  { value: 'all', label: 'Tous' },
  { value: 'headsUp', label: 'Heads-up' },
  { value: 'multiway', label: 'Multiway', short: 'Multiway (3+)' },
];

export const SORT_OPTIONS: FilterOption<`${SortKey}-${SortDir}`>[] = [
  { value: 'date-desc', label: 'Plus récentes' },
  { value: 'date-asc', label: 'Plus anciennes' },
  { value: 'net-desc', label: 'Plus gros gains (€)' },
  { value: 'net-asc', label: 'Plus grosses pertes (€)' },
  { value: 'netBB-desc', label: 'Plus gros gains (bb)' },
  { value: 'netBB-asc', label: 'Plus grosses pertes (bb)' },
];

const toBB = (h: HandRecord, value: number) => (h.bigBlind > 0 ? value / h.bigBlind : 0);
export const netBB = (h: HandRecord) => toBB(h, h.net);
export const potBB = (h: HandRecord) => toBB(h, h.pot);

function matchesPreflop(h: HandRecord, filter: PreflopFilter): boolean {
  switch (filter) {
    case 'vpip':
      return h.vpip && !h.pfr;
    case 'pfr':
      return h.pfr;
    case 'threeBet':
      return h.threeBet;
    case 'foldToThreeBet':
      return h.foldToThreeBet;
    case 'steal':
      return h.steal;
    case 'allIn':
      return h.heroAllIn;
    default:
      return true;
  }
}

function matchesPot(h: HandRecord, filter: PotFilter): boolean {
  const bb = potBB(h);
  if (filter === 'small') return bb < 10;
  if (filter === 'medium') return bb >= 10 && bb <= 50;
  if (filter === 'large') return bb > 50;
  return true;
}

function matchesPlayers(h: HandRecord, filter: PlayersFilter): boolean {
  if (filter === 'headsUp') return h.playersInPot === 2;
  if (filter === 'multiway') return h.playersInPot >= 3;
  return true;
}

function matchesTag(
  h: HandRecord,
  tag: string,
  tagsByHand: ReadonlyMap<string, readonly string[]> | undefined,
): boolean {
  if (tag === 'all') return true;
  const tags = tagsByHand?.get(h.id);
  return tag === 'none' ? !tags?.length : !!tags?.includes(tag);
}

export interface SearchContext {
  now?: Date;
  /** Tag ids of each tagged hand (hands absent from the map carry no tag). */
  tagsByHand?: ReadonlyMap<string, readonly string[]>;
  /** Hand kept in the result whatever the filters say: the one being replayed while its tags change. */
  keepId?: string | null;
}

/** Free-text search: starting hand ("AKs", or "AK" for both suits), player or table name. */
function matchesQuery(h: HandRecord, query: string) {
  if (!query) return true;
  const cls = (handClass(h.heroCards) ?? '').toLowerCase();
  if (cls && (cls === query || (query.length >= 2 && cls.startsWith(query)))) return true;
  return (
    h.table.toLowerCase().includes(query) ||
    h.hero.toLowerCase().includes(query) ||
    (h.opponents ?? []).some((o) => o.name.toLowerCase().includes(query))
  );
}

export function searchHands(
  hands: HandRecord[],
  f: HandSearchFilters,
  { now = new Date(), tagsByHand, keepId }: SearchContext = {},
): HandRecord[] {
  const query = f.query.trim().toLowerCase().replace(/^#/, '');
  // A hand ID (6+ characters) is looked up in every hand, whatever the other filters.
  if (query.length >= 6 && hands.some((h) => h.id.toLowerCase().includes(query))) {
    return sortHands(
      hands.filter((h) => h.id.toLowerCase().includes(query)),
      f,
    );
  }
  const [start, end] = dateBounds(f.date, now, f.from, f.to);
  const range = f.startingHands.length ? new Set(f.startingHands) : null;
  const matching = hands.filter(
    (h) =>
      h.timestamp >= start &&
      h.timestamp < end &&
      matchesRoom(h, f.room) &&
      (f.game === 'all' || h.gameType === f.game) &&
      (f.limit === 'all' || h.limit === f.limit) &&
      (f.result === 'all' || (f.result === 'won' ? h.net > 0 : h.net < 0)) &&
      (f.position === 'all' || h.heroPosition === f.position) &&
      (f.ending === 'all' || h.endStreet === f.ending) &&
      matchesPreflop(h, f.preflop) &&
      matchesPot(h, f.pot) &&
      matchesPlayers(h, f.players) &&
      matchesTag(h, f.tag, tagsByHand) &&
      (!range || range.has(handClass(h.heroCards) ?? '')) &&
      matchesQuery(h, query),
  );
  const found = lastHands(matching, f.lastN);
  const kept = keepId && !found.some((h) => h.id === keepId) ? hands.find((h) => h.id === keepId) : undefined;
  return sortHands(kept ? [...found, kept] : found, f);
}

function sortHands(result: HandRecord[], f: Pick<HandSearchFilters, 'sortKey' | 'sortDir'>) {
  const value =
    f.sortKey === 'date' ? (h: HandRecord) => h.timestamp : f.sortKey === 'net' ? (h: HandRecord) => h.net : netBB;
  const dir = f.sortDir === 'asc' ? 1 : -1;
  return result.sort((a, b) => dir * (value(a) - value(b) || a.timestamp - b.timestamp || a.id.localeCompare(b.id)));
}

import { matchesRoom, roomOf, type GameFilter, type RoomFilter } from './filters';
import type { SortDir } from './hand-search';
import { OPPONENT_FLAGS, type HandOpponent, type HandRecord, type OpponentFlag, type Room } from './types';

/** Directory id of a player: names are only unique within a room. */
export const playerKey = (room: Room, name: string) => `${room}:${name}`;

export function parsePlayerKey(key: string): { room: Room; name: string } | null {
  const i = key.indexOf(':');
  const room = key.slice(0, i);
  const name = key.slice(i + 1);
  return name && (room === 'winamax' || room === 'betclic') ? { room, name } : null;
}

export interface PlayerSummary {
  key: string;
  room: Room;
  name: string;
  hands: number;
  firstSeen: number;
  lastSeen: number;
  /** Number of hands where each flag is set. */
  counts: Record<OpponentFlag, number>;
  postflopAggression: number;
  postflopCalls: number;
  /** Winrate base: tournament chips are not money. */
  cashHands: number;
  cashNet: number;
  cashNetBB: number;
}

export interface PlayerScope {
  room?: RoomFilter;
  game?: GameFilter;
}

const inScope = (h: HandRecord, scope: PlayerScope) =>
  matchesRoom(h, scope.room) && (!scope.game || scope.game === 'all' || h.gameType === scope.game);

function emptySummary(room: Room, name: string): PlayerSummary {
  return {
    key: playerKey(room, name),
    room,
    name,
    hands: 0,
    firstSeen: Infinity,
    lastSeen: -Infinity,
    counts: Object.fromEntries(OPPONENT_FLAGS.map((f) => [f, 0])) as Record<OpponentFlag, number>,
    postflopAggression: 0,
    postflopCalls: 0,
    cashHands: 0,
    cashNet: 0,
    cashNetBB: 0,
  };
}

function addHand(s: PlayerSummary, h: HandRecord, o: HandOpponent) {
  s.hands++;
  s.firstSeen = Math.min(s.firstSeen, h.timestamp);
  s.lastSeen = Math.max(s.lastSeen, h.timestamp);
  for (const flag of OPPONENT_FLAGS) if (o[flag]) s.counts[flag]++;
  s.postflopAggression += o.postflopAggression ?? 0;
  s.postflopCalls += o.postflopCalls ?? 0;
  if (h.gameType === 'cash') {
    s.cashHands++;
    s.cashNet += o.net;
    if (h.bigBlind > 0) s.cashNetBB += o.net / h.bigBlind;
  }
}

const INCOGNITO_RE = /^incognito\s+[1-6]$/i;
const isIncognitoName = (name: string) => INCOGNITO_RE.test(name.trim());

/** Every opponent met in the hands of the scope. */
export function aggregatePlayers(hands: HandRecord[], scope: PlayerScope = {}): PlayerSummary[] {
  const players = new Map<string, PlayerSummary>();
  for (const h of hands) {
    if (!h.opponents?.length || !inScope(h, scope)) continue;
    const room = roomOf(h);
    for (const o of h.opponents) {
      if (isIncognitoName(o.name)) continue;
      const key = playerKey(room, o.name);
      let s = players.get(key);
      if (!s) players.set(key, (s = emptySummary(room, o.name)));
      addHand(s, h, o);
    }
  }
  return [...players.values()];
}

export interface PlayerHand {
  hand: HandRecord;
  opponent: HandOpponent;
}

/** Hands where the player was dealt in, most recent first. */
export function playerHands(hands: HandRecord[], room: Room, name: string, game: GameFilter = 'all'): PlayerHand[] {
  const result: PlayerHand[] = [];
  for (const hand of hands) {
    if (roomOf(hand) !== room || !inScope(hand, { game })) continue;
    const opponent = hand.opponents?.find((o) => o.name === name);
    if (opponent) result.push({ hand, opponent });
  }
  return result.sort((a, b) => b.hand.timestamp - a.hand.timestamp || b.hand.id.localeCompare(a.hand.id));
}

export function summarizePlayer(room: Room, name: string, entries: PlayerHand[]): PlayerSummary {
  const s = emptySummary(room, name);
  for (const { hand, opponent } of entries) addHand(s, hand, opponent);
  return s;
}

export interface Ratio {
  count: number;
  total: number;
  /** % (null without any occurrence of the situation). */
  pct: number | null;
}

const ratio = (count: number, total: number): Ratio => ({ count, total, pct: total > 0 ? (count / total) * 100 : null });

export function playerStats(s: PlayerSummary) {
  const c = s.counts;
  return {
    vpip: ratio(c.vpip, s.hands),
    pfr: ratio(c.pfr, s.hands),
    limp: ratio(c.limp, s.hands),
    threeBet: ratio(c.threeBet, c.threeBetOpportunity),
    foldToThreeBet: ratio(c.foldToThreeBet, c.threeBetFaced),
    steal: ratio(c.steal, c.stealOpportunity),
    foldToSteal: ratio(c.foldToSteal, c.stealFaced),
    cbet: ratio(c.cbet, c.cbetOpportunity),
    foldToCbet: ratio(c.foldToCbet, c.cbetFaced),
    wtsd: ratio(c.showdown, c.sawFlop),
    wsd: ratio(c.wonAtShowdown, c.showdown),
    af: s.postflopCalls > 0 ? s.postflopAggression / s.postflopCalls : null,
    /** bb/100 over cash hands. */
    winrate: s.cashHands > 0 ? (s.cashNetBB / s.cashHands) * 100 : null,
  };
}
export type PlayerStats = ReturnType<typeof playerStats>;

export type PlayerSortKey = 'name' | 'hands' | 'vpip' | 'pfr' | 'threeBet' | 'af' | 'wtsd' | 'winrate' | 'lastSeen';

export interface PlayerRow {
  summary: PlayerSummary;
  stats: PlayerStats;
  /** Lowercased name without accents. */
  searchKey: string;
}

const foldText = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const playerRows = (summaries: PlayerSummary[]): PlayerRow[] =>
  summaries.map((summary) => ({ summary, stats: playerStats(summary), searchKey: foldText(summary.name) }));

/** Case and accent insensitive substring search. */
export function searchPlayers(rows: PlayerRow[], query: string): PlayerRow[] {
  const q = foldText(query.trim());
  return q ? rows.filter((r) => r.searchKey.includes(q)) : rows;
}

function sortValue(row: PlayerRow, key: Exclude<PlayerSortKey, 'name'>): number | null {
  switch (key) {
    case 'hands':
      return row.summary.hands;
    case 'lastSeen':
      return row.summary.lastSeen;
    case 'af':
    case 'winrate':
      return row.stats[key];
    default:
      return row.stats[key].pct;
  }
}

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** Sorted rows; players without the stat (situation never met) always come last. */
export function sortPlayers(rows: PlayerRow[], key: PlayerSortKey, dir: SortDir): PlayerRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a: PlayerRow, b: PlayerRow) => collator.compare(a.summary.name, b.summary.name);
  if (key === 'name') return rows.slice().sort((a, b) => sign * byName(a, b));
  return rows.slice().sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1;
    return sign * (va - vb) || b.summary.hands - a.summary.hands || byName(a, b);
  });
}

import { cardToString, parseCard } from '../poker/cards';
import { parseRangeText, rangeLabel, rangeToText } from '../ranges/engine';
import { RANGE_RANKS } from '../ranges/types';

/**
 * Hand-versus-range equity. Cards use the encoding of `poker/cards` (rank * 4 + suit); a range is a weight (0..1)
 * for each of the 1326 combos. Free of DOM and React dependencies: it also runs in the worker.
 */

export const COMBOS = 1326;
export const CELLS = 169;
export type Weights = Float32Array;

const HIGH = new Int8Array(8192);
const TOP2 = new Uint16Array(8192);
const TOP3 = new Uint16Array(8192);
const TOP5 = new Uint16Array(8192);
/** High rank of the straight held by a rank mask (3 = wheel), 0 without one. */
const STRAIGHT = new Int8Array(8192);

function topBits(mask: number, count: number) {
  let out = 0;
  for (let left = count; left > 0 && mask; left--) {
    const bit = 1 << (31 - Math.clz32(mask));
    out |= bit;
    mask ^= bit;
  }
  return out;
}

for (let mask = 1; mask < 8192; mask++) {
  HIGH[mask] = 31 - Math.clz32(mask);
  TOP2[mask] = topBits(mask, 2);
  TOP3[mask] = topBits(mask, 3);
  TOP5[mask] = topBits(mask, 5);
  for (let high = 12; high >= 4 && !STRAIGHT[mask]; high--) if (((mask >> (high - 4)) & 31) === 31) STRAIGHT[mask] = high;
  if (!STRAIGHT[mask] && (mask & 0x100f) === 0x100f) STRAIGHT[mask] = 3;
}

/**
 * Comparable score of the best hand among the first `n` (<= 7) cards: category << 20 | tie-break.
 * Bit-mask evaluator, several times faster than `poker/cards.evaluate`: a multiway spot needs up to 150M showdowns.
 */
export function score(cards: ArrayLike<number>, n: number): number {
  let m1 = 0;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  let suits = 0;
  for (let i = 0; i < n; i++) {
    const bit = 1 << (cards[i] >> 2);
    m4 |= m3 & bit;
    m3 |= m2 & bit;
    m2 |= m1 & bit;
    m1 |= bit;
    suits += 1 << ((cards[i] & 3) << 2);
  }
  const flush = (suits + 0x3333) & 0x8888;
  if (flush) {
    const suit = flush & 0x8 ? 0 : flush & 0x80 ? 1 : flush & 0x800 ? 2 : 3;
    let mask = 0;
    for (let i = 0; i < n; i++) if ((cards[i] & 3) === suit) mask |= 1 << (cards[i] >> 2);
    // Quads and full houses cannot coexist with a flush in 7 cards.
    return STRAIGHT[mask] ? (8 << 20) | STRAIGHT[mask] : (5 << 20) | TOP5[mask];
  }
  if (m4) {
    const quad = HIGH[m4];
    return (7 << 20) | (quad << 4) | HIGH[m1 ^ (1 << quad)];
  }
  if (m3) {
    const trips = HIGH[m3];
    const pairs = m2 ^ (1 << trips);
    if (pairs) return (6 << 20) | (trips << 4) | HIGH[pairs];
    if (STRAIGHT[m1]) return (4 << 20) | STRAIGHT[m1];
    return (3 << 20) | (trips << 13) | TOP2[m1 ^ (1 << trips)];
  }
  if (STRAIGHT[m1]) return (4 << 20) | STRAIGHT[m1];
  if (m2) {
    const pair = HIGH[m2];
    const rest = m2 ^ (1 << pair);
    if (rest) {
      const second = HIGH[rest];
      return (2 << 20) | (pair << 8) | (second << 4) | HIGH[m1 ^ (1 << pair) ^ (1 << second)];
    }
    return (1 << 20) | (pair << 13) | TOP3[m1 ^ (1 << pair)];
  }
  return TOP5[m1];
}

/** Combo index = a * (a - 1) / 2 + b, with a > b. */
export const COMBO_A = new Int8Array(COMBOS);
export const COMBO_B = new Int8Array(COMBOS);
const MASK_LOW = new Int32Array(COMBOS);
const MASK_HIGH = new Int32Array(COMBOS);
/** Cell of the 13x13 grid of each combo (same indexes as the Ranges module). */
export const COMBO_CELL = new Int16Array(COMBOS);
export const CELL_COMBOS: readonly number[][] = Array.from({ length: CELLS }, () => []);

for (let a = 1; a < 52; a++) {
  for (let b = 0; b < a; b++) {
    const id = (a * (a - 1)) / 2 + b;
    COMBO_A[id] = a;
    COMBO_B[id] = b;
    for (const card of [a, b]) {
      if (card < 32) MASK_LOW[id] |= 1 << card;
      else MASK_HIGH[id] |= 1 << (card - 32);
    }
    const row = 12 - (a >> 2);
    const col = 12 - (b >> 2);
    const cell = row === col || (a & 3) === (b & 3) ? row * 13 + col : col * 13 + row;
    COMBO_CELL[id] = cell;
    CELL_COMBOS[cell].push(id);
  }
}

export const comboIndex = (a: number, b: number) => (a > b ? (a * (a - 1)) / 2 + b : (b * (b - 1)) / 2 + a);

export function sumWeights(weights: ArrayLike<number>) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  return total;
}

function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

export interface EquityJob {
  type: 'equity';
  hero: number[];
  board: number[];
  /** One range per opponent. */
  ranges: Weights[];
  /** Monte Carlo draws (default: 1M heads-up, 600k multiway). */
  samples?: number;
  /** Showdowns above which a multiway spot is simulated instead of enumerated. */
  budget?: number;
}

/** Ranks the combos of a range by raw strength: equity against a random hand. */
export interface StrengthJob {
  type: 'strength';
  board: number[];
  range: Weights;
  samples?: number;
}

/** Hero equity against each combo of one range: exact postflop, simulated preflop. */
export interface CombosJob {
  type: 'combos';
  hero: number[];
  board: number[];
  range: Weights;
  /** Preflop: runouts drawn for each combo. */
  samples?: number;
}

/** Equity of 2 to 6 players who each hold a range (an exact hand is a range of one combo). */
export interface MatchupJob {
  type: 'matchup';
  board: number[];
  players: Weights[];
  /** Draws, when the spot is simulated: preflop or multiway. */
  samples: number;
}

export type LabJob = EquityJob | StrengthJob | CombosJob | MatchupJob;

export interface PlayerEquity {
  equity: number;
  win: number;
}

export interface EquityResult {
  type: 'equity';
  exact: boolean;
  /** Showdowns enumerated or drawn. */
  count: number;
  /** Standard error of the hero's equity (0 when exact). */
  error: number;
  /** Hero first, then the opponents in the order of the ranges. */
  players: PlayerEquity[];
  tie: number;
  /** Heads-up, postflop: hero equity against each combo (NaN outside of the range). */
  combos?: Float32Array;
}

export interface StrengthResult {
  type: 'strength';
  strength: Float32Array;
}

export interface CombosResult {
  type: 'combos';
  /** NaN outside of the range. */
  combos: Float32Array;
}

export interface MatchupResult {
  type: 'matchup';
  exact: boolean;
  /** Boards enumerated or hands drawn. */
  count: number;
  /** Standard error of the first player's equity (0 when exact). */
  error: number;
  players: PlayerEquity[];
  tie: number;
  /** Heads-up, on a flop or a turn: first player's equity once each card falls. */
  cards: { card: number; equity: number }[];
}

export interface FailedResult {
  type: 'error';
  message: string;
}

export type LabResult = EquityResult | StrengthResult | CombosResult | MatchupResult | FailedResult;

const EMPTY: FailedResult = { type: 'error', message: 'range vide' };
const CONFLICT: FailedResult = { type: 'error', message: 'ranges incompatibles (cartes en commun)' };

function usedCards(...groups: number[][]) {
  const used = new Uint8Array(52);
  for (const group of groups) for (const card of group) used[card] = 1;
  return used;
}

function liveCombos(weights: Weights, used: Uint8Array) {
  const out: number[] = [];
  for (let id = 0; id < COMBOS; id++) if (weights[id] > 0 && !used[COMBO_A[id]] && !used[COMBO_B[id]]) out.push(id);
  return out;
}

/** Calls `visit` with the added cards (-1 = none) for every runout; the board is completed in `buffer`. */
function eachRunout(board: number[], used: Uint8Array, buffer: Int32Array, visit: (x: number, y: number) => void) {
  const deck: number[] = [];
  for (let card = 0; card < 52; card++) if (!used[card]) deck.push(card);
  board.forEach((card, i) => (buffer[i] = card));
  if (board.length === 5) visit(-1, -1);
  else if (board.length === 4) {
    for (const card of deck) {
      buffer[4] = card;
      visit(card, -1);
    }
  } else {
    for (let i = 0; i < deck.length; i++) {
      for (let j = i + 1; j < deck.length; j++) {
        buffer[3] = deck[i];
        buffer[4] = deck[j];
        visit(deck[i], deck[j]);
      }
    }
  }
}

function headsUpExact(hero: number[], board: number[], range: Weights): LabResult {
  const used = usedCards(hero, board);
  const ids = liveCombos(range, used);
  if (!ids.length) return EMPTY;
  const buffer = new Int32Array(7);
  const wins = new Float64Array(ids.length);
  const ties = new Float64Array(ids.length);
  const seen = new Float64Array(ids.length);
  let count = 0;
  eachRunout(board, used, buffer, (x, y) => {
    buffer[5] = hero[0];
    buffer[6] = hero[1];
    const mine = score(buffer, 7);
    for (let j = 0; j < ids.length; j++) {
      const a = COMBO_A[ids[j]];
      const b = COMBO_B[ids[j]];
      if (a === x || a === y || b === x || b === y) continue;
      buffer[5] = a;
      buffer[6] = b;
      const theirs = score(buffer, 7);
      seen[j]++;
      count++;
      if (mine > theirs) wins[j]++;
      else if (mine === theirs) ties[j]++;
    }
  });
  const combos = new Float32Array(COMBOS).fill(Number.NaN);
  let total = 0;
  let win = 0;
  let tie = 0;
  ids.forEach((id, j) => {
    const weight = range[id];
    total += weight;
    win += (weight * wins[j]) / seen[j];
    tie += (weight * ties[j]) / seen[j];
    combos[id] = (wins[j] + ties[j] / 2) / seen[j];
  });
  win /= total;
  tie /= total;
  return {
    type: 'equity',
    exact: true,
    count,
    error: 0,
    players: [
      { equity: win + tie / 2, win },
      { equity: 1 - win - tie / 2, win: 1 - win - tie },
    ],
    tie,
    combos,
  };
}

/** Every joint assignment of combos, on every runout. */
function multiwayExact(hero: number[], board: number[], ranges: Weights[]): LabResult {
  const used = usedCards(hero, board);
  const players = ranges.length;
  const lists = ranges.map((range) => liveCombos(range, used));
  if (lists.some((list) => !list.length)) return EMPTY;
  const scores = lists.map((list) => new Int32Array(list.length));
  const buffer = new Int32Array(7);
  const shares = new Float64Array(players + 1);
  const wins = new Float64Array(players + 1);
  const current = new Int32Array(players);
  let tie = 0;
  let total = 0;
  let count = 0;
  let mine = 0;

  const assign = (v: number, weight: number, low: number, high: number) => {
    const list = lists[v];
    const range = ranges[v];
    for (let j = 0; j < list.length; j++) {
      const value = scores[v][j];
      if (value < 0) continue;
      const id = list[j];
      if (MASK_LOW[id] & low || MASK_HIGH[id] & high) continue;
      current[v] = value;
      const w = weight * range[id];
      if (v + 1 < players) {
        assign(v + 1, w, low | MASK_LOW[id], high | MASK_HIGH[id]);
        continue;
      }
      let best = mine;
      let winners = 1;
      for (let q = 0; q < players; q++) {
        if (current[q] > best) {
          best = current[q];
          winners = 1;
        } else if (current[q] === best) winners++;
      }
      total += w;
      count++;
      if (mine === best) {
        shares[0] += w / winners;
        if (winners === 1) wins[0] += w;
        else tie += w;
      }
      for (let q = 0; q < players; q++) {
        if (current[q] !== best) continue;
        shares[q + 1] += w / winners;
        if (winners === 1) wins[q + 1] += w;
      }
    }
  };

  eachRunout(board, used, buffer, (x, y) => {
    buffer[5] = hero[0];
    buffer[6] = hero[1];
    mine = score(buffer, 7);
    lists.forEach((list, v) => {
      for (let j = 0; j < list.length; j++) {
        const a = COMBO_A[list[j]];
        const b = COMBO_B[list[j]];
        if (a === x || a === y || b === x || b === y) {
          scores[v][j] = -1;
          continue;
        }
        buffer[5] = a;
        buffer[6] = b;
        scores[v][j] = score(buffer, 7);
      }
    });
    assign(0, 1, 0, 0);
  });
  if (!(total > 0)) return CONFLICT;
  return {
    type: 'equity',
    exact: true,
    count,
    error: 0,
    players: Array.from(shares, (share, i) => ({ equity: share / total, win: wins[i] / total })),
    tie: tie / total,
  };
}

/** `hero` null: every player has a range, the first one being the reference of the standard error. */
function simulate(hero: number[] | null, board: number[], ranges: Weights[], samples: number): EquityResult | FailedResult {
  const used = usedCards(hero ?? [], board);
  const players = ranges.length;
  const next = random(20261011);
  const lists = ranges.map((range) => liveCombos(range, used));
  if (lists.some((list) => !list.length)) return EMPTY;
  const cumulated = lists.map((list, v) => {
    let sum = 0;
    return Float64Array.from(list, (id) => (sum += ranges[v][id]));
  });
  let baseLow = 0;
  let baseHigh = 0;
  for (let card = 0; card < 52; card++) {
    if (!used[card]) continue;
    if (card < 32) baseLow |= 1 << card;
    else baseHigh |= 1 << (card - 32);
  }
  const buffer = new Int32Array(7);
  const picks = new Int32Array(players);
  const scores = new Int32Array(players);
  const shares = new Float64Array(players + 1);
  const wins = new Float64Array(players + 1);
  let tie = 0;
  let squares = 0;
  let rejected = 0;
  const maxRejected = 200 * samples + 100_000;
  board.forEach((card, i) => (buffer[i] = card));

  for (let n = 0; n < samples; ) {
    let low = baseLow;
    let high = baseHigh;
    let valid = true;
    for (let v = 0; v < players; v++) {
      const sums = cumulated[v];
      const target = (next() / 4294967296) * sums[sums.length - 1];
      let a = 0;
      let b = sums.length - 1;
      while (a < b) {
        const mid = (a + b) >> 1;
        if (sums[mid] > target) b = mid;
        else a = mid + 1;
      }
      const id = lists[v][a];
      if (MASK_LOW[id] & low || MASK_HIGH[id] & high) {
        valid = false;
        break;
      }
      low |= MASK_LOW[id];
      high |= MASK_HIGH[id];
      picks[v] = id;
    }
    if (!valid) {
      if (++rejected > maxRejected) return CONFLICT;
      continue;
    }
    for (let i = board.length; i < 5; i++) {
      for (;;) {
        const card = next() % 52;
        if (card < 32) {
          if ((low >>> card) & 1) continue;
          low |= 1 << card;
        } else {
          if ((high >>> (card - 32)) & 1) continue;
          high |= 1 << (card - 32);
        }
        buffer[i] = card;
        break;
      }
    }
    let mine = -1;
    if (hero) {
      buffer[5] = hero[0];
      buffer[6] = hero[1];
      mine = score(buffer, 7);
    }
    let best = mine;
    let winners = hero ? 1 : 0;
    for (let v = 0; v < players; v++) {
      buffer[5] = COMBO_A[picks[v]];
      buffer[6] = COMBO_B[picks[v]];
      scores[v] = score(buffer, 7);
      if (scores[v] > best) {
        best = scores[v];
        winners = 1;
      } else if (scores[v] === best) winners++;
    }
    const share = 1 / winners;
    if (mine === best) {
      shares[0] += share;
      squares += share * share;
      if (winners === 1) wins[0]++;
      else tie++;
    } else if (!hero) {
      if (scores[0] === best) squares += share * share;
      if (winners > 1) tie++;
    }
    for (let v = 0; v < players; v++) {
      if (scores[v] !== best) continue;
      shares[v + 1] += share;
      if (winners === 1) wins[v + 1]++;
    }
    n++;
  }
  const equity = shares[hero ? 0 : 1] / samples;
  return {
    type: 'equity',
    exact: false,
    count: samples,
    error: Math.sqrt(Math.max(0, squares / samples - equity * equity) / samples),
    players: Array.from(shares, (share, i) => ({ equity: share / samples, win: wins[i] / samples })),
    tie: tie / samples,
  };
}

/** Combos of a player sorted by score on a complete board, for the sweep of `matchupExact`. */
function sortByScore(ids: number[], x: number, y: number, buffer: Int32Array, keys: Float64Array) {
  let n = 0;
  for (const id of ids) {
    const a = COMBO_A[id];
    const b = COMBO_B[id];
    if (a === x || a === y || b === x || b === y) continue;
    buffer[5] = a;
    buffer[6] = b;
    keys[n++] = score(buffer, 7) * 2048 + id;
  }
  const sorted = keys.subarray(0, n);
  sorted.sort();
  return sorted;
}

/**
 * Two ranges on every runout. On each board both are swept by increasing score: running totals, overall and by card,
 * give the weight a combo beats without the ones sharing a card with it, and without comparing every pair.
 */
function matchupExact(board: number[], [first, second]: Weights[]): MatchupResult | FailedResult {
  const used = usedCards(board);
  const mine = liveCombos(first, used);
  const theirs = liveCombos(second, used);
  if (!mine.length || !theirs.length) return EMPTY;
  const buffer = new Int32Array(7);
  const myKeys = new Float64Array(mine.length);
  const theirKeys = new Float64Array(theirs.length);
  const all = new Float64Array(53);
  const below = new Float64Array(53);
  const level = new Float64Array(53);
  /** Index 52 holds the sum over the cards. */
  const add = (sums: Float64Array, id: number, weight: number) => {
    sums[52] += weight;
    sums[COMBO_A[id]] += weight;
    sums[COMBO_B[id]] += weight;
  };
  const without = (sums: Float64Array, id: number) => sums[52] - sums[COMBO_A[id]] - sums[COMBO_B[id]];
  const won = new Float64Array(52);
  const dealt = new Float64Array(52);
  let win = 0;
  let tie = 0;
  let total = 0;
  let count = 0;

  eachRunout(board, used, buffer, (x, y) => {
    const a = sortByScore(mine, x, y, buffer, myKeys);
    const b = sortByScore(theirs, x, y, buffer, theirKeys);
    all.fill(0);
    below.fill(0);
    level.fill(0);
    for (const key of b) add(all, key % 2048, second[key % 2048]);
    let boardWin = 0;
    let boardTie = 0;
    let boardTotal = 0;
    let next = 0;
    let current = -1;
    for (const key of a) {
      const id = key % 2048;
      const value = Math.floor(key / 2048);
      if (value !== current) {
        current = value;
        for (let i = 0; i < 53; i++) below[i] += level[i];
        level.fill(0);
        for (; next < b.length && b[next] < value * 2048; next++) add(below, b[next] % 2048, second[b[next] % 2048]);
        for (; next < b.length && b[next] < (value + 1) * 2048; next++) add(level, b[next] % 2048, second[b[next] % 2048]);
      }
      const weight = first[id];
      // The same combo in the other range was taken off twice: once for each of its cards.
      boardWin += weight * without(below, id);
      boardTie += weight * (without(level, id) + second[id]);
      boardTotal += weight * (without(all, id) + second[id]);
    }
    win += boardWin;
    tie += boardTie;
    total += boardTotal;
    // Boards taken by an exact hand cannot come.
    if (boardTotal > 1e-6) count++;
    for (const card of [x, y]) {
      if (card < 0) continue;
      won[card] += boardWin + boardTie / 2;
      dealt[card] += boardTotal;
    }
  });
  if (!(total > 1e-6)) return CONFLICT;
  win /= total;
  tie /= total;
  return {
    type: 'matchup',
    exact: true,
    count,
    error: 0,
    players: [
      { equity: win + tie / 2, win },
      { equity: 1 - win - tie / 2, win: Math.max(0, 1 - win - tie) },
    ],
    tie,
    cards: Array.from(dealt, (weight, card) => ({ card, equity: won[card] / weight })).filter(({ card }) => dealt[card] > 1e-6),
  };
}

function runMatchup({ board, players, samples }: MatchupJob): MatchupResult | FailedResult {
  const used = usedCards(board);
  const live = players.map((range) => liveCombos(range, used));
  if (live.some((ids) => !ids.length)) return EMPTY;
  // Cards of the exact hands leave the ranges of the others, rather than being drawn then rejected.
  const ranges = players.map((range, p) => {
    const taken = usedCards(...live.flatMap((ids, q) => (q !== p && ids.length === 1 ? [[COMBO_A[ids[0]], COMBO_B[ids[0]]]] : [])));
    return range.map((weight, id) => (taken[COMBO_A[id]] || taken[COMBO_B[id]] ? 0 : weight));
  });
  if (board.length && players.length === 2) return matchupExact(board, ranges);
  const drawn = simulate(null, board, ranges, samples);
  return drawn.type === 'error' ? drawn : { ...drawn, type: 'matchup', players: drawn.players.slice(1), cards: [] };
}

function rankStrength({ board, range, samples = 400 }: StrengthJob): StrengthResult {
  const used = usedCards(board);
  const next = random(977);
  const strength = new Float32Array(COMBOS).fill(Number.NaN);
  const buffer = new Int32Array(7);
  const picks = new Int32Array(4);
  const missing = 5 - board.length;
  board.forEach((card, i) => (buffer[i] = card));
  for (const id of liveCombos(range, used)) {
    const a = COMBO_A[id];
    const b = COMBO_B[id];
    let won = 0;
    for (let s = 0; s < samples; s++) {
      for (let t = 0; t < 2 + missing; ) {
        const card = next() % 52;
        if (used[card] || card === a || card === b) continue;
        let fresh = true;
        for (let q = 0; fresh && q < t; q++) fresh = picks[q] !== card;
        if (fresh) picks[t++] = card;
      }
      for (let t = 0; t < missing; t++) buffer[board.length + t] = picks[2 + t];
      buffer[5] = a;
      buffer[6] = b;
      const mine = score(buffer, 7);
      buffer[5] = picks[0];
      buffer[6] = picks[1];
      const theirs = score(buffer, 7);
      won += mine > theirs ? 1 : mine === theirs ? 0.5 : 0;
    }
    strength[id] = won / samples;
  }
  return { type: 'strength', strength };
}

function equityByCombo({ hero, board, range, samples = 400 }: CombosJob): LabResult {
  if (board.length) {
    const exact = headsUpExact(hero, board, range);
    return exact.type === 'equity' ? { type: 'combos', combos: exact.combos! } : exact;
  }
  const used = usedCards(hero);
  const next = random(4391);
  const combos = new Float32Array(COMBOS).fill(Number.NaN);
  const buffer = new Int32Array(7);
  for (const id of liveCombos(range, used)) {
    const a = COMBO_A[id];
    const b = COMBO_B[id];
    let won = 0;
    for (let s = 0; s < samples; s++) {
      for (let t = 0; t < 5; ) {
        const card = next() % 52;
        if (used[card] || card === a || card === b) continue;
        let fresh = true;
        for (let q = 0; fresh && q < t; q++) fresh = buffer[q] !== card;
        if (fresh) buffer[t++] = card;
      }
      buffer[5] = hero[0];
      buffer[6] = hero[1];
      const mine = score(buffer, 7);
      buffer[5] = a;
      buffer[6] = b;
      const theirs = score(buffer, 7);
      won += mine > theirs ? 1 : mine === theirs ? 0.5 : 0;
    }
    combos[id] = won / samples;
  }
  return { type: 'combos', combos };
}

/** Exact postflop (multiway: within `budget` showdowns), simulated otherwise. Deterministic. */
export function runJob(job: LabJob): LabResult {
  if (job.type === 'strength') return rankStrength(job);
  if (job.type === 'combos') return equityByCombo(job);
  if (job.type === 'matchup') return runMatchup(job);
  const { hero, board, ranges } = job;
  if (!ranges.length) return { type: 'error', message: 'aucun adversaire' };
  if (!board.length) return simulate(hero, board, ranges, job.samples ?? (ranges.length === 1 ? 1_000_000 : 600_000));
  if (ranges.length === 1) return headsUpExact(hero, board, ranges[0]);
  const used = usedCards(hero, board);
  const left = 50 - board.length;
  let work = board.length === 5 ? 1 : board.length === 4 ? left : (left * (left - 1)) / 2;
  for (const range of ranges) work *= Math.max(1, liveCombos(range, used).length);
  return work <= (job.budget ?? 1.5e8)
    ? multiwayExact(hero, board, ranges)
    : simulate(hero, board, ranges, job.samples ?? 600_000);
}

/** Made hands, strongest first. */
export const MADE_HANDS = [
  'Quinte flush',
  'Carré',
  'Full',
  'Couleur',
  'Quinte',
  'Brelan',
  'Deux paires',
  'Overpair',
  'Top paire',
  'Paire inférieure',
  'Paire servie',
  'Deux broadways',
  'As haut',
  'Rien',
] as const;
export const DRAWS = [
  'Couleur + quinte',
  'Tirage couleur',
  'Quinte par les deux bouts',
  'Gutshot',
  'Backdoor couleur',
  'Overcards',
  'Sans tirage',
] as const;
export const NO_DRAW = 6;

/** Part of a score that ignores the kickers. */
function core(value: number) {
  const category = value >>> 20;
  if (category === 7 || category === 2) return value >> 4;
  if (category === 3 || category === 1) return value >> 13;
  return category === 0 ? 0 : value;
}

export interface HandClass {
  /** Index in MADE_HANDS. */
  made: number;
  detail: string | null;
  /** Index in DRAWS, null on the river or when a draw is pointless. */
  draw: number | null;
}

const classBuffer = new Int32Array(7);

/** What two hole cards bring on a board: pairs and trips of the board itself do not count. */
export function classify(c1: number, c2: number, board: readonly number[]): HandClass {
  const n = board.length;
  const r1 = c1 >> 2;
  const r2 = c2 >> 2;
  let boardMask = 0;
  let top = 0;
  for (let i = 0; i < n; i++) {
    classBuffer[i] = board[i];
    boardMask |= 1 << (board[i] >> 2);
    top = Math.max(top, board[i] >> 2);
  }
  const boardScore = score(classBuffer, n);
  classBuffer[n] = c1;
  classBuffer[n + 1] = c2;
  const full = score(classBuffer, n + 2);
  const category = full >>> 20;
  const boardCategory = boardScore >>> 20;
  const pocket = r1 === r2;
  const plays = category > boardCategory || (category === boardCategory && category > 0 && core(full) > core(boardScore));
  const unpaired = r1 >= 8 && r2 >= 8 ? 11 : r1 === 12 || r2 === 12 ? 12 : 13;
  let made = unpaired;
  let detail: string | null = null;
  if (plays) {
    const hit1 = (boardMask >> r1) & 1;
    const hit2 = (boardMask >> r2) & 1;
    if (category >= 4) made = 8 - category;
    else if (category === 3) {
      made = 5;
      detail = pocket ? 'Set (paire en main)' : 'Trips (une carte en main)';
    } else if (pocket) made = r1 > top ? 7 : 10;
    else if (hit1 && hit2) made = 6;
    else if (hit1 || hit2) {
      const pair = hit1 ? r1 : r2;
      const kicker = hit1 ? r2 : r1;
      made = pair === top ? 8 : 9;
      if (pair === top) {
        detail =
          kicker === 12 || (top === 12 && kicker === 11) ? 'Top kicker' : kicker >= 8 ? 'Bon kicker (T+)' : 'Kicker faible';
      }
    }
  }

  let draw: number | null = null;
  if (n < 5 && made >= 4) {
    const suits = [0, 0, 0, 0];
    for (let i = 0; i < n + 2; i++) suits[classBuffer[i] & 3]++;
    const s1 = c1 & 3;
    const s2 = c2 & 3;
    const flushDraw = suits[s1] === 4 || suits[s2] === 4;
    if (made === 4) draw = flushDraw ? 1 : NO_DRAW;
    else {
      const all = boardMask | (1 << r1) | (1 << r2);
      let outs = 0;
      for (let r = 0; r < 13; r++) if (!((all >> r) & 1) && STRAIGHT[all | (1 << r)] > STRAIGHT[boardMask | (1 << r)]) outs++;
      const backdoor = n === 3 && s1 === s2 && suits[s1] === 3;
      if (flushDraw) draw = outs ? 0 : 1;
      else if (outs) draw = outs >= 2 ? 2 : 3;
      else if (backdoor) draw = 4;
      else draw = made >= 11 && !pocket && r1 > top && r2 > top ? 5 : NO_DRAW;
    }
  }
  return { made, detail, draw };
}

/** The 169 starting hands, by equity against a random hand. */
const HAND_ORDER =
  'AA KK QQ JJ TT 99 88 AKs 77 AQs AJs AKo ATs AQo AJo KQs 66 A9s ATo KJs A8s KTs KQo A7s A9o KJo 55 QJs K9s A6s A5s KTo A8o QTs A4s A7o A3s K8s QJo K9o A6o A5o Q9s JTs K7s A2s QTo 44 A4o K6s Q8s K8o A3o K5s J9s Q9o JTo K7o A2o K4s Q7s J8s K6o T9s K3s 33 Q8o Q6s K5o J9o K2s Q5s K4o J7s T8s Q4s Q7o J8o T9o K3o Q6o Q3s 98s T7s J6s K2o Q2s 22 Q5o J5s T8o J7o 97s J4s Q4o T6s J3s Q3o 98o 87s T7o J6o J2s 96s Q2o J5o T5s T4s 97o 86s J4o T6o T3s 95s 76s J3o T2s 87o 85s 96o J2o T5o 94s 75s T4o 86o 93s 65s 95o 84s 92s T3o 76o 74s T2o 54s 85o 64s 83s 94o 75o 82s 73s 93o 65o 53s 63s 84o 92o 74o 43s 72s 54o 64o 52s 62s 83o 42s 73o 82o 63o 53o 32s 43o 72o 52o 62o 42o 32o'.split(
    ' ',
  );
const CELL_OF_LABEL = new Map(Array.from({ length: CELLS }, (_, cell) => [rangeLabel(cell), cell]));

/** The best `percent` % of the starting hands. */
export function topRange(percent: number): Weights {
  const weights = new Float32Array(COMBOS);
  const target = (Math.min(100, Math.max(0, percent)) / 100) * COMBOS;
  let sum = 0;
  for (const label of HAND_ORDER) {
    if (sum >= target - 0.5) break;
    const ids = CELL_COMBOS[CELL_OF_LABEL.get(label)!];
    for (const id of ids) weights[id] = 1;
    sum += ids.length;
  }
  return weights;
}

/** Spreads the frequencies of a 169-cell range over its combos. */
export function weightsFromCells(values: ArrayLike<number>): Weights {
  return Float32Array.from({ length: COMBOS }, (_, id) => values[COMBO_CELL[id]] ?? 0);
}

const COMBO_RE = /^([2-9TJQKA][cdhs])([2-9TJQKA][cdhs])$/i;
const DIAGONAL_RE = /^([2-9TJQKA])([2-9TJQKA])([so]?)-([2-9TJQKA])([2-9TJQKA])([so]?)$/i;

/** Frequency suffix: ":50", ":50%" or ":0.5". */
function readFrequency(text: string) {
  const value = Number(text.replace(',', '.'));
  return Math.min(1, /[.,]/.test(text) && value <= 1 ? value : value / 100);
}

/** Notation of the Ranges module (TT+, A5s-A2s, KQo:50) plus diagonals (T9s-76s) and single combos (AhKh:25). */
export function parseWeights(text: string): { weights: Weights; invalid: string[] } {
  const weights = new Float32Array(COMBOS);
  const invalid: string[] = [];
  for (const token of text.split(/[;\s]+|,(?!\d)/).filter(Boolean)) {
    const [, body, suffix] = /^(.+?)(?::(\d+(?:[.,]\d+)?)%?)?$/.exec(token)!;
    const frequency = suffix ? readFrequency(suffix) : 1;
    const combo = COMBO_RE.exec(body);
    if (combo) {
      const [a, b] = [parseCard(combo[1]), parseCard(combo[2])];
      if (a === b) invalid.push(token);
      else weights[comboIndex(a, b)] = frequency;
      continue;
    }
    const diagonal = DIAGONAL_RE.exec(body);
    const ranks = diagonal ? [1, 2, 4, 5].map((i) => RANGE_RANKS.indexOf(diagonal[i].toUpperCase())) : [];
    const gap = ranks[1] - ranks[0];
    let source = body;
    if (diagonal && gap > 0 && ranks[3] - ranks[2] === gap && ranks[0] !== ranks[2]) {
      const type = (diagonal[3] || diagonal[6]).toLowerCase();
      const hands: string[] = [];
      for (let r = Math.min(ranks[0], ranks[2]); r <= Math.max(ranks[0], ranks[2]); r++) hands.push(RANGE_RANKS[r] + RANGE_RANKS[r + gap] + type);
      source = hands.join(' ');
    }
    const parsed = parseRangeText(source);
    if (parsed.invalid.length) invalid.push(token);
    else parsed.values.forEach((value, cell) => value > 0 && CELL_COMBOS[cell].forEach((id) => (weights[id] = frequency)));
  }
  return { weights, invalid };
}

export function formatWeights(weights: Weights): string {
  const values = new Array<number>(CELLS).fill(0);
  const combos: string[] = [];
  CELL_COMBOS.forEach((ids, cell) => {
    const first = weights[ids[0]];
    if (ids.every((id) => Math.abs(weights[id] - first) < 1e-6)) {
      values[cell] = first < 0.005 ? 0 : first;
      return;
    }
    for (const id of ids) {
      if (weights[id] < 0.005) continue;
      const suffix = weights[id] >= 0.995 ? '' : `:${Math.round(weights[id] * 100)}`;
      combos.push(cardToString(COMBO_A[id]) + cardToString(COMBO_B[id]) + suffix);
    }
  });
  return [rangeToText(values), ...combos].filter(Boolean).join(', ');
}

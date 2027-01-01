import { roomOf } from './filters';
import { playerKey } from './players';
import { POSITIONS, STEAL_POSITIONS } from './positions';
import type { HandRecord, Position } from './types';

/** Detailed preflop / postflop statistics, replayed from `HandRecord.line`, and their comparison with the opponents. */

export type GridTab = 'preflop' | 'postflop';

interface StatDef {
  label: string;
  /** What is counted, over which opportunities. */
  info: string;
  /**
   * Postflop: street summed up by the Total / IP / OOP columns. Without it, they add every street up
   * (a c-bet "total" is a flop c-bet everywhere, the later barrels have their own columns).
   */
  main?: 1 | 2 | 3;
  /** Shown as done / not done (aggression factor) instead of a percentage. */
  factor?: true;
  /** No bb/100: the action is repeated within a hand. */
  noNet?: true;
}

const DEFS = {
  vpip: { label: 'VPIP', info: 'Mains où de l’argent est mis volontairement dans le pot préflop.' },
  pfr: { label: 'PFR', info: 'Mains relancées préflop.' },
  rfi: { label: 'RFI (open)', info: 'Relance quand personne n’est encore entré dans le coup.' },
  steal: { label: 'Vol (steal)', info: 'Ouverture en relance depuis CO, BTN ou SB quand tout le monde a passé.' },
  threeBet: { label: '3-Bet', info: 'Sur-relance face à une première relance.' },
  threeBetSteal: { label: '3-Bet vs vol', info: 'Sur-relance depuis les blindes face à une tentative de vol.' },
  squeeze: { label: 'Squeeze', info: 'Sur-relance face à une relance déjà payée par au moins un joueur.' },
  foldThreeBet: { label: 'Fold to 3-Bet', info: 'Fold face à un 3-bet après avoir relancé en premier.' },
  fourBet: { label: '4-Bet', info: 'Nouvelle relance face à un 3-bet après avoir relancé en premier.' },
  foldFourBet: { label: 'Fold to 4-Bet', info: 'Fold face à un 4-bet après avoir 3-bet.' },
  foldSteal: { label: 'Fold vs vol', info: 'Fold depuis les blindes face à une tentative de vol.' },
  callSteal: { label: 'Call vs vol', info: 'Call depuis les blindes face à une tentative de vol.' },
  limp: { label: 'Limp', info: 'Entrée dans un coup non relancé en payant simplement la grosse blinde.' },
  coldCall: { label: 'Cold call', info: 'Call d’une relance sans avoir encore investi, hors blindes.' },
  iso: { label: 'Iso vs limp', info: 'Relance face à un ou plusieurs limpers.' },
  limpRaise: { label: 'Limp-raise', info: 'Relance après avoir limpé, face à une relance.' },

  cbetSrp: { label: 'C-Bet · SRP', info: 'Mise du relanceur préflop, dans un pot relancé une fois. Turn et river : il a misé à chaque street précédente.', main: 1 },
  cbet3bp: { label: 'C-Bet · 3-Bet pot', info: 'Mise du 3-bettor dans un pot 3-bet. Turn et river : il a misé à chaque street précédente.', main: 1 },
  delayed: { label: 'C-Bet retardé', info: 'Mise turn du relanceur préflop après un flop checké par tous.', main: 2 },
  donk: { label: 'Donk', info: 'Mise au flop avant que le relanceur préflop ait parlé.', main: 1 },
  probe: { label: 'Probe', info: 'Mise turn avant le relanceur préflop, qui n’a pas c-bet un flop checké par tous.', main: 2 },
  stab: { label: 'Stab (c-bet manqué)', info: 'Mise juste après le check du relanceur préflop, qui pouvait c-bet.', main: 1 },
  limpedBet: { label: 'Mise (pot limpé)', info: 'Première mise dans un pot sans relance préflop.' },
  delayedDouble: { label: 'C-Bet retardé double', info: 'Mise river du relanceur préflop après un flop et un turn checkés par tous.', main: 3 },
  delayedBarrel: { label: '2e barrel retardé', info: 'Mise river après un c-bet retardé au turn.', main: 3 },
  foldCbetSrp: { label: 'Fold to c-bet · SRP', info: 'Fold face à un c-bet dans un pot relancé une fois.', main: 1 },
  foldCbet3bp: { label: 'Fold to c-bet · 3-Bet pot', info: 'Fold face à un c-bet dans un pot 3-bet.', main: 1 },
  checkRaise: { label: 'Check-raise', info: 'Relance face à une mise après avoir checké sur la même street.' },
  float: { label: 'Float', info: 'Call en position face à un c-bet flop.', main: 1 },
  foldAfterCall: { label: 'Fold après call', info: 'Fold face à une mise turn après avoir payé au flop.', main: 2 },
  foldStab: { label: 'Fold vs stab', info: 'Fold face à une mise après avoir renoncé à c-bet.', main: 1 },
  raiseStab: { label: 'Raise vs stab', info: 'Relance face à une mise après avoir renoncé à c-bet.', main: 1 },
  foldProbe: { label: 'Fold vs probe / donk', info: 'Fold du relanceur préflop face à un donk au flop ou à un probe au turn.', main: 1 },
  wwsf: { label: 'WWSF', info: 'Coups gagnés quand le flop est vu.' },
  wtsd: { label: 'WTSD', info: 'Coups allés à l’abattage quand le flop est vu.' },
  wsd: { label: 'W$SD', info: 'Coups gagnés à l’abattage.' },
  aggression: { label: 'Agression (fréq.)', info: 'Part des mises et relances parmi les mises, relances, calls et folds postflop.', noNet: true },
  aggressionFactor: { label: 'Agression (facteur)', info: '(Mises + relances) / calls postflop.', noNet: true, factor: true },
} satisfies Record<string, StatDef>;

export type StatKey = keyof typeof DEFS;
export const STAT_DEFS: Record<StatKey, StatDef> = DEFS;
const KEYS = Object.keys(DEFS) as StatKey[];
const INDEX = Object.fromEntries(KEYS.map((key, i) => [key, i])) as Record<StatKey, number>;

const GRID_POSITIONS: Position[] = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
export const GRID_COLUMNS: Record<GridTab, string[]> = {
  preflop: ['Total', 'IP', 'OOP', ...GRID_POSITIONS],
  postflop: ['Total', 'IP', 'OOP', 'Flop', 'Turn', 'River'],
};
/** Overall picture of a player, on top of both tabs. */
const PROFILE: { label: string; stats: StatKey[] } = { label: 'Profil', stats: ['vpip', 'pfr', 'threeBet', 'wtsd', 'wsd'] };
export const GRID_GROUPS: Record<GridTab, { label: string; stats: StatKey[] }[]> = {
  preflop: [
    PROFILE,
    { label: 'Ouverture & vol', stats: ['rfi', 'steal'] },
    { label: '3-Bet & squeeze', stats: ['threeBet', 'threeBetSteal', 'squeeze', 'foldThreeBet'] },
    { label: '4-Bet', stats: ['fourBet', 'foldFourBet'] },
    { label: 'Défense des blindes', stats: ['foldSteal', 'callSteal'] },
    { label: 'Limp & cold-call', stats: ['limp', 'coldCall', 'iso', 'limpRaise'] },
  ],
  postflop: [
    PROFILE,
    { label: 'Initiative', stats: ['cbetSrp', 'cbet3bp', 'delayed', 'donk', 'probe', 'stab', 'limpedBet', 'delayedDouble', 'delayedBarrel'] },
    { label: 'Réaction', stats: ['foldCbetSrp', 'foldCbet3bp', 'checkRaise', 'float', 'foldAfterCall', 'foldStab', 'raiseStab', 'foldProbe'] },
    { label: 'Showdown & tendances', stats: ['wwsf', 'wtsd', 'wsd', 'aggression', 'aggressionFactor'] },
  ],
};
/** Stats detailed by position: nothing to show in the street columns. */
const BY_POSITION = new Set(GRID_GROUPS.preflop.flatMap((g) => g.stats));

const TOTAL = 0;
const IP = 1;
const OOP = 2;
/** First position column (preflop), or flop column (postflop). */
const DETAIL = 3;
const COLUMNS = DETAIL + GRID_POSITIONS.length;
const SIZE = KEYS.length * COLUMNS * 2;
const slot = (stat: number, column: number) => (stat * COLUMNS + column) * 2;

/** 4 to 6 players dealt in, at a table of 6 seats at most. */
export function isSixMax(h: HandRecord): boolean {
  const dealt = (h.opponents?.length ?? 0) + 1;
  return dealt >= 4 && dealt <= 6 && (h.maxSeats ?? 6) <= 6;
}

/**
 * One opportunity of a player. `detail`: column of the position / street, or -1 for none;
 * `ip`: null when the position is unknown; `inTotal`: counted in Total / IP / OOP.
 */
type Emit = (player: number, stat: StatKey, done: boolean, ip: boolean | null, detail: number, inTotal: boolean) => void;

interface Decision {
  player: number;
  kind: string;
}

/** Decisions by street and winners of `HandRecord.line`. */
export function decodeLine(line: string) {
  const [streets, winners = ''] = line.split('|');
  return {
    streets: streets.split('/').map((street) => {
      const decisions: Decision[] = [];
      for (let i = 0; i + 1 < street.length; i += 2) decisions.push({ player: parseInt(street[i], 36), kind: street[i + 1] });
      return decisions;
    }),
    winners: new Set([...winners].map((c) => parseInt(c, 36))),
  };
}

/** Postflop order: the blinds speak first, the button last. */
const postflopRank = (position: Position | null) =>
  position === null ? -1 : position === 'SB' ? 0 : position === 'BB' ? 1 : POSITIONS.indexOf(position) + 2;

/** Lists the opportunities of every player of a hand. */
function replay(h: HandRecord, emit: Emit) {
  const { streets, winners } = decodeLine(h.line!);
  const opponents = h.opponents ?? [];
  const positions = [h.heroPosition, ...opponents.map((o) => o.position)];
  const ranks = positions.map(postflopRank);
  const count = positions.length;
  const live = new Set(positions.keys());
  /** Nobody still in the hand speaks after the player postflop. */
  const inPosition = (p: number) => (ranks[p] < 0 ? null : [...live].every((q) => ranks[q] <= ranks[p]));

  const column = positions.map((p) => {
    const i = p ? GRID_POSITIONS.indexOf(p) : -1;
    return i < 0 ? -1 : DETAIL + i;
  });
  const blind = (p: number) => positions[p] === 'SB' || positions[p] === 'BB';
  const canSteal = (p: number) => !!positions[p] && STEAL_POSITIONS.includes(positions[p]!);

  let raises = 0;
  let limpers = 0;
  let callers = 0;
  let raiser = -1;
  let opener = -1;
  let threeBettor = -1;
  let stealAttempt = false;
  const firstIp: (boolean | null)[] = Array(count).fill(null);
  const acted = new Set<number>();
  const limped = new Set<number>();
  const vpip = new Set<number>();
  const pfr = new Set<number>();
  const seen = new Set<string>();
  const once = (p: number, key: string) => !seen.has(p + key) && !!seen.add(p + key);

  for (const { player: p, kind } of streets[0]) {
    const ip = inPosition(p);
    const first = !acted.has(p);
    const pre = (stat: StatKey, done: boolean) => emit(p, stat, done, ip, column[p], true);
    if (first) {
      firstIp[p] = ip;
      if (raises === 0) {
        if (limpers === 0) {
          pre('rfi', kind === 'r');
          if (canSteal(p)) pre('steal', kind === 'r');
        } else pre('iso', kind === 'r');
        if (positions[p] !== 'BB') pre('limp', kind === 'c');
      } else {
        if (!blind(p)) pre('coldCall', kind === 'c');
        if (raises === 1 && callers === 0 && stealAttempt && blind(p)) {
          pre('threeBetSteal', kind === 'r');
          pre('foldSteal', kind === 'f');
          pre('callSteal', kind === 'c');
        }
      }
    }
    if (raises === 1 && raiser !== p && once(p, '3b')) {
      pre('threeBet', kind === 'r');
      if (callers > 0) pre('squeeze', kind === 'r');
      if (limped.has(p)) pre('limpRaise', kind === 'r');
    }
    if (raises === 2 && p === opener && raiser !== p && once(p, '4b')) {
      pre('foldThreeBet', kind === 'f');
      pre('fourBet', kind === 'r');
    }
    if (raises === 3 && p === threeBettor && raiser !== p && once(p, '5b')) pre('foldFourBet', kind === 'f');

    acted.add(p);
    if (kind === 'f') live.delete(p);
    else if (kind === 'c') {
      vpip.add(p);
      if (raises === 0) {
        limped.add(p);
        limpers++;
      } else callers++;
    } else if (kind === 'r') {
      vpip.add(p);
      pfr.add(p);
      if (raises === 0) {
        opener = p;
        stealAttempt = first && limpers === 0 && canSteal(p);
      }
      if (raises === 1) threeBettor = p;
      raises++;
      raiser = p;
      callers = 0;
    }
  }
  for (let p = 0; p < count; p++) {
    emit(p, 'vpip', vpip.has(p), firstIp[p], column[p], true);
    emit(p, 'pfr', pfr.has(p), firstIp[p], column[p], true);
  }

  if (h.board.length < 3) return;
  for (const p of live) {
    const ip = inPosition(p);
    const shown = p === 0 ? h.showdown : !!opponents[p - 1].showdown;
    emit(p, 'wwsf', winners.has(p), ip, -1, true);
    emit(p, 'wtsd', shown, ip, column[p], true);
    if (shown) emit(p, 'wsd', winners.has(p), ip, column[p], true);
  }

  const aggressor = raiser;
  /** The aggressor bet every street so far and was not raised. */
  let barrelling = aggressor >= 0;
  /** What the turn / river inherits when the aggressor gave up the flop. */
  let delay: 'none' | 'flopChecked' | 'turnChecked' | 'turnBet' = 'none';
  const calledFlop = new Set<number>();

  for (let street = 1; street < streets.length; street++) {
    const decisions = streets[street];
    const aggressorPlays = decisions.some((d) => d.player === aggressor);
    const delayedHere = delay;
    const spoke = new Set<number>();
    const checked = new Set<number>();
    let bets = 0;
    let bettor = -1;
    let cbet = false;
    let missed = false;

    for (const { player: p, kind } of decisions) {
      const ip = inPosition(p);
      const post = (stat: StatKey, done: boolean) => {
        const { main } = STAT_DEFS[stat];
        emit(p, stat, done, ip, DETAIL + street - 1, !main || main === street);
      };
      const first = !spoke.has(p);

      if (bets === 0 && first) {
        const bet = kind === 'b';
        if (raises === 0) post('limpedBet', bet);
        else if (p === aggressor) {
          if (barrelling) {
            if (raises === 1) post('cbetSrp', bet);
            else if (raises === 2) post('cbet3bp', bet);
            cbet = bet;
            missed = !bet;
          } else if (delayedHere === 'flopChecked' && street === 2) post('delayed', bet);
          else if (delayedHere === 'turnChecked') post('delayedDouble', bet);
          else if (delayedHere === 'turnBet') post('delayedBarrel', bet);
        } else if (missed) post('stab', bet);
        else if (aggressorPlays && !spoke.has(aggressor)) {
          if (street === 1) post('donk', bet);
          else if (street === 2 && delayedHere === 'flopChecked') post('probe', bet);
        }
      } else if (bets === 1 && bettor !== p) {
        if (cbet) {
          if (raises === 1) post('foldCbetSrp', kind === 'f');
          else if (raises === 2) post('foldCbet3bp', kind === 'f');
          if (street === 1 && ip) post('float', kind === 'c');
        }
        if (checked.has(p)) post('checkRaise', kind === 'r');
        if (street === 2 && calledFlop.has(p)) post('foldAfterCall', kind === 'f');
        if (p === aggressor) {
          if (missed) {
            post('foldStab', kind === 'f');
            post('raiseStab', kind === 'r');
          } else if (first && (street === 1 || (street === 2 && delayedHere === 'flopChecked'))) post('foldProbe', kind === 'f');
        }
      }
      if (kind !== 'x') post('aggression', kind === 'b' || kind === 'r');
      if (kind !== 'x' && kind !== 'f') post('aggressionFactor', kind !== 'c');

      spoke.add(p);
      if (kind === 'x') checked.add(p);
      else if (kind === 'f') live.delete(p);
      else if (kind === 'c') {
        if (street === 1) calledFlop.add(p);
      } else {
        bets++;
        bettor = p;
        if (street === 1) calledFlop.delete(p);
      }
    }

    const checkedThrough = bets === 0 && checked.has(aggressor);
    if (street === 1) delay = checkedThrough ? 'flopChecked' : 'none';
    else if (street === 2 && delayedHere === 'flopChecked')
      delay = checkedThrough ? 'turnChecked' : bettor === aggressor && bets === 1 ? 'turnBet' : 'none';
    barrelling = barrelling && cbet && bettor === aggressor;
  }
}

function count(tally: Uint32Array, stat: number, done: boolean, ip: boolean | null, detail: number, inTotal: boolean) {
  const add = (column: number) => {
    const i = slot(stat, column);
    if (done) tally[i]++;
    tally[i + 1]++;
  };
  if (inTotal) {
    add(TOTAL);
    if (ip !== null) add(ip ? IP : OOP);
  }
  if (detail >= 0) add(detail);
}

export interface HeroTally {
  hands: number;
  counts: Uint32Array;
  /** By stat: bb won over the cash hands where the action was done, per 100 cash hands played. */
  net: Float64Array;
  /** By stat: number of cash hands behind `net`. */
  netHands: Uint32Array;
}

/** Hands without `line` (older records) are left out. */
export function tallyHero(hands: HandRecord[]): HeroTally {
  const counts = new Uint32Array(SIZE);
  const net = new Float64Array(KEYS.length);
  const netHands = new Uint32Array(KEYS.length);
  let played = 0;
  let cash = 0;
  for (const h of hands) {
    if (!h.line) continue;
    played++;
    const money = h.gameType === 'cash' && h.bigBlind > 0;
    if (money) cash++;
    const counted = new Set<number>();
    replay(h, (player, key, done, ip, detail, inTotal) => {
      if (player !== 0) return;
      const stat = INDEX[key];
      count(counts, stat, done, ip, detail, inTotal);
      if (money && done && inTotal && !counted.has(stat)) {
        counted.add(stat);
        net[stat] += h.net / h.bigBlind;
        netHands[stat]++;
      }
    });
  }
  for (let i = 0; i < net.length; i++) net[i] = cash ? (net[i] / cash) * 100 : 0;
  return { hands: played, counts, net, netHands };
}

const INCOGNITO_RE = /^incognito\s+\d+$/i;

/** Counts of each opponent, by directory key. Anonymous seats share their names: they are told apart by table. */
export function tallyPlayers(hands: HandRecord[]): Map<string, Uint32Array> {
  const field = new Map<string, Uint32Array>();
  for (const h of hands) {
    if (!h.line) continue;
    const tallies = (h.opponents ?? []).map(({ name }) => {
      const key = `${playerKey(roomOf(h), name)}${INCOGNITO_RE.test(name.trim()) ? `@${h.table}` : ''}`;
      let tally = field.get(key);
      if (!tally) field.set(key, (tally = new Uint32Array(SIZE)));
      return tally;
    });
    replay(h, (player, key, done, ip, detail, inTotal) => {
      if (player > 0) count(tallies[player - 1], INDEX[key], done, ip, detail, inTotal);
    });
  }
  return field;
}
export const tallyField = (hands: HandRecord[]) => [...tallyPlayers(hands).values()];

/** Hero opportunities under which a value is marked as fragile / is not compared at all. */
export const LOW_SAMPLE = 50;
export const MIN_SAMPLE = 20;
const MIN_FIELD_PLAYERS = 10;
const MIN_FIELD_TOTAL = 200;
/** Standard deviations around the mean holding half / 80 % of a normal population. */
const HALF = 0.674;
const MOST = 1.282;
const MIN_SPREAD = 0.015;

interface Spread {
  mean: number;
  deviation: number;
}

/**
 * Mean and real spread of the opponents' frequencies. Most opponents are only met for a few hands, so their raw
 * percentages are mostly luck: the sampling noise is removed from the observed variance (method of moments).
 */
export function fieldSpread(samples: { done: number; total: number }[]): Spread | null {
  let total = 0;
  let done = 0;
  let squares = 0;
  for (const s of samples) {
    total += s.total;
    done += s.done;
    squares += s.total * s.total;
  }
  if (samples.length < MIN_FIELD_PLAYERS || total < MIN_FIELD_TOTAL) return null;
  const mean = done / total;
  const between = samples.reduce((acc, s) => acc + s.total * (s.done / s.total - mean) ** 2, 0);
  const degrees = samples.length - 1;
  const weight = total - squares / total - degrees;
  const variance = weight > 0 ? (between - degrees * mean * (1 - mean)) / weight : 0;
  return { mean, deviation: Math.max(MIN_SPREAD, Math.sqrt(Math.max(0, variance))) };
}

/** -2 / -1: far / a bit under the opponents, 1 / 2: over. */
export type StatLevel = -2 | -1 | 0 | 1 | 2;

export interface StatCell {
  done: number;
  total: number;
  /** %, or the factor itself. Null without any opportunity (or call, for a factor). */
  value: number | null;
  /** Average of the opponents, same unit as `value`. */
  mean: number | null;
  /** Range holding the middle half of the opponents, same unit as `value`. */
  range: [number, number] | null;
  level: StatLevel;
}

export interface StatRow {
  key: StatKey;
  cells: StatCell[];
  net: number | null;
}

const EMPTY_CELL: StatCell = { done: 0, total: 0, value: null, mean: null, range: null, level: 0 };
export const streetColumn = (street: 1 | 2 | 3) => DETAIL + street - 1;
/** Column of a position, null for those the grid does not detail. */
export const positionColumn = (position: Position) => {
  const i = GRID_POSITIONS.indexOf(position);
  return i < 0 ? null : DETAIL + i;
};
export const TOTAL_COLUMN = TOTAL;

/** A frequency and how it compares with the opponents. Several `keys` are added up (c-bets of every kind of pot). */
export function readCell(counts: Uint32Array, field: readonly Uint32Array[], keys: readonly StatKey[], column: number): StatCell {
  const slots = keys.map((key) => slot(INDEX[key], column));
  const sum = (tally: Uint32Array) => {
    let done = 0;
    let total = 0;
    for (const i of slots) {
      done += tally[i];
      total += tally[i + 1];
    }
    return { done, total };
  };
  const { done, total } = sum(counts);
  const { factor } = STAT_DEFS[keys[0]];
  const display = (p: number) => {
    const bounded = Math.min(factor ? 0.99 : 1, Math.max(0, p));
    return factor ? bounded / (1 - bounded) : bounded * 100;
  };
  const value = total === 0 || (factor && done === total) ? null : display(done / total);
  const spread = fieldSpread(field.map(sum).filter((sample) => sample.total > 0));
  const cell: StatCell = { ...EMPTY_CELL, done, total, value, mean: spread && display(spread.mean) };
  if (!spread || value === null || total < MIN_SAMPLE) return cell;
  const half = HALF * spread.deviation;
  const gap = done / total - spread.mean;
  const size = Math.abs(gap) <= half ? 0 : Math.abs(gap) <= MOST * spread.deviation ? 1 : 2;
  return {
    ...cell,
    range: [display(spread.mean - half), display(spread.mean + half)],
    level: (gap < 0 ? -size : size) as StatLevel,
  };
}

export function buildGrid(tab: GridTab, hero: HeroTally, field: Uint32Array[]): { label: string; rows: StatRow[] }[] {
  const cell = (key: StatKey, column: number) =>
    tab === 'postflop' && column >= DETAIL && BY_POSITION.has(key) ? EMPTY_CELL : readCell(hero.counts, field, [key], column);
  return GRID_GROUPS[tab].map(({ label, stats }) => ({
    label,
    rows: stats.map((key) => ({
      key,
      cells: GRID_COLUMNS[tab].map((_, column) => cell(key, column)),
      net: STAT_DEFS[key].noNet || !hero.netHands[INDEX[key]] ? null : hero.net[INDEX[key]],
    })),
  }));
}

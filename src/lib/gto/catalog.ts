import { PRESET_RANGES } from '../equity/presets';
import { COMBOS } from '../lab/engine';
import { countCombos, parseRangeString } from './ranges';
import type { BranchAction, CanonicalPosition, GameFormat, HandClassWeights, PreflopActionBranch, PreflopReferenceSpot, PreflopSpotType, TableSeats } from './types';

/**
 * References shipped with the app. The cash openings are the ranges of the equity calculator; everything else was
 * WRITTEN BY HAND after the usual shape of published charts: approximations, not solver outputs. They can be
 * overridden one by one with imported references (see `GtoReferencesDialog`).
 */

type Branches = Partial<Record<BranchAction, string>>;

export const ACTION_LABELS: Record<BranchAction, string> = { OPEN: 'Open', CALL: 'Call', '3BET': '3-Bet', '4BET': '4-Bet', ALLIN: 'All-in' };

export function makeBranch(action: BranchAction, weights: HandClassWeights, sizingBB?: number): PreflopActionBranch {
  const comboCount = countCombos(weights);
  return {
    action,
    label: ACTION_LABELS[action],
    ...(sizingBB ? { sizingBB } : {}),
    comboCount,
    pctOfHands: Math.round((comboCount / COMBOS) * 1e4) / 100,
    weights,
  };
}

interface Entry {
  format: GameFormat;
  seats: TableSeats;
  stack: number;
  type: PreflopSpotType;
  actor: CanonicalPosition;
  opponent?: CanonicalPosition;
  facing?: number;
  ante?: number;
  raisesBefore?: number;
  sizes?: Partial<Record<BranchAction, number>>;
  branches: Branches;
}

const spot = ({ format, seats, stack, type, actor, opponent, facing, ante, raisesBefore, sizes = {}, branches }: Entry): PreflopReferenceSpot => ({
  id: [format, `${seats}max`, `${stack}bb`, type, actor, ...(opponent ? ['vs', opponent] : [])].join('_').toLowerCase(),
  format,
  tableMaxSeats: seats,
  stackBB: stack,
  spotType: type,
  actorPos: actor,
  ...(opponent ? { opponentPos: opponent } : {}),
  ...(facing ? { facingSizingBB: facing } : {}),
  ...(raisesBefore ? { raisesBefore } : {}),
  antePerPlayerBB: ante ?? 0,
  isChipEV: true,
  branches: (Object.entries(branches) as [BranchAction, string][]).map(([action, text]) =>
    // Written in quarters already.
    makeBranch(action, parseRangeString(text).weights as HandClassWeights, action === 'ALLIN' ? stack : sizes[action]),
  ),
  source: 'builtin',
});

const SIX: CanonicalPosition[] = ['LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const isBlind = (position: CanonicalPosition) => position === 'SB' || position === 'BB';

/** Answers to an open at 100 bb, `actor vs opener`. */
const VS_OPEN_100: Record<string, Branches> = {
  'HJ vs LJ': {
    '3BET': 'QQ+, JJ:50, TT:25, AKs, AQs:75, AJs:50, ATs:25, A5s:75, A4s:50, KQs:50, KJs:50, KTs:25, AKo, AQo:50, KQo:25',
    CALL: 'JJ:50, TT:75, 99:75, 88:50, 77:50, 66:25, AQs:25, AJs:50, ATs:50, KQs:50, KJs:25, QJs:50, JTs:50, T9s:25, AQo:25',
  },
  'CO vs LJ': {
    '3BET': 'QQ+, JJ:50, TT:50, 99:25, AKs, AQs:75, AJs:50, ATs:50, A5s:75, A4s:50, KQs:50, KJs:50, KTs:25, AKo, AQo:50, KQo:25',
    CALL: 'JJ:50, TT:50, 99:75, 88:75, 77:50, 66:50, 55:25, AQs:25, AJs:50, ATs:50, KQs:50, KJs:50, QJs:50, QTs:25, JTs:50, T9s:50, 98s:25, AQo:25',
  },
  'CO vs HJ': {
    '3BET': 'QQ+, JJ:75, TT:50, 99:25, AKs, AQs:75, AJs:75, ATs:50, A9s:25, A5s:75, A4s:50, A3s:25, KQs:75, KJs:50, KTs:50, QJs:25, AKo, AQo:75, AJo:25, KQo:50',
    CALL: 'JJ:25, TT:50, 99:75, 88:75, 77:75, 66:50, 55:25, AQs:25, AJs:25, ATs:50, KQs:25, KJs:50, KTs:25, QJs:50, QTs:50, JTs:75, T9s:50, 98s:25, AQo:25, KQo:25',
  },
  'BTN vs LJ': {
    '3BET': 'QQ+, JJ:50, TT:25, AKs, AQs:50, AJs:50, ATs:25, A5s:50, A4s:50, A3s:25, KQs:25, KJs:25, KTs:25, AKo:75, AQo:50, KQo:25',
    CALL: 'JJ:50, TT:75, 99, 88, 77, 66:75, 55:75, 44:50, 33:25, 22:25, AQs:50, AJs:50, ATs:75, A9s:25, KQs:75, KJs:75, KTs:50, QJs:75, QTs:50, JTs, T9s:75, 98s:50, 87s:50, 76s:50, 65s:25, AKo:25, AQo:50, AJo:25, KQo:25',
  },
  'BTN vs HJ': {
    '3BET': 'QQ+, JJ:75, TT:50, 99:25, AKs, AQs:75, AJs:50, ATs:50, A9s:25, A8s:25, A5s:75, A4s:50, A3s:50, KQs:50, KJs:50, KTs:25, K9s:25, QJs:25, AKo, AQo:50, AJo:25, KQo:50',
    CALL: 'JJ:25, TT:50, 99:75, 88, 77, 66, 55:75, 44:50, 33:50, 22:50, AQs:25, AJs:50, ATs:50, A9s:50, KQs:50, KJs:50, KTs:75, QJs:75, QTs:75, JTs, J9s:25, T9s, 98s:75, 87s:50, 76s:50, 65s:50, 54s:25, AQo:50, AJo:50, KQo:50',
  },
  'BTN vs CO': {
    '3BET': 'TT+, 99:50, 88:25, AKs, AQs, AJs:75, ATs:50, A9s:25, A8s:25, A5s:75, A4s:75, A3s:50, A2s:25, KQs:75, KJs:50, KTs:50, K9s:25, QJs:50, QTs:25, JTs:25, T9s:25, AKo, AQo:75, AJo:50, ATo:25, KQo:50, KJo:25',
    CALL: '99:50, 88:75, 77, 66, 55, 44:75, 33:50, 22:50, AJs:25, ATs:50, A9s:75, A8s:50, A7s:50, KQs:25, KJs:50, KTs:50, K9s:50, QJs:50, QTs:75, Q9s:50, JTs:75, J9s:75, T9s:75, T8s:50, 98s:75, 87s:75, 76s:75, 65s:50, 54s:50, AQo:25, AJo:50, ATo:25, KQo:50, KJo:25, QJo:25',
  },
  'SB vs LJ': {
    '3BET': 'QQ+, JJ:75, TT:50, 99:25, AKs, AQs, AJs:75, ATs:50, A5s:75, A4s:50, KQs:75, KJs:50, KTs:25, QJs:25, AKo, AQo:50',
    CALL: 'JJ:25, TT:50, 99:50, 88:50, 77:50, 66:25, AJs:25, KQs:25, KJs:25, QJs:25, JTs:25, AQo:25',
  },
  'SB vs HJ': {
    '3BET': 'TT+, 99:50, 88:25, AKs, AQs, AJs, ATs:75, A9s:25, A5s:75, A4s:50, A3s:25, KQs, KJs:75, KTs:50, QJs:50, JTs:25, AKo, AQo:75, AJo:25, KQo:50',
    CALL: '99:50, 88:50, 77:50, 66:25, 55:25, ATs:25, KJs:25, KTs:25, QJs:25, QTs:25, JTs:25, AQo:25',
  },
  'SB vs CO': {
    '3BET': '99+, 88:75, 77:50, 66:25, ATs+, A9s:75, A8s:50, A7s:25, A5s, A4s:75, A3s:50, A2s:25, KTs+, K9s:50, QJs, QTs:75, Q9s:25, JTs:75, J9s:25, T9s:50, 98s:25, AQo+, AJo:75, ATo:50, KQo:75, KJo:25',
    CALL: '88:25, 77:25, 66:25, 55:25, A9s:25, JTs:25, T9s:25, 98s:25',
  },
  'SB vs BTN': {
    '3BET': '88+, 77:75, 66:50, 55:25, A8s+, A7s:75, A6s:50, A5s, A4s, A3s:75, A2s:50, K9s+, K8s:50, K7s:25, Q9s+, J9s+, T9s, T8s:50, 98s:75, 87s:50, 76s:50, 65s:25, AJo+, ATo:75, A9o:25, KQo, KJo:75, KTo:25, QJo:50',
    CALL: '77:25, 66:25, 55:50, 44:50, 33:25, 22:25, A7s:25, A6s:25, K8s:25, 98s:25, 87s:25, 76s:25',
  },
  'BB vs LJ': {
    '3BET': 'QQ+, JJ:50, TT:25, AKs, AQs:75, AJs:50, ATs:25, A5s:75, A4s:50, KQs:50, KJs:50, KTs:25, K9s:25, QJs:25, JTs:25, T9s:25, 76s:25, 65s:25, 54s:25, AKo:75, AQo:25',
    CALL: 'JJ:50, TT:75, 99-22, AQs:25, AJs:50, ATs:75, A9s-A6s, A5s:25, A4s:50, A3s, A2s, KQs:50, KJs:50, KTs:75, K9s:75, K8s:75, K7s:50, K6s:50, QJs:75, QTs, Q9s, Q8s:50, JTs:75, J9s, J8s:50, T9s:75, T8s, 98s, 97s:75, 87s, 86s:50, 76s:75, 75s:50, 65s:75, 64s:50, 54s:75, 53s:25, AKo:25, AQo:75, AJo:75, ATo:25, KQo:75, KJo:25, QJo:25',
  },
  'BB vs HJ': {
    '3BET': 'QQ+, JJ:50, TT:50, 99:25, AKs, AQs:75, AJs:50, ATs:50, A9s:25, A5s:75, A4s:50, A3s:25, KQs:50, KJs:50, KTs:50, K9s:25, QJs:25, QTs:25, JTs:25, T9s:25, 98s:25, 76s:25, 65s:25, 54s:25, AKo, AQo:50, AJo:25, KQo:25',
    CALL: 'JJ:50, TT:50, 99:75, 88-22, AQs:25, AJs:50, ATs:50, A9s:75, A8s-A6s, A5s:25, A4s:50, A3s:75, A2s, KQs:50, KJs:50, KTs:50, K9s:75, K8s-K5s, K4s:50, K3s:50, K2s:25, QJs:75, QTs:75, Q9s, Q8s, Q7s:50, JTs:75, J9s, J8s, J7s:50, T9s:75, T8s, T7s:75, 98s:75, 97s, 96s:50, 87s, 86s:75, 76s:75, 75s:75, 65s:75, 64s:75, 54s:75, 53s:50, 43s:50, AQo:50, AJo:75, ATo:75, A9o:25, KQo:75, KJo:75, KTo:25, QJo:50, QTo:25, JTo:25',
  },
  'BB vs CO': {
    '3BET': 'JJ+, TT:75, 99:50, 88:25, AKs, AQs, AJs:75, ATs:50, A9s:25, A5s:75, A4s:75, A3s:50, A2s:25, KQs:75, KJs:50, KTs:50, K9s:25, K8s:25, QJs:50, QTs:50, Q9s:25, JTs:50, J9s:25, T9s:50, T8s:25, 98s:25, 87s:25, 76s:25, 65s:25, 54s:25, AKo, AQo:75, AJo:50, ATo:25, KQo:50, KJo:25',
    CALL: 'TT:25, 99:50, 88:75, 77-22, AJs:25, ATs:50, A9s:75, A8s-A6s, A5s:25, A4s:25, A3s:50, A2s:75, KQs:25, KJs:50, KTs:50, K9s:75, K8s:75, K7s-K2s, QJs:50, QTs:50, Q9s:75, Q8s-Q5s, Q4s:50, Q3s:50, Q2s:25, JTs:50, J9s:75, J8s, J7s, J6s:50, T9s:50, T8s:75, T7s, T6s:50, 98s:75, 97s, 96s:75, 87s:75, 86s, 85s:50, 76s:75, 75s, 74s:50, 65s:75, 64s, 63s:25, 54s:75, 53s:75, 43s:75, AQo:25, AJo:50, ATo:75, A9o:75, A8o:50, A7o:25, A5o:50, A4o:25, KQo:50, KJo:75, KTo:75, K9o:25, QJo:75, QTo:75, Q9o:25, JTo:75, J9o:25, T9o:50, 98o:25',
  },
  'BB vs BTN': {
    '3BET': 'JJ+, TT:75, 99:50, 88:25, 77:25, AKs, AQs, AJs:75, ATs:50, A9s:50, A8s:25, A5s:75, A4s:75, A3s:50, A2s:50, KQs:75, KJs:75, KTs:50, K9s:50, K8s:25, K7s:25, K6s:25, QJs:50, QTs:50, Q9s:50, Q8s:25, JTs:50, J9s:50, J8s:25, T9s:50, T8s:50, 98s:50, 97s:25, 87s:25, 86s:25, 76s:50, 65s:50, 54s:25, AKo, AQo, AJo:50, ATo:50, A9o:25, A5o:25, KQo:50, KJo:50, KTo:25, QJo:25',
    CALL: 'TT:25, 99:50, 88:75, 77:75, 66-22, AJs:25, ATs:50, A9s:50, A8s:75, A7s, A6s, A5s:25, A4s:25, A3s:50, A2s:50, KQs:25, KJs:25, KTs:50, K9s:50, K8s:75, K7s:75, K6s:75, K5s-K2s, QJs:50, QTs:50, Q9s:50, Q8s:75, Q7s-Q2s, JTs:50, J9s:50, J8s:75, J7s-J4s, J3s:50, T9s:50, T8s:50, T7s, T6s, T5s:50, 98s:50, 97s:75, 96s, 95s:50, 87s:75, 86s:75, 85s, 84s:50, 76s:50, 75s, 74s, 65s:50, 64s, 63s:75, 54s:75, 53s, 52s:50, 43s, 42s:25, AJo:50, ATo:50, A9o:75, A8o, A7o:75, A6o:75, A5o:75, A4o, A3o:75, A2o:50, KQo:50, KJo:50, KTo:75, K9o, K8o:50, K7o:25, QJo:75, QTo, Q9o:75, Q8o:25, JTo, J9o:75, J8o:25, T9o, T8o:50, 98o:75, 87o:50, 76o:25',
  },
  'BB vs SB': {
    '3BET': 'JJ+, TT:75, 99:50, 88:25, AKs, AQs, AJs:75, ATs:50, A9s:25, A5s:75, A4s:75, A3s:50, A2s:25, KQs:75, KJs:50, KTs:50, K9s:25, K7s:25, K6s:25, QJs:50, QTs:25, Q8s:25, JTs:25, J8s:25, T9s:25, T8s:25, 98s:25, 97s:25, 87s:25, 86s:25, 76s:25, 65s:25, 54s:25, AKo, AQo:75, AJo:50, ATo:25, A5o:25, A4o:25, KQo:25, KJo:25',
    CALL: 'TT:25, 99:50, 88:75, 77-22, AJs:25, ATs:50, A9s:75, A8s-A6s, A5s:25, A4s:25, A3s:50, A2s:75, KQs:25, KJs:50, KTs:50, K9s:75, K8s, K7s:75, K6s:75, K5s-K2s, QJs:50, QTs:75, Q9s, Q8s:75, Q7s-Q2s, JTs:75, J9s, J8s:75, J7s-J3s, T9s:75, T8s:75, T7s-T5s, 98s:75, 97s:75, 96s, 95s, 87s:75, 86s:75, 85s, 84s:50, 76s:75, 75s, 74s, 65s:75, 64s, 63s, 54s:75, 53s, 52s:75, 43s, 42s:50, AQo:25, AJo:50, ATo:75, A9o, A8o, A7o, A6o, A5o:75, A4o:75, A3o, A2o:75, KQo:75, KJo:75, KTo, K9o, K8o:75, K7o:75, K6o:50, K5o:25, QJo, QTo, Q9o, Q8o:75, Q7o:25, JTo, J9o, J8o:75, T9o, T8o:75, 98o, 97o:50, 87o:75, 76o:75, 65o:50',
  },
};

/** Opener's answer to a 3-bet at 100 bb, out of the hands he opened. */
const VS_3BET_100: Record<'earlyIP' | 'earlyBlinds' | 'coIP' | 'coBlinds' | 'btnBlinds' | 'sb', Branches> = {
  earlyIP: {
    '4BET': 'KK+, QQ:50, AKs:50, A5s:50, A4s:25, KQs:25, AKo:50, AQo:25',
    CALL: 'QQ:50, JJ, TT:75, 99:50, 88:25, 77:25, AKs:50, AQs, AJs:75, ATs:50, KQs:50, KJs:25, QJs:25, JTs:25, T9s:25, AKo:50, AQo:25',
  },
  earlyBlinds: {
    '4BET': 'KK+, QQ:50, AKs:50, A5s:50, A4s:25, AKo:50, AQo:25',
    CALL: 'QQ:50, JJ, TT, 99:75, 88:75, 77:50, 66:50, AKs:50, AQs, AJs, ATs:75, KQs, KJs:75, KTs:50, QJs:75, QTs:50, JTs:75, T9s:50, AKo:50, AQo:50',
  },
  coIP: {
    '4BET': 'KK+, QQ:75, JJ:25, AKs:75, AQs:25, A5s:50, A4s:50, A3s:25, KJs:25, AKo:75, AQo:25, KQo:25',
    CALL: 'QQ:25, JJ:75, TT, 99:75, 88:50, 77:25, AKs:25, AQs:75, AJs, ATs:75, KQs, KJs:50, KTs:50, QJs:50, QTs:25, JTs:50, T9s:50, 98s:25, AKo:25, AQo:50',
  },
  coBlinds: {
    '4BET': 'KK+, QQ:75, JJ:25, AKs:75, A5s:50, A4s:50, A3s:25, K9s:25, AKo:75, AQo:25, AJo:25',
    CALL: 'QQ:25, JJ:75, TT, 99, 88:75, 77:75, 66:50, 55:50, 44:25, AKs:25, AQs, AJs, ATs, A9s:50, A5s:25, KQs, KJs, KTs:75, QJs, QTs:75, JTs, J9s:50, T9s:75, 98s:50, 87s:50, 76s:50, AKo:25, AQo:75, KQo:50',
  },
  btnBlinds: {
    '4BET': 'KK+, QQ:75, JJ:50, TT:25, AKs, AQs:25, A9s:25, A8s:25, A5s:50, A4s:50, A3s:50, K9s:25, K8s:25, Q9s:25, AKo, AQo:25, AJo:25, ATo:25, KQo:25, KJo:25',
    CALL: 'QQ:25, JJ:50, TT:75, 99, 88, 77, 66:75, 55:75, 44:50, 33:50, 22:50, AQs:75, AJs, ATs, A9s:75, A8s:50, A7s:50, A6s:25, A5s:50, A4s:50, A3s:25, KQs, KJs, KTs, K9s:50, QJs, QTs, Q9s:50, JTs, J9s:75, J8s:25, T9s, T8s:50, 98s:75, 97s:25, 87s:75, 86s:25, 76s:75, 65s:75, 54s:75, AQo:75, AJo:50, KQo:50',
  },
  sb: {
    '4BET': 'KK+, QQ:75, JJ:50, AKs:75, AQs:25, A5s:50, A4s:50, A3s:25, K9s:25, K8s:25, Q9s:25, AKo:75, AQo:25, AJo:25, KQo:25',
    CALL: 'QQ:25, JJ:50, TT, 99, 88, 77:75, 66:75, 55:50, 44:50, 33:25, 22:25, AKs:25, AQs:75, AJs, ATs, A9s:75, A8s:50, A7s:50, A5s:50, A4s:25, KQs, KJs, KTs, K9s:50, QJs, QTs, Q9s:50, JTs, J9s:75, T9s, T8s:50, 98s:75, 87s:75, 76s:75, 65s:50, 54s:50, AKo:25, AQo:75, AJo:50, KQo:50, KJo:25',
  },
};

/** 3-bettor's answer to a 4-bet at 100 bb, out of the hands he 3-bet. */
const VS_4BET_100: Record<'early' | 'ip' | 'blinds', Branches> = {
  early: {
    ALLIN: 'KK+, QQ:25, AKs:50, A5s:25, AKo:50',
    CALL: 'QQ:75, JJ:50, TT:25, AKs:50, AQs:50, AJs:25, KQs:25, AKo:25',
  },
  ip: {
    ALLIN: 'KK+, QQ:50, JJ:25, AKs:50, A5s:50, A4s:25, AKo:75',
    CALL: 'QQ:50, JJ:75, TT:75, 99:25, AKs:50, AQs:75, AJs:50, ATs:25, KQs:50, KJs:25, QJs:25, JTs:25, AKo:25, AQo:25',
  },
  blinds: {
    ALLIN: 'KK+, QQ:75, JJ:25, AKs:75, A5s:50, A4s:25, AKo:75',
    CALL: 'QQ:25, JJ:75, TT:50, 99:25, AKs:25, AQs:75, AJs:50, ATs:25, KQs:50, KJs:25, QJs:25, JTs:25, AKo:25, AQo:25',
  },
};

function vs3betGroup(opener: CanonicalPosition, threeBettor: CanonicalPosition) {
  if (opener === 'SB') return VS_3BET_100.sb;
  if (opener === 'BTN') return VS_3BET_100.btnBlinds;
  if (opener === 'CO') return isBlind(threeBettor) ? VS_3BET_100.coBlinds : VS_3BET_100.coIP;
  return isBlind(threeBettor) ? VS_3BET_100.earlyBlinds : VS_3BET_100.earlyIP;
}

function vs4betGroup(threeBettor: CanonicalPosition, opener: CanonicalPosition) {
  if (opener === 'LJ' || opener === 'HJ') return VS_4BET_100.early;
  return isBlind(threeBettor) && opener !== 'SB' ? VS_4BET_100.blinds : VS_4BET_100.ip;
}

/** Answers to an open, a 3-bet and a 4-bet at 100 bb for every pair of positions 6-handed. */
const facing100 = (format: GameFormat) =>
  Object.entries(VS_OPEN_100).flatMap(([pair, branches]) => {
    const [actor, opener] = pair.split(' vs ') as [CanonicalPosition, CanonicalPosition];
    const open = opener === 'SB' ? 3 : 2.5;
    const threeBet = opener === 'SB' ? 9 : isBlind(actor) ? 11 : 7.5;
    const fourBet = isBlind(actor) && opener !== 'SB' ? 24 : 21;
    const base = { format, seats: 6, stack: 100 } as const;
    return [
      spot({ ...base, type: 'VS_OPEN', actor, opponent: opener, facing: open, sizes: { '3BET': threeBet, CALL: open }, branches }),
      spot({ ...base, type: 'VS_3BET', actor: opener, opponent: actor, facing: threeBet, sizes: { '4BET': fourBet, CALL: threeBet }, branches: vs3betGroup(opener, actor) }),
      spot({ ...base, type: 'VS_4BET', actor, opponent: opener, facing: fourBet, sizes: { CALL: fourBet }, branches: vs4betGroup(actor, opener) }),
    ];
  });

const preset = (size: '6' | '9', position: string) => PRESET_RANGES[size].find((p) => p.position === position)!.range;
const CASH_OPENINGS = [
  ...SIX.slice(0, 5).map((actor) => ({ seats: 6 as const, actor, range: preset('6', actor === 'LJ' ? 'UTG' : actor) })),
  ...(['UTG', 'UTG1', 'UTG2'] as const).map((actor) => ({ seats: 9 as const, actor, range: preset('9', actor.replace(/(\d)$/, '+$1')) })),
].map(({ seats, actor, range }) => spot({ format: 'CASH', seats, stack: 100, type: 'RFI', actor, sizes: { OPEN: actor === 'SB' ? 3 : 2.5 }, branches: { OPEN: range } }));

const MTT_ANTE = 0.125;
/** With antes, by stack. At 10 bb the only opening is all-in. */
const MTT_OPENINGS: Record<number, Partial<Record<CanonicalPosition, string>>> = {
  100: {
    LJ: '55+, 44:50, 33:50, A2s+, K8s+, K7s:50, K6s:25, Q9s+, J9s+, T8s+, 98s, 87s:75, 76s:50, 65s:50, ATo+, A9o:25, KJo+, KTo:25, QJo:50',
    HJ: '44+, 33:75, 22:50, A2s+, K6s+, K5s:50, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, 54s:50, A9o+, A8o:25, KTo+, QTo+, JTo:50',
    CO: '22+, A2s+, K3s+, K2s:50, Q6s+, Q5s:50, J7s+, T7s+, 97s+, 96s:50, 86s+, 75s+, 65s, 64s:50, 54s, A7o+, A5o, A4o:50, A6o:25, KTo+, K9o:50, QTo+, JTo, T9o:50',
    BTN: '22+, A2s+, K2s+, Q2s+, J4s+, J3s:50, T6s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K7o+, K6o:50, Q8o+, J8o+, T8o+, 97o+, 87o, 76o:50',
    SB: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K7o+, K6o:50, Q8o+, J8o+, T8o+, 98o, 87o:50',
  },
  40: {
    LJ: '55+, 44:50, A3s+, A2s:50, K8s+, K7s:25, Q9s+, J9s+, T9s, T8s:50, 98s:50, 87s:25, ATo+, KJo+, KTo:25, QJo:25',
    HJ: '44+, 33:50, 22:25, A2s+, K6s+, Q8s+, J8s+, T8s+, 98s, 97s:50, 87s:75, 76s:50, A9o+, KTo+, QJo, QTo:25',
    CO: '22+, A2s+, K3s+, Q7s+, Q6s:50, J7s+, T7s+, 97s+, 86s+, 76s, 75s:50, 65s, 54s:50, A7o+, A5o:75, KTo+, K9o:25, QTo+, JTo:75',
    BTN: '22+, A2s+, K2s+, Q3s+, J5s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, 53s:50, A2o+, K8o+, K7o:50, Q9o+, J9o+, T8o+, 98o, 87o:50',
    SB: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 86s+, 75s+, 65s, 54s, A2o+, K8o+, Q9o+, J9o+, T9o',
  },
  20: {
    LJ: '66+, 55:75, 44:25, A4s+, A3s:50, K9s+, K8s:25, QTs+, Q9s:50, JTs, J9s:50, T9s:50, ATo+, KJo+, KTo:25',
    HJ: '55+, 44:50, 33:25, A2s+, K8s+, K7s:25, Q9s+, J9s+, T9s, T8s:25, 98s:50, A9o+, KJo+, KTo:75, QJo:75',
    CO: '33+, 22:50, A2s+, K5s+, Q8s+, J8s+, T8s+, 98s, 97s:25, 87s:50, A7o+, A5o:50, KTo+, QTo+, JTo:50',
    BTN: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 97s+, 87s, 86s:50, 76s:75, 65s:50, A2o+, K8o+, Q9o+, J9o+, T9o, 98o:25',
    SB: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 97s+, 87s, 76s, 65s:50, A2o+, K8o+, Q9o+, J9o+, T9o',
  },
};
const MTT_JAMS: Partial<Record<CanonicalPosition, string>> = {
  LJ: '55+, 44:50, A8s+, A7s:50, A5s:75, A4s:25, KTs+, K9s:25, QTs+, JTs, ATo+, KQo',
  HJ: '44+, 33:50, A5s+, A4s:75, A3s:50, K9s+, Q9s+, J9s+, T9s, ATo+, A9o:50, KQo, KJo:50',
  CO: '33+, 22:75, A2s+, K8s+, K7s:50, Q9s+, J9s+, T9s, T8s:50, 98s:50, A8o+, A7o:75, A5o:50, KJo+, KTo:50, QJo:50',
  BTN: '22+, A2s+, K4s+, K3s:50, Q7s+, J8s+, T7s+, 97s+, 87s, 76s:50, A2o+, K9o+, K8o:50, QTo+, Q9o:25, JTo, T9o:50',
  SB: '22+, A2s+, K2s+, Q3s+, J5s+, T6s+, 96s+, 85s+, 75s+, 65s, 54s, A2o+, K4o+, K3o:50, Q8o+, J8o+, T8o+, 98o, 87o:50',
};
const MTT_BB_40: Partial<Record<CanonicalPosition, Branches>> = {
  LJ: {
    '3BET': 'QQ+, JJ:50, AKs, AQs:50, A5s:50, A4s:25, KTs:25, K9s:25, QJs:25, AKo:75, AQo:25, KQo:25',
    CALL: 'JJ:50, TT-22, AQs:50, AJs-A6s, A5s:50, A4s:75, A3s, A2s, KQs, KJs, KTs:75, K9s:75, K8s-K4s, K3s:50, QJs:75, QTs-Q7s, Q6s:50, JTs-J7s, T9s-T7s, 98s, 97s, 96s:50, 87s, 86s, 76s, 75s, 65s, 64s:50, 54s, 53s:50, 43s:50, AKo:25, AQo:75, AJo, ATo, A9o:50, KQo:75, KJo, KTo:50, QJo:75, QTo:50, JTo:50, T9o:25',
  },
  CO: {
    '3BET': 'JJ+, TT:50, AKs, AQs, AJs:50, A5s:50, A4s:50, A3s:25, KQs:50, K9s:25, K8s:25, QJs:25, Q9s:25, J9s:25, T8s:25, AKo, AQo:75, AJo:25, KQo:25, A5o:25',
    CALL: 'TT:50, 99-22, AJs:50, ATs-A6s, A5s:50, A4s:50, A3s:75, A2s, KQs:50, KJs, KTs, K9s:75, K8s:75, K7s-K2s, QJs:75, QTs, Q9s:75, Q8s-Q3s, JTs, J9s:75, J8s-J5s, T9s, T8s:75, T7s, T6s, 98s-96s, 95s:50, 87s-85s, 76s-74s, 65s-63s, 54s, 53s, 43s, AQo:25, AJo:75, ATo, A9o, A8o, A7o:75, A6o:50, A5o:75, A4o:75, A3o:50, KQo:75, KJo, KTo, K9o:75, QJo, QTo, Q9o:75, JTo, J9o:75, T9o, T8o:50, 98o:75, 87o:50',
  },
  BTN: {
    '3BET': 'TT+, 99:50, 88:25, AKs, AQs, AJs:75, ATs:25, A5s:50, A4s:50, A3s:50, KQs:50, KJs:25, K9s:25, K7s:25, K6s:25, QJs:25, Q9s:25, Q8s:25, J9s:25, J8s:25, T8s:25, 97s:25, AKo, AQo, AJo:50, ATo:25, A5o:25, A4o:25, KQo:50, KJo:25',
    CALL: '99:50, 88:75, 77-22, AJs:25, ATs:75, A9s-A6s, A5s:50, A4s:50, A3s:50, A2s, KQs:50, KJs:75, KTs, K9s:75, K8s, K7s:75, K6s:75, K5s-K2s, QJs:75, QTs, Q9s:75, Q8s:75, Q7s-Q2s, JTs, J9s:75, J8s:75, J7s-J3s, T9s, T8s:75, T7s-T5s, 98s, 97s:75, 96s, 95s, 87s-84s, 76s-74s, 65s-63s, 54s-52s, 43s, AJo:50, ATo:75, A9o-A6o, A5o:75, A4o:75, A3o, A2o, KQo:50, KJo:75, KTo-K8o, K7o:75, K6o:50, QJo-Q9o, Q8o:75, JTo, J9o, J8o:75, T9o, T8o, 98o, 97o:50, 87o, 76o:75, 65o:50',
  },
};

const SPIN_OPENINGS: Record<number, Partial<Record<CanonicalPosition, string>>> = {
  25: {
    BTN: '22+, A2s+, K2s+, Q4s+, Q3s:50, J7s+, T7s+, 97s+, 86s+, 76s, 65s:75, A2o+, K7o+, K6o:50, Q9o+, J9o+, T9o, T8o:25, 98o:50',
    SB: '22+, A2s+, K2s+, Q2s+, J5s+, T6s+, 96s+, 86s+, 75s+, 65s, 54s, A2o+, K5o+, Q8o+, J8o+, T8o+, 98o',
  },
};
const SPIN_JAMS: Partial<Record<CanonicalPosition, string>> = {
  BTN: '22+, A2s+, K5s+, K4s:50, Q8s+, J8s+, T8s+, 98s, 87s:50, A2o+, K9o+, K8o:50, QTo+, JTo:75',
  SB: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 86s+, 76s, 65s, 54s:50, A2o+, K5o+, Q8o+, J8o+, T8o+, 98o',
};

const openings = (format: GameFormat, seats: TableSeats, stacks: Record<number, Partial<Record<CanonicalPosition, string>>>, ante: number) =>
  Object.entries(stacks).flatMap(([stack, ranges]) =>
    (Object.entries(ranges) as [CanonicalPosition, string][]).map(([actor, range]) =>
      spot({ format, seats, stack: Number(stack), type: 'RFI', actor, ante, sizes: { OPEN: actor === 'SB' ? 3 : Number(stack) >= 100 ? 2.5 : 2 }, branches: { OPEN: range } }),
    ),
  );
const jams = (format: GameFormat, seats: TableSeats, ranges: Partial<Record<CanonicalPosition, string>>, ante: number) =>
  (Object.entries(ranges) as [CanonicalPosition, string][]).map(([actor, range]) => spot({ format, seats, stack: 10, type: 'RFI', actor, ante, branches: { ALLIN: range } }));

let built: PreflopReferenceSpot[] | null = null;
/** Expanded at the first use. */
export const builtinReferences = (): PreflopReferenceSpot[] =>
  (built ??= [
    ...CASH_OPENINGS,
    ...facing100('CASH'),
    ...openings('MTT', 6, MTT_OPENINGS, MTT_ANTE),
    ...jams('MTT', 6, MTT_JAMS, MTT_ANTE),
    // Same answers as in cash games, without antes: the difference is pointed out by the matching.
    ...facing100('MTT'),
    ...(Object.entries(MTT_BB_40) as [CanonicalPosition, Branches][]).map(([opener, branches]) =>
      spot({ format: 'MTT', seats: 6, stack: 40, type: 'VS_OPEN', actor: 'BB', opponent: opener, facing: 2, ante: MTT_ANTE, sizes: { '3BET': 8, CALL: 2 }, branches }),
    ),
    ...openings('SPIN', 3, SPIN_OPENINGS, 0),
    ...jams('SPIN', 3, SPIN_JAMS, 0),
  ]);

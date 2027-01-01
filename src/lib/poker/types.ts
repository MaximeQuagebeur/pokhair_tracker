export type GameType = 'cash' | 'tournament' | 'expresso';
export type Room = 'winamax' | 'betclic';
export type Position = 'UTG' | 'MP' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
/** Last street of the hand ('showdown' when cards were shown down). */
export type EndStreet = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

/** Original text of a hand (Winamax or Betclic format), used by the replayer. */
export interface HandText {
  id: string;
  text: string;
}

/** Result of one tournament / Expresso, read from Winamax "summary" files. */
export interface TournamentRecord {
  /** Winamax tournament id (e.g. `1174072266`). */
  id: string;
  /** Absent on records synced before Betclic support: Winamax. */
  room?: Room;
  name: string;
  gameType: Exclude<GameType, 'cash'>;
  /** Same label as `HandRecord.limit` for tournaments ("0,25€", "Freeroll"). */
  limit: string;
  startTime: number;
  endTime: number;
  /** Total cost in € (buy-in + fee). */
  buyIn: number;
  /** Total € won (`You won`, 0 if absent). */
  winnings: number;
  /** winnings - buyIn. */
  net: number;
  position: number | null;
  players: number | null;
  finished: boolean;
  sourceFile: string;
}

/** Per-hand decisions of an opponent, defined like the hero's fields of the same name. */
export const OPPONENT_FLAGS = [
  'vpip',
  'pfr',
  // Called the big blind before any raise (open-limp or over-limp).
  'limp',
  // First decision in a pot nobody raised, outside the big blind.
  'limpOpportunity',
  'threeBetOpportunity',
  'threeBet',
  'threeBetFaced',
  'foldToThreeBet',
  // Folded to in CO / BTN / SB.
  'stealOpportunity',
  'steal',
  // In the blinds, first to act facing a steal attempt with no caller.
  'stealFaced',
  'foldToSteal',
  // Preflop aggressor, first to bet the flop.
  'cbetOpportunity',
  'cbet',
  'cbetFaced',
  'foldToCbet',
  'sawFlop',
  'showdown',
  'wonAtShowdown',
  // Collected a pot, with or without showdown, after seeing the flop.
  'wonAfterFlop',
  // Posted a blind out of turn, without waiting for the big blind.
  'deadBlind',
] as const;
export type OpponentFlag = (typeof OPPONENT_FLAGS)[number];

/** An opponent dealt into the hand. Flags and counters are only stored when set, to keep records small. */
export interface HandOpponent extends Partial<Record<OpponentFlag, true>> {
  name: string;
  position: Position | null;
  /** collected - invested, same unit as `HandRecord.net`. */
  net: number;
  /** Hole cards shown down. */
  cards?: string[];
  /** Postflop bets + raises. */
  postflopAggression?: number;
  /** Raises among `postflopAggression`. */
  postflopRaises?: number;
  postflopCalls?: number;
  /** Stack at the start of the hand, in big blinds. Absent on records synced before the player profiles. */
  stackBB?: number;
}

export interface HandRecord {
  /** Winamax HandId (e.g. `22989145-288-1790794436`) or Betclic Hand ID. */
  id: string;
  /** Absent on records synced before Betclic support: Winamax. */
  room?: Room;
  /** Epoch ms (UTC). */
  timestamp: number;
  table: string;
  /** Table size (5 for a 5-max table). Absent on records synced before it was stored. */
  maxSeats?: number;
  game: string;
  gameType: GameType;
  /** Cash: "NL2", "PLO10"… ; tournaments: total buy-in ("1€", "Freeroll"). */
  limit: string;
  smallBlind: number;
  bigBlind: number;
  hero: string;
  heroCards: string[];
  /** Sum of hero's blinds, antes, calls, bets and raises (€ for cash, chips for tournaments). */
  invested: number;
  /** Sum of hero's `collected` / summary `won` amounts (net of rake, uncalled bets included). */
  collected: number;
  /** collected - invested. */
  net: number;
  /** All-in adjusted expected net (equals `net` when no pre-river all-in). */
  allInEv: number;
  allInAdjusted: boolean;
  rake: number;
  /** Hero reached showdown without folding. */
  showdown: boolean;
  wonAtShowdown: boolean;
  sawFlop: boolean;
  vpip: boolean;
  pfr: boolean;
  threeBetOpportunity: boolean;
  threeBet: boolean;
  postflopBets: number;
  postflopRaises: number;
  postflopCalls: number;
  heroPosition: Position | null;
  /** Winamax "Total pot" (rake included). */
  pot: number;
  endStreet: EndStreet;
  /** Hero preflop actions, one letter each: F fold, X check, C call, R raise (e.g. "RC"). */
  preflopActions: string;
  /** Hero open-raised first in from CO / BTN / SB. */
  steal: boolean;
  /** Hero open-raised and acted facing a 3-bet. */
  threeBetFaced: boolean;
  foldToThreeBet: boolean;
  /** Hero acted facing the flop continuation bet of the preflop raiser. */
  cbetFaced: boolean;
  foldToCbet: boolean;
  /** Final board ([] when the hand ended preflop). */
  board: string[];
  /** Players still in the hand when preflop action ended. */
  playersInPot: number;
  /** Hero's share of the rake (pots won), same unit as `net`. */
  heroRake: number;
  /** Hero was all-in at some point of the hand (bet, raise, call or blind). */
  heroAllIn: boolean;
  /** Players dealt in besides the hero, in seat order. Absent on records synced before the player directory. */
  opponents?: HandOpponent[];
  /**
   * Every decision of the hand, "street/street…|winners": one digit for the player (0 = hero, then `opponents` from 1)
   * and one letter (f fold, x check, c call, b bet, r raise). E.g. "1f0r2c/2x0b2f|0". Absent on older records.
   */
  line?: string;
  /** Size of each bet ("b") of `line`, in order, as a % of the pot before it. */
  betSizes?: number[];
  sourceFile: string;
}

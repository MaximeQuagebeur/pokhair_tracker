/** Catalogue of preflop reference ranges ("GTO simplifiée"): nothing is solved live, a spot is matched to its closest entry. */

export type GameFormat = 'CASH' | 'MTT' | 'SPIN';
/** Counted back from the button, whatever the number of players: the first to speak 6-handed is the LJ. */
export type CanonicalPosition = 'UTG' | 'UTG1' | 'UTG2' | 'LJ' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
export type PreflopSpotType = 'RFI' | 'VS_OPEN' | 'VS_3BET' | 'VS_4BET' | 'VS_SHOVE' | 'SQUEEZE';
export type BranchAction = 'OPEN' | 'CALL' | '3BET' | '4BET' | 'ALLIN';
export type QuarterWeight = 0.25 | 0.5 | 0.75 | 1;
export type TableSeats = 2 | 3 | 5 | 6 | 8 | 9;

/** By starting hand ("AKs"), those never played left out. */
export type HandClassWeights = Record<string, QuarterWeight>;

export interface PreflopActionBranch {
  action: BranchAction;
  label: string;
  /** Total bet in bb. */
  sizingBB?: number;
  /** Out of 1326. */
  comboCount: number;
  pctOfHands: number;
  /** After a first action, how often each hand that got there plays this one. */
  weights: HandClassWeights;
}

export interface PreflopReferenceSpot {
  id: string;
  format: GameFormat;
  tableMaxSeats: TableSeats;
  stackBB: number;
  spotType: PreflopSpotType;
  /** Player whose range it is. */
  actorPos: CanonicalPosition;
  /** Last raiser, none for an opening. */
  opponentPos?: CanonicalPosition;
  /** SQUEEZE only. */
  callerPos?: CanonicalPosition;
  /** VS_SHOVE only: raises before the decision, the shove included. */
  raisesBefore?: number;
  facingSizingBB?: number;
  antePerPlayerBB?: number;
  rakeLabel?: string;
  isChipEV: boolean;
  branches: PreflopActionBranch[];
  /** Where the range comes from: shipped with the app (approximate), or pasted by the user. */
  source: 'builtin' | 'user';
}

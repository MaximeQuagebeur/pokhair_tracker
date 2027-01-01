import type { Weights } from './engine';

/** 0 preflop, 1 flop, 2 turn, 3 river. */
export type Street = 0 | 1 | 2 | 3;
export const STREET_INDEXES: readonly Street[] = [0, 1, 2, 3];
export const STREET_NAMES = ['Préflop', 'Flop', 'Turn', 'River'] as const;
/** Board cards dealt on each street. */
export const BOARD_SIZES = [0, 3, 4, 5] as const;

/**
 * Seats are numbered in preflop order and aligned on the blinds, so that the button keeps its number (and its
 * range) whatever the number of players: an n-handed table uses the last n seats.
 */
export const MAX_PLAYERS = 10;
export const BTN = 7;
export const SB = 8;
export const BB = 9;

/** f fold, x check, c call, b bet or raise. */
export type ActionKind = 'f' | 'x' | 'c' | 'b';

export interface LabAction {
  seat: number;
  kind: ActionKind;
  /** Total bet of the street in bb, for a bet or a raise. */
  to?: number;
}

/** `street:ordinal` of a player's action: each action carries the range it is taken with. */
export type ActionKey = `${number}:${number}`;

export interface LabSeat {
  /**
   * Frequency of each combo for each action. Missing = default: nothing for the first preflop action, everything
   * that got there for the others. The hero has none (his hand is known), nor does a fold.
   */
  ranges: Record<ActionKey, Weights>;
}

export interface Rake {
  /** Percentage of the final pot. */
  percent: number;
  /** Cap in bb, null = none. */
  cap: number | null;
}

/** A spot being studied. Edits are immutable: every function of `lib/lab` returns a new state. Amounts in bb. */
export interface LabState {
  /** Hole cards then board; null = not chosen. */
  hero: (number | null)[];
  board: (number | null)[];
  players: number;
  heroSeat: number;
  /** False in a new lab, until the hero's position is picked. */
  seatChosen: boolean;
  /** Starting stacks, blinds included. */
  stacks: number[];
  /** Live chips posted before the deal (blinds). */
  posts: number[];
  /** Dead chips in the pot (antes). */
  dead: number;
  actions: LabAction[][];
  seats: LabSeat[];
  /** Share of his equity the hero expects to realize, in %, per street. */
  realization: number[];
  rake: Rake;
  notes: string[];
  /** Selected decision: index in the street's actions, -1 = the street itself. */
  street: Street;
  node: number;
  /** Player displayed: an opponent's range, or the hero's hand when it is his seat. */
  villain: number;
}

/** Frequencies (‰) by grid cell; an array when the combos of the cell differ. Defaults are left out. */
export type PackedCells = Record<string, number | number[]>;

/** JSON form of a LabState (IndexedDB, Turso). */
export interface LabData {
  v: 1;
  hero: (number | null)[];
  board: (number | null)[];
  players: number;
  heroSeat: number;
  /** Absent from the first labs: chosen. */
  seatChosen?: boolean;
  stacks: number[];
  posts: number[];
  dead: number;
  actions: LabAction[][];
  seats: { ranges: Record<string, PackedCells> }[];
  realization: number[];
  rake: Rake;
  notes: string[];
  street: number;
  node: number;
  villain: number;
}

export interface LabRecord {
  id: string;
  /** Chosen by the user; empty = titled after its content. */
  name: string;
  /** Hand the lab was created from. */
  handId: string | null;
  createdAt: number;
  data: LabData;
  updatedAt: number;
  /** Local edit waiting for the cloud. */
  dirty?: 0 | 1;
  /** Deleted labs are kept (emptied) so the deletion reaches the other devices. */
  deleted?: boolean;
}

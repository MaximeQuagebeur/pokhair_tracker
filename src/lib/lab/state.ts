import { CELL_COMBOS, CELLS, COMBO_A, COMBO_B, COMBOS, type Weights } from './engine';
import { buildLine, roundBB, seatsOf, shareToSize, sizeToShare, streetDealt, type Line, type LineNode } from './line';
import {
  BB,
  BOARD_SIZES,
  BTN,
  MAX_PLAYERS,
  SB,
  STREET_INDEXES,
  type ActionKey,
  type ActionKind,
  type LabAction,
  type LabData,
  type LabSeat,
  type LabState,
  type PackedCells,
  type Rake,
  type Street,
} from './types';

export const LAB_NOTE_MAX = 5000;
export const DEFAULT_RAKE: Rake = { percent: 5, cap: 3 };

// Shared defaults: never written to.
const NOTHING: Weights = new Float32Array(COMBOS);
const EVERYTHING: Weights = new Float32Array(COMBOS).fill(1);

const actionKey = (street: number, ordinal: number): ActionKey => `${street}:${ordinal}`;
const isOpening = (key: string) => key === '0:0';
const defaultRange = (key: string) => (isOpening(key) ? NOTHING : EVERYTHING);

export function blankLab(rake: Rake = DEFAULT_RAKE): LabState {
  const posts = new Array<number>(MAX_PLAYERS).fill(0);
  posts[SB] = 0.5;
  posts[BB] = 1;
  return {
    hero: [null, null],
    board: [null, null, null, null, null],
    players: 6,
    heroSeat: BB,
    seatChosen: false,
    stacks: new Array<number>(MAX_PLAYERS).fill(100),
    posts,
    dead: 0,
    actions: [[], [], [], []],
    seats: Array.from({ length: MAX_PLAYERS }, () => ({ ranges: {} })),
    realization: [100, 100, 100, 100],
    rake,
    notes: ['', '', '', ''],
    street: 0,
    node: -1,
    villain: BTN,
  };
}

const replaceAt = <T>(list: readonly T[], index: number, value: T): T[] => list.map((item, i) => (i === index ? value : item));

export const rangeOf = (state: LabState, seat: number, street: number, ordinal: number): Weights =>
  state.seats[seat].ranges[actionKey(street, ordinal)] ?? defaultRange(actionKey(street, ordinal));

export function setRange(state: LabState, seat: number, street: number, ordinal: number, weights: Weights | null): LabState {
  const { [actionKey(street, ordinal)]: _, ...others } = state.seats[seat].ranges;
  const ranges = weights ? { ...others, [actionKey(street, ordinal)]: weights } : others;
  return { ...state, seats: replaceAt(state.seats, seat, { ...state.seats[seat], ranges }) };
}

/** Writes `value` on some combos of a range. */
export function paint(weights: Weights, ids: readonly number[], value: number): Weights {
  const next = weights.slice();
  for (const id of ids) next[id] = value;
  return next;
}

/** Cards known on a street: hero's hand and board. */
export function knownCards(state: Pick<LabState, 'hero' | 'board'>, street: number) {
  const known = new Uint8Array(52);
  for (const card of [...state.hero, ...state.board.slice(0, BOARD_SIZES[street])]) if (card !== null) known[card] = 1;
  return known;
}

/** Number of actions a seat has taken once the node is reached (`node` = -1: at the end of the street). */
export function actionsUntil(line: Line, seat: number, street: number, node: number) {
  const at = line.nodes[street][node];
  if (!at) return Math.max(1, line.streets[street].count[seat]);
  return line.nodes[street].filter((n) => n.seat === seat && n.index <= node).length;
}

/**
 * Range of an opponent: product of the frequencies of his actions, on the previous streets then for his `taken`
 * first actions of this street. Combos holding a known card are removed.
 */
export function rangeAt(state: LabState, line: Line, seat: number, street: number, taken: number): Weights {
  const factors: Weights[] = [];
  for (let s = 0; s <= street; s++) {
    const count = s < street ? Math.max(1, line.streets[s].count[seat]) : taken;
    for (let k = 0; k < count; k++) {
      const fold = line.nodes[s].some((node) => node.seat === seat && node.ordinal === k && node.kind === 'f');
      if (!fold) factors.push(rangeOf(state, seat, s, k));
    }
  }
  const known = knownCards(state, street);
  const out = new Float32Array(COMBOS);
  for (let id = 0; id < COMBOS; id++) {
    if (known[COMBO_A[id]] || known[COMBO_B[id]]) continue;
    let weight = 1;
    for (const factor of factors) weight *= factor[id];
    out[id] = weight;
  }
  return out;
}

/** The range being edited: the displayed opponent's action at the selected decision, or the closest one. */
export interface RangeTarget {
  street: Street;
  ordinal: number;
  node: LineNode | null;
  /** The action is a fold: there is no range to build. */
  folded: boolean;
  /** First preflop action: the range is built from scratch, others only filter it. */
  opening: boolean;
  /** Action taken after the selected decision: not part of the equity the hero had then. */
  later: boolean;
}

export function rangeTarget(state: LabState, line: Line): RangeTarget {
  const { street, node, villain } = state;
  const nodes = line.nodes[street];
  const selected = nodes[node];
  const taken = actionsUntil(line, villain, street, node);
  const ordinal = Math.max(1, taken) - 1;
  const target = nodes.find((n) => n.seat === villain && n.ordinal === ordinal) ?? null;
  return { street, ordinal, node: target, folded: target?.kind === 'f', opening: street === 0 && ordinal === 0, later: !!target && !!selected && target.index > selected.index };
}

/**
 * Opponents the hero's equity is computed against at one of his decisions. Those who fold right after it are left
 * out, unless they are all he has left to play against: they then count only if their range is known.
 */
export function rivalsAt(state: LabState, line: Line, decision: LineNode) {
  const rivals = decision.inHand.filter((seat) => seat !== state.heroSeat);
  const answer = (seat: number) => line.nodes[decision.street].find((n) => n.seat === seat && n.index > decision.index);
  const staying = rivals.filter((seat) => answer(seat)?.kind !== 'f');
  if (staying.length) return staying;
  return rivals.filter((seat) => decision.street > 0 || actionsUntil(line, seat, 0, decision.index) > 0);
}

/** Opponents still in the hand when the street starts. */
export const opponentsOn = (state: LabState, line: Line, street: number) =>
  line.seats.filter((seat) => seat !== state.heroSeat && !line.streets[street].foldedAtStart[seat]);

/**
 * Makes a state consistent after an edit: cuts the illegal actions, drops the ranges whose action turned into a fold
 * (a player who folds has no range left), and keeps the selection on something that exists.
 */
export function settle(input: LabState): { state: LabState; line: Line } {
  const line = buildLine(input);
  let { street, node, villain } = input;
  while (street > 0 && !streetDealt(input, street)) {
    street = (street - 1) as Street;
    node = -1;
  }
  if (node >= line.nodes[street].length) node = -1;

  const seats = input.seats.map((seat, index): LabSeat => {
    const folds = line.nodes.flat().filter((n) => n.seat === index && n.kind === 'f' && seat.ranges[actionKey(n.street, n.ordinal)]);
    if (!folds.length) return seat;
    const ranges = { ...seat.ranges };
    for (const fold of folds) delete ranges[actionKey(fold.street, fold.ordinal)];
    return { ranges };
  });

  // Unchanged parts keep their reference: the equity is only computed again when its inputs change.
  const state: LabState = {
    ...input,
    actions: line.actions.every((list, s) => list === input.actions[s]) ? input.actions : line.actions,
    seats: seats.every((seat, i) => seat === input.seats[i]) ? input.seats : seats,
    street,
    node,
    villain,
  };
  const opponents = opponentsOn(state, line, street);
  if (villain !== input.heroSeat && opponents.length && !opponents.includes(villain)) state.villain = opponents[0];
  return { state, line };
}

const hasActions = (state: LabState) => state.actions.some((list) => list.length > 0);
const clearLine = (state: LabState): LabState => ({ ...state, actions: [[], [], [], []], street: 0, node: -1 });

/** Shows a decision, and the player who takes it. */
export function select(state: LabState, line: Line, street: Street, node: number): LabState {
  return { ...state, street, node, villain: line.nodes[street][node]?.seat ?? state.villain };
}

/**
 * Opponent displayed once the hand moves on: the one who just acted, else the current one, else the last one still
 * playing, else the next to speak.
 */
function displayedAfter(state: LabState, actor?: number) {
  const line = buildLine(state);
  const played = line.nodes.flat();
  const live = line.seats.filter((seat) => seat !== state.heroSeat && !line.streets[3].folded[seat]);
  const active = played.filter((n) => live.includes(n.seat)).map((n) => n.seat);
  const choice = [actor, state.villain].find((seat) => seat !== undefined && active.includes(seat)) ?? active.at(-1);
  if (choice !== undefined) return choice;
  if (line.next && live.includes(line.next.seat)) return line.next.seat;
  return live.includes(state.villain) ? state.villain : (live[0] ?? actor ?? state.villain);
}

/**
 * Changes the size of a bet and keeps what follows, as far as it stays legal: later postflop bets keep their share of
 * the pot, preflop raises their amount (at least the minimum). Null when the size is not possible.
 */
export function resize(state: LabState, line: Line, street: Street, node: number, to: number): LabState | null {
  const bet = line.nodes[street][node];
  if (bet?.kind !== 'b' || !(to > bet.level)) return null;
  const actions = state.actions.map((list, s) => (s < street ? list : s === street ? list.slice(0, node) : []));
  actions[street].push({ seat: bet.seat, kind: 'b', to: roundBB(Math.min(to, bet.max)) });
  for (const later of line.nodes.flat()) {
    if (later.street < street || (later.street === street && later.index <= node)) continue;
    const { next } = buildLine({ ...state, actions });
    if (!next || next.street !== later.street || next.seat !== later.seat) break;
    const action: LabAction = { seat: later.seat, kind: later.kind };
    if (later.kind === 'b') {
      const size = later.allIn ? next.max : later.street > 0 ? shareToSize(next, sizeToShare(later, later.to)) : later.to;
      action.to = Math.min(next.max, Math.max(next.min, size));
    }
    actions[later.street].push(action);
  }
  return { ...state, actions };
}

/**
 * Plays an action for `seat`. `node` >= 0 replaces that decision (the rest of the line is dropped), -1 plays the
 * next one; the players skipped on the way fold. Null when the action is illegal.
 */
export function play(state: LabState, street: Street, node: number, seat: number, kind: ActionKind, to?: number): LabState | null {
  let actions: LabAction[][] =
    node >= 0 ? state.actions.map((list, s) => (s < street ? list : s === street ? list.slice(0, node) : [])) : state.actions;
  let next = buildLine({ ...state, actions }).next;
  while (next && next.street === street && next.seat !== seat) {
    actions = replaceAt(actions, street, [...actions[street], { seat: next.seat, kind: next.toCall > 0 ? 'f' : 'x' }]);
    next = buildLine({ ...state, actions }).next;
  }
  if (!next || next.street !== street) return null;
  const action: LabAction = { seat, kind };
  if (kind === 'b') {
    if (!to || !(to > next.level) || next.max <= next.level) return null;
    action.to = roundBB(Math.min(to, next.max));
  }
  const list = [...actions[street], action];
  return {
    ...state,
    actions: replaceAt(actions, street, list),
    street,
    node: list.length - 1,
    villain: displayedAfter({ ...state, actions: replaceAt(actions, street, list) }, seat),
  };
}

export function undoAction(state: LabState): LabState {
  const street = [...STREET_INDEXES].reverse().find((s) => state.actions[s].length);
  if (street === undefined) return state;
  const list = state.actions[street].slice(0, -1);
  const next = { ...state, actions: replaceAt(state.actions, street, list), street, node: list.length - 1 };
  return { ...next, villain: displayedAfter(next) };
}

export const resetLine = clearLine;
export const lineStarted = hasActions;

/** Changing the seats makes the line meaningless; the ranges stay. */
export const setHeroSeat = (state: LabState, heroSeat: number) => clearLine({ ...state, heroSeat, seatChosen: true, villain: heroSeat });
export function setPlayers(state: LabState, players: number): LabState {
  const heroSeat = seatsOf(players).includes(state.heroSeat) ? state.heroSeat : BB;
  return clearLine({ ...state, players, heroSeat });
}

/** Shows an opponent rather than the hero. */
export const showOpponent = (state: LabState): LabState => ({ ...state, villain: displayedAfter(state) });

/** `slot`: 0-1 hole cards, 2-6 board. */
export function setCard(state: LabState, slot: number, card: number | null): LabState {
  if (slot < 2) return { ...state, hero: replaceAt(state.hero, slot, card) };
  const next = { ...state, board: replaceAt(state.board, slot - 2, card) };
  return { ...next, villain: displayedAfter(next) };
}

function packCells(values: Weights, base: Weights): PackedCells {
  const out: PackedCells = {};
  CELL_COMBOS.forEach((ids, cell) => {
    const weights = ids.map((id) => Math.round(values[id] * 1000));
    if (ids.every((id, i) => weights[i] === Math.round(base[id] * 1000))) return;
    out[cell] = weights.every((w) => w === weights[0]) ? weights[0] : weights;
  });
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function unpackCells(target: Weights, input: unknown): Weights {
  if (!isRecord(input)) return target;
  for (const [key, packed] of Object.entries(input)) {
    const cell = Number(key);
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) continue;
    CELL_COMBOS[cell].forEach((id, i) => {
      const value = Array.isArray(packed) ? packed[i] : packed;
      if (isNumber(value, 0, 1000)) target[id] = value / 1000;
    });
  }
  return target;
}

export function packLab(state: LabState): LabData {
  return {
    v: 1,
    hero: state.hero,
    board: state.board,
    players: state.players,
    heroSeat: state.heroSeat,
    seatChosen: state.seatChosen,
    stacks: state.stacks,
    posts: state.posts,
    dead: state.dead,
    actions: state.actions,
    seats: state.seats.map(({ ranges }) => ({
      ranges: Object.fromEntries(Object.entries(ranges).map(([key, weights]) => [key, packCells(weights, defaultRange(key))])),
    })),
    realization: state.realization,
    rake: state.rake,
    notes: state.notes,
    street: state.street,
    node: state.node,
    villain: state.villain,
  };
}

const ACTION_KEY_RE = /^[0-3]:\d{1,2}$/;
const KINDS: readonly unknown[] = ['f', 'x', 'c', 'b'] satisfies ActionKind[];
const MAX_BB = 100_000;
const MAX_ACTIONS = 100;

/** Reads a stored lab, which may come from another device: anything malformed falls back to its default. */
export function unpackLab(input: unknown): LabState | null {
  if (!isRecord(input) || input.v !== 1) return null;
  const blank = blankLab();
  const dealt = new Set<number>();
  const cards = (value: unknown, size: number) =>
    Array.from({ length: size }, (_, i) => {
      const card = list(value)[i];
      if (!Number.isInteger(card) || !isNumber(card, 0, 51) || dealt.has(card)) return null;
      dealt.add(card);
      return card;
    });
  const numbers = (value: unknown, fallback: number[], min: number, max: number) =>
    fallback.map((base, i) => {
      const entry = list(value)[i];
      return isNumber(entry, min, max) ? entry : base;
    });
  const integer = (value: unknown, min: number, max: number, fallback: number) =>
    Number.isInteger(value) && isNumber(value, min, max) ? value : fallback;

  const players = integer(input.players, 2, MAX_PLAYERS, blank.players);
  const heroSeat = integer(input.heroSeat, MAX_PLAYERS - players, BB, BB);
  const rake = isRecord(input.rake) ? input.rake : {};
  const state: LabState = {
    hero: cards(input.hero, 2),
    board: cards(input.board, 5),
    players,
    heroSeat,
    seatChosen: input.seatChosen !== false,
    stacks: numbers(input.stacks, blank.stacks, 0.01, MAX_BB),
    posts: numbers(input.posts, blank.posts, 0, MAX_BB),
    dead: isNumber(input.dead, 0, MAX_BB) ? input.dead : 0,
    actions: STREET_INDEXES.map((s) =>
      list(list(input.actions)[s])
        .slice(0, MAX_ACTIONS)
        .flatMap((raw): LabAction[] => {
          if (!isRecord(raw) || !KINDS.includes(raw.kind)) return [];
          const seat = integer(raw.seat, 0, BB, -1);
          return seat < 0 ? [] : [{ seat, kind: raw.kind as ActionKind, ...(isNumber(raw.to, 0, MAX_BB) ? { to: raw.to } : {}) }];
        }),
    ),
    seats: blank.seats.map((_, index) => {
      const raw = list(input.seats)[index];
      const seat: LabSeat = { ranges: {} };
      if (!isRecord(raw)) return seat;
      for (const [key, packed] of Object.entries(isRecord(raw.ranges) ? raw.ranges : {})) {
        if (ACTION_KEY_RE.test(key)) seat.ranges[key as ActionKey] = unpackCells(defaultRange(key).slice(), packed);
      }
      return seat;
    }),
    realization: numbers(input.realization, blank.realization, 1, 300),
    rake: {
      percent: isNumber(rake.percent, 0, 100) ? rake.percent : DEFAULT_RAKE.percent,
      cap: rake.cap === null ? null : isNumber(rake.cap, 0, MAX_BB) ? rake.cap : DEFAULT_RAKE.cap,
    },
    notes: blank.notes.map((_, i) => {
      const note = list(input.notes)[i];
      return typeof note === 'string' ? note.slice(0, LAB_NOTE_MAX) : '';
    }),
    street: integer(input.street, 0, 3, 0) as Street,
    node: integer(input.node, -1, MAX_ACTIONS, -1),
    villain: integer(input.villain, 0, BB, BTN),
  };
  return settle(state).state;
}

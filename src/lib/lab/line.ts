import { BB, BOARD_SIZES, MAX_PLAYERS, SB, type ActionKind, type LabAction, type LabState } from './types';

/** Betting line of a lab: pot, turn to act and amounts, replayed from the actions. Amounts in bb. */

export const roundBB = (x: number) => Math.round(x * 100) / 100;

/** What a player faces when the action gets to him. */
export interface Spot {
  street: number;
  seat: number;
  pot: number;
  toCall: number;
  /** Highest bet of the street. */
  level: number;
  /** Highest bet he can make (`level` when nobody is left to answer a raise). */
  max: number;
  /** Smallest regular bet or raise (an all-in can be lower). */
  min: number;
  stack: number;
}

export interface LineNode extends Spot {
  index: number;
  kind: ActionKind;
  /** Chips added to the pot. */
  cost: number;
  to: number;
  allIn: boolean;
  /** Rank of the action among those of the same player on the street. */
  ordinal: number;
  /** Part of the bet beyond his stack, given back to the bettor. */
  excess: number;
  /** Players in the hand, stacks and bets before the action. */
  inHand: number[];
  stacks: number[];
  bets: number[];
}

export interface StreetInfo {
  startPot: number;
  endPot: number;
  /** Cards dealt and hand still going. */
  open: boolean;
  /** Actions of each seat. */
  count: number[];
  foldedAtStart: boolean[];
  folded: boolean[];
}

export interface Line {
  nodes: LineNode[][];
  streets: StreetInfo[];
  /** Next player to act, null when the street or the hand is over. */
  next: Spot | null;
  /** Players who have not spoken yet behind `next` preflop: one of them can act straight away, those before him fold. */
  waiting: Spot[];
  /** Seats dealt in, in preflop order. */
  seats: number[];
  /** Actions that could be played: an illegal one cuts the line. */
  actions: LabAction[][];
}

export const seatsOf = (players: number) => Array.from({ length: players }, (_, i) => MAX_PLAYERS - players + i);

const EARLY = [[], ['UTG'], ['UTG', 'MP'], ['UTG', 'UTG+1', 'MP'], ['UTG', 'UTG+1', 'MP', 'MP+1'], ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1']];

/** Same names as the rest of the app (`poker/positions`) up to 7 players; heads-up, the button posts the small blind. */
export function seatName(seat: number, players: number) {
  if (players === 2 && seat === SB) return 'BTN';
  if (seat >= 5) return ['HJ', 'CO', 'BTN', 'SB', 'BB'][seat - 5];
  const early = EARLY[Math.max(0, players - 5)];
  return early[seat - (MAX_PLAYERS - players)] ?? '?';
}

export const streetDealt = (state: Pick<LabState, 'board'>, street: number) =>
  state.board.slice(0, BOARD_SIZES[street]).every((card) => card !== null);

/** Postflop order: blinds first; heads-up the small blind is the button and speaks last. */
function actingOrder(seats: number[], street: number) {
  if (street === 0) return seats;
  return seats.length === 2 ? [BB, SB] : [SB, BB, ...seats.filter((seat) => seat < SB)];
}

export function buildLine(state: Pick<LabState, 'board' | 'players' | 'stacks' | 'posts' | 'dead' | 'actions'>): Line {
  const seats = seatsOf(state.players);
  const stacks = state.stacks.slice();
  const folded = new Array<boolean>(MAX_PLAYERS).fill(false);
  const nodes: LineNode[][] = [];
  const streets: StreetInfo[] = [];
  const played: LabAction[][] = [];
  let pot = state.dead;
  let next: Spot | null = null;
  let waiting: Spot[] = [];
  let over = false;

  const posted = new Array<number>(MAX_PLAYERS).fill(0);
  for (const seat of seats) {
    posted[seat] = Math.min(state.posts[seat], stacks[seat]);
    stacks[seat] = roundBB(stacks[seat] - posted[seat]);
    pot += posted[seat];
  }
  pot = roundBB(pot);

  for (let street = 0; street < 4; street++) {
    const order = actingOrder(seats, street);
    const bets = street === 0 ? posted : new Array<number>(MAX_PLAYERS).fill(0);
    const count = new Array<number>(MAX_PLAYERS).fill(0);
    const foldedAtStart = folded.slice();
    const startPot = pot;
    const open = !over && streetDealt(state, street);
    const valid: LineNode[] = [];
    let level = street === 0 ? Math.max(1, ...posted) : 0;
    /** Size of the last raise: the next one is at least as big. */
    let step = 1;
    let acted = new Set<number>();
    let last = -1;

    const turn = () => {
      const alive = order.filter((seat) => !folded[seat]);
      if (alive.length < 2) return null;
      const deep = alive.filter((seat) => stacks[seat] > 0).length;
      for (let j = 1; j <= order.length; j++) {
        const seat = order[(last + j) % order.length];
        if (folded[seat] || !(stacks[seat] > 0)) continue;
        if (bets[seat] < level || (!acted.has(seat) && deep > 1)) return seat;
      }
      return null;
    };
    const spot = (seat: number): Spot => {
      const answer = order.some((other) => other !== seat && !folded[other] && stacks[other] > 0);
      return {
        street,
        seat,
        pot,
        level,
        min: roundBB(level + step),
        toCall: roundBB(Math.min(level - bets[seat], stacks[seat])),
        max: answer ? roundBB(bets[seat] + stacks[seat]) : level,
        stack: stacks[seat],
      };
    };

    if (open) {
      for (const action of state.actions[street] ?? []) {
        const seat = turn();
        if (seat === null || seat !== action.seat) break;
        const at = spot(seat);
        const to = action.kind === 'b' ? roundBB(Math.min(action.to ?? 0, bets[seat] + stacks[seat])) : 0;
        if (action.kind === 'x' ? at.toCall > 0 : action.kind === 'c' ? !(at.toCall > 0) : action.kind === 'b' && (!(to > level) || at.max <= level)) {
          break;
        }
        const cost = action.kind === 'c' ? at.toCall : action.kind === 'b' ? roundBB(to - bets[seat]) : 0;
        const node: LineNode = {
          ...at,
          index: valid.length,
          kind: action.kind,
          cost,
          to,
          allIn: false,
          ordinal: count[seat],
          excess: roundBB(Math.max(0, level - bets[seat] - stacks[seat])),
          inHand: order.filter((other) => !folded[other]),
          stacks: stacks.slice(),
          bets: bets.slice(),
        };
        if (action.kind === 'f') folded[seat] = true;
        if (action.kind === 'b') {
          step = Math.max(step, to - level);
          level = to;
          acted = new Set();
        }
        count[seat]++;
        bets[seat] = roundBB(bets[seat] + cost);
        stacks[seat] = roundBB(stacks[seat] - cost);
        pot = roundBB(pot + cost);
        acted.add(seat);
        last = order.indexOf(seat);
        node.allIn = cost > 0 && !(stacks[seat] > 0);
        valid.push(node);
      }
      const seat = turn();
      if (seat !== null) {
        next = spot(seat);
        if (street === 0) {
          waiting = order.filter((other) => other > seat && !count[other] && !folded[other] && stacks[other] > 0).map(spot);
        }
        over = true;
      } else {
        // The part of a bet nobody matched goes back to the bettor.
        const [first, second] = [...order].sort((a, b) => bets[b] - bets[a]);
        const back = roundBB(bets[first] - bets[second]);
        if (back > 0) {
          pot = roundBB(pot - back);
          stacks[first] = roundBB(stacks[first] + back);
        }
        over = order.filter((other) => !folded[other]).length < 2;
      }
    }
    nodes.push(valid);
    played.push(valid.length === (state.actions[street]?.length ?? 0) ? state.actions[street] : state.actions[street].slice(0, valid.length));
    streets.push({ startPot, endPot: pot, open, count, foldedAtStart, folded: folded.slice() });
  }
  return { nodes, streets, next, waiting, seats, actions: played };
}

/** Chips a raise of 100 % adds over the bet faced: the pot once that bet is called. */
const potToRaise = (spot: Spot) => spot.pot + spot.toCall;

/** Postflop size as a share of the pot, and back. */
export const sizeToShare = (spot: Spot, to: number) => (to - spot.level) / potToRaise(spot);
export const shareToSize = (spot: Spot, share: number) => roundBB(spot.level + share * potToRaise(spot));

const OPEN_SIZE = 2.5;
const RERAISE_FACTOR = 3;
const POSTFLOP_SHARE = 0.33;

/** Size given to a new bet: 2.5 bb then three times the bet faced preflop, a third of the pot postflop. */
export function defaultSize(spot: Spot) {
  const size = spot.street > 0 ? shareToSize(spot, POSTFLOP_SHARE) : spot.level <= 1 ? OPEN_SIZE : roundBB(spot.level * RERAISE_FACTOR);
  return Math.min(spot.max, Math.max(spot.min, size));
}

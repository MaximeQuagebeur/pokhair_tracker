import type { ReplayerHand, ReplayerPlayer } from '../poker/actionEngine';
import { parseCard } from '../poker/cards';
import { buildLine, roundBB, seatsOf } from './line';
import { blankLab, settle, showOpponent } from './state';
import { BOARD_SIZES, BTN, MAX_PLAYERS, SB, STREET_INDEXES, type ActionKind, type LabAction, type LabState, type Rake, type Street } from './types';

const ACTIONS: Record<string, ActionKind> = { fold: 'f', check: 'x', call: 'c', bet: 'b', raise: 'b' };
const STREETS: Record<string, Street> = { preflop: 0, flop: 1, turn: 2, river: 3 };
/** Missing small blind (dead button rule): kept as an empty seat that folds. */
const ABSENT = null;

export type LabImport =
  | { ok: true; state: LabState; /** Actions replayed / actions of the hand. */ played: number; total: number }
  | { ok: false; error: string };

/** Lab seat of each player: blinds last, the others counted back from the button. */
function seatPlayers(players: ReplayerPlayer[], maxSeat: number): (ReplayerPlayer | typeof ABSENT)[] | null {
  const big = players.find((p) => p.position === 'BB');
  if (!big) return null;
  const small = players.find((p) => p.position === 'SB') ?? (players.length === 2 ? players.find((p) => p !== big) : undefined) ?? ABSENT;
  const clockwise = (p: ReplayerPlayer) => (p.seat - big.seat + maxSeat) % maxSeat;
  const others = players.filter((p) => p !== big && p !== small).sort((a, b) => clockwise(a) - clockwise(b));
  return [...others, small, big];
}

/** Turns a replayed hand into a lab opened on the hero's last decision. Only the opponents' ranges are left to build. */
export function labFromReplay(replay: ReplayerHand, rake?: Rake): LabImport {
  const fail = (error: string): LabImport => ({ ok: false, error });
  const [deal] = replay.steps;
  const unit = replay.bigBlind;
  const dealt = deal?.players.filter((p) => p.inHand) ?? [];
  const hero = dealt.find((p) => p.isHero);
  if (!(unit > 0)) return fail('blindes illisibles');
  if (!hero?.cards) return fail('cartes du héros inconnues');
  if (hero.cards.length !== 2) return fail('le Lab ne gère que le Hold’em');
  const seated = seatPlayers(dealt, Math.max(replay.maxSeats, ...dealt.map((p) => p.seat)) + 1);
  if (!seated) return fail('grosse blinde introuvable');
  if (seated.length < 2 || seated.length > MAX_PLAYERS) return fail(`${seated.length} joueurs à la table`);

  const bb = (amount: number) => roundBB(amount / unit);
  const seats = seatsOf(seated.length);
  const seatOf = new Map(seated.flatMap((p, i) => (p ? [[p.seat, seats[i]] as const] : [])));
  const state = blankLab(replay.isCash ? rake : { percent: 0, cap: null });
  state.players = seated.length;
  state.heroSeat = seatOf.get(hero.seat)!;
  state.seatChosen = true;
  state.hero = hero.cards.map(parseCard);
  state.posts.fill(0);
  seated.forEach((player, i) => {
    if (!player) return;
    state.stacks[seats[i]] = bb(player.stack + player.bet);
    state.posts[seats[i]] = bb(player.bet);
  });
  state.dead = bb(deal.pot);
  const board = replay.steps.at(-1)!.board;
  state.board = state.board.map((_, i) => (board[i] ? parseCard(board[i]) : null));

  let total = 0;
  const ghost = seated.includes(ABSENT) ? SB : -1;
  for (const step of replay.steps) {
    if (step.kind !== 'action' || step.activeSeat === null || !step.action) continue;
    const street = STREETS[step.street];
    const seat = seatOf.get(step.activeSeat);
    if (street === undefined || seat === undefined) continue;
    const list = state.actions[street];
    if (ghost >= 0 && street === 0 && buildLine(state).next?.seat === ghost) list.push({ seat: ghost, kind: 'f' });
    const kind = ACTIONS[step.action];
    const action: LabAction = { seat, kind };
    if (kind === 'b') action.to = bb(step.players.find((p) => p.seat === step.activeSeat)!.bet);
    list.push(action);
    total++;
  }

  const { state: clean, line } = settle(state);
  const played = line.nodes.flat().filter((n) => n.seat !== ghost).length;
  const decision = line.nodes.flat().filter((n) => n.seat === state.heroSeat).at(-1);
  const reached = [...STREET_INDEXES].reverse().find((s) => line.nodes[s].length) ?? 0;
  return {
    ok: true,
    played,
    total,
    state: settle(showOpponent({ ...clean, street: (decision?.street as Street) ?? reached, node: decision?.index ?? -1, villain: BTN })).state,
  };
}

/** Number of board cards dealt, rounded down to a street. */
export const boardSize = (board: readonly (number | null)[]) =>
  [...BOARD_SIZES].reverse().find((size) => board.slice(0, size).every((card) => card !== null)) ?? 0;

export const isHoldem = (heroCards: readonly string[]) => heroCards.length === 2;

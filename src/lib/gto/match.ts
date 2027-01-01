import { roundBB, seatName, seatsOf, type Line } from '../lab/line';
import { BTN, MAX_PLAYERS, SB, type LabState } from '../lab/types';
import { ACTION_LABELS } from './catalog';
import type { BranchAction, CanonicalPosition, GameFormat, PreflopActionBranch, PreflopReferenceSpot, PreflopSpotType } from './types';

/** Finds the reference closest to a preflop decision of the lab, or why there is none. */

/** By seat number of the lab, which are aligned on the button. */
const CANONICAL: readonly CanonicalPosition[] = ['UTG', 'UTG', 'UTG1', 'UTG2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
/** Positions of a table, in preflop order. */
export const positionsAt = (players: number) => seatsOf(players).map((seat) => positionOf(seat, players));
/** Heads-up, the small blind has the button. */
const positionOf = (seat: number, players: number) => (players === 2 && seat === SB ? 'BTN' : CANONICAL[seat]);

/** Name of a canonical position in the app: the first to speak is always the UTG. */
export function positionLabel(position: CanonicalPosition, players: number) {
  if (players === 2) return position;
  const seat = CANONICAL.lastIndexOf(position);
  return seat >= MAX_PLAYERS - players || seat >= BTN ? seatName(seat, players) : position;
}

export interface GtoContext {
  format: GameFormat;
  isPKO: boolean;
}

export interface RealSpot {
  format: GameFormat;
  players: number;
  spotType: PreflopSpotType;
  actorPos: CanonicalPosition;
  opponentPos?: CanonicalPosition;
  callerPos?: CanonicalPosition;
  raises: number;
  effectiveStackBB: number;
  facingSizingBB?: number;
  antePerPlayerBB: number;
  played: BranchAction;
  /** Total bet of the actor, when he raises. */
  actorSizingBB?: number;
}

export interface GtoMatch {
  status: 'MATCHED';
  quality: 'EXACT' | 'APPROXIMATE';
  real: RealSpot;
  ref: PreflopReferenceSpot;
  /** Action he really took, or the closest one. */
  branch: PreflopActionBranch;
  discrepancies: string[];
}
export type GtoMatching = GtoMatch | { status: 'NOT_PREFLOP' } | { status: 'UNSUPPORTED'; reason: string; real?: RealSpot };

const bb = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const RAISES: Record<PreflopSpotType, BranchAction> = { RFI: 'OPEN', VS_OPEN: '3BET', SQUEEZE: '3BET', VS_3BET: '4BET', VS_4BET: 'ALLIN', VS_SHOVE: 'ALLIN' };

/** What the player at `node` faced, or the reason why it is out of the catalogue's frame. */
function readSpot(state: LabState, line: Line, node: number, { format }: GtoContext): RealSpot | string {
  const nodes = line.nodes[0];
  const actor = nodes[node];
  const before = nodes.slice(0, node);
  const raisers = before.filter((n) => n.kind === 'b');
  const firstRaise = raisers[0]?.index ?? Infinity;
  const limps = before.filter((n) => n.kind === 'c' && n.index < firstRaise);
  const callers = before.filter((n) => n.kind === 'c' && n.index > firstRaise);
  const { players, stacks } = state;
  const last = raisers.at(-1);

  if (Math.max(...state.posts) > 1) return 'Straddle ou blinde supplémentaire : aucune référence ne couvre ce cas.';
  if (limps.length) return "Présence d'un limp préflop avant l'action.";
  if (!last && actor.kind !== 'b') return "Ce joueur limpe : les références ne couvrent que les ouvertures en relance.";
  if (callers.length > 1 || (callers.length === 1 && (raisers.length > 1 || callers[0].seat === actor.seat))) {
    return 'Pot multiway avec plusieurs payeurs avant la décision.';
  }
  const opened = raisers[0]?.seat === actor.seat;
  if (raisers.length === 2 && !opened) return "Ce joueur n'a pas ouvert : aucune référence pour une entrée à froid face à un 3-bet.";
  if (raisers.length === 3 && raisers[1].seat !== actor.seat) return "Ce joueur n'a pas 3-bet : aucune référence pour une entrée à froid face à un 4-bet.";
  if (raisers.length > 3) return 'Trop de relances avant la décision.';

  let spotType: PreflopSpotType = 'RFI';
  if (last?.allIn) spotType = callers.length ? 'SQUEEZE' : 'VS_SHOVE';
  else if (callers.length) spotType = 'SQUEEZE';
  else if (last) spotType = (['VS_OPEN', 'VS_3BET', 'VS_4BET'] as const)[raisers.length - 1];

  const behind = actor.inHand.filter((seat) => seat > actor.seat).map((seat) => stacks[seat]);
  const effective = Math.min(stacks[actor.seat], last ? stacks[last.seat] : Math.max(0, ...behind));
  const real: RealSpot = {
    format,
    players,
    spotType,
    actorPos: positionOf(actor.seat, players),
    ...(last ? { opponentPos: positionOf(last.seat, players), facingSizingBB: last.to } : {}),
    ...(callers.length ? { callerPos: positionOf(callers[0].seat, players) } : {}),
    raises: raisers.length,
    effectiveStackBB: Math.round(effective * 10) / 10,
    antePerPlayerBB: Math.round((state.dead / players) * 1000) / 1000,
    played: actor.kind === 'c' ? 'CALL' : actor.allIn ? 'ALLIN' : RAISES[spotType],
    ...(actor.kind === 'b' ? { actorSizingBB: roundBB(actor.to) } : {}),
  };
  const facing = real.facingSizingBB;
  if (spotType === 'VS_OPEN' && facing && (facing < 1.8 || facing > 5) && real.effectiveStackBB > 18) {
    return `Sizing d'ouverture adverse hors standard (${bb(facing)} BB).`;
  }
  return real;
}

const MAX_RELATIVE_GAP = 0.35;
const MAX_STACK_GAP = 12;
const closeEnough = (real: RealSpot, ref: PreflopReferenceSpot) => {
  const gap = Math.abs(real.effectiveStackBB - ref.stackBB);
  return gap <= MAX_STACK_GAP || gap / ref.stackBB <= MAX_RELATIVE_GAP;
};

function distance(real: RealSpot, ref: PreflopReferenceSpot) {
  const stack = Math.abs(Math.log(real.effectiveStackBB / ref.stackBB)) * 100;
  const sizing = real.facingSizingBB && ref.facingSizingBB ? Math.abs(real.facingSizingBB - ref.facingSizingBB) * 15 : 0;
  return stack + sizing + (real.players === ref.tableMaxSeats ? 0 : 10);
}

/** Branch of the action taken, else the other way of raising. */
function branchPlayed(ref: PreflopReferenceSpot, { played, spotType }: RealSpot) {
  const wanted: BranchAction[] = played === 'CALL' ? ['CALL'] : [played, RAISES[spotType], 'ALLIN'];
  return wanted.map((action) => ref.branches.find((b) => b.action === action)).find(Boolean);
}

function compare(real: RealSpot, ref: PreflopReferenceSpot, branch: PreflopActionBranch, state: LabState, isPKO: boolean) {
  const out: string[] = [];
  const facing = real.facingSizingBB;
  if (Math.abs(real.effectiveStackBB - ref.stackBB) > 2) out.push(`Tapis effectif réel de ${bb(real.effectiveStackBB)} BB (référence à ${bb(ref.stackBB)} BB).`);
  if (facing && ref.facingSizingBB && Math.abs(facing - ref.facingSizingBB) >= 0.3) {
    out.push(`Sizing adverse réel de ${bb(facing)} BB (référence face à ${bb(ref.facingSizingBB)} BB).`);
  }
  if (branch.action !== real.played) {
    out.push(`La référence n’a pas de ${ACTION_LABELS[real.played].toLowerCase()} dans ce spot : c’est sa range de ${branch.label.toLowerCase()} qui est proposée.`);
  } else if (real.actorSizingBB && branch.sizingBB && branch.action !== 'ALLIN' && Math.abs(real.actorSizingBB - branch.sizingBB) >= 1.5) {
    out.push(`Vilain a relancé à ${bb(real.actorSizingBB)} BB (sizing de référence : ${bb(branch.sizingBB)} BB).`);
  }
  if (real.players !== ref.tableMaxSeats) out.push(`Main jouée à ${real.players} joueurs, rapportée aux positions ${ref.tableMaxSeats}-max.`);
  if (Math.abs(real.antePerPlayerBB - (ref.antePerPlayerBB ?? 0)) >= 0.04) out.push(`Antes réelles (${bb(real.antePerPlayerBB)} BB/joueur) différentes de la référence (${bb(ref.antePerPlayerBB ?? 0)}).`);
  if (real.format !== 'CASH') out.push("Range calculée en jetons (ChipEV) : l'ICM et les paliers de gains ne sont pas pris en compte.");
  if (isPKO) out.push('Les primes (bounties PKO) ne sont pas intégrées dans cette range de référence.');
  if (real.format === 'CASH' && ref.rakeLabel && ref.rakeLabel !== `${state.rake.percent}% cap ${state.rake.cap} BB`) out.push(`Profil de rake de référence : ${ref.rakeLabel}.`);
  return out;
}

/** `street`, `node`: decision of the opponent displayed. */
export function matchSimplifiedGtoSpot(state: LabState, line: Line, street: number, node: number, context: GtoContext, catalog: readonly PreflopReferenceSpot[]): GtoMatching {
  if (street !== 0 || !line.nodes[0][node]) return { status: 'NOT_PREFLOP' };
  const real = readSpot(state, line, node, context);
  if (typeof real === 'string') return { status: 'UNSUPPORTED', reason: real };
  const same = catalog.filter(
    (ref) =>
      ref.format === real.format &&
      ref.spotType === real.spotType &&
      ref.actorPos === real.actorPos &&
      ref.opponentPos === real.opponentPos &&
      ref.callerPos === real.callerPos &&
      (ref.spotType !== 'VS_SHOVE' || (ref.raisesBefore ?? 1) === real.raises) &&
      // Positions count back from the button: a bigger table has them all, except heads-up where the blinds differ.
      (ref.tableMaxSeats === real.players || (ref.tableMaxSeats >= 6 && real.players > 2)),
  );
  if (!same.length) {
    return {
      status: 'UNSUPPORTED',
      real,
      reason: real.spotType === 'SQUEEZE' ? 'Pot multiway : aucune référence de squeeze pour ces positions.' : 'Aucune référence pour ces positions dans ce type de coup.',
    };
  }
  const close = same.filter((ref) => closeEnough(real, ref));
  if (!close.length) return { status: 'UNSUPPORTED', real, reason: `Aucune référence disponible proche de ${bb(real.effectiveStackBB)} BB.` };
  const exactSeats = close.filter((ref) => ref.tableMaxSeats === real.players);
  const pool = exactSeats.length ? exactSeats : close;
  // On a tie the first one wins: the catalogue lists the user's references first.
  const ref = pool.reduce((best, candidate) => (distance(real, candidate) < distance(real, best) ? candidate : best));
  const branch = branchPlayed(ref, real) ?? ref.branches[0];
  const discrepancies = compare(real, ref, branch, state, context.isPKO);
  return { status: 'MATCHED', quality: discrepancies.length ? 'APPROXIMATE' : 'EXACT', real, ref, branch, discrepancies };
}

export const FORMATS: Record<GameFormat, string> = { CASH: 'Cash', MTT: 'MTT', SPIN: 'Spin' };

/** "Cash 6-max · 100 BB · BB vs BTN, open 2,5 BB". */
export function describeReference(ref: PreflopReferenceSpot) {
  const name = (position: CanonicalPosition) => positionLabel(position, ref.tableMaxSeats);
  const against = ref.opponentPos && name(ref.opponentPos);
  const size = ref.facingSizingBB ? ` ${bb(ref.facingSizingBB)} BB` : '';
  const spot = {
    RFI: 'ouverture',
    VS_OPEN: `vs open ${against}${size}`,
    VS_3BET: `vs 3-bet ${against}${size}`,
    VS_4BET: `vs 4-bet ${against}${size}`,
    VS_SHOVE: `vs tapis ${against}${size}`,
    SQUEEZE: `vs open ${against}${size}${ref.callerPos ? `, call ${name(ref.callerPos)}` : ''}`,
  }[ref.spotType];
  return { table: `${FORMATS[ref.format]} ${ref.tableMaxSeats}-max · ${bb(ref.stackBB)} BB`, spot: `${name(ref.actorPos)} ${spot}` };
}


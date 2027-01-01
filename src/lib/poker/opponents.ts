import { cardToString } from './cards';
import { STEAL_POSITIONS } from './positions';
import type { HandOpponent, OpponentFlag, Position } from './types';

interface PlayerTrack {
  flags: Set<OpponentFlag>;
  actedPreflop: boolean;
  actedOnFlop: boolean;
  openRaised: boolean;
  foldedPreflop: boolean;
  /** First decision with no raise nor caller before. */
  firstIn: boolean;
  openedFirstIn: boolean;
  /** First decision facing a first-in open raise with no caller (steal attempt when opened from CO / BTN / SB). */
  facedOpen: boolean;
  foldedToOpen: boolean;
  postflopAggression: number;
  postflopRaises: number;
  postflopCalls: number;
  /** First decision with no raise before. */
  unraised: boolean;
}

/** End-of-hand facts known by the parser. */
export interface OpponentContext {
  positions: Map<string, Position>;
  flopDealt: boolean;
  /** The hand went to showdown: players who never folded reached it. */
  showdown: boolean;
  folded: Set<string>;
  shown: Map<string, number[]>;
  won: (player: string) => number;
  /** Players who posted a blind out of turn. */
  deadBlinds: Set<string>;
  stackBB: (player: string) => number | undefined;
  net: (player: string) => number;
}

const DECISIONS = new Set(['fold', 'check', 'call', 'raise']);

/**
 * Follows the preflop and flop decisions of every player of a hand, with the same definitions
 * as the hero's stats, to build the opponents' lines used by the player directory.
 */
export function createOpponentTracker() {
  const players = new Map<string, PlayerTrack>();
  let raises = 0;
  let calls = 0;
  let callsAfterOpen = 0;
  let lastRaiser = '';
  let openerFirstIn = false;
  let opener = '';
  let flopBet = false;
  let cbetLive = false;

  const get = (name: string): PlayerTrack => {
    let p = players.get(name);
    if (!p) {
      p = {
        flags: new Set(),
        actedPreflop: false,
        actedOnFlop: false,
        openRaised: false,
        foldedPreflop: false,
        firstIn: false,
        openedFirstIn: false,
        facedOpen: false,
        foldedToOpen: false,
        postflopAggression: 0,
        postflopRaises: 0,
        unraised: false,
        postflopCalls: 0,
      };
      players.set(name, p);
    }
    return p;
  };

  const preflopDecision = (name: string, p: PlayerTrack, kind: string) => {
    const first = !p.actedPreflop;
    if (raises === 1 && lastRaiser !== name && !p.flags.has('threeBetOpportunity')) {
      p.flags.add('threeBetOpportunity');
      if (kind === 'raise') p.flags.add('threeBet');
    }
    if (p.openRaised && raises === 2 && lastRaiser !== name && !p.flags.has('threeBetFaced')) {
      p.flags.add('threeBetFaced');
      if (kind === 'fold') p.flags.add('foldToThreeBet');
    }
    if (first && raises === 0) p.unraised = true;
    if (first && raises === 0 && calls === 0) {
      p.firstIn = true;
      p.openedFirstIn = kind === 'raise';
    }
    if (first && raises === 1 && callsAfterOpen === 0 && openerFirstIn) {
      p.facedOpen = true;
      p.foldedToOpen = kind === 'fold';
    }
    if (kind === 'raise' && raises === 0) {
      p.openRaised = true;
      opener = name;
      openerFirstIn = first && calls === 0;
    }
    if (kind === 'call' && raises === 0) p.flags.add('limp');
    if (kind === 'call' && raises === 1) callsAfterOpen++;
    p.actedPreflop = true;
  };

  const flopDecision = (name: string, p: PlayerTrack, kind: string) => {
    const aggressor = name === lastRaiser;
    if (aggressor && !p.actedOnFlop && !flopBet) {
      p.flags.add('cbetOpportunity');
      if (kind === 'bet') p.flags.add('cbet');
    }
    if (cbetLive && !aggressor && (kind === 'fold' || kind === 'call' || kind === 'raise') && !p.flags.has('cbetFaced')) {
      p.flags.add('cbetFaced');
      if (kind === 'fold') p.flags.add('foldToCbet');
    }
    if (kind === 'bet' && !flopBet) cbetLive = aggressor;
    else if (kind === 'raise') cbetLive = false;
    if (kind === 'bet') flopBet = true;
    p.actedOnFlop = true;
  };

  /** `kind` / `street`: action and street names of the Winamax parser, in hand order. */
  const action = (name: string, kind: string, street: string) => {
    if (kind === 'show' || kind === 'collect') return;
    const p = get(name);
    const preflop = street === 'preflop' || street === 'blinds';
    if (street === 'preflop' && DECISIONS.has(kind)) preflopDecision(name, p, kind);
    if (street === 'flop' && (DECISIONS.has(kind) || kind === 'bet')) flopDecision(name, p, kind);
    if (kind === 'fold' && preflop) p.foldedPreflop = true;
    if (kind !== 'call' && kind !== 'bet' && kind !== 'raise') return;
    if (preflop) {
      p.flags.add('vpip');
      if (kind === 'call') calls++;
      if (kind === 'raise') {
        p.flags.add('pfr');
        raises++;
        lastRaiser = name;
      }
    } else if (kind === 'call') p.postflopCalls++;
    else {
      p.postflopAggression++;
      if (kind === 'raise') p.postflopRaises++;
    }
  };

  /** Lines of the given players once the hand is fully parsed. */
  const lines = (names: string[], ctx: OpponentContext): HandOpponent[] => {
    const openerPosition = ctx.positions.get(opener);
    const stealAttempt = openerFirstIn && !!openerPosition && STEAL_POSITIONS.includes(openerPosition);
    return names.map((name) => {
      const p = get(name);
      const position = ctx.positions.get(name) ?? null;
      const flags = new Set(p.flags);
      if (p.firstIn && position && STEAL_POSITIONS.includes(position)) {
        flags.add('stealOpportunity');
        if (p.openedFirstIn) flags.add('steal');
      }
      if (stealAttempt && p.facedOpen && (position === 'SB' || position === 'BB')) {
        flags.add('stealFaced');
        if (p.foldedToOpen) flags.add('foldToSteal');
      }
      if (p.unraised && position !== 'BB') flags.add('limpOpportunity');
      if (ctx.deadBlinds.has(name)) flags.add('deadBlind');
      if (ctx.flopDealt && !p.foldedPreflop) {
        flags.add('sawFlop');
        if (ctx.won(name) > 0) flags.add('wonAfterFlop');
      }
      if (ctx.showdown && !ctx.folded.has(name)) {
        flags.add('showdown');
        if (ctx.won(name) > 0) flags.add('wonAtShowdown');
      }

      const line: HandOpponent = { name, position, net: ctx.net(name) };
      for (const flag of flags) line[flag] = true;
      const cards = ctx.shown.get(name);
      if (cards?.length) line.cards = cards.map(cardToString);
      if (p.postflopAggression) line.postflopAggression = p.postflopAggression;
      if (p.postflopRaises) line.postflopRaises = p.postflopRaises;
      if (p.postflopCalls) line.postflopCalls = p.postflopCalls;
      const stackBB = ctx.stackBB(name);
      if (stackBB !== undefined) line.stackBB = stackBB;
      return line;
    });
  };

  return { action, lines };
}

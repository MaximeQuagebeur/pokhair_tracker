import { describe, expect, it } from 'vitest';
import { buildSessions, positionRows, stakeLabel, stakeRows, totalRow } from '../tables';
import type { HandRecord } from '../types';

const MIN = 60_000;

const BASE: HandRecord = {
  id: 'h',
  room: 'winamax',
  timestamp: 0,
  table: 'Nice 30',
  maxSeats: 5,
  game: 'Holdem no limit',
  gameType: 'cash',
  limit: 'NL2',
  smallBlind: 0.01,
  bigBlind: 0.02,
  hero: 'me',
  heroCards: ['As', 'Ks'],
  invested: 0,
  collected: 0,
  net: 0,
  allInEv: 0,
  allInAdjusted: false,
  rake: 0,
  showdown: false,
  wonAtShowdown: false,
  sawFlop: false,
  vpip: false,
  pfr: false,
  threeBetOpportunity: false,
  threeBet: false,
  postflopBets: 0,
  postflopRaises: 0,
  postflopCalls: 0,
  heroPosition: 'BTN',
  pot: 0,
  endStreet: 'preflop',
  preflopActions: '',
  steal: false,
  threeBetFaced: false,
  foldToThreeBet: false,
  cbetFaced: false,
  foldToCbet: false,
  board: [],
  playersInPot: 2,
  heroRake: 0,
  heroAllIn: false,
  sourceFile: '',
};
const hand = (patch: Partial<HandRecord>): HandRecord => ({ ...BASE, ...patch });

describe('buildSessions', () => {
  const hands = [
    hand({ id: 'b', timestamp: 10 * MIN, net: -0.02 }),
    hand({ id: 'a', timestamp: 0, net: 0.04, vpip: true }),
    hand({ id: 'c', timestamp: 60 * MIN, net: 0.02 }),
    hand({ id: 'd', timestamp: 70 * MIN, gameType: 'tournament', net: 500 }),
  ];

  it('starts a new session after a pause longer than the gap, tournaments excluded', () => {
    const { rows } = buildSessions(hands, 30);
    expect(rows.map((r) => [r.start, r.end, r.stats.hands])).toEqual([
      [0, 10 * MIN, 2],
      [60 * MIN, 60 * MIN, 1],
    ]);
    expect(buildSessions(hands, 60).rows).toHaveLength(1);
    expect(buildSessions([hand({ gameType: 'expresso' })]).total).toBeNull();
  });

  it('computes the hourly rate from the first to the last hand', () => {
    const [first, single] = buildSessions(hands, 30).rows;
    // +2 bb then -1 bb over ten minutes.
    expect(first).toMatchObject({ durationMs: 10 * MIN });
    expect(first.stats.netBB).toBeCloseTo(1, 6);
    expect(first.bbPerHour).toBeCloseTo(6, 6);
    expect(first.stats.vpip).toBe(50);
    expect(single).toMatchObject({ durationMs: 0, bbPerHour: null });
  });

  it('totals the sessions without counting the breaks', () => {
    const { total } = buildSessions(hands, 30);
    expect(total).toMatchObject({ start: 0, end: 60 * MIN, durationMs: 10 * MIN });
    expect(total?.stats.hands).toBe(3);
    expect(total?.bbPerHour).toBeCloseTo(12, 6);
  });
});

describe('positionRows', () => {
  it('lists the positions played in action order, with the cash hands only', () => {
    const rows = positionRows([
      hand({ heroPosition: 'BB' }),
      hand({ heroPosition: 'UTG' }),
      hand({ heroPosition: 'BB', vpip: true }),
      hand({ heroPosition: null }),
      hand({ heroPosition: 'CO', gameType: 'expresso' }),
    ]);
    expect(rows.map((r) => [r.label, r.stats.hands])).toEqual([
      ['UTG', 1],
      ['BB', 2],
      ['Inconnue', 1],
    ]);
    expect(rows[1].stats.vpip).toBe(50);
  });
});

describe('stakeRows', () => {
  it('groups by stake and table size, smallest stakes first', () => {
    const rows = stakeRows([
      hand({ limit: 'NL10', smallBlind: 0.05, bigBlind: 0.1, maxSeats: 6 }),
      hand({}),
      hand({}),
      hand({ maxSeats: undefined }),
      hand({ limit: 'NL2', maxSeats: 6 }),
    ]);
    expect(rows.map((r) => [r.label, r.stats.hands])).toEqual([
      ['NL2 - 0,01/0,02€', 1],
      ['NL2 - 0,01/0,02€ (5 max)', 2],
      ['NL2 - 0,01/0,02€ (6 max)', 1],
      ['NL10 - 0,05/0,10€ (6 max)', 1],
    ]);
  });

  it('writes the blinds in euros, keeping fractions of a cent', () => {
    expect(stakeLabel(hand({ limit: 'NL5', smallBlind: 0.025, bigBlind: 0.05, maxSeats: 6 }))).toBe('NL5 - 0,025/0,05€ (6 max)');
    expect(stakeLabel(hand({ limit: 'NL200', smallBlind: 1, bigBlind: 2 }))).toBe('NL200 - 1/2€ (5 max)');
  });

  it('totals every cash hand', () => {
    expect(totalRow([])).toBeNull();
    expect(totalRow([hand({}), hand({ gameType: 'tournament' })])?.stats.hands).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { COMBOS } from '../../lab/engine';
import { buildLine } from '../../lab/line';
import { blankLab, play } from '../../lab/state';
import type { LabState } from '../../lab/types';
import { builtinReferences } from '../catalog';
import { matchSimplifiedGtoSpot, type GtoContext, type GtoMatch } from '../match';
import { combosOf, countCombos, HAND_CLASSES, parseRangeString, quantizeSpotToQuarters } from '../ranges';

const CASH: GtoContext = { format: 'CASH', isPKO: false };
const SEAT = { UTG: 4, HJ: 5, CO: 6, BTN: 7, SB: 8, BB: 9 };
type Move = [keyof typeof SEAT, 'f' | 'c' | 'b', number?];

function lab(moves: Move[], patch: Partial<LabState> = {}) {
  let state: LabState = { ...blankLab(), seatChosen: true, ...patch };
  for (const [seat, kind, to] of moves) state = play(state, 0, -1, SEAT[seat], kind, to)!;
  return state;
}
/** Matches the last action played. */
const match = (moves: Move[], patch?: Partial<LabState>, context = CASH, catalog = builtinReferences()) => {
  const state = lab(moves, patch);
  const line = buildLine(state);
  return matchSimplifiedGtoSpot(state, line, 0, line.nodes[0].length - 1, context, catalog);
};
const ids = (result: ReturnType<typeof match>) => (result.status === 'MATCHED' ? `${result.ref.id} ${result.branch.action}` : result.status === 'UNSUPPORTED' ? result.reason : result.status);

describe('range notation', () => {
  it('reads the usual exports', () => {
    expect(HAND_CLASSES.reduce((sum, hand) => sum + combosOf(hand), 0)).toBe(COMBOS);
    expect(parseRangeString('JJ-99,ATs+,A3s-A2s,KQo-KJo').weights).toEqual(
      Object.fromEntries(['JJ', 'TT', '99', 'AKs', 'AQs', 'AJs', 'ATs', 'A3s', 'A2s', 'KQo', 'KJo'].map((hand) => [hand, 1])),
    );
    expect(parseRangeString('AQs:0.75, AJs:75%, ATs@75 KQs:1 99:50 TT:0,5').weights).toEqual({ AQs: 0.75, AJs: 0.75, ATs: 0.75, KQs: 1, 99: 0.5, TT: 0.5 });
    expect(parseRangeString('[50]KQo, QJo[/50],0.25:KJo,AA,[0.5]22-33[/0.5]').weights).toMatchObject({ KQo: 0.5, QJo: 0.5, KJo: 0.25, AA: 1 });
    expect(parseRangeString('AA, bla').invalid).toEqual(['bla']);
  });
});

describe('rounding to quarters', () => {
  it('keeps the width of each action and never exceeds 100 % of a hand', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const raise: Record<string, number> = {};
    const call: Record<string, number> = {};
    for (const hand of HAND_CLASSES) {
      if (random() < 0.4) continue;
      raise[hand] = random() * 0.6;
      call[hand] = random() * (1 - raise[hand]);
    }
    const rounded = quantizeSpotToQuarters([raise, call]);
    expect(Math.abs(countCombos(rounded[0]) - countCombos(raise))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(countCombos(rounded[1]) - countCombos(call))).toBeLessThanOrEqual(1.5);
    for (const hand of HAND_CLASSES) {
      const total = (rounded[0][hand] ?? 0) + (rounded[1][hand] ?? 0);
      expect(total).toBeLessThanOrEqual(1);
      expect((total * 4) % 1).toBe(0);
    }
  });
});

describe('catalogue', () => {
  it('only holds quarters, never more than 100 % of a hand', () => {
    const refs = builtinReferences();
    expect(new Set(refs.map((ref) => ref.id)).size).toBe(refs.length);
    for (const ref of refs) {
      const rounded = quantizeSpotToQuarters(ref.branches.map((b) => b.weights));
      expect(ref.branches.map((b) => b.weights), ref.id).toEqual(rounded.map((w) => expect.objectContaining(w)));
      for (const hand of HAND_CLASSES) expect(ref.branches.reduce((sum, b) => sum + (b.weights[hand] ?? 0), 0), `${ref.id} ${hand}`).toBeLessThanOrEqual(1);
    }
  });

  it('answers a 3-bet only with hands that were opened', () => {
    const refs = builtinReferences();
    for (const ref of refs.filter((r) => r.spotType === 'VS_3BET' && r.format === 'CASH')) {
      const open = refs.find((r) => r.format === 'CASH' && r.spotType === 'RFI' && r.actorPos === ref.actorPos)!;
      const foreign = ref.branches.flatMap((b) => Object.keys(b.weights)).filter((hand) => !open.branches[0].weights[hand]);
      expect(foreign, ref.id).toEqual([]);
    }
  });
});

describe('spot matching', () => {
  it('follows the raises', () => {
    expect(match([['UTG', 'b', 2.5]])).toMatchObject({ quality: 'EXACT', ref: { id: 'cash_6max_100bb_rfi_lj' }, branch: { action: 'OPEN' } });
    expect(ids(match([['BTN', 'b', 2.5], ['SB', 'f'], ['BB', 'c']]))).toBe('cash_6max_100bb_vs_open_bb_vs_btn CALL');
    expect(ids(match([['CO', 'b', 2.5], ['BTN', 'b', 7.5]]))).toBe('cash_6max_100bb_vs_open_btn_vs_co 3BET');
    expect(ids(match([['CO', 'b', 2.5], ['BTN', 'b', 7.5], ['CO', 'c']]))).toBe('cash_6max_100bb_vs_3bet_co_vs_btn CALL');
    expect(ids(match([['CO', 'b', 2.5], ['BTN', 'b', 7.5], ['CO', 'b', 21], ['BTN', 'b', 100]]))).toBe('cash_6max_100bb_vs_4bet_btn_vs_co ALLIN');
  });

  it('refuses what the catalogue does not cover, and says why', () => {
    expect(ids(match([['UTG', 'c'], ['BTN', 'b', 4]]))).toMatch(/limp/);
    expect(ids(match([['UTG', 'c']]))).toMatch(/limpe/);
    expect(ids(match([['UTG', 'b', 2.5], ['HJ', 'c'], ['CO', 'c'], ['BTN', 'c']]))).toMatch(/multiway/);
    expect(ids(match([['UTG', 'b', 2.5], ['HJ', 'c'], ['BTN', 'b', 12]]))).toMatch(/squeeze/);
    expect(ids(match([['BTN', 'b', 8], ['BB', 'c']]))).toMatch(/hors standard \(8 BB\)/);
    expect(ids(match([['UTG', 'b', 2.5]], { stacks: new Array(10).fill(200) }))).toMatch(/proche de 200 BB/);
    // Called the open, then squeezed: not the range of a player who opened.
    expect(ids(match([['UTG', 'b', 2.5], ['BTN', 'c'], ['BB', 'b', 13], ['UTG', 'f'], ['BTN', 'c']]))).not.toMatch(/^cash/);
    // A shove is not answered like an open.
    expect(ids(match([['BTN', 'b', 100], ['BB', 'c']]))).toMatch(/Aucune référence/);
  });

  it('lists the differences with the hand', () => {
    const stacks = new Array(10).fill(120);
    const result = match([['BTN', 'b', 3], ['BB', 'b', 15]], { stacks, players: 5 }) as GtoMatch;
    expect(result.quality).toBe('APPROXIMATE');
    expect(result.discrepancies).toHaveLength(4);
    expect(result.discrepancies.join(' ')).toMatch(/120 BB.*3 BB.*15 BB.*5 joueurs/);
    const mtt = match([['BTN', 'b', 2]], { stacks: new Array(10).fill(22), dead: 0.75 }, { format: 'MTT', isPKO: true }) as GtoMatch;
    expect(mtt.ref.stackBB).toBe(20);
    expect(mtt.discrepancies.join(' ')).toMatch(/ICM.*PKO/);
  });

  it('prefers an imported reference of the same spot', () => {
    const [open] = builtinReferences();
    const mine = { ...open, id: 'mine', source: 'user' as const };
    expect(ids(match([['UTG', 'b', 2.5]], {}, CASH, [mine, ...builtinReferences()]))).toBe('mine OPEN');
  });
});

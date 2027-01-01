import { describe, expect, it } from 'vitest';
import { buildReplay } from '../../poker/actionEngine';
import { parseCard } from '../../poker/cards';
import { sanitizeLab } from '../../annotations';
import { planEquity, readEquity, type LabReading } from '../analysis';
import { CELL_COMBOS, classify, comboIndex, formatWeights, MADE_HANDS, parseWeights, runJob, sumWeights, type EquityResult } from '../engine';
import { labFromReplay } from '../import';
import { buildLine, defaultSize, seatName, sizeToShare } from '../line';
import { blankLab, packLab, paint, play, rangeAt, rangeOf, rangeTarget, select, resize, setHeroSeat, setRange, settle, unpackLab } from '../state';
import { BB, BTN, SB, type LabState, type Street } from '../types';

const cards = (text: string) => text.split(' ').map(parseCard);
const range = (text: string) => parseWeights(text).weights;

const HAND = `Winamax Poker - CashGame - HandId: #1-2-3 - Holdem no limit (0.01€/0.02€) - 2026/09/30 18:53:56 UTC
Table: 'Nice 30' 5-max (real money) Seat #3 is the button
Seat 1: Early (1.40€)
Seat 2: Hero (1.94€)
Seat 3: Button (2€)
Seat 4: Small (2.10€)
Seat 5: Big (2€)
*** ANTE/BLINDS ***
Small posts small blind 0.01€
Big posts big blind 0.02€
Dealt to Hero [Qc Qs]
*** PRE-FLOP ***
Early folds
Hero raises 0.04€ to 0.06€
Button folds
Small folds
Big calls 0.04€
*** FLOP *** [8h 3c 2d]
Big checks
Hero bets 0.08€
Big folds
Hero collected 0.21€ from pot
*** SUMMARY ***
Total pot 0.21€ | No rake
Board: [8h 3c 2d]
Seat 2: Hero won 0.21€
`;
const imported = (text: string) => {
  const result = labFromReplay(buildReplay(text)!);
  if (!result.ok) throw new Error(result.error);
  return result;
};

/** River spot: the button bets `bet` into 10 bb, the hero (BB) calls. */
function riverCall(hero: string, villain: string, bet: number): LabState {
  let state: LabState = { ...blankLab({ percent: 0, cap: null }), seatChosen: true, hero: cards(hero), board: cards('Kh 8h 3c 2d 9s') };
  const act = (street: Street, seat: number, kind: 'f' | 'x' | 'c' | 'b', to?: number) => {
    state = settle(play(state, street, -1, seat, kind, to)!).state;
  };
  act(0, BTN, 'b', 4.75);
  act(0, SB, 'f');
  act(0, BB, 'c');
  for (const street of [1, 2] as Street[]) {
    act(street, BB, 'x');
    act(street, BTN, 'x');
  }
  act(3, BB, 'x');
  act(3, BTN, 'b', bet);
  act(3, BB, 'c');
  return setRange(state, BTN, 0, 0, range(villain));
}
function read(state: LabState): LabReading {
  const { line } = settle(state);
  const planned = planEquity(state, line, null);
  if (!('plan' in planned)) throw new Error(planned.hint);
  const reading = readEquity(state, planned.plan, planned.plan.jobs.map(runJob));
  if ('hint' in reading && !('equity' in reading)) throw new Error(reading.hint!);
  return reading as LabReading;
}

describe('equity engine', () => {
  it('enumerates heads-up spots and weighs the combos', () => {
    const job = { type: 'equity', hero: cards('Ah Ad'), board: cards('Kh 8h 3c 2d 9s') } as const;
    const even = runJob({ ...job, hero: [...job.hero], board: [...job.board], ranges: [range('KsKd, QsQd')] }) as EquityResult;
    expect(even).toMatchObject({ exact: true, count: 2, tie: 0 });
    expect(even.players[0].equity).toBeCloseTo(0.5);
    const weighted = runJob({ ...job, hero: [...job.hero], board: [...job.board], ranges: [range('KsKd:25, QsQd')] }) as EquityResult;
    expect(weighted.players[0].equity).toBeCloseTo(0.8);
  });

  it('agrees between enumeration and simulation multiway', () => {
    const job = { type: 'equity' as const, hero: cards('Ah 5h'), board: cards('Kh 8h 3c 2d'), ranges: [range('KQ, 88'), range('JhTh, 99')] };
    const exact = runJob(job) as EquityResult;
    const drawn = runJob({ ...job, budget: 0 }) as EquityResult;
    expect([exact.exact, drawn.exact]).toEqual([true, false]);
    exact.players.forEach((p, i) => expect(Math.abs(p.equity - drawn.players[i].equity)).toBeLessThan(0.005));
    expect(exact.players.reduce((sum, p) => sum + p.equity, 0)).toBeCloseTo(1);
  });

  it('gives the equity against each combo, preflop too', () => {
    const against = (board: string) => {
      const result = runJob({ type: 'combos', hero: cards('Qh Qd'), board: board ? cards(board) : [], range: range('KsKd, 7s2c'), samples: 4000 });
      if (result.type !== 'combos') throw new Error(result.type);
      return [['Ks', 'Kd'], ['7s', '2c'], ['As', 'Ad']].map(([a, b]) => result.combos[comboIndex(parseCard(a), parseCard(b))]);
    };
    const [kings, trash, absent] = against('');
    expect(kings).toBeCloseTo(0.18, 1);
    expect(trash).toBeCloseTo(0.88, 1);
    expect(absent).toBeNaN();
    expect(against('Qs 7h 3c 2d 9s').slice(0, 2)).toEqual([1, 1]);
  });

  it('classifies what the hole cards bring', () => {
    const made = (hand: string, board: string) => MADE_HANDS[classify(parseCard(hand.slice(0, 2)), parseCard(hand.slice(2)), cards(board)).made];
    expect(made('AhKs', 'Kh 8h 3c')).toBe('Top paire');
    // The pair is on the board.
    expect(made('AhQs', '8h 8s 3c')).toBe('Deux broadways');
    expect(classify(parseCard('Ah'), parseCard('5h'), cards('Kh 8h 3c')).draw).toBe(1);
  });

  it('reads and writes ranges as text', () => {
    const { weights, invalid } = parseWeights('TT+, A5s-A4s, 76s-54s, KQo:50, AhKh:25, 99:0.5, zz');
    expect(invalid).toEqual(['zz']);
    expect(sumWeights(weights)).toBeCloseTo(5 * 6 + 8 + 12 + 6 + 0.25 + 3);
    expect(Array.from(parseWeights(formatWeights(weights)).weights)).toEqual(Array.from(weights));
  });
});

describe('betting line', () => {
  it('replays an imported hand, uncalled bet returned', () => {
    const { state, played, total } = imported(HAND);
    const { line } = settle(state);
    expect([played, total]).toEqual([8, 8]);
    expect(state.players).toBe(5);
    expect(seatName(state.heroSeat, 5)).toBe('CO');
    expect(line.streets[1]).toMatchObject({ startPot: 6.5, endPot: 6.5 });
    expect(line.nodes[1][1]).toMatchObject({ kind: 'b', pot: 6.5, cost: 4 });
    expect(line.next).toBeNull();
    // Opened on the hero's last decision.
    expect([state.street, state.node]).toEqual([1, 1]);
  });

  it('keeps the seat of a missing small blind', () => {
    const text = HAND.replace('Small posts small blind 0.01€\n', '').replace('Small folds\n', '').replace('Seat 4: Small (2.10€)\n', '');
    const { state, played, total } = imported(text);
    expect([played, total]).toEqual([7, 7]);
    expect(state.posts[SB]).toBe(0);
    expect(settle(state).line.streets[1].startPot).toBe(6);
  });

  it('refuses what it cannot represent', () => {
    expect(labFromReplay(buildReplay(HAND.replace('[Qc Qs]', '[Qc Qs 2c 3c]'))!)).toMatchObject({ ok: false });
  });

  it('folds the players skipped preflop', () => {
    const state = play(blankLab(), 0, -1, BTN, 'b', 2.5)!;
    expect(state.actions[0].map((a) => a.kind)).toEqual(['f', 'f', 'f', 'b']);
    expect(buildLine(state).next).toMatchObject({ seat: SB, toCall: 2, pot: 4 });
  });

  it('rejects illegal bets and drops what follows a changed action', () => {
    const state = riverCall('Ah Ad', 'KK', 5);
    expect(play(state, 0, 3, BTN, 'b', 1)).toBeNull();
    const changed = settle(play(state, 1, 0, BB, 'b', 3)!).state;
    expect(changed.actions.map((list) => list.length)).toEqual([6, 1, 0, 0]);
  });

  it('sizes new bets', () => {
    const open = play(blankLab(), 0, -1, BTN, 'b', defaultSize(buildLine(blankLab()).next!))!;
    expect(open.actions[0].at(-1)!.to).toBe(2.5);
    expect(defaultSize(buildLine(open).next!)).toBe(7.5);
    const flop = play({ ...play(open, 0, -1, BB, 'c')!, board: cards('Kh 8h 3c 2d 9s') }, 1, -1, BB, 'x')!;
    const spot = buildLine(flop).next!;
    // A third of 5.5, then a third of the pot once that bet is called.
    expect(defaultSize(spot)).toBe(1.82);
    const facing = buildLine(play(flop, 1, -1, BTN, 'b', 1.82)!).next!;
    expect(defaultSize(facing)).toBeCloseTo(1.82 + 0.33 * (5.5 + 2 * 1.82), 1);
    // Never under the minimum raise.
    expect(defaultSize(buildLine(play(flop, 1, -1, BTN, 'b', 20)!).next!)).toBe(40);
  });

  it('resizes a bet without losing the rest of the line', () => {
    const state = riverCall('Ah Ad', 'KK', 5);
    const { line } = settle(state);
    const bigger = resize(state, line, 3, 1, 8)!;
    expect(settle(bigger).line.nodes[3][2]).toMatchObject({ kind: 'c', cost: 8 });
    expect(resize(state, line, 3, 1, 0)).toBeNull();
    // A later postflop raise keeps its share of the pot, a preflop one its amount.
    const raised = settle(play(state, 3, 2, BB, 'b', 20)!);
    const share = (l: typeof line) => sizeToShare(l.nodes[3][2], l.nodes[3][2].to);
    expect(share(settle(resize(raised.state, raised.line, 3, 1, 10)!).line)).toBeCloseTo(share(raised.line), 2);
    const squeezed = settle(play(play(blankLab(), 0, -1, BTN, 'b', 2.5)!, 0, -1, BB, 'b', 9)!);
    const toOf = (size: number) => resize(squeezed.state, squeezed.line, 0, 3, size)!.actions[0].at(-1)!.to;
    expect([toOf(3), toOf(8)]).toEqual([9, 15]);
  });

  it('caps a call to the stack and returns the excess', () => {
    const state = { ...blankLab(), players: 2, stacks: blankLab().stacks.map((s, i) => (i === BB ? 20 : s)) };
    const shoved = play(play(state, 0, -1, SB, 'b', 100)!, 0, -1, BB, 'c')!;
    const line = buildLine(shoved);
    expect(line.nodes[0][1]).toMatchObject({ toCall: 19, excess: 80, allIn: true });
    expect(line.streets[0].endPot).toBe(40);
  });
});

describe('ranges', () => {
  it('multiplies the frequencies of the successive actions', () => {
    let state = riverCall('Ah Ad', 'KK, QQ', 5);
    const queens = CELL_COMBOS[2 * 14];
    state = setRange(state, BTN, 1, 0, paint(rangeOf(state, BTN, 1, 0), queens, 0.5));
    state = setRange(state, BTN, 3, 0, paint(rangeOf(state, BTN, 3, 0), queens, 0.5));
    const { line } = settle(state);
    expect(rangeAt(state, line, BTN, 3, 1)[queens[0]]).toBeCloseTo(0.25);
    expect(rangeAt(state, line, BTN, 3, 0)[queens[0]]).toBeCloseTo(0.5);
    // Kh is on the board: KK is down to 3 combos.
    expect(sumWeights(rangeAt(state, line, BTN, 3, 1))).toBeCloseTo(3 + 6 * 0.25);
    expect(rangeTarget(select(state, line, 3, 1), line)).toMatchObject({ street: 3, ordinal: 0, opening: false });
  });

  it('leaves no range to a player who folds', () => {
    const open = settle(setRange(play(blankLab(), 0, -1, BTN, 'b', 2.5)!, BTN, 0, 0, range('AA'))).state;
    const folded = settle(setRange(play(open, 0, 3, BTN, 'f')!, BTN, 0, 0, range('AA'))).state;
    expect(folded.seats[BTN].ranges).toEqual({});
    expect(rangeTarget({ ...folded, villain: BTN }, settle(folded).line)).toMatchObject({ folded: true });
  });

  it('shows an opponent when the hand moves on, and the hero when his decision is selected', () => {
    const opened = play(setHeroSeat(blankLab(), BTN), 0, -1, BTN, 'b', 2.5)!;
    const folded = play(opened, 0, -1, SB, 'f')!;
    const called = play(folded, 0, -1, BB, 'c')!;
    expect([opened.villain, folded.villain, called.villain]).toEqual([SB, BB, BB]);
    expect(play({ ...called, board: cards('Kh 8h 3c 2d 9s') }, 1, -1, BB, 'x')!.villain).toBe(BB);
    expect(select(called, settle(called).line, 0, 3).villain).toBe(BTN);
    // The opener stays displayed while the players behind him fold.
    const facing = play(setHeroSeat(blankLab(), BB), 0, -1, 4, 'b', 2.5)!;
    expect(play(facing, 0, -1, BTN, 'f')!.villain).toBe(4);
  });
});

describe('opponents folding after the hero', () => {
  const opened = () => {
    const seated = { ...setHeroSeat(blankLab(), BTN), hero: cards('Ah Ad') };
    return play(play(seated, 0, -1, BTN, 'b', 2.5)!, 0, -1, SB, 'f')!;
  };
  const plan = (state: LabState) => {
    const { line } = settle(state);
    return planEquity(select(state, line, 0, 3), line, null);
  };

  it('does not count them in the equity', () => {
    const called = setRange(play(opened(), 0, -1, BB, 'c')!, BB, 0, 0, range('KK'));
    expect(plan(called)).toMatchObject({ plan: { opponents: [BB], context: { multiway: false, foldShare: expect.closeTo(1 - 6 / 1225, 5) } } });
  });

  it('has nobody left when they all fold', () => {
    expect(plan(play(opened(), 0, -1, BB, 'f')!)).toMatchObject({ hint: expect.stringContaining('foldé') });
  });

  it('keeps the range a heads-up opponent had before folding', () => {
    const state = setRange(imported(HAND).state, BB, 0, 0, range('AsAd, 7s6s'));
    const reading = read(state);
    expect(reading.opponents).toHaveLength(1);
    expect(reading.verdict!.notes.join()).toContain('a foldé');
  });
});

describe('verdict', () => {
  it('compares a call to the pot odds', () => {
    // 5 to call in a 15 bb pot: 25 % needed.
    expect(read(riverCall('Ah Ad', 'KsKd, QsQd', 5)).verdict).toMatchObject({ tone: 'good', title: 'Bon call', ev: 5 });
    expect(read(riverCall('Ah Ad', 'KsKd, QsQd:5', 5)).verdict).toMatchObject({ tone: 'bad', title: 'Mauvais call' });
  });

  it('judges the answer to the selected action', () => {
    // The hero checks, then calls: the bet in between leads to the call, not to the check.
    const state = riverCall('Ah Ad', 'KsKd, QsQd', 5);
    expect(read(select(state, settle(state).line, 3, 1)).title).toContain('call');
  });

  it('takes the rake, up to its cap', () => {
    const state = riverCall('Ah Ad', 'KsKd, QsQd', 5);
    expect(read({ ...state, rake: { percent: 10, cap: null } }).verdict!.ev).toBeCloseTo(4);
    expect(read({ ...state, rake: { percent: 10, cap: 1 } }).verdict!.ev).toBeCloseTo(4.5);
  });

  it('values a bet with the folds of the answering range', () => {
    let state = play(imported(HAND).state, 1, 2, BB, 'c')!;
    const big = BB;
    state = setRange(state, big, 0, 0, range('AsAd, 7s6s'));
    // Aces continue, seven-six folds.
    state = setRange(state, big, 1, 1, paint(rangeOf(state, big, 1, 1), [comboIndex(parseCard('7s'), parseCard('6s'))], 0));
    const reading = read(select({ ...state, rake: { percent: 0, cap: null } }, settle(state).line, 1, 1));
    expect(reading.called).toBeLessThan(0.2);
    expect(reading.verdict!.ev).toBeCloseTo(0.5 * 6.5 + 0.5 * (reading.called! * 14.5 - 4));
  });
});

describe('bet without a known answer', () => {
  /** Hero bets the river into a range of one better and one worse hand. */
  const bet = (villain: string, answer?: 'raise') => {
    let state = { ...riverCall('Ah Ad', villain, 5), heroSeat: BTN };
    state = { ...setRange(state, BB, 0, 0, range(villain)) };
    state = settle(play(state, 3, 1, BTN, 'b', 10)!).state;
    if (answer) state = settle(play(state, 3, -1, BB, 'b', 30)!).state;
    return read({ ...select(state, settle(state).line, 3, 1) });
  };

  it('assumes the minimum defense with the top of the range', () => {
    // 10 into 10: he calls half of his range, the set that beats aces.
    const reading = bet('KsKd, QsQd');
    expect(reading.called).toBeCloseTo(0);
    expect(reading.verdict).toMatchObject({ tone: 'bad', parts: [['EV vs range de fold', 5], ['EV vs range de call', -5]] });
    expect(reading.verdict!.notes.join()).toContain('Estimation');
    expect(bet('KsKd, QsQd', 'raise').verdict!.notes.join()).toContain('a relancé');
  });

  it('measures the equity change since the previous decision', () => {
    // Same ranges on the turn and the river, where the last card changed nothing for these hands but the outs.
    const reading = read(riverCall('Ah Ad', 'KsKd, QsQd', 5));
    expect(reading.change).not.toBeNull();
    expect(Math.abs(reading.change!)).toBeLessThan(0.1);
  });
});

describe('storage', () => {
  it('survives a round trip', () => {
    let state = riverCall('Ah Ad', 'AA, KK, T9s:50, AhKh:25', 5);
    state = { ...state, notes: ['', 'note', '', ''] };
    const packed = JSON.parse(JSON.stringify(packLab(state)));
    expect(packLab(unpackLab(packed)!)).toEqual(packed);
  });

  it('only accepts well-formed records from another device', () => {
    const record = { id: 'a', name: 'x', handId: null, createdAt: 1, updatedAt: 2, data: packLab(blankLab()) };
    expect(sanitizeLab({ ...record, extra: 1 })).toEqual(record);
    expect(sanitizeLab({ ...record, data: null })).toBeNull();
    const broken = { ...record.data, hero: [99, 'x'], board: [1, 1], players: 40, actions: [[{ seat: 3, kind: 'zz' }]], seats: [{ ranges: { '0:0': { 999: 1, 3: 5000 } } }] };
    expect(sanitizeLab({ ...record, data: broken })!.data).toMatchObject({ hero: [null, null], board: [1, null, null, null, null], players: 6, actions: [[], [], [], []] });
  });
});

import { describe, expect, it } from 'vitest';
import { COMBO_A, COMBO_B, parseWeights, runJob, score, type MatchupResult, type Weights } from '../../lab/engine';
import { parseCards } from '../../poker/cards';
import { bucketCards, emptyBoard, newPlayer, planSpot, type EquityPlayer } from '../spot';

const range = (text: string) => parseWeights(text).weights;
const run = (board: string, players: string[], samples = 200_000) => {
  const result = runJob({ type: 'matchup', board: parseCards(board), players: players.map(range), samples });
  if (result.type !== 'matchup') throw new Error(JSON.stringify(result));
  return result;
};
const equity = (result: MatchupResult) => result.players[0].equity;

/** Every pair of combos on every board, the slow and obvious way. */
function bruteForce(board: number[], a: Weights, b: Weights) {
  let won = 0;
  let total = 0;
  const free = (used: number[]) => Array.from({ length: 52 }, (_, card) => card).filter((card) => !used.includes(card));
  a.forEach((wa, i) => {
    if (!wa) return;
    b.forEach((wb, j) => {
      const cards = [...board, COMBO_A[i], COMBO_B[i], COMBO_A[j], COMBO_B[j]];
      if (!wb || new Set(cards).size < cards.length) return;
      for (const river of free(cards)) {
        const mine = score([...board, river, COMBO_A[i], COMBO_B[i]], 7);
        const theirs = score([...board, river, COMBO_A[j], COMBO_B[j]], 7);
        won += wa * wb * (mine > theirs ? 1 : mine === theirs ? 0.5 : 0);
        total += wa * wb;
      }
    });
  });
  return won / total;
}

describe('equity of ranges', () => {
  it('matches the enumeration of every pair, shared cards and frequencies included', () => {
    const board = '9h 8h 2c Kd';
    const [a, b] = ['QQ+, AKs, T9s:50, 76s, KQo:25', '99-77, AhKh, AKo, JTs, KQo, QQ:30'];
    const exact = run(board, [a, b]);
    expect(exact.exact).toBe(true);
    expect(equity(exact)).toBeCloseTo(bruteForce(parseCards(board), range(a), range(b)), 9);
    expect(exact.players[0].equity + exact.players[1].equity).toBeCloseTo(1, 9);
  });

  it('agrees with the hand against range engine on a flop', () => {
    const villain = range('TT+, AQs+, KQs, AKo');
    const board = parseCards('Qh 7d 2s');
    const reference = runJob({ type: 'equity', hero: parseCards('Ah Kh'), board, ranges: [villain] });
    if (reference.type !== 'equity') throw new Error();
    expect(equity(run('Qh 7d 2s', ['AhKh', 'TT+, AQs+, KQs, AKo']))).toBeCloseTo(reference.players[0].equity, 9);
  });

  it('gives the equity after each next card', () => {
    const flop = run('Qh 7d 2s', ['AhKh, JJ', 'QJs, 77, AKo']);
    // Neither the board nor a card that leaves no possible pair.
    expect(flop.cards).toHaveLength(49);
    for (const card of ['Ad', '7h', '3c']) {
      const [id] = parseCards(card);
      expect(flop.cards.find((c) => c.card === id)!.equity).toBeCloseTo(equity(run(`Qh 7d 2s ${card}`, ['AhKh, JJ', 'QJs, 77, AKo'])), 9);
    }
    expect(run('Qh 7d 2s 3c 4d', ['AhKh', 'QJs']).cards).toEqual([]);
  });

  it('finds the known preflop and multiway equities', () => {
    expect(equity(run('', ['AA', 'KK']))).toBeCloseTo(0.82, 2);
    expect(equity(run('', ['AKs', 'QQ']))).toBeCloseTo(0.46, 2);
    const three = run('', ['22+, A2s+', '22+, A2s+', '22+, A2s+']);
    for (const player of three.players) expect(player.equity).toBeCloseTo(1 / 3, 2);
    // The exact hand takes its cards from the other ranges.
    expect(run('Ah Ad Kc', ['AsAc', 'AKs, QQ', 'KK']).players[0].equity).toBeGreaterThan(0.99);
  });

  it('refuses ranges that cannot be dealt together', () => {
    expect(runJob({ type: 'matchup', board: parseCards('2c 3c 4c'), players: [range('AhKh'), range('AhQh')], samples: 100 }).type).toBe('error');
  });
});

describe('spot', () => {
  const hand = (cards: string): EquityPlayer => ({ ...newPlayer('a', 'hand'), hand: parseCards(cards) });
  const villain: EquityPlayer = { ...newPlayer('b', 'range'), range: range('QQ+') };
  const board = (...cards: (string | null)[]) => emptyBoard().map((_, i) => (cards[i] ? parseCards(cards[i])[0] : null));

  it('says what is missing, and where', () => {
    expect(planSpot([newPlayer('a', 'hand'), villain], emptyBoard(), 1)).toEqual({ hint: 'Vous : choisissez les deux cartes.', player: 'a' });
    expect(planSpot([hand('Ah Kh'), newPlayer('b', 'range')], emptyBoard(), 1)).toMatchObject({ player: 'b' });
    expect(planSpot([hand('Ah Kh'), villain], board('2c', '3c'), 1)).toHaveProperty('hint');
    expect(planSpot([hand('Ah Kh'), villain], board('2c', '3c', '4c', null, '5c'), 1)).toHaveProperty('hint');
    expect(planSpot([hand('Ah Kh'), villain], board('2c', '3c', '4c'), 1)).toHaveProperty('jobs');
  });

  it('sorts the cards by what they change', () => {
    const buckets = bucketCards([0.7, 0.61, 0.5, 0.56, 0.45, 0.35].map((after, card) => ({ card, equity: after })), 0.5);
    expect(buckets.map((bucket) => bucket.map((c) => c.card))).toEqual([[0, 1], [3], [2], [4], [], [5]]);
  });
});

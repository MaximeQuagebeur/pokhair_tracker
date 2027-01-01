import { comboIndex, COMBOS, type MatchupJob, type Weights } from '../lab/engine';

/** Spot of the equity calculator: 2 to 6 players, each with an exact hand or a range, and a board. */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export type CardSlot = number | null;

export interface EquityPlayer {
  id: string;
  mode: 'hand' | 'range';
  hand: CardSlot[];
  range: Weights;
}

/** Streets of the board, as slices of its five slots. */
export const BOARD_STREETS = [
  { label: 'Flop', from: 0, to: 3 },
  { label: 'Turn', from: 3, to: 4 },
  { label: 'River', from: 4, to: 5 },
] as const;

export const emptyRange = (): Weights => new Float32Array(COMBOS);
export const isEmptyRange = (range: Weights) => range.every((weight) => weight <= 0);
export const emptyBoard = (): CardSlot[] => [null, null, null, null, null];

export const newPlayer = (id: string, mode: EquityPlayer['mode']): EquityPlayer => ({ id, mode, hand: [null, null], range: emptyRange() });

const isCard = (card: CardSlot): card is number => card !== null;

/** Cards taken by the exact hands and the board; `except`: a player whose own hand is left out. */
export function takenCards(players: readonly EquityPlayer[], board: readonly CardSlot[], except?: string): Set<number> {
  const hands = players.flatMap((p) => (p.mode === 'hand' && p.id !== except ? p.hand : []));
  return new Set([...hands, ...board].filter(isCard));
}

/** Range of a player: a single combo for an exact hand, null while it is incomplete. */
export function playerRange({ mode, hand, range }: EquityPlayer): Weights | null {
  if (mode === 'range') return isEmptyRange(range) ? null : range;
  const [a, b] = hand;
  if (!isCard(a) || !isCard(b)) return null;
  const weights = emptyRange();
  weights[comboIndex(a, b)] = 1;
  return weights;
}

export const playerName = (index: number, count: number) => (index === 0 ? 'Vous' : count === 2 ? 'Adversaire' : `Adversaire ${index}`);

/** Job computing the spot, or what is missing (`player`: whose turn it is to be filled). */
export type SpotPlan = { jobs: [MatchupJob] } | { hint: string; player?: string };

export function planSpot(players: readonly EquityPlayer[], board: readonly CardSlot[], samples: number): SpotPlan {
  const ranges: Weights[] = [];
  for (const [i, player] of players.entries()) {
    const range = playerRange(player);
    if (!range) {
      const name = playerName(i, players.length);
      return { hint: player.mode === 'hand' ? `${name} : choisissez les deux cartes.` : `${name} : définissez une range.`, player: player.id };
    }
    ranges.push(range);
  }
  const [flop, turn, river] = BOARD_STREETS.map(({ from, to }) => board.slice(from, to).filter(isCard).length);
  if (flop % 3) return { hint: 'Complétez les trois cartes du flop.' };
  if (turn && !flop) return { hint: 'Choisissez le flop avant la turn.' };
  if (river && !turn) return { hint: 'Choisissez la turn avant la river.' };
  return { jobs: [{ type: 'matchup', board: board.filter(isCard), players: ranges, samples }] };
}

/** How much the cards of the next street change the equity, in points. `min` included. */
export const CARD_BUCKETS = [
  { label: 'Très favorables', detail: '+10 pts et plus', min: 10 },
  { label: 'Favorables', detail: '+5 à +10 pts', min: 5 },
  { label: 'Légèrement favorables', detail: '0 à +5 pts', min: 0 },
  { label: 'Légèrement défavorables', detail: '0 à −5 pts', min: -5 },
  { label: 'Défavorables', detail: '−5 à −10 pts', min: -10 },
  { label: 'Très défavorables', detail: '−10 pts et plus', min: -Infinity },
] as const;

export interface CardChange {
  card: number;
  equity: number;
  /** Points gained or lost. */
  delta: number;
}

/** Cards of the next street by bucket, best first. */
export function bucketCards(cards: readonly { card: number; equity: number }[], equity: number): CardChange[][] {
  const buckets: CardChange[][] = CARD_BUCKETS.map(() => []);
  for (const { card, equity: after } of cards) {
    // Rounding noise must not turn an unchanged equity into a loss.
    const delta = Math.round((after - equity) * 1e6) / 1e4 || 0;
    buckets[CARD_BUCKETS.findIndex(({ min }) => delta >= min)].push({ card, equity: after, delta });
  }
  return buckets.map((bucket) => bucket.sort((a, b) => b.delta - a.delta || b.card - a.card));
}

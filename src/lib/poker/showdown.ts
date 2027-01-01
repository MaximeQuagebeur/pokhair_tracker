import { evaluate, parseCard } from './cards';

const RANK_NAMES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Dame', 'Roi', 'As'];
const plural = (rank: number) => (rank === 9 || rank === 10 || rank === 11 ? `${RANK_NAMES[rank]}s` : RANK_NAMES[rank]);
const of = (rank: number) => (rank === 12 ? 'd’As' : `de ${plural(rank)}`);

/** French name of a score of `evaluate`: category, then the ranks that matter, four bits each. */
function describeScore(score: number): string {
  const first = (score >> 16) & 15;
  const second = (score >> 12) & 15;
  switch (score >> 20) {
    case 8:
      return first === 12 ? 'Quinte flush royale' : `Quinte flush hauteur ${RANK_NAMES[first]}`;
    case 7:
      return `Carré ${of(first)}`;
    case 6:
      return `Full aux ${plural(first)} par les ${plural(second)}`;
    case 5:
      return `Couleur hauteur ${RANK_NAMES[first]}`;
    case 4:
      return `Quinte hauteur ${RANK_NAMES[first]}`;
    case 3:
      return `Brelan ${of(first)}`;
    case 2:
      return `Deux paires, ${plural(first)} et ${plural(second)}`;
    case 1:
      return `Paire ${of(first)}`;
    default:
      return `Hauteur ${RANK_NAMES[first]}`;
  }
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}

export interface BestHand {
  /** The five cards that play. */
  cards: ReadonlySet<string>;
  label: string;
}

/** Best five cards of a player at showdown; Omaha hands play exactly two hole cards. Null before the river. */
export function bestHand(hole: readonly string[], board: readonly string[]): BestHand | null {
  if (hole.length < 2 || board.length < 5) return null;
  const candidates =
    hole.length === 2
      ? // Hole cards first: on a tie with the board, they are the ones shown as playing.
        combinations([...hole, ...board], 5)
      : combinations(hole, 2).flatMap((two) => combinations(board, 3).map((three) => [...two, ...three]));
  let best: { cards: string[]; score: number } | null = null;
  for (const cards of candidates) {
    const score = evaluate(cards.map(parseCard));
    if (!best || score > best.score) best = { cards, score };
  }
  return best && { cards: new Set(best.cards), label: describeScore(best.score) };
}

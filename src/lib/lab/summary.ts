import { cardToString, handClass } from '../poker/cards';
import { seatName } from './line';
import { boardSize } from './import';
import type { LabState } from './types';

type Spot = Pick<LabState, 'hero' | 'board' | 'heroSeat' | 'players'> & { seatChosen?: boolean };

const tokens = (cards: readonly (number | null)[]) => cards.flatMap((card) => (card === null ? [] : [cardToString(card)]));

/** What a lab is about, for the list and its default title. */
export function summarizeLab(data: Spot) {
  const hero = tokens(data.hero);
  const board = tokens(data.board.slice(0, boardSize(data.board)));
  const position = data.seatChosen === false ? '' : seatName(data.heroSeat, data.players);
  const title = hero.length === 2 ? `${handClass(hero)} ${position}`.trim() : 'Nouveau lab';
  return { hero, board, position, title };
}

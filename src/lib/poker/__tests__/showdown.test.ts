import { describe, expect, it } from 'vitest';
import { bestHand } from '../showdown';

const best = (hole: string, board: string) => {
  const hand = bestHand(hole.split(' '), board.split(' '));
  return hand && [hand.label, [...hand.cards].sort().join(' ')];
};
const sorted = (cards: string) => cards.split(' ').sort().join(' ');

describe('best hand at showdown', () => {
  it('names the hand and keeps the five cards that play', () => {
    expect(best('Kh Kc', 'Qd Jd 9s Ks 2h')).toEqual(['Brelan de Rois', sorted('Kh Kc Ks Qd Jd')]);
    expect(best('Ah Ad', 'Qd Jd 9s Ks 2h')).toEqual(['Paire d’As', sorted('Ah Ad Ks Qd Jd')]);
    expect(best('8c 8d', '8h Kc Kd 5s 3c')?.[0]).toBe('Full aux 8 par les Rois');
    expect(best('Ac 2d', '3h 4s 5c Kd 9d')?.[0]).toBe('Quinte hauteur 5');
    expect(best('Ah Th', 'Kh Qh Jh 2c 2d')?.[0]).toBe('Quinte flush royale');
    expect(best('Kc 9d', 'Kd 9s 4h 4c Ah')).toEqual(['Deux paires, Rois et 9', sorted('Kc Kd 9d 9s Ah')]);
  });

  it('shows the hole cards as playing when they tie with the board', () => {
    expect(best('Ah 3c', 'As Ad Kc Qd Jh')?.[1]).toContain('Ah');
    expect(best('2c 2d', 'Ah Kh Qh Jh Th')?.[1]).toBe(sorted('Ah Kh Qh Jh Th'));
  });

  it('plays exactly two hole cards in Omaha', () => {
    expect(best('Ah 2c 3d 4s', 'Kh Qh Jh 9h 5c')?.[0]).toBe('Hauteur As');
  });

  it('needs the whole board', () => {
    expect(best('Ah Ad', 'Qd Jd 9s')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { BET_SIZES, betReport, handStrength, shownHands } from '../player-report';
import { playerHands } from '../players';
import { readCell, streetColumn, tallyPlayers, TOTAL_COLUMN } from '../stat-grid';
import { parseWinamaxFile } from '../winamax-parser';

/** Villain 3-bets, bets the flop (half pot) and the turn (overbet), then shows a set; Other gives up before. */
const HAND = `Winamax Poker - CashGame - HandId: #1-1-1 - Holdem no limit (0.01€/0.02€) - 2026/09/30 18:00:00 UTC
Table: 'Nice' 5-max (real money) Seat #3 is the button
Seat 1: Other (2€)
Seat 2: Max (2€)
Seat 3: Villain (2€)
Seat 4: Small (2€)
Seat 5: Big (2€)
*** ANTE/BLINDS ***
Small posts small blind 0.01€
Big posts big blind 0.02€
Dealt to Max [Ac Kd]
*** PRE-FLOP ***
Other folds
Max raises 0.04€ to 0.06€
Villain raises 0.12€ to 0.18€
Small folds
Big folds
Max calls 0.12€
*** FLOP *** [8h Kc 2d]
Max checks
Villain bets 0.20€
Max calls 0.20€
*** TURN *** [8h Kc 2d][5s]
Max checks
Villain bets 1.20€
Max calls 1.20€
*** RIVER *** [8h Kc 2d 5s][3c]
Max checks
Villain checks
*** SHOW DOWN ***
Villain shows [8c 8d] (Three of a kind : Eights)
Max shows [Ac Kd] (One pair : Kings)
Villain collected 3.10€ from pot
*** SUMMARY ***
Total pot 3.19€ | Rake 0.09€
Board: [8h Kc 2d 5s 3c]
`;
const hands = parseWinamaxFile(HAND, 'f').hands;
const entries = playerHands(hands, 'winamax', 'Villain');

describe('player panel', () => {
  it('sizes the bets in % of the pot', () => {
    expect(hands[0].betSizes).toEqual([51, 152]);
  });

  it('tells what was shown after a bet, by street and by size', () => {
    const flop = betReport(entries, 1);
    expect(flop).toMatchObject({ bets: 1, shown: 1, sized: 1 });
    expect(flop.strengths.trips).toBe(1);
    expect(flop.sizes.map((s) => s.bets)).toEqual([0, 0, 1, 0, 0, 0]);
    expect(betReport(entries, 2).sizes[BET_SIZES.length - 1]).toMatchObject({ bets: 1, shown: 1 });
    expect(betReport(entries, 3).bets).toBe(0);
  });

  it('sorts the hands by strength', () => {
    const board = ['Kh', '9h', '4c'];
    expect(handStrength(['As', 'Ad'], board)).toBe('topPair');
    expect(handStrength(['Kd', '9s'], board)).toBe('twoPair');
    expect(handStrength(['9d', 'Ts'], board)).toBe('pair');
    expect(handStrength(['7h', '6h'], board)).toBe('draw');
    expect(handStrength(['As', '7d'], board)).toBe('high');
    expect(handStrength(['7s', '6d'], board)).toBe('air');
    expect(handStrength(['7h', '6h'], [...board, '2s', 'Jd'])).toBe('air');
  });

  it('counts the hands shown, all of them or after a 3-bet', () => {
    expect([...shownHands(entries).counts]).toEqual([['88', 1]]);
    expect(shownHands(entries, true).total).toBe(1);
    expect(shownHands(playerHands(hands, 'winamax', 'Other')).total).toBe(0);
  });

  it('adds up the c-bets of every kind of pot', () => {
    const tallies = tallyPlayers(hands);
    const cell = readCell(tallies.get('winamax:Villain')!, [...tallies.values()], ['cbetSrp', 'cbet3bp'], streetColumn(2));
    expect(cell).toMatchObject({ done: 1, total: 1, value: 100, mean: null, range: null, level: 0 });
    expect(readCell(tallies.get('winamax:Villain')!, [], ['cbetSrp'], TOTAL_COLUMN).total).toBe(0);
  });
});

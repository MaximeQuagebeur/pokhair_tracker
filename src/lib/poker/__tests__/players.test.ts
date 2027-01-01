import { describe, expect, it } from 'vitest';
import { handTagKey, sanitizeHandNote, sanitizeHandTagLink, sanitizeNote, sanitizeTag } from '../../annotations';
import {
  aggregatePlayers,
  parsePlayerKey,
  shownVillain,
  playerHands,
  playerKey,
  playerRows,
  playerStats,
  searchPlayers,
  sortPlayers,
} from '../players';
import { compareToField } from '../player-insights';
import { DEFAULT_HAND_SEARCH, searchHands } from '../hand-search';
import type { HandRecord } from '../types';
import { parseWinamaxFile } from '../winamax-parser';

const header = (id: string, time: string, seats = 5) =>
  `Winamax Poker - CashGame - HandId: #${id} - Holdem no limit (0.01€/0.02€) - 2026/09/30 ${time} UTC
Table: 'Nice 30' ${seats}-max (real money) Seat #3 is the button`;

const SIMPLE = `${header('1-1-1', '18:00:00')}
Seat 1: Zudairem (1.40€)
Seat 2: MaxDr644 (1.94€)
Seat 3: Big Fish (2€)
Seat 4: The_Jedi_88 (2.10€)
Seat 5: Oceju2635 (2€)
*** ANTE/BLINDS ***
The_Jedi_88 posts small blind 0.01€
Oceju2635 posts big blind 0.02€
Dealt to MaxDr644 [Qc Qs]
*** PRE-FLOP ***
Zudairem folds
MaxDr644 raises 0.04€ to 0.06€
Big Fish folds
The_Jedi_88 folds
Oceju2635 calls 0.04€
*** FLOP *** [8h 3c 2d]
Oceju2635 checks
MaxDr644 bets 0.08€
Oceju2635 folds
MaxDr644 collected 0.21€ from pot
*** SUMMARY ***
Total pot 0.21€ | No rake
Board: [8h 3c 2d]
Seat 2: MaxDr644 won 0.21€
`;

const ALL_IN = `${header('1-1-2', '18:05:00')}
Seat 2: MaxDr644 (2€)
Seat 4: The_Jedi_88 (2.10€)
Seat 5: Villain (2€)
*** ANTE/BLINDS ***
The_Jedi_88 posts small blind 0.01€
Villain posts big blind 0.02€
Dealt to MaxDr644 [Ac Ad]
*** PRE-FLOP ***
MaxDr644 raises 0.04€ to 0.06€
The_Jedi_88 folds
Villain raises 1.98€ to 2€ and is all-in
MaxDr644 calls 1.94€ and is all-in
*** FLOP *** [Kc 7d 2h]
*** TURN *** [Kc 7d 2h][9s]
*** RIVER *** [Kc 7d 2h 9s][3c]
*** SHOW DOWN ***
MaxDr644 shows [Ac Ad] (One pair : Aces)
Villain shows [Kh Ks] (Three of a kind : Kings)
Villain collected 3.81€ from pot
*** SUMMARY ***
Total pot 4.01€ | Rake 0.20€
Board: [Kc 7d 2h 9s 3c]
Seat 2: MaxDr644 showed [Ac Ad] and lost with One pair : Aces
Seat 5: Villain (big blind) showed [Kh Ks] and won 3.81€ with Three of a kind : Kings
`;

const FOLD_TO_3BET = `Winamax Poker - CashGame - HandId: #1-1-3 - Holdem no limit (0.01€/0.02€) - 2026/09/30 18:10:00 UTC
Table: 'Nice 30' 6-max (real money) Seat #6 is the button
Seat 1: SmallB (2€)
Seat 2: BigB (2€)
Seat 3: MaxDr644 (2€)
Seat 4: Mid (2€)
Seat 5: Cutoff (2€)
Seat 6: Btn (2€)
*** ANTE/BLINDS ***
SmallB posts small blind 0.01€
BigB posts big blind 0.02€
Dealt to MaxDr644 [7c 6c]
*** PRE-FLOP ***
MaxDr644 raises 0.04€ to 0.06€
Mid folds
Cutoff folds
Btn raises 0.12€ to 0.18€
SmallB folds
BigB folds
MaxDr644 folds
Btn collected 0.27€ from pot
*** SUMMARY ***
Total pot 0.27€ | No rake
Seat 6: Btn (button) won 0.27€
`;

const FOLD_TO_CBET = `Winamax Poker - CashGame - HandId: #1-1-4 - Holdem no limit (0.01€/0.02€) - 2026/09/30 18:15:00 UTC
Table: 'Nice 30' 6-max (real money) Seat #6 is the button
Seat 1: SmallB (2€)
Seat 2: MaxDr644 (2€)
Seat 3: Utg (2€)
Seat 6: Btn (2€)
*** ANTE/BLINDS ***
SmallB posts small blind 0.01€
MaxDr644 posts big blind 0.02€
Dealt to MaxDr644 [9d 8d]
*** PRE-FLOP ***
Utg raises 0.04€ to 0.06€
Btn calls 0.06€
SmallB folds
MaxDr644 calls 0.04€
*** FLOP *** [Ks 7h 2c]
MaxDr644 checks
Utg bets 0.10€
Btn folds
MaxDr644 folds
Utg collected 0.27€ from pot
*** SUMMARY ***
Total pot 0.29€ | Rake 0.02€
Board: [Ks 7h 2c]
Seat 3: Utg won 0.27€
`;

const parse = (...texts: string[]) => parseWinamaxFile(texts.join('\n\n'), 'x.txt').hands;
const opponent = (hand: HandRecord, name: string) => hand.opponents?.find((o) => o.name === name);

describe('opponents of a hand', () => {
  const [simple, allIn] = parse(SIMPLE, ALL_IN);

  it('records every other player dealt in, with his own decisions', () => {
    expect(simple.opponents?.map((o) => o.name)).toEqual(['Zudairem', 'Big Fish', 'The_Jedi_88', 'Oceju2635']);
    expect(opponent(simple, 'Zudairem')).toEqual({ name: 'Zudairem', position: 'HJ', net: 0, stackBB: 70, limpOpportunity: true });
    // Folded the small blind to the cutoff open: a steal attempt.
    expect(opponent(simple, 'The_Jedi_88')).toEqual({
      name: 'The_Jedi_88',
      position: 'SB',
      net: -0.01,
      stackBB: 105,
      threeBetOpportunity: true,
      stealFaced: true,
      foldToSteal: true,
    });
    expect(opponent(simple, 'Oceju2635')).toEqual({
      name: 'Oceju2635',
      position: 'BB',
      net: -0.06,
      stackBB: 100,
      vpip: true,
      threeBetOpportunity: true,
      stealFaced: true,
      sawFlop: true,
      cbetFaced: true,
      foldToCbet: true,
    });
  });

  it('keeps the cards shown down', () => {
    expect(opponent(allIn, 'Villain')).toMatchObject({
      position: 'BB',
      net: 1.81,
      threeBet: true,
      showdown: true,
      wonAtShowdown: true,
      cards: ['Kh', 'Ks'],
    });
  });

  it('applies the hero definitions to every player', () => {
    // Each hand is read again from another seat: the former hero becomes an opponent.
    const swaps: [string, string][] = [
      [SIMPLE, 'Dealt to Oceju2635 [Jc Jd]'],
      [ALL_IN, 'Dealt to Villain [Kh Ks]'],
      [FOLD_TO_3BET, 'Dealt to Btn [As Ad]'],
      [FOLD_TO_CBET, 'Dealt to Utg [Ac Ah]'],
    ];
    const flags = [
      'vpip',
      'pfr',
      'threeBetOpportunity',
      'threeBet',
      'threeBetFaced',
      'foldToThreeBet',
      'steal',
      'cbetFaced',
      'foldToCbet',
      'sawFlop',
      'showdown',
      'wonAtShowdown',
    ] as const;
    for (const [text, dealt] of swaps) {
      const [hero] = parse(text);
      const [swapped] = parse(text.replace(/^Dealt to .+$/m, dealt));
      const line = opponent(swapped, hero.hero)!;
      for (const flag of flags) expect(!!line[flag], `${hero.id} ${flag}`).toBe(hero[flag]);
      expect(line).toMatchObject({ position: hero.heroPosition, net: hero.net });
      expect(line.postflopAggression ?? 0).toBe(hero.postflopBets + hero.postflopRaises);
      expect(line.postflopCalls ?? 0).toBe(hero.postflopCalls);
    }
  });

  it('tracks c-bets and steals of the preflop raiser', () => {
    const [foldToCbet] = parse(FOLD_TO_CBET);
    expect(opponent(foldToCbet, 'Utg')).toMatchObject({
      position: 'CO',
      stealOpportunity: true,
      steal: true,
      cbetOpportunity: true,
      cbet: true,
      postflopAggression: 1,
    });
    // A caller in between: the small blind no longer faces a lone steal.
    expect(opponent(foldToCbet, 'SmallB')?.stealFaced).toBeUndefined();
  });
});

describe('player directory', () => {
  const hands = parse(SIMPLE, ALL_IN, FOLD_TO_3BET, FOLD_TO_CBET);

  it('aggregates each opponent over the hands', () => {
    const jedi = aggregatePlayers(hands).find((p) => p.name === 'The_Jedi_88')!;
    expect(jedi).toMatchObject({ key: 'winamax:The_Jedi_88', hands: 2, cashNet: -0.02, cashNetBB: -1 });
    const stats = playerStats(jedi);
    expect(stats.vpip).toEqual({ count: 0, total: 2, pct: 0 });
    expect(stats.foldToSteal).toEqual({ count: 2, total: 2, pct: 100 });
    expect(stats.cbet.pct).toBeNull();
    expect(stats.winrate).toBe(-50);
  });

  it('keeps players of different rooms apart', () => {
    const betclic = hands.map((h) => ({ ...h, id: `b-${h.id}`, room: 'betclic' as const }));
    const all = [...hands, ...betclic];
    expect(aggregatePlayers(all).filter((p) => p.name === 'Villain').map((p) => p.key)).toEqual([
      'winamax:Villain',
      'betclic:Villain',
    ]);
    expect(aggregatePlayers(all, { room: 'betclic' }).every((p) => p.room === 'betclic')).toBe(true);
    expect(playerHands(all, 'betclic', 'The_Jedi_88').map((e) => e.hand.id)).toEqual(['b-1-1-2', 'b-1-1-1']);
    expect(parsePlayerKey(playerKey('betclic', 'a:b'))).toEqual({ room: 'betclic', name: 'a:b' });
  });

  it('searches without accents and sorts missing stats last', () => {
    const rows = playerRows(aggregatePlayers(parse(SIMPLE.replaceAll('Zudairem', 'Züdaïrem'), ALL_IN)));
    expect(searchPlayers(rows, ' zudai ').map((r) => r.summary.name)).toEqual(['Züdaïrem']);
    for (const dir of ['asc', 'desc'] as const) {
      const sorted = sortPlayers(rows, 'threeBet', dir);
      expect(sorted.at(-1)?.summary.name).toBe('Züdaïrem');
    }
    expect(sortPlayers(rows, 'hands', 'desc')[0].summary.name).toBe('The_Jedi_88');
  });
});

describe('villain of a hand', () => {
  const [allIn] = parse(ALL_IN);
  const shown = (heroPosition: HandRecord['heroPosition'], ...others: [string, HandRecord['heroPosition'], boolean][]) =>
    shownVillain({
      ...allIn,
      heroPosition,
      opponents: others.map(([name, position, cards]) => ({ name, position, net: 0, ...(cards ? { cards: ['Kh', 'Ks'] } : {}) })),
    })?.name;

  it('is the next player after the hero among those who showed', () => {
    expect(shownVillain(allIn)?.cards).toEqual(['Kh', 'Ks']);
    expect(shown('CO', ['a', 'SB', true], ['b', 'BB', true], ['c', 'BTN', false])).toBe('a');
    // After the big blind, the turn goes back to the first positions.
    expect(shown('SB', ['a', 'CO', true], ['b', 'UTG', true])).toBe('b');
    expect(shown('CO', ['a', 'BTN', false])).toBeUndefined();
  });

  it('needs a showdown', () => {
    expect(shownVillain({ ...allIn, endStreet: 'river' })).toBeUndefined();
  });
});

describe('hands played with a player', () => {
  it('matches the exact name and room', () => {
    const hands = parse(SIMPLE, ALL_IN, FOLD_TO_3BET, FOLD_TO_CBET);
    const found = (patch: Partial<typeof DEFAULT_HAND_SEARCH>) =>
      searchHands(hands, { ...DEFAULT_HAND_SEARCH, sortDir: 'asc', ...patch }).map((h) => h.id);
    expect(found({ opponent: 'winamax:Btn' })).toEqual(['1-1-3', '1-1-4']);
    expect(found({ opponent: 'winamax:Bt' })).toEqual([]);
    expect(found({ opponent: 'betclic:Btn' })).toEqual([]);
  });
});

describe('notes and tags from other devices', () => {
  it('rejects inconsistent records and unknown values', () => {
    const note = { id: 'winamax:Bob', room: 'winamax', name: 'Bob', note: 'Fish', tagId: 't1', updatedAt: 5 };
    expect(sanitizeNote(note)).toEqual(note);
    expect(sanitizeNote({ ...note, id: 'betclic:Bob' })).toBeNull();
    expect(sanitizeNote({ ...note, updatedAt: 'now' })).toBeNull();
    const tag = sanitizeTag({ id: 't1', name: 'Fish', color: 'toString', icon: 'unknown', updatedAt: 1, extra: true });
    expect(tag).toEqual({ id: 't1', name: 'Fish', color: 'gray', icon: 'skull', updatedAt: 1 });
  });

  it('validates the tags put on hands', () => {
    const link = { id: '22989145-288-1790794436:t1', handId: '22989145-288-1790794436', tagId: 't1', updatedAt: 3, deleted: true };
    expect(sanitizeHandTagLink(link)).toEqual(link);
    expect(sanitizeHandTagLink({ ...link, id: 'other:t1' })).toBeNull();
    expect(sanitizeHandTagLink({ ...link, updatedAt: 0 })).toBeNull();
    expect(sanitizeHandTagLink({ ...link, deleted: 'yes' })).not.toHaveProperty('deleted');
    expect(handTagKey('h1', 't1')).toBe('h1:t1');
  });

  it('validates notes attached to hands', () => {
    const note = { id: '22989145-288-1790794436', note: 'River : vérifier la range.', updatedAt: 4 };
    expect(sanitizeHandNote(note)).toEqual(note);
    expect(sanitizeHandNote({ ...note, id: '' })).toBeNull();
    expect(sanitizeHandNote({ ...note, note: 42 })).toEqual({ ...note, note: '' });
    expect(sanitizeHandNote({ ...note, updatedAt: 0 })).toBeNull();
  });
});

describe('player insights', () => {
  it('places a player among the field', () => {
    const hands = parse(SIMPLE, ALL_IN);
    const base = playerStats(aggregatePlayers(hands)[0]);
    const field = [10, 20, 30, 40, 50, 60].map((vpip) => ({
      ...base,
      vpip: { count: vpip, total: 100, pct: vpip },
    }));
    const selected = { ...base, vpip: { count: 60, total: 100, pct: 60 } };
    expect(compareToField(selected, field).find((row) => row.key === 'vpip')).toMatchObject({
      value: 60,
      level: 'high',
      percentile: expect.any(Number),
    });
  });
});

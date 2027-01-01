import { describe, expect, it } from 'vitest';
import { buildGrid, fieldSpread, GRID_COLUMNS, isSixMax, tallyField, tallyHero, type GridTab, type StatKey } from '../stat-grid';
import type { HandRecord, Position } from '../types';
import { parseWinamaxFile } from '../winamax-parser';

/** Opponents are numbered from 1 in the order of `others`. */
function hand(line: string, heroPosition: Position, others: Position[], extra: Partial<HandRecord> = {}): HandRecord {
  const streets = line.split('|')[0].split('/').length;
  return {
    id: line,
    gameType: 'cash',
    bigBlind: 2,
    net: 0,
    table: 'T',
    heroPosition,
    board: streets > 1 ? ['2c', '7d', '9h', 'Js', 'Kc'].slice(0, streets + 1) : [],
    showdown: false,
    opponents: others.map((position, i) => ({ name: `V${i + 1}`, position, net: 0 })),
    line,
    ...extra,
  } as HandRecord;
}

function read(hands: HandRecord[], tab: GridTab, key: StatKey, column = 'Total') {
  const row = buildGrid(tab, tallyHero(hands), []).flatMap((g) => g.rows).find((r) => r.key === key)!;
  const { done, total } = row.cells[GRID_COLUMNS[tab].indexOf(column)];
  return `${done}/${total}`;
}

const BLINDS: Position[] = ['SB', 'BB', 'CO'];

describe('preflop grid', () => {
  it('follows a steal that gets 3-bet then 4-bets', () => {
    const h = [hand('3f0r1r2f0r1f|0', 'BTN', BLINDS, { net: 10 })];
    expect(read(h, 'preflop', 'rfi', 'BTN')).toBe('1/1');
    expect(read(h, 'preflop', 'steal', 'IP')).toBe('1/1');
    expect(read(h, 'preflop', 'foldThreeBet')).toBe('0/1');
    expect(read(h, 'preflop', 'fourBet')).toBe('1/1');
    expect(read(h, 'preflop', 'threeBet')).toBe('0/0');
    const rows = buildGrid('preflop', tallyHero(h), []).flatMap((g) => g.rows);
    expect(rows.find((r) => r.key === 'fourBet')!.net).toBe(500);
    expect(rows.find((r) => r.key === 'foldThreeBet')!.net).toBeNull();
  });

  it('separates a steal defence from a squeeze', () => {
    const defence = [hand('3f2r1f0c|', 'BB', ['SB', 'BTN', 'CO'])];
    expect(read(defence, 'preflop', 'callSteal', 'OOP')).toBe('1/1');
    expect(read(defence, 'preflop', 'squeeze')).toBe('0/0');
    const squeeze = [hand('3r2c1f0r3f2f|0', 'BB', ['SB', 'BTN', 'CO'])];
    expect(read(squeeze, 'preflop', 'squeeze', 'BB')).toBe('1/1');
    expect(read(squeeze, 'preflop', 'threeBetSteal')).toBe('0/0');
    expect(read(squeeze, 'preflop', 'coldCall')).toBe('0/0');
  });

  it('reads limps, isolations and limp-raises', () => {
    const limpRaise = [hand('0c3r1f2f0r3f|0', 'UTG', BLINDS)];
    expect(read(limpRaise, 'preflop', 'limp')).toBe('1/1');
    expect(read(limpRaise, 'preflop', 'limpRaise')).toBe('1/1');
    expect(read([hand('3c0r1f2f3f|0', 'BTN', BLINDS)], 'preflop', 'iso')).toBe('1/1');
  });
});

describe('postflop grid', () => {
  it('chains c-bets over the streets, the total being the flop', () => {
    const h = [hand('3f0r1f2c/2x0b2c/2x0b2c/2x0x|2', 'BTN', BLINDS)];
    expect(['Total', 'Flop', 'Turn', 'River'].map((c) => read(h, 'postflop', 'cbetSrp', c))).toEqual(['1/1', '1/1', '1/1', '0/1']);
    expect(read(h, 'postflop', 'aggression')).toBe('2/2');
    expect(read(h, 'postflop', 'wwsf', 'IP')).toBe('0/1');
  });

  it('shows the profile in both tabs, by position before the flop only', () => {
    const h = [hand('3f0r1f2c/2x0x/2x0x/2x0x|0', 'CO', ['SB', 'BB', 'UTG'], { showdown: true })];
    expect(read(h, 'preflop', 'wtsd', 'CO')).toBe('1/1');
    expect(read(h, 'postflop', 'wtsd')).toBe('1/1');
    expect(read(h, 'postflop', 'vpip')).toBe('1/1');
    // The cut-off shares its index with the river.
    expect(['Flop', 'Turn', 'River'].map((c) => read(h, 'postflop', 'wtsd', c))).toEqual(['0/0', '0/0', '0/0']);
  });

  it('ends the barrels once raised', () => {
    const h = [hand('3f0r1f2c/2x0b2r0c/2x0b2f|0', 'BTN', BLINDS)];
    expect(read(h, 'postflop', 'cbetSrp', 'Turn')).toBe('0/0');
  });

  it('follows the delayed c-bet and its second barrel', () => {
    const h = [hand('3f0r1f2c/2x0x/2x0b2c/2x0b2f|0', 'BTN', BLINDS)];
    expect(read(h, 'postflop', 'delayed')).toBe('1/1');
    expect(read(h, 'postflop', 'delayedBarrel')).toBe('1/1');
    expect(read([hand('3f0r1f2c/2x0x/2x0x/2x0b2f|0', 'BTN', BLINDS)], 'postflop', 'delayedDouble')).toBe('1/1');
  });

  it('tells donk, probe and stab apart', () => {
    const blind: Position[] = ['SB', 'BTN', 'CO'];
    const probe = [hand('3f2r1f0c/0x2x/0b2f|0', 'BB', blind)];
    expect(read(probe, 'postflop', 'donk')).toBe('0/1');
    expect(read(probe, 'postflop', 'probe')).toBe('1/1');
    expect(read(probe, 'postflop', 'stab')).toBe('0/0');
    const stab = [hand('3r0c1f2f/3x0b3f|0', 'BTN', BLINDS)];
    expect(read(stab, 'postflop', 'stab', 'IP')).toBe('1/1');
    expect(read(stab, 'postflop', 'donk')).toBe('0/0');
  });

  it('counts the reactions to a c-bet', () => {
    const h = [hand('3f2r1f0c/0x2b0c/0x2b0f|2', 'BB', ['SB', 'BTN', 'CO'])];
    expect(read(h, 'postflop', 'foldCbetSrp', 'Flop')).toBe('0/1');
    expect(read(h, 'postflop', 'foldCbetSrp', 'Turn')).toBe('1/1');
    expect(read(h, 'postflop', 'foldAfterCall')).toBe('1/1');
    expect(read(h, 'postflop', 'checkRaise')).toBe('0/2');
    expect(read(h, 'postflop', 'float')).toBe('0/0');
  });

  it('counts the reactions of the aggressor to a stab and to a donk', () => {
    const stabbed = [hand('0r3c1f2f/0x3b0f|3', 'CO', ['SB', 'BB', 'BTN'])];
    expect(read(stabbed, 'postflop', 'foldStab')).toBe('1/1');
    expect(read(stabbed, 'postflop', 'raiseStab')).toBe('0/1');
    expect(read([hand('3f0r1f2c/2b0f|2', 'BTN', BLINDS)], 'postflop', 'foldProbe')).toBe('1/1');
  });
});

describe('comparison with the opponents', () => {
  const field = (pct: number) => Array.from({ length: 40 }, () => ({ done: pct, total: 100 }));

  it('removes the luck of small samples from the spread', () => {
    // 50 % players seen twice: 0, 1 or 2 times out of 2, without any real difference between them.
    const lucky = Array.from({ length: 400 }, (_, i) => ({ done: [0, 1, 1, 2][i % 4], total: 2 }));
    expect(fieldSpread(lucky)!.deviation).toBeLessThan(0.05);
    expect(fieldSpread([...field(20), ...field(40)])!.deviation).toBeCloseTo(0.1, 1);
    expect(fieldSpread(field(20).slice(0, 3))).toBeNull();
  });

  it('places the hero under or over them', () => {
    // 40 opponents opening from the cut-off half of the time; the hero never does from there.
    const met = Array.from({ length: 400 }, (_, i) =>
      hand(i % 2 ? '1r0f2f3f|1' : '1f0f2c3x/2x3x|2', 'BTN', ['CO', 'SB', 'BB'], {
        opponents: [{ name: `P${Math.floor(i / 10)}`, position: 'CO', net: 0 }, { name: 'S', position: 'SB', net: 0 }, { name: 'B', position: 'BB', net: 0 }],
      }),
    );
    const mine = Array.from({ length: 30 }, () => hand('0f1f2r3f|2', 'CO', ['BTN', 'SB', 'BB']));
    const cells = buildGrid('preflop', tallyHero(mine), tallyField(met))[1].rows[0].cells;
    const cutoff = cells[GRID_COLUMNS.preflop.indexOf('CO')];
    expect(cutoff).toMatchObject({ done: 0, total: 30, level: -2 });
    expect(cutoff.range![0]).toBeLessThan(50);
    expect(cutoff.range![1]).toBeGreaterThan(50);
  });
});

it('records the line of a parsed hand', () => {
  const text = `Winamax Poker - CashGame - HandId: #1-1-1 - Holdem no limit (0.01€/0.02€) - 2026/09/30 18:00:00 UTC
Table: 'Nice 30' 5-max (real money) Seat #3 is the button
Seat 1: Zud (1.40€)
Seat 2: Max (1.94€)
Seat 3: Big Fish (2€)
Seat 4: Jedi (2.10€)
Seat 5: Oce (2€)
*** ANTE/BLINDS ***
Jedi posts small blind 0.01€
Oce posts big blind 0.02€
Dealt to Max [Qc Qs]
*** PRE-FLOP ***
Zud folds
Max raises 0.04€ to 0.06€
Big Fish folds
Jedi folds
Oce calls 0.04€
*** FLOP *** [8h 3c 2d]
Oce checks
Max bets 0.08€
Oce folds
Max collected 0.21€ from pot
*** SUMMARY ***
Total pot 0.21€ | No rake
`;
  const [h] = parseWinamaxFile(text, 'f').hands;
  expect(h.line).toBe('1f0r2f3f4c/4x0b4f|0');
  expect(isSixMax(h)).toBe(true);
});

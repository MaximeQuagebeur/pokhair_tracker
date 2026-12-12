import { describe, expect, it } from 'vitest';
import { sanitizeRangeLibraryRecord } from '../../annotations';
import {
  allRangeEntries,
  categoryValues,
  paintRangeCells,
  parseRangeLibraryFile,
  parseRangeText,
  rangeCombos,
  rangeComposition,
  rangeLabel,
  rangeToText,
  replaceCategoryFromText,
  sanitizeRangeLibrary,
} from '../engine';
import { DEFAULT_RANGE_LIBRARY, type RangeData } from '../types';

const empty = (): RangeData => ({ f: {}, b: {} });

describe('range engine', () => {
  it('labels and weights the 13x13 grid like poker combo charts', () => {
    expect(rangeLabel(0)).toBe('AA');
    expect(rangeLabel(1)).toBe('AKs');
    expect(rangeLabel(13)).toBe('AKo');
    expect(rangeCombos(0)).toBe(6);
    expect(rangeCombos(1)).toBe(4);
    expect(rangeCombos(13)).toBe(12);
  });

  it('parses poker notation, plus ranges and frequencies', () => {
    const parsed = parseRangeText('QQ+, AKs, A5s-A2s, KQo:50, K2');
    expect(parsed.invalid).toEqual([]);
    expect(parsed.values[1]).toBe(1); // AKs
    expect(parsed.values[13]).toBe(0); // AKo was not requested
    expect(parsed.values[9]).toBe(1); // A5s
    expect(parsed.values[12]).toBe(1); // A2s
    expect(parsed.values[2 * 13 + 2]).toBe(1); // QQ
    expect(parsed.values[0]).toBe(1); // AA from QQ+
    const kqOffsuit = 2 * 13 + 1;
    expect(parsed.values[kqOffsuit]).toBe(0.5);
  });

  it('round-trips compact notation per category', () => {
    const first = parseRangeText('QQ+, AQs+, K9s-K7s, 88-66, AKo:75').values;
    const text = rangeToText(first);
    const second = parseRangeText(text).values;
    expect(second).toEqual(first);
  });

  it('paints fills while scaling other categories to the remaining frequency', () => {
    const data = empty();
    paintRangeCells(data, [1], { mode: 'fill', cat: 'raise', frequency: 50 });
    paintRangeCells(data, [1], { mode: 'fill', cat: 'call', frequency: 70 });
    expect(data.f[1]).toEqual({ call: 0.7, raise: 0.3 });
    paintRangeCells(data, [1], { mode: 'frame', cat: 'fold', frequency: 100 });
    expect(data.b[1]).toBe('fold');
    paintRangeCells(data, [1], { mode: 'fill', cat: '_gum', frequency: 100 });
    expect(data.f[1]).toBeUndefined();
  });

  it('never exceeds 100 % when rounded categories are scaled', () => {
    const data: RangeData = { f: { 0: { raise: 0.01, call: 0.01 } }, b: {} };
    paintRangeCells(data, [0], { mode: 'fill', cat: 'fold', frequency: 5 });
    expect(Object.values(data.f[0]).reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(1);
  });

  it('replaces one category from text and leaves the other category values', () => {
    const data = { f: { 0: { raise: 1, call: 0.4 }, 1: { call: 0.7 } }, b: {} };
    replaceCategoryFromText(data, 'call', parseRangeText('AKs:50').values);
    expect(data.f[0]).toEqual({ raise: 1 });
    expect(data.f[1]).toEqual({ call: 0.5 });
    expect(categoryValues(data, 'call')[1]).toBe(0.5);
  });

  it('computes weighted composition and frames', () => {
    const data = { f: { 0: { raise: 1 }, 1: { raise: 0.5 } }, b: { 13: 'call' } };
    const composition = rangeComposition(data);
    expect(composition.byCategory.raise).toBe(8);
    expect(composition.frames.call).toEqual({ cells: 1, combos: 12 });
  });

  it('imports legacy Labo/Replayer range arrays', () => {
    const raise = new Array(169).fill(0);
    const call = new Array(169).fill(0);
    raise[0] = 1;
    call[1] = 0.5;
    const imported = parseRangeLibraryFile(JSON.stringify({ 'labo:ranges': { 'open:BTN': { raise, call } } }));
    expect(imported?.library.tree[0]).toMatchObject({ name: 'Ranges importées', t: 'd' });
    const root = imported?.library.tree[0];
    const family = root?.t === 'd' ? root.kids[0] : null;
    const rangeId = family?.t === 'd' ? family.kids[0].id : '';
    expect(imported?.library.data[rangeId].f[0]).toEqual({ raise: 1 });
    expect(imported?.library.data[rangeId].f[1]).toEqual({ call: 0.5, fold: 0.5 });
  });

  it('rejects reserved prototype keys in imported libraries', () => {
    const library = structuredClone(DEFAULT_RANGE_LIBRARY) as any;
    library.tree.push({ id: '__proto__', t: 'r', name: 'Bad' });
    library.cats.push({ id: 'constructor', name: 'Bad category', color: '#ffffff' });
    const clean = sanitizeRangeLibrary(library)!;
    expect(clean.tree).toHaveLength(0);
    expect(clean.cats.some((category) => category.id === 'constructor')).toBe(false);
  });

  it('migrates cold3bet as a fallback without replacing an explicit 4bet', () => {
    const cold = new Array(169).fill(0);
    const explicit = new Array(169).fill(0);
    cold[0] = 0.5;
    explicit[1] = 1;
    const imported = parseRangeLibraryFile(JSON.stringify({
      'labo:ranges': {
        'cold3bet:CO': { raise: cold, call: [] },
        '4bet:CO:*': { raise: explicit, call: [] },
      },
    }));
    const ranges = imported ? allRangeEntries(imported.library.tree) : [];
    expect(ranges).toHaveLength(1);
    expect(ranges[0].name).toContain('4bet CO');
    expect(imported?.library.data[ranges[0].id].f[1]?.raise).toBe(1);
  });

  it('sanitizes a cloud range-library record', () => {
    const library = structuredClone(DEFAULT_RANGE_LIBRARY);
    library.tree.push({ id: 'r1', t: 'r', name: 'Open BTN' });
    expect(sanitizeRangeLibraryRecord({ id: 'main', library, updatedAt: 123 })).toEqual({ id: 'main', library: { ...library, data: { r1: { f: {}, b: {} } } }, updatedAt: 123 });
    expect(sanitizeRangeLibraryRecord({ id: 'other', library, updatedAt: 123 })).toBeNull();
    expect(sanitizeRangeLibraryRecord({ id: 'main', library, updatedAt: 0 })).toBeNull();
  });

  it('imports and sanitizes raw JSON and the attached HTML wrapper', () => {
    const library = structuredClone(DEFAULT_RANGE_LIBRARY);
    library.tree.push({ id: 'r1', t: 'r', name: 'Open BTN' });
    library.data.r1 = { f: { 0: { raise: 1 } }, b: {} };
    expect(sanitizeRangeLibrary(library)?.data.r1.f[0].raise).toBe(1);
    expect(parseRangeLibraryFile(JSON.stringify(library))?.library.tree).toHaveLength(1);
    const html = `<script id="lib-data" type="application/json">${JSON.stringify({ savedAt: 123, lib: library })}</script>`;
    expect(parseRangeLibraryFile(html)).toMatchObject({ savedAt: 123 });
  });
});

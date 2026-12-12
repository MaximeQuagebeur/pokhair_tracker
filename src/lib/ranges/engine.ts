import {
  BASE_CATEGORIES,
  EMPTY_RANGE,
  RANGE_CELLS,
  RANGE_RANKS,
  type RangeBrush,
  type RangeCategory,
  type RangeData,
  type RangeEntry,
  type RangeFolder,
  type RangeLibrary,
  type RangeNode,
} from './types';

export const cloneRange = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const newRangeId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 12);

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const isSafeKey = (value: string) => value.length > 0 && value.length <= 80 && !UNSAFE_KEYS.has(value);


export function rangeLabel(index: number) {
  const row = Math.floor(index / 13);
  const col = index % 13;
  if (row === col) return RANGE_RANKS[row] + RANGE_RANKS[row];
  return row < col ? RANGE_RANKS[row] + RANGE_RANKS[col] + 's' : RANGE_RANKS[col] + RANGE_RANKS[row] + 'o';
}

export function rangeCombos(index: number) {
  const row = Math.floor(index / 13);
  const col = index % 13;
  return row === col ? 6 : row < col ? 4 : 12;
}

export function findRangeNode(root: RangeNode[], id: string | null | undefined): { node: RangeNode; parent: RangeFolder | null; list: RangeNode[] } | null {
  if (!id) return null;
  const visit = (list: RangeNode[], parent: RangeFolder | null): ReturnType<typeof findRangeNode> => {
    for (const node of list) {
      if (node.id === id) return { node, parent, list };
      if (node.t === 'd') {
        const found = visit(node.kids, node);
        if (found) return found;
      }
    }
    return null;
  };
  return visit(root, null);
}

export function walkRangeNodes(root: RangeNode[], visit: (node: RangeNode, parent: RangeFolder | null, depth: number) => void) {
  const walk = (nodes: RangeNode[], parent: RangeFolder | null, depth: number) => {
    for (const node of nodes) {
      visit(node, parent, depth);
      if (node.t === 'd') walk(node.kids, node, depth + 1);
    }
  };
  walk(root, null, 0);
}

export function rangePath(root: RangeNode[], id: string) {
  const parts: string[] = [];
  let found = findRangeNode(root, id);
  while (found?.parent) {
    parts.unshift(found.parent.name);
    found = findRangeNode(root, found.parent.id);
  }
  return parts;
}

export function allRangeEntries(root: RangeNode[]) {
  const result: RangeEntry[] = [];
  walkRangeNodes(root, (node) => node.t === 'r' && result.push(node));
  return result;
}

export function isFolderInside(root: RangeNode[], movingId: string, folderId: string) {
  let current = findRangeNode(root, folderId);
  while (current) {
    if (current.node.id === movingId) return true;
    current = current.parent ? findRangeNode(root, current.parent.id) : null;
  }
  return false;
}

export function dataOf(library: RangeLibrary, id: string | null): RangeData | null {
  if (!id || !isSafeKey(id)) return null;
  if (!Object.hasOwn(library.data, id)) library.data[id] = { f: {}, b: {} };
  return library.data[id];
}

export function hasRangeData(data: RangeData | null | undefined) {
  return !!data && (Object.keys(data.f).length > 0 || Object.keys(data.b).length > 0);
}

export function tidyRangeData(library: RangeLibrary, id: string) {
  if (library.data[id] && !hasRangeData(library.data[id])) delete library.data[id];
}

export function paintRangeFill(data: RangeData, index: number, categoryId: string, frequency: number, erase = false) {
  if (erase) {
    delete data.f[index];
    return;
  }
  const next = { ...(data.f[index] ?? {}), [categoryId]: Math.max(0, Math.min(1, frequency)) };
  const otherIds = Object.keys(next).filter((id) => id !== categoryId);
  const othersSum = otherIds.reduce((sum, id) => sum + next[id], 0);
  const room = Math.max(0, 1 - next[categoryId]);
  if (othersSum > room + 1e-9) {
    // Largest-remainder allocation in hundredths: no sum can exceed the room after rounding.
    const roomCents = Math.floor(room * 100 + 1e-8);
    const raw = otherIds.map((id) => ({ id, value: (next[id] * room) / othersSum * 100 }));
    const allocated = new Map(raw.map(({ id, value }) => [id, Math.floor(value + 1e-9)]));
    let left = roomCents - [...allocated.values()].reduce((sum, value) => sum + value, 0);
    raw.sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)));
    for (const item of raw) {
      if (left <= 0) break;
      allocated.set(item.id, (allocated.get(item.id) ?? 0) + 1);
      left--;
    }
    for (const id of otherIds) next[id] = (allocated.get(id) ?? 0) / 100;
  }
  for (const id of Object.keys(next)) if (!(next[id] > 0.004)) delete next[id];
  if (Object.keys(next).length) data.f[index] = next;
  else delete data.f[index];
}

export function paintRangeFrame(data: RangeData, index: number, categoryId: string, erase = false) {
  if (erase || categoryId === '_gum') delete data.b[index];
  else data.b[index] = categoryId;
}

export function paintRangeCells(data: RangeData, cells: readonly number[], brush: RangeBrush, erase = false) {
  const gum = brush.cat === '_gum';
  for (const index of cells) {
    if (brush.mode === 'frame') paintRangeFrame(data, index, brush.cat, erase || gum);
    else paintRangeFill(data, index, brush.cat, brush.frequency / 100, erase || gum);
  }
}

export interface ParsedRangeText {
  values: number[];
  invalid: string[];
}

const handIndex = (first: string, second: string, suited: 's' | 'o' | '') => {
  const x = RANGE_RANKS.indexOf(first);
  const y = RANGE_RANKS.indexOf(second);
  if (x < 0 || y < 0) return -1;
  if (x === y) return x * 13 + x;
  const high = Math.min(x, y);
  const low = Math.max(x, y);
  return suited === 's' ? high * 13 + low : low * 13 + high;
};

/** Parses QQ+, AKs, A5s-A2s, KQo:50 and comma/space separated combinations. */
export function parseRangeText(text: string): ParsedRangeText {
  const values = new Array<number>(RANGE_CELLS).fill(0);
  const invalid: string[] = [];
  for (let token of String(text).split(/[,;\s]+/).filter(Boolean)) {
    const original = token;
    let frequency = 1;
    const suffix = token.match(/^(.+?):(\d+(?:[.,]\d+)?)%?$/);
    if (suffix) {
      token = suffix[1];
      frequency = Math.max(0, Math.min(1, Number.parseFloat(suffix[2].replace(',', '.')) / 100));
    }
    token = token.replace(/10/g, 'T').toUpperCase().replace(/S(?=$|[-+])/g, 's').replace(/O(?=$|[-+])/g, 'o');
    const set = (first: string, second: string, type?: 's' | 'o' | '') => {
      for (const t of first === second ? [''] : type ? [type] : (['s', 'o'] as const)) {
        const index = handIndex(first, second, t as 's' | 'o' | '');
        if (index >= 0) values[index] = frequency;
      }
    };
    let match: RegExpMatchArray | null;
    if ((match = token.match(/^([AKQJT2-9])\1\+$/))) {
      for (let rank = RANGE_RANKS.indexOf(match[1]); rank >= 0; rank--) set(RANGE_RANKS[rank], RANGE_RANKS[rank]);
    } else if ((match = token.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)\+$/)) && match[1] !== match[2]) {
      const a = RANGE_RANKS.indexOf(match[1]);
      const b = RANGE_RANKS.indexOf(match[2]);
      for (let rank = Math.max(a, b); rank > Math.min(a, b); rank--) set(RANGE_RANKS[Math.min(a, b)], RANGE_RANKS[rank], match[3] as 's' | 'o' | '');
    } else if ((match = token.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)-([AKQJT2-9])([AKQJT2-9])([so]?)$/))) {
      if (match[1] === match[2] && match[4] === match[5]) {
        const a = RANGE_RANKS.indexOf(match[1]);
        const b = RANGE_RANKS.indexOf(match[4]);
        for (let rank = Math.min(a, b); rank <= Math.max(a, b); rank++) set(RANGE_RANKS[rank], RANGE_RANKS[rank]);
      } else if (match[1] === match[4]) {
        const a = RANGE_RANKS.indexOf(match[2]);
        const b = RANGE_RANKS.indexOf(match[5]);
        for (let rank = Math.min(a, b); rank <= Math.max(a, b); rank++) set(match[1], RANGE_RANKS[rank], (match[3] || match[6]) as 's' | 'o' | '');
      } else invalid.push(original);
    } else if ((match = token.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)$/))) {
      set(match[1], match[2], match[3] as 's' | 'o' | '');
    } else invalid.push(original);
  }
  return { values, invalid };
}

export function rangeToText(values: readonly number[]) {
  const out: string[] = [];
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const frequencyText = (value: number) => (value >= 0.995 ? '' : `:${Math.round(value * 100)}`);
  for (let start = 0; start < 13; ) {
    const value = values[start * 13 + start] || 0;
    if (value <= 0) {
      start++;
      continue;
    }
    let end = start;
    while (end + 1 < 13 && same(values[(end + 1) * 13 + end + 1] || 0, value)) end++;
    const token = start === 0
      ? end === 0 ? 'AA' : `${RANGE_RANKS[end]}${RANGE_RANKS[end]}+`
      : start === end ? `${RANGE_RANKS[start]}${RANGE_RANKS[start]}` : `${RANGE_RANKS[start]}${RANGE_RANKS[start]}-${RANGE_RANKS[end]}${RANGE_RANKS[end]}`;
    out.push(token + frequencyText(value));
    start = end + 1;
  }
  for (const type of ['s', 'o'] as const) {
    for (let a = 0; a < 12; a++) {
      const at = (b: number) => values[type === 's' ? a * 13 + b : b * 13 + a] || 0;
      for (let b = a + 1; b < 13; ) {
        const value = at(b);
        if (value <= 0) {
          b++;
          continue;
        }
        let end = b;
        while (end + 1 < 13 && same(at(end + 1), value)) end++;
        const high = RANGE_RANKS[a];
        const token = b === a + 1 && end > b
          ? `${high}${RANGE_RANKS[end]}${type}+`
          : b === end ? `${high}${RANGE_RANKS[b]}${type}` : `${high}${RANGE_RANKS[b]}${type}-${high}${RANGE_RANKS[end]}${type}`;
        out.push(token + frequencyText(value));
        b = end + 1;
      }
    }
  }
  return out.join(', ');
}

export function categoryValues(data: RangeData | null, categoryId: string) {
  const values = new Array<number>(RANGE_CELLS).fill(0);
  if (!data) return values;
  for (const [index, fill] of Object.entries(data.f)) values[Number(index)] = fill[categoryId] ?? 0;
  return values;
}

export function replaceCategoryFromText(data: RangeData, categoryId: string, values: readonly number[]) {
  for (const index of Object.keys(data.f)) {
    const cell = data.f[Number(index)];
    delete cell[categoryId];
    if (!Object.keys(cell).length) delete data.f[Number(index)];
  }
  for (let index = 0; index < values.length; index++) if (values[index] > 0) paintRangeFill(data, index, categoryId, values[index]);
}

export interface RangeComposition {
  byCategory: Record<string, number>;
  frames: Record<string, { cells: number; combos: number }>;
  totalCombos: number;
}

export function rangeComposition(data: RangeData | null): RangeComposition {
  const byCategory: Record<string, number> = {};
  const frames: RangeComposition['frames'] = {};
  if (!data) return { byCategory, frames, totalCombos: 1326 };
  for (let index = 0; index < RANGE_CELLS; index++) {
    for (const [categoryId, value] of Object.entries(data.f[index] ?? {})) {
      byCategory[categoryId] = (byCategory[categoryId] ?? 0) + value * rangeCombos(index);
    }
    const frameId = data.b[index];
    if (frameId) {
      const frame = (frames[frameId] ??= { cells: 0, combos: 0 });
      frame.cells++;
      frame.combos += rangeCombos(index);
    }
  }
  return { byCategory, frames, totalCombos: 1326 };
}

export function createRangeNode(type: 'd' | 'r', name: string, id = newRangeId()): RangeNode {
  return type === 'd' ? { id, t: 'd', name, open: true, kids: [] } : { id, t: 'r', name };
}

export function moveRangeNode(root: RangeNode[], id: string, folderId: string | null, beforeId?: string) {
  if (id === folderId || (folderId && isFolderInside(root, id, folderId))) return false;
  const source = findRangeNode(root, id);
  const target = folderId ? findRangeNode(root, folderId) : null;
  if (!source || (folderId && target?.node.t !== 'd')) return false;
  source.list.splice(source.list.indexOf(source.node), 1);
  const list = target?.node.t === 'd' ? target.node.kids : root;
  const before = beforeId ? list.findIndex((node) => node.id === beforeId) : -1;
  if (before >= 0) list.splice(before, 0, source.node);
  else list.push(source.node);
  if (target?.node.t === 'd') target.node.open = true;
  return true;
}

export function deleteRangeNode(library: RangeLibrary, id: string) {
  const found = findRangeNode(library.tree, id);
  if (!found) return [];
  const removed: string[] = [];
  const collect = (node: RangeNode) => {
    if (node.t === 'r') removed.push(node.id);
    else node.kids.forEach(collect);
  };
  collect(found.node);
  found.list.splice(found.list.indexOf(found.node), 1);
  removed.forEach((rangeId) => delete library.data[rangeId]);
  return removed;
}

export function deleteRangeCategory(library: RangeLibrary, categoryId: string) {
  library.cats = library.cats.filter((category) => category.id !== categoryId);
  for (const data of Object.values(library.data)) {
    for (const cell of Object.values(data.f)) {
      delete cell[categoryId];
    }
    for (const index of Object.keys(data.f)) {
      if (!Object.keys(data.f[Number(index)]).length) delete data.f[Number(index)];
    }
    for (const [index, frameId] of Object.entries(data.b)) if (frameId === categoryId) delete data.b[Number(index)];
  }
  return library.cats[0]?.id ?? '_gum';
}

export function countRanges(root: RangeNode[]) {
  let folders = 0;
  let ranges = 0;
  walkRangeNodes(root, (node) => (node.t === 'd' ? folders++ : ranges++));
  return { folders, ranges };
}

export function folderCount(node: RangeFolder) {
  let count = 0;
  walkRangeNodes(node.kids, (child) => child.t === 'r' && count++);
  return count;
}

export function rectangleCells(anchor: number, target: number) {
  const result: number[] = [];
  const r1 = Math.floor(anchor / 13);
  const c1 = anchor % 13;
  const r2 = Math.floor(target / 13);
  const c2 = target % 13;
  for (let row = Math.min(r1, r2); row <= Math.max(r1, r2); row++) {
    for (let col = Math.min(c1, c2); col <= Math.max(c1, c2); col++) result.push(row * 13 + col);
  }
  return result;
}

export function sanitizeRangeLibrary(input: unknown): RangeLibrary | null {
  if (!input || typeof input !== 'object') return null;
  const candidate = input as Partial<RangeLibrary>;
  if (!Array.isArray(candidate.tree) || !candidate.data || typeof candidate.data !== 'object') return null;
  const categories: RangeCategory[] = Array.isArray(candidate.cats) && candidate.cats.length
    ? candidate.cats.flatMap((c) => {
        if (!c || typeof c.id !== 'string' || !isSafeKey(c.id) || typeof c.name !== 'string' || typeof c.color !== 'string') return [];
        return [{ id: c.id.slice(0, 64), name: c.name.slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#5b6472' }];
      })
    : BASE_CATEGORIES.map((c) => ({ ...c }));
  const categoryIds = new Set(categories.map((c) => c.id));
  const sanitizeNode = (raw: unknown, names = new Set<string>(), depth = 0): RangeNode | null => {
    if (!raw || typeof raw !== 'object' || depth > 20) return null;
    const node = raw as Partial<RangeNode>;
    if (typeof node.id !== 'string' || !isSafeKey(node.id) || typeof node.name !== 'string' || names.has(node.id)) return null;
    names.add(node.id);
    if (node.t === 'r') return { id: node.id.slice(0, 80), t: 'r', name: node.name.slice(0, 80), ...(node.color ? { color: String(node.color) } : {}) };
    if (node.t !== 'd' || !Array.isArray(node.kids)) return null;
    return {
      id: node.id.slice(0, 80),
      t: 'd',
      name: node.name.slice(0, 80),
      open: node.open !== false,
      ...(node.color ? { color: String(node.color) } : {}),
      kids: node.kids.flatMap((child) => {
        const clean = sanitizeNode(child, names, depth + 1);
        return clean ? [clean] : [];
      }),
    };
  };
  const ids = new Set<string>();
  const tree = candidate.tree.flatMap((node) => {
    const clean = sanitizeNode(node, ids);
    return clean ? [clean] : [];
  });
  const validRangeIds = new Set(allRangeEntries(tree).map((node) => node.id));
  const data: Record<string, RangeData> = {};
  for (const [id, raw] of Object.entries(candidate.data)) {
    if (!validRangeIds.has(id) || !raw || typeof raw !== 'object') continue;
    const rawData = raw as Partial<RangeData>;
    const f: RangeData['f'] = {};
    const b: RangeData['b'] = {};
    if (rawData.f && typeof rawData.f === 'object') {
      for (const [key, fill] of Object.entries(rawData.f)) {
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= RANGE_CELLS || !fill || typeof fill !== 'object') continue;
        const clean: Record<string, number> = {};
        let sum = 0;
        for (const [cat, value] of Object.entries(fill)) {
          if (!isSafeKey(cat) || !categoryIds.has(cat) || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
          const allowed = Math.min(value, Math.max(0, 1 - sum));
          if (allowed > 0.004) {
            clean[cat] = allowed;
            sum += allowed;
          }
        }
        if (sum > 0.004) f[index] = clean;
      }
    }
    if (rawData.b && typeof rawData.b === 'object') {
      for (const [key, frame] of Object.entries(rawData.b)) {
        const index = Number(key);
        if (Number.isInteger(index) && index >= 0 && index < RANGE_CELLS && typeof frame === 'string' && categoryIds.has(frame)) b[index] = frame;
      }
    }
    data[id] = { f, b };
  }
  for (const id of validRangeIds) if (!Object.hasOwn(data, id)) data[id] = { ...EMPTY_RANGE, f: {}, b: {} };
  return { v: 1, cats: categories, tree, data };
}


const LEGACY_POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const LEGACY_SPOTS = {
  open: { label: 'Open', heroes: LEGACY_POSITIONS.slice(0, 5) },
  iso: { label: 'Iso', heroes: LEGACY_POSITIONS.slice(1) },
  '3bet': { label: '3bet', heroes: LEGACY_POSITIONS.slice(1) },
  '4bet': { label: '4bet', heroes: LEGACY_POSITIONS },
  '5bet': { label: '5bet', heroes: LEGACY_POSITIONS },
  squeeze: { label: 'Squeeze', heroes: LEGACY_POSITIONS.slice(2) },
} as const;

type LegacySpot = keyof typeof LEGACY_SPOTS;

function parseLegacyKey(key: string) {
  const [family, hero, villain] = key.split(':');
  const spot = LEGACY_SPOTS[family as LegacySpot];
  if (!spot || !spot.heroes.includes(hero as never)) return null;
  return { family: family as LegacySpot, hero, villain: villain ?? '*' };
}

function migrateLegacyKey(key: string) {
  const parts = key.split(':');
  const family = parts[0];
  if (LEGACY_SPOTS[family as LegacySpot]) return family === 'iso' && parts.length === 2 ? `${key}:*` : key;
  if (family === 'bvb') return 'iso:BB:SB';
  if (family === 'vsopen') return `3bet:${parts[1]}:${parts[2] || '*'}`;
  if (family === 'vs3bet') return `4bet:${parts[1]}:${parts[2] || '*'}`;
  if (family === 'vs4bet') return `5bet:${parts[1]}:${parts[2] || '*'}`;
  if (family === 'cold3bet') return `4bet:${parts[1]}:*`;
  return null;
}

/** Converts the old `labo:ranges` map (raise/call arrays) to the current folder/range library. */
export function legacyRangesToLibrary(value: unknown): RangeLibrary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const categories = BASE_CATEGORIES.map((category) => ({ ...category }));
  const root: RangeFolder = { id: newRangeId(), t: 'd', name: 'Ranges importées', open: true, kids: [] };
  const folders = new Map<string, RangeFolder>();
  const data: Record<string, RangeData> = {};
  const entries = Object.entries(value);
  const explicitKeys = new Set(entries.map(([key]) => migrateLegacyKey(key)).filter((key): key is string => !!key));
  for (const [oldKey, raw] of entries) {
    const key = migrateLegacyKey(oldKey);
    // Like the attached HTML: `cold3bet` is only a fallback, never an override of an explicit 4bet entry.
    if (oldKey.startsWith('cold3bet:') && key && explicitKeys.has(key) && entries.some(([other]) => other === key)) continue;
    const spot = key ? parseLegacyKey(key) : null;
    if (!spot || !raw || typeof raw !== 'object') continue;
    const record = raw as { raise?: unknown; call?: unknown };
    if (!Array.isArray(record.raise) && !Array.isArray(record.call)) continue;
    const rangeId = newRangeId();
    const rangeData: RangeData = { f: {}, b: {} };
    let used = false;
    for (let index = 0; index < RANGE_CELLS; index++) {
      const raise = Number(Array.isArray(record.raise) ? record.raise[index] ?? 0 : 0);
      const call = Number(Array.isArray(record.call) ? record.call[index] ?? 0 : 0);
      const normalizedRaise = Number.isFinite(raise) && raise > 0.004 ? Math.min(1, raise) : 0;
      const normalizedCall = Number.isFinite(call) && call > 0.004 ? Math.min(1, call) : 0;
      const room = Math.max(0, 1 - normalizedRaise);
      const scaledCall = Math.min(normalizedCall, room);
      const fold = Math.max(0, 1 - normalizedRaise - scaledCall);
      const fill: Record<string, number> = {};
      if (normalizedRaise) fill.raise = normalizedRaise;
      if (scaledCall) fill.call = scaledCall;
      if (fold > 0.004 && (normalizedRaise || scaledCall)) fill.fold = fold;
      if (Object.keys(fill).length) {
        rangeData.f[index] = fill;
        used = true;
      }
    }
    if (!used) continue;
    let folder = folders.get(spot.family);
    if (!folder) {
      folder = { id: newRangeId(), t: 'd', name: LEGACY_SPOTS[spot.family].label, open: false, kids: [] };
      folders.set(spot.family, folder);
      root.kids.push(folder);
    }
    const title = spot.family === 'open'
      ? `Open ${spot.hero}`
      : `${LEGACY_SPOTS[spot.family].label} ${spot.hero}${spot.villain !== '*' ? ` contre ${spot.villain}` : ''}`;
    folder.kids.push({ id: rangeId, t: 'r', name: title });
    data[rangeId] = rangeData;
  }
  if (!root.kids.length) return null;
  return { v: 1, cats: categories, tree: [root], data };
}

export interface ImportedRanges {
  library: RangeLibrary;
  savedAt?: number;
}

/** Accepts this app's JSON, RANGES.html embedded data, or the attached HTML's HUB export formats. */
export function parseRangeLibraryFile(text: string): ImportedRanges | null {
  const embedded = /<script id="lib-data" type="application\/json">([\s\S]*?)<\/script>/.exec(text);
  const raw = JSON.parse(embedded ? embedded[1] : text) as unknown;
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const kv = root.kv && typeof root.kv === 'object' ? (root.kv as Record<string, unknown>) : root;
  const candidate = root.library ?? root.lib ?? kv['ranges:lib'] ?? root;
  const legacy = kv['labo:ranges'] ?? root.ranges;
  const library = sanitizeRangeLibrary(candidate) ?? legacyRangesToLibrary(legacy);
  if (!library) return null;
  const stamp = root.savedAt ?? root.exportedAt;
  return { library, savedAt: typeof stamp === 'number' ? stamp : typeof stamp === 'string' ? Date.parse(stamp) : undefined };
}

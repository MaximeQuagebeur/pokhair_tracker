import { CELL_COMBOS, CELLS, classify, COMBOS, DRAWS, MADE_HANDS, NO_DRAW, type Weights } from './engine';

/** Breakdown of a range by kind of hand, used both to read it and to filter it. */
export interface ComboGroup {
  key: string;
  label: string;
  color: string;
  ids: number[];
  children: ComboGroup[];
}

const MADE_COLORS = ['#d946a6', '#a32626', '#c83c3c', '#d96a2b', '#c99a1e', '#86a83a', '#2f9457', '#1f93a8', '#2f66c9', '#7d55c7', '#a06a3c', '#b57bc4', '#7d8894', '#4b5563'];
const PAIR_COLOR = '#b8322b';
const OFFSUIT_COLOR = '#8b35a6';
const SUITED_COLOR = '#2a5fc0';

type CellTest = (high: number, low: number) => boolean;
const PAIRS: [string, CellTest][] = [
  ['Hautes (AA–JJ)', (h) => h >= 9],
  ['Moyennes (TT–77)', (h) => h >= 5 && h <= 8],
  ['Petites (66–22)', (h) => h <= 4],
];
const UNPAIRED: [string, CellTest][] = [
  ['Broadways', (_, l) => l >= 8],
  ['Ax', (h, l) => h === 12 && l < 8],
  ['Connecteurs', (h, l) => h < 12 && l < 8 && h - l === 1],
  ['1-gappers', (h, l) => h < 12 && l < 8 && h - l === 2],
  ['2-gappers', (h, l) => h < 12 && l < 8 && h - l === 3],
  ['Autres', (h, l) => h < 12 && l < 8 && h - l > 3],
];

function cellGroup(key: string, label: string, color: string, inFamily: (row: number, col: number) => boolean, tests: [string, CellTest][]): ComboGroup {
  const children = tests.map(([name, test]): ComboGroup => ({ key: `${key}:${name}`, label: name, color, ids: [], children: [] }));
  for (let cell = 0; cell < CELLS; cell++) {
    const row = Math.floor(cell / 13);
    const col = cell % 13;
    if (!inFamily(row, col)) continue;
    const match = tests.findIndex(([, test]) => test(12 - Math.min(row, col), 12 - Math.max(row, col)));
    children[match].ids.push(...CELL_COMBOS[cell]);
  }
  return { key, label, color, ids: children.flatMap((child) => child.ids), children };
}

export const PREFLOP_GROUPS: readonly ComboGroup[] = [
  cellGroup('pairs', 'Paires', PAIR_COLOR, (row, col) => row === col, PAIRS),
  cellGroup('suited', 'Suited', SUITED_COLOR, (row, col) => row < col, UNPAIRED),
  cellGroup('offsuit', 'Offsuit', OFFSUIT_COLOR, (row, col) => row > col, UNPAIRED),
];

/** Made hands of the combos that reached this point, detailed by kicker and by draw. */
export function postflopGroups(reaching: Weights, board: readonly number[], comboA: ArrayLike<number>, comboB: ArrayLike<number>): ComboGroup[] {
  const groups = MADE_HANDS.map((label, made): ComboGroup & { details: Map<string, number[]>; draws: Map<number, number[]> } => ({
    key: `made:${made}`,
    label,
    color: MADE_COLORS[made],
    ids: [],
    children: [],
    details: new Map(),
    draws: new Map(),
  }));
  const add = <K>(map: Map<K, number[]>, key: K, id: number) => {
    const ids = map.get(key);
    if (ids) ids.push(id);
    else map.set(key, [id]);
  };
  for (let id = 0; id < COMBOS; id++) {
    if (!(reaching[id] > 0)) continue;
    const { made, detail, draw } = classify(comboA[id], comboB[id], board);
    groups[made].ids.push(id);
    if (detail) add(groups[made].details, detail, id);
    if (draw !== null) add(groups[made].draws, draw, id);
  }
  return groups
    .filter((group) => group.ids.length)
    .map(({ details, draws, ...group }) => {
      const child = (label: string, ids: number[]): ComboGroup => ({ key: `${group.key}:${label}`, label, color: group.color, ids, children: [] });
      group.children = [...details].map(([label, ids]) => child(label, ids));
      // A single "no draw" line would only repeat its parent.
      if ([...draws.keys()].some((draw) => draw !== NO_DRAW)) {
        group.children.push(...[...draws].sort(([a], [b]) => a - b).map(([draw, ids]) => child(DRAWS[draw], ids)));
      }
      return group;
    });
}

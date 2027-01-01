export const RANGE_RANKS = 'AKQJT98765432';
export const RANGE_CELLS = 169;

export interface RangeCategory {
  id: string;
  name: string;
  color: string;
}

export interface RangeFolder {
  id: string;
  t: 'd';
  name: string;
  open: boolean;
  color?: string;
  kids: RangeNode[];
}

export interface RangeEntry {
  id: string;
  t: 'r';
  name: string;
  color?: string;
}

export type RangeNode = RangeFolder | RangeEntry;

export interface RangeCellFill {
  [categoryId: string]: number;
}

export interface RangeData {
  /** Cell index -> category frequencies (0..1, sum <= 1). */
  f: Record<number, RangeCellFill>;
  /** Cell index -> category used as a 100% frame. */
  b: Record<number, string>;
}

export interface RangeLibrary {
  v: 1;
  cats: RangeCategory[];
  tree: RangeNode[];
  data: Record<string, RangeData>;
}

export type BrushMode = 'fill' | 'frame';
export type BrushCategory = string | '_gum';

export interface RangeBrush {
  mode: BrushMode;
  cat: BrushCategory;
  frequency: number;
}

export interface RangeUi {
  selectedId: string | null;
  folderId: string | null;
  brush: RangeBrush;
  mode: 'edit' | 'read';
}

export interface RangeLibraryRecord {
  id: 'main';
  library: RangeLibrary;
  updatedAt: number;
  /** Local edit waiting for Turso. Cloud merge clears it. */
  dirty?: 0 | 1;
}

export interface RangeUiRecord {
  id: 'main';
  value: RangeUi;
  updatedAt: number;
}

export const BASE_CATEGORIES: RangeCategory[] = [
  { id: 'raise', name: 'Raise', color: '#c0675f' },
  { id: 'call', name: 'Call', color: '#5c9a78' },
  { id: 'fold', name: 'Fold', color: '#7389a6' },
];

export const RANGE_COLORS = ['#c0675f', '#5c9a78', '#7389a6', '#d1a23a', '#8e6bb8', '#3d9db0', '#d2774a', '#b05c8a', '#6f8a3c', '#5b6472'];
export const NODE_COLORS = ['#c0675f', '#d2774a', '#d1a23a', '#5c9a78', '#3d9db0', '#7389a6', '#8e6bb8'];

export const DEFAULT_BRUSH: RangeBrush = { mode: 'fill', cat: 'raise', frequency: 100 };
export const EMPTY_RANGE: RangeData = { f: {}, b: {} };
export const DEFAULT_RANGE_UI: RangeUi = { selectedId: null, folderId: null, brush: DEFAULT_BRUSH, mode: 'edit' };
export const DEFAULT_RANGE_LIBRARY: RangeLibrary = {
  v: 1,
  cats: BASE_CATEGORIES.map((c) => ({ ...c })),
  tree: [],
  data: {},
};

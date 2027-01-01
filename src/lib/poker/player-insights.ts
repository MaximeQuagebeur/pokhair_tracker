import type { PlayerStats } from './players';

export interface FieldComparison {
  key: string;
  label: string;
  value: number;
  percentile: number;
  median: number;
  level: 'high' | 'low' | 'typical';
  sample: string;
}

const COMPARABLE_STATS = [
  ['vpip', 'VPIP'],
  ['pfr', 'PFR'],
  ['threeBet', '3-bet'],
  ['foldToThreeBet', 'Fold 3-bet'],
  ['steal', 'Steal'],
  ['foldToSteal', 'Fold steal'],
  ['cbet', 'C-bet'],
  ['foldToCbet', 'Fold c-bet'],
  ['wtsd', 'WTSD'],
  ['wsd', 'W$SD'],
] as const;

export function compareToField(stats: PlayerStats, field: PlayerStats[]): FieldComparison[] {
  return COMPARABLE_STATS.flatMap(([key, label]) => {
    const selected = stats[key];
    if (selected.pct === null || selected.total < 25) return [];
    const values = field.flatMap((candidate) => {
      const stat = candidate[key];
      return stat.pct !== null && stat.total >= 25 ? [stat.pct] : [];
    });
    if (values.length < 5) return [];
    values.sort((a, b) => a - b);
    const below = values.filter((value) => value < selected.pct!).length;
    const equal = values.filter((value) => value === selected.pct).length;
    const percentile = ((below + equal / 2) / values.length) * 100;
    const middle = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    const level: FieldComparison['level'] = percentile >= 75 ? 'high' : percentile <= 25 ? 'low' : 'typical';
    return [
      {
        key,
        label,
        value: selected.pct,
        percentile,
        median,
        level,
        sample: `${selected.count}/${selected.total}`,
      },
    ];
  }).sort((a, b) => Math.abs(b.percentile - 50) - Math.abs(a.percentile - 50));
}

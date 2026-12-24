import type { PlayerSummary, PlayerStats, Ratio } from './players';
import type { PlayerHand } from './players';
import type { Position } from './types';
import type { PlayerTag } from '../annotations';

export type PlayerProfileId = 'unknown' | 'nit' | 'tag' | 'lag' | 'regFish' | 'passiveFish' | 'aggressiveFish' | 'whale';

export interface PlayerProfile {
  id: PlayerProfileId;
  label: string;
  rule: string;
  aggressive: boolean | null;
  provisional: boolean;
  ratio: number | null;
  exploits: readonly string[];
  respect: readonly string[];
}

const PROFILES = {
  unknown: {
    label: 'Inconnu',
    exploits: [
      'Priorise une stratégie adaptée au pool tant que l’échantillon reste faible.',
      'Relève rapidement ses réactions au 3-bet, aux c-bets et aux grosses mises river.',
    ],
    respect: ['Une seule relance inhabituelle ne suffit pas à définir sa range.'],
  },
  nit: {
    label: 'Nit',
    exploits: [
      'Vole davantage ses blindes et respecte ses défenses étroites.',
      'Bluffe les boards qui manquent une range préflop très forte.',
    ],
    respect: ['3-bets, 4-bets et check-raises signalent généralement une range forte.'],
  },
  tag: {
    label: 'TAG',
    exploits: [
      'Cherche surtout les fuites individuelles visibles dans ses folds et ses c-bets.',
      'Maintiens une pression structurée quand ses stats indiquent un sur-fold.',
    ],
    respect: ['Check-raise et relance river inhabituelle.'],
  },
  lag: {
    label: 'LAG',
    exploits: [
      'Élargis légèrement le 3-bet value face à ses ouvertures larges.',
      'Bluff-catch davantage face à des petits et moyens sizings.',
    ],
    respect: ['Donk-bet et check-raise river peuvent combiner value et bluffs.'],
  },
  regFish: {
    label: 'Reg fish',
    exploits: [
      'Teste une pression multi-street, surtout quand sa fréquence de fold est élevée.',
      'Utilise des sizings un peu plus gros pour tirer parti de ses défenses passives.',
    ],
    respect: ['Grosses mises river et raise river : souvent honnêtes.'],
  },
  passiveFish: {
    label: 'Fish passif',
    exploits: [
      'Value-bet largement et vérifie les sizings qu’il accepte réellement.',
      'Réduis les bluffs qui n’ont ni équité ni fold probable.',
    ],
    respect: ['Raise river ou donk turn après un call a généralement du poids.'],
  },
  aggressiveFish: {
    label: 'Fish agressif',
    exploits: [
      'Piège ses relances avec une range value solide.',
      'Utilise le 3-bet pour le mettre en difficulté hors de position.',
    ],
    respect: ['Évite de surinterpréter une seule ligne agressive sans échantillon.'],
  },
  whale: {
    label: 'Baleine',
    exploits: [
      'Privilégie la value, y compris avec des sizings élevés.',
      'Bluffe moins et seulement avec une équité de secours.',
    ],
    respect: ['Raise river : range très forte par défaut.'],
  },
} as const satisfies Record<PlayerProfileId, Pick<PlayerProfile, 'label' | 'exploits' | 'respect'>>;

export const PROFILE_TAGS: Record<PlayerProfileId, Pick<PlayerTag, 'name' | 'color' | 'icon'>> = {
  unknown: { name: 'Inconnu', color: 'gray', icon: 'help' },
  nit: { name: 'Nit', color: 'blue', icon: 'shield' },
  tag: { name: 'TAG', color: 'red', icon: 'target' },
  lag: { name: 'LAG', color: 'purple', icon: 'zap' },
  regFish: { name: 'Reg fish', color: 'green', icon: 'eye' },
  passiveFish: { name: 'Fish passif', color: 'yellow', icon: 'ghost' },
  aggressiveFish: { name: 'Fish agressif', color: 'yellow', icon: 'skull' },
  whale: { name: 'Baleine', color: 'purple', icon: 'crown' },
};
// export const PROFILE_TAGS: Record<PlayerProfileId, Pick<PlayerTag, 'name' | 'color' | 'icon'>> = {
//   unknown: { name: 'Inconnu', color: 'gray', icon: 'help' },
//   nit: { name: 'Nit', color: 'blue', icon: 'snowflake' },
//   tag: { name: 'TAG', color: 'blue', icon: 'shield' },
//   lag: { name: 'LAG', color: 'purple', icon: 'zap' },
//   regFish: { name: 'Reg fish', color: 'green', icon: 'eye' },
//   passiveFish: { name: 'Fish passif', color: 'orange', icon: 'target' },
//   aggressiveFish: { name: 'Fish agressif', color: 'pink', icon: 'ghost' },
//   whale: { name: 'Baleine', color: 'red', icon: 'skull' },
// };

export function classifyPlayer(summary: PlayerSummary, stats: PlayerStats): PlayerProfile {
  const vpip = stats.vpip.pct;
  if (summary.hands < 25 || vpip === null) {
    return {
      id: 'unknown',
      rule: 'moins de 25 mains ou VPIP indisponible',
      aggressive: null,
      provisional: false,
      ratio: null,
      ...PROFILES.unknown,
    };
  }

  const ratio = stats.pfr.pct === null || vpip <= 0 ? 0 : (stats.pfr.pct / vpip) * 100;
  const aggressive = ratio >= 65;
  let id: PlayerProfileId;
  let rule: string;
  if (vpip < 15) {
    id = 'nit';
    rule = 'VPIP inférieur à 15 %';
  } else if (vpip < 24) {
    id = aggressive ? 'tag' : 'regFish';
    rule = aggressive ? 'VPIP 15–24 %, profil agressif' : 'VPIP 15–24 %, profil passif';
  } else if (vpip < 30) {
    id = aggressive ? 'lag' : 'regFish';
    rule = aggressive ? 'VPIP 24–30 %, profil agressif' : 'VPIP 24–30 %, profil passif';
  } else if (vpip < 40) {
    id = aggressive ? 'aggressiveFish' : 'passiveFish';
    rule = aggressive ? 'VPIP 30–40 %, profil agressif' : 'VPIP 30–40 %, profil passif';
  } else {
    id = 'whale';
    rule = 'VPIP supérieur ou égal à 40 %';
  }
  return { id, rule, aggressive, provisional: summary.hands < 100, ratio, ...PROFILES[id] };
}

export const PROFILE_TONES: Record<PlayerProfileId, string> = {
  unknown: 'border-muted-foreground/40 text-muted-foreground bg-fill-quaternary',
  nit: 'border-blue-400/50 text-blue-300 bg-blue-400/10',
  tag: 'border-red-400/50 text-red-300 bg-red-400/10',
  lag: 'border-purple-400/50 text-purple-300 bg-purple-400/10',
  regFish: 'border-emerald-400/50 text-emerald-300 bg-emerald-400/10',
  passiveFish: 'border-pink-400/50 text-pink-300 bg-pink-400/10',
  aggressiveFish: 'border-amber-400/50 text-amber-300 bg-amber-400/10',
  whale: 'border-purple-400/50 text-purple-300 bg-purple-400/10',
};
// export const PROFILE_TONES: Record<PlayerProfileId, string> = {
//   unknown: 'border-muted-foreground/40 text-muted-foreground bg-fill-quaternary',
//   nit: 'border-blue-400/50 text-blue-300 bg-blue-400/10',
//   tag: 'border-sky-400/50 text-sky-300 bg-sky-400/10',
//   lag: 'border-purple-400/50 text-purple-300 bg-purple-400/10',
//   regFish: 'border-emerald-400/50 text-emerald-300 bg-emerald-400/10',
//   passiveFish: 'border-amber-400/50 text-amber-300 bg-amber-400/10',
//   aggressiveFish: 'border-pink-400/50 text-pink-300 bg-pink-400/10',
//   whale: 'border-red-400/50 text-red-300 bg-red-400/10',
// };

const POSITION_ORDER: Position[] = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

export function positionTendencies(entries: PlayerHand[]) {
  return POSITION_ORDER.map((position) => {
    const positioned = entries.filter((entry) => entry.opponent.position === position);
    return {
      position,
      hands: positioned.length,
      vpip: ratio(positioned.filter((entry) => entry.opponent.vpip).length, positioned.length),
      pfr: ratio(positioned.filter((entry) => entry.opponent.pfr).length, positioned.length),
      limp: ratio(positioned.filter((entry) => entry.opponent.limp).length, positioned.length),
    };
  });
}

const ratio = (count: number, total: number): Ratio => ({
  count,
  total,
  pct: total ? (count / total) * 100 : null,
});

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

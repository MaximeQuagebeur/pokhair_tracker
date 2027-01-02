import { TAGGING_CONFIG, type PlayerTag, type TaggingConfig } from './player-tagging';

/** The conditions of the automatic profiles as the settings show them, and the thresholds changed by the user. */

const SECTIONS = ['confidence', 'earlyRec', 'rec', 'nit', 'regAggro', 'regPassive'] as const;
type Section = (typeof SECTIONS)[number];
export type RuleKey = { [S in Section]: `${S}.${keyof TaggingConfig[S] & string}` }[Section];
/** Only the thresholds that differ from `TAGGING_CONFIG`. */
export type RuleOverrides = Partial<Record<RuleKey, number>>;

type Unit = 'points' | 'percent' | 'ratio' | 'hands';
const LIMITS: Record<Unit, { min: number; max: number; decimals: number; suffix?: string }> = {
  points: { min: 0, max: 100, decimals: 1 },
  percent: { min: 0, max: 100, decimals: 1, suffix: '%' },
  // The engine caps the aggression factor.
  ratio: { min: 0, max: TAGGING_CONFIG.stats.maxAf, decimals: 1 },
  hands: { min: 1, max: 100_000, decimals: 0 },
};
const UNITS: Record<RuleKey, Unit> = {
  'confidence.minHands': 'hands',
  'confidence.confirmedHands': 'hands',
  'earlyRec.minHands': 'hands',
  'earlyRec.openLimpPct': 'percent',
  'rec.normVpip': 'points',
  'rec.vpipPfrGap': 'points',
  'rec.openLimpPct': 'percent',
  'rec.aggroNormPfr': 'points',
  'rec.aggroAf': 'ratio',
  'rec.aggroAfMinHands': 'hands',
  'nit.maxNormVpip': 'points',
  'nit.maxNormPfr': 'points',
  'regAggro.normVpip': 'points',
  'regAggro.normPfr': 'points',
  'regAggro.minHands': 'hands',
  'regAggro.threeBetPct': 'percent',
  'regAggro.af': 'ratio',
  'regPassive.minHands': 'hands',
  'regPassive.maxAf': 'ratio',
  'regPassive.maxThreeBetPct': 'percent',
  'regPassive.minFoldToFlopCbetPct': 'percent',
  'regPassive.provisionalGap': 'points',
};
export const RULE_KEYS = Object.keys(UNITS) as RuleKey[];
export const ruleLimits = (key: RuleKey) => LIMITS[UNITS[key]];

const read = (config: TaggingConfig, key: RuleKey) => {
  const [section, field] = key.split('.') as [Section, string];
  return (config[section] as Record<string, number>)[field];
};
export const defaultRule = (key: RuleKey) => read(TAGGING_CONFIG, key);

/** Keeps what is usable: known thresholds, within their limits, different from the default. */
export function sanitizeRules(input: unknown): RuleOverrides {
  const saved = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const out: RuleOverrides = {};
  for (const key of RULE_KEYS) {
    const value = saved[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const { min, max, decimals } = ruleLimits(key);
    const rounded = Math.round(Math.min(max, Math.max(min, value)) * 10 ** decimals) / 10 ** decimals;
    if (rounded !== defaultRule(key)) out[key] = rounded;
  }
  return out;
}

export function configWith(overrides: RuleOverrides): TaggingConfig {
  const config = structuredClone(TAGGING_CONFIG);
  for (const key of RULE_KEYS) {
    const value = overrides[key];
    if (value === undefined) continue;
    const [section, field] = key.split('.') as [Section, string];
    (config[section] as Record<string, number>)[field] = value;
  }
  return config;
}

/** A condition: text and thresholds, in reading order. */
export type RuleLine = readonly (string | { key: RuleKey })[];
export interface RuleGroup {
  intro: RuleLine;
  lines: readonly RuleLine[];
}
export interface ProfileRules {
  profile: PlayerTag;
  /** What the summary has to say before the conditions. */
  lead?: string;
  groups: readonly RuleGroup[];
}

const at = (key: RuleKey) => ({ key });
const OUT_OF_TURN: RuleLine = ['Blinde posée hors tour'];

/** In the order the engine tries them: the first profile that fits is kept. */
export const PROFILE_RULES: readonly ProfileRules[] = [
  {
    profile: 'UNKNOWN',
    groups: [
      { intro: ['Échantillon trop petit'], lines: [['Moins de', at('confidence.minHands'), 'mains, sans signe de joueur récréatif']] },
      { intro: ['Ensuite, pour tous les profils'], lines: [['Profil confirmé à partir de', at('confidence.confirmedHands'), 'mains, provisoire avant']] },
    ],
  },
  {
    profile: 'REC_AGGRO',
    lead: 'Récréatif avec ',
    groups: [
      {
        intro: ['Une condition de « Réc. passif », et au moins une de celles-ci'],
        lines: [
          ['PFR normalisé ≥', at('rec.aggroNormPfr')],
          ['AF ≥', at('rec.aggroAf'), 'dès', at('rec.aggroAfMinHands'), 'mains'],
        ],
      },
    ],
  },
  {
    profile: 'REC_PASSIVE',
    groups: [
      {
        intro: ['Au moins une de ces conditions'],
        lines: [
          ['VPIP normalisé ≥', at('rec.normVpip')],
          ['Écart VPIP − PFR ≥', at('rec.vpipPfrGap')],
          ['Open-limp ≥', at('rec.openLimpPct')],
          OUT_OF_TURN,
        ],
      },
      {
        intro: ['Ou, tant que le profil est encore « Inconnu »'],
        lines: [['Open-limp ≥', at('earlyRec.openLimpPct'), 'dès', at('earlyRec.minHands'), 'mains'], OUT_OF_TURN],
      },
    ],
  },
  {
    profile: 'NIT',
    groups: [{ intro: ['Les deux conditions'], lines: [['VPIP normalisé ≤', at('nit.maxNormVpip')], ['PFR normalisé ≤', at('nit.maxNormPfr')]] }],
  },
  {
    profile: 'REG_AGGRO',
    groups: [
      {
        intro: ['Au moins une de ces conditions'],
        lines: [
          ['VPIP normalisé ≥', at('regAggro.normVpip'), 'et PFR normalisé ≥', at('regAggro.normPfr')],
          ['3-bet ≥', at('regAggro.threeBetPct'), 'et AF ≥', at('regAggro.af'), 'dès', at('regAggro.minHands'), 'mains'],
        ],
      },
    ],
  },
  {
    profile: 'REG_PASSIVE',
    groups: [
      {
        intro: ['À partir de', at('regPassive.minHands'), 'mains, au moins une de ces conditions'],
        lines: [
          ['AF <', at('regPassive.maxAf')],
          ['3-bet <', at('regPassive.maxThreeBetPct'), 'et fold au c-bet flop >', at('regPassive.minFoldToFlopCbetPct'), '(ou inconnu)'],
        ],
      },
      { intro: ['Avant'], lines: [['Écart VPIP − PFR ≥', at('regPassive.provisionalGap')]] },
    ],
  },
  { profile: 'REG_SOLID', groups: [{ intro: ['Aucune condition des autres profils n’est remplie'], lines: [] }] },
];

export const rulesOf = ({ groups }: ProfileRules): RuleKey[] =>
  groups.flatMap(({ intro, lines }) => [intro, ...lines].flat().flatMap((part) => (typeof part === 'string' ? [] : [part.key])));

const number = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
/** The main conditions of a profile in one line. */
export function summarizeRules({ lead = '', groups: [{ intro, lines }] }: ProfileRules, overrides: RuleOverrides) {
  const write = (line: RuleLine) =>
    line.map((part) => (typeof part === 'string' ? part : `${number(overrides[part.key] ?? defaultRule(part.key))}${ruleLimits(part.key).suffix ? ' %' : ''}`)).join(' ');
  return lead + (lines.length ? lines : [intro]).map(write).join(' · ');
}

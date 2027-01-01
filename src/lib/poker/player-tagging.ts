/**
 * Automatic profiling of the opponents (NLHE) and the advice that goes with each profile.
 * Pure domain logic: no UI, no storage. Every result is safe to serialize (no NaN nor Infinity).
 */

export type PlayerTag =
  | 'UNKNOWN'
  | 'REC_PASSIVE'   // Récréatif passif / Calling Station
  | 'REC_AGGRO'     // Récréatif agressif / Agro-Fish / Maniac
  | 'NIT'           // Joueur ultra-serré / Rock
  | 'REG_PASSIVE'   // Régulier passif / Weak-Tight / Fit-or-Fold
  | 'REG_SOLID'     // Régulier TAG équilibré
  | 'REG_AGGRO';    // Régulier LAG / Hyper-agressif

export type TagConfidence = 'NONE' | 'PROVISIONAL' | 'CONFIRMED';
export type TagSource = 'AUTO' | 'MANUAL';

/** Événement unitaire extrait d'une main jouée par un adversaire */
export interface PlayerHandObservation {
  activePlayersAtDeal: number;        // Nombre de joueurs ayant reçu des cartes (2 à 9)
  isCashGame: boolean;
  startingStackBB: number;            // Stack au début de la main en Big Blinds
  postedBlindOutOfTurn: boolean;      // Blinde morte posée hors position sans attendre la BB
  vpip: boolean;                      // Argent mis volontairement préflop (hors blindes/antes obligatoires)
  pfr: boolean;                       // Au moins une relance préflop (open, iso, 3-bet, 4-bet+)
  hadOpenLimpOpportunity: boolean;    // Pot non relancé avant lui préflop (hors BB)
  didOpenLimp: boolean;               // A simplement payé 1 BB dans un pot non relancé
  hadThreeBetOpportunity: boolean;    // A fait face à exactement 1 relance préflop avant d'agir
  didThreeBet: boolean;               // A sur-relancé (3-bet) face à cette unique relance
  postflopBets: number;               // Nombre de mises (bets) Flop + Turn + River
  postflopRaises: number;             // Nombre de relances (raises) Flop + Turn + River
  postflopCalls: number;              // Nombre de calls Flop + Turn + River
  facedFlopCbet: boolean;             // A fait face à un C-Bet au flop en tant que payeur préflop
  foldedToFlopCbet: boolean;          // A passé face à ce C-Bet flop
  sawFlop: boolean;                   // Était encore actif à la distribution du flop
  wentToShowdown: boolean;            // A atteint l'abattage (implique sawFlop === true)
  wonAtShowdown: boolean;             // A remporté tout ou partie du pot à l'abattage
  wonWhenSawFlop: boolean;            // A remporté le pot (avec ou sans abattage) après avoir vu le flop
}

/** Compteurs cumulatifs persistés en base pour les mains de 3 à 9 joueurs (hors Heads-Up) */
export interface PlayerStatCounters {
  handsNoHU: number;
  handsHUExcluded: number;            // Compteur informatif des mains à 2 joueurs ignorées
  activeSeatsSum: number;
  vpipCount: number;
  pfrCount: number;
  openLimpOpportunities: number;
  openLimpCount: number;
  threeBetOpportunities: number;
  threeBetCount: number;
  postflopBets: number;
  postflopRaises: number;
  postflopCalls: number;
  facedFlopCbetCount: number;
  foldedToFlopCbetCount: number;
  sawFlopCount: number;
  wtsdCount: number;
  wonAtShowdownCount: number;
  wonWhenSawFlopCount: number;
  shortBuyInCashCount: number;        // Mains de Cash Game démarrées sous 90 BB
  outOfTurnBlindCount: number;
}

/** Statistiques calculées à partir des compteurs */
export interface PlayerComputedStats {
  handsNoHU: number;
  avgActiveSeats: number;
  seatOffset: number;
  vpip: number;                       // 0..100
  pfr: number;                        // 0..100
  normVpip: number;                   // VPIP ramené à un équivalent 6-max
  normPfr: number;                    // PFR ramené à un équivalent 6-max
  vpipPfrGap: number;                 // max(0, vpip - pfr)
  openLimpPct: number;                // 0..100
  threeBetPct: number | null;         // null si threeBetOpportunities < 8
  af: number;                         // Aggression Factor plafonné dans [0..10]
  foldToFlopCbetPct: number | null;   // null si facedFlopCbetCount < 8
  wtsdPct: number | null;             // null si sawFlopCount < 15
  wonAtShowdownPct: number | null;    // null si wtsdCount < 8
  wonWhenSawFlopPct: number | null;   // null si sawFlopCount < 15
  hasRecFastFlag: boolean;
}

/** État de verrouillage existant éventuel du joueur */
export interface ExistingTagState {
  tag: PlayerTag;
  source: TagSource;
  handsAtManualLock?: number;
}

/** Résultat complet retourné par le moteur */
export interface PlayerTagEvaluation {
  effectiveTag: PlayerTag;            // Pastille retenue (tient compte d'un éventuel override MANUAL)
  source: TagSource;
  autoTag: PlayerTag;                 // Pastille purement calculée par l'algorithme
  autoConfidence: TagConfidence;
  hasDivergentAutoSuggestion: boolean;// true si MANUAL mais l'algo CONFIRMED diverge après +150 mains
  matchedRules: string[];             // Liste des conditions logiques ayant déclenché autoTag
  stats: PlayerComputedStats;
  advice: PlayerStrategicAdvice;
}

export interface PlayerStrategicAdvice {
  tag: PlayerTag;
  profileName: string;
  coreTendency: string;
  preflopExploits: string[];
  postflopExploits: string[];
  linesToRespect: string[];
  dynamicStatAlerts: string[];        // Conseils supplémentaires déclenchés par des déviations extrêmes
}

/** Every threshold of the engine. Percentages are 0..100, sizes are numbers of hands or opportunities. */
export interface TaggingConfig {
  ingestion: {
    /** Hands dealt to this many players at most are left out. */
    maxHeadsUpPlayers: number;
    /** Cash game stacks under this count as short buy-ins (informative: regulars play short stacks too). */
    shortBuyInBB: number;
  };
  stats: {
    defaultActiveSeats: number;
    /** Offset of the first bracket containing the average number of players, then `fullRingOffset`. */
    seatOffsets: { maxSeats: number; inclusive: boolean; offset: number }[];
    fullRingOffset: number;
    minOpenLimpOpportunities: number;
    minThreeBetOpportunities: number;
    minFacedFlopCbet: number;
    minSawFlop: number;
    minShowdowns: number;
    maxAf: number;
    minOutOfTurnBlinds: number;
  };
  confidence: { minHands: number; confirmedHands: number };
  earlyRec: { minHands: number; openLimpPct: number };
  rec: { normVpip: number; vpipPfrGap: number; openLimpPct: number; aggroNormPfr: number; aggroAf: number; aggroAfMinHands: number };
  nit: { maxNormVpip: number; maxNormPfr: number };
  regAggro: { normVpip: number; normPfr: number; minHands: number; threeBetPct: number; af: number };
  regPassive: { minHands: number; maxAf: number; maxThreeBetPct: number; minFoldToFlopCbetPct: number; provisionalGap: number };
  manualLock: { divergenceHands: number };
  alerts: {
    minHands: number;
    foldToFlopCbetHigh: number;
    foldToFlopCbetLow: number;
    threeBetHigh: number;
    threeBetLow: number;
    wtsdHigh: number;
    wtsdLow: number;
    wonAtShowdownLow: number;
  };
}

export const TAGGING_CONFIG: TaggingConfig = {
  ingestion: { maxHeadsUpPlayers: 2, shortBuyInBB: 90 },
  stats: {
    defaultActiveSeats: 6,
    seatOffsets: [
      { maxSeats: 3.5, inclusive: true, offset: 10 },
      { maxSeats: 4.5, inclusive: true, offset: 5 },
      { maxSeats: 7.2, inclusive: false, offset: 0 },
    ],
    fullRingOffset: -4,
    minOpenLimpOpportunities: 5,
    minThreeBetOpportunities: 8,
    minFacedFlopCbet: 8,
    minSawFlop: 15,
    minShowdowns: 8,
    maxAf: 10,
    minOutOfTurnBlinds: 1,
  },
  confidence: { minHands: 15, confirmedHands: 50 },
  earlyRec: { minHands: 5, openLimpPct: 15 },
  rec: { normVpip: 36, vpipPfrGap: 10, openLimpPct: 8, aggroNormPfr: 24, aggroAf: 2.8, aggroAfMinHands: 30 },
  nit: { maxNormVpip: 18, maxNormPfr: 15 },
  regAggro: { normVpip: 28, normPfr: 23, minHands: 50, threeBetPct: 11.5, af: 3.2 },
  regPassive: { minHands: 50, maxAf: 1.9, maxThreeBetPct: 6.5, minFoldToFlopCbetPct: 55, provisionalGap: 7 },
  manualLock: { divergenceHands: 150 },
  alerts: {
    minHands: 50,
    foldToFlopCbetHigh: 62,
    foldToFlopCbetLow: 35,
    threeBetHigh: 12.5,
    threeBetLow: 4.5,
    wtsdHigh: 33,
    wtsdLow: 23,
    wonAtShowdownLow: 44,
  },
};

export const BASE_TAG_ADVICE: Record<PlayerTag, Omit<PlayerStrategicAdvice, 'dynamicStatAlerts'>> = {
  UNKNOWN: {
    tag: 'UNKNOWN',
    profileName: 'Profil inconnu',
    coreTendency: 'Échantillon insuffisant pour dégager une déviation fiable.',
    preflopExploits: [
      'Jouer ses ranges théoriques standards par défaut en attendant d\'observer des sizings atypiques ou un abattage.',
    ],
    postflopExploits: [
      'Éviter les gros bluffs multi-streets ou les hero-calls marginaux sans information préalable.',
    ],
    linesToRespect: [
      'Considérer par défaut les grosses relances turn et river comme orientées vers la value tant que le profil n\'est pas identifié.',
    ],
  },
  REC_PASSIVE: {
    tag: 'REC_PASSIVE',
    profileName: 'Récréatif Passif (Calling Station)',
    coreTendency: 'Joue trop de mains préflop de manière passive et paie trop large postflop en fonction de la force absolue de sa main plutôt que du sizing.',
    preflopExploits: [
      'Isoler ses limps plus large en position avec des mains qui font de bonnes top paires (broadways, As assortis, connecteurs assortis hauts).',
      'Augmenter le sizing d\'isolation (environ 4 BB + 1 BB par limpeur) et de value 3-bet.',
    ],
    postflopExploits: [
      'Élargir les mises en thin value (top paire kicker moyen sur 3 streets, deuxième paire correcte sur 2 streets) avec des sizings soutenus (75 % pot à overbet).',
      'Réduire fortement les multi-barrels en pur bluff, en particulier sur les boards connectés où il ne lâche ni paire ni tirage.',
    ],
    linesToRespect: [
      'Les check-raises Turn ou River et les donk-bets massifs soudains à la river quand un tirage évident rentre : chez un joueur passif, ces lignes sont très majoritairement en value forte.',
      'Le limp-reraise préflop, souvent concentré sur le très haut de sa range (grosses paires premium).',
    ],
  },
  REC_AGGRO: {
    tag: 'REC_AGGRO',
    profileName: 'Récréatif Agressif (Agro-Fish / Maniac)',
    coreTendency: 'Entre dans beaucoup trop de pots avec une agressivité débridée, sur-bluffe et sur-joue ses paires moyennes.',
    preflopExploits: [
      'Resserrer le bas de ses opens hors de position mais élargir ses 3-bets en value mergée (99+, ATs+, KQs, AQo+) car il défend trop de mains dominées.',
    ],
    postflopExploits: [
      'Privilégier le check-call (bluff-catch) avec ses bonnes paires plutôt que de relancer tôt et lui faire coucher ses bluffs.',
      'Sous-représenter régulièrement ses très grosses mains (brelans, doubles paires fortes) pour le laisser miser sur plusieurs streets.',
    ],
    linesToRespect: [
      'Éviter les gros bluffs en 3-barrel contre lui : malgré son agressivité, il paie fréquemment trop léger à l\'abattage.',
      'Vérifier si son agressivité se limite au postflop avant de payer trop large un tapis préflop de 100 BB.',
    ],
  },
  NIT: {
    tag: 'NIT',
    profileName: 'Nit / Rock (Ultra-serré)',
    coreTendency: 'Sélectionne uniquement le haut des ranges préflop, prend peu de risques sans jeu fort et abandonne vite hors top paire.',
    preflopExploits: [
      'Voler ses blindes à haute fréquence avec un petit sizing économique (2 à 2.2 BB).',
      'Face à ses opens avec tapis profonds, préférer les mains à fort potentiel implicite (petites paires, connecteurs assortis) aux broadways dépareillés souvent dominés (KJo, ATo).',
    ],
    postflopExploits: [
      'Miser petit (25 % à 33 % pot) à haute fréquence au flop sur textures sèches et poursuivre la pression sur les cartes hautes qui fragilisent ses paires intermédiaires.',
    ],
    linesToRespect: [
      'Ses 3-bets hors de position et ses 4-bets : sa range étant très resserrée sur les premiums, coucher les mains dominées comme AQo ou KQo.',
      'Toute agression soutenue sur 3 streets ou relance postflop : une simple top paire devient généralement un bluff-catcher défavorable.',
    ],
  },
  REG_PASSIVE: {
    tag: 'REG_PASSIVE',
    profileName: 'Régulier Passif (Weak-Tight)',
    coreTendency: 'Préflop propre mais jeu postflop prudent et lisible : cherche l\'abattage à bas prix avec ses mains moyennes et bluffe trop peu les grosses mises tardives.',
    preflopExploits: [
      'Augmenter la fréquence de 3-bet light en position et de squeeze : il sur-folde préflop ou abandonne facilement au flop lorsqu\'il ne touche pas.',
    ],
    postflopExploits: [
      'Attaquer régulièrement ses checks de renoncement (probe bet turn et delayed bluff) car sa range de check est souvent capée et peu protégée.',
    ],
    linesToRespect: [
      'Ses gros sizings à la river (75 % pot et plus) ainsi que ses relances turn/river : son ratio penche nettement vers la value, rendant les folds disciplinés rentables.',
    ],
  },
  REG_SOLID: {
    tag: 'REG_SOLID',
    profileName: 'Régulier Solide (TAG)',
    coreTendency: 'Fréquences préflop et postflop cohérentes, capable de mixer value et bluffs avec des sizings adaptés aux textures.',
    preflopExploits: [
      'Éviter les confrontations marginales hors de position à fort rake ; concentrer prioritairement la création de gros pots contre les profils récréatifs de la table.',
    ],
    postflopExploits: [
      'Protéger ses ranges de check avec quelques mains fortes pour ne pas devenir exploitable, et s\'appuyer sur les alertes statistiques spécifiques sur gros échantillon.',
    ],
    linesToRespect: [
      'Ses lignes polarisées (overbets turn/river, 4-bets, check-raises sur boards dynamiques) qui contiennent généralement à la fois des combos de value max et des bloqueurs de bluff naturels.',
    ],
  },
  REG_AGGRO: {
    tag: 'REG_AGGRO',
    profileName: 'Régulier Hyper-Agressif (LAG)',
    coreTendency: 'Met une forte pression sur les pots moyens, 3-bet et barrel à haute fréquence pour contester la redline (gains sans abattage).',
    preflopExploits: [
      'Resserrer légèrement le bas de ses opens mais répondre davantage en 4-bet (value élargie TT+/AQs+ en position tardive + bluffs à bloqueurs A5s-A2s) plutôt que de subir hors de position.',
    ],
    postflopExploits: [
      'Intégrer davantage de pièges (slowplay de mains très fortes en check-call) pour lui laisser l\'initiative de bluffer sur les streets suivantes.',
      'Privilégier pour bluff-catch les mains qui ne bloquent pas ses principaux tirages manqués.',
    ],
    linesToRespect: [
      'Les boards qui avantagent fortement sa range d\'agresseur préflop (ex. A-K-x ou K-Q-J en pot 3-bet) : contrairement à un maniac récréatif, sa pression y est soutenue par de nombreux combos de value.',
    ],
  },
};

export function createEmptyStatCounters(): PlayerStatCounters {
  return {
    handsNoHU: 0,
    handsHUExcluded: 0,
    activeSeatsSum: 0,
    vpipCount: 0,
    pfrCount: 0,
    openLimpOpportunities: 0,
    openLimpCount: 0,
    threeBetOpportunities: 0,
    threeBetCount: 0,
    postflopBets: 0,
    postflopRaises: 0,
    postflopCalls: 0,
    facedFlopCbetCount: 0,
    foldedToFlopCbetCount: 0,
    sawFlopCount: 0,
    wtsdCount: 0,
    wonAtShowdownCount: 0,
    wonWhenSawFlopCount: 0,
    shortBuyInCashCount: 0,
    outOfTurnBlindCount: 0,
  };
}

/** Returns new counters with the hand added. Heads-up hands are only counted as excluded. */
export function ingestHandObservation(
  counters: PlayerStatCounters,
  obs: PlayerHandObservation,
  config: TaggingConfig = TAGGING_CONFIG,
): PlayerStatCounters {
  if (obs.activePlayersAtDeal <= config.ingestion.maxHeadsUpPlayers) {
    return { ...counters, handsHUExcluded: counters.handsHUExcluded + 1 };
  }
  const shortBuyIn = obs.isCashGame && obs.startingStackBB < config.ingestion.shortBuyInBB;
  return {
    handsNoHU: counters.handsNoHU + 1,
    handsHUExcluded: counters.handsHUExcluded,
    activeSeatsSum: counters.activeSeatsSum + obs.activePlayersAtDeal,
    vpipCount: counters.vpipCount + Number(obs.vpip),
    pfrCount: counters.pfrCount + Number(obs.pfr),
    openLimpOpportunities: counters.openLimpOpportunities + Number(obs.hadOpenLimpOpportunity),
    openLimpCount: counters.openLimpCount + Number(obs.didOpenLimp),
    threeBetOpportunities: counters.threeBetOpportunities + Number(obs.hadThreeBetOpportunity),
    threeBetCount: counters.threeBetCount + Number(obs.didThreeBet),
    postflopBets: counters.postflopBets + obs.postflopBets,
    postflopRaises: counters.postflopRaises + obs.postflopRaises,
    postflopCalls: counters.postflopCalls + obs.postflopCalls,
    facedFlopCbetCount: counters.facedFlopCbetCount + Number(obs.facedFlopCbet),
    foldedToFlopCbetCount: counters.foldedToFlopCbetCount + Number(obs.foldedToFlopCbet),
    sawFlopCount: counters.sawFlopCount + Number(obs.sawFlop),
    wtsdCount: counters.wtsdCount + Number(obs.wentToShowdown),
    wonAtShowdownCount: counters.wonAtShowdownCount + Number(obs.wonAtShowdown),
    wonWhenSawFlopCount: counters.wonWhenSawFlopCount + Number(obs.wonWhenSawFlop),
    shortBuyInCashCount: counters.shortBuyInCashCount + Number(shortBuyIn),
    outOfTurnBlindCount: counters.outOfTurnBlindCount + Number(obs.postedBlindOutOfTurn),
  };
}

function seatOffsetFor(avgActiveSeats: number, { seatOffsets, fullRingOffset }: TaggingConfig['stats']): number {
  const bracket = seatOffsets.find((b) => avgActiveSeats < b.maxSeats || (b.inclusive && avgActiveSeats === b.maxSeats));
  return bracket ? bracket.offset : fullRingOffset;
}

export function computePlayerStats(c: PlayerStatCounters, config: TaggingConfig = TAGGING_CONFIG): PlayerComputedStats {
  const limits = config.stats;
  const hands = c.handsNoHU;
  const hasRecFastFlag = c.outOfTurnBlindCount >= limits.minOutOfTurnBlinds;
  if (hands === 0) {
    return {
      handsNoHU: 0,
      avgActiveSeats: limits.defaultActiveSeats,
      seatOffset: 0,
      vpip: 0,
      pfr: 0,
      normVpip: 0,
      normPfr: 0,
      vpipPfrGap: 0,
      openLimpPct: 0,
      threeBetPct: null,
      af: 0,
      foldToFlopCbetPct: null,
      wtsdPct: null,
      wonAtShowdownPct: null,
      wonWhenSawFlopPct: null,
      hasRecFastFlag,
    };
  }

  // Multiplied first: 11 / 20 * 100 is slightly over 55 in floating point, and would cross a threshold.
  const pct = (count: number, total: number) => (count * 100) / total;
  /** Slow to converge: unknown until the situation came up often enough. */
  const settledPct = (count: number, total: number, min: number) => (total > 0 && total >= min ? pct(count, total) : null);
  const avgActiveSeats = c.activeSeatsSum / hands;
  const seatOffset = seatOffsetFor(avgActiveSeats, limits);
  const vpip = pct(c.vpipCount, hands);
  const pfr = pct(c.pfrCount, hands);
  const aggressiveActions = c.postflopBets + c.postflopRaises;
  return {
    handsNoHU: hands,
    avgActiveSeats,
    seatOffset,
    vpip,
    pfr,
    normVpip: vpip - seatOffset,
    normPfr: pfr - seatOffset,
    vpipPfrGap: Math.max(0, vpip - pfr),
    openLimpPct: settledPct(c.openLimpCount, c.openLimpOpportunities, limits.minOpenLimpOpportunities) ?? pct(c.openLimpCount, hands),
    threeBetPct: settledPct(c.threeBetCount, c.threeBetOpportunities, limits.minThreeBetOpportunities),
    af: Math.min(limits.maxAf, c.postflopCalls === 0 ? aggressiveActions : aggressiveActions / c.postflopCalls),
    foldToFlopCbetPct: settledPct(c.foldedToFlopCbetCount, c.facedFlopCbetCount, limits.minFacedFlopCbet),
    wtsdPct: settledPct(c.wtsdCount, c.sawFlopCount, limits.minSawFlop),
    wonAtShowdownPct: settledPct(c.wonAtShowdownCount, c.wtsdCount, limits.minShowdowns),
    wonWhenSawFlopPct: settledPct(c.wonWhenSawFlopCount, c.sawFlopCount, limits.minSawFlop),
    hasRecFastFlag,
  };
}

/** Text of a matched rule, its numbers rounded to one decimal and written the French way. */
const rule = (texts: TemplateStringsArray, ...values: number[]) =>
  texts.reduce((acc, text, i) => acc + String(Math.round(values[i - 1] * 10) / 10).replace('.', ',') + text);

const FAST_FLAG_RULE = 'Marqueur récréatif : blinde posée hors tour';

export interface AutoTagResult {
  autoTag: PlayerTag;
  autoConfidence: TagConfidence;
  matchedRules: string[];
}

/** Deterministic decision tree: the first matching step wins. */
export function classifyAutoTag(stats: PlayerComputedStats, config: TaggingConfig = TAGGING_CONFIG): AutoTagResult {
  const { confidence, earlyRec, rec, nit, regAggro, regPassive } = config;
  const hands = stats.handsNoHU;

  // 1. Tiny sample: only the recreational markers speak.
  if (hands < confidence.minHands) {
    const rules: string[] = [];
    if (stats.hasRecFastFlag) rules.push(FAST_FLAG_RULE);
    if (hands >= earlyRec.minHands && stats.openLimpPct >= earlyRec.openLimpPct) {
      rules.push(rule`Open-limp ≥ ${earlyRec.openLimpPct} % (${stats.openLimpPct} %)`);
    }
    return rules.length
      ? { autoTag: 'REC_PASSIVE', autoConfidence: 'PROVISIONAL', matchedRules: rules }
      : { autoTag: 'UNKNOWN', autoConfidence: 'NONE', matchedRules: [rule`Moins de ${confidence.minHands} mains (${hands})`] };
  }

  // 2. Confidence.
  const autoConfidence: TagConfidence = hands >= confidence.confirmedHands ? 'CONFIRMED' : 'PROVISIONAL';
  const result = (autoTag: PlayerTag, matchedRules: string[]): AutoTagResult => ({ autoTag, autoConfidence, matchedRules });

  // 3. Recreational players first.
  const recRules: string[] = [];
  if (stats.hasRecFastFlag) recRules.push(FAST_FLAG_RULE);
  if (stats.normVpip >= rec.normVpip) recRules.push(rule`VPIP normalisé ≥ ${rec.normVpip} (${stats.normVpip})`);
  if (stats.vpipPfrGap >= rec.vpipPfrGap) recRules.push(rule`Écart VPIP − PFR ≥ ${rec.vpipPfrGap} (${stats.vpipPfrGap})`);
  if (stats.openLimpPct >= rec.openLimpPct) recRules.push(rule`Open-limp ≥ ${rec.openLimpPct} % (${stats.openLimpPct} %)`);
  if (recRules.length) {
    const aggroRules: string[] = [];
    if (stats.normPfr >= rec.aggroNormPfr) aggroRules.push(rule`PFR normalisé ≥ ${rec.aggroNormPfr} (${stats.normPfr})`);
    if (hands >= rec.aggroAfMinHands && stats.af >= rec.aggroAf) aggroRules.push(rule`AF ≥ ${rec.aggroAf} (${stats.af})`);
    return result(aggroRules.length ? 'REC_AGGRO' : 'REC_PASSIVE', [...recRules, ...aggroRules]);
  }

  // 4. Very tight.
  if (stats.normVpip <= nit.maxNormVpip && stats.normPfr <= nit.maxNormPfr) {
    return result('NIT', [
      rule`VPIP normalisé ≤ ${nit.maxNormVpip} (${stats.normVpip})`,
      rule`PFR normalisé ≤ ${nit.maxNormPfr} (${stats.normPfr})`,
    ]);
  }

  // 5. Hyper-aggressive regular.
  const { threeBetPct, foldToFlopCbetPct } = stats;
  const lagRules: string[] = [];
  if (stats.normVpip >= regAggro.normVpip && stats.normPfr >= regAggro.normPfr) {
    lagRules.push(
      rule`VPIP normalisé ≥ ${regAggro.normVpip} (${stats.normVpip}) et PFR normalisé ≥ ${regAggro.normPfr} (${stats.normPfr})`,
    );
  }
  if (hands >= regAggro.minHands && threeBetPct !== null && threeBetPct >= regAggro.threeBetPct && stats.af >= regAggro.af) {
    lagRules.push(rule`3-bet ≥ ${regAggro.threeBetPct} % (${threeBetPct} %) et AF ≥ ${regAggro.af} (${stats.af})`);
  }
  if (lagRules.length) return result('REG_AGGRO', lagRules);

  // 6. Passive or solid regular.
  const passiveRules: string[] = [];
  if (hands >= regPassive.minHands) {
    if (stats.af < regPassive.maxAf) passiveRules.push(rule`AF < ${regPassive.maxAf} (${stats.af})`);
    if (
      threeBetPct !== null &&
      threeBetPct < regPassive.maxThreeBetPct &&
      (foldToFlopCbetPct === null || foldToFlopCbetPct > regPassive.minFoldToFlopCbetPct)
    ) {
      passiveRules.push(
        rule`3-bet < ${regPassive.maxThreeBetPct} % (${threeBetPct} %)` +
          (foldToFlopCbetPct === null
            ? ', fold au c-bet flop inconnu'
            : rule` et fold au c-bet flop > ${regPassive.minFoldToFlopCbetPct} % (${foldToFlopCbetPct} %)`),
      );
    }
  } else if (stats.vpipPfrGap >= regPassive.provisionalGap) {
    passiveRules.push(rule`Écart VPIP − PFR ≥ ${regPassive.provisionalGap} (${stats.vpipPfrGap})`);
  }
  return passiveRules.length
    ? result('REG_PASSIVE', passiveRules)
    : result('REG_SOLID', ['Aucune déviation marquée : profil régulier par défaut']);
}

function dynamicStatAlerts(stats: PlayerComputedStats, { alerts }: TaggingConfig): string[] {
  if (stats.handsNoHU < alerts.minHands) return [];
  const { foldToFlopCbetPct: foldToCbet, threeBetPct: threeBet, wtsdPct: wtsd, wonAtShowdownPct: wonAtShowdown } = stats;
  const messages: string[] = [];
  if (foldToCbet !== null && foldToCbet >= alerts.foldToFlopCbetHigh) {
    messages.push(`Fold au C-Bet Flop élevé (${Math.round(foldToCbet)} %) : les C-Bets petit sizing en bluff sur boards secs sont particulièrement rentables.`);
  }
  if (foldToCbet !== null && foldToCbet <= alerts.foldToFlopCbetLow) {
    messages.push(`Fold au C-Bet Flop très bas (${Math.round(foldToCbet)} %) : réduire les C-Bets automatiques sans équité et valoriser plus rapidement ses paires faites.`);
  }
  if (threeBet !== null && threeBet >= alerts.threeBetHigh) {
    messages.push(`Fréquence de 3-Bet élevée (${Math.round(threeBet)} %) : élargir la défense par le 4-bet et resserrer les opens vulnérables juste à sa droite.`);
  }
  if (threeBet !== null && threeBet <= alerts.threeBetLow) {
    messages.push(`Fréquence de 3-Bet très faible (${Math.round(threeBet)} %) : ses 3-bets représentent principalement des mains premium.`);
  }
  if (wtsd !== null && wtsd >= alerts.wtsdHigh) {
    messages.push(`WTSD élevé (${Math.round(wtsd)} %) : profil curieux à l'abattage, éviter les bluffs river sans bloqueur majeur et élargir la thin value.`);
  }
  if (wtsd !== null && wtsd <= alerts.wtsdLow) {
    messages.push(`WTSD bas (${Math.round(wtsd)} %) : abandonne fréquemment avant la river sous pression multi-barrels.`);
  }
  if (wonAtShowdown !== null && wonAtShowdown <= alerts.wonAtShowdownLow) {
    messages.push(`Gain à l'abattage faible (${Math.round(wonAtShowdown)} %) : arrive à la river avec des ranges trop faibles ou des bluffs mal calibrés.`);
  }
  return messages;
}

export function buildStrategicAdvice(
  tag: PlayerTag,
  stats: PlayerComputedStats,
  config: TaggingConfig = TAGGING_CONFIG,
): PlayerStrategicAdvice {
  const base = BASE_TAG_ADVICE[tag];
  return {
    ...base,
    preflopExploits: [...base.preflopExploits],
    postflopExploits: [...base.postflopExploits],
    linesToRespect: [...base.linesToRespect],
    dynamicStatAlerts: dynamicStatAlerts(stats, config),
  };
}

/** Entry point: automatic profile, manual lock if any, and the advice for the profile retained. */
export function evaluatePlayerProfile(
  counters: PlayerStatCounters,
  existingState?: ExistingTagState,
  config: TaggingConfig = TAGGING_CONFIG,
): PlayerTagEvaluation {
  const stats = computePlayerStats(counters, config);
  const auto = classifyAutoTag(stats, config);
  const locked = existingState?.source === 'MANUAL' ? existingState : null;
  const effectiveTag = locked ? locked.tag : auto.autoTag;
  return {
    effectiveTag,
    source: locked ? 'MANUAL' : 'AUTO',
    ...auto,
    hasDivergentAutoSuggestion:
      !!locked &&
      auto.autoConfidence === 'CONFIRMED' &&
      stats.handsNoHU - (locked.handsAtManualLock ?? 0) >= config.manualLock.divergenceHands &&
      auto.autoTag !== locked.tag &&
      auto.autoTag !== 'UNKNOWN',
    stats,
    advice: buildStrategicAdvice(effectiveTag, stats, config),
  };
}

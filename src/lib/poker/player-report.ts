import { classify, NO_DRAW } from '../lab/engine';
import { handClass, parseCard } from './cards';
import type { PlayerHand } from './players';
import { decodeLine, type StatKey } from './stat-grid';

/** What the player panel shows besides plain frequencies: shown hands, and what his bets are made of. */

export type PostflopStreet = 1 | 2 | 3;

export interface ReportLine {
  /** Added up. */
  keys: StatKey[];
  /** Replaces the name of the first stat. */
  label?: string;
}
export interface ReportGroup {
  label: string;
  lines: ReportLine[];
}

const lines = (...keys: StatKey[]): ReportLine[] => keys.map((key) => ({ keys: [key] }));
const CBET: ReportLine = { keys: ['cbetSrp', 'cbet3bp'], label: 'C-Bet' };
const FOLD_TO_CBET: ReportLine = { keys: ['foldCbetSrp', 'foldCbet3bp'], label: 'Fold to c-bet' };

/** Lines of the postflop tab that depend on the street. */
export const STREET_GROUPS: Record<PostflopStreet, ReportGroup[]> = {
  1: [
    { label: 'Initiative', lines: [CBET, ...lines('donk', 'stab', 'limpedBet')] },
    { label: 'Réaction', lines: [FOLD_TO_CBET, ...lines('checkRaise', 'float', 'foldStab', 'raiseStab'), { keys: ['foldProbe'], label: 'Fold vs donk' }] },
  ],
  2: [
    { label: 'Initiative', lines: [CBET, ...lines('delayed', 'probe', 'stab', 'limpedBet')] },
    { label: 'Réaction', lines: [FOLD_TO_CBET, ...lines('checkRaise', 'foldAfterCall', 'foldStab', 'raiseStab'), { keys: ['foldProbe'], label: 'Fold vs probe' }] },
  ],
  3: [
    { label: 'Initiative', lines: [CBET, ...lines('delayedDouble', 'delayedBarrel', 'stab', 'limpedBet')] },
    { label: 'Réaction', lines: [FOLD_TO_CBET, ...lines('checkRaise', 'foldStab', 'raiseStab')] },
  ],
};
export const AGGRESSION_LINES: ReportLine[] = [
  { keys: ['aggression'], label: 'Fréquence' },
  { keys: ['aggressionFactor'], label: 'Facteur' },
];
export const WHOLE_HAND_LINES = lines('wwsf', 'wtsd', 'wsd', 'aggression', 'aggressionFactor');

/** Number of times each starting hand ("AKs") was shown down. */
export function shownHands(entries: readonly PlayerHand[], threeBetOnly = false): { total: number; counts: Map<string, number> } {
  const counts = new Map<string, number>();
  let total = 0;
  for (const { opponent } of entries) {
    if (!opponent.cards || (threeBetOnly && !opponent.threeBet)) continue;
    const key = handClass(opponent.cards);
    if (!key) continue;
    total++;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return { total, counts };
}

/** Kinds of hands behind a bet, strongest first. */
export const STRENGTHS = [
  { key: 'straight', label: 'Quinte et mieux', tier: 'strong' },
  { key: 'trips', label: 'Set, brelan', tier: 'strong' },
  { key: 'twoPair', label: 'Double paire', tier: 'strong' },
  { key: 'topPair', label: 'Top paire, overpair', tier: 'strong' },
  { key: 'pair', label: 'Paire moyenne ou faible', tier: 'medium' },
  { key: 'draw', label: 'Tirage', tier: 'weak' },
  { key: 'high', label: 'Hauteur', tier: 'weak' },
  { key: 'air', label: 'Air', tier: 'weak' },
] as const;
export type StrengthKey = (typeof STRENGTHS)[number]['key'];
export type StrengthCounts = Record<StrengthKey, number>;

const BACKDOOR_DRAW = 4;

/** What two hole cards are worth on a board (see MADE_HANDS and DRAWS of the lab engine). */
export function handStrength(cards: readonly string[], board: readonly string[]): StrengthKey {
  const { made, draw } = classify(parseCard(cards[0]), parseCard(cards[1]), board.map(parseCard));
  if (made <= 4) return 'straight';
  if (made === 5) return 'trips';
  if (made === 6) return 'twoPair';
  if (made <= 8) return 'topPair';
  if (made <= 10) return 'pair';
  if (draw !== null && draw !== NO_DRAW && draw < BACKDOOR_DRAW) return 'draw';
  return made <= 12 ? 'high' : 'air';
}

/** Bet sizes, in % of the pot. `max` excluded. */
export const BET_SIZES = [
  { label: 'Mise < 25 %', max: 25 },
  { label: 'Mise 25–45 %', max: 45 },
  { label: 'Mise 45–65 %', max: 65 },
  { label: 'Mise 65–90 %', max: 90 },
  { label: 'Mise 90–130 %', max: 130 },
  { label: 'Mise > 130 %', max: Infinity },
] as const;

const emptyStrengths = () => Object.fromEntries(STRENGTHS.map(({ key }) => [key, 0])) as StrengthCounts;

export interface BetReport {
  bets: number;
  shown: number;
  strengths: StrengthCounts;
  /** Bets whose size is known. */
  sized: number;
  /** By entry of BET_SIZES. */
  sizes: { bets: number; shown: number; strengths: StrengthCounts }[];
}

/** Bets (raises excluded) of a player on a street, and the hands he ended up showing. */
export function betReport(entries: readonly PlayerHand[], street: PostflopStreet): BetReport {
  const report: BetReport = {
    bets: 0,
    shown: 0,
    strengths: emptyStrengths(),
    sized: 0,
    sizes: BET_SIZES.map(() => ({ bets: 0, shown: 0, strengths: emptyStrengths() })),
  };
  for (const { hand, opponent } of entries) {
    if (!hand.line) continue;
    const player = (hand.opponents?.indexOf(opponent) ?? -1) + 1;
    if (!player) continue;
    let bet = -1;
    for (const [i, decisions] of decodeLine(hand.line).streets.entries()) {
      for (const decision of decisions) {
        if (decision.kind !== 'b') continue;
        bet++;
        if (i !== street || decision.player !== player) continue;
        const strength = opponent.cards?.length === 2 && hand.board.length >= street + 2 ? handStrength(opponent.cards, hand.board.slice(0, street + 2)) : null;
        report.bets++;
        if (strength) {
          report.shown++;
          report.strengths[strength]++;
        }
        const size = hand.betSizes?.[bet];
        if (size === undefined) continue;
        report.sized++;
        const bracket = report.sizes[BET_SIZES.findIndex(({ max }) => size < max)];
        bracket.bets++;
        if (strength) {
          bracket.shown++;
          bracket.strengths[strength]++;
        }
      }
    }
  }
  return report;
}

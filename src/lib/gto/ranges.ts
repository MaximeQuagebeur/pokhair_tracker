import { CELL_COMBOS, CELLS, COMBOS, parseWeights, type Weights } from '../lab/engine';
import { rangeLabel } from '../ranges/engine';
import type { HandClassWeights, QuarterWeight } from './types';

/** The 169 starting hands, in grid order. */
export const HAND_CLASSES: readonly string[] = Array.from({ length: CELLS }, (_, cell) => rangeLabel(cell));
export const combosOf = (hand: string) => (hand.length === 2 ? 6 : hand.endsWith('s') ? 4 : 12);
export const countCombos = (weights: Record<string, number>) => Object.entries(weights).reduce((sum, [hand, w]) => sum + w * combosOf(hand), 0);

const BLOCK_RE = /\[(\d+(?:\.\d+)?)\]([^[\]]*)\[\/\1\]/g;
const PREFIX_RE = /^([01](?:\.\d+)?|\.\d+):(.+)$/;
const SUFFIX_RE = /^([^:@]+)[:@](\d*\.?\d+)(%?)$/;
const tokens = (text: string) => text.split(/[,;\s]+/).filter(Boolean);

/** "AQs:75%", "AQs@75", "AQs:0.75", "0.75:AQs" → the notation of the lab ("AQs:75"). A bare 1 means always, as in PioSOLVER. */
function normalizeToken(token: string) {
  const prefix = PREFIX_RE.exec(token);
  if (prefix) return `${prefix[2]}:${Number(prefix[1]) * 100}`;
  const suffix = SUFFIX_RE.exec(token);
  if (!suffix) return token;
  const value = Number(suffix[2]);
  return `${suffix[1]}:${value <= 1 && !suffix[3] ? value * 100 : value}`;
}

/**
 * Raw frequencies (0..1) of a range pasted from Equilab, PioSOLVER…: "JJ-88", "ATs+", "A5s-A2s", with "AQs:0.75",
 * "AQs@75", "[50]KQo, QJo[/50]" or "0.5:KQo". Hands given suit by suit are averaged.
 */
export function parseRangeString(text: string): { weights: Record<string, number>; invalid: string[] } {
  const decimals = text.replace(/(^|[\s;,:@[/])0,(\d)/g, '$10.$2');
  const flat = decimals.replace(BLOCK_RE, (_, percent: string, body: string) => ` ${tokens(body).map((hand) => `${hand}@${percent}%`).join(' ')} `);
  // The lab reads decimals below 1 as shares: percentages are written with enough digits to stay above, or as shares.
  const normalized = tokens(flat).map((token) => {
    const out = normalizeToken(token);
    const [hand, percent] = out.split(':');
    return percent === undefined ? out : `${hand}:${(Math.min(100, Number(percent)) / 100).toFixed(4)}`;
  });
  const parsed = parseWeights(normalized.join(' '));
  const weights: Record<string, number> = {};
  CELL_COMBOS.forEach((ids, cell) => {
    const mean = ids.reduce((sum, id) => sum + parsed.weights[id], 0) / ids.length;
    if (mean > 0) weights[HAND_CLASSES[cell]] = Math.round(mean * 1e4) / 1e4;
  });
  return { weights, invalid: parsed.invalid };
}

const SLOTS = 4;
/** Gap between the widths accepted after the rounding, in combos. */
const WIDTH_TOLERANCE = 1.5;

/**
 * Rounds the actions of a spot to quarters. Each hand first shares four slots between its actions and the fold
 * (largest remainders), then hands are nudged by a quarter until every action has its original width back.
 */
export function quantizeSpotToQuarters(branches: readonly Record<string, number>[]): HandClassWeights[] {
  const slots = branches.map(() => new Map<string, number>());
  const raw = (branch: number, hand: string) => branches[branch][hand] ?? 0;
  for (const hand of HAND_CLASSES) {
    const played = branches.map((_, b) => raw(b, hand));
    const sum = played.reduce((a, w) => a + w, 0);
    if (!(sum > 0)) continue;
    // More than 100 % in all: brought back to it.
    const exact = [...played, Math.max(0, 1 - sum)].map((w) => (w / Math.max(1, sum)) * SLOTS);
    const given = exact.map((x) => Math.floor(x + 1e-9));
    const order = exact.map((x, i) => ({ i, rest: x - given[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
    for (let k = 0, left = SLOTS - given.reduce((a, x) => a + x, 0); k < left; k++) given[order[k].i]++;
    branches.forEach((_, b) => given[b] && slots[b].set(hand, given[b]));
  }

  const slotOf = (branch: number, hand: string) => slots[branch].get(hand) ?? 0;
  const freeSlots = (hand: string) => SLOTS - slots.reduce((sum, map) => sum + (map.get(hand) ?? 0), 0);
  branches.forEach((_, b) => {
    const gap = HAND_CLASSES.reduce((sum, hand) => sum + (raw(b, hand) - slotOf(b, hand) / SLOTS) * combosOf(hand), 0);
    for (let left = gap; Math.abs(left) > WIDTH_TOLERANCE; ) {
      const step = Math.sign(left);
      let best: { hand: string; residue: number } | null = null;
      for (const hand of HAND_CLASSES) {
        const residue = (raw(b, hand) - slotOf(b, hand) / SLOTS) * step;
        if (!(residue > 1e-9) || (step > 0 && freeSlots(hand) < 1)) continue;
        if (Math.abs(left - (step * combosOf(hand)) / SLOTS) >= Math.abs(left)) continue;
        if (!best || residue > best.residue) best = { hand, residue };
      }
      if (!best) break;
      const next = slotOf(b, best.hand) + step;
      if (next) slots[b].set(best.hand, next);
      else slots[b].delete(best.hand);
      left -= (step * combosOf(best.hand)) / SLOTS;
    }
  });
  return slots.map((map) => Object.fromEntries([...map].map(([hand, n]) => [hand, (n / SLOTS) as QuarterWeight])));
}

/** Weights of the lab grid, for one or several actions added up. */
export function weightsOfClasses(...branches: readonly Record<string, number>[]): Weights {
  const out = new Float32Array(COMBOS);
  HAND_CLASSES.forEach((hand, cell) => {
    const weight = Math.min(1, branches.reduce((sum, branch) => sum + (branch[hand] ?? 0), 0));
    if (weight > 0) for (const id of CELL_COMBOS[cell]) out[id] = weight;
  });
  return out;
}

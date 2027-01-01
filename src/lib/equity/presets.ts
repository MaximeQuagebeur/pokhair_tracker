/**
 * Opening ranges by table size. 5-max and 6-max are the reference ones; the early positions of 9-max are deduced from
 * them by tightening with the number of players left to act.
 */
const UTG = '66+, A3s+, K8s+, Q9s+, J9s+, T9s, ATo+, KJo+, QJo';
const HJ = '55+, A2s+, K6s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, ATo+, KTo+, QTo+';
const CO = '33+, A2s+, K3s+, Q6s+, J8s+, T7s+, 97s+, 87s, 76s, A8o+, KTo+, QTo+, JTo';
const BTN = '22+, A2s+, K2s+, Q3s+, J4s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, A4o+, K8o+, Q9o+, J9o+, T8o+, 98o';
/** Raise or fold: as wide as the button. */
const SB = BTN;
const BB = '22+, A2s+, K2s+, Q2s+, J4s+, T5s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A3o+, K9o+, Q9o+, J9o+, T9o, 98o, 87o, 76o';

export type TableSize = '5' | '6' | '9';
export const TABLE_SIZES: readonly { value: TableSize; label: string }[] = [
  { value: '5', label: '5-max' },
  { value: '6', label: '6-max' },
  { value: '9', label: '9-max' },
];

export interface PresetRange {
  position: string;
  detail: string;
  /** Notation read by `parseWeights`. */
  range: string;
}

const open = (position: string, range: string): PresetRange => ({ position, detail: 'ouverture', range });
const BLINDS: PresetRange[] = [open('SB', SB), { position: 'BB', detail: 'défense totale', range: BB }];
export const PRESET_RANGES: Record<TableSize, PresetRange[]> = {
  '5': [open('UTG', UTG), open('CO', CO), open('BTN', BTN), ...BLINDS],
  '6': [open('UTG', UTG), open('HJ', HJ), open('CO', CO), open('BTN', BTN), ...BLINDS],
  '9': [
    open('UTG', '99+, AJs+, KQs, AQo+'),
    open('UTG+1', '88+, ATs+, KJs+, QJs, AQo+, KQo'),
    open('UTG+2', '77+, A9s+, KTs+, QTs+, JTs, T9s, AJo+, KQo'),
    open('LJ', UTG),
    open('HJ', HJ),
    open('CO', CO),
    open('BTN', BTN),
    ...BLINDS,
  ],
};

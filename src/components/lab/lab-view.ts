import type { Weights } from '@/lib/lab/engine';
import type { RangeTarget } from '@/lib/lab/state';

export const RANGE_FILL = '#3d8b62';

/** The displayed range and what the panels need to read or edit it. */
export interface RangeView {
  target: RangeTarget;
  /** Weights before the action being edited, its own frequencies, and the product of both. */
  reaching: Weights;
  frequencies: Weights;
  weights: Weights;
  reachingTotal: number;
  total: number;
  /** Cards that cannot be in the range. */
  known: Uint8Array;
  /** Hero equity against each combo, once computed. */
  equities: Float32Array | null;
}

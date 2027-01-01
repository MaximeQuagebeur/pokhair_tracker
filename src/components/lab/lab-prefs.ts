import { DEFAULT_RAKE } from '@/lib/lab/state';
import type { Rake } from '@/lib/lab/types';

const RAKE_KEY = 'pokhair.lab.rake';

/** Last rake entered, used for the next labs. */
export function readRake(): Rake {
  try {
    const { percent, cap } = JSON.parse(localStorage.getItem(RAKE_KEY) ?? 'null') ?? DEFAULT_RAKE;
    return Number.isFinite(percent) && (cap === null || Number.isFinite(cap)) ? { percent, cap } : DEFAULT_RAKE;
  } catch {
    return DEFAULT_RAKE;
  }
}

export const writeRake = (rake: Rake) => localStorage.setItem(RAKE_KEY, JSON.stringify(rake));

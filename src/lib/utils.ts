import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import type { Unit } from './poker/stats';

// The custom text styles and shadows must not be mistaken for colors (`text-body` vs `text-primary`).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'large-title',
            'title-1',
            'title-2',
            'title-3',
            'headline',
            'body',
            'callout',
            'subheadline',
            'footnote',
            'caption',
            'caption-2',
          ],
        },
      ],
      shadow: [{ shadow: ['card', 'raised', 'thumb'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function formatAmount(value: number, unit: Unit) {
  return unit === 'eur' ? eur.format(value) : `${num.format(value)} bb`;
}

/** € for cash games, chips for tournaments. */
export function formatStake(value: number, isCash: boolean) {
  return isCash ? eur.format(value) : num.format(Math.round(value));
}

export function formatNumber(value: number | null, digits = 1, suffix = '') {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + suffix;
}

/** Text color of a gain / loss (neutral for 0 or unknown). */
export function toneClass(value: number | null | undefined) {
  return cn(value != null && value > 0 && 'text-positive', value != null && value < 0 && 'text-negative');
}

/** "+12,50 €" for gains, unchanged otherwise. */
export const signed = (text: string, value: number) => (value > 0 ? `+${text}` : text);

/** "1 h 05", "12 min". */
export function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (ms <= 0) return '—';
  if (minutes < 1) return '< 1 min';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
}

'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

interface NumberFieldProps {
  value: number | null;
  /** `null` only when `optional`. */
  onCommit: (value: number | null) => void;
  label: string;
  min?: number;
  max?: number;
  /** Rounds what is typed. */
  decimals?: number;
  optional?: boolean;
  placeholder?: string;
  suffix?: string;
  autoFocus?: boolean;
  className?: string;
}

const show = (value: number | null) => (value === null ? '' : value.toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: false }));

/** Decimal field (comma or dot), committed on Enter or when it loses the focus; an invalid entry is reverted. */
export function NumberField({ value, onCommit, label, min = 0, max = 100_000, decimals, optional, placeholder, suffix, autoFocus, className }: NumberFieldProps) {
  const [draft, setDraft] = useState(() => show(value));
  useEffect(() => setDraft(show(value)), [value]);

  const commit = () => {
    const text = draft.trim().replace(',', '.');
    const typed = text === '' ? (optional ? null : Number.NaN) : Number(text);
    const next = typed === null || decimals === undefined ? typed : Math.round(typed * 10 ** decimals) / 10 ** decimals;
    if (next !== null && !(next >= min && next <= max)) return setDraft(show(value));
    setDraft(show(next));
    if (next !== value) onCommit(next);
  };

  return (
    <span className={cn('relative inline-flex', className)}>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        aria-label={label}
        placeholder={placeholder}
        data-autofocus={autoFocus || undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className={cn(
          'h-7 w-full min-w-0 rounded-md border border-separator-strong bg-fill-quaternary px-2 text-footnote tabular-nums text-foreground placeholder:text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          suffix && 'pr-7',
        )}
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-caption text-muted-foreground">{suffix}</span>}
    </span>
  );
}

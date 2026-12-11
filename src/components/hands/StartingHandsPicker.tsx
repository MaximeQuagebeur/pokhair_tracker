'use client';

import { useEffect, useRef } from 'react';
import { GRID_RANKS } from '@/lib/poker/cards';
import { cn } from '@/lib/utils';

const GRID = Array.from(GRID_RANKS, (r1, i) =>
  Array.from(GRID_RANKS, (r2, j) => (i === j ? r1 + r2 : i < j ? `${r1}${r2}s` : `${r2}${r1}o`)),
);
const ALL = GRID.flat();
const BROADWAY = 'AKQJT';

/** One-tap groups of hands; a group already fully selected is removed instead. */
const PRESETS: { label: string; hands: string[] }[] = [
  { label: 'Paires', hands: ALL.filter((h) => h.length === 2) },
  { label: 'Broadways', hands: ALL.filter((h) => BROADWAY.includes(h[0]) && BROADWAY.includes(h[1])) },
  { label: 'Assorties', hands: ALL.filter((h) => h.endsWith('s')) },
];

interface StartingHandsPickerProps {
  value: string[];
  onChange: (value: string[]) => void;
  /** Cells fill the width (filter panels); always the case on phones. */
  fill?: boolean;
}

/** 13x13 grid (pairs on the diagonal, suited above, offsuit below). Click or drag to toggle. */
export function StartingHandsPicker({ value, onChange, fill }: StartingHandsPickerProps) {
  const selected = new Set(value);
  const drag = useRef<{ add: boolean; set: Set<string> } | null>(null);

  useEffect(() => {
    const stop = () => {
      drag.current = null;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  const apply = (hand: string) => {
    const state = drag.current;
    if (!state || state.set.has(hand) === state.add) return;
    if (state.add) state.set.add(hand);
    else state.set.delete(hand);
    onChange([...state.set]);
  };

  const togglePreset = (hands: string[]) => {
    const next = new Set(value);
    const all = hands.every((h) => next.has(h));
    for (const h of hands) {
      if (all) next.delete(h);
      else next.add(h);
    }
    onChange([...next]);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((p) => {
          const on = p.hands.every((h) => selected.has(h));
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={on}
              onClick={() => togglePreset(p.hands)}
              className={cn(
                'h-7 rounded-full px-3 text-footnote font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:h-9',
                on ? 'bg-primary text-primary-foreground' : 'bg-fill-tertiary hover:bg-fill-secondary',
              )}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange([])}
          disabled={!value.length}
          className="ml-auto h-7 rounded-full px-2 text-footnote text-primary hover:bg-primary/10 disabled:opacity-40 max-md:h-9"
        >
          Effacer
        </button>
      </div>
      <div
        className={cn('grid select-none gap-[3px]', fill ? 'w-full touch-pan-y' : 'w-fit touch-none max-md:w-full max-md:touch-pan-y')}
        style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}
        role="group"
        aria-label="Mains de départ"
      >
        {ALL.map((hand) => {
          const on = selected.has(hand);
          return (
            <button
              key={hand}
              type="button"
              aria-pressed={on}
              onPointerDown={(e) => {
                e.preventDefault();
                drag.current = { add: !on, set: new Set(value) };
                apply(hand);
              }}
              onPointerEnter={() => apply(hand)}
              className={cn(
                'flex items-center justify-center rounded-[5px] font-semibold tabular-nums tracking-tight transition-colors',
                // Phones always get the fluid grid (the popover becomes a sheet there).
                fill ? 'aspect-square text-[9px]' : 'h-7 w-[34px] text-[11px] max-md:aspect-square max-md:h-auto max-md:w-auto max-md:text-[9px]',
                on
                  ? 'bg-primary text-primary-foreground'
                  : hand.length === 2
                    ? 'bg-fill text-foreground hover:bg-fill-secondary'
                    : hand.endsWith('s')
                      ? 'bg-fill-tertiary text-foreground/80 hover:bg-fill-secondary'
                      : 'bg-fill-quaternary text-muted-foreground hover:bg-fill-secondary',
              )}
            >
              {hand}
            </button>
          );
        })}
      </div>
      <p className="text-footnote text-muted-foreground">
        {value.length
          ? `${value.length} main${value.length > 1 ? 's' : ''} sélectionnée${value.length > 1 ? 's' : ''}`
          : 'Aucune sélection : toutes les mains sont incluses.'}
      </p>
    </div>
  );
}

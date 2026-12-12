'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SegmentedProps<T extends string> {
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  /** Stretches over the available width (segments stay equal). */
  fill?: boolean;
  size?: 'sm' | 'md';
  'aria-label'?: string;
  className?: string;
}

/**
 * Segmented control: equal-width segments sized on the longest label, a sliding thumb on the selected one.
 * Keep it to about five closely related choices; use a pop-up button beyond.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  fill,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: SegmentedProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const found = options.findIndex((o) => o.value === value);
  const index = Math.max(found, 0);
  const count = options.length;

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    const target = e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : step ? (index + step + count) % count : -1;
    if (target < 0) return;
    e.preventDefault();
    onChange(options[target].value);
    buttons.current[target]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('relative grid shrink-0 rounded-md border border-separator-strong bg-fill-quaternary p-0.5', fill ? 'w-full' : 'w-fit', className)}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {found >= 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-[4px] bg-[rgb(var(--thumb))] shadow-thumb transition-transform duration-200 ease-spring"
          style={{ width: `calc((100% - 4px) / ${count})`, transform: `translateX(${index * 100}%)` }}
        />
      )}
      {options.map((o, i) => {
        const selected = i === found;
        return (
          <button
            key={o.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === index ? 0 : -1}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative z-10 flex min-w-0 items-center justify-center gap-1.5 rounded-[4px] px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
              size === 'sm' ? 'h-6 text-caption' : 'h-7 text-footnote max-md:h-8 max-md:text-subheadline',
              selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span className="inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

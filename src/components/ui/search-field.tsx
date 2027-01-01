'use client';

import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
  autoFocus?: boolean;
}

/** Search field: magnifier, live results while typing, clear button. */
export function SearchField({ value, onChange, placeholder, className, autoFocus }: SearchFieldProps) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground max-md:left-3" />
      <input
        type="search"
        data-autofocus={autoFocus || undefined}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && value && (e.stopPropagation(), onChange(''))}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        className="h-8 w-full rounded-md border border-separator-strong bg-fill-quaternary pl-8 pr-8 text-callout text-foreground transition-shadow placeholder:text-muted-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:h-10 max-md:pl-9 max-md:text-body [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Effacer la recherche"
          className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-tertiary hover:text-muted-foreground max-md:right-2 max-md:size-8"
        >
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
            <circle cx="8" cy="8" r="8" fill="currentColor" />
            <path d="m5.5 5.5 5 5m0-5-5 5" stroke="rgb(var(--card))" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

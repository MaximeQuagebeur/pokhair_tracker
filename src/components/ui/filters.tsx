'use client';

import { useCallback, useRef, useState, type ReactNode, type Ref } from 'react';
import { ChevronDown, SlidersHorizontal, X, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { MenuList, Popover, type MenuOption } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

/** Filter picked from a list of mutually exclusive options. */
export interface ChoiceFilter<T extends string = string> {
  kind: 'choice';
  id: string;
  label: string;
  icon?: LucideIcon;
  value: T;
  defaultValue: T;
  options: readonly MenuOption<T>[];
  onChange(value: T): void;
  /** Look in the filter panels (default: segmented up to 4 options, chips beyond). */
  display?: 'segmented' | 'chips';
  /** Nothing to choose from (yet): left out unless set. */
  hidden?: boolean;
}

/** Filter with its own controls (date range, starting hands grid…). */
export interface CustomFilter {
  kind: 'custom';
  id: string;
  label: string;
  icon?: LucideIcon;
  active: boolean;
  /** Chip text while active. */
  summary: string;
  onClear: () => void;
  /** Body of the chip popover (`inPanel` false, closed by `close`) and of its section in the filter panels. */
  render: (inPanel: boolean, close?: () => void) => ReactNode;
  popoverClassName?: string;
  hidden?: boolean;
}

export type FilterDef = ChoiceFilter | CustomFilter;

export const choiceFilter = <T extends string>(def: Omit<ChoiceFilter<T>, 'kind'>): ChoiceFilter<T> => ({
  kind: 'choice',
  ...def,
});

export const isFilterActive = (f: FilterDef) => (f.kind === 'choice' ? f.value !== f.defaultValue : f.active);
const clearFilter = (f: FilterDef) => (f.kind === 'choice' ? f.onChange(f.defaultValue) : f.onClear());
const activeText = (f: FilterDef) => {
  if (f.kind === 'custom') return f.summary;
  const option = f.options.find((o) => o.value === f.value);
  return option?.short ?? option?.label ?? f.label;
};

const chipClass = (active: boolean, open = false) =>
  cn(
    'inline-flex h-7 shrink-0 items-center rounded-md border text-footnote font-medium transition-colors max-md:h-9 max-md:text-subheadline',
    active
      ? 'bg-primary/[0.12] text-primary dark:bg-primary/20'
      : 'border-separator-strong bg-fill-quaternary text-foreground hover:bg-fill-tertiary',
    open && !active && 'bg-fill-secondary dark:bg-fill-secondary',
  );
const focusRing = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40';

function CountBadge({ count }: { count: number }) {
  return (
    <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-primary px-1 text-caption-2 font-semibold tabular-nums text-primary-foreground">
      {count}
    </span>
  );
}

interface ChipProps {
  def: FilterDef;
  open: boolean;
  onToggle: () => void;
  triggerRef: Ref<HTMLButtonElement>;
}

/** Pop-up chip: the filter name at rest, its value (tinted, with a remove button) once set. */
function Chip({ def, open, onToggle, triggerRef }: ChipProps) {
  const active = isFilterActive(def);
  const Icon = def.icon;
  return (
    <span className={chipClass(active, open)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? `${def.label} : ${activeText(def)}` : def.label}
        onClick={onToggle}
        className={cn(
          'flex h-full min-w-0 items-center gap-1.5 rounded-md pl-2.5',
          active ? 'pr-1' : 'pr-2.5',
          focusRing,
        )}
      >
        {Icon && <Icon className="size-3.5 shrink-0" />}
        <span className="max-w-[15rem] truncate">{active ? activeText(def) : def.label}</span>
        {!active && <ChevronDown className="size-3.5 shrink-0 opacity-50" />}
      </button>
      {active && (
        <button
          type="button"
          onClick={() => clearFilter(def)}
          aria-label={`Retirer le filtre ${def.label}`}
          title="Retirer ce filtre"
          className={cn(
            'mr-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] hover:bg-primary/15',
            focusRing,
          )}
        >
          <X className="size-3.5" strokeWidth={2.5} />
        </button>
      )}
    </span>
  );
}

function FilterChip({ def }: { def: FilterDef }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Chip def={def} open={open} onToggle={() => setOpen((o) => !o)} triggerRef={trigger} />
      {open && (
        <Popover
          anchorRef={trigger}
          title={def.label}
          onClose={close}
          className={def.kind === 'custom' ? def.popoverClassName : undefined}
        >
          {def.kind === 'choice' ? (
            <MenuList
              label={def.label}
              options={def.options}
              value={def.value}
              onSelect={(v) => {
                def.onChange(v);
                close();
              }}
            />
          ) : (
            def.render(false, close)
          )}
        </Popover>
      )}
    </>
  );
}

/** Options of a choice filter laid out inline (filter panels). */
export function ChoiceControl<T extends string>({ def }: { def: ChoiceFilter<T> }) {
  const display = def.display ?? (def.options.length <= 4 ? 'segmented' : 'chips');
  if (display === 'segmented') {
    return (
      <Segmented
        fill
        aria-label={def.label}
        value={def.value}
        options={def.options}
        onChange={(v) => def.onChange(v)}
      />
    );
  }
  return (
    <div role="radiogroup" aria-label={def.label} className="flex flex-wrap gap-1.5">
      {def.options.map((o) => {
        const on = o.value === def.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => def.onChange(o.value)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-footnote font-medium transition-colors max-md:h-9 max-md:text-subheadline',
              on ? 'bg-primary text-primary-foreground' : 'bg-fill-tertiary text-foreground hover:bg-fill-secondary',
              focusRing,
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function FilterSection({ def }: { def: FilterDef }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-5 items-center justify-between gap-2">
        <h3 className="text-footnote font-semibold text-muted-foreground">{def.label}</h3>
        {isFilterActive(def) && (
          <button
            type="button"
            onClick={() => clearFilter(def)}
            className="rounded text-footnote text-primary hover:underline"
          >
            Effacer
          </button>
        )}
      </div>
      {def.kind === 'choice' ? <ChoiceControl def={def} /> : def.render(true)}
    </section>
  );
}

/** Desktop: secondary filters gathered in one popover. */
function MoreFilters({ defs }: { defs: FilterDef[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const count = defs.filter(isFilterActive).length;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(chipClass(false, open), 'gap-1.5 px-3 max-md:hidden', focusRing)}
      >
        <SlidersHorizontal className="size-3.5" />
        Plus de filtres
        {count > 0 && <CountBadge count={count} />}
      </button>
      {open && (
        <Popover anchorRef={trigger} title="Plus de filtres" onClose={close} className="w-[23rem]">
          <div className="flex flex-col gap-5 p-4">
            {defs.map((d) => (
              <FilterSection key={d.id} def={d} />
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

/** Labelled field of a filter grid: caption above, full-width trigger showing the current value. */
function FilterField({ def }: { def: FilterDef }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const active = isFilterActive(def);
  const Icon = def.icon;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="label-caps !text-[10px] !leading-3">{def.label}</span>
      <div
        className={cn(
          'flex h-8 min-w-0 items-center rounded-md border text-footnote transition-colors',
          active
            ? 'border-primary/40 bg-primary/[0.1] text-primary'
            : 'border-separator-strong bg-fill-quaternary hover:bg-fill-tertiary',
          open && !active && 'bg-fill-tertiary',
        )}
      >
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${def.label} : ${active ? activeText(def) : 'tous'}`}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pl-2',
            active ? 'pr-1' : 'pr-2',
            focusRing,
          )}
        >
          {Icon && <Icon className="size-3.5 shrink-0 opacity-70" />}
          <span className={cn('min-w-0 flex-1 truncate text-left', !active && 'text-muted-foreground')}>
            {active ? activeText(def) : 'Tous'}
          </span>
          {!active && <ChevronDown className="size-3.5 shrink-0 opacity-50" />}
        </button>
        {active && (
          <button
            type="button"
            onClick={() => clearFilter(def)}
            aria-label={`Retirer le filtre ${def.label}`}
            title="Retirer ce filtre"
            className={cn(
              'mr-1 flex size-5 shrink-0 items-center justify-center rounded-[4px] hover:bg-primary/15',
              focusRing,
            )}
          >
            <X className="size-3.5" strokeWidth={2.5} />
          </button>
        )}
      </div>
      {open && (
        <Popover
          anchorRef={trigger}
          title={def.label}
          onClose={close}
          className={def.kind === 'custom' ? def.popoverClassName : undefined}
        >
          {def.kind === 'choice' ? (
            <MenuList
              label={def.label}
              options={def.options}
              value={def.value}
              onSelect={(v) => {
                def.onChange(v);
                close();
              }}
            />
          ) : (
            def.render(false, close)
          )}
        </Popover>
      )}
    </div>
  );
}

/** Desktop side panels: every filter as a labelled field, two per row. */
export function FilterGrid({ filters, className }: { filters: FilterDef[]; className?: string }) {
  const shown = filters.filter((f) => !f.hidden || isFilterActive(f));
  return (
    <div role="group" aria-label="Filtres" className={cn('grid grid-cols-2 gap-x-2 gap-y-2', className)}>
      {shown.map((f) => (
        <FilterField key={f.id} def={f} />
      ))}
    </div>
  );
}

interface FilterBarProps {
  /** Filters shown as chips. */
  filters: FilterDef[];
  /** Secondary filters: a "More filters" popover on desktop (chips once set). */
  more?: FilterDef[];
  onReset?: () => void;
  /** Phones: label of the button closing the filter sheet (e.g. "Afficher 1 234 mains"). */
  resultLabel?: string;
  className?: string;
}

/**
 * Filter toolbar. Each chip opens a menu (or its own controls) and shows the current value once set; phones get a
 * horizontally scrolling row plus a sheet listing every filter.
 */
export function FilterBar({ filters, more = [], onReset, resultLabel, className }: FilterBarProps) {
  const [sheet, setSheet] = useState(false);
  const shown = (f: FilterDef) => !f.hidden || isFilterActive(f);
  const chips = filters.filter(shown);
  const extra = more.filter(shown);
  const all = [...chips, ...extra];
  const activeCount = all.filter(isFilterActive).length;

  return (
    <div
      role="group"
      aria-label="Filtres"
      className={cn(
        'flex items-center gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:py-0.5 max-md:scrollbar-none md:flex-wrap',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setSheet(true)}
        aria-label={activeCount ? `Filtres (${activeCount} actifs)` : 'Filtres'}
        className={cn(chipClass(activeCount > 0), 'gap-1.5 px-3 md:hidden', focusRing)}
      >
        <SlidersHorizontal className="size-4" />
        {activeCount > 0 && <CountBadge count={activeCount} />}
      </button>
      {chips.map((f) => (
        <FilterChip key={f.id} def={f} />
      ))}
      {extra.length > 0 && <MoreFilters defs={extra} />}
      {extra.filter(isFilterActive).map((f) => (
        <FilterChip key={f.id} def={f} />
      ))}
      {activeCount > 0 && onReset && (
        <Button variant="plain" size="sm" onClick={onReset} className="max-md:hidden">
          Réinitialiser
        </Button>
      )}
      {sheet && (
        <Dialog
          title="Filtres"
          onClose={() => setSheet(false)}
          leading={
            onReset && (
              <Button variant="plain" size="sm" className="-ml-2" onClick={onReset} disabled={!activeCount}>
                Réinitialiser
              </Button>
            )
          }
          trailing={
            <Button variant="plain" size="sm" className="-mr-2 font-semibold" onClick={() => setSheet(false)}>
              OK
            </Button>
          }
        >
          <div className="flex flex-col gap-6">
            {all.map((d) => (
              <FilterSection key={d.id} def={d} />
            ))}
          </div>
          {resultLabel && (
            <div className="sticky bottom-0 -mx-4 mt-6 bg-elevated px-4 pt-2">
              <Button variant="prominent" size="lg" className="w-full" onClick={() => setSheet(false)}>
                {resultLabel}
              </Button>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}

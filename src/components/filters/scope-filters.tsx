'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Coins, Layers } from 'lucide-react';
import { ChoiceControl, choiceFilter, type FilterDef } from '@/components/ui/filters';
import { MenuList } from '@/components/ui/popover';
import { DATE_OPTIONS, DEFAULT_SCOPE, GAME_OPTIONS, type ScopeFilters } from '@/lib/poker/filters';
import { cn } from '@/lib/utils';
import { useScopeStore } from '@/stores/useScopeStore';

const LAST_HANDS_PRESETS = [0, 100, 500, 1000, 5000];
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const formatDay = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return y ? dayFormat.format(new Date(y, m - 1, d)) : '';
};
const count = (n: number) => n.toLocaleString('fr-FR');

/** "12 oct. → 25 oct.", "Depuis le 12 oct."… */
function customRangeText({ from, to }: ScopeFilters) {
  if (from && to) return `${formatDay(from)} → ${formatDay(to)}`;
  if (from) return `Depuis le ${formatDay(from)}`;
  if (to) return `Jusqu'au ${formatDay(to)}`;
  return 'Dates personnalisées';
}

export function periodSummary(scope: ScopeFilters) {
  const range =
    scope.date === 'all'
      ? null
      : scope.date === 'custom'
        ? customRangeText(scope)
        : DATE_OPTIONS.find((o) => o.value === scope.date)?.label;
  const last = scope.lastN > 0 ? `${count(scope.lastN)} dernières mains` : null;
  return [range, last].filter(Boolean).join(' · ');
}

function DateField({ label, value, onChange, min, max }: { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 min-w-0 rounded-lg bg-fill-tertiary px-2.5 text-footnote tabular-nums text-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:h-10 max-md:text-body"
      />
    </label>
  );
}

/** "Last N hands": presets and a free value. */
function LastHandsControl({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const custom = value > 0 && !LAST_HANDS_PRESETS.includes(value);
  // What is being typed: "100" on the way to "1000" must not be swallowed by the 100 preset.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dernières mains">
      {LAST_HANDS_PRESETS.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cn(
            'h-7 rounded-full px-2.5 text-footnote font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:h-9 max-md:px-3 max-md:text-subheadline',
            value === n ? 'bg-primary text-primary-foreground' : 'bg-fill-tertiary hover:bg-fill-secondary',
          )}
        >
          {n ? count(n) : 'Toutes'}
        </button>
      ))}
      <input
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        placeholder="Autre"
        aria-label="Nombre de dernières mains"
        value={draft ?? (custom ? value : '')}
        onFocus={() => setDraft(custom ? String(value) : '')}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Math.floor(Number(e.target.value));
          onChange(Number.isFinite(n) && n > 0 ? n : 0);
        }}
        className={cn(
          'h-7 w-20 rounded-full px-3 text-footnote tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:h-9 max-md:text-subheadline',
          custom ? 'bg-primary/15 text-primary' : 'bg-fill-tertiary',
        )}
      />
    </div>
  );
}

function PeriodPicker({ inPanel, lastHands }: { inPanel: boolean; lastHands: boolean }) {
  const scope = useScopeStore((s) => s.scope);
  const setScope = useScopeStore((s) => s.setScope);
  const dates = choiceFilter({
    id: 'date',
    label: 'Période',
    value: scope.date,
    defaultValue: DEFAULT_SCOPE.date,
    options: DATE_OPTIONS,
    onChange: (date) => setScope({ date }),
    display: 'chips',
  });
  return (
    // Popover on desktop (fixed width), sheet on phones (fluid).
    <div className={cn('flex flex-col gap-3', !inPanel && 'md:w-[23.5rem] md:py-1.5')}>
      {inPanel ? <ChoiceControl def={dates} /> : <MenuList label="Période" options={DATE_OPTIONS} value={scope.date} onSelect={(date) => setScope({ date })} />}
      {scope.date === 'custom' && (
        <div className={cn('grid grid-cols-2 gap-2', !inPanel && 'md:px-3')}>
          <DateField label="Du" value={scope.from} max={scope.to || undefined} onChange={(from) => setScope({ from })} />
          <DateField label="Au" value={scope.to} min={scope.from || undefined} onChange={(to) => setScope({ to })} />
        </div>
      )}
      {lastHands && (
        <div className={cn('flex flex-col gap-2 pt-1', !inPanel && 'md:border-t md:px-3 md:pb-2 md:pt-3')}>
          <span className="text-footnote font-semibold text-muted-foreground">Limiter aux dernières mains</span>
          <LastHandsControl value={scope.lastN} onChange={(lastN) => setScope({ lastN })} />
        </div>
      )}
    </div>
  );
}

/**
 * Period (with "last N hands"), game and limit: shared by the dashboard and the hand history.
 * `limits`: limits available for the selected game and room.
 * `lastHands`: false leaves out "last N hands", even when set on another page.
 */
export function useScopeFilters(limits: string[], lastHands = true) {
  const saved = useScopeStore((s) => s.scope);
  const scope = useMemo(() => (lastHands ? saved : { ...saved, lastN: 0 }), [saved, lastHands]);
  const setScope = useScopeStore((s) => s.setScope);
  const resetScope = useScopeStore((s) => s.resetScope);
  const limit = limits.includes(scope.limit) ? scope.limit : 'all';

  const filters = useMemo<FilterDef[]>(
    () => [
      {
        kind: 'custom',
        id: 'period',
        label: 'Période',
        icon: CalendarDays,
        active: scope.date !== 'all' || scope.lastN > 0,
        summary: periodSummary(scope),
        onClear: () => setScope({ date: 'all', from: '', to: '', ...(lastHands ? { lastN: 0 } : {}) }),
        render: (inPanel) => <PeriodPicker inPanel={inPanel} lastHands={lastHands} />,
      },
      choiceFilter({
        id: 'game',
        label: 'Jeu',
        icon: Layers,
        value: scope.game,
        defaultValue: DEFAULT_SCOPE.game,
        options: GAME_OPTIONS,
        onChange: (game) => setScope({ game }),
        display: 'chips',
      }),
      choiceFilter({
        id: 'limit',
        label: 'Limite',
        icon: Coins,
        value: limit,
        defaultValue: 'all',
        options: [{ value: 'all', label: 'Toutes les limites' }, ...limits.map((l) => ({ value: l, label: l }))],
        onChange: (value) => setScope({ limit: value }),
        display: 'chips',
        hidden: !limits.length,
      }),
    ],
    [scope, setScope, limit, limits, lastHands],
  );

  return { scope, limit, filters, resetScope };
}

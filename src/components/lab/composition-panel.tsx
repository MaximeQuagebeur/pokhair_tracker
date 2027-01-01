'use client';

import { useMemo, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import type { RangeView } from '@/components/lab/lab-view';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PopUpButton } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { formatPercent } from '@/lib/lab/analysis';
import { PREFLOP_GROUPS, postflopGroups, type ComboGroup } from '@/lib/lab/composition';
import { COMBO_A, COMBO_B, COMBO_CELL } from '@/lib/lab/engine';
import { cn } from '@/lib/utils';

const GRID_VIEWS = [
  { value: 'standard', label: 'Standard', detail: 'Mains de la range' },
  { value: 'strength', label: 'Force', detail: 'Votre équité' },
] as const;
const UNITS = [
  { value: 'combos', label: '#', title: 'Nombre de combos' },
  { value: 'share', label: '%', title: 'Part de la range' },
] as const;
const combos = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

interface CompositionPanelProps {
  view: RangeView;
  board: readonly number[];
  /** Colors the grid with the hero's equity against each hand rather than with its weight. */
  showEquity: boolean;
  onShowEquity: (on: boolean) => void;
  /** Writes the combos left in each cell of the grid. */
  showCounts: boolean;
  onShowCounts: (on: boolean) => void;
  onToggle: (ids: number[]) => void;
  onHover: (highlight: { cells: ReadonlySet<number>; color: string } | null) => void;
}

/** What the range is made of: starting hands preflop, made hands and draws on a board. Each line filters it. */
export function CompositionPanel({ view, board, showEquity, onShowEquity, showCounts, onShowCounts, onToggle, onHover }: CompositionPanelProps) {
  const { reaching, weights, frequencies, total } = view;
  const preflop = board.length === 0;
  const [unit, setUnit] = useState<'combos' | 'share'>('combos');
  const groups = useMemo(() => (preflop ? PREFLOP_GROUPS : postflopGroups(reaching, board, COMBO_A, COMBO_B)), [preflop, reaching, board]);
  const weightOf = (ids: number[]) => ids.reduce((sum, id) => sum + weights[id], 0);
  const bar = groups.map((group) => ({ group, share: total ? weightOf(group.ids) / total : 0 })).filter((item) => item.share > 0);

  const highlight = (group: ComboGroup) =>
    onHover({ cells: new Set(group.ids.filter((id) => weights[id] > 0).map((id) => COMBO_CELL[id])), color: group.color });

  const row = (group: ComboGroup, nested: boolean) => {
    const weight = weightOf(group.ids);
    const before = group.ids.reduce((sum, id) => sum + reaching[id], 0);
    // The opening range is built from scratch: its lines can add hands that are not in it yet.
    const ids = view.target.opening ? group.ids : group.ids.filter((id) => reaching[id] > 0);
    const on = ids.filter((id) => frequencies[id] > 0).length;
    const status = !on ? 'off' : on === ids.length ? 'on' : 'mixed';
    const Icon = status === 'on' ? Check : Minus;
    return (
      <button
        key={group.key}
        type="button"
        role="checkbox"
        aria-checked={status === 'mixed' ? 'mixed' : status === 'on'}
        disabled={!ids.length}
        onClick={() => onToggle(ids)}
        onPointerEnter={() => highlight(group)}
        onPointerLeave={() => onHover(null)}
        className={cn(
          'flex h-[22px] w-full items-center gap-2 rounded-[4px] px-1 text-left text-footnote transition-colors hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 max-md:h-8',
          nested ? 'pl-6 text-muted-foreground' : 'font-medium',
        )}
      >
        <span
          className={cn(
            'flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border',
            status === 'off' ? 'border-separator-strong' : 'border-transparent bg-primary text-primary-foreground',
          )}
        >
          {status !== 'off' && <Icon className="size-2.5" strokeWidth={4} />}
        </span>
        <span className={cn('min-w-0 truncate', nested ? 'flex-1' : preflop ? 'w-12 shrink-0' : 'w-[100px] shrink-0', status === 'off' && 'text-tertiary line-through')}>
          {group.label}
        </span>
        {!nested && (
          <span className="h-1.5 min-w-4 flex-1 overflow-hidden rounded-full bg-fill-tertiary">
            <span className="block h-full rounded-full" style={{ width: `${total ? (weight / total) * 100 : 0}%`, backgroundColor: group.color }} />
          </span>
        )}
        <span className="min-w-8 shrink-0 text-right tabular-nums">
          {unit === 'share' ? (
            formatPercent(total ? weight / total : 0, nested ? 1 : 0)
          ) : (
            <>
              {combos(weight)}
              {weight < before - 0.05 && !preflop && <span className="font-normal text-tertiary"> / {combos(before)}</span>}
            </>
          )}
        </span>
      </button>
    );
  };

  if (!groups.length) return null;
  return (
    <Card className="flex shrink-0 flex-col gap-2.5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="text-footnote text-muted-foreground">
          <span className="text-callout font-semibold tabular-nums text-foreground">{combos(total)}</span> / {combos(view.reachingTotal)} combos
        </p>
        <span className="flex items-center gap-1.5">
          <PopUpButton
            label="Affichage de la grille"
            size="sm"
            align="end"
            value={showEquity ? 'strength' : 'standard'}
            options={GRID_VIEWS}
            onChange={(value) => onShowEquity(value === 'strength')}
          />
          <Button
            variant="gray"
            size="sm"
            onClick={() => onShowCounts(!showCounts)}
            aria-pressed={showCounts}
            title="Afficher les combos restants dans la grille"
            className={cn(showCounts && 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary')}
          >
            Combos
          </Button>
          <Segmented aria-label="Unité" size="sm" value={unit} options={UNITS} onChange={setUnit} />
        </span>
      </div>

      <div className="flex h-6 shrink-0 gap-px overflow-hidden rounded-[5px] bg-fill-tertiary" onPointerLeave={() => onHover(null)}>
        {bar.map(({ group, share }) => (
          <span
            key={group.key}
            title={`${group.label} : ${formatPercent(share)}`}
            onPointerEnter={() => highlight(group)}
            className="flex min-w-0 items-center justify-center overflow-hidden text-caption font-semibold text-white transition-[filter] hover:brightness-125"
            style={{ width: `${share * 100}%`, backgroundColor: group.color }}
          >
            {share > 0.17 ? (
              <span className="truncate px-1">
                {group.label} {formatPercent(share, 0)}
              </span>
            ) : (
              share > 0.08 && formatPercent(share, 0)
            )}
          </span>
        ))}
      </div>

      <div className="gap-x-5 sm:columns-2">
        {groups.map((group) => (
          <div key={group.key} className="break-inside-avoid pb-1">
            {row(group, false)}
            {group.children.map((child) => row(child, true))}
          </div>
        ))}
      </div>
    </Card>
  );
}

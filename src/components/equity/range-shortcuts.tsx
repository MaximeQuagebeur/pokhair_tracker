'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { PRESET_RANGES, TABLE_SIZES, type TableSize } from '@/lib/equity/presets';
import { formatPercent } from '@/lib/lab/analysis';
import { CELL_COMBOS, CELLS, COMBOS, parseWeights, sumWeights, type Weights } from '@/lib/lab/engine';

const combosOf = (test: (row: number, col: number) => boolean) =>
  Array.from({ length: CELLS }, (_, cell) => cell).flatMap((cell) => (test(Math.floor(cell / 13), cell % 13) ? CELL_COMBOS[cell] : []));
/** Hands added to the range at once. */
const FAMILIES = [
  { label: 'Paires', ids: combosOf((row, col) => row === col) },
  { label: 'Suited', ids: combosOf((row, col) => row < col) },
  { label: 'Offsuit', ids: combosOf((row, col) => row > col) },
  { label: 'Broadways', ids: combosOf((row, col) => row < 5 && col < 5) },
];

interface RangeShortcutsProps {
  onLoad: (range: Weights, name: string) => void;
  onAdd: (ids: number[]) => void;
}

/** Ready-made ranges by position, and whole families of hands. */
export function RangeShortcuts({ onLoad, onAdd }: RangeShortcutsProps) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<TableSize>('6');
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const presets = useMemo(
    () =>
      PRESET_RANGES[size].map((preset) => {
        const { weights } = parseWeights(preset.range);
        return { ...preset, weights, share: sumWeights(weights) / COMBOS };
      }),
    [size],
  );
  return (
    <>
      <Button ref={trigger} variant="tinted" size="sm" onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
        Range par position
        <ChevronDown className="opacity-60" />
      </Button>
      {open && (
        <Popover anchorRef={trigger} title="Range par position" onClose={close}>
          <div className="flex flex-col gap-2 p-2 max-md:p-0 md:w-64">
            <Segmented aria-label="Taille de la table" size="sm" fill value={size} options={TABLE_SIZES} onChange={setSize} />
            <ul>
              {presets.map(({ position, detail, weights, share }) => (
                <li key={position}>
                  <button
                    type="button"
                    onClick={() => {
                      onLoad(weights, `${position} ${size}-max`);
                      close();
                    }}
                    className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-footnote transition-colors hover:bg-fill-tertiary focus-visible:bg-fill-tertiary focus-visible:outline-none max-md:min-h-11 max-md:items-center"
                  >
                    <span className="font-semibold">{position}</span>
                    <span className="text-caption text-muted-foreground">{detail}</span>
                    <span className="ml-auto tabular-nums text-muted-foreground">{formatPercent(share)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Popover>
      )}
      <span className="flex flex-wrap items-center gap-1 md:ml-auto">
        {FAMILIES.map(({ label, ids }) => (
          <Button key={label} variant="ghost" size="sm" onClick={() => onAdd(ids)} title={`Ajouter : ${label.toLowerCase()}`} className="px-2">
            {label}
          </Button>
        ))}
      </span>
    </>
  );
}

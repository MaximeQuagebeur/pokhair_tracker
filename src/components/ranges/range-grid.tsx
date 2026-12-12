'use client';

import { useRef, type PointerEvent, type CSSProperties } from 'react';
import { rangeCombos, rangeLabel, rectangleCells } from '@/lib/ranges/engine';
import type { RangeData, RangeLibrary } from '@/lib/ranges/types';
import { cn } from '@/lib/utils';

interface RangeGridProps {
  library: RangeLibrary;
  data: RangeData | null;
  readOnly?: boolean;
  size?: number;
  anchor: React.MutableRefObject<number | null>;
  onPaint: (cells: number[], erase: boolean) => void;
  onStrokeStart: () => void;
  onStrokeCell: (index: number, erase: boolean) => void;
  onStrokeEnd: () => void;
  onHover: (index: number) => void;
}

function styleOf(library: RangeLibrary, data: RangeData | null, index: number): CSSProperties {
  const fills = data?.f[index];
  const frame = data?.b[index] ? library.cats.find((category) => category.id === data.b[index]) : null;
  const style: CSSProperties = {};
  if (fills) {
    let offset = 0;
    const stops: string[] = [];
    for (const category of library.cats) {
      const value = fills[category.id] ?? 0;
      if (value <= 0) continue;
      const from = Math.round(offset * 1000) / 10;
      const to = Math.round((offset + value) * 1000) / 10;
      stops.push(`${category.color} ${from}% ${to}%`);
      offset += value;
    }
    if (offset < 0.999) stops.push(`rgb(var(--background)) ${Math.round(offset * 1000) / 10}% 100%`);
    style.background = `linear-gradient(to top, ${stops.join(', ')})`;
  } else style.background = 'rgb(var(--background))';
  if (frame) {
    style.boxShadow = `inset 0 0 0 3px ${frame.color}, inset 0 0 0 4px rgb(0 0 0 / 0.22)`;
  }
  return style;
}

/** Interactive 13x13 range chart. Pointer strokes are batched by the parent into a single undo step. */
export function RangeGrid({ library, data, readOnly = false, size, anchor, onPaint, onStrokeStart, onStrokeCell, onStrokeEnd, onHover }: RangeGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; erase: boolean } | null>(null);
  const seen = useRef(new Set<number>());

  const atPointer = (event: PointerEvent) => {
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-range-cell]');
    if (!element || !root.current?.contains(element)) return null;
    return Number(element.dataset.rangeCell);
  };

  const hoverEnabled = () =>
    !readOnly || !window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;

  const paintAt = (index: number, erase: boolean) => {
    if (seen.current.has(index)) return;
    seen.current.add(index);
    onStrokeCell(index, erase);
    onHover(index);
  };

  const end = (event: PointerEvent) => {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    seen.current.clear();
    onStrokeEnd();
  };

  return (
    <div
      ref={root}
      role="grid"
      aria-label="Grille de range 13 par 13"
      onContextMenu={(event) => readOnly ? undefined : event.preventDefault()}
      onPointerMove={(event) => {
        if (readOnly) {
          if (!hoverEnabled()) return;
          const index = atPointer(event);
          if (index !== null) onHover(index);
          return;
        }
        const index = atPointer(event);
        if (index === null) return;
        if (pointer.current?.id === event.pointerId) paintAt(index, pointer.current.erase);
        onHover(index);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onPointerLeave={(event) => {
        if (!event.buttons) end(event);
      }}
      style={size ? { width: `${size}px`, maxWidth: '100%' } : undefined}
      className={cn(
        'grid w-full select-none grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]',
        readOnly ? 'max-w-[1120px]' : 'max-w-[1040px] touch-none',
      )}
    >
      {Array.from({ length: 169 }, (_, index) => {
        const fill = data?.f[index];
        const total = fill ? Object.values(fill).reduce((sum, value) => sum + value, 0) : 0;
        return (
          <button
            key={index}
            type="button"
            role="gridcell"
            data-range-cell={index}
            title={`${rangeLabel(index)} · ${rangeCombos(index)} combos`}
            style={styleOf(library, data, index)}
            disabled={readOnly}
            onPointerDown={(event) => {
              if (readOnly) return;
              event.preventDefault();
              const erase = event.button === 2 || event.altKey;
              if (event.shiftKey && anchor.current !== null) {
                onPaint(rectangleCells(anchor.current, index), erase);
                anchor.current = index;
                return;
              }
              if (pointer.current) return;
              pointer.current = { id: event.pointerId, erase };
              seen.current.clear();
              event.currentTarget.setPointerCapture(event.pointerId);
              onStrokeStart();
              paintAt(index, erase);
              anchor.current = index;
            }}
            onPointerEnter={() => {
              if (hoverEnabled()) onHover(index);
            }}
            className={cn(
              'relative aspect-square overflow-hidden rounded-[5px] border border-transparent font-semibold text-white transition-[border-color,filter,transform] [text-shadow:0_1px_1px_rgb(0_0_0/0.55)]',
              readOnly ? 'cursor-default' : 'hover:z-10 hover:border-foreground active:scale-[0.96]',
              !fill && 'text-tertiary [text-shadow:none]',
              fill && total < 0.999 && '[text-shadow:0_0_3px_rgb(0_0_0/0.8)]',
              'text-[9px] sm:text-[10px] xl:text-[12px]',
            )}
          >
            {rangeLabel(index)}
          </button>
        );
      })}
    </div>
  );
}

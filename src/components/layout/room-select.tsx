'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { RoomLogo } from '@/components/layout/room-logo';
import type { RoomFilter } from '@/lib/poker/filters';
import { cn } from '@/lib/utils';
import { useRoomStore } from '@/stores/useRoomStore';

export const ROOM_LABELS: Record<RoomFilter, string> = {
  all: 'Toutes les rooms',
  winamax: 'Winamax',
  betclic: 'Betclic',
};
/** Shorter name for the phone pill. */
const PILL_LABELS: Record<RoomFilter, string> = { ...ROOM_LABELS, all: 'Toutes' };
const ORDER: RoomFilter[] = ['all', 'winamax', 'betclic'];

/** Global room dropdown: a quiet text row in the sidebar, a small pill in the phone page headers. */
export function RoomSelect({ variant = 'sidebar', className }: { variant?: 'sidebar' | 'pill'; className?: string }) {
  const room = useRoomStore((s) => s.room);
  const setRoom = useRoomStore((s) => s.setRoom);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pill = variant === 'pill';

  useEffect(() => {
    void useRoomStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Room : ${ROOM_LABELS[room]}`}
        className={cn(
          'flex items-center text-xs text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          pill
            ? 'h-7 gap-1.5 rounded-full bg-secondary/60 pl-2 pr-1.5 font-medium active:scale-95'
            : 'h-8 w-full gap-3 rounded-md px-3 hover:bg-accent/60 hover:text-foreground',
          open && !pill && 'bg-accent/60 text-foreground',
        )}
      >
        <RoomLogo room={room} className="size-4" />
        <span className="truncate">{pill ? PILL_LABELS[room] : ROOM_LABELS[room]}</span>
        <ChevronDown
          className={cn('size-3 shrink-0 opacity-60 transition-transform', !pill && 'ml-auto', open && 'rotate-180')}
        />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Room"
          className={cn(
            'absolute top-full z-50 mt-1 rounded-md border bg-card p-1 shadow-lg',
            pill ? 'right-0 w-48 rounded-xl' : 'inset-x-0',
          )}
        >
          {ORDER.map((value) => (
            <li key={value}>
              <button
                type="button"
                role="option"
                aria-selected={room === value}
                onClick={() => {
                  setRoom(value);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded px-2 text-left transition-colors hover:bg-accent',
                  pill ? 'py-2.5 text-sm' : 'py-1.5 text-xs',
                  room === value ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                <RoomLogo room={value} className="size-4" />
                <span className="flex-1">{ROOM_LABELS[value]}</span>
                {room === value && <Check className="size-3.5 text-primary" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

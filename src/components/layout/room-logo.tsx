import type { ComponentType } from 'react';
import { Layers } from 'lucide-react';
import type { RoomFilter } from '@/lib/poker/filters';
import type { Room } from '@/lib/poker/types';
import { cn } from '@/lib/utils';

interface MarkProps {
  className?: string;
}

/** Winamax badge (original monogram in the room's colours; swap the SVG to use the official artwork). */
function WinamaxMark({ className }: MarkProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn('shrink-0', className)} role="img" aria-label="Winamax">
      <rect width="24" height="24" rx="5.5" fill="#e11d2e" />
      <path
        d="M4.5 7.5 8 16.5l4-7 4 7 3.5-9"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Betclic badge (original monogram in the room's colours; swap the SVG to use the official artwork). */
function BetclicMark({ className }: MarkProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn('shrink-0', className)} role="img" aria-label="Betclic">
      {/* Faint outline so the dark badge stays visible on dark backgrounds. */}
      <rect x=".5" y=".5" width="23" height="23" rx="5" fill="#1b1b20" stroke="#fff" strokeOpacity=".18" />
      <path
        d="M8 6.5v11M8 6.5h4.5a2.75 2.75 0 0 1 0 5.5H8m4.5 0a2.75 2.75 0 0 1 0 5.5H8"
        fill="none"
        stroke="#f0293e"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const MARKS: Record<Room, ComponentType<MarkProps>> = {
  winamax: WinamaxMark,
  betclic: BetclicMark,
};

/** Logo of a room; `all` shows a neutral icon. Sized with `className` (e.g. `size-4`). */
export function RoomLogo({ room, className }: { room: RoomFilter; className?: string }) {
  if (room === 'all') return <Layers aria-hidden className={cn('shrink-0 text-muted-foreground', className)} />;
  const Mark = MARKS[room];
  return <Mark className={className} />;
}

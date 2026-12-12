'use client';

import { RoomLogo } from '@/components/layout/room-logo';
import { PopUpButton, type MenuOption } from '@/components/ui/popover';
import type { RoomFilter } from '@/lib/poker/filters';
import { cn } from '@/lib/utils';
import { useRoomStore } from '@/stores/useRoomStore';

export const ROOM_LABELS: Record<RoomFilter, string> = {
  all: 'Toutes les rooms',
  winamax: 'Winamax',
  betclic: 'Betclic',
};

const ROOM_MENU: MenuOption<RoomFilter>[] = (['all', 'winamax', 'betclic'] as const).map((room) => ({
  value: room,
  label: ROOM_LABELS[room],
  icon: <RoomLogo room={room} className="size-4" />,
}));
/** The phone pill keeps a short label. */
const PILL_MENU = ROOM_MENU.map((o) => (o.value === 'all' ? { ...o, short: 'Toutes' } : o));

/** Global room filter: a full-width pop-up button in the sidebar, a small pill in the phone page headers. */
export function RoomSelect({ variant = 'sidebar', className }: { variant?: 'sidebar' | 'pill'; className?: string }) {
  const room = useRoomStore((s) => s.room);
  const setRoom = useRoomStore((s) => s.setRoom);
  const pill = variant === 'pill';
  return (
    <PopUpButton
      label="Room"
      value={room}
      options={pill ? PILL_MENU : ROOM_MENU}
      onChange={setRoom}
      size={pill ? 'sm' : 'md'}
      align={pill ? 'end' : 'start'}
      className={cn(!pill && 'h-9 w-full justify-start gap-2 rounded-md border border-separator-strong bg-fill-quaternary px-2.5 [&>span:last-of-type]:flex-1 [&>span:last-of-type]:text-left', className)}
    />
  );
}

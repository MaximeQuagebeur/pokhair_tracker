import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RoomFilter } from '@/lib/poker/filters';

interface RoomState {
  room: RoomFilter;
  setRoom: (room: RoomFilter) => void;
}

/** Room chosen in the sidebar (page headers on phones), applied to every page. */
export const useRoomStore = create<RoomState>()(
  persist(
    (set) => ({
      room: 'all',
      setRoom: (room) => set({ room }),
    }),
    // Rehydrated on mount by StoreHydration to keep the static pre-render and the first client render identical.
    { name: 'pokhair-room', skipHydration: true },
  ),
);

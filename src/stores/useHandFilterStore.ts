import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ReplayUnit } from '@/lib/poker/actionEngine';
import { DEFAULT_HAND_SEARCH, type HandSearchFilters } from '@/lib/poker/hand-search';

interface HandFilterState {
  filters: HandSearchFilters;
  /** Hand opened in the replayer. */
  selectedHandId: string | null;
  /** Hands the phone replayer steps through (player directory); null = the /hands filters. */
  replayQueue: string[] | null;
  replayerUnit: ReplayUnit;
  soundOn: boolean;
  setFilter: <K extends keyof HandSearchFilters>(key: K, value: HandSearchFilters[K]) => void;
  resetFilters: () => void;
  /** Keeps the current replay queue. */
  selectHand: (id: string | null) => void;
  replayHands: (id: string, queue: string[] | null) => void;
  setReplayerUnit: (unit: ReplayUnit) => void;
  toggleSound: () => void;
}

export const useHandFilterStore = create<HandFilterState>()(
  persist(
    (set) => ({
      filters: DEFAULT_HAND_SEARCH,
      selectedHandId: null,
      replayQueue: null,
      replayerUnit: 'stake',
      soundOn: true,
      setFilter: (key, value) =>
        set((s) => ({
          filters: { ...s.filters, [key]: value, ...(key === 'game' ? { limit: 'all' } : {}) },
        })),
      resetFilters: () => set({ filters: DEFAULT_HAND_SEARCH }),
      selectHand: (id) => set({ selectedHandId: id }),
      replayHands: (id, queue) => set({ selectedHandId: id, replayQueue: queue }),
      setReplayerUnit: (replayerUnit) => set({ replayerUnit }),
      toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
    }),
    // Only the replayer unit survives sessions; rehydrated on mount like the dashboard store.
    {
      name: 'pokhair-replayer',
      skipHydration: true,
      partialize: (s) => ({ replayerUnit: s.replayerUnit }),
    },
  ),
);

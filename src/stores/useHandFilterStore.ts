import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ReplayUnit } from '@/lib/poker/actionEngine';
import { DEFAULT_HAND_FILTERS, type HandOnlyFilters } from '@/lib/poker/hand-search';

interface HandFilterState {
  /** Filters of the hand history only; period, game, limit and last N hands are in useScopeStore. */
  filters: HandOnlyFilters;
  /** Hand opened in the replayer. */
  selectedHandId: string | null;
  /** Hands the phone replayer steps through (player directory); null = the /hands filters. */
  replayQueue: string[] | null;
  replayerUnit: ReplayUnit;
  soundOn: boolean;
  setFilter: <K extends keyof HandOnlyFilters>(key: K, value: HandOnlyFilters[K]) => void;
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
      filters: DEFAULT_HAND_FILTERS,
      selectedHandId: null,
      replayQueue: null,
      replayerUnit: 'stake',
      soundOn: true,
      setFilter: (key, value) => set((s) => ({ filters: { ...s.filters, [key]: value } })),
      resetFilters: () => set({ filters: DEFAULT_HAND_FILTERS }),
      selectHand: (id) => set({ selectedHandId: id }),
      replayHands: (id, queue) => set({ selectedHandId: id, replayQueue: queue }),
      setReplayerUnit: (replayerUnit) => set({ replayerUnit }),
      toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
    }),
    // Only the replayer unit survives sessions; rehydrated on mount (StoreHydration).
    {
      name: 'pokhair-replayer',
      skipHydration: true,
      partialize: (s) => ({ replayerUnit: s.replayerUnit }),
    },
  ),
);

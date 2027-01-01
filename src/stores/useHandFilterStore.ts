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
  /** Shows from the first street the opponents' cards revealed later in the hand. */
  revealCards: boolean;
  /** Hides results (net, winnings) to review a hand without bias. */
  hideResults: boolean;
  /** Blurs the action log, to think about a hand or share it without its course. */
  hideLog: boolean;
  /** Delay between two steps in autoplay, in ms. */
  replaySpeed: number;
  setFilter: <K extends keyof HandOnlyFilters>(key: K, value: HandOnlyFilters[K]) => void;
  resetFilters: () => void;
  /** Keeps the current replay queue. */
  selectHand: (id: string | null) => void;
  replayHands: (id: string, queue: string[] | null) => void;
  setReplayerUnit: (unit: ReplayUnit) => void;
  toggleSound: () => void;
  toggleRevealCards: () => void;
  toggleHideResults: () => void;
  toggleHideLog: () => void;
  setReplaySpeed: (ms: number) => void;
}

export const useHandFilterStore = create<HandFilterState>()(
  persist(
    (set) => ({
      filters: DEFAULT_HAND_FILTERS,
      selectedHandId: null,
      replayQueue: null,
      replayerUnit: 'stake',
      soundOn: true,
      revealCards: false,
      hideResults: false,
      hideLog: false,
      replaySpeed: 1100,
      setFilter: (key, value) => set((s) => ({ filters: { ...s.filters, [key]: value } })),
      resetFilters: () => set({ filters: DEFAULT_HAND_FILTERS }),
      selectHand: (id) => set({ selectedHandId: id }),
      replayHands: (id, queue) => set({ selectedHandId: id, replayQueue: queue }),
      setReplayerUnit: (replayerUnit) => set({ replayerUnit }),
      toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
      toggleRevealCards: () => set((s) => ({ revealCards: !s.revealCards })),
      toggleHideResults: () => set((s) => ({ hideResults: !s.hideResults })),
      toggleHideLog: () => set((s) => ({ hideLog: !s.hideLog })),
      setReplaySpeed: (replaySpeed) => set({ replaySpeed }),
    }),
    // Replayer display options survive sessions; rehydrated on mount (StoreHydration).
    {
      name: 'pokhair-replayer',
      skipHydration: true,
      partialize: (s) => ({ replayerUnit: s.replayerUnit, revealCards: s.revealCards, hideResults: s.hideResults, replaySpeed: s.replaySpeed }),
    },
  ),
);

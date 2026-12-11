import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SCOPE, type ScopeFilters } from '@/lib/poker/filters';

interface ScopeState {
  scope: ScopeFilters;
  /** Changing the game resets the limit (limits differ from one game to another). */
  setScope: (patch: Partial<ScopeFilters>) => void;
  resetScope: () => void;
}

/** Period, game, limit and "last N hands": shared by the dashboard and the hand history, like the room. */
export const useScopeStore = create<ScopeState>()(
  persist(
    (set) => ({
      scope: DEFAULT_SCOPE,
      setScope: (patch) =>
        set((s) => ({
          scope: { ...s.scope, ...patch, ...(patch.game && patch.game !== s.scope.game && !patch.limit ? { limit: 'all' } : {}) },
        })),
      resetScope: () => set({ scope: DEFAULT_SCOPE }),
    }),
    // Rehydrated on mount (StoreHydration) to keep the static pre-render and the first client render identical.
    {
      name: 'pokhair-scope',
      skipHydration: true,
      // Filters added later get their default value.
      merge: (saved, current) => ({ ...current, scope: { ...DEFAULT_SCOPE, ...(saved as Partial<ScopeState> | undefined)?.scope } }),
    },
  ),
);

export const isDefaultScope = (scope: ScopeFilters) =>
  (Object.keys(DEFAULT_SCOPE) as (keyof ScopeFilters)[]).every((k) => scope[k] === DEFAULT_SCOPE[k]);

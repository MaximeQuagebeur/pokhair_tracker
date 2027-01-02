import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { configWith, sanitizeRules, type RuleKey, type RuleOverrides } from '@/lib/poker/profile-rules';

interface ProfileRulesState {
  overrides: RuleOverrides;
  setRule: (key: RuleKey, value: number) => void;
  /** Back to the default thresholds, all of them without `keys`. */
  resetRules: (keys?: readonly RuleKey[]) => void;
}

/** Thresholds of the automatic profiles changed in the settings of this device. */
export const useProfileRulesStore = create<ProfileRulesState>()(
  persist(
    (set) => ({
      overrides: {},
      setRule: (key, value) => set((s) => ({ overrides: sanitizeRules({ ...s.overrides, [key]: value }) })),
      resetRules: (keys) =>
        set((s) => ({ overrides: keys ? (Object.fromEntries(Object.entries(s.overrides).filter(([key]) => !keys.includes(key as RuleKey))) as RuleOverrides) : {} })),
    }),
    // Rehydrated on mount by StoreHydration to keep the static pre-render and the first client render identical.
    {
      name: 'pokhair-profile-rules',
      skipHydration: true,
      merge: (saved, current) => ({ ...current, overrides: sanitizeRules((saved as Partial<ProfileRulesState> | undefined)?.overrides) }),
    },
  ),
);

/** Configuration of the profile engine, with the user's thresholds. */
export function useTaggingConfig() {
  const overrides = useProfileRulesStore((s) => s.overrides);
  return useMemo(() => configWith(overrides), [overrides]);
}

'use client';

import { useEffect } from 'react';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { useHandFilterStore } from '@/stores/useHandFilterStore';
import { useProfileRulesStore } from '@/stores/useProfileRulesStore';
import { useRoomStore } from '@/stores/useRoomStore';
import { useScopeStore } from '@/stores/useScopeStore';

/**
 * Reads the persisted stores once mounted: they skip the automatic hydration so the static pre-render and the
 * first client render stay identical.
 */
export function StoreHydration() {
  useEffect(() => {
    void useRoomStore.persist.rehydrate();
    void useScopeStore.persist.rehydrate();
    void useDashboardStore.persist.rehydrate();
    void useHandFilterStore.persist.rehydrate();
    void useProfileRulesStore.persist.rehydrate();
  }, []);
  return null;
}

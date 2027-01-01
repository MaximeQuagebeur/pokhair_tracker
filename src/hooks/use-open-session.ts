'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { SessionFilter } from '@/lib/poker/hand-search';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const startFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** "12/03/26 20:15 → 22:40". */
export const sessionLabel = (start: number, end: number) =>
  `${startFormat.format(start)} → ${(new Date(start).toDateString() === new Date(end).toDateString() ? timeFormat : startFormat).format(end)}`;

/** Opens the hand history on the hands of a session. The filters shared between pages stay as they are. */
export function useOpenSession() {
  const router = useRouter();
  return useCallback(
    (session: SessionFilter) => {
      const { resetFilters, setFilter, selectHand } = useHandFilterStore.getState();
      resetFilters();
      setFilter('session', session);
      selectHand(null);
      router.push('/hands/');
    },
    [router],
  );
}

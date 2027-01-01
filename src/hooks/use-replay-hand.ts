'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import type { HandRecord } from '@/lib/poker/types';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

/** Opens a hand in the replayer: within the history on desktop, on its own page on phones. */
export function useReplayHand() {
  const router = useRouter();
  return useCallback(
    (hand: HandRecord) => {
      useHandFilterStore.getState().replayHands(hand.id, null);
      router.push(window.matchMedia(MOBILE_QUERY).matches ? '/replayer/' : '/hands/');
    },
    [router],
  );
}

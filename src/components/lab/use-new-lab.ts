'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

/** Opens an empty lab. It is only stored once edited, so opening one by mistake leaves nothing behind. */
export function useNewLab() {
  const router = useRouter();
  return useCallback(() => router.push(`/lab/?new=${crypto.randomUUID()}`), [router]);
}

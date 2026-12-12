'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'error';
interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

const DURATION_MS = 2400;
const listeners = new Set<(toast: Toast) => void>();
let nextId = 0;

/** Brief confirmation (HUD) of an action that has no other visible result, e.g. a copy to the clipboard. */
export function toast(message: string, tone: Tone = 'success') {
  const item = { id: ++nextId, message, tone };
  listeners.forEach((listener) => listener(item));
}

/** Renders the toasts; mounted once in the root layout. */
export function Toaster() {
  const [current, setCurrent] = useState<Toast | null>(null);

  useEffect(() => {
    const show = (item: Toast) => setCurrent(item);
    listeners.add(show);
    return () => {
      listeners.delete(show);
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), DURATION_MS);
    return () => clearTimeout(timer);
  }, [current]);

  if (!current) return null;
  const Icon = current.tone === 'success' ? CircleCheck : TriangleAlert;
  return (
    <div
      key={current.id}
      role="status"
      aria-live="polite"
      // Centered with margins, not a translate: the entrance animation animates `transform`.
      className="glass pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[80] mx-auto flex w-fit max-w-[calc(100vw-2rem)] animate-pop-in items-center gap-2 rounded-md px-3.5 py-2 text-footnote shadow-[var(--glass-shadow)] font-medium md:bottom-8"
    >
      <Icon className={cn('size-[18px] shrink-0', current.tone === 'success' ? 'text-positive' : 'text-warning')} />
      <span className="truncate">{current.message}</span>
    </div>
  );
}

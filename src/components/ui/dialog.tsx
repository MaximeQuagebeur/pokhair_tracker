'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { cn } from '@/lib/utils';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** Leading header item on phones (e.g. Reset); placed before `trailing` on desktop. */
  leading?: ReactNode;
  /** Replaces the close button (e.g. a Done button). */
  trailing?: ReactNode;
  /** Desktop width. */
  size?: 'md' | 'lg';
}

/** Drag distance (px) or speed (px/ms) that dismisses the sheet. */
const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 0.7;

/**
 * Modal sheet: centered card on desktop, bottom sheet with a grabber on phones (swipe down to dismiss).
 * Closes on Escape or a press outside. Keep every view of a flow inside one mounted Dialog: the focus returns to
 * what opened it when it closes.
 */
export function Dialog({ title, onClose, children, className, leading, trailing, size = 'md' }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  // What had the focus when the dialog opened, read while rendering: the content may autofocus a field right after.
  const [opener] = useState(() => document.activeElement);
  const [dragY, setDragY] = useState(0);
  const drag = useRef<{ y: number; t: number } | null>(null);

  useEscapeLayer(onClose);

  // Keyboard focus lives in the dialog while it is open (a view change can remove the focused field), so the
  // shortcuts of the page behind it can skip it.
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
  });

  // Back to the opener on close, unless the focus went elsewhere on purpose.
  useEffect(
    () => () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    },
    [opener],
  );

  const onDragStart = (e: PointerEvent) => {
    if (!window.matchMedia(MOBILE_QUERY).matches || (e.target as Element).closest('button, a, input')) return;
    drag.current = { y: e.clientY, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: PointerEvent) => {
    if (drag.current) setDragY(Math.max(0, e.clientY - drag.current.y));
  };
  const onDragEnd = (e: PointerEvent) => {
    if (!drag.current) return;
    const distance = e.clientY - drag.current.y;
    const velocity = distance / Math.max(performance.now() - drag.current.t, 1);
    drag.current = null;
    if (distance > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) onClose();
    else setDragY(0);
  };

  return createPortal(
    <div
      data-dialog
      className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-black/40 md:items-center md:p-6"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal
      aria-label={title}
    >
      <div
        ref={panel}
        tabIndex={-1}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: drag.current ? 'none' : undefined } : undefined}
        className={cn(
          'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[22px] bg-elevated text-foreground shadow-2xl transition-transform duration-300 ease-spring focus:outline-none',
          'max-md:animate-sheet-up md:max-h-[85dvh] md:animate-zoom-in md:rounded-[20px] md:ring-1 md:ring-black/5 dark:md:ring-white/10',
          size === 'lg' ? 'md:max-w-2xl' : 'md:max-w-md',
          className,
        )}
      >
        <div
          className="shrink-0 touch-none select-none px-4 pb-2 pt-2 md:cursor-auto md:px-5 md:pt-4"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <div aria-hidden className="mx-auto mb-2 h-[5px] w-9 rounded-full bg-fill md:hidden" />
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 md:flex">
            <div className="flex justify-start md:order-2">{leading}</div>
            <h2 className="truncate text-center text-headline md:order-1 md:flex-1 md:text-left md:text-title-3">{title}</h2>
            <div className="flex justify-end md:order-3">
              {trailing ?? (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer"
                  className="flex size-8 items-center justify-center rounded-full bg-fill-tertiary text-muted-foreground transition-colors hover:bg-fill-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 md:size-7"
                >
                  <X className="size-4" strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 md:px-5 md:pb-5">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

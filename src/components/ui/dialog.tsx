'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/** Modal panel: centered on desktop, bottom sheet on phones. Closes on Escape or a press outside. */
export function Dialog({ title, onClose, children, className }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  // What had the focus when the dialog opened, read while rendering: the content may autofocus a field right after.
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    // Capture phase: Escape closes the dialog alone, not the modal (replayer) it may be opened over.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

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

  return createPortal(
    <div
      data-dialog
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal
      aria-label={title}
    >
      <div
        ref={panel}
        tabIndex={-1}
        className={cn(
          'max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-card-foreground shadow-2xl focus:outline-none md:max-w-md md:rounded-xl md:pb-5',
          className,
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          <Button variant="ghost" size="icon" className="-mr-2 -mt-1" onClick={onClose} aria-label="Fermer">
            <X />
          </Button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

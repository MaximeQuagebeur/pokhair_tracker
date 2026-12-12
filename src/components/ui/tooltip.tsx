'use client';

import { useEffect, useId, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { cn } from '@/lib/utils';

const MAX_WIDTH = 288;
const GAP = 8;
const VIEWPORT_MARGIN = 8;
/** Under this distance from the top of the viewport the bubble opens below its trigger. */
const MIN_ROOM_ABOVE = 160;

/**
 * Bubble drawn in a portal with fixed positioning, above (or below) its trigger: never clipped by a scrolling or
 * rounded container.
 */
function Bubble({ id, anchor, children }: { id?: string; anchor: DOMRect; children: ReactNode }) {
  const edge = MAX_WIDTH / 2 + VIEWPORT_MARGIN;
  return createPortal(
    <div
      id={id}
      role="tooltip"
      className="glass-panel pointer-events-none fixed z-[70] w-max max-w-[18rem] -translate-x-1/2 rounded-md px-2.5 py-1.5 text-left text-footnote font-normal normal-case leading-relaxed tracking-normal text-foreground"
      style={{
        left: Math.min(Math.max(anchor.left + anchor.width / 2, edge), window.innerWidth - edge),
        ...(anchor.top < MIN_ROOM_ABOVE ? { top: anchor.bottom + GAP } : { bottom: window.innerHeight - anchor.top + GAP }),
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Hover (mouse) and keyboard focus: the rectangle of the trigger while the bubble shows, closed on scroll / resize. */
function useAnchor() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [anchor]);

  const handlers = {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType === 'mouse' && setAnchor(e.currentTarget.getBoundingClientRect()),
    onPointerLeave: () => setAnchor(null),
    onFocus: (e: FocusEvent<HTMLElement>) => e.target.matches(':focus-visible') && setAnchor(e.currentTarget.getBoundingClientRect()),
    onBlur: () => setAnchor(null),
  };
  return { anchor, setAnchor, handlers };
}

/** Tooltip shown on mouse hover or keyboard focus of its trigger (desktop: touch screens have no hover). */
export function FloatingTip({ content, children, className }: { content: ReactNode; children: ReactNode; className?: string }) {
  const { anchor, handlers } = useAnchor();
  return (
    <span className={cn('inline-flex', className)} {...handlers}>
      {children}
      {anchor && <Bubble anchor={anchor}>{content}</Bubble>}
    </span>
  );
}

/** Info icon: hover or focus on desktop, tap on touch screens (shown as a banner above the tab bar). */
export function InfoTip({ content }: { content: ReactNode }) {
  const { anchor, handlers } = useAnchor();
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEscapeLayer(() => setPinned(false), pinned);
  useEffect(() => {
    if (!pinned) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setPinned(false);
    };
    const dismiss = () => setPinned(false);
    document.addEventListener('pointerdown', close);
    window.addEventListener('scroll', dismiss, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', dismiss);
    };
  }, [pinned]);

  const shown = pinned || !!anchor;
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label="Information"
        aria-expanded={shown}
        aria-describedby={shown ? id : undefined}
        onClick={() => window.matchMedia(MOBILE_QUERY).matches && setPinned((p) => !p)}
        {...handlers}
        className="inline-flex size-3.5 items-center justify-center rounded-full text-tertiary transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 max-md:-m-1.5 max-md:size-6"
      >
        <Info className="size-3.5" />
      </button>
      {anchor && !pinned && (
        <Bubble id={id} anchor={anchor}>
          {content}
        </Bubble>
      )}
      {pinned &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            className="glass-panel fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[70] animate-fade-in rounded-lg p-4 text-left text-subheadline font-normal normal-case leading-relaxed tracking-normal text-foreground"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}

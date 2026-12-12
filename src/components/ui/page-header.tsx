'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  /** Trailing toolbar items. */
  actions?: ReactNode;
  /** Parent view of a detail page. */
  back?: { href: string; label: string };
  /** Controls attached to the header (e.g. a view switcher). */
  children?: ReactNode;
  className?: string;
}

function BackButton({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-md border border-separator-strong bg-fill-quaternary text-foreground transition-colors hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 max-md:size-10',
        className,
      )}
    >
      <ChevronLeft className="size-5" strokeWidth={2.5} />
    </Link>
  );
}

/**
 * Large title, subtitle and toolbar. On phones a navigation bar stays on top: once the large title has scrolled
 * under it, it turns to glass and shows the title inline (iOS).
 */
export function PageHeader({ title, subtitle, actions, back, children, className }: PageHeaderProps) {
  const bar = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const barRect = bar.current?.getBoundingClientRect();
        const titleRect = heading.current?.getBoundingClientRect();
        if (barRect && titleRect && barRect.height) setCompact(titleRect.bottom - 4 < barRect.bottom);
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
    };
  }, []);

  // The navigation bar is a sibling of the header: a sticky element only sticks within its parent, which has to
  // be the (tall) page rather than the header.
  return (
    <>
      <div
        ref={bar}
        className={cn(
          'sticky top-[env(safe-area-inset-top)] z-30 -mx-4 -mb-2 flex h-11 items-center gap-2 px-3 transition-[background-color,box-shadow,backdrop-filter] duration-200 md:hidden',
          compact ? 'glass rounded-none shadow-none' : 'bg-transparent',
        )}
      >
        {back ? <BackButton href={back.href} label={back.label} /> : <span className="w-1" />}
        <span
          aria-hidden
          className={cn('min-w-0 flex-1 truncate text-center text-headline transition-opacity duration-200', !compact && 'opacity-0')}
        >
          {title}
        </span>
        <div className="flex min-w-10 shrink-0 items-center justify-end gap-1.5">{actions}</div>
      </div>

      <header className={cn('flex flex-col gap-3', className)}>
        <div className="drag flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex min-w-0 items-baseline gap-2">
              {back && (
                <>
                  <Link
                    href={back.href}
                    className="shrink-0 text-large-title font-medium text-muted-foreground transition-colors hover:text-foreground max-md:hidden"
                  >
                    {back.label}
                  </Link>
                  <span aria-hidden className="text-large-title font-medium text-tertiary max-md:hidden">
                    ›
                  </span>
                </>
              )}
              <h1 ref={heading} className="truncate text-large-title">
                {title}
              </h1>
            </div>
            {subtitle && <div className="mt-0.5 truncate text-footnote text-muted-foreground">{subtitle}</div>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2 max-md:hidden">{actions}</div>}
        </div>
        {children}
      </header>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CirclePlay, type LucideIcon } from 'lucide-react';
import { MODULES, SETTINGS_MODULE } from '@/lib/modules';
import { cn } from '@/lib/utils';

const TABS = MODULES.filter((m) => m.enabled && !m.sidebarOnly);
const ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  ...TABS.slice(0, 2),
  { href: '/replayer', label: 'Replayer', icon: CirclePlay },
  ...TABS.slice(2),
  SETTINGS_MODULE,
];

/** `true` while scrolling down past the top, `false` as soon as the user scrolls back up. */
function useCompactOnScroll() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = Math.max(window.scrollY, 0);
        const delta = y - lastY;
        if (y < 24) setCompact(false);
        else if (delta > 6) setCompact(true);
        else if (delta < -6) setCompact(false);
        if (Math.abs(delta) > 6) lastY = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return compact;
}

/** Floating glass tab bar for phones (< md), replaces the sidebar; minimizes while scrolling down. */
export function BottomNav() {
  const pathname = usePathname() ?? '';
  const compact = useCompactOnScroll();

  return (
    <nav
      aria-label="Navigation principale"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-40 flex justify-center px-4 md:hidden"
    >
      <ul
        className={cn(
          'glass pointer-events-auto flex items-stretch rounded-full p-1 transition-all duration-300 ease-spring',
          compact ? 'h-12 w-[18rem]' : 'h-[62px] w-full max-w-[26rem]',
        )}
      >
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <li key={href} className="min-w-0 flex-1">
              <Link
                href={`${href}/`}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                className={cn(
                  'flex h-full select-none flex-col items-center justify-center rounded-full transition-all duration-300 active:scale-90',
                  active ? 'bg-fill-tertiary text-primary' : 'text-foreground/70',
                )}
              >
                <Icon className={cn('transition-all duration-300', compact ? 'size-5' : 'size-[22px]')} strokeWidth={active ? 2.25 : 1.85} />
                <span
                  className={cn(
                    'max-w-full overflow-hidden truncate px-0.5 text-[10px] font-semibold leading-none transition-all duration-300',
                    compact ? 'mt-0 max-h-0 opacity-0' : 'mt-1 max-h-3 opacity-100',
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

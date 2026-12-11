'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Spade } from 'lucide-react';
import { RoomSelect } from '@/components/layout/room-select';
import { SyncStatus } from '@/components/layout/sync-status';
import { MODULES, SETTINGS_MODULE, type AppModule } from '@/lib/modules';
import { cn } from '@/lib/utils';

function NavItem({ module, active }: { module: AppModule; active: boolean }) {
  const Icon = module.icon;
  const classes = 'flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-callout transition-colors';
  if (!module.enabled) {
    return (
      <span className={cn(classes, 'cursor-default text-tertiary')} aria-disabled title="Bientôt disponible">
        <Icon className="size-[17px] shrink-0" />
        {module.label}
      </span>
    );
  }
  return (
    <Link
      href={module.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        classes,
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
        active ? 'bg-fill-secondary font-medium text-foreground' : 'text-foreground/85 hover:bg-fill-quaternary',
      )}
    >
      <Icon className="size-[17px] shrink-0 text-primary" strokeWidth={active ? 2.25 : 2} />
      {module.label}
    </Link>
  );
}

/** Desktop navigation: a floating glass sidebar (on macOS the window's traffic lights sit in its top row). */
export function Sidebar() {
  const pathname = usePathname() ?? '';
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const enabled = MODULES.filter((m) => m.enabled);
  const upcoming = MODULES.filter((m) => !m.enabled);

  return (
    <aside className="hidden shrink-0 p-2 pr-0 md:flex">
      <div className="glass flex w-[236px] flex-col rounded-[20px]">
        <div className="drag flex h-12 shrink-0 items-center gap-2 px-4 mac:pl-[86px]">
          <span className="flex size-6 items-center justify-center rounded-[7px] bg-primary text-primary-foreground shadow-sm mac:hidden">
            <Spade className="size-3.5" fill="currentColor" />
          </span>
          <span className="truncate text-headline">Pok&apos;Hair</span>
        </div>
        <div className="px-3 pb-3">
          <RoomSelect />
        </div>
        <nav aria-label="Navigation principale" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
          {enabled.map((m) => (
            <NavItem key={m.href} module={m} active={isActive(m.href)} />
          ))}
          {upcoming.length > 0 && (
            <>
              <p className="px-2.5 pb-1 pt-4 text-caption font-semibold text-muted-foreground">Bientôt</p>
              {upcoming.map((m) => (
                <NavItem key={m.href} module={m} active={false} />
              ))}
            </>
          )}
        </nav>
        <div className="flex flex-col gap-1.5 border-t px-3 pb-3 pt-2">
          <NavItem module={SETTINGS_MODULE} active={isActive(SETTINGS_MODULE.href)} />
          <SyncStatus className="px-2.5" />
        </div>
      </div>
    </aside>
  );
}

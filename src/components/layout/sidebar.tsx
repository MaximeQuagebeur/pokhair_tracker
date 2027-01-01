'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Plus, Spade } from 'lucide-react';
import { useNewLab } from '@/components/lab/use-new-lab';
import { RoomSelect } from '@/components/layout/room-select';
import { SyncStatus } from '@/components/layout/sync-status';
import { LAB_QUEUE_HREF, MODULE_SECTIONS, MODULES, SETTINGS_MODULE, type AppModule } from '@/lib/modules';
import { useLabQueue } from '@/hooks/use-lab-queue';
import { cn } from '@/lib/utils';

const ITEM_CLASS = 'group flex h-8 items-center gap-2.5 rounded-md px-2 text-footnote transition-colors';
const ACTIVE_CLASS = 'bg-fill-secondary font-semibold text-foreground';
const IDLE_CLASS = 'text-muted-foreground hover:bg-fill-quaternary hover:text-foreground';
const FOCUS_CLASS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/** Entries of the Lab: a new lab, its `?new=` page being the same as the list of labs, and the hands to study. */
function LabItems({ items, pathname, drafting = false }: { items: AppModule[]; pathname: string; drafting?: boolean }) {
  const newLab = useNewLab();
  const queued = useLabQueue()?.size;
  return (
    <>
      <button
        type="button"
        onClick={newLab}
        aria-current={drafting ? 'page' : undefined}
        className={cn(ITEM_CLASS, FOCUS_CLASS, drafting ? ACTIVE_CLASS : IDLE_CLASS)}
      >
        <Plus className="size-4 shrink-0" />
        <span className="truncate">Nouveau lab</span>
      </button>
      {items.map((m) => (
        <NavItem key={m.href} module={m} active={!drafting && pathname.replace(/\/$/, '') === m.href} count={m.href === LAB_QUEUE_HREF ? queued : undefined} />
      ))}
    </>
  );
}

function LiveLabItems(props: { items: AppModule[]; pathname: string }) {
  return <LabItems {...props} drafting={useSearchParams().has('new') && props.pathname.startsWith('/lab')} />;
}

function NavItem({ module, active, count }: { module: AppModule; active: boolean; count?: number }) {
  const Icon = module.icon;
  if (!module.enabled) {
    return (
      <span className={cn(ITEM_CLASS, 'cursor-default text-tertiary')} aria-disabled title="Bientôt disponible">
        <Icon className="size-4 shrink-0" />
        <span className="flex-1 truncate">{module.label}</span>
        <span className="rounded-[4px] border border-separator-strong px-1 text-[10px] font-medium leading-4">Bientôt</span>
      </span>
    );
  }
  return (
    <Link
      href={module.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        ITEM_CLASS,
        FOCUS_CLASS,
        active ? ACTIVE_CLASS : IDLE_CLASS,
      )}
    >
      <Icon className={cn('size-4 shrink-0', active ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground')} />
      <span className="truncate">{module.label}</span>
      {!!count && <span className="ml-auto rounded-[4px] bg-fill-tertiary px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-foreground">{count}</span>}
    </Link>
  );
}

/** Desktop navigation: flat full-height sidebar, modules grouped by section (macOS traffic lights sit in its top row). */
export function Sidebar() {
  const pathname = usePathname() ?? '';
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <aside className="hidden w-[228px] shrink-0 flex-col border-r bg-sidebar md:flex">
      <div className="drag flex h-12 shrink-0 items-center gap-2 px-3 mac:pl-[84px]">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground mac:hidden">
          <Spade className="size-3.5" fill="currentColor" />
        </span>
        <span className="truncate text-footnote font-semibold">Pok&apos;Hair Tracker</span>
      </div>
      <div className="border-b px-2.5 pb-2.5">
        <RoomSelect />
      </div>
      <nav aria-label="Navigation principale" className="flex flex-1 flex-col overflow-y-auto px-2.5 pb-3">
        {MODULE_SECTIONS.map((section) => {
          const items = MODULES.filter((m) => m.section === section);
          if (!items.length) return null;
          return (
            <div key={section} className="flex flex-col gap-px">
              <p className="label-caps px-2 pb-1.5 pt-4 !text-[10px]">{section}</p>
              {section === 'Le Lab' ? (
                // Static export: what reads the query string needs a boundary.
                <Suspense fallback={<LabItems items={items} pathname={pathname} />}>
                  <LiveLabItems items={items} pathname={pathname} />
                </Suspense>
              ) : (
                items.map((m) => <NavItem key={m.href} module={m} active={m.enabled && isActive(m.href)} />)
              )}
            </div>
          );
        })}
      </nav>
      <div className="flex flex-col gap-1 border-t px-2.5 py-2">
        <NavItem module={SETTINGS_MODULE} active={isActive(SETTINGS_MODULE.href)} />
        <SyncStatus className="px-2" />
      </div>
    </aside>
  );
}

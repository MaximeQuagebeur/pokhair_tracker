'use client';

import Link from 'next/link';
import { CircleCheck, CloudOff, FolderX, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useSync } from '@/components/providers/sync-provider';
import { cn } from '@/lib/utils';

const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** One-line sync feedback (sidebar footer, settings). */
export function SyncStatus({ className }: { className?: string }) {
  const { status, progress, lastSync, error, offline, isCloudWeb } = useSync();
  const base = cn('flex min-w-0 items-center gap-2 text-footnote', className);
  // A missing history folder comes first on the desktop: there is nothing to show without it.
  if (offline && (status === 'idle' || (isCloudWeb && status === 'no-folder'))) {
    return (
      <Link href="/settings" className={cn(base, 'text-muted-foreground hover:text-foreground')} title="Rien n’est échangé avec le cloud" role="status">
        <CloudOff className="size-3.5 shrink-0" />
        <span className="truncate">Hors ligne{lastSync && ` · ${timeFormat.format(lastSync)}`}</span>
      </Link>
    );
  }
  switch (status) {
    case 'syncing':
      return (
        <span className={cn(base, 'text-muted-foreground')} role="status">
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" />
          <span className="truncate">
            Synchronisation…{progress.total > 0 && ` ${progress.done.toLocaleString('fr-FR')} / ${progress.total.toLocaleString('fr-FR')}`}
          </span>
        </span>
      );
    case 'error':
      return (
        <Link href="/settings" className={cn(base, 'text-warning hover:underline')} title={error ?? undefined} role="status">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span className="truncate">{error ?? 'Erreur de synchronisation'}</span>
        </Link>
      );
    case 'idle':
      return (
        <span className={cn(base, 'text-muted-foreground')} role="status">
          <CircleCheck className="size-3.5 shrink-0 text-positive" />
          <span className="truncate">À jour{lastSync && ` · ${timeFormat.format(lastSync)}`}</span>
        </span>
      );
    default:
      return (
        <Link href="/settings" className={cn(base, 'text-muted-foreground hover:text-foreground')} role="status">
          <FolderX className="size-3.5 shrink-0" />
          <span className="truncate">Aucun dossier d&apos;historique</span>
        </Link>
      );
  }
}

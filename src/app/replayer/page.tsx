'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { CirclePlay, LoaderCircle } from 'lucide-react';
import { MobileReplayer } from '@/components/hands/MobileReplayer';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useHandSearch } from '@/hooks/use-hand-search';
import type { HandRecord } from '@/lib/poker/types';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

/** Replays the hand selected in /hands or in the player directory (or the first one of the active filters). */
export default function ReplayerPage() {
  const { selectedHandId, selectHand, replayQueue } = useHandFilterStore();
  const { hands, all, filtered: searched } = useHandSearch(selectedHandId);

  const filtered = useMemo(() => {
    if (!replayQueue) return searched;
    const byId = new Map(all.map((h) => [h.id, h]));
    return replayQueue.map((id) => byId.get(id)).filter((h): h is HandRecord => !!h);
  }, [all, searched, replayQueue]);

  const found = selectedHandId ? filtered.findIndex((h) => h.id === selectedHandId) : -1;
  const index = found >= 0 ? found : 0;
  const hand = found >= 0 ? filtered[found] : (all.find((h) => h.id === selectedHandId) ?? filtered[0]);

  if (!hands) {
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-subheadline text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        Chargement…
      </p>
    );
  }
  if (!hand) {
    return (
      <EmptyState
        icon={CirclePlay}
        title="Aucune main à rejouer"
        description="Synchronisez vos mains depuis les réglages, puis touchez une main dans la liste pour la rejouer ici."
        className="py-24"
      >
        <Link href="/settings/" className={buttonVariants({ variant: 'prominent' })}>
          Ouvrir les réglages
        </Link>
      </EmptyState>
    );
  }

  return (
    <MobileReplayer
      hand={hand}
      counter={filtered.length ? `${index + 1} / ${filtered.length}` : undefined}
      onPrevHand={index > 0 ? () => selectHand(filtered[index - 1].id) : undefined}
      onNextHand={index < filtered.length - 1 ? () => selectHand(filtered[index + 1].id) : undefined}
    />
  );
}

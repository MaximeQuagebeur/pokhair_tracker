'use client';

import { useRouter } from 'next/navigation';
import { ListTodo, X } from 'lucide-react';
import { MiniCard } from '@/components/hands/PlayingCard';
import { SendToLabButton } from '@/components/lab/send-to-lab';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { setLabQueued, useLabQueueHands } from '@/hooks/use-lab-queue';
import { useReplayHand } from '@/hooks/use-replay-hand';
import { cn, formatStake, signed, toneClass } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

/** Hands set aside from the history, to be studied later. */
export function LabQueue() {
  const router = useRouter();
  const hands = useLabQueueHands();
  const replay = useReplayHand();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Mains à lab"
        back={{ href: '/lab/', label: 'Mes labs' }}
        subtitle={hands?.length ? `${hands.length} main${hands.length > 1 ? 's' : ''} à étudier` : undefined}
      />
      {hands && (
        <Card className="overflow-hidden">
          {hands.length ? (
            <ul>
              {hands.map((hand) => (
                <li key={hand.id} className="flex items-center gap-2 border-b pr-3 transition-colors last:border-0 hover:bg-fill-quaternary max-md:flex-wrap max-md:pb-2.5">
                  <button
                    type="button"
                    onClick={() => replay(hand)}
                    title="Revoir la main dans le replayer"
                    className="grid min-w-0 flex-1 grid-cols-[60px_36px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 max-md:basis-full md:grid-cols-[60px_36px_150px_minmax(0,1fr)_90px]"
                  >
                    <span className="flex gap-0.5">
                      {hand.heroCards.map((card) => (
                        <MiniCard key={card} card={card} />
                      ))}
                    </span>
                    <span className="text-footnote font-semibold text-muted-foreground">{hand.heroPosition ?? '—'}</span>
                    <span className="flex gap-0.5">
                      {hand.board?.length ? hand.board.map((card) => <MiniCard key={card} card={card} />) : <span className="text-caption text-tertiary">Préflop</span>}
                    </span>
                    <span className="truncate text-footnote text-muted-foreground max-md:col-span-2">
                      {hand.limit} · {hand.table} · {dateFormat.format(hand.timestamp)}
                    </span>
                    <span className={cn('text-right text-footnote font-semibold tabular-nums', toneClass(hand.net))}>
                      {signed(formatStake(hand.net, hand.gameType === 'cash'), hand.net)}
                    </span>
                  </button>
                  <SendToLabButton hand={hand} className="max-md:ml-3" />
                  <Button variant="ghost" size="icon-sm" onClick={() => void setLabQueued(hand.id, false)} aria-label="Retirer de la liste" title="Retirer de la liste">
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={ListTodo}
              title="Aucune main à lab"
              description="Dans l’historique, survolez une main et ajoutez-la ici pour l’étudier plus tard. Elle quitte la liste une fois envoyée au Lab."
            >
              <Button variant="gray" onClick={() => router.push('/hands/')}>
                Ouvrir l’historique
              </Button>
            </EmptyState>
          )}
        </Card>
      )}
    </div>
  );
}

'use client';

import { LoaderCircle } from 'lucide-react';
import { PLAYER_COLORS } from '@/components/equity/player-list';
import { MiniCard } from '@/components/hands/PlayingCard';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { bucketCards, CARD_BUCKETS, playerName } from '@/lib/equity/spot';
import { formatPercent } from '@/lib/lab/analysis';
import type { MatchupResult } from '@/lib/lab/engine';
import { cardToString, prettyCard } from '@/lib/poker/cards';
import { cn } from '@/lib/utils';

const points = (delta: number) => `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

interface EquityResultsProps {
  title: string;
  result: MatchupResult | null;
  /** What is missing to compute anything. */
  hint: string | null;
  /** Goes to what is missing. */
  onFix?: () => void;
  computing: boolean;
}

/** Equity of each player, with the share of the pots won alone and split. */
export function EquityResults({ title, result, hint, onFix, computing }: EquityResultsProps) {
  if (hint || !result) {
    return (
      <Card className="flex min-h-[72px] shrink-0 items-center justify-between gap-3 px-4 py-3">
        <p className="flex items-center gap-2 text-footnote text-muted-foreground">
          {!hint && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
          {hint ?? 'Calcul en cours…'}
        </p>
        {hint && onFix && (
          <Button variant="tinted" size="sm" onClick={onFix}>
            Afficher
          </Button>
        )}
      </Card>
    );
  }
  const { players, exact, count, error } = result;
  const [you] = players;
  return (
    <Card className={cn('shrink-0 overflow-hidden transition-opacity', computing && 'opacity-60')} aria-busy={computing}>
      <div className="px-4 pb-3 pt-3">
        <p className="label-caps truncate">{title}</p>
        <p className="mt-0.5 text-[30px] font-bold leading-tight tracking-tight tabular-nums text-primary">{formatPercent(you.equity, 2)}</p>
        <p className="text-caption text-muted-foreground">Votre équité</p>
      </div>
      <div className="flex h-2 gap-px bg-fill-tertiary" aria-hidden>
        {players.map((player, i) => (
          <span key={i} className="transition-[width] duration-300" style={{ width: `${player.equity * 100}%`, backgroundColor: PLAYER_COLORS[i] }} />
        ))}
      </div>
      <table className="w-full text-footnote tabular-nums">
        <thead>
          <tr className="label-caps">
            <td />
            <th scope="col" className="h-8 text-right" title="Part du pot gagnée en moyenne">Équité</th>
            <th scope="col" className="pl-3 text-right" title="Pots gagnés seul">Gagne</th>
            <th scope="col" className="pl-3 pr-4 text-right" title="Part d’équité venant des pots partagés">Partage</th>
          </tr>
        </thead>
        <tbody>
          {players.map(({ equity, win }, i) => (
            <tr key={i} className="border-t">
              <th scope="row" className="h-8 pl-4 text-left font-medium">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PLAYER_COLORS[i] }} />
                  {playerName(i, players.length)}
                </span>
              </th>
              <td className="text-right font-bold">{formatPercent(equity)}</td>
              <td className="text-right text-muted-foreground">{formatPercent(win)}</td>
              <td className="pr-4 text-right text-muted-foreground">{formatPercent(Math.max(0, equity - win))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-4 py-2 text-caption text-muted-foreground">
        {exact
          ? `Calcul exact · ${count.toLocaleString('fr-FR')} board${count > 1 ? 's' : ''} possible${count > 1 ? 's' : ''}`
          : `Simulation de ${count.toLocaleString('fr-FR')} mains · ± ${(error * 196).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pt`}
      </p>
    </Card>
  );
}

const BUCKET_TONES = ['text-positive', 'text-positive/80', 'text-positive/60', 'text-warning', 'text-negative/80', 'text-negative'];

interface CardImpactProps {
  street: string;
  result: MatchupResult;
  computing: boolean;
  /** Puts the card on the board. */
  onPick: (card: number) => void;
}

/** What each card of the next street does to the user's equity. */
export function CardImpact({ street, result, computing, onPick }: CardImpactProps) {
  const { equity } = result.players[0];
  const buckets = bucketCards(result.cards, equity);
  return (
    <Card className={cn('flex min-h-0 flex-col transition-opacity xl:flex-1', computing && 'opacity-60')}>
      <div className="border-b px-4 py-2.5">
        <h2 className="text-callout font-semibold">Cartes de {street}</h2>
        <p className="text-caption text-muted-foreground">Ce que chaque carte change à votre équité, en points. Cliquez pour l’ajouter au board.</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3">
        {CARD_BUCKETS.map(({ label, detail }, i) =>
          buckets[i].length ? (
            <section key={label}>
              <h3 className="mb-1.5 flex items-baseline gap-2 text-footnote font-semibold">
                <span className={BUCKET_TONES[i]}>{label}</span>
                <span className="text-caption font-normal text-muted-foreground">{detail}</span>
                <span className="ml-auto text-caption font-normal tabular-nums text-muted-foreground">{buckets[i].length}</span>
              </h3>
              <div className="flex flex-wrap gap-1">
                {buckets[i].map(({ card, equity: after, delta }) => {
                  const token = cardToString(card);
                  return (
                    <button
                      key={card}
                      type="button"
                      onClick={() => onPick(card)}
                      title={`${prettyCard(token)} : équité ${formatPercent(after, 2)}`}
                      className="flex items-center gap-1.5 rounded-md border bg-fill-quaternary py-0.5 pl-0.5 pr-1.5 text-caption font-medium tabular-nums transition-colors hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <MiniCard card={token} />
                      {points(delta)}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null,
        )}
      </div>
    </Card>
  );
}

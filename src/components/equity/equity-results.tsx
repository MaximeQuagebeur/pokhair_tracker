'use client';

import type { ReactNode } from 'react';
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
  /** Number of players, known before anything is computed. */
  count: number;
  result: MatchupResult | null;
  /** What is missing to compute anything. */
  hint: string | null;
  /** Goes to what is missing. */
  onFix?: () => void;
  computing: boolean;
  /** Settings of the simulation. */
  children?: ReactNode;
}

/** By number of players, from 3. */
const COLUMNS = ['md:grid-cols-3', 'md:grid-cols-4', 'md:grid-cols-5', 'md:grid-cols-6'];

function methodOf({ exact, count, error }: MatchupResult) {
  if (exact) return `Calcul exact · ${count.toLocaleString('fr-FR')} board${count > 1 ? 's' : ''} possible${count > 1 ? 's' : ''}`;
  return `Simulation de ${count.toLocaleString('fr-FR')} mains · ± ${(error * 196).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pt`;
}

/** Equity of each player side by side over a shared bar. Keeps its height while there is nothing to show. */
export function EquityResults({ title, count, result: computed, hint, onFix, computing, children }: EquityResultsProps) {
  const result = hint ? null : computed;
  const duel = count === 2;
  return (
    <Card className="shrink-0 px-5 pb-3.5 pt-2.5" aria-busy={computing}>
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="label-caps">{title}</h2>
        {result ? (
          <p className="text-caption tabular-nums text-muted-foreground">{methodOf(result)}</p>
        ) : (
          <p className="flex items-center gap-2 text-footnote text-foreground">
            {!hint && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
            {hint ?? 'Calcul en cours…'}
          </p>
        )}
        {hint && onFix && (
          <Button variant="tinted" size="sm" onClick={onFix}>
            Afficher
          </Button>
        )}
        {children && <div className="ml-auto">{children}</div>}
      </div>
      <dl className={cn('mt-1 grid gap-x-6 gap-y-3 transition-opacity', duel ? 'grid-cols-2' : ['grid-cols-2', COLUMNS[count - 3]], result && computing && 'opacity-60')}>
        {Array.from({ length: count }, (_, i) => {
          const player = result?.players[i];
          return (
            <div key={i} className={cn('flex min-w-0 flex-col', duel && i === 1 && 'items-end text-right')}>
              <dt className="flex max-w-full items-center gap-2 text-callout font-semibold">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PLAYER_COLORS[i] }} />
                <span className="truncate">{playerName(i, count)}</span>
              </dt>
              <dd
                title={player && `Équité : ${formatPercent(player.equity, 2)}`}
                className={cn('font-bold leading-tight tracking-tight tabular-nums', duel ? 'text-[38px]' : 'text-[32px]', !player ? 'text-tertiary' : i === 0 && 'text-primary')}
              >
                {player ? formatPercent(player.equity) : '–'}
              </dd>
              <dd className="text-footnote tabular-nums text-muted-foreground">
                {player ? (
                  <>
                    <span className="whitespace-nowrap" title="Pots gagnés seul">Gagne {formatPercent(player.win)}</span>
                    {' · '}
                    <span className="whitespace-nowrap" title="Part d’équité venant des pots partagés">partage {formatPercent(Math.max(0, player.equity - player.win))}</span>
                  </>
                ) : (
                  '\u00a0'
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className={cn('mt-2 flex h-3.5 gap-0.5 overflow-hidden rounded bg-fill-tertiary transition-opacity', computing && 'opacity-60')} aria-hidden>
        {result?.players.map((player, i) => (
          <span key={i} className="transition-[width] duration-300" style={{ width: `${player.equity * 100}%`, backgroundColor: PLAYER_COLORS[i] }} />
        ))}
      </div>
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

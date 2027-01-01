'use client';

import { Plus, X } from 'lucide-react';
import { CardSlots } from '@/components/lab/card-slots';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { MAX_PLAYERS, MIN_PLAYERS, playerName, takenCards, type CardSlot, type EquityPlayer } from '@/lib/equity/spot';
import { formatPercent } from '@/lib/lab/analysis';
import { COMBOS, sumWeights } from '@/lib/lab/engine';
import { cn } from '@/lib/utils';

/** By seat; green and red stay out of it, they mean gains and losses. */
export const PLAYER_COLORS = ['rgb(var(--primary))', '#6ea0f0', '#e0aa46', '#a685f7', '#d977a8', '#4fb3bf'];

const MODES = [
  { value: 'hand', label: 'Main' },
  { value: 'range', label: 'Range' },
] as const;

const combos = (range: EquityPlayer['range']) => {
  const total = sumWeights(range);
  return total > 0 ? `${formatPercent(total / COMBOS)} · ${total.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} combos` : 'Range à définir';
};

interface PlayerListProps {
  players: EquityPlayer[];
  board: CardSlot[];
  selected: string;
  /** In the order of the players, once computed. */
  equities: number[] | null;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Pick<EquityPlayer, 'mode' | 'hand'>>) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}

/** Players of the spot; the selected one has his range in the grid. */
export function PlayerList({ players, board, selected, equities, onSelect, onUpdate, onAdd, onRemove }: PlayerListProps) {
  return (
    <Card className="flex min-h-0 flex-col">
      <div className="flex min-h-11 items-center justify-between gap-2 border-b px-3">
        <h2 className="text-callout font-semibold">
          Joueurs <span className="ml-1 font-normal tabular-nums text-muted-foreground">{players.length}</span>
        </h2>
        <Button variant="gray" size="sm" onClick={onAdd} disabled={players.length >= MAX_PLAYERS} title={players.length >= MAX_PLAYERS ? 'Six joueurs au maximum' : 'Ajouter un adversaire'}>
          <Plus />
          Joueur
        </Button>
      </div>
      <ul className="min-h-0 overflow-y-auto">
        {players.map((player, i) => {
          const active = player.id === selected;
          const name = playerName(i, players.length);
          return (
            <li
              key={player.id}
              className={cn('relative border-b px-3 py-2.5 transition-colors last:border-0', active ? 'bg-primary/10 shadow-[inset_2px_0_0_rgb(var(--primary))]' : 'hover:bg-fill-quaternary')}
            >
              {/* The whole row selects the player, under its other controls. */}
              <button
                type="button"
                onClick={() => onSelect(player.id)}
                aria-pressed={active}
                aria-label={`Afficher ${name}`}
                className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
              />
              <div className="pointer-events-none relative flex items-center gap-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PLAYER_COLORS[i] }} />
                <span className="min-w-0 flex-1 truncate text-footnote font-semibold">{name}</span>
                <span className="text-callout font-bold tabular-nums">{equities ? formatPercent(equities[i]) : '–'}</span>
                {i > 0 && players.length > MIN_PLAYERS && (
                  <Button variant="ghost" size="icon-sm" onClick={() => onRemove(player.id)} aria-label={`Retirer ${name}`} title="Retirer ce joueur" className="pointer-events-auto -mr-1.5">
                    <X />
                  </Button>
                )}
              </div>
              <div className="pointer-events-none relative mt-2 flex min-h-[46px] items-center gap-3">
                <div className="pointer-events-auto shrink-0">
                  <Segmented
                    aria-label={`Ce que tient ${name}`}
                    size="sm"
                    value={player.mode}
                    options={MODES}
                    onChange={(mode) => {
                      onUpdate(player.id, { mode, ...(mode === 'hand' ? { hand: freeHand(player.hand, takenCards(players, board, player.id)) } : {}) });
                      onSelect(player.id);
                    }}
                  />
                </div>
                {player.mode === 'hand' ? (
                  <div className="pointer-events-auto">
                    <CardSlots
                      label={name}
                      cards={player.hand}
                      used={takenCards(players, board)}
                      onChange={(index, card) => {
                        onUpdate(player.id, { hand: player.hand.map((c, k) => (k === index ? card : c)) });
                      }}
                    />
                  </div>
                ) : (
                  <span className="min-w-0 truncate text-caption tabular-nums text-muted-foreground">{combos(player.range)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** A hand put aside while its player had a range: cards dealt elsewhere since then are dropped. */
const freeHand = (hand: CardSlot[], taken: ReadonlySet<number>) => hand.map((card) => (card !== null && taken.has(card) ? null : card));

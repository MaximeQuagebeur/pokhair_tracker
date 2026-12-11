'use client';

import { useState } from 'react';
import { ChevronRight, Tag } from 'lucide-react';
import { HandTagPills, HandTagsDialog } from '@/components/hands/hand-tags';
import { MiniCard } from '@/components/hands/PlayingCard';
import { PreflopActions, PreflopActionsHeader } from '@/components/hands/preflop-actions';
import { useHandTagging } from '@/hooks/use-hand-tags';
import type { HandTag } from '@/lib/annotations';
import { netBB, potBB } from '@/lib/poker/hand-search';
import type { HandOpponent, HandRecord } from '@/lib/poker/types';
import { cn, formatNumber, formatStake } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });
const shortDateFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const signed = (text: string, value: number) => (value > 0 ? `+${text}` : text);
// Records synced from an older parser have no board.
const flopOf = (h: HandRecord) => (h.board?.length >= 3 ? h.board.slice(0, 3) : null);

interface HandTableProps {
  hands: HandRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Adds the position and shown cards of this opponent (player directory). */
  opponentOf?: (hand: HandRecord) => HandOpponent | undefined;
}

interface TaggedProps extends HandTableProps {
  tagsOf: (handId: string) => HandTag[];
}

export function HandTable(props: HandTableProps) {
  const { byId, idsByHand } = useHandTagging();
  const [tagging, setTagging] = useState<string | null>(null);
  const tagsOf = (handId: string) => (idsByHand.get(handId) ?? []).flatMap((id) => byId.get(id) ?? []);
  return (
    <>
      <MobileHandList {...props} tagsOf={tagsOf} />
      <DesktopHandTable {...props} tagsOf={tagsOf} onTag={setTagging} />
      {tagging && <HandTagsDialog handId={tagging} onClose={() => setTagging(null)} />}
    </>
  );
}

function OpponentCards({ opponent }: { opponent: HandOpponent | undefined }) {
  return opponent?.cards?.length ? (
    <span className="flex gap-0.5">
      {opponent.cards.map((c) => (
        <MiniCard key={c} card={c} />
      ))}
    </span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
}

function MobileHandList({ hands, selectedId, onSelect, opponentOf, tagsOf }: TaggedProps) {
  return (
    <ul className="flex flex-col gap-2 md:hidden">
      {hands.map((h) => {
        const isCash = h.gameType === 'cash';
        const bb = netBB(h);
        const flop = flopOf(h);
        const opponent = opponentOf?.(h);
        const tags = tagsOf(h.id);
        return (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => onSelect(h.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 text-left transition-transform active:scale-[0.98] active:bg-accent',
                selectedId === h.id && 'border-primary/60',
              )}
            >
              <div className="flex w-[58px] shrink-0 flex-col items-center gap-1">
                <div className="flex gap-0.5">
                  {h.heroCards.length ? (
                    h.heroCards.map((c) => <MiniCard key={c} card={c} />)
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
                <span className="text-[10px] font-semibold text-muted-foreground">{h.heroPosition ?? '—'}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{h.table}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {h.limit} · {shortDateFormat.format(h.timestamp)}
                  {h.showdown && ' · SD'}
                </div>
                {flop && (
                  <div className="mt-1 flex gap-0.5">
                    {flop.map((c) => (
                      <MiniCard key={c} card={c} />
                    ))}
                  </div>
                )}
                {opponent && (
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>
                      {opponent.name} · {opponent.position ?? '—'}
                    </span>
                    {opponent.cards?.length ? <OpponentCards opponent={opponent} /> : null}
                  </div>
                )}
                {tags.length > 0 && (
                  <div className="mt-1">
                    <HandTagPills tags={tags} max={3} />
                  </div>
                )}
              </div>
              <div
                className={cn(
                  'shrink-0 text-right text-sm font-semibold tabular-nums',
                  h.net > 0 ? 'text-emerald-500' : h.net < 0 ? 'text-red-500' : 'text-muted-foreground',
                )}
              >
                {signed(formatStake(h.net, isCash), h.net)}
                <div className="text-[11px] font-normal opacity-80">{signed(formatNumber(bb, 1, ' bb'), bb)}</div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function DesktopHandTable({ hands, selectedId, onSelect, opponentOf, tagsOf, onTag }: TaggedProps & { onTag: (handId: string) => void }) {
  return (
    <div className="overflow-x-auto max-md:hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2 font-medium">Date & Heure</th>
            <th className="px-3 py-2 font-medium">Table / Limite</th>
            <th className="px-3 py-2 font-medium">Cartes</th>
            <th className="px-3 py-2 font-medium">Flop</th>
            <th className="px-3 py-2 font-medium">Position</th>
            {opponentOf && <th className="px-3 py-2 font-medium">Adversaire</th>}
            <th className="px-3 py-2 font-medium">
              <PreflopActionsHeader />
            </th>
            <th className="px-3 py-2 font-medium">Showdown</th>
            <th className="px-3 py-2 text-right font-medium">Pot</th>
            <th className="px-3 py-2 text-right font-medium">Net Won</th>
            <th className="px-3 py-2 font-medium">Tags</th>
          </tr>
        </thead>
        <tbody>
          {hands.map((h) => {
            const isCash = h.gameType === 'cash';
            const bb = netBB(h);
            const flop = flopOf(h);
            const opponent = opponentOf?.(h);
            const tags = tagsOf(h.id);
            return (
              <tr
                key={h.id}
                onClick={() => onSelect(h.id)}
                className={cn(
                  'group/row cursor-pointer border-b border-border/60 transition-colors hover:bg-accent/60',
                  selectedId === h.id && 'bg-accent',
                )}
              >
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                  {dateFormat.format(h.timestamp)}
                </td>
                <td className="px-3 py-2">
                  <div className="max-w-[180px] truncate">{h.table}</div>
                  <div className="text-xs text-muted-foreground">{h.limit}</div>
                </td>
                <td className="px-3 py-2">
                  <div className="flex gap-0.5">
                    {h.heroCards.map((c) => (
                      <MiniCard key={c} card={c} />
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2">
                  {flop ? (
                    <div className="flex gap-0.5">
                      {flop.map((c) => (
                        <MiniCard key={c} card={c} />
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-3 py-2 font-medium">{h.heroPosition ?? '—'}</td>
                {opponentOf && (
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 font-medium">{opponent?.position ?? '—'}</span>
                      <OpponentCards opponent={opponent} />
                    </div>
                  </td>
                )}
                <td className="px-3 py-2 font-mono text-xs">
                  <PreflopActions actions={h.preflopActions} />
                </td>
                <td className="px-3 py-2">
                  {h.showdown ? (
                    <span className={h.wonAtShowdown ? 'text-emerald-500' : 'text-red-500'}>Oui</span>
                  ) : (
                    <span className="text-muted-foreground">Non</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {formatStake(h.pot, isCash)}
                  <div className="text-xs text-muted-foreground">{formatNumber(potBB(h), 1, ' bb')}</div>
                </td>
                <td
                  className={cn(
                    'whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums',
                    h.net > 0 ? 'text-emerald-500' : h.net < 0 ? 'text-red-500' : 'text-muted-foreground',
                  )}
                >
                  {signed(formatStake(h.net, isCash), h.net)}
                  <div className="text-xs opacity-80">{signed(formatNumber(bb, 1, ' bb'), bb)}</div>
                </td>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTag(h.id);
                    }}
                    title={tags.length ? 'Modifier les tags' : 'Taguer cette main'}
                    aria-label={tags.length ? 'Modifier les tags de la main' : 'Taguer la main'}
                    className="flex min-h-7 items-center rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {tags.length ? (
                      <HandTagPills tags={tags} />
                    ) : (
                      <Tag className="size-4 text-muted-foreground/30 transition-colors group-hover/row:text-muted-foreground" />
                    )}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

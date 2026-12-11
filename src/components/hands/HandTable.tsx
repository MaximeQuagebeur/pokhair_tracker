'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Tag } from 'lucide-react';
import { HandTagPills, HandTagsDialog } from '@/components/hands/hand-tags';
import { MiniCard } from '@/components/hands/PlayingCard';
import { PreflopActions, PreflopActionsHeader } from '@/components/hands/preflop-actions';
import { useHandTagging } from '@/hooks/use-hand-tags';
import type { HandTag } from '@/lib/annotations';
import { netBB, potBB, type SortDir, type SortKey } from '@/lib/poker/hand-search';
import type { HandOpponent, HandRecord } from '@/lib/poker/types';
import { cn, formatNumber, formatStake, signed, toneClass } from '@/lib/utils';

const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium' });
const shortDateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// Records synced from an older parser have no board.
const flopOf = (h: HandRecord) => (h.board?.length >= 3 ? h.board.slice(0, 3) : null);

export interface HandSort {
  key: SortKey;
  dir: SortDir;
  onSort: (key: SortKey, dir: SortDir) => void;
}

interface HandTableProps {
  hands: HandRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Adds the position and shown cards of this opponent (player directory). */
  opponentOf?: (hand: HandRecord) => HandOpponent | undefined;
  /** Makes the date and result headers sortable. */
  sort?: HandSort;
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

function Cards({ cards }: { cards: readonly string[] | null | undefined }) {
  return cards?.length ? (
    <span className="flex gap-[3px]">
      {cards.map((c) => (
        <MiniCard key={c} card={c} />
      ))}
    </span>
  ) : (
    <span className="text-tertiary">—</span>
  );
}

function MobileHandList({ hands, selectedId, onSelect, opponentOf, tagsOf }: TaggedProps) {
  return (
    <ul className="overflow-hidden rounded-2xl bg-card shadow-card md:hidden dark:shadow-none">
      {hands.map((h) => {
        const isCash = h.gameType === 'cash';
        const bb = netBB(h);
        const flop = flopOf(h);
        const opponent = opponentOf?.(h);
        const tags = tagsOf(h.id);
        return (
          <li key={h.id} className="relative after:absolute after:bottom-0 after:left-[84px] after:right-0 after:h-px after:bg-separator last:after:hidden">
            <button
              type="button"
              onClick={() => onSelect(h.id)}
              className={cn(
                'flex w-full items-center gap-3 py-2.5 pl-3 pr-2.5 text-left transition-colors active:bg-fill-tertiary',
                selectedId === h.id && 'bg-primary/10',
              )}
            >
              <div className="flex w-[60px] shrink-0 flex-col items-center gap-1">
                <Cards cards={h.heroCards} />
                <span className="text-caption-2 font-semibold text-muted-foreground">{h.heroPosition ?? '—'}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-subheadline font-medium">
                  {h.table} <span className="font-normal text-muted-foreground">· {h.limit}</span>
                </div>
                <div className="truncate text-caption text-muted-foreground">
                  {shortDateFormat.format(h.timestamp)}
                  {h.showdown && (h.wonAtShowdown ? ' · Abattage gagné' : ' · Abattage perdu')}
                </div>
                {(flop || opponent || tags.length > 0) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {flop && <Cards cards={flop} />}
                    {opponent && (
                      <span className="flex items-center gap-1 text-caption text-muted-foreground">
                        {opponent.name} · {opponent.position ?? '—'}
                        {opponent.cards?.length ? <Cards cards={opponent.cards} /> : null}
                      </span>
                    )}
                    {tags.length > 0 && <HandTagPills tags={tags} max={2} />}
                  </div>
                )}
              </div>
              <div className={cn('shrink-0 text-right text-subheadline font-semibold tabular-nums', toneClass(h.net))}>
                {signed(formatStake(h.net, isCash), h.net)}
                <div className="text-caption font-normal opacity-80">{signed(formatNumber(bb, 1, ' bb'), bb)}</div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-tertiary" strokeWidth={2.5} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SortHeader({ label, sortKey, sort, align = 'left' }: { label: ReactNode; sortKey: SortKey; sort?: HandSort; align?: 'left' | 'right' }) {
  if (!sort) return <>{label}</>;
  const active = sort.key === sortKey || (sortKey === 'net' && sort.key === 'netBB');
  const nextDir: SortDir = active && sort.dir === 'desc' ? 'asc' : 'desc';
  return (
    <button
      type="button"
      onClick={() => sort.onSort(sortKey === 'net' && sort.key === 'netBB' ? 'netBB' : sortKey, nextDir)}
      className={cn(
        'inline-flex items-center gap-0.5 font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
        align === 'right' && 'flex-row-reverse',
        active && 'text-foreground',
      )}
    >
      {label}
      {active ? sort.dir === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" /> : <span className="size-3.5" />}
    </button>
  );
}

function DesktopHandTable({ hands, selectedId, onSelect, opponentOf, tagsOf, onTag, sort }: TaggedProps & { onTag: (handId: string) => void }) {
  const th = 'whitespace-nowrap px-2.5 py-2.5 font-semibold';
  // Secondary columns leave narrow windows first (the opponent column of the player directory needs room too).
  const preflopCol = 'max-xl:hidden';
  const showdownCol = 'max-xl:hidden';
  const flopCol = opponentOf ? 'max-xl:hidden' : undefined;
  return (
    <div className="overflow-x-auto max-md:hidden">
      <table className="w-full text-callout">
        <thead>
          <tr className="border-b text-left text-caption text-muted-foreground">
            <th className={cn(th, 'pl-5')} aria-sort={sort?.key === 'date' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
              <SortHeader label="Date" sortKey="date" sort={sort} />
            </th>
            <th className={th}>Table</th>
            <th className={th}>Cartes</th>
            <th className={cn(th, flopCol)}>Flop</th>
            <th className={th}>Pos.</th>
            {opponentOf && <th className={th}>Adversaire</th>}
            <th className={cn(th, preflopCol)}>
              <PreflopActionsHeader />
            </th>
            <th className={cn(th, showdownCol)}>Abattage</th>
            <th className={cn(th, 'text-right')}>Pot</th>
            <th
              className={cn(th, 'text-right')}
              aria-sort={sort && sort.key !== 'date' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
            >
              <SortHeader label="Résultat" sortKey="net" sort={sort} align="right" />
            </th>
            <th className={cn(th, 'pr-5')}>Tags</th>
          </tr>
        </thead>
        <tbody>
          {hands.map((h) => {
            const isCash = h.gameType === 'cash';
            const bb = netBB(h);
            const opponent = opponentOf?.(h);
            const tags = tagsOf(h.id);
            const selected = selectedId === h.id;
            return (
              <tr
                key={h.id}
                onClick={() => onSelect(h.id)}
                className={cn(
                  'group/row cursor-default border-b transition-colors last:border-0',
                  selected ? 'bg-primary/10' : 'hover:bg-fill-quaternary',
                )}
              >
                <td className="whitespace-nowrap py-2 pl-5 pr-2.5 tabular-nums">
                  {dayFormat.format(h.timestamp)}
                  <div className="text-caption text-muted-foreground">{timeFormat.format(h.timestamp)}</div>
                </td>
                <td className="px-2.5 py-2">
                  <div className="max-w-[160px] truncate font-medium">{h.table}</div>
                  <div className="text-caption text-muted-foreground">{h.limit}</div>
                </td>
                <td className="px-2.5 py-2">
                  <Cards cards={h.heroCards} />
                </td>
                <td className={cn('px-2.5 py-2', flopCol)}>
                  <Cards cards={flopOf(h)} />
                </td>
                <td className="px-2.5 py-2 font-semibold">{h.heroPosition ?? '—'}</td>
                {opponentOf && (
                  <td className="px-2.5 py-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 font-semibold">{opponent?.position ?? '—'}</span>
                      <Cards cards={opponent?.cards} />
                    </div>
                  </td>
                )}
                <td className={cn('px-2.5 py-2 font-mono text-footnote', preflopCol)}>
                  <PreflopActions actions={h.preflopActions} />
                </td>
                <td className={cn('px-2.5 py-2', showdownCol)}>
                  {h.showdown ? (
                    <span className={cn('font-medium', h.wonAtShowdown ? 'text-positive' : 'text-negative')}>
                      {h.wonAtShowdown ? 'Gagné' : 'Perdu'}
                    </span>
                  ) : (
                    <span className="text-tertiary">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">
                  {formatStake(h.pot, isCash)}
                  <div className="text-caption text-muted-foreground">{formatNumber(potBB(h), 1, ' bb')}</div>
                </td>
                <td className={cn('whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums', toneClass(h.net))}>
                  {signed(formatStake(h.net, isCash), h.net)}
                  <div className="text-caption font-normal opacity-80">{signed(formatNumber(bb, 1, ' bb'), bb)}</div>
                </td>
                <td className="py-2 pl-2.5 pr-5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTag(h.id);
                    }}
                    title={tags.length ? 'Modifier les tags' : 'Taguer cette main'}
                    aria-label={tags.length ? 'Modifier les tags de la main' : 'Taguer la main'}
                    className="flex min-h-7 items-center rounded-full focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
                  >
                    {tags.length ? (
                      <HandTagPills tags={tags} />
                    ) : (
                      <span className="flex size-7 items-center justify-center rounded-full text-tertiary opacity-0 transition hover:bg-fill-tertiary hover:text-foreground group-focus-within/row:opacity-100 group-hover/row:opacity-100">
                        <Tag className="size-4" />
                      </span>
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

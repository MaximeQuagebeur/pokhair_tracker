'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Tag } from 'lucide-react';
import { HandTagPills, HandTagsDialog } from '@/components/hands/hand-tags';
import { MiniCard } from '@/components/hands/PlayingCard';
import { PreflopActions, PreflopActionsHeader } from '@/components/hands/preflop-actions';
import { useHandTagging } from '@/hooks/use-hand-tags';
import type { HandTag } from '@/lib/annotations';
import { netBB, potBB, type SortDir, type SortKey } from '@/lib/poker/hand-search';
import { shownVillain } from '@/lib/poker/players';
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
  /** Shows the position and cards of this opponent instead of those of the first villain shown (player filter). */
  opponentOf?: (hand: HandRecord) => HandOpponent | undefined;
  /** Makes the date and result headers sortable. */
  sort?: HandSort;
  /** Menu of each row, at the end of the tags (desktop). */
  actions?: (hand: HandRecord) => ReactNode;
  /** Leaves out what the hands won or lost. */
  hideResults?: boolean;
  /** Keeps the headers in view: the parent scrolls instead of the table (desktop). */
  stickyHeader?: boolean;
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

function Cards({ cards, large }: { cards: readonly string[] | null | undefined; large?: boolean }) {
  return cards?.length ? (
    <span className="flex gap-[3px]">
      {cards.map((c) => (
        <MiniCard key={c} card={c} large={large} />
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

function DesktopHandTable({ hands, selectedId, onSelect, opponentOf, tagsOf, onTag, sort, actions, hideResults, stickyHeader }: TaggedProps & { onTag: (handId: string) => void }) {
  const th = 'whitespace-nowrap px-2.5 py-2';
  // Secondary columns leave narrow windows first (the opponent column of the player directory needs room too).
  const preflopCol = 'max-xl:hidden';
  const potCol = 'max-[1080px]:hidden';
  return (
    <div className={cn('max-md:hidden', !stickyHeader && 'overflow-x-auto')}>
      <table className="w-full text-footnote">
        <thead className={cn(stickyHeader && 'sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_var(--separator)]')}>
          <tr className="border-b text-left label-caps [&_th]:font-semibold">
            <th className={cn(th, 'pl-5')} aria-sort={sort?.key === 'date' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
              <SortHeader label="Date" sortKey="date" sort={sort} />
            </th>
            <th className={th}>Limite</th>
            <th className={th}>Cartes</th>
            <th className={th}>Board</th>
            <th className={th}>Pos.</th>
            <th className={th} title={opponentOf ? undefined : 'Cartes montrées à l’abattage (le premier joueur après vous s’il y en a plusieurs)'}>
              Villain
            </th>
            <th className={cn(th, preflopCol)}>
              <PreflopActionsHeader />
            </th>
            <th className={cn(th, 'text-right', potCol)}>Pot</th>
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
            const villain = opponentOf ? opponentOf(h) : shownVillain(h);
            const tags = tagsOf(h.id);
            const selected = selectedId === h.id;
            return (
              <tr
                key={h.id}
                data-hand={h.id}
                onClick={() => onSelect(h.id)}
                className={cn(
                  'group/row cursor-pointer border-b transition-colors last:border-0',
                  selected ? 'bg-primary/10' : 'hover:bg-fill-quaternary',
                )}
              >
                <td className="whitespace-nowrap py-2 pl-5 pr-2.5 tabular-nums">
                  {dayFormat.format(h.timestamp)}
                  <div className="text-caption text-muted-foreground">{timeFormat.format(h.timestamp)}</div>
                </td>
                <td className="whitespace-nowrap px-2.5 py-2 font-medium" title={h.table}>
                  {h.limit}
                </td>
                <td className="px-2.5 py-2">
                  <Cards cards={h.heroCards} large />
                </td>
                <td className="px-2.5 py-2">
                  <Cards cards={h.board} large />
                </td>
                <td className="px-2.5 py-2 font-semibold">{h.heroPosition ?? '—'}</td>
                <td className="px-2.5 py-2" title={villain && !hideResults ? [villain.name, villain.position].filter(Boolean).join(' · ') : undefined}>
                  <div className="flex items-center gap-2">
                    {opponentOf && <span className="w-8 font-semibold">{villain?.position ?? '—'}</span>}
                    <Cards cards={hideResults ? null : villain?.cards} large />
                  </div>
                </td>
                <td className={cn('px-2.5 py-2 font-mono text-footnote', preflopCol)}>
                  <PreflopActions actions={h.preflopActions} />
                </td>
                <td className={cn('whitespace-nowrap px-2.5 py-2 text-right tabular-nums', potCol)}>
                  {formatStake(h.pot, isCash)}
                  <div className="text-caption text-muted-foreground">{formatNumber(potBB(h), 1, ' bb')}</div>
                </td>
                <td className={cn('whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums', !hideResults && toneClass(h.net))}>
                  {hideResults ? (
                    <span className="text-tertiary">—</span>
                  ) : (
                    <>
                      {signed(formatStake(h.net, isCash), h.net)}
                      <div className="text-caption font-normal opacity-80">{signed(formatNumber(bb, 1, ' bb'), bb)}</div>
                    </>
                  )}
                </td>
                <td className={cn('py-2 pl-2.5', actions ? 'pr-3' : 'pr-5')}>
                  <div className="flex items-center justify-between gap-2">
                    {/* The menu of the row also tags: no need for a second button on untagged hands. */}
                    {tags.length || !actions ? (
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
                    ) : (
                      <span />
                    )}
                    {/* A click in the menu (even in its portal) does not open the hand. */}
                    {actions && <span onClick={(e) => e.stopPropagation()}>{actions(h)}</span>}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

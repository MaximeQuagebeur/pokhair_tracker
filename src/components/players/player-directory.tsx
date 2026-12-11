'use client';

import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, Settings, StickyNote, Tags, X } from 'lucide-react';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { TagManagerDialog } from '@/components/players/tag-dialogs';
import { PlayerAvatar, TagPill } from '@/components/players/tag-pill';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterField, FilterPanel, mobileSelectClass } from '@/components/ui/filter-panel';
import { Segmented } from '@/components/ui/segmented';
import { usePlayerNotes, usePlayerTags } from '@/hooks/use-player-annotations';
import type { PlayerTag } from '@/lib/annotations';
import { GAME_OPTIONS } from '@/lib/poker/filters';
import type { SortDir } from '@/lib/poker/hand-search';
import {
  aggregatePlayers,
  playerRows,
  searchPlayers,
  sortPlayers,
  type PlayerRow,
  type PlayerSortKey,
  type Ratio,
} from '@/lib/poker/players';
import type { HandRecord } from '@/lib/poker/types';
import { cn, formatNumber } from '@/lib/utils';
import { usePlayersStore } from '@/stores/usePlayersStore';
import { useRoomStore } from '@/stores/useRoomStore';

const PAGE_SIZE = 100;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const controlClass =
  'h-[34px] rounded-md border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export const playerHref = (key: string) => `/players/?id=${encodeURIComponent(key)}`;
const pct = (r: Ratio) => formatNumber(r.pct, 0);
const toneClass = (v: number | null) => cn(v !== null && v > 0 && 'text-emerald-500', v !== null && v < 0 && 'text-red-500');

// Secondary columns disappear on narrow windows.
const COLUMNS: { key: Exclude<PlayerSortKey, 'name'>; label: string; title: string; className?: string }[] = [
  { key: 'hands', label: 'Mains', title: 'Mains jouées avec vous' },
  { key: 'vpip', label: 'VPIP', title: 'Argent mis volontairement préflop (%)' },
  { key: 'pfr', label: 'PFR', title: 'Relance préflop (%)' },
  { key: 'threeBet', label: '3Bet', title: 'Sur-relance face à une relance préflop (%)' },
  { key: 'af', label: 'AF', title: 'Aggression Factor : (mises + relances) / calls après le flop' },
  { key: 'wtsd', label: 'WTSD', title: 'Flops vus menés jusqu’à l’abattage (%)', className: 'max-lg:hidden' },
  { key: 'winrate', label: 'bb/100', title: 'Gains du joueur dans vos mains cash' },
  { key: 'lastSeen', label: 'Dernière main', title: 'Date de la dernière main jouée ensemble', className: 'max-xl:hidden' },
];
const columnClass = (key: PlayerSortKey) => COLUMNS.find((c) => c.key === key)?.className;

const SORT_OPTIONS: { value: `${PlayerSortKey}-${SortDir}`; label: string }[] = [
  { value: 'hands-desc', label: 'Plus de mains' },
  { value: 'lastSeen-desc', label: 'Croisés récemment' },
  { value: 'name-asc', label: 'Nom (A → Z)' },
  { value: 'vpip-desc', label: 'VPIP ↓' },
  { value: 'pfr-desc', label: 'PFR ↓' },
  { value: 'threeBet-desc', label: '3Bet ↓' },
  { value: 'af-desc', label: 'AF ↓' },
  { value: 'winrate-desc', label: 'bb/100 ↓' },
  { value: 'winrate-asc', label: 'bb/100 ↑' },
];

function SearchInput({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Rechercher un joueur…"
        aria-label="Rechercher un joueur"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        className="h-[34px] w-full rounded-md border bg-background pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring max-md:h-11 max-md:rounded-xl max-md:text-base"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Effacer la recherche"
          className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function TagSelect({ value, tags, onChange, className }: { value: string; tags: PlayerTag[]; onChange: (v: string) => void; className: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label="Filtrer par tag">
      <option value="all">Tous les tags</option>
      <option value="none">Sans tag</option>
      {tags.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}

function EmptyCard({ children }: { children: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-4 p-12 text-center text-muted-foreground max-md:rounded-2xl max-md:p-8">
      {children}
    </Card>
  );
}

export function PlayerDirectory({ hands }: { hands: HandRecord[] | undefined }) {
  const router = useRouter();
  const room = useRoomStore((s) => s.room);
  const { search, game, tag, sortKey, sortDir, page, setSearch, setGame, setTag, sortBy, setSort, setPage } = usePlayersStore();
  const { tags, byId: tagsById } = usePlayerTags();
  const notes = usePlayerNotes();
  const [managingTags, setManagingTags] = useState(false);
  const query = useDeferredValue(search);

  const rows = useMemo(() => playerRows(aggregatePlayers(hands ?? [], { room, game })), [hands, room, game]);
  const sorted = useMemo(() => sortPlayers(rows, sortKey, sortDir), [rows, sortKey, sortDir]);
  const tagFilter = tag === 'all' || tag === 'none' || tagsById.has(tag) ? tag : 'all';
  const tagOf = (key: string) => {
    const id = notes.get(key)?.tagId;
    return id ? tagsById.get(id) : undefined;
  };
  const filtered = useMemo(() => {
    const found = searchPlayers(sorted, query);
    if (tagFilter === 'all') return found;
    return found.filter((r) => {
      const id = notes.get(r.summary.key)?.tagId;
      const current = id ? tagsById.get(id) : undefined;
      return tagFilter === 'none' ? !current : current?.id === tagFilter;
    });
  }, [sorted, query, tagFilter, notes, tagsById]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const hasOpponents = useMemo(() => !!hands?.some((h) => h.opponents), [hands]);
  const sortValue = `${sortKey}-${sortDir}` as const;
  const sortOptions = SORT_OPTIONS.some((o) => o.value === sortValue)
    ? SORT_OPTIONS
    : [{ value: sortValue, label: 'Tri personnalisé' }, ...SORT_OPTIONS];
  const summary = [
    GAME_OPTIONS.find((o) => o.value === game)?.label,
    tagFilter === 'none' ? 'Sans tag' : tagFilter !== 'all' && tagsById.get(tagFilter)?.name,
    sortOptions.find((o) => o.value === sortValue)?.label,
  ]
    .filter(Boolean)
    .join(' · ');

  const sortIcon = (key: PlayerSortKey) =>
    sortKey === key ? sortDir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null;
  const header = (key: PlayerSortKey, label: string, title: string, align: 'left' | 'right' = 'right') => (
    <th key={key} className={cn('px-2.5 py-2 font-medium', align === 'right' && 'text-right', columnClass(key))} title={title}>
      <button
        type="button"
        onClick={() => sortBy(key)}
        className={cn(
          'inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground',
          sortKey === key && 'text-foreground',
        )}
      >
        {label}
        {sortIcon(key)}
      </button>
    </th>
  );

  let content: ReactNode;
  if (!hands) content = <p className="p-12 text-center text-sm text-muted-foreground">Chargement…</p>;
  else if (!hands.length) {
    content = (
      <EmptyCard>
        <p>Aucune main importée. Sélectionnez votre dossier d&apos;historique dans les réglages pour commencer.</p>
        <Link href="/settings" className={buttonVariants()}>
          <Settings />
          Ouvrir les réglages
        </Link>
      </EmptyCard>
    );
  } else if (!hasOpponents) {
    content = (
      <EmptyCard>
        <p>
          Les joueurs apparaîtront une fois vos historiques ré-analysés : c&apos;est automatique sur PC, et sur
          mobile après la synchronisation du PC.
        </p>
      </EmptyCard>
    );
  } else if (!filtered.length) {
    content = <EmptyCard>{rows.length ? 'Aucun joueur ne correspond à cette recherche.' : 'Aucun joueur pour ces filtres.'}</EmptyCard>;
  } else {
    content = (
      <>
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {filtered.length.toLocaleString('fr-FR')} joueur{filtered.length > 1 ? 's' : ''}
          </span>
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Page précédente">
                <ChevronLeft />
              </Button>
              <span className="tabular-nums">
                {currentPage + 1} / {pageCount}
              </span>
              <Button
                variant="ghost"
                size="icon"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
                aria-label="Page suivante"
              >
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>

        <ul className="flex flex-col gap-2 md:hidden">
          {visible.map(({ summary: s, stats }) => {
            const playerTag = tagOf(s.key);
            return (
              <li key={s.key}>
                <Link
                  href={playerHref(s.key)}
                  className="flex items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 transition-transform active:scale-[0.98] active:bg-accent"
                >
                  <PlayerAvatar name={s.name} tag={playerTag} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{s.name}</span>
                      {notes.get(s.key)?.note && <StickyNote className="size-3.5 shrink-0 text-muted-foreground" aria-label="Note" />}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5">
                      {playerTag && <TagPill tag={playerTag} />}
                      <span className="truncate text-xs text-muted-foreground">
                        {s.hands.toLocaleString('fr-FR')} main{s.hands > 1 ? 's' : ''}
                        {room === 'all' && ` · ${ROOM_LABELS[s.room]}`}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs tabular-nums">
                    <div className="font-semibold">
                      {pct(stats.vpip)} / {pct(stats.pfr)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">VPIP / PFR</div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                </Link>
              </li>
            );
          })}
        </ul>

        <Card className="overflow-x-auto max-md:hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                {header('name', 'Joueur', 'Pseudo', 'left')}
                {room === 'all' && <th className="px-2.5 py-2 font-medium uppercase tracking-wide">Room</th>}
                {COLUMNS.map((c) => header(c.key, c.label, c.title))}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ summary: s, stats }: PlayerRow) => {
                const playerTag = tagOf(s.key);
                return (
                  <tr
                    key={s.key}
                    onClick={() => router.push(playerHref(s.key))}
                    className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-accent/60"
                  >
                    <td className="px-2.5 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <PlayerAvatar name={s.name} tag={playerTag} />
                        <Link
                          href={playerHref(s.key)}
                          onClick={(e) => e.stopPropagation()}
                          className="max-w-[220px] truncate font-medium hover:underline"
                        >
                          {s.name}
                        </Link>
                        {playerTag && <TagPill tag={playerTag} />}
                        {notes.get(s.key)?.note && (
                          <StickyNote className="size-3.5 shrink-0 text-muted-foreground" aria-label="Note" />
                        )}
                      </div>
                    </td>
                    {room === 'all' && <td className="px-2.5 py-2 text-muted-foreground">{ROOM_LABELS[s.room]}</td>}
                    <td className="px-2.5 py-2 text-right tabular-nums">{s.hands.toLocaleString('fr-FR')}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{pct(stats.vpip)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{pct(stats.pfr)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{pct(stats.threeBet)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{formatNumber(stats.af, 1)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums max-lg:hidden">{pct(stats.wtsd)}</td>
                    <td className={cn('px-2.5 py-2 text-right tabular-nums', toneClass(stats.winrate))}>
                      {formatNumber(stats.winrate, 1)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-muted-foreground max-xl:hidden">
                      {dayFormat.format(s.lastSeen)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-[28px] max-md:font-bold">Répertoire</h1>
          <p className="text-sm text-muted-foreground">
            {hands
              ? `${rows.length.toLocaleString('fr-FR')} joueur${rows.length > 1 ? 's' : ''} croisé${rows.length > 1 ? 's' : ''}${room !== 'all' ? ` sur ${ROOM_LABELS[room]}` : ''}`
              : '\u00a0'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RoomSelect variant="pill" className="md:hidden" />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setManagingTags(true)}
            aria-label="Gérer les tags"
            className="max-md:size-8 max-md:rounded-full max-md:p-0"
          >
            <Tags />
            <span className="max-md:hidden">Gérer les tags</span>
          </Button>
        </div>
      </div>

      {!!hands?.length && hasOpponents && (
        <>
          <Card className="flex flex-wrap items-center gap-3 p-4 max-md:hidden">
            <SearchInput value={search} onChange={setSearch} className="w-64" />
            <Segmented value={game} options={GAME_OPTIONS} onChange={setGame} />
            <TagSelect value={tagFilter} tags={tags} onChange={setTag} className={controlClass} />
          </Card>
          <div className="flex flex-col gap-3 md:hidden">
            <SearchInput value={search} onChange={setSearch} />
            <FilterPanel summary={summary} activeCount={[game !== 'all', tagFilter !== 'all'].filter(Boolean).length}>
              <FilterField label="Jeu">
                <Segmented fill value={game} options={GAME_OPTIONS} onChange={setGame} />
              </FilterField>
              <div className="grid grid-cols-2 gap-3">
                <FilterField label="Tag">
                  <TagSelect value={tagFilter} tags={tags} onChange={setTag} className={mobileSelectClass} />
                </FilterField>
                <FilterField label="Tri">
                  <select
                    value={sortValue}
                    onChange={(e) => {
                      const [key, dir] = e.target.value.split('-') as [PlayerSortKey, SortDir];
                      setSort(key, dir);
                    }}
                    className={mobileSelectClass}
                    aria-label="Tri"
                  >
                    {sortOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </FilterField>
              </div>
            </FilterPanel>
          </div>
        </>
      )}

      {content}
      {managingTags && <TagManagerDialog onClose={() => setManagingTags(false)} />}
    </div>
  );
}

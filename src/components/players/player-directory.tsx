'use client';

import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookUser, ChevronDown, ChevronUp, Layers, LoaderCircle, Settings, StickyNote, Tag, Tags, UserRoundSearch } from 'lucide-react';
import { TagGlyph } from '@/components/filters/hand-filters';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { TagManagerDialog } from '@/components/players/tag-dialogs';
import { PlayerAvatar, TagPill } from '@/components/players/tag-pill';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { choiceFilter, FilterBar } from '@/components/ui/filters';
import { List, ListRow } from '@/components/ui/list';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { PopUpButton } from '@/components/ui/popover';
import { SearchField } from '@/components/ui/search-field';
import { usePlayerNotes, usePlayerTags } from '@/hooks/use-player-annotations';
import { GAME_OPTIONS } from '@/lib/poker/filters';
import type { SortDir } from '@/lib/poker/hand-search';
import { classifyPlayer, PROFILE_TAGS } from '@/lib/poker/player-insights';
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
import { cn, formatNumber, toneClass } from '@/lib/utils';
import { usePlayersStore } from '@/stores/usePlayersStore';
import { useRoomStore } from '@/stores/useRoomStore';

const PAGE_SIZE = 100;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });

export const playerHref = (key: string) => `/players/?id=${encodeURIComponent(key)}`;
const pct = (r: Ratio) => formatNumber(r.pct, 0);
const plural = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`;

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
  { value: 'vpip-desc', label: 'VPIP le plus haut' },
  { value: 'pfr-desc', label: 'PFR le plus haut' },
  { value: 'threeBet-desc', label: '3Bet le plus haut' },
  { value: 'af-desc', label: 'AF le plus haut' },
  { value: 'winrate-desc', label: 'Plus gros gagnants' },
  { value: 'winrate-asc', label: 'Plus gros perdants' },
];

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

  const filters = [
    choiceFilter({
      id: 'game',
      label: 'Jeu',
      icon: Layers,
      value: game,
      defaultValue: 'all',
      options: GAME_OPTIONS,
      onChange: setGame,
      display: 'chips',
    }),
    choiceFilter({
      id: 'tag',
      label: 'Tag',
      icon: Tag,
      value: tagFilter,
      defaultValue: 'all',
      options: [
        { value: 'all', label: 'Tous les tags' },
        { value: 'none', label: 'Sans tag' },
        ...tags.map((t) => ({ value: t.id, label: t.name, icon: <TagGlyph tag={t} /> })),
      ],
      onChange: setTag,
      display: 'chips',
      hidden: tags.length === 0,
    }),
  ];

  const header = (key: PlayerSortKey, label: string, title: string, align: 'left' | 'right' = 'right') => {
    const active = sortKey === key;
    return (
      <th
        key={key}
        className={cn('whitespace-nowrap px-3 py-2.5 font-semibold', align === 'right' && 'text-right', key === 'name' && 'pl-5', columnClass(key))}
        title={title}
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          onClick={() => sortBy(key)}
          className={cn(
            'inline-flex items-center gap-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
            align === 'right' && 'flex-row-reverse',
            active && 'text-foreground',
          )}
        >
          {label}
          {active ? sortDir === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" /> : <span className="size-3.5" />}
        </button>
      </th>
    );
  };

  let content: ReactNode;
  if (!hands) {
    content = (
      <div className="flex items-center justify-center gap-2 py-20 text-subheadline text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        Chargement…
      </div>
    );
  } else if (!hands.length) {
    content = (
      <Card>
        <EmptyState
          icon={BookUser}
          title="Aucune main importée"
          description="Sélectionnez votre dossier d'historique dans les réglages : les joueurs croisés apparaîtront ici."
        >
          <Link href="/settings" className={buttonVariants({ variant: 'prominent' })}>
            <Settings />
            Ouvrir les réglages
          </Link>
        </EmptyState>
      </Card>
    );
  } else if (!hasOpponents) {
    content = (
      <Card>
        <EmptyState
          icon={BookUser}
          title="Joueurs en cours d'analyse"
          description="Les joueurs apparaîtront une fois vos historiques ré-analysés : c'est automatique sur PC, et sur mobile après la synchronisation du PC."
        />
      </Card>
    );
  } else if (!filtered.length) {
    content = (
      <Card>
        <EmptyState
          icon={UserRoundSearch}
          title="Aucun joueur"
          description={rows.length ? 'Aucun joueur ne correspond à cette recherche.' : 'Aucun joueur pour ces filtres.'}
        />
      </Card>
    );
  } else {
    content = (
      <>
        <div className="flex items-center justify-between gap-3">
          <p className="text-footnote font-semibold">{plural(filtered.length, 'joueur')}</p>
          <div className="flex items-center gap-2">
            <PopUpButton
              label="Trier les joueurs"
              prefix="Trier :"
              variant="ghost"
              size="sm"
              align="end"
              value={sortValue}
              options={sortOptions}
              onChange={(v) => {
                const [key, dir] = v.split('-') as [PlayerSortKey, SortDir];
                setSort(key, dir);
              }}
              className="md:hidden"
            />
            <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="max-md:hidden" />
          </div>
        </div>

        <List className="md:hidden">
          {visible.map(({ summary: s, stats }) => {
            const playerTag = tagOf(s.key);
            const automaticTag = PROFILE_TAGS[classifyPlayer(s, stats).id];
            return (
              <ListRow
                key={s.key}
                href={playerHref(s.key)}
                chevron
                leading={<PlayerAvatar name={s.name} tag={automaticTag} size="md" />}
                title={
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium">{s.name}</span>
                    {notes.get(s.key)?.note && <StickyNote className="size-3.5 shrink-0 text-muted-foreground" aria-label="Note" />}
                  </span>
                }
                subtitle={
                  <span className="flex min-w-0 items-center gap-1.5">
                    <TagPill tag={automaticTag} />
                    {playerTag && <TagPill tag={playerTag} />}
                    <span className="truncate">
                      {plural(s.hands, 'main')}
                      {room === 'all' && ` · ${ROOM_LABELS[s.room]}`}
                    </span>
                  </span>
                }
                trailing={
                  <span className="text-right tabular-nums">
                    <span className="block text-subheadline font-semibold text-foreground">
                      {pct(stats.vpip)} / {pct(stats.pfr)}
                    </span>
                    <span className="block text-caption-2">VPIP / PFR</span>
                  </span>
                }
              />
            );
          })}
        </List>

        <Card className="overflow-x-auto max-md:hidden">
          <table className="w-full text-callout">
            <thead>
              <tr className="border-b text-left label-caps [&_th]:font-semibold">
                {header('name', 'Joueur', 'Pseudo', 'left')}
                {room === 'all' && <th className="px-3 py-2.5 font-semibold">Room</th>}
                <th className="px-3 py-2.5 font-semibold">Tag</th>
                {COLUMNS.map((c) => header(c.key, c.label, c.title))}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ summary: s, stats }: PlayerRow) => {
                const playerTag = tagOf(s.key);
                const automaticTag = PROFILE_TAGS[classifyPlayer(s, stats).id];
                return (
                  <tr
                    key={s.key}
                    onClick={() => router.push(playerHref(s.key))}
                    className="cursor-default border-b transition-colors last:border-0 hover:bg-fill-quaternary"
                  >
                    <td className="py-2 pl-5 pr-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PlayerAvatar name={s.name} tag={automaticTag} />
                        <Link
                          href={playerHref(s.key)}
                          onClick={(e) => e.stopPropagation()}
                          className="max-w-[220px] truncate font-medium hover:text-primary"
                        >
                          {s.name}
                        </Link>
                        {notes.get(s.key)?.note && <StickyNote className="size-3.5 shrink-0 text-muted-foreground" aria-label="Note" />}
                      </div>
                    </td>
                    {room === 'all' && <td className="px-3 py-2 text-muted-foreground">{ROOM_LABELS[s.room]}</td>}
                    <td className="px-3 py-2">
                      <div className="flex min-w-max items-center gap-1.5">
                        <TagPill tag={automaticTag} />
                        {playerTag && <TagPill tag={playerTag} />}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.hands.toLocaleString('fr-FR')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(stats.vpip)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(stats.pfr)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(stats.threeBet)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(stats.af, 1)}</td>
                    <td className="px-3 py-2 text-right tabular-nums max-lg:hidden">{pct(stats.wtsd)}</td>
                    <td className={cn('px-3 py-2 text-right font-medium tabular-nums', toneClass(stats.winrate))}>
                      {formatNumber(stats.winrate, 1)}
                    </td>
                    <td className="whitespace-nowrap py-2 pl-3 pr-5 text-right tabular-nums text-muted-foreground max-xl:hidden">
                      {dayFormat.format(s.lastSeen)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="self-center" />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader
        title="Répertoire"
        subtitle={
          hands
            ? `${plural(rows.length, 'joueur')} croisé${rows.length > 1 ? 's' : ''}${room !== 'all' ? ` sur ${ROOM_LABELS[room]}` : ''}`
            : '\u00a0'
        }
        actions={
          <>
            <RoomSelect variant="pill" className="md:hidden" />
            <Button
              variant="gray"
              size="icon"
              onClick={() => setManagingTags(true)}
              aria-label="Gérer les tags"
              title="Créer, modifier ou supprimer les tags des joueurs"
            >
              <Tags />
            </Button>
          </>
        }
      />

      {!!hands?.length && hasOpponents && (
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <SearchField value={search} onChange={setSearch} placeholder="Rechercher un joueur" className="md:w-72" />
          <FilterBar
            filters={filters}
            onReset={() => {
              setGame('all');
              setTag('all');
            }}
            className="md:flex-1"
          />
        </div>
      )}

      {content}
      {managingTags && <TagManagerDialog onClose={() => setManagingTags(false)} />}
    </div>
  );
}

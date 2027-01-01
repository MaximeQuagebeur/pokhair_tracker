'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import {
  Copy,
  Ellipsis,
  FolderOpen,
  ListVideo,
  LoaderCircle,
  SearchX,
  Shuffle,
  Tags,
  ChevronRight,
  X,
} from 'lucide-react';
import { useHandFilters } from '@/components/filters/hand-filters';
import { useScopeFilters } from '@/components/filters/scope-filters';
import { HandTable } from '@/components/hands/HandTable';
import { HandDetailsPanel, HandNoteCard } from '@/components/hands/hand-details';
import { EmbeddedReplayer } from '@/components/hands/hand-replay-panels';
import { MiniCard } from '@/components/hands/PlayingCard';
import { HandTagsDialog } from '@/components/hands/hand-tags';
import { HandRowMenu } from '@/components/lab/send-to-lab';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { HandTagManagerDialog } from '@/components/players/tag-dialogs';
import { useSync } from '@/components/providers/sync-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterBar, FilterGrid, isFilterActive } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Segmented } from '@/components/ui/segmented';
import { ActionMenu, PopUpButton } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { useLabQueue } from '@/hooks/use-lab-queue';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { useHandSearch } from '@/hooks/use-hand-search';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { fetchHandText, fetchHandTexts, isCloudWeb } from '@/lib/cloud/client';
import { db } from '@/lib/db';
import { TAG_COLORS } from '@/lib/annotations';
import { netBB, SORT_OPTIONS, type SortDir, type SortKey } from '@/lib/poker/hand-search';
import { parsePlayerKey } from '@/lib/poker/players';
import { buildReplay, formatReplayAmount } from '@/lib/poker/actionEngine';
import type { HandRecord } from '@/lib/poker/types';
import { cn, formatNumber, signed, toneClass } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const PAGE_SIZE = 100;
const FILTERS_OPEN_KEY = 'pokhair.hands.filtersOpen';
const HAND_SEPARATOR = '\n\n\n';
const listDate = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const plural = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`;

/** Raw Winamax / Betclic histories of the hands, in list order (the web version downloads missing ones). */
async function loadHandTexts(ids: string[]): Promise<string[]> {
  const local = await db.handTexts.bulkGet(ids);
  const byId = new Map<string, string>();
  local.forEach((t) => t && byId.set(t.id, t.text));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length && isCloudWeb()) for (const t of await fetchHandTexts(missing)) byId.set(t.id, t.text);
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Hand history. Desktop: the whole list as a table, which shrinks to a side panel next to the replayer and the action
 * log once a hand is open. Phones: the list, hands opening on their own page.
 */
export function HandList() {
  const { chooseFolder } = useSync();
  const { selectedHandId, selectHand, replayHands, resetFilters, setFilter } = useHandFilterStore();
  const handFilters = useHandFilterStore((s) => s.filters);
  const opponent = handFilters.opponent ? parsePlayerKey(handFilters.opponent) : null;
  const isMobile = useIsMobile();
  // The hand open in the replayer stays in the list when its tags stop matching the tag filter.
  const { hands, all, filtered, room, scope, limits, tag, tagging } = useHandSearch(
    isMobile === false ? selectedHandId : null,
  );
  const { filters: scopeFilters, resetScope } = useScopeFilters(limits, !handFilters.session);
  const { primary, more } = useHandFilters(tagging, tag, all, room);
  const activeFilterCount = [...scopeFilters, ...primary, ...more].filter(isFilterActive).length;
  const filtersActive = activeFilterCount > 0;
  const [filtersOpen, setFiltersOpen] = useState(true);
  useEffect(() => setFiltersOpen(localStorage.getItem(FILTERS_OPEN_KEY) !== '0'), []);
  const toggleFiltersOpen = () => {
    localStorage.setItem(FILTERS_OPEN_KEY, filtersOpen ? '0' : '1');
    setFiltersOpen(!filtersOpen);
  };
  const [page, setPage] = useState(0);
  const [managingTags, setManagingTags] = useState(false);
  const [copying, setCopying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [sideTab, setSideTab] = useState<'list' | 'details'>('list');
  const [taggingHand, setTaggingHand] = useState<string | null>(null);
  const router = useRouter();
  const labQueue = useLabQueue();

  const openHand = (id: string) => {
    setReplayIndex(0);
    replayHands(id, null);
    // Phones use the portrait replayer page instead of the 16:9 modal.
    if (window.matchMedia(MOBILE_QUERY).matches) router.push('/replayer/');
  };

  // A click beside an open menu only closes it: it must not open the hand underneath. Read on `window`, before the menu
  // closes itself on the same press.
  const dismissing = useRef(false);
  useEffect(() => {
    const onPointerDown = () => {
      dismissing.current = !!document.querySelector('[data-dialog]');
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  const selectedIndex = selectedHandId ? filtered.findIndex((h) => h.id === selectedHandId) : -1;
  const selected = selectedIndex >= 0 ? filtered[selectedIndex] : all.find((h) => h.id === selectedHandId);
  /** Desktop: three panels view. While the hands load, the one asked for by another page is expected. */
  const replaying = !!selectedHandId && (!!selected || !hands);
  useEscapeLayer(() => selectHand(null), replaying && isMobile === false);
  // The next visit starts with the list again. On phones, the replayer tab keeps the last hand.
  useEffect(
    () => () => {
      // React runs the cleanups once more in development, without leaving the page.
      if (window.location.pathname.startsWith('/hands') || window.matchMedia(MOBILE_QUERY).matches) return;
      useHandFilterStore.getState().selectHand(null);
    },
    [],
  );
  // Closing a hand shows where it was in the table.
  const table = useRef<HTMLDivElement>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  useEffect(() => {
    if (selectedHandId) setLastId(selectedHandId);
  }, [selectedHandId]);
  useEffect(() => {
    if (replaying || !lastId) return;
    table.current?.querySelector(`[data-hand="${CSS.escape(lastId)}"]`)?.scrollIntoView({ block: 'center' });
    // Only when going back to the table, not when its rows change.
  }, [replaying]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const unit = useHandFilterStore((s) => s.replayerUnit);
  const hideResults = useHandFilterStore((s) => s.hideResults);
  const selectedText = useLiveQuery(async () => {
    if (!selectedHandId) return null;
    const value = await db.handTexts.get(selectedHandId);
    return value?.text ?? null;
  }, [selectedHandId]);
  const selectedReplay = useMemo(() => (selectedText ? buildReplay(selectedText, unit) : null), [selectedText, unit]);

  const randomHand = () => {
    const pool = filtered.length > 1 ? filtered.filter((h) => h.id !== selectedHandId) : filtered;
    if (pool.length) openHand(pool[Math.floor(Math.random() * pool.length)].id);
  };
  useEffect(() => setPage(0), [handFilters, scope, room]);
  // Keep the replayed hand visible in the list while navigating hand by hand.
  useEffect(() => {
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / PAGE_SIZE));
  }, [selectedIndex]);
  useEffect(() => setReplayIndex(0), [selectedHandId]);
  useEffect(() => {
    if (selectedHandId && selectedText === null && isCloudWeb()) void fetchHandText(selectedHandId);
  }, [selectedHandId, selectedText]);

  const copyAll = async () => {
    setCopying(true);
    const texts = loadHandTexts(filtered.map((h) => h.id));
    try {
      try {
        // A pending ClipboardItem keeps the click's user activation while the texts load (Safari).
        const blob = texts.then((t) => new Blob([t.join(HAND_SEPARATOR)], { type: 'text/plain' }));
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      } catch {
        await navigator.clipboard.writeText((await texts).join(HAND_SEPARATOR));
      }
      const n = (await texts).length;
      toast(`${plural(n, 'main')} copiée${n > 1 ? 's' : ''}`);
    } catch {
      toast('Échec de la copie', 'error');
    } finally {
      setCopying(false);
    }
  };

  const totals = useMemo(() => {
    const cash = filtered.filter((h) => h.gameType === 'cash');
    return {
      net: cash.reduce((a, h) => a + h.net, 0),
      bb: cash.reduce((a, h) => a + netBB(h), 0),
      cash: cash.length,
    };
  }, [filtered]);

  const resetAll = () => {
    resetScope();
    resetFilters();
  };
  const setSort = (key: SortKey, dir: SortDir) => {
    setFilter('sortKey', key);
    setFilter('sortDir', dir);
  };
  const empty = hands?.length === 0;
  const copyLabel = 'Copier les mains filtrées';
  const sortMenu = (
    <PopUpButton
      label="Trier les mains"
      prefix="Trier :"
      variant="ghost"
      size="sm"
      align="end"
      value={`${handFilters.sortKey}-${handFilters.sortDir}` as const}
      options={SORT_OPTIONS}
      onChange={(v) => {
        const [key, dir] = v.split('-') as [SortKey, SortDir];
        setSort(key, dir);
      }}
    />
  );
  const rowMenu = (hand: HandRecord) => (
    <HandRowMenu hand={hand} queued={labQueue?.has(hand.id) ?? false} onTag={() => setTaggingHand(hand.id)} />
  );
  const listActions = (
    <>
      <Button variant="ghost" size="icon-sm" onClick={randomHand} disabled={!filtered.length} aria-label="Main au hasard" title="Main au hasard (filtres actifs)">
        <Shuffle />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={copyAll}
        disabled={!filtered.length || copying}
        aria-label={copyLabel}
        title="Copier l'historique brut de toutes les mains filtrées"
      >
        {copying ? <LoaderCircle className="animate-spin" /> : <Copy />}
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setManagingTags(true)} aria-label="Gérer les tags" title="Créer, modifier ou supprimer les tags des mains">
        <Tags />
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader
        title="Mains"
        subtitle={ROOM_LABELS[room]}
        actions={
          <>
            <RoomSelect variant="pill" className="md:hidden" />
            {replaying && (
              <Button variant="gray" size="sm" onClick={() => selectHand(null)} title="Revenir à la liste (Échap)" className="max-md:hidden">
                <X />
                Fermer la main
              </Button>
            )}
            {!empty && (
              <>
                <Button
                  variant="gray"
                  size="icon"
                  onClick={randomHand}
                  disabled={!filtered.length}
                  aria-label="Main au hasard"
                  title="Main au hasard (filtres actifs)"
                  className="md:hidden"
                >
                  <Shuffle />
                </Button>
                <ActionMenu
                  label="Plus d'actions"
                  className="md:hidden"
                  actions={[
                    {
                      label: copyLabel,
                      icon: <Copy />,
                      onSelect: copyAll,
                      disabled: !filtered.length || copying,
                    },
                    {
                      label: 'Gérer les tags',
                      icon: <Tags />,
                      onSelect: () => setManagingTags(true),
                    },
                  ]}
                >
                  <Ellipsis />
                </ActionMenu>
              </>
            )}
          </>
        }
      />

      {empty ? (
        <Card>
          <EmptyState
            icon={ListVideo}
            title="Aucune main importée"
            description="Choisissez votre dossier d'historique Winamax ou Betclic pour importer vos mains."
          >
            <Button variant="prominent" onClick={() => chooseFolder()}>
              <FolderOpen />
              Choisir un dossier
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-4 md:hidden">
            <FilterBar
              filters={[...scopeFilters, ...primary]}
              more={more}
              onReset={resetAll}
              resultLabel={hands ? `Afficher ${plural(filtered.length, 'main')}` : undefined}
            />

            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-footnote text-muted-foreground">
                <span className="font-semibold text-foreground">{hands ? plural(filtered.length, 'main') : '…'}</span>
                {totals.cash > 0 && (
                  <>
                    <span className="max-md:hidden"> · Cash </span>
                    <span className="md:hidden"> · </span>
                    <span className={cn('font-medium tabular-nums', toneClass(totals.net))}>
                      {signed(formatNumber(totals.net, 2, ' €'), totals.net)}
                    </span>
                    <span className={cn('tabular-nums max-md:hidden', toneClass(totals.bb))}>
                      {' '}
                      ({signed(formatNumber(totals.bb, 1, ' bb'), totals.bb)})
                    </span>
                  </>
                )}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                {sortMenu}
                <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="max-md:hidden" />
              </div>
            </div>
          </div>

          {replaying && (
            <div className="hidden h-[calc(100dvh-8.75rem)] min-h-[520px] grid-cols-[minmax(240px,300px)_minmax(0,1fr)] gap-2.5 md:grid xl:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.7fr)_minmax(260px,0.85fr)] 2xl:grid-cols-[340px_minmax(0,1fr)_340px]">
            <div className="flex min-h-0 flex-col gap-2.5">
            <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Below xl the details panel shares this column with the list. */}
              <div className="border-b p-2 xl:hidden">
                <Segmented
                  aria-label="Panneau"
                  size="sm"
                  fill
                  value={sideTab}
                  options={[
                    { value: 'list', label: 'Historique' },
                    { value: 'details', label: 'Déroulé' },
                  ]}
                  onChange={setSideTab}
                />
              </div>
              <div className={cn('flex min-h-0 flex-1 flex-col', sideTab === 'details' && 'max-xl:hidden')}>
                <div className="flex flex-col gap-2.5 border-b p-2.5">
                  <div className="flex items-center gap-1">
                    <span className="label-caps flex-1">Historique</span>
                    {listActions}
                  </div>
                  <button
                    type="button"
                    onClick={toggleFiltersOpen}
                    aria-expanded={filtersOpen}
                    className="-my-0.5 flex items-center gap-1.5 self-start rounded text-footnote font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <ChevronRight className={cn('size-3.5 transition-transform', filtersOpen && 'rotate-90')} />
                    Filtres
                    {activeFilterCount > 0 && (
                      <span className="rounded-[4px] bg-primary px-1 text-caption-2 font-semibold tabular-nums text-primary-foreground">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                  {filtersOpen && <FilterGrid filters={[...scopeFilters, ...primary, ...more]} />}
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-caption text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {hands ? plural(filtered.length, 'main') : '…'}
                      </span>
                      {all.length > 0 && <> sur {all.length.toLocaleString('fr-FR')}</>}
                      {totals.cash > 0 && !hideResults && (
                        <>
                          {' · '}
                          <span className={cn('font-medium tabular-nums', toneClass(totals.net))}>
                            {unit === 'bb' ? signed(formatNumber(totals.bb, 1, ' bb'), totals.bb) : signed(formatNumber(totals.net, 2, ' €'), totals.net)}
                          </span>
                        </>
                      )}
                      {filtersActive && (
                        <>
                          {' · '}
                          <button type="button" onClick={resetAll} className="text-primary hover:underline">
                            Réinitialiser
                          </button>
                        </>
                      )}
                    </p>
                    {sortMenu}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {visible.length ? (
                    <ul>
                      {visible.map((hand) => {
                        const active = selectedHandId === hand.id;
                        const tags = (tagging.idsByHand.get(hand.id) ?? []).flatMap((id) => tagging.byId.get(id) ?? []);
                        return (
                          <li
                            key={hand.id}
                            className={cn(
                              'group/row flex items-center border-b transition-colors',
                              active
                                ? 'bg-primary/10 shadow-[inset_2px_0_0_rgb(var(--primary))]'
                                : 'hover:bg-fill-quaternary',
                            )}
                          >
                            <button
                              type="button"
                              ref={active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                              onClick={() => !dismissing.current && openHand(hand.id)}
                              className="grid min-w-0 flex-1 grid-cols-[62px_34px_minmax(0,1fr)_auto] items-center gap-2 py-1.5 pl-2.5 text-left"
                            >
                              <span className="flex gap-0.5">
                                {hand.heroCards.length ? (
                                  hand.heroCards.map((c) => <MiniCard key={c} card={c} />)
                                ) : (
                                  <span className="text-tertiary">—</span>
                                )}
                              </span>
                              <span className="font-mono text-caption font-semibold text-muted-foreground">
                                {hand.heroPosition ?? '—'}
                              </span>
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-mono text-caption tabular-nums text-muted-foreground">
                                  {listDate.format(hand.timestamp)} · {hand.limit}
                                </span>
                                {tags.length > 0 && (
                                  <span className="flex shrink-0 gap-0.5" title={tags.map((t) => t.name).join(', ')}>
                                    {tags.slice(0, 4).map((t) => (
                                      <span
                                        key={t.id}
                                        className="size-2 rounded-full"
                                        style={{ backgroundColor: (TAG_COLORS[t.color] ?? TAG_COLORS.gray).bg }}
                                      />
                                    ))}
                                  </span>
                                )}
                              </span>
                              <span
                                className={cn(
                                  'text-right font-mono text-caption font-semibold tabular-nums',
                                  !hideResults && toneClass(hand.net),
                                )}
                              >
                                {hideResults ? '' : signed(formatReplayAmount(hand.net, { isCash: hand.gameType === 'cash', bigBlind: hand.bigBlind }, unit), hand.net)}
                              </span>
                            </button>
                            <span className="mx-1 flex">{rowMenu(hand)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : hands ? (
                    <EmptyState
                      icon={SearchX}
                      title="Aucune main"
                      description="Aucune main ne correspond à ces filtres."
                    >
                      <Button variant="tinted" size="sm" onClick={resetAll}>
                        Réinitialiser les filtres
                      </Button>
                    </EmptyState>
                  ) : (
                    <p className="flex items-center justify-center gap-2 py-16 text-footnote text-muted-foreground">
                      <LoaderCircle className="size-4 animate-spin" />
                      Chargement…
                    </p>
                  )}
                </div>
                {pageCount > 1 && (
                  <div className="flex justify-center border-t py-1">
                    <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />
                  </div>
                )}
              </div>
              <div className={cn('min-h-0 flex-1 xl:hidden', sideTab !== 'details' && 'hidden')}>
                {selected ? (
                  <HandDetailsPanel
                    hand={selected}
                    replay={selectedReplay}
                    rawText={selectedText ?? null}
                    index={Math.min(replayIndex, (selectedReplay?.steps.length ?? 1) - 1)}
                    onSelect={setReplayIndex}
                  />
                ) : null}
              </div>
            </Card>
            {selected && sideTab === 'details' && <HandNoteCard key={selected.id} handId={selected.id} className="xl:hidden" />}
            </div>

            <Card className="min-h-0 animate-slide-in overflow-hidden">
              {selected ? (
                <EmbeddedReplayer
                  hand={selected}
                  replay={selectedReplay}
                  loading={selectedText === undefined}
                  index={replayIndex}
                  onIndexChange={setReplayIndex}
                  counter={selectedIndex >= 0 ? `${selectedIndex + 1} / ${filtered.length}` : undefined}
                  onPrevHand={selectedIndex > 0 ? () => selectHand(filtered[selectedIndex - 1].id) : undefined}
                  onNextHand={
                    selectedIndex >= 0 && selectedIndex < filtered.length - 1
                      ? () => selectHand(filtered[selectedIndex + 1].id)
                      : undefined
                  }
                  onRandomHand={filtered.length ? randomHand : undefined}
                />
              ) : null}
            </Card>

            <div className="hidden min-h-0 animate-slide-in flex-col gap-2.5 xl:flex">
            <Card className="min-h-0 flex-1 overflow-hidden">
              {selected ? (
                <HandDetailsPanel
                  hand={selected}
                  replay={selectedReplay}
                  rawText={selectedText ?? null}
                  index={Math.min(replayIndex, (selectedReplay?.steps.length ?? 1) - 1)}
                  onSelect={setReplayIndex}
                />
              ) : null}
            </Card>
            {selected && <HandNoteCard key={selected.id} handId={selected.id} />}
            </div>
          </div>
          )}

          <div className={cn('md:h-[calc(100dvh-8.75rem)] md:min-h-[520px]', replaying && 'md:hidden')}>
            <Card className="overflow-hidden max-md:rounded-none max-md:bg-transparent max-md:shadow-none md:flex md:h-full md:flex-col">
              <div className="flex flex-col gap-3 border-b px-4 py-3 max-md:hidden">
                <FilterBar filters={[...scopeFilters, ...primary]} more={more} onReset={resetAll} />
                <div className="flex items-center gap-4">
                  <p className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">
                    <span className="font-semibold text-foreground">{hands ? plural(filtered.length, 'main') : '…'}</span>
                    {all.length > 0 && <> sur {all.length.toLocaleString('fr-FR')}</>}
                    {totals.cash > 0 && !hideResults && (
                      <>
                        {' · Cash '}
                        <span className={cn('font-medium tabular-nums', toneClass(totals.net))}>{signed(formatNumber(totals.net, 2, ' €'), totals.net)}</span>
                        <span className={cn('tabular-nums', toneClass(totals.bb))}> ({signed(formatNumber(totals.bb, 1, ' bb'), totals.bb)})</span>
                      </>
                    )}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    {sortMenu}
                    {listActions}
                  </div>
                </div>
              </div>
              <div ref={table} className="md:min-h-0 md:flex-1 md:overflow-auto">
                {visible.length ? (
                  <HandTable
                    hands={visible}
                    selectedId={selectedHandId ?? lastId}
                    onSelect={(id) => !dismissing.current && openHand(id)}
                    opponentOf={opponent ? (h) => h.opponents?.find((o) => o.name === opponent.name) : undefined}
                    sort={{
                      key: handFilters.sortKey,
                      dir: handFilters.sortDir,
                      onSort: setSort,
                    }}
                    actions={rowMenu}
                    hideResults={hideResults}
                    stickyHeader
                  />
                ) : hands ? (
                  <EmptyState icon={SearchX} title="Aucune main" description="Aucune main ne correspond à ces filtres.">
                    <Button variant="tinted" onClick={resetAll}>
                      Réinitialiser les filtres
                    </Button>
                  </EmptyState>
                ) : (
                  <div className="flex items-center justify-center gap-2 py-20 text-subheadline text-muted-foreground">
                    <LoaderCircle className="size-4 animate-spin" />
                    Chargement…
                  </div>
                )}
              </div>
              {pageCount > 1 && (
                <div className="flex justify-center border-t py-1.5 max-md:hidden">
                  <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} />
                </div>
              )}
            </Card>
            <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="mt-4 self-center md:hidden" />
          </div>
        </>
      )}

      {managingTags && <HandTagManagerDialog onClose={() => setManagingTags(false)} />}
      {taggingHand && <HandTagsDialog handId={taggingHand} onClose={() => setTaggingHand(null)} />}
    </div>
  );
}

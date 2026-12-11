'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Ellipsis, FolderOpen, ListVideo, LoaderCircle, SearchX, Shuffle, Tags } from 'lucide-react';
import { useHandFilters } from '@/components/filters/hand-filters';
import { useScopeFilters } from '@/components/filters/scope-filters';
import { HandTable } from '@/components/hands/HandTable';
import { PokerTableReplayer } from '@/components/hands/PokerTableReplayer';
import { RoomSelect, ROOM_LABELS } from '@/components/layout/room-select';
import { HandTagManagerDialog } from '@/components/players/tag-dialogs';
import { useSync } from '@/components/providers/sync-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterBar } from '@/components/ui/filters';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { ActionMenu, PopUpButton } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { useHandSearch } from '@/hooks/use-hand-search';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { fetchHandTexts, isCloudWeb } from '@/lib/cloud/client';
import { db } from '@/lib/db';
import { netBB, SORT_OPTIONS, type SortDir, type SortKey } from '@/lib/poker/hand-search';
import { cn, formatNumber, signed, toneClass } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const PAGE_SIZE = 100;
const HAND_SEPARATOR = '\n\n\n';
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

/** Hand history: header actions, filters, results and the list (replayer modal on desktop). */
export function HandList() {
  const { chooseFolder } = useSync();
  const { selectedHandId, selectHand, replayHands, resetFilters, setFilter } = useHandFilterStore();
  const handFilters = useHandFilterStore((s) => s.filters);
  const isMobile = useIsMobile();
  // The hand open in the replayer stays in the list when its tags stop matching the tag filter.
  const { hands, all, filtered, room, scope, limits, tag, tagging } = useHandSearch(isMobile === false ? selectedHandId : null);
  const { filters: scopeFilters, resetScope } = useScopeFilters(limits);
  const { primary, more } = useHandFilters(tagging, tag);
  const [page, setPage] = useState(0);
  const [managingTags, setManagingTags] = useState(false);
  const [copying, setCopying] = useState(false);
  const router = useRouter();

  const openHand = (id: string) => {
    replayHands(id, null);
    // Phones use the portrait replayer page instead of the 16:9 modal.
    if (window.matchMedia(MOBILE_QUERY).matches) router.push('/replayer/');
  };

  const selectedIndex = selectedHandId ? filtered.findIndex((h) => h.id === selectedHandId) : -1;
  const selected = selectedIndex >= 0 ? filtered[selectedIndex] : all.find((h) => h.id === selectedHandId);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  const randomHand = () => {
    const pool = filtered.length > 1 ? filtered.filter((h) => h.id !== selectedHandId) : filtered;
    if (pool.length) openHand(pool[Math.floor(Math.random() * pool.length)].id);
  };
  useEffect(() => setPage(0), [handFilters, scope, room]);
  // Keep the replayed hand visible in the list while navigating hand by hand.
  useEffect(() => {
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / PAGE_SIZE));
  }, [selectedIndex]);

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
    return { net: cash.reduce((a, h) => a + h.net, 0), bb: cash.reduce((a, h) => a + netBB(h), 0), cash: cash.length };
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

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <PageHeader
        title="Mains"
        subtitle={ROOM_LABELS[room]}
        actions={
          <>
            <RoomSelect variant="pill" className="md:hidden" />
            {!empty && (
              <>
                <Button variant="gray" size="icon" onClick={randomHand} disabled={!filtered.length} aria-label="Main au hasard" title="Main au hasard (filtres actifs)">
                  <Shuffle />
                </Button>
                <Button
                  variant="gray"
                  size="icon"
                  onClick={copyAll}
                  disabled={!filtered.length || copying}
                  aria-label={copyLabel}
                  title="Copier l'historique brut de toutes les mains filtrées"
                  className="max-md:hidden"
                >
                  {copying ? <LoaderCircle className="animate-spin" /> : <Copy />}
                </Button>
                <Button
                  variant="gray"
                  size="icon"
                  onClick={() => setManagingTags(true)}
                  aria-label="Gérer les tags"
                  title="Créer, modifier ou supprimer les tags des mains"
                  className="max-md:hidden"
                >
                  <Tags />
                </Button>
                <ActionMenu
                  label="Plus d'actions"
                  className="md:hidden"
                  actions={[
                    { label: copyLabel, icon: <Copy />, onSelect: copyAll, disabled: !filtered.length || copying },
                    { label: 'Gérer les tags', icon: <Tags />, onSelect: () => setManagingTags(true) },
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
              <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="max-md:hidden" />
            </div>
          </div>

          <Card className="overflow-hidden max-md:rounded-none max-md:bg-transparent max-md:shadow-none">
            {visible.length ? (
              <HandTable
                hands={visible}
                selectedId={selectedHandId}
                onSelect={openHand}
                sort={{ key: handFilters.sortKey, dir: handFilters.sortDir, onSort: setSort }}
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
          </Card>
          <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="self-center" />
        </>
      )}

      {selected && isMobile === false && (
        <PokerTableReplayer
          hand={selected}
          counter={selectedIndex >= 0 ? `${selectedIndex + 1} / ${filtered.length}` : undefined}
          onClose={() => selectHand(null)}
          onPrevHand={selectedIndex > 0 ? () => selectHand(filtered[selectedIndex - 1].id) : undefined}
          onNextHand={
            selectedIndex >= 0 && selectedIndex < filtered.length - 1
              ? () => selectHand(filtered[selectedIndex + 1].id)
              : undefined
          }
          onRandomHand={filtered.length ? randomHand : undefined}
        />
      )}
      {managingTags && <HandTagManagerDialog onClose={() => setManagingTags(false)} />}
    </div>
  );
}

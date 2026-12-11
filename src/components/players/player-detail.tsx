'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Plus, Settings2, Shuffle } from 'lucide-react';
import { HandTable } from '@/components/hands/HandTable';
import { PokerTableReplayer } from '@/components/hands/PokerTableReplayer';
import { ROOM_LABELS } from '@/components/layout/room-select';
import { TagEditorDialog, TagManagerDialog } from '@/components/players/tag-dialogs';
import { PlayerAvatar, TagPill } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { InfoTip } from '@/components/ui/tooltip';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { usePlayerTags } from '@/hooks/use-player-annotations';
import { NOTE_MAX_LENGTH, type PlayerNote } from '@/lib/annotations';
import { db, savePlayerNote } from '@/lib/db';
import { GAME_OPTIONS } from '@/lib/poker/filters';
import { playerHands, playerKey, playerStats, summarizePlayer, type PlayerStats, type Ratio } from '@/lib/poker/players';
import type { HandRecord, Room } from '@/lib/poker/types';
import { cn, formatAmount, formatNumber } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';
import { usePlayersStore } from '@/stores/usePlayersStore';

const PAGE_SIZE = 50;
const NOTE_SAVE_DELAY_MS = 600;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' });
const editFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

type RatioKey = { [K in keyof PlayerStats]: PlayerStats[K] extends Ratio ? K : never }[keyof PlayerStats];

const RATIO_TILES: { key: RatioKey; label: string; info: string }[] = [
  { key: 'vpip', label: 'VPIP', info: "Voluntarily Put $ In Pot : % des mains où il met de l'argent volontairement préflop (call ou relance, blindes exclues)." },
  { key: 'pfr', label: 'PFR', info: 'PreFlop Raise : % des mains où il relance préflop. Proche du VPIP = jeu préflop agressif.' },
  { key: 'threeBet', label: '3Bet', info: '% des fois où il sur-relance face à une première relance préflop, parmi ses occasions.' },
  { key: 'foldToThreeBet', label: 'F3Bet', info: 'Fold to 3-Bet : % des fois où il se couche quand son open-raise est sur-relancé.' },
  { key: 'steal', label: 'Steal', info: "Attempt To Steal : % d'open-raise quand on lui laisse le coup au CO, au bouton ou en small blind." },
  { key: 'foldToSteal', label: 'FSteal', info: 'Fold to Steal : % des fois où il se couche de blinde face à une tentative de vol (sans caller).' },
  { key: 'limp', label: 'Limp', info: '% des mains où il paie la big blind alors que personne n’a relancé (limp).' },
  { key: 'cbet', label: 'CBet', info: "Continuation bet : % de mise au flop quand il est l'agresseur préflop et le premier à pouvoir miser." },
  { key: 'foldToCbet', label: 'FCBet', info: 'Fold to C-Bet : % des fois où il se couche face au continuation bet du relanceur préflop au flop.' },
  { key: 'wtsd', label: 'WTSD', info: "Went To ShowDown : % des flops vus qu'il mène jusqu'à l'abattage." },
  { key: 'wsd', label: 'W$SD', info: 'Won $ at ShowDown : % des abattages qu’il remporte.' },
];

const HAND_SCOPES = [
  { value: 'all', label: 'Toutes' },
  { value: 'shown', label: 'Cartes montrées' },
] as const;

interface StatTileProps {
  label: string;
  value: string;
  hint?: string;
  info: string;
  tone?: number | null;
  /** Position in the 7-column desktop grid: keeps the info bubble inside the page. */
  index: number;
}

function StatTile({ label, value, hint, info, tone, index }: StatTileProps) {
  const column = index % 7;
  return (
    <div className="flex min-w-0 flex-col justify-center rounded-lg border bg-card px-3 py-2.5 shadow-sm max-md:rounded-xl">
      <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
        <InfoTip content={info} align={column === 0 ? 'start' : column === 6 ? 'end' : 'center'} />
      </span>
      <span
        className={cn(
          'text-lg font-semibold tabular-nums',
          tone != null && tone > 0 && 'text-emerald-600 dark:text-emerald-400',
          tone != null && tone < 0 && 'text-red-600 dark:text-red-400',
        )}
      >
        {value}
      </span>
      <span className="text-[11px] tabular-nums text-muted-foreground/80">{hint ?? '\u00a0'}</span>
    </div>
  );
}

/** Autosaved note; edits coming from another device replace the text when nothing is being typed. */
function NoteEditor({ room, name, note }: { room: Room; name: string; note: PlayerNote | undefined }) {
  const stored = note?.note ?? '';
  const [draft, setDraft] = useState(stored);
  const [saving, setSaving] = useState(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    void savePlayerNote(room, name, { note: text }).finally(() => setSaving(false));
  }, [room, name]);

  // Leaving the page saves what was typed.
  useEffect(() => flush, [flush]);
  useEffect(() => {
    if (pending.current === null) setDraft(stored);
  }, [stored]);

  return (
    <>
      <textarea
        value={draft}
        maxLength={NOTE_MAX_LENGTH}
        onChange={(e) => {
          setDraft(e.target.value);
          pending.current = e.target.value;
          setSaving(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, NOTE_SAVE_DELAY_MS);
        }}
        onBlur={flush}
        placeholder="Style de jeu, sizings, tells, spots à exploiter…"
        aria-label={`Note sur ${name}`}
        className="min-h-36 w-full flex-1 resize-y rounded-md border bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring max-md:rounded-xl max-md:text-base"
      />
      <p className="text-xs text-muted-foreground">
        {saving
          ? 'Enregistrement…'
          : note?.note
            ? `Enregistrée · modifiée le ${editFormat.format(note.updatedAt)}`
            : 'Enregistrement automatique'}
      </p>
    </>
  );
}

export function PlayerDetail({ room, name, hands }: { room: Room; name: string; hands: HandRecord[] | undefined }) {
  const key = playerKey(room, name);
  const router = useRouter();
  const isMobile = useIsMobile();
  const { game, setGame } = usePlayersStore();
  const replayHands = useHandFilterStore((s) => s.replayHands);
  const { tags, byId: tagsById } = usePlayerTags();
  const note = useLiveQuery(() => db.playerNotes.get(key), [key]);
  const [scope, setScope] = useState<(typeof HAND_SCOPES)[number]['value']>('all');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tagDialog, setTagDialog] = useState<'new' | 'manage' | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('main')?.scrollTo(0, 0);
  }, []);

  const entries = useMemo(() => playerHands(hands ?? [], room, name, game), [hands, room, name, game]);
  const summary = useMemo(() => summarizePlayer(room, name, entries), [room, name, entries]);
  const stats = useMemo(() => playerStats(summary), [summary]);
  const listed = useMemo(() => (scope === 'shown' ? entries.filter((e) => e.opponent.cards?.length) : entries), [entries, scope]);
  const listedHands = useMemo(() => listed.map((e) => e.hand), [listed]);
  const opponents = useMemo(() => new Map(listed.map((e) => [e.hand.id, e.opponent])), [listed]);
  const tag = note?.tagId ? tagsById.get(note.tagId) : undefined;

  useEffect(() => setPage(0), [game, scope]);
  const pageCount = Math.max(1, Math.ceil(listedHands.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = listedHands.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const selectedIndex = selectedId ? listedHands.findIndex((h) => h.id === selectedId) : -1;
  const selected = selectedIndex >= 0 ? listedHands[selectedIndex] : undefined;

  const assignTag = (tagId: string | null) => void savePlayerNote(room, name, { tagId });
  const openHand = (id: string) => {
    // Phones use the portrait replayer page, stepping through this player's hands.
    if (window.matchMedia(MOBILE_QUERY).matches) {
      replayHands(id, listedHands.map((h) => h.id));
      router.push('/replayer/');
    } else setSelectedId(id);
  };
  const randomHand = () => {
    const pool = listedHands.length > 1 ? listedHands.filter((h) => h.id !== selectedId) : listedHands;
    if (pool.length) openHand(pool[Math.floor(Math.random() * pool.length)].id);
  };

  const pct = (r: Ratio) => formatNumber(r.pct, 1, ' %');
  const seen =
    summary.hands > 0
      ? summary.firstSeen === summary.lastSeen || dayFormat.format(summary.firstSeen) === dayFormat.format(summary.lastSeen)
        ? `le ${dayFormat.format(summary.lastSeen)}`
        : `du ${dayFormat.format(summary.firstSeen)} au ${dayFormat.format(summary.lastSeen)}`
      : null;

  return (
    <div className="flex flex-col gap-5 max-md:gap-4">
      <Link
        href="/players/"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Répertoire
      </Link>

      <Card className="flex items-center gap-4 p-5 max-md:rounded-2xl max-md:p-4">
        <PlayerAvatar name={name} tag={tag} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight">{name}</h1>
            {tag && <TagPill tag={tag} size="md" />}
          </div>
          <p className="text-sm text-muted-foreground">
            {ROOM_LABELS[room]}
            {hands && ` · ${summary.hands.toLocaleString('fr-FR')} main${summary.hands > 1 ? 's' : ''} ensemble`}
            {seen && <span className="max-md:hidden">{` · croisé ${seen}`}</span>}
          </p>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Statistiques</h2>
        <div className="max-md:w-full">
          <Segmented fill={isMobile === true} value={game} options={GAME_OPTIONS} onChange={setGame} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {RATIO_TILES.map((t, i) => (
          <StatTile
            key={t.key}
            index={i}
            label={t.label}
            value={pct(stats[t.key])}
            hint={stats[t.key].total ? `${stats[t.key].count} / ${stats[t.key].total}` : undefined}
            info={t.info}
          />
        ))}
        <StatTile
          index={RATIO_TILES.length}
          label="AF"
          value={formatNumber(stats.af, 2)}
          hint={summary.postflopCalls || summary.postflopAggression ? `${summary.postflopAggression} / ${summary.postflopCalls}` : undefined}
          info="Aggression Factor : (mises + relances) / calls après le flop. Au-dessus de 2 = agressif, en dessous de 1 = passif."
        />
        <StatTile
          index={RATIO_TILES.length + 1}
          label="bb/100"
          value={formatNumber(stats.winrate, 1)}
          hint={summary.cashHands ? `${summary.cashHands.toLocaleString('fr-FR')} mains cash` : undefined}
          info="Gains du joueur en big blinds pour 100 mains, calculés sur vos mains de cash game avec lui."
          tone={stats.winrate}
        />
        <StatTile
          index={RATIO_TILES.length + 2}
          label="Gains"
          value={summary.cashHands ? formatAmount(Math.round(summary.cashNet * 100) / 100, 'eur') : '—'}
          hint={summary.cashHands ? 'cash game' : undefined}
          info="Total gagné ou perdu par le joueur dans vos mains de cash game avec lui (rake déduit)."
          tone={summary.cashHands ? summary.cashNet : null}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start">
        <Card className="flex flex-col gap-3 p-4 max-md:rounded-2xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Tag</h2>
            <Button variant="ghost" size="sm" onClick={() => setTagDialog('manage')}>
              <Settings2 />
              Gérer
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => assignTag(null)}
              aria-pressed={!tag}
              className={cn(
                'h-7 rounded-full border px-3 text-xs font-medium transition-colors',
                !tag ? 'border-foreground text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Aucun
            </button>
            {tags.map((t) => {
              const active = t.id === tag?.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => assignTag(active ? null : t.id)}
                  aria-pressed={active}
                  title={active ? 'Retirer le tag' : `Taguer « ${t.name} »`}
                  className={cn(
                    'rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : 'opacity-50 hover:opacity-100',
                  )}
                >
                  <TagPill tag={t} size="md" />
                </button>
              );
            })}
            <Button variant="outline" size="sm" className="h-7 rounded-full" onClick={() => setTagDialog('new')}>
              <Plus />
              Nouveau tag
            </Button>
          </div>
        </Card>
        <Card className="flex flex-col gap-2 p-4 max-md:rounded-2xl">
          <h2 className="text-sm font-semibold">Note</h2>
          <NoteEditor key={key} room={room} name={name} note={note} />
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">
          Mains ensemble <span className="text-sm font-normal text-muted-foreground">({listedHands.length.toLocaleString('fr-FR')})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={scope} options={HAND_SCOPES} onChange={setScope} />
          <Button
            variant="outline"
            size="sm"
            onClick={randomHand}
            disabled={!listedHands.length}
            className="max-md:h-9 max-md:rounded-full"
          >
            <Shuffle />
            Au hasard
          </Button>
          {pageCount > 1 && (
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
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
      </div>
      <Card className="max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        {visible.length ? (
          <HandTable hands={visible} selectedId={selectedId} onSelect={openHand} opponentOf={(h) => opponents.get(h.id)} />
        ) : (
          <p className="p-12 text-center text-muted-foreground">
            {!hands ? 'Chargement…' : scope === 'shown' ? 'Ce joueur n’a encore montré aucune main.' : 'Aucune main avec ce joueur pour ce filtre.'}
          </p>
        )}
      </Card>

      {selected && isMobile === false && (
        <PokerTableReplayer
          hand={selected}
          counter={`${selectedIndex + 1} / ${listedHands.length}`}
          onClose={() => setSelectedId(null)}
          onPrevHand={selectedIndex > 0 ? () => setSelectedId(listedHands[selectedIndex - 1].id) : undefined}
          onNextHand={selectedIndex < listedHands.length - 1 ? () => setSelectedId(listedHands[selectedIndex + 1].id) : undefined}
          onRandomHand={randomHand}
        />
      )}
      {tagDialog === 'new' && (
        <TagEditorDialog onClose={() => setTagDialog(null)} onSaved={(id) => assignTag(id)} />
      )}
      {tagDialog === 'manage' && <TagManagerDialog onClose={() => setTagDialog(null)} />}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ListVideo, LoaderCircle, Plus, Shuffle } from 'lucide-react';
import { HandTable } from '@/components/hands/HandTable';
import { PokerTableReplayer } from '@/components/hands/PokerTableReplayer';
import { ROOM_LABELS } from '@/components/layout/room-select';
import { TagEditorDialog, TagManagerDialog } from '@/components/players/tag-dialogs';
import { PlayerAvatar, TagPill } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Segmented } from '@/components/ui/segmented';
import { InfoTip } from '@/components/ui/tooltip';
import { MOBILE_QUERY, useIsMobile } from '@/hooks/use-is-mobile';
import { usePlayerTags } from '@/hooks/use-player-annotations';
import { NOTE_MAX_LENGTH, type PlayerNote } from '@/lib/annotations';
import { db, savePlayerNote } from '@/lib/db';
import {
  aggregatePlayers,
  playerHands,
  playerKey,
  playerStats,
  summarizePlayer,
  type PlayerStats,
  type Ratio,
} from '@/lib/poker/players';
import {
  classifyPlayer,
  compareToField,
  positionTendencies,
  PROFILE_TONES,
  PROFILE_TAGS,
  type FieldComparison,
} from '@/lib/poker/player-insights';
import type { HandRecord, Room } from '@/lib/poker/types';
import { cn, formatAmount, formatNumber, toneClass } from '@/lib/utils';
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

const GAME_SEGMENTS = [
  { value: 'all', label: 'Tous' },
  { value: 'cash', label: 'Cash' },
  { value: 'tournament', label: 'Tournoi' },
  { value: 'expresso', label: 'Expresso' },
] as const;

interface StatTileProps {
  label: string;
  value: string;
  hint?: string;
  info: string;
  tone?: number | null;
}

function FieldMarker({ comparison }: { comparison: FieldComparison }) {
  const direction =
    comparison.level === 'high' ? 'Plus haut que le field' : comparison.level === 'low' ? 'Plus bas que le field' : 'Dans le field';
  const markerTone =
    comparison.level === 'high'
      ? 'bg-orange-400'
      : comparison.level === 'low'
        ? 'bg-blue-400'
        : 'bg-foreground';
  return (
    <div className="grid grid-cols-[minmax(90px,1fr)_48px_minmax(100px,1.3fr)_74px] items-center gap-2 py-1.5">
      <div className="min-w-0">
        <div className="truncate text-footnote font-medium">{comparison.label}</div>
        <div className="text-caption text-muted-foreground">{comparison.sample}</div>
      </div>
      <span className="text-right font-mono text-footnote font-semibold tabular-nums">{formatNumber(comparison.value, 1, ' %')}</span>
      <div className="relative h-2 rounded-full bg-fill-tertiary" title={direction}>
        <span className="absolute inset-y-0 left-1/4 w-1/2 bg-fill-secondary" />
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-muted-foreground/60" />
        <span
          className={cn('absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm', markerTone)}
          style={{ left: `${Math.max(1, Math.min(99, comparison.percentile))}%` }}
        />
      </div>
      <span className="text-right text-caption text-muted-foreground">méd. {formatNumber(comparison.median, 1, ' %')}</span>
    </div>
  );
}

function StatTile({ label, value, hint, info, tone }: StatTileProps) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-0.5 bg-card px-4 py-3 max-md:px-3">
      <span className="flex items-center gap-1 text-footnote font-medium text-muted-foreground">
        {label}
        <InfoTip content={info} />
      </span>
      <span className={cn('text-title-3 tabular-nums', tone != null && toneClass(tone))}>{value}</span>
      <span className="truncate text-caption tabular-nums text-tertiary">{hint ?? '\u00a0'}</span>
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
        className="min-h-36 w-full flex-1 resize-y rounded-xl bg-fill-quaternary px-3.5 py-2.5 text-body leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
      />
      <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        {!saving && note?.note && <Check className="size-3.5 text-positive" />}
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
  const profile = useMemo(() => classifyPlayer(summary, stats), [summary, stats]);
  const automaticTag = PROFILE_TAGS[profile.id];
  const fieldStats = useMemo(
    () =>
      aggregatePlayers(hands ?? [], { room, game })
        .map(playerStats)
        .filter((candidate) => candidate.vpip.total > 0),
    [hands, room, game],
  );
  const fieldComparisons = useMemo(() => compareToField(stats, fieldStats).slice(0, 8), [stats, fieldStats]);
  const positions = useMemo(() => positionTendencies(entries), [entries]);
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
      <PageHeader
        title={name}
        back={{ href: '/players/', label: 'Répertoire' }}
        subtitle={
          <span className="flex min-w-0 items-center gap-2">
            <TagPill tag={automaticTag} />
            {tag && <TagPill tag={tag} />}
            <span className="truncate">
              {ROOM_LABELS[room]}
              {hands && ` · ${summary.hands.toLocaleString('fr-FR')} main${summary.hands > 1 ? 's' : ''} ensemble`}
              {seen && <span className="max-md:hidden">{` · croisé ${seen}`}</span>}
            </span>
          </span>
        }
        actions={<PlayerAvatar name={name} tag={automaticTag} size="md" />}
      />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title-3">Statistiques</h2>
          <Segmented aria-label="Jeu" fill={isMobile === true} value={game} options={GAME_SEGMENTS} onChange={setGame} />
        </div>
        <Card className="grid grid-cols-3 gap-px overflow-hidden bg-separator sm:grid-cols-5 lg:grid-cols-7">
          {RATIO_TILES.map((t) => (
            <StatTile
              key={t.key}
              label={t.label}
              value={pct(stats[t.key])}
              hint={stats[t.key].total ? `${stats[t.key].count} / ${stats[t.key].total}` : undefined}
              info={t.info}
            />
          ))}
          <StatTile
            label="AF"
            value={formatNumber(stats.af, 2)}
            hint={summary.postflopCalls || summary.postflopAggression ? `${summary.postflopAggression} / ${summary.postflopCalls}` : undefined}
            info="Aggression Factor : (mises + relances) / calls après le flop. Au-dessus de 2 = agressif, en dessous de 1 = passif."
          />
          <StatTile
            label="bb/100"
            value={formatNumber(stats.winrate, 1)}
            hint={summary.cashHands ? `${summary.cashHands.toLocaleString('fr-FR')} mains cash` : undefined}
            info="Gains du joueur en big blinds pour 100 mains, calculés sur vos mains de cash game avec lui."
            tone={stats.winrate}
          />
          <StatTile
            label="Gains"
            value={summary.cashHands ? formatAmount(Math.round(summary.cashNet * 100) / 100, 'eur') : '—'}
            hint={summary.cashHands ? 'cash game' : undefined}
            info="Total gagné ou perdu par le joueur dans vos mains de cash game avec lui (rake déduit)."
            tone={summary.cashHands ? summary.cashNet : null}
          />
          {/* Completes the last row of the 3- and 5-column grids. */}
          <div aria-hidden className="bg-card lg:hidden" />
        </Card>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-title-3">Lecture du profil</h2>
          <p className="text-footnote text-muted-foreground">Indicateurs automatiques · à confirmer avec les notes et les mains</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
          <Card className="overflow-hidden">
            <div className="border-b px-5 py-4 max-md:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn('rounded-md border px-2.5 py-1 text-footnote font-bold uppercase tracking-wide', PROFILE_TONES[profile.id])}>
                  {profile.label}
                </span>
                {profile.aggressive !== null && (
                  <span className="rounded-md border bg-fill-quaternary px-2 py-1 text-caption text-muted-foreground">
                    {profile.aggressive ? 'Agressif' : 'Passif'}
                    {profile.ratio !== null && ` · PFR/VPIP ${formatNumber(profile.ratio, 0, ' %')}`}
                  </span>
                )}
                {profile.provisional && (
                  <span className="rounded-md border border-dashed px-2 py-1 text-caption text-muted-foreground">Profil provisoire</span>
                )}
              </div>
              <p className="mt-2 text-footnote text-muted-foreground">{profile.rule}</p>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2 max-md:p-4">
              <div>
                <h3 className="label-caps text-positive">Pistes d’exploitation</h3>
                <ul className="mt-2 space-y-2 text-footnote leading-relaxed">
                  {profile.exploits.map((item) => (
                    <li key={item} className="border-l-2 border-positive pl-2.5">{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="label-caps text-warning">Lignes à respecter</h3>
                <ul className="mt-2 space-y-2 text-footnote leading-relaxed">
                  {profile.respect.map((item) => (
                    <li key={item} className="border-l-2 border-warning pl-2.5">{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <Card className="p-5 max-md:p-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="text-headline">Écarts au field</h3>
              <span className="text-caption text-muted-foreground">{fieldStats.length.toLocaleString('fr-FR')} joueurs comparés</span>
            </div>
            {fieldComparisons.length ? (
              <>
                <div className="divide-y">{fieldComparisons.map((comparison) => <FieldMarker key={comparison.key} comparison={comparison} />)}</div>
                <p className="mt-3 text-caption text-muted-foreground">
                  La barre situe le joueur dans ton pool ; la zone centrale représente les valeurs les plus courantes.
                </p>
              </>
            ) : (
              <p className="py-3 text-footnote text-muted-foreground">
                Pas assez de joueurs avec un échantillon exploitable pour comparer les statistiques.
              </p>
            )}
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="flex items-baseline justify-between gap-2 px-5 py-3 max-md:px-4">
            <h3 className="text-headline">Tendances par position</h3>
            <span className="text-caption text-muted-foreground">VPIP, PFR et limp</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-right text-footnote">
              <thead>
                <tr className="border-y bg-fill-quaternary text-caption uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Stat</th>
                  {positions.map((item) => <th key={item.position} className="px-3 py-2 font-semibold">{item.position}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(['vpip', 'pfr', 'limp'] as const).map((key) => (
                  <tr key={key}>
                    <th className="px-4 py-2.5 text-left font-medium">{key === 'vpip' ? 'VPIP' : key === 'pfr' ? 'PFR' : 'Limp'}</th>
                    {positions.map((item) => {
                      const value = item[key];
                      return (
                        <td key={item.position} className={cn('px-3 py-2.5 font-mono tabular-nums', item.hands < 10 && 'text-muted-foreground')}>
                          <span>{pct(value)}</span>
                          <span className="block text-caption text-tertiary">{value.count}/{value.total}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start">
        <Card className="flex flex-col gap-3 p-5 max-md:p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-headline">Tag</h2>
            <Button variant="plain" size="sm" className="-mr-2" onClick={() => setTagDialog('manage')}>
              Modifier les tags
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Tag du joueur">
            <button
              type="button"
              role="radio"
              onClick={() => assignTag(null)}
              aria-checked={!tag}
              className={cn(
                'h-7 rounded-full px-3 text-footnote font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                !tag ? 'bg-foreground text-background' : 'bg-fill-tertiary text-muted-foreground hover:text-foreground',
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
                  role="radio"
                  onClick={() => assignTag(active ? null : t.id)}
                  aria-checked={active}
                  title={active ? 'Retirer le tag' : `Taguer « ${t.name} »`}
                  className={cn(
                    'rounded-full transition focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                    active ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : 'opacity-45 hover:opacity-100',
                  )}
                >
                  <TagPill tag={t} size="md" />
                </button>
              );
            })}
            <Button variant="tinted" size="sm" onClick={() => setTagDialog('new')}>
              <Plus />
              Nouveau tag
            </Button>
          </div>
        </Card>
        <Card className="flex flex-col gap-2 p-5 max-md:p-4">
          <h2 className="text-headline">Note</h2>
          <NoteEditor key={key} room={room} name={name} note={note} />
        </Card>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title-3">
            Mains ensemble{' '}
            <span className="text-subheadline font-normal text-muted-foreground">{listedHands.length.toLocaleString('fr-FR')}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented aria-label="Mains affichées" value={scope} options={HAND_SCOPES} onChange={setScope} />
            <Button variant="gray" size="icon" onClick={randomHand} disabled={!listedHands.length} aria-label="Main au hasard" title="Main au hasard">
              <Shuffle />
            </Button>
            <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="max-md:hidden" />
          </div>
        </div>
        <Card className="overflow-hidden max-md:rounded-none max-md:bg-transparent max-md:shadow-none">
          {visible.length ? (
            <HandTable hands={visible} selectedId={selectedId} onSelect={openHand} opponentOf={(h) => opponents.get(h.id)} />
          ) : !hands ? (
            <div className="flex items-center justify-center gap-2 py-20 text-subheadline text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Chargement…
            </div>
          ) : (
            <EmptyState
              icon={ListVideo}
              title="Aucune main"
              description={scope === 'shown' ? 'Ce joueur n’a encore montré aucune main.' : 'Aucune main avec ce joueur pour ce filtre.'}
            />
          )}
        </Card>
        <Pagination page={currentPage} pageCount={pageCount} onChange={setPage} className="self-center" />
      </section>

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

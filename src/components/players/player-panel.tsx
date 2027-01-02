'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ListVideo, Plus, X } from 'lucide-react';
import { CellTip, LEVEL_CLASS } from '@/components/dashboard/stat-grid-table';
import { TagGlyph } from '@/components/filters/hand-filters';
import { ROOM_LABELS } from '@/components/layout/room-select';
import { NoteCard } from '@/components/players/note-card';
import { FieldCard, ProfileCard } from '@/components/players/profile-cards';
import { TagEditorDialog } from '@/components/players/tag-dialogs';
import { PlayerAvatar, ProfileLabel } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PopUpButton } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { Tabs } from '@/components/ui/tabs';
import { FloatingTip, InfoTip } from '@/components/ui/tooltip';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { usePlayerTags } from '@/hooks/use-player-annotations';
import { db, savePlayerNote } from '@/lib/db';
import { GRID_RANKS } from '@/lib/poker/cards';
import { DEFAULT_SCOPE, matchesRoom } from '@/lib/poker/filters';
import { compareToField } from '@/lib/poker/player-insights';
import {
  AGGRESSION_LINES,
  BET_SIZES,
  betReport,
  shownHands,
  STREET_GROUPS,
  STRENGTHS,
  WHOLE_HAND_LINES,
  type PostflopStreet,
  type ReportGroup,
  type ReportLine,
  type StrengthCounts,
  type StrengthKey,
} from '@/lib/poker/player-report';
import { evaluatePlayerProfile } from '@/lib/poker/player-tagging';
import { playerHands, playerKey, playerStats, summarizePlayer, type PlayerHand, type PlayerRow } from '@/lib/poker/players';
import {
  GRID_GROUPS,
  LOW_SAMPLE,
  positionColumn,
  readCell,
  STAT_DEFS,
  streetColumn,
  tallyPlayers,
  TOTAL_COLUMN,
  type StatCell,
} from '@/lib/poker/stat-grid';
import type { HandRecord, Position, Room } from '@/lib/poker/types';
import { cn, signed } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';
import { usePlayersStore } from '@/stores/usePlayersStore';
import { useScopeStore } from '@/stores/useScopeStore';
import { useTaggingConfig } from '@/stores/useProfileRulesStore';

const TABS = [
  { value: 'overview', label: 'Vue d’ensemble' },
  { value: 'preflop', label: 'Préflop' },
  { value: 'postflop', label: 'Postflop' },
] as const;
type PanelTab = (typeof TABS)[number]['value'];
const STREETS = [
  { value: '1', label: 'Flop' },
  { value: '2', label: 'Turn' },
  { value: '3', label: 'River' },
] as const;

const PROFILE_GROUP: ReportGroup = { label: GRID_GROUPS.preflop[0].label, lines: GRID_GROUPS.preflop[0].stats.map((key) => ({ keys: [key] })) };
const PREFLOP_GROUPS: ReportGroup[] = GRID_GROUPS.preflop.map(({ label, stats }, i) => ({
  label,
  // The showdown stats of the profile belong to the other tabs.
  lines: (i === 0 ? (['vpip', 'pfr'] as const) : stats).map((key) => ({ keys: [key] })),
}));
const POSITIONS: Position[] = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

const decimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const count = (n: number) => n.toLocaleString('fr-FR');
const plural = (n: number, word: string) => `${count(n)} ${word}${n > 1 ? 's' : ''}`;
const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)} %`;
const seenFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Reads a stat of the player next to the same stat of the other opponents. */
type Read = (line: Pick<ReportLine, 'keys'>, column: number) => StatCell;

function PanelCard({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card className="min-w-0 p-4">
      <div className="mb-2 flex min-h-6 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-headline">{title}</h3>
        {aside}
      </div>
      {children}
    </Card>
  );
}

function Value({ cell, factor, className }: { cell: StatCell; factor?: boolean; className?: string }) {
  if (cell.value === null) return <span className="text-tertiary">–</span>;
  return (
    <FloatingTip content={<CellTip cell={cell} factor={factor} subject="Il est" />} className="cursor-default">
      <span
        className={cn(
          'font-bold',
          cell.total < LOW_SAMPLE && 'text-muted-foreground underline decoration-dotted decoration-from-font underline-offset-4',
          LEVEL_CLASS[cell.level],
          className,
        )}
      >
        {decimal.format(cell.value)}
      </span>
    </FloatingTip>
  );
}

function StatsCard({ title, groups, read }: { title: string; groups: (ReportGroup & { column?: number })[]; read: Read }) {
  return (
    <PanelCard title={title}>
      <table className="w-full table-fixed text-footnote tabular-nums">
        <colgroup>
          <col />
          <col className="w-14" />
          <col className="w-[88px]" />
          <col className="w-14" />
        </colgroup>
        <thead>
          <tr className="label-caps">
            <td />
            <th scope="col" className="h-7 text-right">Lui</th>
            <th scope="col" className="text-right">Advers.</th>
            <th scope="col" className="text-right">Écart</th>
          </tr>
        </thead>
        {groups.map(({ label, lines, column = TOTAL_COLUMN }) => (
          <tbody key={label}>
            {/* A single group is already named by the card. */}
            {groups.length > 1 && (
              <tr>
                <th scope="colgroup" colSpan={4} className="h-9 pb-1 text-left align-bottom font-semibold text-muted-foreground">
                  {label}
                </th>
              </tr>
            )}
            {lines.map((line) => {
              const def = STAT_DEFS[line.keys[0]];
              const cell = read(line, column);
              const gap = cell.value !== null && cell.mean !== null ? Math.round((cell.value - cell.mean) * 10) / 10 || 0 : null;
              return (
                <tr key={line.keys[0]} className="group h-[30px]">
                  <th scope="row" className="text-left font-medium">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate">{line.label ?? def.label}</span>
                      <span className="inline-flex transition-opacity focus-within:opacity-100 group-hover:opacity-100 md:opacity-0">
                        <InfoTip content={def.info} />
                      </span>
                    </span>
                  </th>
                  <td className="text-right">
                    <Value cell={cell} factor={def.factor} />
                  </td>
                  <td className="text-right text-muted-foreground">{cell.mean === null ? '–' : decimal.format(cell.mean)}</td>
                  <td className={cn('text-right font-medium text-muted-foreground', LEVEL_CLASS[cell.level])}>
                    {gap === null ? '–' : signed(decimal.format(gap), gap)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </PanelCard>
  );
}

function PositionsCard({ read }: { read: Read }) {
  const rows = [
    { label: 'Open', line: { keys: ['rfi'] } },
    { label: '3-Bet', line: { keys: ['threeBet'] } },
  ] satisfies { label: string; line: ReportLine }[];
  return (
    <PanelCard title="Par position">
      <table className="w-full table-fixed text-center text-footnote tabular-nums">
        <thead>
          <tr className="label-caps">
            <td className="w-12" />
            {['Total', ...POSITIONS].map((p) => (
              <th key={p} scope="col" className="h-7">{p}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, line }) => (
            <tr key={label} className="h-8">
              <th scope="row" className="text-left font-medium">{label}</th>
              {[TOTAL_COLUMN, ...POSITIONS.map((p) => positionColumn(p)!)].map((column) => (
                <td key={column}>
                  <Value cell={read(line, column)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PanelCard>
  );
}

const SHOWN_SCOPES = [
  { value: 'all', label: 'Toutes' },
  { value: 'threeBet', label: 'En 3-bet' },
] as const;
const SHADES = [18, 38, 60, 82, 100];

/** Starting hands he showed down, the brighter the more often. */
function ShownHandsCard({ entries }: { entries: PlayerHand[] }) {
  const [scope, setScope] = useState<(typeof SHOWN_SCOPES)[number]['value']>('all');
  const { total, counts } = useMemo(() => shownHands(entries, scope === 'threeBet'), [entries, scope]);
  const most = Math.max(...counts.values(), 1);
  const shadeOf = (n: number) => SHADES[Math.max(most === 1 ? 2 : 1, Math.ceil((n / most) * SHADES.length) - 1)];
  const tint = (shade: number) => `color-mix(in srgb, rgb(var(--primary)) ${shade}%, rgb(var(--card)))`;
  return (
    <PanelCard title="Ses mains montrées" aside={<span className="text-footnote text-muted-foreground">{plural(total, 'main')}</span>}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <Segmented aria-label="Mains montrées" size="sm" value={scope} options={SHOWN_SCOPES} onChange={setScope} />
        <span aria-hidden className="flex items-center gap-1 text-caption text-muted-foreground">
          Moins
          {SHADES.slice(1).map((shade) => (
            <span key={shade} className="h-2.5 w-3.5 rounded-[2px]" style={{ backgroundColor: tint(shade) }} />
          ))}
          Plus
        </span>
      </div>
      <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[2px]">
        {[...GRID_RANKS].flatMap((row, r) =>
          [...GRID_RANKS].map((col, c) => {
            const key = r === c ? row + col : r < c ? `${row}${col}s` : `${col}${row}o`;
            const n = counts.get(key) ?? 0;
            const shade = n ? shadeOf(n) : 0;
            return (
              <span
                key={key}
                title={n ? `${key} : montrée ${n} fois` : undefined}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center rounded-[3px] text-[9px] font-semibold leading-[1.15] tabular-nums',
                  !n && 'bg-fill-quaternary text-tertiary',
                )}
                style={n ? { backgroundColor: tint(shade), color: shade >= 60 ? 'rgb(var(--primary-foreground))' : 'rgb(var(--foreground))' } : undefined}
              >
                {key}
                {n > 0 && <span className="font-medium opacity-75">{n}</span>}
              </span>
            );
          }),
        )}
      </div>
    </PanelCard>
  );
}

interface Segment {
  label: string;
  value: number;
  /** Background and text. */
  className: string;
}

function FacingRow({ title, total, segments }: { title: string; total: number; segments: Segment[] }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-footnote">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{total ? `${count(total)} fois` : 'jamais vu'}</span>
      </div>
      <div className="flex h-7 gap-0.5 overflow-hidden rounded-md">
        {total ? (
          segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <span
                key={s.label}
                title={`${s.label} : ${s.value} sur ${total} (${percent(s.value, total)})`}
                className={cn('flex min-w-1 items-center justify-center overflow-hidden whitespace-nowrap text-caption font-semibold', s.className)}
                style={{ flexGrow: s.value, flexBasis: 0 }}
              >
                {s.value / total >= 0.22 ? `${s.label} ${percent(s.value, total)}` : s.value / total >= 0.1 ? percent(s.value, total) : ''}
              </span>
            ))
        ) : (
          <span className="flex-1 rounded-md border border-dashed" />
        )}
      </div>
    </div>
  );
}

const FOLD = 'bg-fill-secondary text-foreground';
const CALL = 'bg-chart-showdown text-black/80';
const RAISE = 'bg-warning text-black/80';

function FacingCard({ read }: { read: Read }) {
  const facing = (fold: StatCell, raise: StatCell, raiseLabel: string) => ({
    total: fold.total,
    segments: [
      { label: 'Fold', value: fold.done, className: FOLD },
      { label: 'Call', value: fold.total - fold.done - raise.done, className: CALL },
      { label: raiseLabel, value: raise.done, className: RAISE },
    ],
  });
  const steal = (position: Position) => {
    const column = positionColumn(position)!;
    return facing(read({ keys: ['foldSteal'] }, column), read({ keys: ['threeBetSteal'] }, column), '3-Bet');
  };
  return (
    <PanelCard title="Face à l’agression">
      <div className="flex flex-col gap-3.5">
        <FacingRow title="Face au 3-bet" {...facing(read({ keys: ['foldThreeBet'] }, TOTAL_COLUMN), read({ keys: ['fourBet'] }, TOTAL_COLUMN), '4-Bet')} />
        <FacingRow title="Face au vol, en SB" {...steal('SB')} />
        <FacingRow title="Face au vol, en BB" {...steal('BB')} />
      </div>
    </PanelCard>
  );
}

const TIERS = [
  { key: 'strong', label: 'Fortes', color: 'var(--negative)' },
  { key: 'medium', label: 'Moyennes', color: 'var(--warning)' },
  { key: 'weak', label: 'Faibles', color: 'var(--chart-showdown)' },
] as const;
/** Shades of the colour of the tier, strongest hand first. */
const STRENGTH_COLORS = Object.fromEntries(
  TIERS.flatMap(({ key: tier, color }) =>
    STRENGTHS.filter((s) => s.tier === tier).map((s, i) => [s.key, `color-mix(in srgb, rgb(${color}) ${100 - i * 20}%, rgb(var(--card)))`]),
  ),
) as Record<StrengthKey, string>;

function StrengthBar({ strengths, total, className }: { strengths: StrengthCounts; total: number; className?: string }) {
  if (!total) return <span className={cn('block rounded border border-dashed', className)} />;
  return (
    <span className={cn('flex gap-0.5 overflow-hidden rounded', className)}>
      {STRENGTHS.filter((s) => strengths[s.key] > 0).map((s) => (
        <span
          key={s.key}
          title={`${s.label} : ${strengths[s.key]} sur ${total} (${percent(strengths[s.key], total)})`}
          className="min-w-1"
          style={{ flexGrow: strengths[s.key], flexBasis: 0, backgroundColor: STRENGTH_COLORS[s.key] }}
        />
      ))}
    </span>
  );
}

/** What he shows down after betting a street, and how much he bets. */
function BetsCard({ entries, street }: { entries: PlayerHand[]; street: PostflopStreet }) {
  const report = useMemo(() => betReport(entries, street), [entries, street]);
  const { bets, shown, strengths, sized, sizes } = report;
  const sumOf = (tier: string) => STRENGTHS.filter((s) => s.tier === tier).reduce((sum, s) => sum + strengths[s.key], 0);
  return (
    <PanelCard title="Mains montrées après une mise" aside={<span className="text-footnote text-muted-foreground">{`${count(shown)} sur ${plural(bets, 'mise')}`}</span>}>
      <StrengthBar strengths={strengths} total={shown} className="mt-1 h-3.5" />
      <div className="mt-4 flex flex-col gap-4">
        {TIERS.map(({ key, label, color }) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-2 border-b pb-1.5">
              <span className="flex items-center gap-2 text-footnote font-semibold">
                <span aria-hidden className="size-2.5 rounded-[3px]" style={{ backgroundColor: `rgb(${color})` }} />
                {label}
              </span>
              <span className="text-title-3 tabular-nums">{shown ? percent(sumOf(key), shown) : '–'}</span>
            </div>
            <ul className="mt-1.5">
              {STRENGTHS.filter((s) => s.tier === key && !(street === 3 && s.key === 'draw')).map((s) => (
                <li key={s.key} className={cn('flex h-6 items-center gap-2 text-footnote', strengths[s.key] ? '' : 'text-tertiary')}>
                  <span aria-hidden className={cn('size-2.5 rounded-[3px]', !strengths[s.key] && 'opacity-40')} style={{ backgroundColor: STRENGTH_COLORS[s.key] }} />
                  <span className="flex-1 truncate">{s.label}</span>
                  <span className="font-medium tabular-nums">{strengths[s.key] ? percent(strengths[s.key], shown) : '–'}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <table className="mt-4 w-full table-fixed border-t text-footnote tabular-nums">
        <thead>
          <tr className="label-caps">
            <th scope="col" className="h-9 w-[112px] text-left">Taille</th>
            <th scope="col" className="w-14 text-left">Part</th>
            <th scope="col" className="text-left">Mains montrées</th>
          </tr>
        </thead>
        <tbody>
          {BET_SIZES.map(({ label }, i) => (
            <tr key={label} className={cn('h-8', !sizes[i].bets && 'text-tertiary')}>
              <th scope="row" className="text-left font-medium">{label}</th>
              <td className="font-medium" title={`${count(sizes[i].bets)} sur ${plural(sized, 'mise')}`}>{sizes[i].bets ? percent(sizes[i].bets, sized) : '–'}</td>
              <td>
                <StrengthBar strengths={sizes[i].strengths} total={sizes[i].shown} className="h-3" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PanelCard>
  );
}

/** The user's own tag, picked from a menu. */
function TagControl({ room, name }: { room: Room; name: string }) {
  const { tags, byId } = usePlayerTags();
  const key = playerKey(room, name);
  const note = useLiveQuery(() => db.playerNotes.get(key), [key]);
  const [creating, setCreating] = useState(false);
  const assign = (tagId: string | null) => void savePlayerNote(room, name, { tagId });
  const current = note?.tagId && byId.has(note.tagId) ? note.tagId : '';
  return (
    <>
      {tags.length > 0 && (
        <PopUpButton
          label="Tag du joueur"
          size="sm"
          value={current}
          options={[{ value: '', label: 'Sans tag' }, ...tags.map((t) => ({ value: t.id, label: t.name, icon: <TagGlyph tag={t} /> }))]}
          onChange={(id) => assign(id || null)}
        />
      )}
      <Button variant="gray" size="icon-sm" onClick={() => setCreating(true)} aria-label="Nouveau tag" title="Créer un tag pour ce joueur">
        <Plus />
      </Button>
      {creating && <TagEditorDialog onClose={() => setCreating(false)} onSaved={assign} />}
    </>
  );
}

interface PlayerPanelProps {
  room: Room;
  name: string;
  hands: HandRecord[];
  /** Players of the directory, whom he is compared with. */
  rows: PlayerRow[];
  onClose: () => void;
}

/** Side panel of a player, closed by Escape or a click beside it; another row of the directory replaces its content. */
export function PlayerPanel({ room, name, hands, rows, onClose }: PlayerPanelProps) {
  const key = playerKey(room, name);
  const router = useRouter();
  const game = usePlayersStore((s) => s.game);
  const [tab, setTab] = useState<PanelTab>('overview');
  const [street, setStreet] = useState<(typeof STREETS)[number]['value']>('1');
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEscapeLayer(onClose);
  useEffect(() => {
    const opener = document.activeElement;
    const el = panel.current;
    el?.focus({ preventScroll: true });
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement);
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // A click on the page behind closes the panel and does nothing else there, except on a player (`data-player-row`),
  // who takes its place. The sidebar keeps working.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    let outside = false;
    const onPointerDown = (e: PointerEvent) => {
      // A menu or dialog open over the panel takes the click for itself.
      outside = e.target instanceof Element && !!e.target.closest('main') && !e.target.closest('[data-player-row]') && !document.querySelector('[data-dialog]');
    };
    const onClick = (e: MouseEvent) => {
      if (!outside) return;
      outside = false;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
    };
  }, []);
  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [key, tab]);

  const entries = useMemo(() => playerHands(hands, room, name, game), [hands, room, name, game]);
  const summary = useMemo(() => summarizePlayer(room, name, entries), [room, name, entries]);
  const tagging = useTaggingConfig();
  const profile = useMemo(() => evaluatePlayerProfile(summary.profile, undefined, tagging), [summary, tagging]);
  const fieldStats = useMemo(() => rows.filter((r) => r.summary.room === room).map((r) => r.stats), [rows, room]);
  const comparisons = useMemo(() => compareToField(playerStats(summary), fieldStats).slice(0, 8), [summary, fieldStats]);

  const tallies = useMemo(
    () => tallyPlayers(hands.filter((h) => matchesRoom(h, room) && (game === 'all' || h.gameType === game))),
    [hands, room, game],
  );
  const field = useMemo(() => [...tallies].flatMap(([k, tally]) => (k === key ? [] : [tally])), [tallies, key]);
  const counts = tallies.get(key);
  const read = useMemo<Read | null>(() => (counts ? ({ keys }, column) => readCell(counts, field, keys, column) : null), [counts, field]);

  const streetNumber = Number(street) as PostflopStreet;
  const played = summary.hands;
  /** The hand history, on every hand played with him and nothing else. */
  const openHands = () => {
    const { resetFilters, setFilter, selectHand } = useHandFilterStore.getState();
    resetFilters();
    setFilter('opponent', key);
    selectHand(null);
    useScopeStore.getState().setScope({ ...DEFAULT_SCOPE, game });
    router.push('/hands/');
  };

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label={`Statistiques de ${name}`}
      tabIndex={-1}
      className="fixed inset-y-0 right-0 z-50 flex w-full animate-slide-in flex-col border-l bg-background text-foreground shadow-2xl outline-none md:w-[min(820px,calc(100vw-4rem))]"
    >
      <header className="shrink-0 px-5 pt-4 max-md:px-4 max-md:pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <div className="flex items-start gap-3">
          <PlayerAvatar name={name} profile={profile.effectiveTag} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="truncate text-title-2">{name}</h2>
              <span className="text-footnote font-medium">
                <ProfileLabel evaluation={profile} />
              </span>
              <span className="flex items-center gap-1.5">
                <TagControl key={key} room={room} name={name} />
              </span>
            </div>
            <p className="mt-1 text-footnote text-muted-foreground">
              {ROOM_LABELS[room]} · {plural(played, 'main')} ensemble
              {played > 0 && ` · vu le ${seenFormat.format(summary.lastSeen)}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="tinted" size="sm" onClick={openHands} disabled={!played} aria-label={`Voir ses ${plural(played, 'main')}`}>
              <ListVideo className="md:hidden" />
              <span className="max-md:hidden">Voir ses {plural(played, 'main')}</span>
            </Button>
            <Button variant="gray" size="icon-sm" onClick={onClose} aria-label="Fermer" title="Fermer">
              <X />
            </Button>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 border-b">
          <div className="-mb-px">
            <Tabs aria-label="Statistiques" value={tab} options={TABS} onChange={setTab} />
          </div>
          {tab === 'postflop' && <Segmented aria-label="Street" size="sm" value={street} options={STREETS} onChange={setStreet} />}
        </div>
      </header>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 max-md:px-4 max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {tab === 'overview' ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3">
              {read && <StatsCard title="Profil" groups={[PROFILE_GROUP]} read={read} />}
              <NoteCard key={key} room={room} name={name} className="flex-1" />
            </div>
            <FieldCard comparisons={comparisons} players={fieldStats.length} />
            <div className="flex min-w-0 flex-col gap-2 lg:col-span-2">
              <h3 className="mt-1 text-title-3">Lecture du profil</h3>
              <ProfileCard evaluation={profile} excludedHands={summary.profile.handsHUExcluded} />
            </div>
          </div>
        ) : !read ? (
          <p className="py-10 text-center text-footnote text-muted-foreground">
            {played ? 'Ses mains doivent être relues : ces statistiques apparaîtront après la prochaine synchronisation de vos historiques.' : 'Aucune main avec ce joueur pour ce jeu.'}
          </p>
        ) : tab === 'preflop' ? (
          <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
            <div className="flex min-w-0 flex-col gap-3">
              <StatsCard title="Ses stats préflop" groups={PREFLOP_GROUPS} read={read} />
              <PositionsCard read={read} />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <ShownHandsCard entries={entries} />
              <FacingCard read={read} />
            </div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
            <StatsCard
              title="Ses stats postflop"
              groups={[
                ...[...STREET_GROUPS[streetNumber], { label: 'Agression', lines: AGGRESSION_LINES }].map((g) => ({ ...g, column: streetColumn(streetNumber) })),
                { label: 'Sur toute la main', lines: WHOLE_HAND_LINES },
              ]}
              read={read}
            />
            <BetsCard entries={entries} street={streetNumber} />
          </div>
        )}
        {read && (
          <p className="mt-3 flex flex-wrap justify-end gap-x-4 gap-y-1 text-caption text-muted-foreground">
            <span>Comparé à {plural(field.length, 'adversaire')}</span>
            <span className={LEVEL_CLASS[-2]}>Moins qu’eux</span>
            <span className={LEVEL_CLASS[2]}>Plus qu’eux</span>
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

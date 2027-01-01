'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, Copy, Crown, Eye, EyeOff, FileText } from 'lucide-react';
import { HandTagsControl } from '@/components/hands/hand-tags';
import { MiniCard } from '@/components/hands/PlayingCard';
import { STREETS } from '@/components/hands/PokerTableReplayer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/toast';
import { NOTE_MAX_LENGTH } from '@/lib/annotations';
import { db, saveHandNote } from '@/lib/db';
import { describeHand, formatReplayAmount, type ReplayerHand, type ReplayerPlayer, type ReplayerStep, type ReplayStreet } from '@/lib/poker/actionEngine';
import { POSITIONS } from '@/lib/poker/positions';
import { bestHand } from '@/lib/poker/showdown';
import type { HandRecord } from '@/lib/poker/types';
import { cn, toneClass } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const STREET_LABEL = Object.fromEntries(STREETS.map((s) => [s.value, s.label])) as Record<ReplayStreet, string>;
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });
const NOTE_SAVE_DELAY_MS = 600;

/** Free note on a hand, saved while typing. Give it the hand as `key`. */
export function HandNoteCard({ handId, className }: { handId: string; className?: string }) {
  const fieldId = useId();
  const record = useLiveQuery(() => db.handNotes.get(handId), [handId]);
  const stored = record?.note ?? '';
  const [draft, setDraft] = useState(stored);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const note = pending.current;
    if (note === null) return;
    void saveHandNote(handId, note).then(
      () => {
        if (pending.current === note) {
          pending.current = null;
          setSaving(false);
        }
        setSaveError(false);
      },
      () => {
        setSaving(false);
        setSaveError(true);
        toast('Échec de l’enregistrement de la note', 'error');
      },
    );
  }, [handId]);

  useEffect(() => flush, [flush]);
  useEffect(() => {
    if (pending.current === null) setDraft(stored);
  }, [stored]);

  return (
    <Card className={cn('shrink-0 px-3 pb-3 pt-2.5', className)}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={fieldId} className="text-callout font-bold">
          Note
        </label>
        <span className="flex items-center gap-1 text-caption text-muted-foreground">
          {!saving && !saveError && record?.note && <Check className="size-3" />}
          {saving ? 'Enregistrement…' : saveError ? 'Échec de l’enregistrement' : record?.note ? 'Enregistrée' : 'Autosauvegarde'}
        </span>
      </div>
      <textarea
        id={fieldId}
        value={draft}
        maxLength={NOTE_MAX_LENGTH}
        rows={3}
        onChange={(e) => {
          setDraft(e.target.value);
          pending.current = e.target.value;
          setSaving(true);
          setSaveError(false);
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, NOTE_SAVE_DELAY_MS);
        }}
        onBlur={flush}
        placeholder="Analyse, erreur, question pour plus tard…"
        className="block min-h-[72px] w-full resize-none rounded-md border border-separator-strong bg-fill-quaternary px-2.5 py-2 text-footnote leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      />
    </Card>
  );
}

/** Splits "Bob relance à 2 €" into the actor and the action. */
export function splitMessage(step: ReplayerStep) {
  const actor = step.activeSeat === null ? null : step.players.find((p) => p.seat === step.activeSeat);
  if (actor && step.message.startsWith(actor.name)) {
    return { actor, what: step.message.slice(actor.name.length).trim() };
  }
  return { actor: null, what: step.message };
}

const potOf = (step: ReplayerStep) => step.pot + step.players.reduce((sum, p) => sum + p.bet, 0);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Relance à 2 €", "Tapis 10 €"… */
function actionText(step: ReplayerStep, what: string) {
  if (!step.allIn) return capitalize(what);
  const plain = what.replace(/\s*\(tapis\)$/, '');
  return step.action === 'call' ? `${capitalize(plain)} · tapis` : `Tapis ${plain.replace(/^(mise|relance à)\s+/, '')}`;
}

const LINE = 'flex w-full items-center gap-2 rounded-md px-2 text-left text-footnote';
const CLICKABLE = 'transition-colors hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
/** Step shown on the table. */
const CURRENT = 'bg-primary/10 shadow-[inset_2px_0_0_rgb(var(--primary))]';

function PlayerName({ player }: { player: ReplayerPlayer }) {
  return (
    <>
      <span className="w-7 shrink-0 text-caption-2 font-semibold text-muted-foreground">{player.position ?? ''}</span>
      <span className={cn('min-w-0 flex-1 truncate font-semibold', player.isHero && 'text-primary')}>{player.name}</span>
    </>
  );
}

interface StreetHeaderProps {
  label: string;
  pot?: string;
  board?: readonly string[];
  current: boolean;
  onClick: () => void;
}

function StreetHeader({ label, pot, board, current, onClick }: StreetHeaderProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'step' : undefined}
      className={cn('mt-1 flex min-h-[34px] w-full items-center justify-between gap-2 border-t px-3 py-1 text-left', CLICKABLE, current && CURRENT)}
    >
      <span className="min-w-0">
        <span className="text-callout font-bold">{label}</span>
        {pot && <span className="ml-2 whitespace-nowrap text-caption font-medium tabular-nums text-muted-foreground">Pot {pot}</span>}
      </span>
      {board && (
        <span className="flex shrink-0 gap-0.5">
          {board.map((card) => (
            <MiniCard key={card} card={card} />
          ))}
        </span>
      )}
    </button>
  );
}

function Cards({ cards, playing }: { cards: readonly string[]; playing?: ReadonlySet<string> }) {
  return (
    <span className="flex gap-0.5">
      {cards.map((card) => (
        <span key={card} className={cn('inline-flex', playing && !playing.has(card) && 'opacity-30')}>
          <MiniCard card={card} />
        </span>
      ))}
    </span>
  );
}

/** Hole cards and board of a player at showdown: the five cards that play stand out. */
function ShowdownHand({ player, board, amount, hideResult }: { player: ReplayerPlayer; board: readonly string[]; amount: string; hideResult: boolean }) {
  const best = player.cards ? bestHand(player.cards, board) : null;
  const won = player.won > 0 && !hideResult;
  return (
    <div className={cn('flex flex-col gap-1.5 rounded-lg border p-2', won ? 'border-positive/50 bg-positive/[0.07]' : 'bg-fill-quaternary')}>
      <div className="flex items-center gap-2 text-footnote">
        <PlayerName player={player} />
        {won && <Crown className="size-3.5 shrink-0 text-warning" aria-label="Gagnant" />}
        {!hideResult && (
          <span className={cn('shrink-0 font-bold tabular-nums', won ? 'text-positive' : 'font-medium text-muted-foreground')}>{won ? `+${amount}` : 'Perdu'}</span>
        )}
      </div>
      {player.cards ? (
        <>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <Cards cards={player.cards} playing={best?.cards} />
            <ArrowRight className="size-3 shrink-0 text-tertiary" aria-hidden />
            <Cards cards={board} playing={best?.cards} />
          </div>
          {best && <div className="text-caption font-semibold text-muted-foreground">{best.label}</div>}
        </>
      ) : (
        <div className="text-caption text-muted-foreground">Cartes non montrées</div>
      )}
    </div>
  );
}

interface HandDetailsPanelProps {
  hand: HandRecord;
  replay: ReplayerHand | null;
  rawText: string | null;
  index: number;
  onSelect: (index: number) => void;
}

/** The whole hand on one panel, readable enough to be shared as a screenshot; each line leads to its step. */
export function HandDetailsPanel({ hand, replay, rawText, index, onSelect }: HandDetailsPanelProps) {
  const { replayerUnit: unit, hideResults, hideLog, toggleHideLog } = useHandFilterStore();
  const [copied, setCopied] = useState<'raw' | 'flow' | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const isCash = hand.gameType === 'cash';
  const money = { isCash, bigBlind: hand.bigBlind };
  const fmt = (v: number) => formatReplayAmount(v, replay ?? money, unit);

  useEffect(() => setCopied(null), [hand.id]);
  useEffect(() => {
    const end = replay?.steps[index]?.kind;
    // The first step also shows the players, above it; the last ones show the whole showdown, at the bottom.
    if (index === 0) log.current?.scrollTo(0, 0);
    else if (end === 'showdown' || end === 'payout') log.current?.scrollTo(0, log.current.scrollHeight);
    else log.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, replay]);

  const copy = async (kind: 'raw' | 'flow') => {
    const text =
      kind === 'raw'
        ? rawText
        : replay &&
          describeHand(replay, unit, [
            `Main #${hand.id} — ${isCash ? 'Cash game' : 'Tournoi'} ${hand.limit} — ${hand.game}`,
            `Table : ${hand.table} · ${dateFormat.format(hand.timestamp)}`,
            `Héros : ${hand.hero}${hand.heroPosition ? ` (${hand.heroPosition})` : ''}`,
          ]);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      toast(kind === 'raw' ? 'Historique brut copié' : 'Déroulé de la main copié');
    } catch {
      toast('Échec de la copie', 'error');
    }
  };

  const order = (p: ReplayerPlayer) => (p.position ? POSITIONS.indexOf(p.position) : POSITIONS.length);
  const dealt = replay ? replay.steps[0].players.filter((p) => p.inHand).sort((a, b) => order(a) - order(b)) : [];

  const renderStep = (step: ReplayerStep, i: number, steps: ReplayerStep[]): ReactNode => {
    const current = i === index;
    const select = () => onSelect(i);
    if (step.kind === 'init') return <StreetHeader key={i} label="Préflop" pot={fmt(potOf(step))} current={current} onClick={select} />;
    if (step.kind === 'street') {
      return <StreetHeader key={i} label={STREET_LABEL[step.street]} pot={fmt(step.pot)} board={step.board} current={current} onClick={select} />;
    }
    if (step.kind === 'showdown') {
      const final = steps[steps.length - 1];
      const players = final.players.filter((p) => p.inHand && !p.folded);
      // The order would give the winner away.
      if (!hideResults) players.sort((a, b) => b.won - a.won);
      const paid = final.kind === 'payout' ? final.index : i;
      return (
        <div key={i}>
          <StreetHeader label="Abattage" pot={fmt(step.pot)} current={current} onClick={select} />
          <button
            type="button"
            onClick={() => onSelect(paid)}
            aria-current={paid !== i && paid === index ? 'step' : undefined}
            className={cn('flex w-full flex-col gap-1.5 px-2 py-1 text-left', CLICKABLE, 'hover:bg-transparent', paid !== i && paid === index && CURRENT)}
          >
            {players.map((p) => (
              <ShowdownHand key={p.seat} player={p} board={step.board} amount={fmt(p.won)} hideResult={hideResults} />
            ))}
          </button>
        </div>
      );
    }
    if (step.kind === 'payout') {
      // Already told by the showdown.
      if (steps.some((s) => s.kind === 'showdown')) return null;
      const winners = step.players.filter((p) => p.won > 0);
      return (
        <div key={i}>
          <StreetHeader label="Résultat" current={current} onClick={select} />
          {hideResults ? (
            <p className="px-4 text-footnote text-muted-foreground">Résultat masqué</p>
          ) : (
            winners.map((p) => (
              <div key={p.seat} className={cn(LINE, 'mx-1 h-7 w-auto')}>
                <PlayerName player={p} />
                <Crown className="size-3.5 shrink-0 text-warning" aria-label="Gagnant" />
                <span className="shrink-0 font-bold tabular-nums text-positive">+{fmt(p.won)}</span>
              </div>
            ))
          )}
        </div>
      );
    }
    const { actor, what } = splitMessage(step);
    const quiet = step.action === 'fold' || step.action === 'check';
    return (
      <div key={i} className="px-1">
        <button
          type="button"
          onClick={select}
          aria-current={current ? 'step' : undefined}
          className={cn(LINE, CLICKABLE, 'min-h-[26px] py-0.5', current ? CURRENT : actor?.isHero && 'bg-fill-tertiary')}
        >
          {actor && <PlayerName player={actor} />}
          <span className={cn('shrink-0 text-right tabular-nums', step.allIn ? 'font-bold text-warning' : quiet ? 'text-muted-foreground' : 'font-semibold')}>
            {actionText(step, what)}
          </span>
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-callout font-bold">
            {hand.limit} · {hand.table}
          </div>
          <div className="truncate text-caption text-muted-foreground" title={`Main #${hand.id}`}>
            {dateFormat.format(hand.timestamp)}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Cards cards={hand.heroCards} />
          {!hideResults && (
            <span className={cn('text-footnote font-bold tabular-nums', toneClass(hand.net))}>
              {hand.net > 0 ? '+' : ''}
              {fmt(hand.net)}
            </span>
          )}
        </div>
      </div>

      <div ref={log} className={cn('min-h-0 flex-1 pb-2 pt-1.5', hideLog ? 'overflow-hidden' : 'overflow-y-auto')}>
        {replay ? (
          <div inert={hideLog} className={cn('transition-[filter] duration-200', hideLog && 'select-none blur-[9px] grayscale')}>
            <ul aria-label="Joueurs" className="px-1">
              {dealt.map((p) => (
                <li key={p.seat} className={cn(LINE, 'h-6', p.isHero && 'bg-fill-tertiary')}>
                  <PlayerName player={p} />
                  <span className="shrink-0 font-medium tabular-nums text-muted-foreground">{fmt(replay.startingStacks[p.name] ?? p.stack)}</span>
                </li>
              ))}
            </ul>
            {replay.steps.map(renderStep)}
          </div>
        ) : (
          <p className="p-4 text-center text-footnote text-muted-foreground">Déroulé indisponible.</p>
        )}
      </div>

      <div className="border-t px-3 py-2 [container-type:inline-size]">
        {/* One full line of buttons: their icons leave when it is too narrow for them. */}
        <div className="flex flex-wrap items-center gap-1 [&>button]:flex-auto [&>button]:px-1.5 [&>button:not(:first-child)_svg]:[@container(max-width:262px)]:hidden">
        <Button
          variant="gray"
          size="icon-sm"
          onClick={toggleHideLog}
          aria-pressed={hideLog}
          aria-label={hideLog ? 'Afficher le déroulé' : 'Masquer le déroulé'}
          title={hideLog ? 'Afficher le déroulé' : 'Masquer le déroulé'}
          className={cn('!flex-none', hideLog && 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/20')}
        >
          {hideLog ? <EyeOff /> : <Eye />}
        </Button>
        <Button variant="gray" size="sm" onClick={() => copy('raw')} disabled={!rawText} title="Copier l'historique brut de la main">
          {copied === 'raw' ? <Check /> : <FileText />}
          Texte
        </Button>
        <Button variant="gray" size="sm" onClick={() => copy('flow')} disabled={!replay} title="Copier le déroulé lisible (pour l'analyser ailleurs)">
          {copied === 'flow' ? <Check /> : <Copy />}
          Déroulé
        </Button>
        <HandTagsControl handId={hand.id} buttonOnly />
        </div>
      </div>
    </div>
  );
}

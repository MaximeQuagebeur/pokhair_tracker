'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HandTagsControl } from '@/components/hands/hand-tags';
import { MiniCard, PlayingCard } from '@/components/hands/PlayingCard';
import { HandLabControls } from '@/components/lab/send-to-lab';
import { Button } from '@/components/ui/button';
import { PopUpButton } from '@/components/ui/popover';
import { Segmented } from '@/components/ui/segmented';
import { toast } from '@/components/ui/toast';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { db } from '@/lib/db';
import {
  buildReplay,
  describeHand,
  formatReplayAmount,
  heroPotOdds,
  type PotOdds,
  type ReplayerHand,
  type ReplayerPlayer,
  type ReplayerStep,
  type ReplayStreet,
  type ReplayUnit,
} from '@/lib/poker/actionEngine';
import type { HandRecord } from '@/lib/poker/types';
import {
  playAllIn,
  playBet,
  playCall,
  playCheck,
  playDeal,
  playFold,
  playHoleCards,
  playRaise,
  playReveal,
  playWin,
  preloadSounds,
} from '@/lib/sounds';
import { cn, toneClass } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const SPEEDS = [
  { value: '0.5', label: 'Vitesse 0,5×', short: '0,5×' },
  { value: '1', label: 'Vitesse normale', short: '1×' },
  { value: '2', label: 'Vitesse 2×', short: '2×' },
  { value: '4', label: 'Vitesse 4×', short: '4×' },
] as const;
type Speed = (typeof SPEEDS)[number]['value'];

export const STREETS: { value: ReplayStreet; label: string }[] = [
  { value: 'preflop', label: 'Préflop' },
  { value: 'flop', label: 'Flop' },
  { value: 'turn', label: 'Turn' },
  { value: 'river', label: 'River' },
  { value: 'showdown', label: 'Showdown' },
];

const BASE_DELAY_MS = 1100;
const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

interface Point {
  x: number;
  y: number;
}
const CENTER: Point = { x: 50, y: 46 };
const at = (p: Point): CSSProperties => ({ left: `${p.x}%`, top: `${p.y}%` });

/** Seats around the table, hero (display index 0) at the bottom, then clockwise. */
function seatAngle(seat: number, heroSeat: number, maxSeats: number) {
  const index = (((seat - heroSeat) % maxSeats) + maxSeats) % maxSeats;
  return Math.PI / 2 + (index * 2 * Math.PI) / maxSeats;
}
// Superellipse (n = 3): follows the rounded-rectangle shape of the table better than an ellipse.
const squircle = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / 3);
const onTable = (angle: number, rx: number, ry: number): Point => ({
  x: 50 + rx * squircle(Math.cos(angle)),
  y: 50 + ry * squircle(Math.sin(angle)),
});

export function playStepSound(step: ReplayerStep) {
  switch (step.kind) {
    case 'init':
      return playHoleCards();
    case 'street':
      return playDeal(step.street === 'flop' ? 3 : 1);
    case 'showdown':
      return playReveal();
    case 'payout':
      return playWin();
    case 'action':
      if (step.allIn) return playAllIn();
      if (step.action === 'fold') return playFold();
      if (step.action === 'check') return playCheck();
      if (step.action === 'call') return playCall();
      if (step.action === 'bet') return playBet();
      return playRaise();
  }
}

interface PokerTableReplayerProps {
  hand: HandRecord;
  /** "12 / 340" position in the filtered list. */
  counter?: string;
  onClose: () => void;
  onPrevHand?: () => void;
  onNextHand?: () => void;
  onRandomHand?: () => void;
}

export function PokerTableReplayer({
  hand,
  counter,
  onClose,
  onPrevHand,
  onNextHand,
  onRandomHand,
}: PokerTableReplayerProps) {
  const text = useLiveQuery(() => db.handTexts.get(hand.id).then((t) => t ?? null), [hand.id]);
  const unit = useHandFilterStore((s) => s.replayerUnit);
  const replay = useMemo(() => (text ? buildReplay(text.text, unit) : null), [text, unit]);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>('1');
  const [copied, setCopied] = useState(false);

  useEffect(() => setCopied(false), [hand.id]);
  useEscapeLayer(onClose);

  const isCash = hand.gameType === 'cash';
  const net = `${hand.net > 0 ? '+' : ''}${formatReplayAmount(hand.net, { isCash, bigBlind: hand.bigBlind }, unit)}`;

  const copyHand = async () => {
    if (!replay) return;
    const header = [
      `Main #${hand.id} — ${isCash ? 'Cash game' : 'Tournoi'} ${hand.limit} — ${hand.game}`,
      `Table : ${hand.table} · ${dateFormat.format(hand.timestamp)}`,
      `Héros : ${hand.hero}${hand.heroPosition ? ` (${hand.heroPosition})` : ''} · Résultat : ${net}`,
    ];
    try {
      await navigator.clipboard.writeText(describeHand(replay, unit, header));
      setCopied(true);
      toast('Déroulé de la main copié');
    } catch {
      toast('Échec de la copie', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/50 p-6"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label={`Replayer : ${hand.table}`}
    >
      <div
        className="flex max-h-full w-full max-w-6xl animate-zoom-in flex-col overflow-auto rounded-lg border bg-elevated text-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="truncate text-headline">{hand.table}</span>
              <span className="text-subheadline text-muted-foreground">{hand.limit}</span>
            </div>
            <div className="text-caption text-muted-foreground">
              {dateFormat.format(hand.timestamp)} · #{hand.id}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex gap-[3px]">
              {hand.heroCards.map((c) => (
                <MiniCard key={c} card={c} />
              ))}
            </span>
            {hand.heroPosition && (
              <span className="text-footnote font-semibold text-muted-foreground">{hand.heroPosition}</span>
            )}
            <span className={cn('text-subheadline font-semibold tabular-nums', toneClass(hand.net))}>{net}</span>
          </div>
          {counter && (
            <span className="rounded-full bg-fill-tertiary px-2.5 py-0.5 text-caption font-medium tabular-nums text-muted-foreground">
              {counter}
            </span>
          )}
          <div className="flex items-center gap-2">
            <HandLabControls hand={hand} />
            <HandTagsControl handId={hand.id} />
            <Button
              variant="gray"
              size="icon"
              onClick={copyHand}
              disabled={!replay}
              aria-label="Copier le déroulé de la main"
              title="Copier le déroulé de la main (pour l'analyser ailleurs)"
            >
              {copied ? <Check /> : <Copy />}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              title="Fermer (Échap)"
              className="flex size-7 items-center justify-center rounded-full bg-fill-tertiary text-muted-foreground transition-colors hover:bg-fill-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40"
            >
              <X className="size-4" strokeWidth={2.5} />
            </button>
          </div>
        </header>

        {replay ? (
          <ReplayerView
            key={replay.id}
            replay={replay}
            unit={unit}
            playing={playing}
            speed={Number(speed)}
            onPlayingChange={setPlaying}
            speedControl={
              <PopUpButton
                label="Vitesse de lecture"
                variant="ghost"
                size="sm"
                align="end"
                value={speed}
                options={SPEEDS}
                onChange={setSpeed}
              />
            }
            onPrevHand={onPrevHand}
            onNextHand={onNextHand}
            onRandomHand={onRandomHand}
          />
        ) : (
          <p className="flex items-center justify-center gap-2 p-16 text-center text-subheadline text-muted-foreground">
            {text === undefined ? (
              <>
                <LoaderCircle className="size-4 animate-spin" />
                Chargement…
              </>
            ) : (
              'Historique brut indisponible pour cette main : relancez une synchronisation complète depuis les réglages.'
            )}
          </p>
        )}
      </div>
    </div>
  );
}

/** The 16:9 table at one step of the replay. `reveal` shows from the start the cards opponents show later. */
export function ReplayTable({
  replay,
  index,
  unit,
  reveal = false,
  hideResults = false,
  className,
  style,
}: {
  replay: ReplayerHand;
  index: number;
  unit: ReplayUnit;
  reveal?: boolean;
  hideResults?: boolean;
  /** Replaces the default width constraints. */
  className?: string;
  style?: CSSProperties;
}) {
  const raw = replay.steps[index];
  const lastStep = replay.steps[replay.steps.length - 1];
  const known = new Map(lastStep.players.map((p) => [p.seat, p.cards]));
  const step = {
    ...raw,
    players: raw.players.map((p) => ({
      ...p,
      cards: p.cards ?? (reveal && p.inHand && !p.folded ? (known.get(p.seat) ?? null) : null),
      won: hideResults ? 0 : p.won,
    })),
  };
  const prev = index > 0 ? replay.steps[index - 1] : null;
  const fmt = (v: number) => formatReplayAmount(v, replay, unit);
  const heroSeat = step.players.find((p) => p.isHero)?.seat ?? 1;
  const occupied = new Set(step.players.map((p) => p.seat));
  const emptySeats = Array.from({ length: replay.maxSeats }, (_, i) => i + 1).filter((s) => !occupied.has(s));
  const button = step.players.find((p) => p.isButton);
  const totalPot = step.pot + step.players.reduce((a, p) => a + p.bet, 0);
  const odds = hideResults ? null : heroPotOdds(replay, index);
  const collecting = step.kind !== 'action' && step.kind !== 'init';

  return (
    <div
      className={cn(
        'relative mx-auto aspect-[16/9] select-none',
        className ?? 'w-[min(100%,calc((100dvh_-_16rem)*16/9))] max-w-5xl',
      )}
      style={style}
    >
      {/* Rail + felt */}
      <div
        className="absolute inset-x-[7%] inset-y-[13%] rounded-full p-[1.2%] shadow-2xl"
        style={{ background: 'linear-gradient(180deg, #3b4049, #1a1d22)' }}
      >
        <div
          className="size-full rounded-full shadow-[inset_0_0_50px_rgba(0,0,0,0.45)] ring-1 ring-white/10"
          style={{
            background: 'radial-gradient(ellipse at center, #2fbf72 0%, #1f9d58 50%, #147a41 100%)',
          }}
        />
      </div>

      {/* Pot */}
      <div
        className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
        style={at({ x: 50, y: 62 })}
      >
        {totalPot > 0 && <PotBox total={totalPot} odds={odds} fmt={fmt} />}
        {step.pots.length > 1 && (
          <div className="mt-1 flex justify-center gap-2 text-[10px] tabular-nums text-white/80">
            {step.pots.map((amount, i) => (
              <span key={i} className="rounded bg-black/35 px-1.5">
                {i === 0 ? 'Principal' : `Side ${i}`} : {fmt(amount)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Board */}
      <div className="absolute flex -translate-x-1/2 -translate-y-1/2 gap-1.5" style={at(CENTER)}>
        {Array.from({ length: 5 }, (_, i) =>
          step.board[i] ? (
            <PlayingCard key={step.board[i]} card={step.board[i]} size="lg" className="animate-deal" />
          ) : (
            <div key={`slot-${i}`} className="h-[78px] w-14 rounded-md border border-dashed border-white/15" />
          ),
        )}
      </div>

      {/* Dealer button */}
      {button && (
        <div
          className="absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-zinc-300 bg-white text-[10px] font-bold text-zinc-900 shadow-md transition-all duration-700"
          style={at(onTable(seatAngle(button.seat, heroSeat, replay.maxSeats) - 0.32, 30, 27))}
        >
          D
        </div>
      )}

      {/* Bets: slide from the seat, then to the pot when the street ends */}
      {step.players.map((p, i) => {
        const angle = seatAngle(p.seat, heroSeat, replay.maxSeats);
        const seatPoint = onTable(angle, 41, 38);
        const prevBet = prev?.players[i]?.bet ?? 0;
        const flying = collecting && p.bet === 0 && prevBet > 0;
        const pos = p.bet > 0 ? onTable(angle, 26, 23) : flying ? CENTER : seatPoint;
        return (
          <div
            key={`bet-${p.seat}`}
            className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 transition-all duration-500 ease-out"
            style={{ ...at(pos), opacity: p.bet > 0 ? 1 : 0 }}
          >
            <Chips />
            <span className="rounded bg-black/55 px-1.5 text-[11px] font-semibold tabular-nums text-white">
              {fmt(p.bet > 0 ? p.bet : prevBet)}
            </span>
          </div>
        );
      })}

      {/* Winnings: from the pot to the winner */}
      {step.players.map((p) => {
        const angle = seatAngle(p.seat, heroSeat, replay.maxSeats);
        const show = step.kind === 'payout' && p.won > 0;
        return (
          <div
            key={`won-${p.seat}`}
            className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 transition-all duration-700 ease-out"
            style={{
              ...at(show ? onTable(angle, 26, 23) : CENTER),
              opacity: show ? 1 : 0,
            }}
          >
            <Chips />
            <span className="rounded bg-emerald-600/90 px-1.5 text-[11px] font-semibold tabular-nums text-white">
              +{fmt(p.won)}
            </span>
          </div>
        );
      })}

      {emptySeats.map((seat) => (
        <div
          key={`empty-${seat}`}
          className="absolute flex h-10 w-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg border border-dashed border-white/15 text-[10px] text-white/30"
          style={at(onTable(seatAngle(seat, heroSeat, replay.maxSeats), 41, 38))}
        >
          Siège {seat}
        </div>
      ))}

      {step.players.map((p) => (
        <Seat
          key={p.seat}
          player={p}
          point={onTable(seatAngle(p.seat, heroSeat, replay.maxSeats), 41, 38)}
          active={step.activeSeat === p.seat}
          showResult={step.kind === 'payout' || step.kind === 'showdown'}
          fmt={fmt}
        />
      ))}
    </div>
  );
}

interface ReplayerViewProps {
  replay: ReplayerHand;
  unit: ReplayUnit;
  playing: boolean;
  speed: number;
  onPlayingChange: (playing: boolean) => void;
  speedControl: ReactNode;
  onPrevHand?: () => void;
  onNextHand?: () => void;
  onRandomHand?: () => void;
}

function ReplayerView({
  replay,
  unit,
  playing,
  speed,
  onPlayingChange,
  speedControl,
  onPrevHand,
  onNextHand,
  onRandomHand,
}: ReplayerViewProps) {
  const [index, setIndex] = useState(0);
  const { steps } = replay;
  const last = steps.length - 1;
  const step = steps[index];
  const prev = index > 0 ? steps[index - 1] : null;
  const { soundOn, toggleSound, setReplayerUnit } = useHandFilterStore();
  const shownIndex = useRef(index);

  useEffect(() => {
    if (soundOn) preloadSounds();
  }, [soundOn]);

  // Sounds only when advancing one step (not when jumping on the timeline or going back).
  useEffect(() => {
    const forward = index === shownIndex.current + 1;
    shownIndex.current = index;
    if (forward && soundOn) playStepSound(steps[index]);
  }, [index, soundOn, steps]);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      onPlayingChange(false);
      return;
    }
    const slow = steps[index + 1].kind !== 'action';
    const timer = setTimeout(() => setIndex((i) => Math.min(i + 1, last)), ((slow ? 1.5 : 1) * BASE_DELAY_MS) / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, speed, steps, onPlayingChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Already handled by a focused control (arrow keys of a segmented control, menus).
      if (e.defaultPrevented) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      // Dialogs opened over the replayer (tags) keep their own keyboard.
      if (e.target instanceof Element && e.target.closest('[data-dialog]')) return;
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, last));
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
      else if (e.key === 'ArrowDown') onNextHand?.();
      else if (e.key === 'ArrowUp') onPrevHand?.();
      else if (e.key === ' ') onPlayingChange(!playing);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last, playing, onPlayingChange, onNextHand, onPrevHand]);

  const togglePlay = () => {
    if (!playing && index >= last) setIndex(0);
    onPlayingChange(!playing);
  };

  return (
    <div className="flex flex-col">
      <ReplayTable replay={replay} index={index} unit={unit} />

      {/* Controls */}
      <div className="flex flex-col gap-3 border-t px-5 pb-4 pt-3">
        <div className="flex min-h-[22px] items-center justify-between gap-3">
          <span className="text-subheadline font-medium">{step.message}</span>
          <span className="shrink-0 text-caption tabular-nums text-muted-foreground">
            Action {index} / {last}
          </span>
        </div>

        <StepTimeline steps={steps} index={index} onSelect={setIndex} />
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Rues">
            {STREETS.map((s) => {
              const start = replay.streetStarts[s.value];
              return (
                <button
                  key={s.value}
                  type="button"
                  disabled={start === undefined}
                  aria-current={step.street === s.value ? 'step' : undefined}
                  onClick={() => start !== undefined && setIndex(start)}
                  className={cn(
                    'h-7 rounded-full px-3 text-footnote font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 disabled:opacity-30',
                    step.street === s.value
                      ? 'bg-fill-secondary text-foreground'
                      : 'text-muted-foreground hover:bg-fill-quaternary hover:text-foreground',
                  )}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Lecture">
            <Button
              variant="ghost"
              size="icon"
              onClick={onPrevHand}
              disabled={!onPrevHand}
              aria-label="Main précédente"
              title="Main précédente (↑)"
            >
              <SkipBack />
            </Button>
            <Button
              variant="gray"
              size="icon"
              onClick={() => setIndex((i) => Math.max(i - 1, 0))}
              disabled={index === 0}
              aria-label="Action précédente"
              title="Action précédente (←)"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="prominent"
              size="icon-lg"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Lecture'}
              title="Lecture / Pause (Espace)"
            >
              {playing ? <Pause className="fill-current" /> : <Play className="ml-0.5 fill-current" />}
            </Button>
            <Button
              variant="gray"
              size="icon"
              onClick={() => setIndex((i) => Math.min(i + 1, last))}
              disabled={index >= last}
              aria-label="Action suivante"
              title="Action suivante (→)"
            >
              <ChevronRight />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onNextHand}
              disabled={!onNextHand}
              aria-label="Main suivante"
              title="Main suivante (↓)"
            >
              <SkipForward />
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                onPlayingChange(false);
                setIndex(0);
              }}
              aria-label="Recommencer"
              title="Recommencer"
            >
              <RotateCcw />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onRandomHand}
              disabled={!onRandomHand}
              aria-label="Main au hasard"
              title="Main au hasard (filtres actifs)"
            >
              <Shuffle />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleSound}
              aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
              title={soundOn ? 'Couper le son' : 'Activer le son'}
              aria-pressed={soundOn}
            >
              {soundOn ? <Volume2 /> : <VolumeX />}
            </Button>
            <Segmented
              aria-label="Unité"
              size="sm"
              value={unit}
              options={[
                { value: 'stake', label: replay.isCash ? '€' : 'Jetons' },
                { value: 'bb', label: 'BB' },
              ]}
              onChange={setReplayerUnit}
            />
            {speedControl}
          </div>
        </div>
      </div>
    </div>
  );
}

const STREET_NAMES: Record<ReplayStreet, string> = {
  preflop: 'Préflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
};

/** Progress bar: one segment per step, colored by action, street separators and a tooltip on hover. */
export function StepTimeline({
  steps,
  index,
  onSelect,
  hideResults = false,
}: {
  steps: ReplayerStep[];
  index: number;
  onSelect: (index: number) => void;
  hideResults?: boolean;
}) {
  const last = steps.length - 1;
  return (
    <div className="flex h-6 items-center gap-[3px]" role="group" aria-label="Progression">
      {steps.map((s, i) => {
        const style = stepStyle(s);
        return (
          <Fragment key={i}>
            {i > 0 && s.kind !== 'action' && <span className="mx-1 h-6 w-0.5 shrink-0 rounded bg-foreground/25" />}
            <div className="group relative flex h-6 min-w-[4px] flex-1 items-center">
              <button
                type="button"
                aria-label={hideResults && s.kind === 'payout' ? 'Résultat masqué' : s.message}
                onClick={() => onSelect(i)}
                className={cn(
                  'h-2.5 w-full rounded-sm transition-all group-hover:h-4',
                  i <= index ? style.color : 'bg-fill-secondary',
                  i === index && 'h-4 ring-2 ring-primary ring-offset-1 ring-offset-elevated',
                )}
              />
              <div
                role="tooltip"
                className={cn(
                  'glass-panel pointer-events-none absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-footnote opacity-0 transition-opacity group-hover:opacity-100',
                  i < 3 ? 'left-0' : i > last - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2',
                )}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <span className={cn('size-2 rounded-full', style.color)} />
                  {style.label}
                </div>
                <div className="mt-0.5 text-muted-foreground">
                  {hideResults && s.kind === 'payout' ? 'Résultat masqué' : s.message}
                </div>
              </div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

export function stepStyle(step: ReplayerStep): {
  color: string;
  label: string;
} {
  if (step.kind === 'init') return { color: 'bg-zinc-400', label: 'Distribution' };
  if (step.kind === 'street') return { color: 'bg-zinc-400', label: STREET_NAMES[step.street] };
  if (step.kind === 'showdown') return { color: 'bg-zinc-400', label: 'Abattage' };
  if (step.kind === 'payout') return { color: 'bg-emerald-400', label: 'Gains' };
  if (step.allIn) return { color: 'bg-red-500', label: 'Tapis' };
  switch (step.action) {
    case 'fold':
      return { color: 'bg-zinc-600', label: 'Fold' };
    case 'check':
      return { color: 'bg-sky-500', label: 'Check' };
    case 'call':
      return { color: 'bg-emerald-600', label: 'Call' };
    case 'bet':
      return { color: 'bg-amber-500', label: 'Mise' };
    default:
      return { color: 'bg-amber-500', label: 'Relance' };
  }
}

const ratioFormat = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 1,
});

/** Total pot (bets in front included) and, when the hero must call, his pot odds. */
export function PotBox({
  total,
  odds,
  fmt,
  compact,
}: {
  total: number;
  odds: PotOdds | null;
  fmt: (v: number) => string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'whitespace-nowrap rounded-lg border bg-black/60 text-center tabular-nums shadow-md backdrop-blur-sm',
        odds ? 'border-amber-300/60' : 'border-white/15',
        compact ? 'px-2 py-0.5' : 'px-3 py-1',
      )}
    >
      <div className={cn('font-semibold text-amber-200', compact ? 'text-[11px]' : 'text-xs')}>
        Pot total : {fmt(total)}
      </div>
      {odds && (
        <div className={cn('text-white/85', compact ? 'text-[10px]' : 'text-[11px]')}>
          À payer {fmt(odds.toCall)} · Cote{' '}
          <span className="font-semibold text-white">1:{ratioFormat.format(odds.ratio)}</span> (
          {ratioFormat.format(odds.equity)} %)
        </div>
      )}
    </div>
  );
}

export function Chips() {
  return (
    <span className="relative inline-block h-4 w-4">
      <span className="absolute inset-0 translate-y-[3px] rounded-full border-2 border-dashed border-white bg-red-700" />
      <span className="absolute inset-0 rounded-full border-2 border-dashed border-white bg-blue-700" />
    </span>
  );
}

interface SeatProps {
  player: ReplayerPlayer;
  point: Point;
  active: boolean;
  showResult: boolean;
  fmt: (v: number) => string;
  /** Smaller cards and plate for the portrait (phone) table. */
  compact?: boolean;
}

export function Seat({ player: p, point, active, showResult, fmt, compact }: SeatProps) {
  const faceDown = p.inHand && !p.folded && !p.cards;
  const winner = p.won > 0;
  const cardSize = compact ? 'sm' : 'md';
  return (
    <div
      className={cn(
        'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-opacity duration-300',
        (p.folded || !p.inHand) && 'opacity-45 grayscale',
      )}
      style={at(point)}
    >
      <div className={cn('relative z-0 flex', compact ? '-mb-2 h-[45px] -space-x-3' : '-mb-3 h-[62px] -space-x-4')}>
        {p.cards
          ? p.cards.map((c) => <PlayingCard key={c} card={c} size={cardSize} className="animate-deal" />)
          : faceDown && [0, 1].map((i) => <PlayingCard key={i} faceDown size={cardSize} className="animate-deal" />)}
      </div>
      <div
        className={cn(
          'relative z-10 rounded-lg border border-white/10 bg-zinc-900/95 text-center shadow-lg ring-2 transition-all',
          compact ? 'w-[80px] px-1.5 py-0.5' : 'min-w-[118px] max-w-[150px] px-3 py-1',
          active ? 'ring-amber-400' : winner && showResult ? 'ring-emerald-400' : 'ring-transparent',
          p.isHero && 'bg-zinc-800',
        )}
      >
        {p.position && (
          <span
            className={cn(
              'absolute rounded bg-sky-700 px-1 font-bold text-white',
              compact ? '-left-1.5 -top-2 text-[8px]' : '-left-2 -top-2 text-[9px]',
            )}
          >
            {p.position}
          </span>
        )}
        <div
          className={cn(
            'truncate font-semibold',
            compact ? 'text-[11px]' : 'text-xs',
            p.isHero ? 'text-amber-300' : 'text-white',
          )}
        >
          {p.name}
        </div>
        <div className={cn('tabular-nums text-zinc-300', compact ? 'text-[11px]' : 'text-xs')}>
          {p.allIn && p.stack <= 0 ? 'All-in' : fmt(p.stack)}
        </div>
      </div>
      <div className={cn('mt-0.5 h-4 font-semibold uppercase tracking-wide', compact ? 'text-[9px]' : 'text-[10px]')}>
        {!p.inHand ? (
          <span className="text-white/60">Absent</span>
        ) : p.folded ? (
          <span className="text-red-300">Fold</span>
        ) : showResult && p.handDescription ? (
          <span className="normal-case text-emerald-200">{p.handDescription}</span>
        ) : p.lastAction ? (
          <span className={cn('rounded px-1', active ? 'bg-amber-400 text-black' : 'bg-black/50 text-white')}>
            {p.lastAction}
          </span>
        ) : null}
      </div>
    </div>
  );
}

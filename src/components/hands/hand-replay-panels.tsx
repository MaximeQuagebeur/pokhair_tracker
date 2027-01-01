'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  EyeOff,
  Pause,
  Play,
  ScanEye,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { splitMessage } from '@/components/hands/hand-details';
import { AttachedTags } from '@/components/hands/hand-tags';
import { MiniCard } from '@/components/hands/PlayingCard';
import { playStepSound, ReplayTable, StepTimeline, STREETS } from '@/components/hands/PokerTableReplayer';
import { HandLabControls, useSendToLab } from '@/components/lab/send-to-lab';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { useHandTagging } from '@/hooks/use-hand-tags';
import { isHoldem } from '@/lib/lab/import';
import {
  formatReplayAmount,
  type ReplayerHand,
  type ReplayStreet,
} from '@/lib/poker/actionEngine';
import type { HandRecord } from '@/lib/poker/types';
import { preloadSounds } from '@/lib/sounds';
import { cn, toneClass } from '@/lib/utils';
import { useHandFilterStore } from '@/stores/useHandFilterStore';

const SPEEDS = [
  { value: 2000, label: 'Lent' },
  { value: 1100, label: 'Normal' },
  { value: 700, label: 'Rapide' },
  { value: 350, label: 'Très rapide' },
];
const TABLE_W = 880;
const TABLE_H = (TABLE_W * 9) / 16;
const STREET_LABEL = Object.fromEntries(STREETS.map((s) => [s.value, s.label])) as Record<ReplayStreet, string>;
const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString('fr-FR')} %`;

/** Player who acts on the next step, what he has to call and the pot he plays for. */
function nextToAct(replay: ReplayerHand, index: number) {
  const next = replay.steps[index + 1];
  if (!next || next.kind !== 'action' || next.activeSeat === null) return null;
  const step = replay.steps[index];
  const player = step.players.find((p) => p.seat === next.activeSeat);
  if (!player) return null;
  const maxBet = Math.max(...step.players.map((p) => p.bet));
  const toCall = Math.max(0, Math.min(maxBet - player.bet, player.stack));
  const pot = step.pot + step.players.reduce((a, p) => a + p.bet, 0);
  return {
    player,
    toCall,
    pot,
    odds: toCall > 0 ? toCall / (pot + toCall) : 0,
  };
}

function ToolToggle({
  pressed,
  onClick,
  title,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-footnote font-medium transition-colors [&_svg]:size-3.5',
        pressed
          ? 'border-primary/40 bg-primary/15 text-primary'
          : 'border-separator-strong bg-fill-quaternary text-muted-foreground hover:bg-fill-tertiary hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['← →', 'Action précédente / suivante'],
    ['Maj + ← →', 'Street précédente / suivante'],
    ['↑ ↓', 'Main précédente / suivante'],
    ['Début · Fin', 'Début / fin de la main'],
    ['Espace', 'Lecture / pause'],
    ['B', 'Montants en € / en big blinds'],
    ['V', 'Cartes adverses visibles'],
    ['R', 'Masquer les résultats'],
    ['L', 'Envoyer la main au Lab'],
  ];
  return (
    <Dialog title="Raccourcis clavier" onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-footnote">
        {rows.map(([keys, label]) => (
          <div key={keys} className="contents">
            <dt>
              <kbd className="rounded-[4px] border border-separator-strong bg-fill-quaternary px-1.5 py-0.5 font-mono text-caption">
                {keys}
              </kbd>
            </dt>
            <dd className="text-muted-foreground">{label}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

interface EmbeddedReplayerProps {
  hand: HandRecord;
  replay: ReplayerHand | null;
  /** Text still loading (undefined) or missing (null). */
  loading: boolean;
  index: number;
  onIndexChange: (index: number) => void;
  counter?: string;
  onPrevHand?: () => void;
  onNextHand?: () => void;
  onRandomHand?: () => void;
}

/** Center panel of /hands: display toolbar, table, current / next action and playback controls. */
export function EmbeddedReplayer({
  hand,
  replay,
  loading,
  index,
  onIndexChange,
  counter,
  onPrevHand,
  onNextHand,
  onRandomHand,
}: EmbeddedReplayerProps) {
  const {
    replayerUnit: unit,
    setReplayerUnit,
    soundOn,
    toggleSound,
    revealCards,
    toggleRevealCards,
    hideResults,
    toggleHideResults,
    replaySpeed,
    setReplaySpeed,
  } = useHandFilterStore();
  const [playing, setPlaying] = useState(false);
  const [help, setHelp] = useState(false);
  const { send } = useSendToLab();
  const { byId, idsByHand } = useHandTagging();
  const tags = (idsByHand.get(hand.id) ?? []).flatMap((id) => byId.get(id) ?? []);
  const shown = useRef(index);
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => {
      const box = el.getBoundingClientRect();
      setScale(Math.max(0.3, Math.min((box.width - 16) / TABLE_W, (box.height - 16) / TABLE_H, 1.25)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const last = replay ? replay.steps.length - 1 : 0;
  const at = Math.min(index, last);

  const go = (i: number) => onIndexChange(Math.max(0, Math.min(last, i)));
  const starts = useMemo(
    () =>
      replay
        ? Object.values(replay.streetStarts)
            .filter((v): v is number => v !== undefined)
            .sort((a, b) => a - b)
        : [],
    [replay],
  );
  const prevStreet = () => go([...starts].reverse().find((s) => s < at) ?? 0);
  const nextStreet = () => go(starts.find((s) => s > at) ?? last);

  useEffect(() => setPlaying(false), [hand.id]);
  useEffect(() => {
    if (soundOn) preloadSounds();
  }, [soundOn]);
  useEffect(() => {
    const forward = at === shown.current + 1;
    shown.current = at;
    if (forward && soundOn && replay) playStepSound(replay.steps[at]);
  }, [at, soundOn, replay]);
  useEffect(() => {
    if (!playing || !replay) return;
    if (at >= last) {
      setPlaying(false);
      return;
    }
    const slow = replay.steps[at + 1].kind !== 'action';
    const timer = setTimeout(() => onIndexChange(at + 1), slow ? replaySpeed * 1.4 : replaySpeed);
    return () => clearTimeout(timer);
  }, [playing, at, last, replay, replaySpeed, onIndexChange]);

  const togglePlay = () => {
    if (!playing && at >= last) go(0);
    setPlaying(!playing);
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as Element | null;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    )
      return;
    if (target?.closest('[data-dialog]')) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === 'ArrowRight') e.shiftKey ? nextStreet() : go(at + 1);
    else if (key === 'ArrowLeft') e.shiftKey ? prevStreet() : go(at - 1);
    else if (key === 'ArrowDown') onNextHand?.();
    else if (key === 'ArrowUp') onPrevHand?.();
    else if (key === 'Home') go(0);
    else if (key === 'End') go(last);
    else if (key === ' ') togglePlay();
    else if (key === 'b') setReplayerUnit(unit === 'bb' ? 'stake' : 'bb');
    else if (key === 'v') toggleRevealCards();
    else if (key === 'r') toggleHideResults();
    else if (key === 'l' && isHoldem(hand.heroCards)) void send(hand);
    else if (key === '?') setHelp(true);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fmt = (v: number) => (replay ? formatReplayAmount(v, replay, unit) : '');
  const step = replay?.steps[at];
  const next = replay ? nextToAct(replay, at) : null;
  const current = step ? splitMessage(step) : null;
  const total = step ? step.pot + step.players.reduce((a, p) => a + p.bet, 0) : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
        {counter && <span className="mr-1 font-mono text-caption tabular-nums text-muted-foreground">{counter}</span>}
        <Segmented
          aria-label="Unité"
          size="sm"
          value={unit}
          options={[
            {
              value: 'stake',
              label: hand.gameType === 'cash' ? '€' : 'Jetons',
            },
            { value: 'bb', label: 'BB' },
          ]}
          onChange={setReplayerUnit}
        />
        <ToolToggle
          pressed={revealCards}
          onClick={toggleRevealCards}
          title="Montrer dès le début les cartes adverses connues (V)"
        >
          <ScanEye />
          <span className="max-2xl:hidden">Cartes visibles</span>
        </ToolToggle>
        <ToolToggle
          pressed={hideResults}
          onClick={toggleHideResults}
          title="Cacher les résultats pour revoir la main sans biais (R)"
        >
          <EyeOff />
          <span className="max-2xl:hidden">Masquer résultats</span>
        </ToolToggle>
        {tags.length ? <AttachedTags tags={tags} /> : <span className="flex-1" />}
        {/* Goes to the next line as a whole. */}
        <div className="flex items-center gap-1.5">
          <HandLabControls hand={hand} dense className="mr-1" />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRandomHand}
            disabled={!onRandomHand}
            aria-label="Main au hasard"
            title="Main au hasard (filtres actifs)"
            // The history panel, right next to it, has the same button.
            className="max-2xl:hidden"
          >
            <Shuffle />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Couper le son' : 'Activer le son'}
            title={soundOn ? 'Couper le son' : 'Activer le son'}
          >
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setHelp(true)}
            aria-label="Raccourcis clavier"
            title="Raccourcis clavier (?)"
          >
            <CircleHelp />
          </Button>
        </div>
      </div>

      <div ref={stage} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 py-2">
        {replay ? (
          // Drawn at a fixed design size then scaled: seats keep their proportions at any panel size.
          <div className="shrink-0" style={{ width: TABLE_W * scale, height: TABLE_H * scale }}>
            <ReplayTable
              replay={replay}
              index={at}
              unit={unit}
              reveal={revealCards}
              hideResults={hideResults}
              className="origin-top-left"
              style={{ width: TABLE_W, transform: `scale(${scale})` }}
            />
          </div>
        ) : (
          <p className="text-footnote text-muted-foreground">
            {loading
              ? 'Chargement…'
              : 'Historique brut indisponible pour cette main : relancez une synchronisation complète depuis les réglages.'}
          </p>
        )}
      </div>

      {replay && step && current && (
        <div className="flex flex-col gap-2.5 border-t px-3 py-3">
          <div className="flex min-h-[68px] flex-col justify-center gap-1 rounded-md border bg-fill-quaternary px-4 py-2.5">
            <div className="text-callout leading-snug md:text-[15px]">
              {step.kind === 'street' ? (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <b>{STREET_LABEL[step.street]}</b>
                  {step.board.map((c) => (
                    <MiniCard key={c} card={c} />
                  ))}
                  <span className="text-muted-foreground">
                    · {step.players.filter((p) => p.inHand && !p.folded).length} joueurs · pot {fmt(step.pot)}
                  </span>
                </span>
              ) : step.kind === 'payout' && hideResults ? (
                <span className="text-muted-foreground">Résultat masqué</span>
              ) : (
                <>
                  {current.actor && <b className={cn(current.actor.isHero && 'text-primary')}>{current.actor.name} </b>}
                  {current.what}
                </>
              )}
            </div>
            <div className="text-footnote text-muted-foreground md:text-[13px]">
              {next ? (
                next.toCall > 0 ? (
                  <>
                    À <b className="text-foreground">{next.player.name}</b> · {fmt(next.toCall)} à payer pour un pot de{' '}
                    {fmt(next.pot)} · équité requise <b className="text-foreground">{pct(next.odds)}</b>
                  </>
                ) : (
                  <>
                    À <b className="text-foreground">{next.player.name}</b> de parler · pot {fmt(next.pot)}
                  </>
                )
              ) : at >= last && !hideResults ? (
                <>
                  Résultat héros :{' '}
                  <b className={toneClass(hand.net)}>
                    {hand.net > 0 ? '+' : ''}
                    {formatReplayAmount(hand.net, replay, 'stake')}
                  </b>
                </>
              ) : (
                <>Pot {fmt(total)}</>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <StepTimeline steps={replay.steps} index={at} onSelect={go} hideResults={hideResults} />
            </div>
            <span className="w-12 shrink-0 text-right font-mono text-caption tabular-nums text-muted-foreground">
              {at + 1}/{last + 1}
            </span>
          </div>
          <div className="flex items-center justify-center gap-1">
            <span className="flex-1" />
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onPrevHand}
              disabled={!onPrevHand}
              aria-label="Main précédente"
              title="Main précédente (↑)"
            >
              <ChevronFirst />
            </Button>
            <Button
              variant="gray"
              size="icon-sm"
              onClick={prevStreet}
              disabled={at === 0}
              aria-label="Street précédente"
              title="Street précédente (Maj + ←)"
            >
              <ChevronsLeft />
            </Button>
            <Button
              variant="gray"
              size="icon-sm"
              onClick={() => go(at - 1)}
              disabled={at === 0}
              aria-label="Action précédente"
              title="Action précédente (←)"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="prominent"
              size="icon-sm"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Lecture'}
              title="Lecture / pause (Espace)"
              className="w-9"
            >
              {playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
            </Button>
            <Button
              variant="gray"
              size="icon-sm"
              onClick={() => go(at + 1)}
              disabled={at >= last}
              aria-label="Action suivante"
              title="Action suivante (→)"
            >
              <ChevronRight />
            </Button>
            <Button
              variant="gray"
              size="icon-sm"
              onClick={nextStreet}
              disabled={at >= last}
              aria-label="Street suivante"
              title="Street suivante (Maj + →)"
            >
              <ChevronsRight />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onNextHand}
              disabled={!onNextHand}
              aria-label="Main suivante"
              title="Main suivante (↓)"
            >
              <ChevronLast />
            </Button>
            <span className="flex flex-1 justify-end">
              <select
                value={replaySpeed}
                onChange={(e) => setReplaySpeed(Number(e.target.value))}
                aria-label="Vitesse de lecture"
                title="Vitesse de lecture"
                className="h-7 shrink-0 rounded-md border border-separator-strong bg-fill-quaternary px-1.5 text-footnote focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {SPEEDS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </span>
          </div>
        </div>
      )}
      {help && <ShortcutsDialog onClose={() => setHelp(false)} />}
    </div>
  );
}

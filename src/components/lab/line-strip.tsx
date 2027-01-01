'use client';

import { useEffect, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { CardSlots } from '@/components/lab/card-slots';
import { formatBB } from '@/lib/lab/analysis';
import { defaultSize, seatName, shareToSize, sizeToShare, streetDealt, type Line, type LineNode, type Spot } from '@/lib/lab/line';
import { rangeTarget } from '@/lib/lab/state';
import { BOARD_SIZES, STREET_INDEXES, STREET_NAMES, type ActionKind, type LabState, type Street } from '@/lib/lab/types';
import { cn } from '@/lib/utils';

/** Same action colors as the default categories of the Ranges module. */
const ACTION_COLORS: Record<ActionKind, string> = { f: '#7389a6', x: '#5c9a78', c: '#5c9a78', b: '#c0675f' };

interface LineStripProps {
  state: LabState;
  line: Line;
  onSelect: (street: Street, node: number) => void;
  /** Displays a player who has not acted yet. */
  onShowSeat: (seat: number) => void;
  onPlay: (street: Street, node: number, seat: number, kind: ActionKind, to?: number) => void;
  /** Changes the size of a bet already in the line (total bet in bb). */
  onResize: (street: Street, node: number, to: number) => void;
  /** Picks the hero's position, asked first in a new lab. */
  onHeroSeat: (seat: number) => void;
  /** New lab: the hole cards are asked straight away. */
  askHand?: boolean;
  onCard: (slot: number, card: number | null) => void;
}

/** The hand from left to right: each street with its cards, then a card per decision listing every option. */
export function LineStrip({ state, line, onSelect, onShowSeat, onPlay, onResize, onHeroSeat, askHand, onCard }: LineStripProps) {
  const strip = useRef<HTMLDivElement>(null);
  const used = new Set([...state.hero, ...state.board].filter((card): card is number => card !== null));
  // Highlighted: the decision whose range (or hand) is displayed, which is not always the last one played.
  const shown = rangeTarget(state, line).node;
  const isPendingShown = (spot: Spot) => !shown && spot.seat === state.villain;
  const lastPlayed = line.nodes.flat().length;

  // Keeps the selected decision in view, and the next one while the line is being entered.
  useEffect(() => {
    const el = strip.current;
    const target = el?.querySelector<HTMLElement>('[data-current]');
    if (!el || !target) return;
    const left = target.offsetLeft - 24;
    const right = target.offsetLeft + target.offsetWidth * 2 + 24;
    if (left < el.scrollLeft) el.scrollTo({ left, behavior: 'smooth' });
    else if (right > el.scrollLeft + el.clientWidth) el.scrollTo({ left: right - el.clientWidth, behavior: 'smooth' });
  }, [state.street, state.node, lastPlayed]);

  return (
    <div ref={strip} className="relative flex min-h-[140px] shrink-0 gap-2 overflow-x-auto pb-1.5" role="group" aria-label="Déroulé de la main">
      {STREET_INDEXES.map((street) => {
        const dealt = streetDealt(state, street);
        const info = line.streets[street];
        const first = street === 0 ? 0 : 2 + BOARD_SIZES[street - 1];
        const slots = street === 0 ? state.hero : state.board.slice(BOARD_SIZES[street - 1], BOARD_SIZES[street]);
        // A street is set up once the previous one is complete.
        const reachable = street === 0 || (state.seatChosen && streetDealt(state, street - 1));
        const active = state.street === street;
        const wholeStreet = active && state.node < 0;
        const common = { state, street, onPlay, onResize };
        return (
          <section
            key={street}
            aria-label={STREET_NAMES[street]}
            className={cn('flex shrink-0 gap-1 rounded-lg border bg-card p-1 transition-colors', active && 'border-primary/50', !reachable && 'opacity-40')}
          >
            <div className="flex min-w-[92px] flex-col items-center justify-between gap-1.5 rounded-md px-2 pb-2 pt-1">
              <button
                type="button"
                disabled={!dealt}
                onClick={() => onSelect(street, -1)}
                aria-pressed={wholeStreet}
                data-current={wholeStreet || undefined}
                title={dealt ? 'Voir la fin de la street' : undefined}
                className={cn(
                  'label-caps rounded-[4px] px-1.5 py-0.5 transition-colors enabled:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                  wholeStreet && '!bg-primary/15 !text-primary',
                )}
              >
                {STREET_NAMES[street]}
              </button>
              <CardSlots
                label={street === 0 ? 'Votre main' : STREET_NAMES[street]}
                cards={slots}
                used={used}
                disabled={!reachable}
                autoOpen={askHand && street === 0}
                onChange={(index, card) => onCard(first + index, card)}
              />
              <span className="h-4 whitespace-nowrap text-caption tabular-nums text-muted-foreground">
                {info.open && (info.endPot > info.startPot ? `Pot ${formatBB(info.startPot)} → ${formatBB(info.endPot)}` : `Pot ${formatBB(info.startPot)}`)}
              </span>
            </div>
            {!state.seatChosen &&
              street === 0 &&
              line.seats.map((seat) => (
                <button
                  key={seat}
                  type="button"
                  onClick={() => onHeroSeat(seat)}
                  aria-label={`Vous êtes ${seatName(seat, state.players)}`}
                  className="group flex w-[106px] shrink-0 flex-col rounded-md border border-transparent bg-fill-quaternary px-2.5 py-2 text-left transition-colors hover:border-primary/60 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span className="text-footnote font-semibold">{seatName(seat, state.players)}</span>
                  <span className="flex flex-1 flex-col items-center justify-center gap-1.5 text-muted-foreground transition-colors group-hover:text-primary">
                    <Crown className="size-4" aria-hidden />
                    <span className="label-caps !text-current">Héros</span>
                  </span>
                </button>
              ))}
            {state.seatChosen && line.nodes[street].map((node) => (
              <Decision
                key={node.index}
                {...common}
                spot={node}
                played={node}
                selected={node === shown}
                current={active && state.node === node.index}
                onShow={() => onSelect(street, node.index)}
              />
            ))}
            {state.seatChosen && line.next?.street === street && <Decision {...common} spot={line.next} selected={isPendingShown(line.next)} onShow={() => onShowSeat(line.next!.seat)} />}
            {state.seatChosen && line.next?.street === street && line.waiting.map((spot) => <Decision key={spot.seat} {...common} spot={spot} waiting selected={isPendingShown(spot)} onShow={() => onShowSeat(spot.seat)} />)}
          </section>
        );
      })}
    </div>
  );
}

interface DecisionProps {
  state: LabState;
  street: Street;
  spot: Spot;
  /** The decision, once taken. */
  played?: LineNode;
  /** The range displayed is the one of this decision. */
  selected?: boolean;
  /** Last decision played or picked, kept in view. */
  current?: boolean;
  /** Not his turn yet: acting folds the players before him. */
  waiting?: boolean;
  /** Displays the player's range at this decision. */
  onShow: () => void;
  onPlay: LineStripProps['onPlay'];
  onResize: LineStripProps['onResize'];
}

function Decision({ state, street, spot, played, selected, current, waiting, onShow, onPlay, onResize }: DecisionProps) {
  const name = seatName(spot.seat, state.players);
  const isHero = spot.seat === state.heroSeat;
  const shoved = played?.kind === 'b' && played.allIn;
  const canRaise = spot.max > spot.level;
  const word = spot.level > 0 ? 'Raise' : 'Bet';
  const act = (kind: ActionKind, to?: number) => onPlay(street, played?.index ?? -1, spot.seat, kind, to);

  const options: { key: string; kind: ActionKind; label: string; amount?: number; on: boolean; run: () => void }[] = [
    spot.toCall > 0 || played?.kind === 'f'
      ? { key: 'fold', kind: 'f', label: 'Fold', on: played?.kind === 'f', run: () => act('f') }
      : { key: 'check', kind: 'x', label: 'Check', on: played?.kind === 'x', run: () => act('x') },
  ];
  if (spot.toCall > 0) options.push({ key: 'call', kind: 'c', label: 'Call', amount: spot.toCall, on: played?.kind === 'c', run: () => act('c') });
  if (canRaise) {
    const sized = played?.kind === 'b' && !shoved;
    options.push(
      { key: 'bet', kind: 'b', label: word, on: sized, run: () => act('b', defaultSize(spot)) },
      { key: 'allin', kind: 'b', label: 'Allin', amount: spot.max, on: !!shoved, run: () => act('b', spot.max) },
    );
  }

  return (
    <div
      data-current={current || undefined}
      className={cn(
        'flex shrink-0 flex-col rounded-md border border-transparent bg-fill-quaternary p-1 transition-colors',
        // Room for the share of the pot next to the amount.
        street > 0 && played?.kind === 'b' ? 'w-[136px]' : 'w-[106px]',
        selected && 'border-primary/60 bg-primary/10',
        !played && !waiting && 'border-dashed border-primary/50',
        waiting && !selected && 'opacity-55 focus-within:opacity-100 hover:opacity-100',
      )}
    >
      <button
        type="button"
        onClick={onShow}
        aria-pressed={selected}
        aria-label={`${name}${isHero ? ', héros' : ''}, tapis ${formatBB(spot.stack)} bb`}
        className="mb-0.5 flex h-6 items-center gap-1 rounded-[4px] px-1.5 text-left text-footnote font-semibold enabled:hover:bg-fill-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <span className={cn('truncate', isHero && 'text-primary')}>{name}</span>
        {isHero && <Crown className="size-3 shrink-0 text-primary" aria-hidden />}
        <span className="ml-auto text-caption font-normal tabular-nums text-muted-foreground">{formatBB(spot.stack)}</span>
      </button>
      {options.map((option) => {
        const row = cn(
          'flex h-[22px] items-center justify-between gap-1 rounded-[4px] px-1.5 text-footnote transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          option.on
            ? 'font-semibold text-white'
            : played
              ? 'text-tertiary hover:bg-fill-tertiary hover:text-foreground'
              : 'text-muted-foreground hover:bg-fill-tertiary hover:text-foreground',
        );
        const style = option.on ? { backgroundColor: ACTION_COLORS[option.kind] } : undefined;
        if (option.key === 'bet' && option.on && played) {
          return (
            <div key={option.key} className={cn(row, 'gap-0 pr-0.5')} style={style}>
              <button type="button" onClick={onShow} aria-pressed className="mr-auto h-full flex-1 text-left focus-visible:outline-none focus-visible:underline">
                {option.label}
              </button>
              {street > 0 && (
                <InlineValue
                  value={formatBB(Math.round(sizeToShare(played, played.to) * 100))}
                  suffix=" %"
                  label={`${name}, ${word} en % du pot`}
                  onCommit={(share) => onResize(street, played.index, shareToSize(played, share / 100))}
                />
              )}
              <InlineValue value={formatBB(played.to)} label={`${name}, ${word} en bb`} onCommit={(to) => onResize(street, played.index, to)} />
            </div>
          );
        }
        return (
          <button
            key={option.key}
            type="button"
            onClick={option.on ? onShow : option.run}
            aria-pressed={option.on}
            className={row}
            style={style}
          >
            {option.label}
            {option.amount !== undefined && <span className="tabular-nums">{formatBB(option.amount)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Value edited in place: a click turns it into a field, Enter or leaving it applies the change, Escape drops it. */
function InlineValue({ value, suffix = '', label, onCommit }: { value: string; suffix?: string; label: string; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(value)}
        aria-label={`${label} : ${value}${suffix}, modifier`}
        title="Cliquer pour modifier"
        className="rounded-[3px] px-1 tabular-nums underline decoration-white/50 decoration-dotted underline-offset-2 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        {value}
        {suffix}
      </button>
    );
  }
  const commit = () => {
    setDraft(null);
    const next = Number(draft.trim().replace(',', '.'));
    if (draft.trim() && draft !== value && Number.isFinite(next)) onCommit(next);
  };
  return (
    <input
      autoFocus
      type="text"
      inputMode="decimal"
      value={draft}
      aria-label={label}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'Escape') setDraft(null);
      }}
      className="h-[18px] w-11 rounded-[3px] bg-white px-1 text-right text-footnote font-semibold tabular-nums text-black outline-none"
    />
  );
}

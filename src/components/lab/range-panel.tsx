'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { FileText, Grid3x3, Hash, Paintbrush, RotateCcw } from 'lucide-react';
import { MiniCard } from '@/components/hands/PlayingCard';
import { RANGE_FILL, type RangeView } from '@/components/lab/lab-view';
import { NumberField } from '@/components/lab/number-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Popover, PopUpButton } from '@/components/ui/popover';
import { formatPercent } from '@/lib/lab/analysis';
import { CELL_COMBOS, CELLS, COMBO_A, COMBO_B, COMBO_CELL, COMBOS, sumWeights, type Weights } from '@/lib/lab/engine';
import { cardToString, SUIT_SYMBOLS } from '@/lib/poker/cards';
import { rangeLabel } from '@/lib/ranges/engine';
import { cn } from '@/lib/utils';

const SUGGESTION_FILL = 'rgb(var(--foreground) / 0.24)';

/** Hero equity against a cell, by fifths: from what beats him to what he beats. */
const EQUITY_COLORS = ['#a8372f', '#7d4541', '#4b5563', '#3c6f57', '#2f9460'];
const BRUSHES = [100, 75, 50, 25, 10].map((value) => ({ value: String(value), label: `${value} %` }));
const ICON_BRUSHES = BRUSHES.map((brush) => ({ ...brush, icon: <Paintbrush className="size-3.5 opacity-70" /> }));

interface RangePanelProps {
  title: string;
  subtitle: string;
  view: RangeView;
  brush: number;
  onBrush: (percent: number) => void;
  /** Colors the grid with the hero's equity rather than the weights. */
  showEquity: boolean;
  /** Cells to bring out (group hovered in the composition) and their color. */
  highlight: { cells: ReadonlySet<number>; color: string } | null;
  /** Paints combos; the same `stroke` id makes a single undo step. */
  onPaint: (ids: number[], value: number, stroke: string) => void;
  /** Value a press on these combos gives them (they are erased when they all have it already). */
  paintValue: (ids: number[]) => number;
  onWidth: (percent: number) => void;
  onReset: () => void;
  /** Adds a library button to the toolbar. */
  onOpenLibrary?: () => void;
  /** Combos left written in each cell. Left out, the toolbar has its own toggle. */
  showCounts?: boolean;
  /** Nothing can be edited (position not chosen, player who folds): says why. */
  locked?: string;
  /** The hero's hole cards, when he is the player displayed: shown on the grid, never edited. */
  hand?: string[];
  /** Replaces the explanation shown next to the hand. */
  handHint?: string;
  /** Square cells sized on the width, instead of filling the height of the panel; the toolbar is tighter. */
  square?: boolean;
  /** More ways to fill the range, under the toolbar. */
  shortcuts?: ReactNode;
  /** Range proposed for the displayed action, shown in grey until one is set. */
  suggestion?: Weights | null;
  /** Goes to the opening range, when no hand gets to the displayed action. */
  onOpening?: () => void;
  onOpenText: () => void;
}

export function RangePanel(props: RangePanelProps) {
  const { title, subtitle, view, brush, onBrush, showEquity } = props;
  const [ownCounts, setOwnCounts] = useState(false);
  const showCounts = props.showCounts ?? ownCounts;
  const { opening } = view.target;
  // Slider of the opening range: share of every hand, known cards included, so that it does not depend on the board.
  const width = useMemo(() => Math.round((sumWeights(view.frequencies) / COMBOS) * 1000) / 10, [view.frequencies]);
  const share = view.reachingTotal ? view.total / view.reachingTotal : 0;

  return (
    <Card className="flex min-h-0 min-w-0 flex-col">
      <div className="border-b px-3 py-2">
        <h2 className="truncate text-callout font-semibold">
          {title} {!props.hand && <span className="ml-1 tabular-nums text-primary">{formatPercent(share)}</span>}
        </h2>
        <p className="truncate text-caption text-muted-foreground">{subtitle}</p>
      </div>

      {props.hand ? (
        <div className="flex min-h-[45px] items-center gap-1 border-b px-3 py-2">
          {props.hand.map((card) => (
            <MiniCard key={card} card={card} />
          ))}
          <span className="ml-2 text-footnote text-muted-foreground">
            {props.handHint ?? (props.hand.length === 2 ? 'Votre main est connue : votre range se limite à ce combo.' : 'Choisissez vos deux cartes dans le déroulé.')}
          </span>
        </div>
      ) : (
        <div className={cn('flex flex-wrap items-center gap-1.5 border-b px-3 py-2', props.locked && 'opacity-40')} inert={!!props.locked}>
          {opening && (
            <label
              className={cn(
                'flex items-center gap-2 text-caption text-muted-foreground',
                props.square ? 'min-w-[130px] flex-1' : 'min-w-[190px] md:w-[calc(50%-0.375rem)]',
              )}
            >
              <span className={props.square ? 'sr-only' : 'max-xl:sr-only'}>Largeur</span>
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={width}
                onChange={(e) => props.onWidth(Number(e.target.value))}
                aria-label="Largeur de la range, meilleures mains d’abord"
                className="min-w-0 flex-1 accent-primary"
              />
              <NumberField value={width} label="Largeur de la range en %" suffix="%" max={100} onCommit={(v) => v !== null && props.onWidth(v)} className="w-[68px]" />
            </label>
          )}
          <PopUpButton
            label="Fréquence du pinceau"
            prefix={props.square ? undefined : 'Pinceau'}
            size="sm"
            value={String(brush)}
            options={props.square ? ICON_BRUSHES : BRUSHES}
            onChange={(v) => onBrush(Number(v))}
          />
          <span className="ml-auto flex items-center gap-1">
            {props.showCounts === undefined && (
              <IconToggle label="Afficher les combos restants" pressed={ownCounts} onClick={() => setOwnCounts(!ownCounts)}>
                <Hash />
              </IconToggle>
            )}
            {opening && props.onOpenLibrary && (
              <Button variant="ghost" size="icon-sm" onClick={props.onOpenLibrary} aria-label="Charger une range" title="Charger une range du module Ranges">
                <Grid3x3 />
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" onClick={props.onOpenText} aria-label="Range en texte" title="Range en texte">
              <FileText />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={props.onReset}
              aria-label="Réinitialiser la range"
              title={opening ? 'Vider la range' : 'Garder toutes les mains arrivées ici'}
            >
              <RotateCcw />
            </Button>
          </span>
        </div>
      )}
      {props.shortcuts && !props.hand && <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2">{props.shortcuts}</div>}

      <div className="relative min-h-0 flex-1 p-2">
        <div className="lg:h-full" inert={!!props.locked || !!props.hand}>
          <Grid {...props} showCounts={showCounts} />
        </div>
        {(props.locked || (!props.hand && !opening && !view.reachingTotal)) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/80 px-6 text-center">
            <p className="max-w-xs text-footnote text-muted-foreground">
              {props.locked ?? 'Aucune main n’arrive jusqu’ici : commencez par la range avec laquelle ce joueur entre dans le coup.'}
            </p>
            {!props.locked && props.onOpening && (
              <Button variant="prominent" onClick={props.onOpening}>
                <Grid3x3 />
                Définir sa range préflop
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="min-h-[26px] px-3 pb-2.5 text-caption text-muted-foreground">
        {props.hand || props.locked ? null : props.suggestion ? (
          'En gris : range proposée, pas comptée tant qu’elle n’est pas appliquée'
        ) : showEquity ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {['< 20 %', '20–40', '40–60', '60–80', '> 80 %'].map((label, i) => (
              <span key={label} className="flex items-center gap-1">
                <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: EQUITY_COLORS[i] }} />
                {label}
              </span>
            ))}
          </span>
        ) : (
          <>
            Glissez pour peindre ou effacer
            <span className="max-md:hidden"> · clic droit {props.square ? ': combos précis' : 'pour choisir les combos d’une main'}</span>
          </>
        )}
      </p>
    </Card>
  );
}

function IconToggle({ label, pressed, onClick, children }: { label: string; pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      className={cn(pressed && 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary')}
    >
      {children}
    </Button>
  );
}

interface CellView {
  style: CSSProperties;
  /** `dead`: no combo left, `out`: not in the range before this action, `cut`: removed by it. */
  status: 'dead' | 'out' | 'cut' | 'empty' | 'suggested' | 'filled';
  count: number;
  /** Suits left, when there are only one or two suited combos. */
  suits: string;
}

function describeCell(cell: number, { view, showEquity, hand, suggestion }: Pick<RangePanelProps, 'view' | 'showEquity' | 'hand' | 'suggestion'>): CellView {
  const ids = CELL_COMBOS[cell];
  const live = ids.filter((id) => !view.known[COMBO_A[id]] && !view.known[COMBO_B[id]]);
  const kept = live.filter((id) => view.weights[id] > 0);
  const total = kept.reduce((sum, id) => sum + view.weights[id], 0);
  const reaching = live.some((id) => view.reaching[id] > 0);
  const suited = cell % 13 > Math.floor(cell / 13);
  const base = {
    count: kept.length,
    suits: suited && kept.length <= 2 ? kept.map((id) => SUIT_SYMBOLS[cardToString(COMBO_A[id])[1]]).join('') : '',
  };
  // The hero's only combo fills its cell.
  if (hand) return { ...base, count: kept.length, style: kept.length ? { backgroundColor: 'rgb(var(--primary))', color: 'rgb(var(--primary-foreground))', textShadow: 'none' } : {}, status: kept.length ? 'filled' : 'out' };
  if (!live.length) return { ...base, style: {}, status: 'dead' };
  if (!reaching) return { ...base, style: {}, status: 'out' };
  if (suggestion) {
    const proposed = (live.reduce((sum, id) => sum + view.reaching[id] * suggestion[id], 0) / ids.length) * 100;
    if (!proposed) return { ...base, style: {}, status: 'empty' };
    return { ...base, style: { backgroundImage: `linear-gradient(to top, ${SUGGESTION_FILL} ${proposed}%, transparent ${proposed}%)` }, status: 'suggested' };
  }
  if (!kept.length) return { ...base, style: {}, status: view.target.opening ? 'empty' : 'cut' };

  const stops: [color: string, share: number][] = [];
  const { equities } = view;
  if (showEquity && equities) {
    const known = kept.filter((id) => !Number.isNaN(equities[id]));
    const weight = known.reduce((sum, id) => sum + view.weights[id], 0);
    const equity = known.reduce((sum, id) => sum + view.weights[id] * equities[id], 0) / weight;
    stops.push([weight ? EQUITY_COLORS[Math.min(4, Math.floor(equity * 5))] : RANGE_FILL, 1]);
  } else stops.push([RANGE_FILL, total / ids.length]);

  let offset = 0;
  const gradient = stops.map(([color, size]) => {
    const from = offset;
    offset += size * 100;
    return `${color} ${from}% ${offset}%`;
  });
  gradient.push(`rgb(var(--background)) ${offset}% 100%`);
  return { ...base, style: { backgroundImage: `linear-gradient(to top, ${gradient.join(', ')})` }, status: 'filled' };
}

function Grid(props: RangePanelProps & { showCounts: boolean }) {
  const { view, showEquity, hand, suggestion, highlight, onPaint, paintValue, showCounts, square } = props;
  const root = useRef<HTMLDivElement>(null);
  const stroke = useRef<{ pointer: number; id: string; value: number; seen: Set<number> } | null>(null);
  const strokes = useRef(0);
  const [detail, setDetail] = useState<number | null>(null);
  const detailAnchor = useRef<HTMLElement | null>(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  useEffect(() => setDetail(null), [view.target.street, view.target.ordinal]);

  const cells = useMemo(
    () => Array.from({ length: CELLS }, (_, cell) => describeCell(cell, { view, showEquity, hand, suggestion })),
    [view, showEquity, hand, suggestion],
  );

  /** Combos of a cell that can be changed. */
  const editable = (cell: number) =>
    CELL_COMBOS[cell].filter((id) => view.target.opening || view.reaching[id] > 0);

  const paintCell = (cell: number) => {
    const current = stroke.current;
    if (!current || current.seen.has(cell)) return;
    current.seen.add(cell);
    const ids = editable(cell);
    if (ids.length) onPaint(ids, current.value, current.id);
  };
  const start = (cell: number, pointer: number) => {
    const ids = editable(cell);
    if (!ids.length) return;
    stroke.current = { pointer, id: `stroke-${++strokes.current}`, value: paintValue(ids), seen: new Set() };
    paintCell(cell);
  };
  const end = (event: PointerEvent) => {
    if (stroke.current?.pointer === event.pointerId) stroke.current = null;
  };

  return (
    <>
      <div
        ref={root}
        role="grid"
        aria-label="Grille de range 13 par 13"
        onPointerMove={(event) => {
          if (stroke.current?.pointer !== event.pointerId) return;
          const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-cell]');
          if (el && root.current?.contains(el)) paintCell(Number(el.dataset.cell));
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        className={cn('grid touch-none select-none grid-cols-[repeat(13,minmax(0,1fr))] gap-[3px]', !square && 'lg:h-full lg:grid-rows-[repeat(13,minmax(0,1fr))]')}
      >
        {cells.map((cell, index) => {
          const label = rangeLabel(index);
          const lit = highlight?.cells.has(index);
          return (
            <button
              key={index}
              type="button"
              role="gridcell"
              data-cell={index}
              title={`${label} · ${cell.count} combo${cell.count > 1 ? 's' : ''}`}
              onPointerDown={(event) => {
                if (event.button !== 0 || stroke.current) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                start(index, event.pointerId);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                start(index, -1);
                stroke.current = null;
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                stroke.current = null;
                detailAnchor.current = event.currentTarget;
                setDetail(index);
              }}
              // The equity colors stay visible.
              style={lit && !showEquity ? { backgroundColor: highlight!.color } : cell.style}
              className={cn(
                'relative flex aspect-square items-center justify-center overflow-hidden rounded-[5px] border border-transparent bg-background [background-origin:border-box] text-[9px] font-semibold text-tertiary transition-[border-color,opacity] hover:z-10 hover:border-foreground focus-visible:border-foreground focus-visible:outline-none sm:text-[10px]',
                square ? 'xl:text-[11px] 2xl:text-[12px]' : 'xl:text-[12px]',
                !square && 'md:aspect-[5/4] lg:aspect-auto',
                (cell.status === 'filled' || lit) && 'text-white [text-shadow:0_0_3px_rgb(0_0_0/0.75)]',
                cell.status === 'suggested' && !lit && 'text-foreground',
                cell.status === 'dead' && 'opacity-25',
                cell.status === 'out' && 'opacity-40',
                cell.status === 'cut' && 'bg-[repeating-linear-gradient(135deg,transparent_0_4px,var(--separator-strong)_4px_5px)]',
                detail === index && 'z-10 border-primary',
                highlight && !lit && 'opacity-20',
              )}
            >
              {label}
              {showCounts && cell.count > 0 && (
                <span className="absolute bottom-0.5 right-1 text-[8px] font-medium leading-none opacity-90 xl:text-[9px]">{cell.suits || cell.count}</span>
              )}
            </button>
          );
        })}
      </div>
      {detail !== null && (
        <Popover anchorRef={detailAnchor} title={`Combos de ${rangeLabel(detail)}`} onClose={closeDetail} className="p-3">
          <p className="mb-2 text-footnote font-semibold">Combos de {rangeLabel(detail)}</p>
          <div className="grid grid-cols-3 gap-1.5 md:w-[366px]">
            {CELL_COMBOS[detail].map((id) => {
              const dead = view.known[COMBO_A[id]] || view.known[COMBO_B[id]];
              const weight = view.weights[id];
              const locked = !!dead || !editable(COMBO_CELL[id]).includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={locked}
                  onClick={() => onPaint([id], paintValue([id]), `combo-${++strokes.current}`)}
                  aria-pressed={weight > 0}
                  className={cn(
                    'flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-caption tabular-nums transition-colors disabled:opacity-35',
                    weight > 0 ? 'border-primary/50 bg-primary/10' : 'border-separator-strong bg-fill-quaternary text-muted-foreground hover:bg-fill-tertiary',
                  )}
                >
                  <MiniCard card={cardToString(COMBO_A[id])} />
                  <MiniCard card={cardToString(COMBO_B[id])} />
                  <span className="ml-auto">{dead ? 'prise' : `${Math.round(weight * 100)} %`}</span>
                </button>
              );
            })}
          </div>
        </Popover>
      )}
    </>
  );
}

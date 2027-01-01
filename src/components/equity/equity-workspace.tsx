'use client';

import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { CardImpact, EquityResults } from '@/components/equity/equity-results';
import { PlayerList } from '@/components/equity/player-list';
import { RangeShortcuts } from '@/components/equity/range-shortcuts';
import { CardSlots } from '@/components/lab/card-slots';
import { RangeLibraryDialog, RangeTextDialog } from '@/components/lab/lab-dialogs';
import type { RangeView } from '@/components/lab/lab-view';
import { RangePanel } from '@/components/lab/range-panel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { PopUpButton } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { useLabEquity } from '@/hooks/use-lab-equity';
import { BOARD_STREETS, emptyBoard, emptyRange, planSpot, playerName, playerRange, takenCards } from '@/lib/equity/spot';
import { COMBO_A, COMBO_B, COMBOS, sumWeights, topRange, type Weights } from '@/lib/lab/engine';
import { paint, type RangeTarget } from '@/lib/lab/state';
import { cardToString } from '@/lib/poker/cards';
import { useEquityStore, type Precision } from '@/stores/useEquityStore';

const PRECISIONS: { value: Precision; label: string; detail: string }[] = [
  { value: 'fast', label: 'Rapide', detail: '100 000' },
  { value: 'standard', label: 'Standard', detail: '500 000' },
  { value: 'high', label: 'Élevée', detail: '3 millions' },
];
const SAMPLES: Record<Precision, number> = { fast: 100_000, standard: 500_000, high: 3_000_000 };
/** The grid edits a range built from scratch, as the first action of a lab. */
const TARGET: RangeTarget = { street: 0, ordinal: 0, node: null, folded: false, opening: true, later: false };
const count = (combos: number) => combos.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const EVERY_COMBO = new Float32Array(COMBOS).fill(1);

/** Equity calculator: hands and ranges of 2 to 6 players, recomputed at each change. */
export function EquityWorkspace() {
  const { players, board, selected, precision, select, update, addPlayer, removePlayer, setBoard, setPrecision, reset } = useEquityStore();
  const [brush, setBrush] = useState(100);
  const [dialog, setDialog] = useState<'library' | 'text' | null>(null);
  const closeDialog = () => setDialog(null);

  const planning = useMemo(() => planSpot(players, board, SAMPLES[precision]), [players, board, precision]);
  const plan = 'jobs' in planning ? planning : null;
  const done = useLabEquity(plan);
  const computing = done?.plan !== plan;
  const last = done?.results[0];
  // While the next result is computed the last one stays, unless the players changed.
  const result = plan && last?.type === 'matchup' && last.players.length === players.length ? last : null;
  const failure = plan && !computing && last?.type === 'error' ? `Calcul impossible : ${last.message}.` : null;
  const hint = 'hint' in planning ? planning.hint : failure;
  // The cards of a hand are picked in the list itself: only a range has to be displayed first.
  const missing = 'hint' in planning ? players.find((p) => p.id === planning.player && p.mode === 'range')?.id : undefined;

  const index = Math.max(0, players.findIndex((p) => p.id === selected));
  const player = players[index];
  const name = playerName(index, players.length);
  const view = useMemo<RangeView>(() => {
    const known = new Uint8Array(52);
    for (const card of takenCards(players, board, player.id)) known[card] = 1;
    const range = player.mode === 'hand' ? (playerRange(player) ?? emptyRange()) : player.range;
    const weights = range.map((weight, id) => (known[COMBO_A[id]] || known[COMBO_B[id]] ? 0 : weight));
    return {
      target: TARGET,
      reaching: EVERY_COMBO,
      frequencies: range,
      weights,
      reachingTotal: COMBOS,
      total: sumWeights(range),
      known,
      equities: null,
    };
  }, [players, board, player]);

  const possible = sumWeights(view.weights);
  const setRange = (range: Weights) => update(player.id, { range });
  const cards = board.filter((card): card is number => card !== null);
  const holdings = players.map((p) => (p.mode === 'hand' ? 'main' : 'range'));
  const title = `${players.length === 2 ? `${holdings[0]} contre ${holdings[1]}` : `${players.length} joueurs`} · ${['préflop', '', '', 'flop', 'turn', 'river'][cards.length]}`;
  /** Cards of the next street, on a flop or a turn. */
  const showsImpact = !!result?.cards.length && (cards.length === 3 || cards.length === 4);
  const simulated = players.length > 2 || !cards.length;

  return (
    <div className="flex flex-col gap-2.5">
      <PageHeader
        title="Ekouilab"
        subtitle="Équité d’une main ou d’une range, de 2 à 6 joueurs"
        actions={
          <Button variant="gray" onClick={reset} title="Effacer les joueurs et le board">
            <RotateCcw />
            Recommencer
          </Button>
        }
      />
      <EquityResults
        title={title}
        count={players.length}
        result={result}
        hint={hint}
        onFix={missing && missing !== player.id ? () => select(missing) : undefined}
        computing={computing}
      >
        {simulated && (
          <PopUpButton label="Précision de la simulation" prefix="Précision" size="sm" align="end" value={precision} options={PRECISIONS} onChange={setPrecision} />
        )}
      </EquityResults>

      {/* The square grid sets the height of the row, and its width follows the window so that everything fits in it. */}
      <div className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] xl:grid-cols-[minmax(260px,1fr)_clamp(400px,calc(100dvh-458px),720px)_minmax(260px,1fr)]">
        <div className="min-w-0">
          <div className="flex flex-col xl:h-0 xl:min-h-full">
            <PlayerList
              players={players}
              board={board}
              selected={player.id}
              onSelect={select}
              onUpdate={update}
              onAdd={addPlayer}
              onRemove={removePlayer}
            />
          </div>
        </div>

        <div className="min-w-0 max-md:order-last">
          <RangePanel
            key={player.id}
            title={`${player.mode === 'hand' ? 'Main' : 'Range'} · ${name}`}
            subtitle={player.mode === 'hand' ? 'Cartes exactes' : `${count(view.total)} combos${possible < view.total ? ` · ${count(possible)} possibles avec les cartes connues` : ''}`}
            view={view}
            square
            brush={brush}
            onBrush={setBrush}
            showEquity={false}
            highlight={null}
            onPaint={(ids, value) => {
              // Several cells can be painted before the next render: read the range from the store.
              const current = useEquityStore.getState().players.find((p) => p.id === player.id);
              if (current) setRange(paint(current.range, ids, value));
            }}
            paintValue={(ids) => (ids.every((id) => Math.abs(player.range[id] - brush / 100) < 1e-4) ? 0 : brush / 100)}
            onWidth={(percent) => setRange(topRange(percent))}
            onReset={() => setRange(emptyRange())}
            onOpenLibrary={() => setDialog('library')}
            onOpenText={() => setDialog('text')}
            hand={player.mode === 'hand' ? player.hand.filter((card): card is number => card !== null).map(cardToString) : undefined}
            handHint="Main exacte : passez sur « Range » pour utiliser la grille."
            shortcuts={
              <RangeShortcuts
                onLoad={(range, label) => {
                  setRange(range);
                  toast(`Range ${label} chargée`);
                }}
                onAdd={(ids) => setRange(paint(player.range, ids, brush / 100))}
              />
            }
          />
        </div>

        <div className="min-w-0 md:max-xl:col-span-2">
          <div className="flex flex-col gap-2.5 xl:h-0 xl:min-h-full">
            <Card className="shrink-0 px-3 pb-3 pt-2.5">
              <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
                <h2 className="text-callout font-semibold">Board</h2>
                {cards.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={() => setBoard(emptyBoard())} className="-mr-2">
                    Effacer
                  </Button>
                ) : (
                  <span className="text-caption text-muted-foreground">Vide = préflop</span>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                {BOARD_STREETS.map(({ label, from, to }) => (
                  <div key={label}>
                    <p className="mb-1 text-caption text-muted-foreground">{label}</p>
                    <CardSlots
                      label={label}
                      cards={board.slice(from, to)}
                      used={takenCards(players, board)}
                      onChange={(i, card) => setBoard(board.map((c, k) => (k === from + i ? card : c)))}
                    />
                  </div>
                ))}
              </div>
              {(players.length > 2 ? cards.length < 5 : cards.length < 3) && (
                <p className="mt-2.5 text-caption text-muted-foreground">{players.length > 2
                    ? 'L’effet des cartes à venir n’est calculé qu’à deux joueurs.'
                    : 'Dès le flop, l’effet de chaque carte à venir sur votre équité s’affiche ici.'}</p>
              )}
            </Card>
            {result && showsImpact && (
              <CardImpact
                street={cards.length === 3 ? 'turn' : 'river'}
                result={result}
                computing={computing}
                onPick={(card) => setBoard(board.map((c, i) => (i === cards.length ? card : c)))}
              />
            )}
          </div>
        </div>
      </div>

      {dialog === 'library' && (
        <RangeLibraryDialog
          onPick={(weights, label) => {
            setRange(weights);
            closeDialog();
            toast(`« ${label} » chargée pour ${name}`);
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'text' && (
        <RangeTextDialog
          weights={player.range}
          onApply={(weights) => {
            setRange(weights);
            closeDialog();
          }}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}

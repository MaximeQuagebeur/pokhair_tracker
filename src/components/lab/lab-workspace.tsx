'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRouter } from 'next/navigation';
import { CircleHelp, CirclePlay, Copy, Ellipsis, Eraser, Grid3x3, Pencil, Redo2, Trash2, Undo2, Users } from 'lucide-react';
import { CompositionPanel } from '@/components/lab/composition-panel';
import { EquityPanel } from '@/components/lab/equity-panel';
import { DeleteLabDialog, MethodDialog, RangeLibraryDialog, RangeTextDialog, RenameLabDialog, TableDialog } from '@/components/lab/lab-dialogs';
import { readRake, writeRake } from '@/components/lab/lab-prefs';
import type { RangeView } from '@/components/lab/lab-view';
import { GtoCard } from '@/components/lab/gto-card';
import { LineStrip } from '@/components/lab/line-strip';
import { RangePanel } from '@/components/lab/range-panel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ActionMenu } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { useLabEquity } from '@/hooks/use-lab-equity';
import { useReplayHand } from '@/hooks/use-replay-hand';
import { db, deleteLab, saveLab } from '@/lib/db';
import { builtinReferences } from '@/lib/gto/catalog';
import { matchSimplifiedGtoSpot, type GtoContext } from '@/lib/gto/match';
import { weightsOfClasses } from '@/lib/gto/ranges';
import type { HandClassWeights } from '@/lib/gto/types';
import { actionLabel, describeHolding, planEquity, readEquity, type LabReading } from '@/lib/lab/analysis';
import { comboIndex, COMBOS, sumWeights, topRange, type Weights } from '@/lib/lab/engine';
import { seatName } from '@/lib/lab/line';
import {
  blankLab,
  LAB_NOTE_MAX,
  knownCards,
  packLab,
  paint,
  play,
  rangeAt,
  rangeOf,
  rangeTarget,
  resetLine,
  resize,
  select,
  setCard,
  setHeroSeat,
  setRange,
  settle,
  undoAction,
  unpackLab,
} from '@/lib/lab/state';
import { summarizeLab } from '@/lib/lab/summary';
import { BOARD_SIZES, STREET_NAMES, type ActionKind, type LabRecord, type LabState, type Street } from '@/lib/lab/types';
import { cardToString } from '@/lib/poker/cards';

const SAVE_DELAY_MS = 500;
const HISTORY_SIZE = 100;
/** Edits of the same kind closer than this are undone together (slider, note being typed). */
const MERGE_MS = 1000;
const handDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

const NOTE_PLACEHOLDERS = ['le préflop', 'le flop', 'la turn', 'la river'];

/** Only tournaments have antes: they tell the format of a lab without hand. */
const FORMAT_OF = { cash: 'CASH', tournament: 'MTT', expresso: 'SPIN' } as const;
const BOUNTY_RE = /\b(p?ko|bount(y|ies)|knock-?out)\b/i;

type DialogName = 'table' | 'library' | 'text' | 'rename' | 'delete' | 'method';

/** State of the open lab with its history, saved shortly after each edit. `record` is null until the first one. */
function useLabDocument(id: string, record: LabRecord | null) {
  const [doc, setDoc] = useState(() => settle((record && unpackLab(record.data)) ?? blankLab(readRake())));
  const [history, setHistory] = useState<{ past: LabState[]; future: LabState[] }>({ past: [], future: [] });
  const current = useRef(doc.state);
  const last = useRef<{ tag: string; at: number } | null>(null);
  const stamp = useRef(record?.updatedAt ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  const saving = useRef(0);

  const show = useCallback((next: LabState) => {
    const settled = settle(next);
    current.current = settled.state;
    setDoc(settled);
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    saving.current++;
    saveLab(id, { data: packLab(current.current) })
      .then((saved) => {
        stamp.current = Math.max(stamp.current, saved);
      })
      .catch((err: unknown) => {
        console.error('Failed to save the lab', err);
        pending.current = true;
        toast('Échec de l’enregistrement du lab', 'error');
      })
      .finally(() => saving.current--);
  }, [id]);

  const save = useCallback(() => {
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }, [flush]);

  /** Edit: recorded in the history (edits sharing a `tag` make one step) and saved. */
  const edit = useCallback(
    (next: LabState, tag = '') => {
      const before = current.current;
      if (next === before) return;
      const now = Date.now();
      const merged = !!tag && last.current?.tag === tag && (tag.startsWith('stroke') || now - last.current.at < MERGE_MS);
      last.current = { tag, at: now };
      if (!merged) setHistory(({ past }) => ({ past: [...past.slice(1 - HISTORY_SIZE), before], future: [] }));
      show(next);
      save();
    },
    [save, show],
  );

  const travel = (direction: 'past' | 'future') => {
    const target = direction === 'past' ? history.past.at(-1) : history.future[0];
    if (!target) return;
    const before = current.current;
    last.current = null;
    setHistory(({ past, future }) =>
      direction === 'past' ? { past: past.slice(0, -1), future: [before, ...future] } : { past: [...past, before], future: future.slice(1) },
    );
    show(target);
    save();
  };

  // Newer version from another device; a local edit still on its way wins.
  useEffect(() => {
    if (!record || record.updatedAt <= stamp.current || pending.current || saving.current) return;
    stamp.current = record.updatedAt;
    const remote = unpackLab(record.data);
    if (!remote || JSON.stringify(packLab(remote)) === JSON.stringify(packLab(current.current))) return;
    last.current = null;
    setHistory({ past: [], future: [] });
    show(remote);
  }, [record, show]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const discard = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = false;
  }, []);

  return {
    ...doc,
    current,
    edit,
    /** Selection: neither in the history nor worth a save on its own. */
    view: show,
    undo: history.past.length ? () => travel('past') : undefined,
    redo: history.future.length ? () => travel('future') : undefined,
    discard,
  };
}

export function LabWorkspace({ id, record }: { id: string; record: LabRecord | null }) {
  const router = useRouter();
  const lab = useLabDocument(id, record);
  const { state, line, current, edit, view: showState, undo, redo } = lab;
  const { street, villain, heroSeat } = state;
  const hand = useLiveQuery(() => (record?.handId ? db.hands.get(record.handId) : undefined), [record?.handId]);
  const [askHand] = useState(() => !record);
  const [brush, setBrush] = useState(100);
  const [showEquity, setShowEquity] = useState(false);
  const [showCounts, setShowCounts] = useState(false);
  const [highlight, setHighlight] = useState<{ cells: ReadonlySet<number>; color: string } | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const closeDialog = () => setDialog(null);
  const name = (seat: number) => seatName(seat, state.players);

  const { hero, board, actions, seats, stacks, posts, dead, players, seatChosen, node } = state;
  const showsHero = villain === heroSeat;
  const range = useMemo(() => {
    const target = rangeTarget(state, line);
    if (showsHero || target.folded) {
      // The hero's exact hand, or nothing for a player who folds.
      const only = new Float32Array(COMBOS);
      if (showsHero && hero[0] !== null && hero[1] !== null) only[comboIndex(hero[0], hero[1])] = 1;
      const total = sumWeights(only);
      return { target, reaching: only, frequencies: only, weights: only, reachingTotal: total, total, known: new Uint8Array(52) };
    }
    const reaching = rangeAt(state, line, villain, street, target.ordinal);
    const frequencies = rangeOf(state, villain, street, target.ordinal);
    const weights = reaching.map((weight, combo) => weight * frequencies[combo]);
    return { target, reaching, frequencies, weights, reachingTotal: sumWeights(reaching), total: sumWeights(weights), known: knownCards(state, street) };
    // Everything else in the state (notes, rake, colors…) leaves the ranges and the equity unchanged.
  }, [hero, board, actions, seats, stacks, posts, dead, players, heroSeat, street, node, villain]);

  const editable = seatChosen && !showsHero && !range.target.folded;
  const displayed = editable && showEquity ? range.weights : null;
  const planning = useMemo(
    () => planEquity(state, line, displayed),
    [hero, board, actions, seats, stacks, posts, dead, players, heroSeat, seatChosen, street, node, displayed],
  );
  const plan = 'plan' in planning ? planning.plan : null;
  const done = useLabEquity(plan);
  const upToDate = !!done && done.plan === plan;
  const fresh = useMemo(() => (upToDate ? readEquity(state, done.plan, done.results) : null), [upToDate, done, state]);
  // The previous figures stay on screen, dimmed, while the new ones are computed.
  const lastReading = useRef<LabReading | null>(null);
  if (fresh && 'equity' in fresh) lastReading.current = fresh;
  const hint = 'hint' in planning ? planning.hint : fresh && !('equity' in fresh) ? fresh.hint : null;

  const equities = useMemo(() => {
    // Equities against single combos do not depend on the weights: they stay valid while the range is painted.
    const job = done?.plan.combosJob === undefined ? null : done.plan.jobs[done.plan.combosJob];
    const result = job ? done!.results[done!.plan.combosJob!] : null;
    if (job?.type !== 'combos' || result?.type !== 'combos') return null;
    const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
    return same(job.hero, hero) && same(job.board, board.slice(0, BOARD_SIZES[street])) ? result.combos : null;
  }, [done, hero, board, street]);
  const view: RangeView = useMemo(() => ({ ...range, equities }), [range, equities]);
  const { target } = range;
  const boardCards = useMemo(() => board.slice(0, BOARD_SIZES[street]) as number[], [board, street]);

  const setTarget = (weights: Weights | null, tag?: string) => edit(setRange(current.current, villain, target.street, target.ordinal, weights), tag);

  // Range proposed for the displayed action, by the closest preflop reference.
  const imported = useLiveQuery(() => db.gtoReferences.toArray(), []);
  const catalog = useMemo(() => [...(imported ?? []), ...builtinReferences()], [imported]);
  const gtoContext: GtoContext = useMemo(
    () => ({ format: hand ? FORMAT_OF[hand.gameType] : dead > 0 ? 'MTT' : 'CASH', isPKO: !!hand && BOUNTY_RE.test(hand.table) }),
    [hand, dead],
  );
  const matching = useMemo(
    () => (editable && target.node ? matchSimplifiedGtoSpot(state, line, street, target.node.index, gtoContext, catalog) : null),
    [editable, line, street, target.node, stacks, posts, dead, players, state.rake, gtoContext, catalog],
  );
  const spotKey = matching?.status === 'MATCHED' ? `${matching.ref.id}|${villain}|${target.ordinal}|${matching.branch.action}` : '';
  const [pickedBranch, setPickedBranch] = useState<{ key: string; value: string } | null>(null);
  const branch = matching?.status === 'MATCHED' ? (pickedBranch?.key === spotKey ? pickedBranch.value : matching.branch.action) : null;
  const proposal = useMemo(() => {
    if (matching?.status !== 'MATCHED') return null;
    const shown = matching.ref.branches.filter((b) => branch === 'ALL' || b.action === branch);
    return weightsOfClasses(...shown.map((b): HandClassWeights => b.weights));
  }, [matching, branch]);
  const stored = seats[villain].ranges[`${street}:${target.ordinal}`];
  const untouched = target.opening ? !sumWeights(view.frequencies) : !stored;
  const isApplied = !!proposal && !untouched && proposal.every((weight, combo) => weight === view.frequencies[combo]);
  const [appliedSpots, setAppliedSpots] = useState<ReadonlySet<string>>(new Set());
  const applyProposal = () => {
    if (!proposal) return;
    setTarget(proposal);
    setAppliedSpots(new Set([...appliedSpots, spotKey]));
  };
  const paintValue = (ids: number[]) => (ids.every((combo) => Math.abs(view.frequencies[combo] - brush / 100) < 1e-4) ? 0 : brush / 100);
  const paintCombos = (ids: number[], value: number, stroke: string) =>
    setTarget(paint(rangeOf(current.current, villain, target.street, target.ordinal), ids, value), `stroke:${stroke}`);
  const toggleGroup = (ids: number[]) =>
    setTarget(paint(view.frequencies, ids, ids.every((combo) => view.frequencies[combo] > 0) ? 0 : brush / 100));
  const onResize = (at: Street, index: number, to: number) => {
    const next = resize(state, line, at, index, to);
    if (next) edit(next);
    else toast('Ce montant n’est pas possible ici', 'error');
  };
  const onPlay = (at: Street, index: number, seat: number, kind: ActionKind, to?: number) => {
    const next = play(state, at, index, seat, kind, to);
    if (next) edit(next);
    else toast('Ce montant n’est pas possible ici', 'error');
  };

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || dialog) return;
    const element = event.target as Element | null;
    if (element?.closest('input:not([type=range]), textarea, [data-dialog]')) return;
    const key = event.key.toLowerCase();
    const run = key === 'y' || (key === 'z' && event.shiftKey) ? redo : key === 'z' ? undo : null;
    if (run === null) return;
    event.preventDefault();
    run?.();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const replayHand = useReplayHand();
  const replay = () => hand && replayHand(hand);
  const autoTitle = summarizeLab(state).title;
  const title = record?.name || autoTitle;
  const duplicate = async () => {
    const copy = crypto.randomUUID();
    await saveLab(copy, { name: `${title} (copie)`, data: packLab(current.current), handId: record?.handId ?? null });
    router.push(`/lab/?id=${copy}`);
    toast('Lab dupliqué');
  };

  const openingOf = (seat: number | undefined) => {
    const entry = line.nodes[0].find((n) => n.seat === seat && n.kind !== 'f');
    return entry && (() => showState(select(state, line, 0, entry.index)));
  };
  const missingSeat = 'hint' in planning ? planning.seat : undefined;
  const defineMissing = openingOf(missingSeat);
  const handCards = useMemo(() => hero.flatMap((card) => (card === null ? [] : [cardToString(card)])), [hero]);
  const action = target.node ? actionLabel(target.node) : null;
  const subtitle = !target.node
    ? `${STREET_NAMES[street]} · pas encore d’action`
    : target.folded
      ? `${STREET_NAMES[street]} · hors du coup`
      : `${STREET_NAMES[street]} · ${target.opening ? 'mains jouées ainsi' : 'parmi les mains arrivées jusque-là'}${target.later ? ' (sa réponse, après votre décision)' : ''}`;

  return (
    // Desktop: fits the window (the bottom padding of the page is given back), only the right column scrolls.
    <div className="flex flex-col gap-3 lg:-mb-5 lg:h-[calc(100dvh-2.5rem)]">
      <PageHeader
        title={title}
        back={{ href: '/lab/', label: 'Mes labs' }}
        subtitle={hand ? `${hand.limit} · ${hand.table} · ${handDate.format(hand.timestamp)}` : 'Spot libre'}
        actions={
          <>
            <Button variant="ghost" size="icon" onClick={undo} disabled={!undo} aria-label="Annuler" title="Annuler (⌘Z)" className="max-md:hidden">
              <Undo2 />
            </Button>
            <Button variant="ghost" size="icon" onClick={redo} disabled={!redo} aria-label="Rétablir" title="Rétablir (⇧⌘Z)" className="max-md:hidden">
              <Redo2 />
            </Button>
            {hand && (
              <Button variant="gray" onClick={replay} title="Revoir la main dans le replayer" className="max-md:hidden">
                <CirclePlay />
                Replay
              </Button>
            )}
            <Button variant="gray" onClick={() => setDialog('table')} title="Joueurs, positions, tapis, blindes et rake">
              <Users />
              Table
            </Button>
            <ActionMenu
              label="Plus d’actions"
              actions={[
                { label: 'Renommer', icon: <Pencil />, onSelect: () => setDialog('rename') },
                { label: 'Dupliquer', icon: <Copy />, onSelect: () => void duplicate() },
                ...(hand ? [{ label: 'Revoir la main', icon: <CirclePlay />, onSelect: replay }] : []),
                { label: 'Importer une range', icon: <Grid3x3 />, onSelect: () => setDialog('library'), disabled: !editable || !target.opening },
                { label: 'Retirer la dernière action', icon: <Undo2 />, onSelect: () => edit(undoAction(state)), disabled: !line.nodes.some((n) => n.length) },
                { label: 'Effacer le déroulé', icon: <Eraser />, onSelect: () => edit(resetLine(state)), disabled: !line.nodes.some((n) => n.length) },
                { label: 'Méthode et limites', icon: <CircleHelp />, onSelect: () => setDialog('method') },
                { label: 'Supprimer', icon: <Trash2 />, onSelect: () => setDialog('delete'), destructive: true, disabled: !record },
              ]}
            >
              <Ellipsis />
            </ActionMenu>
          </>
        }
      />

      <LineStrip
        state={state}
        line={line}
        onSelect={(at, index) => showState(select(state, line, at, index))}
        onShowSeat={(seat) => showState({ ...state, villain: seat })}
        onPlay={onPlay}
        onResize={onResize}
        onHeroSeat={(seat) => edit(setHeroSeat(current.current, seat))}
        askHand={askHand}
        onCard={(slot, card) => edit(setCard(current.current, slot, card))}
      />

      <div className="grid min-h-0 flex-1 gap-2.5 lg:grid-cols-2 lg:grid-rows-1">
        <RangePanel
          title={`${showsHero ? 'Votre main' : 'Range'} ${name(villain)}${action ? ` · ${action}` : ''}`}
          subtitle={showsHero ? (describeHolding(state) ?? STREET_NAMES[street]) : subtitle}
          view={view}
          brush={brush}
          onBrush={setBrush}
          showEquity={showEquity}
          highlight={highlight}
          onPaint={paintCombos}
          paintValue={paintValue}
          onWidth={(percent) => setTarget(topRange(percent), 'width')}
          onReset={() => setTarget(null)}
          showCounts={showCounts}
          onOpenText={() => setDialog('text')}
          locked={!seatChosen ? 'Choisissez votre main puis votre position pour commencer.' : target.folded && !showsHero ? `${name(villain)} folde : il n’a plus de range.` : undefined}
          hand={seatChosen && showsHero ? handCards : undefined}
          suggestion={untouched ? proposal : null}
          onOpening={openingOf(villain)}
        />
        <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:overflow-y-auto">
            <EquityPanel
              reading={lastReading.current}
              hint={hint}
              onMissingRange={defineMissing}
              onOpenLibrary={() => {
                defineMissing?.();
                setDialog('library');
              }}
              computing={!upToDate}
              realization={street < 3 ? state.realization[street] : null}
              onRealization={(percent) => edit({ ...state, realization: state.realization.map((v, i) => (i === street ? percent : v)) })}
            />
            {matching && matching.status !== 'NOT_PREFLOP' && (
              <GtoCard
                matching={matching}
                branch={branch}
                onBranch={(value) => setPickedBranch({ key: spotKey, value })}
                status={isApplied ? 'applied' : !untouched && appliedSpots.has(spotKey) ? 'modified' : 'proposed'}
                keepsAll={untouched && !target.opening}
                onApply={applyProposal}
                onOpenLibrary={defineMissing && missingSeat === villain ? undefined : () => setDialog('library')}
              />
            )}
            {editable && (
              <CompositionPanel
                view={view}
                board={boardCards}
                showEquity={showEquity}
                onShowEquity={setShowEquity}
                showCounts={showCounts}
                onShowCounts={setShowCounts}
                onToggle={toggleGroup}
                onHover={setHighlight}
              />
            )}
          </div>
          <Card className="shrink-0 p-3">
            <label htmlFor="lab-note" className="label-caps mb-1.5 block">
              Note {STREET_NAMES[street].toLowerCase()}
            </label>
            <textarea
              id="lab-note"
              value={state.notes[street]}
              maxLength={LAB_NOTE_MAX}
              rows={2}
              onChange={(e) => edit({ ...state, notes: state.notes.map((note, i) => (i === street ? e.target.value : note)) }, `note:${street}`)}
              placeholder={`Ajoutez une note pour ${NOTE_PLACEHOLDERS[street]}…`}
              className="block w-full resize-none rounded-md border border-separator-strong bg-fill-quaternary px-2.5 py-2 text-footnote leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            />
          </Card>
        </div>
      </div>

      {dialog === 'table' && (
        <TableDialog
          state={state}
          onChange={(next) => {
            if (next.rake !== state.rake) writeRake(next.rake);
            edit(next);
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'library' && (
        <RangeLibraryDialog
          withReferences
          onPick={(weights, label) => {
            setTarget(weights);
            closeDialog();
            toast(`« ${label} » chargée pour ${name(villain)}`);
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'text' && (
        <RangeTextDialog
          weights={target.opening ? view.frequencies : view.weights}
          onApply={
            target.opening
              ? (weights) => {
                  setTarget(weights);
                  closeDialog();
                }
              : undefined
          }
          onClose={closeDialog}
        />
      )}
      {dialog === 'rename' && (
        <RenameLabDialog name={record?.name ?? ''} placeholder={autoTitle} onSave={(next) => void saveLab(id, { name: next, data: packLab(current.current) })} onClose={closeDialog} />
      )}
      {dialog === 'delete' && (
        <DeleteLabDialog
          title={title}
          onDelete={() => {
            lab.discard();
            router.replace('/lab/');
            void deleteLab(id).then(() => toast('Lab supprimé'));
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'method' && <MethodDialog onClose={closeDialog} />}
    </div>
  );
}

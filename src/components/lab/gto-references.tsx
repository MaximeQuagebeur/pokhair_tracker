'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { NumberField } from '@/components/lab/number-field';
import { Button } from '@/components/ui/button';
import { PopUpButton } from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import { db } from '@/lib/db';
import { ACTION_LABELS, builtinReferences, makeBranch } from '@/lib/gto/catalog';
import { describeReference, FORMATS, positionLabel, positionsAt } from '@/lib/gto/match';
import { countCombos, HAND_CLASSES, parseRangeString, quantizeSpotToQuarters } from '@/lib/gto/ranges';
import type { BranchAction, CanonicalPosition, GameFormat, PreflopReferenceSpot, PreflopSpotType, TableSeats } from '@/lib/gto/types';
import { COMBOS } from '@/lib/lab/engine';

const SEATS: readonly TableSeats[] = [2, 3, 5, 6, 8, 9];
const SPOTS: Record<PreflopSpotType, { label: string; actions: readonly BranchAction[] }> = {
  RFI: { label: 'Ouverture', actions: ['OPEN', 'ALLIN'] },
  VS_OPEN: { label: 'Face à un open', actions: ['CALL', '3BET', 'ALLIN'] },
  SQUEEZE: { label: 'Face à un open et un call', actions: ['CALL', '3BET', 'ALLIN'] },
  VS_3BET: { label: 'Face à un 3-bet', actions: ['CALL', '4BET', 'ALLIN'] },
  VS_4BET: { label: 'Face à un 4-bet', actions: ['CALL', 'ALLIN'] },
  VS_SHOVE: { label: 'Face à un tapis', actions: ['CALL'] },
};
const SHOVES = { '1': 'À l’ouverture', '2': 'En 3-bet', '3': 'En 4-bet' } as const;
const options = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const size = (weights: Record<string, number>) => {
  const combos = countCombos(weights);
  return `${combos.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} combos (${((combos / COMBOS) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %)`;
};

/** References imported on this device, matched before the ones shipped with the app. */
export function GtoReferences() {
  const references = useLiveQuery(() => db.gtoReferences.toArray(), []);
  const [adding, setAdding] = useState(false);
  if (adding) return <ReferenceForm onClose={() => setAdding(false)} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-[200px] flex-1 text-footnote text-muted-foreground">
          {builtinReferences().length} spots approximatifs sont fournis. À distance égale, les vôtres passent avant eux. Ils restent sur cet appareil.
        </p>
        <Button variant="prominent" size="sm" onClick={() => setAdding(true)}>
          <Plus />
          Ajouter une référence
        </Button>
      </div>
      {!!references?.length && (
        <ul className="overflow-hidden rounded-md border">
          {references.map((ref) => {
            const { table, spot } = describeReference(ref);
            return (
              <li key={ref.id} className="flex items-center gap-3 border-b px-3 py-2 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout font-medium">{spot}</span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {table} · {ref.branches.map((b) => `${b.label} ${b.pctOfHands.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`).join(', ')}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Supprimer ${spot}`}
                  title="Supprimer"
                  onClick={() => void db.gtoReferences.delete(ref.id).catch(() => toast('Échec de la suppression', 'error'))}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function ReferenceForm({ onClose }: { onClose: () => void }) {
  const [format, setFormat] = useState<GameFormat>('CASH');
  const [seats, setSeats] = useState<TableSeats>(6);
  const [stack, setStack] = useState(100);
  const [type, setType] = useState<PreflopSpotType>('RFI');
  const [shove, setShove] = useState<keyof typeof SHOVES>('1');
  const [wantedActor, setActor] = useState<CanonicalPosition>('BTN');
  const [wantedOpponent, setOpponent] = useState<CanonicalPosition>('CO');
  const [wantedCaller, setCaller] = useState<CanonicalPosition>('BTN');
  const [facing, setFacing] = useState<number | null>(null);
  const [ante, setAnte] = useState<number | null>(null);
  const [texts, setTexts] = useState<Partial<Record<BranchAction, string>>>({});
  const [sizes, setSizes] = useState<Partial<Record<BranchAction, number | null>>>({});

  // Only the positions this spot can happen from: the raiser speaks first, or after for a 3-bet.
  const positions = positionsAt(seats);
  const answersFirst = type === 'VS_3BET' || (type === 'VS_SHOVE' && shove === '2');
  const gap = type === 'SQUEEZE' ? 2 : 1;
  const actors = type === 'RFI' || answersFirst ? positions.slice(0, -1) : positions.slice(gap);
  const actor = actors.includes(wantedActor) ? wantedActor : actors[actors.length - 1];
  const at = positions.indexOf(actor);
  const opponents = type === 'RFI' ? [] : answersFirst ? positions.slice(at + 1) : positions.slice(0, at - gap + 1);
  const opponent = opponents.includes(wantedOpponent) ? wantedOpponent : opponents[opponents.length - 1];
  const callers = type === 'SQUEEZE' ? positions.slice(positions.indexOf(opponent) + 1, at) : [];
  const caller = callers.includes(wantedCaller) ? wantedCaller : callers[callers.length - 1];
  const choices = (list: CanonicalPosition[]) => list.map((value) => ({ value, label: positionLabel(value, seats) }));
  const possible = actors.length > 0 && (type === 'RFI' || opponents.length > 0);

  const { actions } = SPOTS[type];
  const rows = useMemo(() => {
    const filled = actions.filter((action) => texts[action]?.trim()).map((action) => ({ action, ...parseRangeString(texts[action]!) }));
    const rounded = quantizeSpotToQuarters(filled.map((row) => row.weights));
    return filled.map((row, i) => ({ ...row, rounded: rounded[i] }));
  }, [actions, texts]);
  const tooMuch = HAND_CLASSES.find((hand) => rows.reduce((sum, row) => sum + (row.weights[hand] ?? 0), 0) > 1.005);
  const valid = possible && rows.length > 0 && rows.every((row) => !row.invalid.length && Object.keys(row.rounded).length) && !tooMuch;

  const save = async () => {
    const raisesBefore = type === 'VS_SHOVE' ? Number(shove) : undefined;
    const reference: PreflopReferenceSpot = {
      // The same spot imported again replaces the first one.
      id: ['user', format, seats, stack, type, raisesBefore, actor, opponent, caller, facing, ante].filter((part) => part !== undefined && part !== null).join('_').toLowerCase(),
      format,
      tableMaxSeats: seats,
      stackBB: stack,
      spotType: type,
      actorPos: actor,
      ...(opponent ? { opponentPos: opponent } : {}),
      ...(caller ? { callerPos: caller } : {}),
      ...(raisesBefore ? { raisesBefore } : {}),
      ...(facing && type !== 'RFI' ? { facingSizingBB: facing } : {}),
      antePerPlayerBB: ante ?? 0,
      isChipEV: true,
      branches: rows.map((row) => makeBranch(row.action, row.rounded, row.action === 'ALLIN' ? stack : row.action === 'CALL' ? (facing ?? undefined) : (sizes[row.action] ?? undefined))),
      source: 'user',
    };
    try {
      await db.gtoReferences.put(reference);
      toast('Référence enregistrée');
      onClose();
    } catch (err) {
      console.error('Failed to save the reference', err);
      toast('Échec de l’enregistrement', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4 text-footnote">
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <Field label="Format">
          <PopUpButton label="Format" size="sm" align="end" value={format} options={options(FORMATS)} onChange={setFormat} />
        </Field>
        <Field label="Sièges">
          <PopUpButton label="Sièges" size="sm" align="end" value={String(seats)} options={SEATS.map((n) => ({ value: String(n), label: `${n}-max` }))} onChange={(v) => setSeats(Number(v) as TableSeats)} />
        </Field>
        <Field label="Tapis">
          <NumberField value={stack} label="Tapis en bb" suffix="bb" min={1} max={1000} onCommit={(v) => v !== null && setStack(v)} className="w-24" />
        </Field>
        <Field label="Antes par joueur">
          <NumberField value={ante} label="Antes par joueur en bb" suffix="bb" optional placeholder="aucune" max={10} onCommit={setAnte} className="w-24" />
        </Field>
        <Field label="Type de spot">
          <PopUpButton
            label="Type de spot"
            size="sm"
            align="end"
            value={type}
            options={(Object.keys(SPOTS) as PreflopSpotType[]).map((value) => ({ value, label: SPOTS[value].label }))}
            onChange={setType}
          />
        </Field>
        {type === 'VS_SHOVE' && (
          <Field label="Tapis adverse">
            <PopUpButton label="Tapis adverse" size="sm" align="end" value={shove} options={options(SHOVES)} onChange={setShove} />
          </Field>
        )}
        {possible && (
          <Field label="Position de Vilain">
            <PopUpButton label="Position de Vilain" size="sm" align="end" value={actor} options={choices(actors)} onChange={setActor} />
          </Field>
        )}
        {possible && opponent && (
          <Field label="Position du relanceur">
            <PopUpButton label="Position du relanceur" size="sm" align="end" value={opponent} options={choices(opponents)} onChange={setOpponent} />
          </Field>
        )}
        {possible && caller && (
          <Field label="Position du payeur">
            <PopUpButton label="Position du payeur" size="sm" align="end" value={caller} options={choices(callers)} onChange={setCaller} />
          </Field>
        )}
        {type !== 'RFI' && (
          <Field label="Mise à laquelle il fait face">
            <NumberField value={facing} label="Mise adverse en bb" suffix="bb" optional placeholder="toutes" min={1} max={1000} onCommit={setFacing} className="w-24" />
          </Field>
        )}
      </div>
      {!possible && <p className="text-caption text-warning">Ce spot n’existe pas avec ce nombre de joueurs.</p>}

      {actions.map((action) => {
        const row = rows.find((r) => r.action === action);
        return (
          <section key={action}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h3 className="label-caps">{ACTION_LABELS[action]}</h3>
              {action !== 'CALL' && action !== 'ALLIN' && (
                <NumberField
                  value={sizes[action] ?? null}
                  label={`Sizing ${ACTION_LABELS[action]} en bb`}
                  suffix="bb"
                  optional
                  placeholder="sizing"
                  min={1}
                  max={1000}
                  onCommit={(v) => setSizes({ ...sizes, [action]: v })}
                  className="w-24"
                />
              )}
            </div>
            <div className="flex gap-3">
              <div className="min-w-0 flex-1">
                <textarea
                  value={texts[action] ?? ''}
                  rows={3}
                  spellCheck={false}
                  aria-label={`Range ${ACTION_LABELS[action]}`}
                  onChange={(e) => setTexts({ ...texts, [action]: e.target.value })}
                  placeholder="JJ+, AQs:0.75, [50]KQo, QJo[/50]…"
                  className="block w-full resize-y rounded-md border border-separator-strong bg-fill-quaternary px-2.5 py-2 font-mono text-footnote leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                />
                {row && (
                  <p className={row.invalid.length ? 'mt-1 text-caption text-negative' : 'mt-1 text-caption tabular-nums text-muted-foreground'}>
                    {row.invalid.length ? `Non reconnu : ${row.invalid.slice(0, 5).join(', ')}` : `Avant : ${size(row.weights)} · après arrondi : ${size(row.rounded)}`}
                  </p>
                )}
              </div>
              {row && !row.invalid.length && <MiniGrid weights={row.rounded} label={`Aperçu ${ACTION_LABELS[action]}`} />}
            </div>
          </section>
        );
      })}
      {tooMuch && <p className="text-caption text-negative">{tooMuch} dépasse 100 % en additionnant les actions.</p>}

      <div className="flex justify-end gap-2">
        <Button variant="gray" onClick={onClose}>
          Retour
        </Button>
        <Button variant="prominent" disabled={!valid} onClick={() => void save()}>
          Enregistrer dans le catalogue
        </Button>
      </div>
    </div>
  );
}

function MiniGrid({ weights, label }: { weights: Record<string, number>; label: string }) {
  return (
    <div role="img" aria-label={label} className="grid size-[104px] shrink-0 grid-cols-[repeat(13,minmax(0,1fr))] gap-px">
      {HAND_CLASSES.map((hand) => (
        <span key={hand} className="rounded-[1px] bg-fill-tertiary">
          <span className="block size-full rounded-[1px] bg-primary" style={{ opacity: weights[hand] ?? 0 }} />
        </span>
      ))}
    </div>
  );
}

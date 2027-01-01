'use client';

import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy } from 'lucide-react';
import { GtoReferences } from '@/components/lab/gto-references';
import { NumberField } from '@/components/lab/number-field';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { PopUpButton } from '@/components/ui/popover';
import { SearchField } from '@/components/ui/search-field';
import { Tabs } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { LAB_NAME_MAX_LENGTH } from '@/lib/annotations';
import { db } from '@/lib/db';
import { formatPercent } from '@/lib/lab/analysis';
import { COMBOS, formatWeights, parseWeights, sumWeights, weightsFromCells, type Weights } from '@/lib/lab/engine';
import { seatName, seatsOf } from '@/lib/lab/line';
import { lineStarted, setHeroSeat, setPlayers } from '@/lib/lab/state';
import { BB, MAX_PLAYERS, SB, type LabState } from '@/lib/lab/types';
import { allRangeEntries, categoryValues, rangePath } from '@/lib/ranges/engine';

const TEXTAREA =
  'w-full resize-y rounded-md border border-separator-strong bg-fill-quaternary px-2.5 py-2 font-mono text-footnote leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/** Seats, stacks, blinds and rake of the lab. */
export function TableDialog({ state, onChange, onClose }: { state: LabState; onChange: (next: LabState) => void; onClose: () => void }) {
  const seats = seatsOf(state.players);
  const withAt = (list: number[], index: number, value: number) => list.map((item, i) => (i === index ? value : item));
  return (
    <Dialog title="Table" onClose={onClose}>
      <div className="flex flex-col gap-4 text-footnote">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center justify-between gap-2">
            Joueurs
            <PopUpButton
              label="Nombre de joueurs"
              size="sm"
              align="end"
              value={String(state.players)}
              options={Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => ({ value: String(i + 2), label: String(i + 2) }))}
              onChange={(v) => onChange(setPlayers(state, Number(v)))}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            Votre position
            <PopUpButton
              label="Votre position"
              size="sm"
              align="end"
              value={String(state.heroSeat)}
              options={seats.map((seat) => ({ value: String(seat), label: seatName(seat, state.players) }))}
              onChange={(v) => onChange(setHeroSeat(state, Number(v)))}
            />
          </div>
        </div>
        {lineStarted(state) && <p className="text-caption text-warning">Changer ces deux réglages efface le déroulé des actions (les ranges sont conservées).</p>}

        <section>
          <h3 className="label-caps mb-1.5">Tapis de départ (bb)</h3>
          <div className="grid grid-cols-3 gap-2">
            {seats.map((seat) => (
              <label key={seat} className="flex items-center gap-2">
                <span className="w-11 shrink-0 font-medium">{seatName(seat, state.players)}</span>
                <NumberField
                  value={state.stacks[seat]}
                  label={`Tapis ${seatName(seat, state.players)}`}
                  min={0.01}
                  onCommit={(v) => v !== null && onChange({ ...state, stacks: withAt(state.stacks, seat, v) })}
                />
              </label>
            ))}
          </div>
        </section>

        <section>
          <h3 className="label-caps mb-1.5">Mises forcées (bb)</h3>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'SB', value: state.posts[SB], set: (v: number) => ({ ...state, posts: withAt(state.posts, SB, v) }) },
              { label: 'BB', value: state.posts[BB], set: (v: number) => ({ ...state, posts: withAt(state.posts, BB, v) }) },
              { label: 'Antes', value: state.dead, set: (v: number) => ({ ...state, dead: v }) },
            ].map((field) => (
              <label key={field.label} className="flex items-center gap-2" title={field.label === 'Antes' ? 'Total des antes dans le pot' : undefined}>
                <span className="w-11 shrink-0 font-medium">{field.label}</span>
                <NumberField value={field.value} label={`${field.label} en bb`} onCommit={(v) => v !== null && onChange(field.set(v))} />
              </label>
            ))}
          </div>
        </section>

        <section>
          <h3 className="label-caps mb-1.5">Rake</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-2">
              Taux
              <NumberField
                value={state.rake.percent}
                label="Rake en % du pot"
                suffix="%"
                max={100}
                onCommit={(v) => v !== null && onChange({ ...state, rake: { ...state.rake, percent: v } })}
                className="w-24"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              Plafond
              <NumberField
                value={state.rake.cap}
                label="Plafond du rake en bb"
                suffix="bb"
                optional
                placeholder="aucun"
                onCommit={(v) => onChange({ ...state, rake: { ...state.rake, cap: v } })}
                className="w-24"
              />
            </label>
          </div>
        </section>
      </div>
    </Dialog>
  );
}

const LIBRARY_TABS = [
  { value: 'ranges', label: 'Mes ranges' },
  { value: 'references', label: 'Références GTO' },
] as const;
type LibraryTab = (typeof LIBRARY_TABS)[number]['value'];

/** Loads one category (raise, call…) of a range of the Ranges module. `withReferences` adds the GTO references in a second tab. */
export function RangeLibraryDialog({
  withReferences,
  onPick,
  onClose,
}: {
  withReferences?: boolean;
  onPick: (weights: Weights, name: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<LibraryTab>('ranges');
  const record = useLiveQuery(() => db.rangeLibraries.get('main').then((r) => r ?? null), []);
  const [query, setQuery] = useState('');
  const ranges = useMemo(() => {
    const library = record?.library;
    if (!library) return [];
    return allRangeEntries(library.tree).flatMap((entry) => {
      const choices = library.cats.flatMap((category) => {
        const weights = weightsFromCells(categoryValues(library.data[entry.id] ?? null, category.id));
        const total = sumWeights(weights);
        return total > 0 ? [{ category, weights, share: total / COMBOS }] : [];
      });
      return choices.length ? [{ id: entry.id, name: entry.name, path: rangePath(library.tree, entry.id).join(' › '), choices }] : [];
    });
  }, [record]);
  const words = query.trim().toLowerCase().split(/\s+/);
  const shown = ranges.filter((range) => words.every((word) => `${range.path} ${range.name}`.toLowerCase().includes(word)));

  return (
    <Dialog title={withReferences ? 'Importer une range' : 'Charger une range'} onClose={onClose} size="lg">
      {withReferences && (
        <div className="mb-3 border-b">
          <Tabs value={tab} options={LIBRARY_TABS} onChange={setTab} aria-label="Source de la range" />
        </div>
      )}
      {tab === 'references' ? (
        <GtoReferences />
      ) : ranges.length > 0 ? (
        <div className="flex flex-col gap-3">
          <SearchField value={query} onChange={setQuery} placeholder="Nom ou dossier…" />
          <ul className="overflow-hidden rounded-md border">
            {shown.map((range) => (
              <li key={range.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 last:border-0">
                <span className="min-w-[140px] flex-1">
                  <span className="block truncate text-callout font-medium">{range.name}</span>
                  {range.path && <span className="block truncate text-caption text-muted-foreground">{range.path}</span>}
                </span>
                {range.choices.map(({ category, weights, share }) => (
                  <Button key={category.id} variant="gray" size="sm" onClick={() => onPick(weights, range.name)}>
                    <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: category.color }} />
                    {category.name}
                    <span className="font-normal tabular-nums text-muted-foreground">{formatPercent(share, 0)}</span>
                  </Button>
                ))}
              </li>
            ))}
            {!shown.length && <li className="px-3 py-4 text-center text-footnote text-muted-foreground">Aucune range ne correspond.</li>}
          </ul>
        </div>
      ) : (
        <p className="text-footnote text-muted-foreground">
          {record === undefined ? 'Chargement…' : 'Aucune range enregistrée : créez-en dans le module Ranges pour les retrouver ici.'}
        </p>
      )}
    </Dialog>
  );
}

/** Text notation of the displayed range; `onApply` only for an opening range. */
export function RangeTextDialog({ weights, onApply, onClose }: { weights: Weights; onApply?: (weights: Weights) => void; onClose: () => void }) {
  const [text, setText] = useState(() => formatWeights(weights));
  const [error, setError] = useState('');
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast('Range copiée'),
      () => toast('Échec de la copie', 'error'),
    );
  const apply = () => {
    const parsed = parseWeights(text);
    if (parsed.invalid.length) return setError(`Non reconnu : ${parsed.invalid.join(', ')}`);
    onApply?.(parsed.weights);
  };
  return (
    <Dialog title="Range en texte" onClose={onClose}>
      <textarea
        value={text}
        rows={6}
        spellCheck={false}
        readOnly={!onApply}
        aria-label="Range en texte"
        onChange={(e) => {
          setText(e.target.value);
          setError('');
        }}
        placeholder="TT+, AQs+, KQs, AKo, 99:50, 76s-54s, AhKh:25"
        className={TEXTAREA}
      />
      <p className={error ? 'mt-1.5 text-caption text-negative' : 'mt-1.5 text-caption text-muted-foreground'} role={error ? 'alert' : undefined}>
        {error || 'TT+, 99-66, ATs+, T9s-76s ; fréquence avec « :50 » ; combo précis avec « AhKh ».'}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="gray" onClick={copy} disabled={!text}>
          <Copy />
          Copier
        </Button>
        {onApply && (
          <Button variant="prominent" onClick={apply}>
            Appliquer
          </Button>
        )}
      </div>
    </Dialog>
  );
}

export function RenameLabDialog({ name, placeholder, onSave, onClose }: { name: string; placeholder: string; onSave: (name: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(name);
  return (
    <Dialog title="Renommer le lab" onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(draft.trim());
          onClose();
        }}
      >
        <input
          autoFocus
          value={draft}
          maxLength={LAB_NAME_MAX_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          aria-label="Nom du lab"
          className="h-9 w-full rounded-md border border-separator-strong bg-fill-quaternary px-2.5 text-callout placeholder:text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        />
        <Button type="submit" variant="prominent" className="self-end">
          Enregistrer
        </Button>
      </form>
    </Dialog>
  );
}

export function DeleteLabDialog({ title, onDelete, onClose }: { title: string; onDelete: () => void; onClose: () => void }) {
  return (
    <Dialog title="Supprimer ce lab ?" onClose={onClose}>
      <p className="text-footnote text-muted-foreground">« {title} », ses ranges et ses notes seront supprimés sur tous vos appareils.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="gray" onClick={onClose}>
          Annuler
        </Button>
        <Button
          variant="destructive"
          onClick={() => {
            onClose();
            onDelete();
          }}
        >
          Supprimer
        </Button>
      </div>
    </Dialog>
  );
}

/** Creates a lab from a pasted Winamax or Betclic history. */
export function ImportTextDialog({ onImport, onClose }: { onImport: (text: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  return (
    <Dialog title="Importer une main" onClose={onClose}>
      <textarea
        value={text}
        rows={9}
        autoFocus
        spellCheck={false}
        aria-label="Historique de la main"
        onChange={(e) => {
          setText(e.target.value);
          setError('');
        }}
        placeholder="Collez ici l’historique texte d’une main Winamax ou Betclic."
        className={TEXTAREA}
      />
      {error && (
        <p role="alert" className="mt-1.5 text-caption text-negative">
          Import impossible : {error}
        </p>
      )}
      <Button
        variant="prominent"
        className="mt-3 w-full"
        disabled={!text.trim()}
        onClick={() => onImport(text.trim()).catch((err: unknown) => setError((err as Error).message))}
      >
        Créer le lab
      </Button>
    </Dialog>
  );
}

const METHOD: [string, string][] = [
  ['GTO simplifiée', 'Range proposée préflop d’après le spot de référence le plus proche ; rien n’est calculé en direct. Les références fournies sont des approximations arrondies au quart, pas des sorties de solver : vous pouvez importer les vôtres.'],
  ['Une range par action', 'Chaque action d’un adversaire porte la range avec laquelle il la joue. Le poids d’un combo est le produit de ses fréquences depuis le préflop jusqu’à la décision affichée.'],
  ['Équité', 'À partir du flop, toutes les cartes à venir sont énumérées contre chaque combo. Préflop, et pour les gros pots multiway, elle est simulée (marge affichée).'],
  ['EV d’un call', 'Équité × réalisation × (pot final − rake) − mise. Passer vaut 0. Bon ou mauvais au-delà de 2 points d’écart avec l’équité requise.'],
  ['EV d’une mise', 'En tête-à-tête : part qui folde × pot + part qui paye × résultat une fois payé. Les mains retirées de la réponse adverse foldent, qu’il ait payé ou non. Comparée au check, ou au call face à une mise.'],
  ['Check', 'Comparé à trois mises (⅓, ⅔, pot) contre un adversaire qui défend le haut de sa range à la fréquence minimale.'],
  ['Limites', 'Toutes les EV supposent un abattage sans mise ensuite : ajustez la réalisation d’équité. Les pots annexes ne sont pas gérés. Le rake est prélevé dès qu’un flop est vu. Le résultat vaut ce que vaut la range saisie.'],
];

export function MethodDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Méthode et limites" onClose={onClose} size="lg">
      <dl className="flex flex-col gap-3 text-footnote">
        {METHOD.map(([title, text]) => (
          <div key={title}>
            <dt className="font-semibold">{title}</dt>
            <dd className="mt-0.5 leading-relaxed text-muted-foreground">{text}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

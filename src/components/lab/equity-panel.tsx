'use client';

import { useState } from 'react';
import { ChevronDown, LoaderCircle, TrendingDown, TrendingUp } from 'lucide-react';
import { NumberField } from '@/components/lab/number-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatPercent, signedBB, type LabReading, type Verdict, type VerdictTone } from '@/lib/lab/analysis';
import { cn, toneClass } from '@/lib/utils';

const TONES: Record<VerdictTone, { color: string; label: string }> = {
  good: { color: '#1c7c48', label: 'Bonne action' },
  even: { color: '#a36206', label: 'Action moyenne' },
  bad: { color: '#b0332d', label: 'Mauvaise action' },
};
const OPPONENT_SHADES = ['bg-foreground/35', 'bg-foreground/25', 'bg-foreground/15'];

interface EquityPanelProps {
  reading: LabReading | null;
  /** What is missing to compute anything. */
  hint: string | null;
  /** Goes to the opponent's range the computation is waiting for. */
  onMissingRange?: () => void;
  /** Picks that range among the saved ones. */
  onOpenLibrary?: () => void;
  computing: boolean;
  /** Null on the river, where the whole equity is realized. */
  realization: number | null;
  onRealization: (percent: number) => void;
}

/** Hero's equity against the ranges in play, then the verdict on his selected decision. */
export function EquityPanel({ reading, hint, onMissingRange, onOpenLibrary, computing, realization, onRealization }: EquityPanelProps) {
  if (hint || !reading) {
    return (
      <Card className="flex min-h-[72px] shrink-0 items-center justify-between gap-4 px-4 py-3">
        <p className="flex items-center gap-2 text-footnote text-muted-foreground">
          {!hint && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
          {hint ?? 'Calcul en cours…'}
        </p>
        {hint && onMissingRange && (
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {onOpenLibrary && (
              <Button variant="gray" size="sm" onClick={onOpenLibrary}>
                Mes ranges
              </Button>
            )}
            <Button variant="prominent" size="sm" onClick={onMissingRange}>
              Définir sa range
            </Button>
          </div>
        )}
      </Card>
    );
  }
  const { opponents, equity, tie, change } = reading;
  return (
    <Card className={cn('shrink-0 overflow-hidden transition-opacity', computing && 'opacity-60')} aria-busy={computing}>
      <div className="flex items-end justify-between gap-4 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <p className="label-caps truncate">{reading.title}</p>
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-[26px] font-bold leading-tight tracking-tight text-primary">{formatPercent(equity)}</span>
            {change !== null && Math.abs(change) >= 0.0005 && (
              <span className="flex items-center gap-1 text-caption font-medium text-muted-foreground" title="Évolution de votre équité depuis votre décision précédente, en points">
                {change > 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                {change > 0 ? '+' : ''}
                {(change * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
              </span>
            )}
          </p>
          {reading.holding && <p className="truncate text-caption text-muted-foreground">{reading.holding}</p>}
        </div>
        <dl className="flex shrink-0 flex-col items-end gap-0.5 text-footnote tabular-nums">
          {opponents.map((opponent) => (
            <div key={opponent.seat} className="flex gap-2">
              <dt className="text-muted-foreground">{opponent.name}</dt>
              <dd className="font-semibold">{formatPercent(opponent.equity)}</dd>
            </div>
          ))}
          {reading.called !== null && (
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Votre équité si payé</dt>
              <dd className="font-semibold text-primary">{formatPercent(reading.called)}</dd>
            </div>
          )}
          {tie >= 0.0005 && (
            <div className="flex gap-2 text-caption text-muted-foreground">
              <dt>dont partages</dt>
              <dd>{formatPercent(tie)}</dd>
            </div>
          )}
        </dl>
      </div>
      <div className="flex h-1.5 gap-px bg-fill-tertiary" aria-hidden>
        <span className="bg-primary" style={{ width: `${equity * 100}%` }} />
        {opponents.map((opponent, i) => (
          <span key={opponent.seat} className={OPPONENT_SHADES[i % OPPONENT_SHADES.length]} style={{ width: `${opponent.equity * 100}%` }} />
        ))}
      </div>
      {reading.verdict ? <VerdictBanner verdict={reading.verdict} /> : <p className="border-b px-4 py-2.5 text-footnote text-muted-foreground">{reading.hint}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-caption text-muted-foreground">
        <span className="tabular-nums">{reading.method}</span>
        {realization !== null && (
          <label className="flex items-center gap-2" title="Part de votre équité que vous pensez réaliser d’ici l’abattage : baissez-la hors de position ou sur un tirage">
            Réalisation d’équité
            <NumberField value={realization} label="Réalisation d’équité en %" suffix="%" min={1} max={300} onCommit={(v) => v !== null && onRealization(v)} className="w-[72px]" />
          </label>
        )}
      </div>
    </Card>
  );
}

/** Colored banner (good, average or bad decision), unfolded to explain the verdict. */
function VerdictBanner({ verdict }: { verdict: Verdict }) {
  const [open, setOpen] = useState(false);
  const tone = TONES[verdict.tone];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`${tone.label} : ${verdict.title}`}
        className="flex min-h-10 w-full items-center gap-3 px-4 py-1.5 text-left text-white transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
        style={{ backgroundColor: tone.color }}
      >
        <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug">{verdict.title}</span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">
          <span className="mr-1.5 text-caption text-white/80 max-sm:hidden">{verdict.evLabel}</span>
          <b className="text-[16px]">{signedBB(verdict.ev)} bb</b>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-footnote font-medium">
          {open ? 'Fermer' : 'Pourquoi'}
          <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-2.5 border-b px-4 py-3 text-footnote">
          <p className="leading-relaxed">{verdict.summary}</p>
          <div>
            <h3 className="label-caps mb-1">Détail de l’EV</h3>
            <dl className="tabular-nums">
              {verdict.parts.map(([label, ev]) => (
                <div key={label} className="flex justify-between gap-4 py-0.5">
                  <dt>{label}</dt>
                  <dd className={cn('shrink-0 font-semibold', toneClass(Math.abs(ev) < 0.005 ? 0 : ev))}>{signedBB(ev)} bb</dd>
                </div>
              ))}
              <div className="mt-1 flex justify-between gap-4 border-t pt-1.5 font-semibold">
                <dt>{verdict.evLabel}</dt>
                <dd className={cn('shrink-0', toneClass(verdict.ev))}>{signedBB(verdict.ev)} bb</dd>
              </div>
            </dl>
          </div>
          <dl className="border-t pt-2 text-caption tabular-nums text-muted-foreground">
            {verdict.rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-0.5">
                <dt>{label}</dt>
                <dd className="shrink-0 text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          {verdict.notes.map((note) => (
            <p key={note} className="text-caption italic leading-relaxed text-muted-foreground">
              {note}
            </p>
          ))}
        </div>
      )}
    </>
  );
}

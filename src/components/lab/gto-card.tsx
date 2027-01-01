'use client';

import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/tooltip';
import { describeReference, type GtoMatching } from '@/lib/gto/match';
import { cn } from '@/lib/utils';

const percent = (x: number) => `${x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const size = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

interface GtoCardProps {
  matching: Exclude<GtoMatching, { status: 'NOT_PREFLOP' }>;
  /** Action of the reference being proposed, 'ALL' for every action but the fold. */
  branch: string | null;
  onBranch: (branch: string) => void;
  status: 'proposed' | 'applied' | 'modified';
  /** No range set yet on a later action: all the hands that got there stay in. */
  keepsAll: boolean;
  onApply: () => void;
  /** Left out when the same button is already on screen. */
  onOpenLibrary?: () => void;
}

/** Range proposed for an opponent's preflop action, one click away from being his. */
export function GtoCard({ matching, branch, onBranch, status, keepsAll, onApply, onOpenLibrary }: GtoCardProps) {
  if (matching.status === 'UNSUPPORTED') {
    return (
      <Card className="flex shrink-0 items-center gap-3 border-dashed px-3 py-2.5">
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-footnote text-muted-foreground">
          Pas de GTO simplifiée pour ce spot
          <InfoTip content={`${matching.reason} Aucune range n’est extrapolée.`} />
        </p>
        {onOpenLibrary && (
          <Button variant="gray" size="sm" onClick={onOpenLibrary}>
            Ouvrir mes ranges
          </Button>
        )}
      </Card>
    );
  }

  const { ref, quality, discrepancies } = matching;
  const { table, spot } = describeReference(ref);
  const total = ref.branches.reduce((sum, b) => sum + b.pctOfHands, 0);
  const choices = [
    ...ref.branches.map((b) => ({ value: b.action as string, label: `${b.label}${b.sizingBB && b.action !== 'CALL' ? ` ${size(b.sizingBB)} BB` : ''}`, share: b.pctOfHands })),
    { value: 'ALL', label: 'Range globale', share: total },
  ];
  return (
    <Card className="shrink-0 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="flex items-center gap-1.5 text-callout font-semibold">
              GTO simplifiée
              <InfoTip
                content={
                  <span className="flex flex-col gap-2 text-caption">
                    <span>
                      <span className="block font-semibold">Référence préflop utilisée</span>
                      {table} · {spot}. Fréquences arrondies au quart.{' '}
                      {ref.source === 'builtin' ? 'Range approximative fournie avec l’application, pas une sortie de solver.' : 'Range que vous avez importée.'}
                    </span>
                    <span>
                      <span className="block font-semibold">Différences avec votre main</span>
                      {discrepancies.length ? (
                        discrepancies.map((text) => (
                          <span key={text} className="block">
                            • {text}
                          </span>
                        ))
                      ) : (
                        'Aucune différence notable avec les paramètres de votre main.'
                      )}
                    </span>
                  </span>
                }
              />
            </h2>
            <span className={cn('rounded px-1.5 py-0.5 text-caption font-medium', quality === 'EXACT' ? 'bg-primary/15 text-primary' : 'bg-warning/15 text-warning')}>
              {quality === 'EXACT' ? 'Référence exacte' : `Spot proche (${discrepancies.length} écart${discrepancies.length > 1 ? 's' : ''})`}
            </span>
            {status === 'modified' && <span className="rounded bg-fill-tertiary px-1.5 py-0.5 text-caption font-medium text-muted-foreground">Ajustée manuellement</span>}
          </div>
          <p className="mt-0.5 truncate text-caption text-muted-foreground" title={`${table} · ${spot}`}>
            {table} · {spot}
          </p>
        </div>
        {status === 'applied' ? (
          <Button variant="gray" size="sm" disabled>
            <Check />
            Appliquée
          </Button>
        ) : (
          <Button variant={status === 'modified' ? 'gray' : 'prominent'} size="sm" onClick={onApply}>
            {status === 'modified' ? 'Réinitialiser sur GTO' : 'Appliquer'}
          </Button>
        )}
      </div>
      {(ref.branches.length > 1 || keepsAll) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {ref.branches.length > 1 &&
            choices.map((choice) => (
              <button
                key={choice.value}
                type="button"
                aria-pressed={branch === choice.value}
                onClick={() => onBranch(choice.value)}
                className={cn(
                  'rounded-md border px-2 py-1 text-caption font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                  branch === choice.value ? 'border-primary/50 bg-primary/10 text-foreground' : 'border-separator-strong text-muted-foreground hover:bg-fill-quaternary hover:text-foreground',
                )}
              >
                {choice.label}
                {/* After a first action, the frequencies only apply to the hands that got there. */}
                {matching.real.raises < 2 && <span className="ml-1 font-normal text-muted-foreground">{percent(choice.share)}</span>}
              </button>
            ))}
          {keepsAll && <p className="text-caption text-muted-foreground">Sans range appliquée, toutes ses mains arrivées ici sont gardées.</p>}
        </div>
      )}
    </Card>
  );
}

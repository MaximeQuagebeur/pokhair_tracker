import { ProfileDot } from '@/components/players/tag-pill';
import { Card } from '@/components/ui/card';
import type { FieldComparison } from '@/lib/poker/player-insights';
import type { PlayerTagEvaluation } from '@/lib/poker/player-tagging';
import { cn, formatNumber } from '@/lib/utils';

/** Readings of a player shown in the side panel. */

function FieldMarker({ comparison }: { comparison: FieldComparison }) {
  const direction =
    comparison.level === 'high' ? 'Plus haut que le field' : comparison.level === 'low' ? 'Plus bas que le field' : 'Dans le field';
  const markerTone =
    comparison.level === 'high'
      ? 'bg-orange-400'
      : comparison.level === 'low'
        ? 'bg-blue-400'
        : 'bg-foreground';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_52px_minmax(0,1.3fr)_74px] items-center gap-2 py-1.5">
      <div className="min-w-0">
        <div className="truncate text-footnote font-medium">{comparison.label}</div>
        <div className="text-caption text-muted-foreground">{comparison.sample}</div>
      </div>
      <span className="text-right font-mono text-footnote font-semibold tabular-nums">{formatNumber(comparison.value, 1, ' %')}</span>
      <div className="relative h-2 rounded-full bg-fill-tertiary" title={direction}>
        <span className="absolute inset-y-0 left-1/4 w-1/2 bg-fill-secondary" />
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-muted-foreground/60" />
        <span
          className={cn('absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm', markerTone)}
          style={{ left: `${Math.max(1, Math.min(99, comparison.percentile))}%` }}
        />
      </div>
      <span className="text-right text-caption text-muted-foreground">méd. {formatNumber(comparison.median, 1, ' %')}</span>
    </div>
  );
}

/** Where the player stands among the opponents met. */
export function FieldCard({ comparisons, players }: { comparisons: FieldComparison[]; players: number }) {
  return (
    <Card className="min-w-0 p-5 max-md:p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-headline">Écarts au field</h3>
        <span className="text-caption text-muted-foreground">{players.toLocaleString('fr-FR')} joueurs comparés</span>
      </div>
      {comparisons.length ? (
        <>
          <div className="divide-y">{comparisons.map((comparison) => <FieldMarker key={comparison.key} comparison={comparison} />)}</div>
          <p className="mt-3 text-caption text-muted-foreground">
            La barre situe le joueur dans ton pool ; la zone centrale représente les valeurs les plus courantes.
          </p>
        </>
      ) : (
        <p className="py-3 text-footnote text-muted-foreground">
          Pas assez de joueurs avec un échantillon exploitable pour comparer les statistiques.
        </p>
      )}
    </Card>
  );
}

function AdviceList({ title, items, tone }: { title: string; items: string[]; tone: 'positive' | 'warning' }) {
  return (
    <div>
      <h3 className={cn('label-caps', tone === 'positive' ? '!text-positive' : '!text-warning')}>{title}</h3>
      <ul className="mt-2 space-y-2 text-footnote leading-relaxed">
        {items.map((item) => (
          <li key={item} className={cn('border-l-2 pl-2.5', tone === 'positive' ? 'border-positive' : 'border-warning')}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

const CONFIDENCE_LABELS = { NONE: 'Échantillon insuffisant', PROVISIONAL: 'Profil provisoire', CONFIRMED: 'Profil confirmé' } as const;

/** Automatic profile, what led to it, and how to play against it. */
export function ProfileCard({ evaluation, excludedHands }: { evaluation: PlayerTagEvaluation; excludedHands: number }) {
  const { advice, autoConfidence, matchedRules, stats } = evaluation;
  const hands = (n: number) => `${n.toLocaleString('fr-FR')} main${n > 1 ? 's' : ''}`;
  return (
    <Card className="overflow-hidden">
      <div className="border-b px-5 py-4 max-md:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <ProfileDot evaluation={evaluation} />
          <span className="text-headline">{advice.profileName}</span>
          <span className={cn('rounded-md border px-2 py-1 text-caption text-muted-foreground', autoConfidence !== 'CONFIRMED' && 'border-dashed')}>
            {CONFIDENCE_LABELS[autoConfidence]}
          </span>
        </div>
        <p className="mt-2.5 text-footnote leading-relaxed">{advice.coreTendency}</p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Critères du profil">
          {matchedRules.map((rule) => (
            <li key={rule} className="rounded bg-fill-tertiary px-1.5 py-0.5 text-caption text-muted-foreground">
              {rule}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-caption text-tertiary">
          Calculé sur {hands(stats.handsNoHU)}
          {excludedHands > 0 && ` (${hands(excludedHands)} en heads-up exclue${excludedHands > 1 ? 's' : ''})`}
        </p>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-2 max-md:p-4">
        <AdviceList title="Exploits préflop" items={advice.preflopExploits} tone="positive" />
        <AdviceList title="Exploits postflop" items={advice.postflopExploits} tone="positive" />
        <div className={cn(!advice.dynamicStatAlerts.length && 'sm:col-span-2')}>
          <AdviceList title="Lignes à respecter" items={advice.linesToRespect} tone="warning" />
        </div>
        {advice.dynamicStatAlerts.length > 0 && <AdviceList title="Alertes statistiques" items={advice.dynamicStatAlerts} tone="warning" />}
      </div>
    </Card>
  );
}

'use client';

import { useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { NumberField } from '@/components/lab/number-field';
import { PROFILE_LOOKS } from '@/components/players/tag-pill';
import { Button } from '@/components/ui/button';
import { List, ListSection } from '@/components/ui/list';
import { toast } from '@/components/ui/toast';
import { defaultRule, PROFILE_RULES, ruleLimits, rulesOf, summarizeRules, type ProfileRules, type RuleLine } from '@/lib/poker/profile-rules';
import { cn } from '@/lib/utils';
import { useProfileRulesStore } from '@/stores/useProfileRulesStore';

/** Conditions of the automatic profiles, each threshold being editable. */
export function ProfileRulesSection() {
  const overrides = useProfileRulesStore((s) => s.overrides);
  const resetRules = useProfileRulesStore((s) => s.resetRules);
  const changed = Object.keys(overrides).length > 0;
  return (
    <ListSection
      title="Profils automatiques des joueurs"
      action={
        <Button
          variant="gray"
          size="sm"
          onClick={() => {
            resetRules();
            toast('Conditions par défaut rétablies');
          }}
          disabled={!changed}
          title={changed ? undefined : 'Les conditions par défaut sont déjà utilisées'}
        >
          <RotateCcw />
          Remettre par défaut
        </Button>
      }
      footer={
        <>
          Les profils sont testés dans cet ordre et le premier qui correspond est retenu. « Normalisé » : ramené à une table de 6 (−10 points à 3 joueurs, −5 à 4, +4 au-delà de 7
          environ). AF : mises et relances postflop divisées par les calls. Le 3-bet et le fold au c-bet ne comptent qu’à partir de 8 occasions, et les mains en tête-à-tête sont ignorées.
        </>
      }
    >
      <List>
        {PROFILE_RULES.map((rules) => (
          <ProfileRow key={rules.profile} rules={rules} />
        ))}
      </List>
    </ListSection>
  );
}

function ProfileRow({ rules }: { rules: ProfileRules }) {
  const [open, setOpen] = useState(false);
  const overrides = useProfileRulesStore((s) => s.overrides);
  const resetRules = useProfileRulesStore((s) => s.resetRules);
  const keys = rulesOf(rules);
  const changed = keys.some((key) => overrides[key] !== undefined);
  const { name, color } = PROFILE_LOOKS[rules.profile];
  const panelId = `rules-${rules.profile}`;
  return (
    <li className="border-b last:border-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-fill-quaternary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-primary/40"
      >
        <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-body">
            {name}
            {changed && <span className="rounded bg-primary/15 px-1.5 py-0.5 text-caption font-medium text-primary">Modifié</span>}
          </span>
          {!open && <span className="mt-0.5 block truncate text-footnote text-muted-foreground">{summarizeRules(rules, overrides)}</span>}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-tertiary transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={panelId} className="flex flex-col gap-3 pb-3.5 pl-[42px] pr-4 text-footnote">
          {rules.groups.map(({ intro, lines }, i) => (
            <div key={i}>
              <Line line={intro} className="text-muted-foreground" />
              {lines.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1 border-l-2 pl-3">
                  {lines.map((line, j) => (
                    <li key={j}>
                      <Line line={line} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {changed && (
            <Button variant="gray" size="sm" className="self-start" onClick={() => resetRules(keys)}>
              <RotateCcw />
              Remettre ce profil par défaut
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** A condition read as a sentence, its thresholds being fields. */
function Line({ line, className }: { line: RuleLine; className?: string }) {
  const overrides = useProfileRulesStore((s) => s.overrides);
  const setRule = useProfileRulesStore((s) => s.setRule);
  const label = (index: number) => line.slice(0, index).filter((part) => typeof part === 'string').join(' ');
  return (
    <div className={cn('flex min-h-7 flex-wrap items-center gap-x-1.5 gap-y-1', className)}>
      {line.map((part, i) => {
        if (typeof part === 'string') return <span key={i}>{part}</span>;
        const { key } = part;
        const { min, max, decimals, suffix } = ruleLimits(key);
        const initial = defaultRule(key);
        const changed = overrides[key] !== undefined;
        return (
          <span key={key} title={`Par défaut : ${initial.toLocaleString('fr-FR')}${suffix ? ` ${suffix}` : ''}`} className={cn('inline-flex rounded-md', changed && 'ring-1 ring-primary')}>
            <NumberField
              value={overrides[key] ?? initial}
              label={label(i)}
              min={min}
              max={max}
              decimals={decimals}
              suffix={suffix}
              onCommit={(value) => value !== null && setRule(key, value)}
              className={suffix ? 'w-[72px]' : 'w-14'}
            />
          </span>
        );
      })}
    </div>
  );
}

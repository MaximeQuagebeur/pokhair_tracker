import { FloatingTip } from '@/components/ui/tooltip';
import { describePreflopActions, PREFLOP_ACTIONS, type PreflopAction } from '@/lib/poker/preflop';

function Legend({ actions }: { actions: readonly PreflopAction[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {actions.map((a) => (
        <li key={a.letter} className="flex items-start gap-2">
          <span className="mt-px inline-flex size-4 shrink-0 items-center justify-center rounded bg-fill-tertiary font-mono text-[10px] font-bold">
            {a.letter}
          </span>
          <span>
            <span className="font-semibold">{a.name}</span> : {a.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Letters of the hero's preflop decisions; hovering them spells out each one. */
export function PreflopActions({ actions = '' }: { actions?: string }) {
  const steps = describePreflopActions(actions);
  if (!steps.length) {
    return (
      <FloatingTip content="Aucune action préflop de votre part : par exemple, tout le monde s'est couché devant votre grosse blinde.">
        <span className="cursor-help text-muted-foreground">—</span>
      </FloatingTip>
    );
  }
  const distinct = steps.filter((s, i) => steps.findIndex((o) => o.letter === s.letter) === i);
  return (
    <FloatingTip
      content={
        <div className="flex flex-col gap-2">
          <div className="font-semibold">{steps.map((s) => s.name).join(' → ')}</div>
          <Legend actions={distinct} />
        </div>
      }
    >
      <span className="cursor-help border-b border-dotted border-muted-foreground/60">{actions}</span>
    </FloatingTip>
  );
}

/** Column header with the legend of every letter. */
export function PreflopActionsHeader() {
  return (
    <FloatingTip
      content={
        <div className="flex flex-col gap-2">
          <div className="font-semibold">Vos décisions préflop, dans l&apos;ordre</div>
          <Legend actions={PREFLOP_ACTIONS} />
        </div>
      }
    >
      <span className="cursor-help border-b border-dotted border-muted-foreground/60">Action préflop</span>
    </FloatingTip>
  );
}

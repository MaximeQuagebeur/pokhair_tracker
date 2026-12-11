/** Meaning of the letters of `HandRecord.preflopActions` (the hero's preflop decisions, in order). */
export const PREFLOP_ACTIONS = [
  { letter: 'F', name: 'Fold', detail: 'vous vous couchez' },
  { letter: 'X', name: 'Check', detail: 'vous checkez (parole gratuite en grosse blinde)' },
  { letter: 'C', name: 'Call', detail: 'vous payez la mise ou la relance (limp compris)' },
  { letter: 'R', name: 'Raise', detail: 'vous relancez (open, 3-bet, 4-bet…)' },
] as const;

export type PreflopAction = (typeof PREFLOP_ACTIONS)[number];

/** One entry per decision of the sequence ("RC" → Raise, Call); unknown letters are ignored. */
export function describePreflopActions(actions: string): PreflopAction[] {
  return [...actions].flatMap((letter) => PREFLOP_ACTIONS.find((a) => a.letter === letter) ?? []);
}

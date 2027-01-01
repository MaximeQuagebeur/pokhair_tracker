import { classify, COMBOS, DRAWS, MADE_HANDS, NO_DRAW, sumWeights, type EquityResult, type LabJob, type LabResult, type Weights } from './engine';
import { roundBB, seatName, type Line, type LineNode } from './line';
import { actionsUntil, rangeAt, rangeOf, rivalsAt } from './state';
import { BOARD_SIZES, STREET_NAMES, type LabState, type Rake } from './types';

/** From a selected decision to the equity jobs to run, then from their results to a verdict. Amounts in bb. */

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export const formatBB = (x: number) => number.format(roundBB(x));
export const formatPercent = (x: number, digits = 1) =>
  `${(x * 100).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
export const signedBB = (x: number) => `${x < 0 ? '-' : '+'}${Math.abs(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function actionLabel(node: Pick<LineNode, 'kind' | 'cost' | 'to' | 'level' | 'allIn'>) {
  const text =
    node.kind === 'f'
      ? 'Fold'
      : node.kind === 'x'
        ? 'Check'
        : node.kind === 'c'
          ? `Call ${formatBB(node.cost)}`
          : `${node.level > 0 ? 'Raise' : 'Bet'} ${formatBB(node.to)}`;
  return node.allIn ? `${text} all-in` : text;
}

const ESTIMATE_REASONS = {
  answer: (villain: string) => `Estimation : la réponse de ${villain} n’est pas saisie`,
  folded: (villain: string) => `Estimation : ${villain} a foldé, on ne sait pas avec quoi il aurait payé`,
  raised: (villain: string) => `${villain} a relancé : ce verdict ne tient pas compte de la suite, qui dépend de votre réponse`,
};

interface BetContext {
  kind: 'bet';
  pot: number;
  /** Chips at risk, uncalled part excluded. */
  cost: number;
  toCall: number;
  raise: boolean;
  /** Part of the bet beyond the opponent's stack. */
  capped: number;
  multiway: boolean;
  /**
   * Postflop, the opponent's calling range is unknown (no answer yet, a fold or a raise): he is assumed to defend at the
   * minimum frequency. `strengthJob` ranks his hands.
   */
  estimate?: { reason: keyof typeof ESTIMATE_REASONS; range: Weights; strengthJob: number };
  /** Opponent's folding share, what he adds when he calls, and the equity job against what he calls with. */
  foldShare: number;
  callCost: number;
  /** The opponent folded to the bet. */
  won?: boolean;
  calledJob?: number;
}

type DecisionContext =
  | { kind: 'view' }
  | { kind: 'check'; pot: number; maxBet: number; range?: Weights; strengthJob?: number }
  | { kind: 'call'; pot: number; toCall: number; folded: boolean; short: boolean; sidePots: boolean }
  | BetContext;

export interface LabPlan {
  jobs: LabJob[];
  /** Opponents, in the order of the ranges. */
  opponents: number[];
  /** Hero decision being judged. */
  decision: LineNode | null;
  context: DecisionContext;
  /** Hero's equity at his previous decision. */
  previousJob?: number;
  /** Job giving the hero's equity against each combo of the displayed range. */
  combosJob?: number;
}

/** A plan, or what is missing to compute anything. */
export type LabPlanning = { plan: LabPlan } | { hint: string; /** Opponent whose range is missing. */ seat?: number };

/**
 * The verdict is always about a decision of the hero: the selected one, else the one that answers the selected
 * action, else his last one on the street.
 */
function heroDecision(state: LabState, line: Line): LineNode | null {
  const mine = line.nodes[state.street].filter((n) => n.seat === state.heroSeat);
  return (state.node >= 0 ? mine.find((n) => n.index >= state.node) : undefined) ?? mine.at(-1) ?? null;
}

const previousDecision = (line: Line, decision: LineNode) =>
  line.nodes
    .flat()
    .filter((n) => n.seat === decision.seat && (n.street < decision.street || (n.street === decision.street && n.index < decision.index)))
    .at(-1) ?? null;

/** `displayed`: weights of the range on screen, when the hero's equity against each of its combos is needed. */
export function planEquity(state: LabState, line: Line, displayed: Weights | null): LabPlanning {
  const { street, heroSeat: hero } = state;
  const name = (seat: number) => seatName(seat, state.players);
  const cards = state.hero.filter((card): card is number => card !== null);
  if (cards.length < 2) return { hint: 'Choisissez vos deux cartes pour lancer le calcul.' };

  if (!state.seatChosen) return { hint: 'Choisissez votre position dans le déroulé.' };

  const nodes = line.nodes[street];
  const decision = heroDecision(state, line);
  const at = decision?.index ?? state.node;
  if (!decision && line.streets[street].folded[hero]) return { hint: `${name(hero)} a foldé : plus de décision à analyser ici.` };
  const selected = nodes[state.node];
  const remaining = selected
    ? selected.inHand.filter((seat) => !(seat === selected.seat && selected.kind === 'f'))
    : line.seats.filter((seat) => !line.streets[street].folded[seat]);
  const opponents = decision ? rivalsAt(state, line, decision) : remaining.filter((seat) => seat !== hero);
  if (!opponents.length) return { hint: 'Tous les adversaires ont foldé : la main est terminée.' };

  const ranges = opponents.map((seat) => rangeAt(state, line, seat, street, actionsUntil(line, seat, street, at)));
  const empty = ranges.findIndex((range) => !(sumWeights(range) > 0));
  if (empty >= 0) {
    return {
      seat: opponents[empty],
      hint: state.actions[0].length
        ? `La range de ${name(opponents[empty])} est vide : définissez les mains avec lesquelles il arrive ici pour obtenir votre équité.`
        : 'Commencez par le déroulé préflop, puis peignez la range des joueurs qui restent.',
    };
  }

  const board = state.board.slice(0, BOARD_SIZES[street]) as number[];
  const jobs: LabJob[] = [{ type: 'equity', hero: cards, board, ranges }];
  const addJob = (job: LabJob) => jobs.push(job) - 1;
  const plan: LabPlan = { jobs, opponents, decision, context: { kind: 'view' } };
  const [villain] = opponents;
  const headsUp = opponents.length === 1;

  if (decision) {
    const { kind, toCall, pot } = decision;
    if (kind === 'b') {
      const villainMax = roundBB(decision.bets[villain] + decision.stacks[villain]);
      const capped = headsUp ? roundBB(Math.max(0, decision.to - villainMax)) : 0;
      const context: BetContext = { kind: 'bet', pot, cost: roundBB(decision.cost - capped), toCall, raise: toCall > 0, capped, multiway: !headsUp, foldShare: 0, callCost: 0 };
      const answer = nodes.find((n) => n.index > decision.index && n.seat === villain);
      if (headsUp && answer?.kind === 'c') {
        const response = rangeOf(state, villain, street, answer.ordinal);
        const called = ranges[0].map((weight, id) => weight * response[id]);
        const calledWeight = sumWeights(called);
        context.foldShare = 1 - calledWeight / sumWeights(ranges[0]);
        context.callCost = answer.cost;
        if (calledWeight > 1e-6) context.calledJob = addJob({ type: 'equity', hero: cards, board, ranges: [called] });
      } else if (headsUp) {
        context.callCost = roundBB(decision.to - capped - decision.bets[villain]);
        if (answer?.kind === 'f') context.won = true;
        if (street > 0) {
          const reason = !answer ? 'answer' : answer.kind === 'f' ? 'folded' : 'raised';
          context.estimate = { reason, range: ranges[0], strengthJob: addJob({ type: 'strength', board, range: ranges[0] }) };
        }
      }
      plan.context = context;
    } else if (toCall > 0) {
      plan.context = {
        kind: 'call',
        pot: headsUp ? roundBB(pot - decision.excess) : pot,
        toCall,
        folded: kind === 'f',
        short: decision.excess > 0,
        sidePots: decision.excess > 0 && !headsUp,
      };
    } else {
      plan.context = { kind: 'check', pot, maxBet: headsUp ? Math.min(decision.stack, decision.stacks[villain]) : decision.stack };
      if (street > 0 && headsUp && kind === 'x') {
        plan.context.range = ranges[0];
        plan.context.strengthJob = addJob({ type: 'strength', board, range: ranges[0] });
      }
    }
  }
  const before = decision && previousDecision(line, decision);
  if (before) {
    const rivals = rivalsAt(state, line, before);
    const past = rivals.map((seat) => rangeAt(state, line, seat, before.street, actionsUntil(line, seat, before.street, before.index)));
    if (past.length && past.every((range) => sumWeights(range) > 0)) {
      // Only shown as a rounded difference: a lighter computation is enough.
      plan.previousJob = addJob({
        type: 'equity',
        hero: cards,
        board: state.board.slice(0, BOARD_SIZES[before.street]) as number[],
        ranges: past,
        samples: 200_000,
        budget: 2e7,
      });
    }
  }
  if (displayed && sumWeights(displayed) > 0) {
    plan.combosJob = addJob({ type: 'combos', hero: cards, board, range: displayed });
  }
  return { plan };
}

export type VerdictTone = 'good' | 'even' | 'bad';

export interface Verdict {
  tone: VerdictTone;
  title: string;
  /** EV in bb, with what it is the EV of. */
  ev: number;
  evLabel: string;
  summary: string;
  /** How the EV is made up (or, for a check, the bets it is compared to). */
  parts: [label: string, ev: number][];
  rows: [label: string, value: string][];
  notes: string[];
}

export interface LabReading {
  title: string;
  equity: number;
  tie: number;
  /** Change since the hero's previous decision. */
  change: number | null;
  opponents: { seat: number; name: string; equity: number }[];
  /** Equity when the bet is called. */
  called: number | null;
  /** What the hero holds on this board. */
  holding: string | null;
  /** How the equity was computed. */
  method: string;
  verdict: Verdict | null;
  /** Why there is no verdict. */
  hint: string | null;
}

export function rakeOn(pot: number, { percent, cap }: Rake) {
  const rake = (pot * percent) / 100;
  return cap !== null && rake > cap ? cap : rake;
}

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Bets tried against a check, as a share of the pot. */
const TRIED_BETS: [number, string][] = [
  [1 / 3, '⅓ pot'],
  [2 / 3, '⅔ pot'],
  [1, 'pot'],
];

/** Top of a range by strength, kept up to a share of its weight, and the hero's equity against it. */
function topOfRange(range: Weights, strength: Float32Array, equities: Float32Array) {
  const ids = Array.from({ length: COMBOS }, (_, id) => id)
    .filter((id) => range[id] > 0 && !Number.isNaN(equities[id]))
    .sort((a, b) => strength[b] - strength[a]);
  const total = ids.reduce((sum, id) => sum + range[id], 0);
  return (share: number) => {
    let kept = 0;
    let won = 0;
    for (const id of ids) {
      const weight = Math.min(range[id], share * total - kept);
      if (weight <= 1e-9) break;
      kept += weight;
      won += weight * equities[id];
    }
    return kept ? won / kept : 0;
  };
}

function judgeCheck(
  context: Extract<DecisionContext, { kind: 'check' }>,
  base: EquityResult,
  results: LabResult[],
  state: LabState,
  realized: number,
  realization: number,
  villain: string,
): Verdict | string {
  const { pot, range, maxBet } = context;
  const checkEV = realized * (pot - rakeOn(pot, state.rake));
  const ranked = context.strengthJob === undefined ? null : results[context.strengthJob];
  const against = base.combos;
  if (!range || !against || ranked?.type !== 'strength') {
    return `En allant à l’abattage sans mise, votre part du pot vaut ${formatBB(checkEV)} bb. La comparaison avec une mise est calculée à partir du flop, en tête-à-tête.`;
  }
  // Facing a bet that never happened, the opponent is assumed to continue with the top of his range at the minimum
  // defense frequency, and to fold the rest.
  const equityAgainstTop = topOfRange(range, ranked.strength, against);
  const tried = new Map<number, { bet: number; label: string; folds: number; equity: number; ev: number; gain: number; margin: number }>();
  for (const [share, label] of TRIED_BETS) {
    const bet = Math.min(Math.round(pot * share * 10) / 10, maxBet);
    if (!(bet > 0) || tried.has(bet)) continue;
    const defense = pot / (pot + bet);
    const equity = Math.min(1, equityAgainstTop(defense) * realization);
    const final = pot + 2 * bet;
    const called = equity * (final - rakeOn(final, state.rake)) - bet;
    const ev = (1 - defense) * (pot - rakeOn(pot, state.rake)) + defense * called;
    tried.set(bet, { bet, label, folds: 1 - defense, equity, ev, gain: ev - checkEV, margin: 0.02 * (pot + bet) });
  }
  const bets = [...tried.values()];
  if (!bets.length) return `Plus aucune mise possible, un joueur est à tapis. Part du pot à l’abattage : ${formatBB(checkEV)} bb.`;
  const best = bets.reduce((a, b) => (b.gain > a.gain ? b : a));
  const missed = best.gain > best.margin;
  const clear = bets.every((b) => b.gain < -b.margin);
  return {
    tone: missed ? 'bad' : clear ? 'good' : 'even',
    title: missed ? 'Mise manquée' : clear ? 'Bon check' : 'Check ou mise : équivalent',
    ev: checkEV,
    evLabel: 'EV du check',
    summary: missed
      ? `Un bet ${formatBB(best.bet)} aurait rapporté ${formatBB(best.gain)} bb de plus, si ${villain} défend à la fréquence minimale.`
      : clear
        ? 'Aucune des mises testées ne fait mieux que le check.'
        : `Check et mise se valent à ${formatBB(Math.abs(best.gain))} bb près.`,
    parts: bets.map((b): [string, number] => [`Bet ${formatBB(b.bet)} (${b.label})`, b.ev]),
    rows: [
      ['Votre équité réalisée', formatPercent(realized)],
      ...bets.map((b): [string, string] => [
        `Bet ${formatBB(b.bet)} : part qui folde · équité si payé`,
        `${formatPercent(b.folds)} · ${formatPercent(b.equity)}`,
      ]),
    ],
    notes: [
      `Hypothèse : face à la mise, ${villain} continue avec le haut de sa range à la fréquence minimale de défense et folde le reste, sans relancer. Pour une réponse précise, remplacez le check par la mise et réglez sa range de call.`,
      `Le check est évalué comme si la main allait à l’abattage sans mise : si ${villain} peut encore miser derrière vous, sa valeur réelle diffère.`,
    ],
  };
}

function judgeCall(
  { pot, toCall, folded, short, sidePots }: Extract<DecisionContext, { kind: 'call' }>,
  base: EquityResult,
  rakeRule: Rake,
  realized: number,
  opponents: number,
): Verdict {
  const final = pot + toCall;
  const rake = rakeOn(final, rakeRule);
  const net = final - rake;
  const required = toCall / net;
  const ev = realized * net - toCall;
  const gap = realized - required;
  const margin = Math.max(0.02, 1.96 * base.error);
  const clear = Math.abs(gap) > margin;
  const calls = gap > 0;
  const notes: string[] = [];
  if (short && !sidePots) notes.push('Vous payez à tapis pour moins que la mise : la part non suivie revient à l’adversaire et n’est pas comptée.');
  if (sidePots) notes.push('Tapis inégaux à plusieurs joueurs : les pots annexes ne sont pas gérés, cette EV est approximative.');
  if (opponents > 1) {
    notes.push(`EV calculée sur votre part d’équité contre les ${opponents} adversaires en jeu, sans tenir compte des joueurs qui doivent encore parler.`);
  }
  return {
    tone: !clear ? 'even' : calls !== folded ? 'good' : 'bad',
    title: folded ? (!clear ? 'Fold serré' : calls ? 'Call manqué' : 'Bon fold') : !clear ? 'Call marginal' : calls ? 'Bon call' : 'Mauvais call',
    ev,
    evLabel: 'EV du call',
    summary: `Il faut ${formatPercent(required)} d’équité pour payer ${formatBB(toCall)} dans un pot de ${formatBB(pot)} : vous avez ${formatPercent(realized)}.`,
    parts: [
      [`Part du pot gagnée (${formatPercent(realized)} × ${formatBB(net)})`, realized * net],
      ['Mise à payer', -toCall],
    ],
    rows: [
      ['EV si vous passez', '0 bb'],
      ['Pot avant votre action', `${formatBB(pot)} bb`],
      ['Rake sur le pot final', `${formatBB(rake)} bb`],
      ['Équité requise, cotes brutes', formatPercent(toCall / final)],
      ['Équité requise avec rake', formatPercent(required)],
      ['Votre équité réalisée', formatPercent(realized)],
    ],
    notes,
  };
}

function judgeBet(
  context: BetContext,
  foldShare: number,
  calledEquity: number | null,
  state: LabState,
  realized: number,
  villain: string,
): Verdict | string {
  const { pot, cost, raise, toCall, callCost, estimate } = context;
  const { street, rake: rakeRule } = state;
  const word = raise ? 'relance' : 'mise';
  if (context.multiway) return `Le verdict d’une ${word} n’est calculé qu’en tête-à-tête. L’équité reste valable contre les ranges à ce stade.`;
  if (context.won && !estimate) return `${villain} a foldé : vous remportez le pot de ${formatBB(pot)} bb.`;
  if (context.calledJob === undefined && context.foldShare === 0 && !estimate) {
    return `Ajoutez la réponse de ${villain} dans le déroulé, puis réglez sa range : la part qui folde et votre équité une fois payé donnent l’EV de la ${word}.`;
  }

  const folds = Math.min(1, Math.max(0, foldShare));
  const final = pot + cost + callCost;
  const rake = rakeOn(final, rakeRule);
  // No flop, no drop.
  const foldWin = pot - (street > 0 ? rakeOn(pot, rakeRule) : 0);
  const calledEV = calledEquity === null ? 0 : calledEquity * (final - rake) - cost;
  const ev = folds * foldWin + (1 - folds) * calledEV;
  const callEV = realized * (pot + toCall - rakeOn(pot + toCall, rakeRule)) - toCall;
  const other = raise
    ? callEV > 0
      ? { ev: callEV, label: 'payer' }
      : { ev: 0, label: 'passer' }
    : { ev: realized * (pot - rakeOn(pot, rakeRule)), label: 'checker' };
  const defense = foldWin / (foldWin + cost);
  const gain = ev - other.ev;
  const margin = 0.02 * (pot + cost);
  const nature = calledEquity === null ? null : calledEquity >= 0.5 ? 'value' : street < 3 && calledEquity >= 0.2 ? 'semi' : 'bluff';

  let tone: VerdictTone = 'even';
  let title = nature === 'value' ? 'Value fine' : `${capitalize(word)} marginale`;
  if (gain > margin) {
    tone = 'good';
    title =
      nature === 'value'
        ? calledEquity! >= 0.6
          ? `Forte ${word} de value`
          : `${capitalize(word)} de value`
        : nature === 'semi'
          ? 'Semi-bluff rentable'
          : nature === 'bluff'
            ? 'Bluff rentable'
            : `${capitalize(word)} rentable`;
  } else if (gain < -margin) {
    tone = ev > 0 ? 'even' : 'bad';
    title = ev > 0 ? `${capitalize(word)} gagnante, mais ${other.label} rapporte plus` : `Mauvaise ${word}`;
  }

  const notes: string[] = [];
  if (context.capped) {
    notes.push(`Votre ${word} dépasse le tapis de ${villain} : seule la part qu’il peut suivre est comptée (${formatBB(cost)} bb).`);
  }
  if (estimate) {
    notes.push(
      `${ESTIMATE_REASONS[estimate.reason](villain)}. Il est supposé payer avec le haut de sa range à la fréquence minimale de défense et folder le reste.`,
    );
  } else {
    notes.push(
      folds < 0.001
        ? `Aucune main n’est retirée de la réponse de ${villain} : l’EV est calculée comme s’il payait toujours. Sélectionnez sa réponse dans le déroulé et retirez les mains qui foldent.`
        : `Les mains de ${villain} retirées de sa range sur sa réponse foldent, les autres payent.`,
    );
  }
  return {
    tone,
    title,
    ev,
    evLabel: `EV de la ${word}`,
    summary: `${villain} folde ${formatPercent(folds)} (défense minimale ${formatPercent(defense)})${
      calledEquity === null ? '' : ` et vous avez ${formatPercent(calledEquity)} d’équité quand il paye`
    }.`,
    parts: [
      ['EV vs range de fold', folds * foldWin],
      ['EV vs range de call', (1 - folds) * calledEV],
    ],
    rows: [
      [`EV de l’alternative (${other.label})`, `${signedBB(other.ev)} bb`],
      [`Gain par rapport à ${other.label}`, `${signedBB(gain)} bb`],
      [`Pot avant votre ${word}`, `${formatBB(pot)} bb`],
      ['Ce que vous ajoutez', `${formatBB(cost)} bb (${formatPercent(cost / pot, 0)} du pot)`],
      [`Part de la range de ${villain} qui folde`, formatPercent(folds)],
      ['Folds nécessaires pour un bluff pur', formatPercent(1 - defense)],
      ['Votre équité une fois payé', calledEquity === null ? '—' : formatPercent(calledEquity)],
      [`Gain quand ${villain} folde`, `${signedBB(foldWin)} bb`],
      [`Résultat moyen quand ${villain} paye`, calledEquity === null ? '—' : `${signedBB(calledEV)} bb`],
      ['Rake sur le pot final', `${formatBB(rake)} bb`],
    ],
    notes,
  };
}

export function describeHolding(state: LabState): string | null {
  const [a, b] = state.hero;
  if (a === null || b === null || state.street === 0) return null;
  const { made, detail, draw } = classify(a, b, state.board.slice(0, BOARD_SIZES[state.street]) as number[]);
  const lower = (text: string) => text[0].toLowerCase() + text.slice(1);
  return [MADE_HANDS[made], detail && lower(detail), draw !== null && draw < NO_DRAW ? lower(DRAWS[draw]) : null].filter(Boolean).join(', ');
}

/** Rake, realization and seat names come from the current state: changing them does not need a new computation. */
export function readEquity(state: LabState, plan: LabPlan, results: LabResult[]): LabReading | { hint: string } {
  const base = results[0];
  if (base.type !== 'equity') return { hint: `Calcul impossible : ${base.type === 'error' ? base.message : 'résultat inattendu'}.` };
  const { street } = state;
  const { decision, context } = plan;
  const name = (seat: number) => seatName(seat, state.players);
  // Nothing is left to realize on the river.
  const realization = street === 3 ? 1 : state.realization[street] / 100;
  const realized = Math.min(1, base.players[0].equity * realization);
  const called = context.kind === 'bet' && context.calledJob !== undefined ? results[context.calledJob] : null;
  let calledEquity = called?.type === 'equity' ? called.players[0].equity : null;
  let foldShare = context.kind === 'bet' ? context.foldShare : 0;
  if (context.kind === 'bet' && context.estimate) {
    const ranked = results[context.estimate.strengthJob];
    const defense = context.pot / (context.pot + context.cost);
    foldShare = 1 - defense;
    if (ranked.type === 'strength' && base.combos) calledEquity = topOfRange(context.estimate.range, ranked.strength, base.combos)(defense);
  }
  const previous = plan.previousJob === undefined ? null : results[plan.previousJob];
  const villain = name(plan.opponents[0]);

  const outcome =
    context.kind === 'view'
      ? `Ajoutez les actions de ${name(state.heroSeat)} dans le déroulé pour obtenir le verdict et l’EV de ses décisions.`
      : context.kind === 'check'
        ? judgeCheck(context, base, results, state, realized, realization, villain)
        : context.kind === 'call'
          ? judgeCall(context, base, state.rake, realized, plan.opponents.length)
          : judgeBet(context, foldShare, calledEquity === null ? null : Math.min(1, calledEquity * realization), state, realized, villain);
  if (typeof outcome !== 'string' && street < 3) {
    outcome.notes.push('Ces EV supposent un abattage sans mise sur les streets suivantes : baissez la réalisation d’équité hors de position ou sur un tirage.');
  }
  return {
    title: decision ? `${STREET_NAMES[street]} · ${name(decision.seat)} ${actionLabel(decision).toLowerCase()}` : STREET_NAMES[street],
    equity: base.players[0].equity,
    tie: base.tie,
    change: previous?.type === 'equity' ? base.players[0].equity - previous.players[0].equity : null,
    opponents: plan.opponents.map((seat, i) => ({ seat, name: name(seat), equity: base.players[i + 1].equity })),
    called: calledEquity,
    holding: describeHolding(state),
    method: base.exact
      ? `Calcul exact · ${base.count.toLocaleString('fr-FR')} confrontations`
      : `Simulation · ${base.count.toLocaleString('fr-FR')} tirages · ± ${formatPercent(1.96 * base.error, 2)}`,
    verdict: typeof outcome === 'string' ? null : outcome,
    hint: typeof outcome === 'string' ? outcome : null,
  };
}

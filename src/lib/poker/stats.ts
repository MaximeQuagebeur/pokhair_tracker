import type { HandRecord, TournamentRecord } from './types';

export type Unit = 'eur' | 'bb';

export interface DashboardStats {
  hands: number;
  cashHands: number;
  /** € : cash net + tournament results. */
  net: number;
  /** Cash only (tournament chips are not money). */
  netBB: number;
  /** Same as `net` and `netBB`, with the all-ins at their expected value. */
  ev: number;
  evBB: number;
  /** Cash bb/100. */
  winrate: number | null;
  evWinrate: number | null;
  tournaments: number;
  tournamentNet: number;
  /** % of total buy-ins (null when only freerolls). */
  roi: number | null;
  itm: number | null;
  vpip: number;
  pfr: number;
  threeBet: number | null;
  foldToThreeBet: number | null;
  foldToCbet: number | null;
  af: number | null;
  wtsd: number | null;
  wsd: number | null;
  /** Hero's share of the rake on cash hands, in € and in bb. */
  rake: number;
  rakeBB: number;
  rakePer100: number | null;
}

const pct = (num: number, den: number) => (den > 0 ? (num / den) * 100 : null);

/** Tournament hand amounts are chips: € results come from summary files instead. */
export const isCashHand = (h: HandRecord) => h.gameType === 'cash';
export const tournamentProfit = (t: TournamentRecord) => t.net;

export function computeStats(hands: HandRecord[], tournaments: TournamentRecord[] = []): DashboardStats {
  let cashHands = 0;
  let cashNet = 0;
  let netBB = 0;
  let evBB = 0;
  let cashEv = 0;
  let vpip = 0;
  let pfr = 0;
  let threeBet = 0;
  let threeBetOpp = 0;
  let aggressive = 0;
  let calls = 0;
  let sawFlop = 0;
  let showdowns = 0;
  let wonSd = 0;
  let threeBetFaced = 0;
  let foldToThreeBet = 0;
  let cbetFaced = 0;
  let foldToCbet = 0;
  let rake = 0;
  let rakeBB = 0;

  for (const h of hands) {
    if (isCashHand(h)) {
      cashHands++;
      cashNet += h.net;
      cashEv += h.allInEv;
      // Records synced from an older parser may lack the field.
      rake += h.heroRake ?? 0;
      if (h.bigBlind > 0) {
        netBB += h.net / h.bigBlind;
        evBB += h.allInEv / h.bigBlind;
        rakeBB += (h.heroRake ?? 0) / h.bigBlind;
      }
    }
    if (h.threeBetFaced) {
      threeBetFaced++;
      if (h.foldToThreeBet) foldToThreeBet++;
    }
    if (h.cbetFaced) {
      cbetFaced++;
      if (h.foldToCbet) foldToCbet++;
    }
    if (h.vpip) vpip++;
    if (h.pfr) pfr++;
    if (h.threeBetOpportunity) threeBetOpp++;
    if (h.threeBet) threeBet++;
    aggressive += h.postflopBets + h.postflopRaises;
    calls += h.postflopCalls;
    if (h.sawFlop) sawFlop++;
    if (h.showdown) showdowns++;
    if (h.wonAtShowdown) wonSd++;
  }

  const finished = tournaments.filter((t) => t.finished);
  const tournamentNet = finished.reduce((acc, t) => acc + tournamentProfit(t), 0);
  const totalBuyIn = finished.reduce((acc, t) => acc + t.buyIn, 0);
  const n = hands.length;

  return {
    hands: n,
    cashHands,
    net: cashNet + tournamentNet,
    netBB,
    ev: cashEv + tournamentNet,
    evBB,
    winrate: cashHands ? netBB / (cashHands / 100) : null,
    evWinrate: cashHands ? evBB / (cashHands / 100) : null,
    tournaments: finished.length,
    tournamentNet,
    roi: pct(tournamentNet, totalBuyIn),
    itm: pct(finished.filter((t) => t.winnings > 0).length, finished.length),
    vpip: pct(vpip, n) ?? 0,
    pfr: pct(pfr, n) ?? 0,
    threeBet: pct(threeBet, threeBetOpp),
    foldToThreeBet: pct(foldToThreeBet, threeBetFaced),
    foldToCbet: pct(foldToCbet, cbetFaced),
    af: calls > 0 ? aggressive / calls : null,
    wtsd: pct(showdowns, sawFlop),
    wsd: pct(wonSd, showdowns),
    rake,
    rakeBB,
    rakePer100: cashHands ? rakeBB / (cashHands / 100) : null,
  };
}

export type CurveKey = 'net' | 'ev' | 'showdown' | 'nonShowdown' | 'rake';
export type CurveExtremes = Record<CurveKey, { min: number; max: number }>;

/** Lowest and highest value of each cumulative curve (origin excluded). */
export function curveExtremes(points: CurvePoint[]): CurveExtremes | null {
  if (points.length < 2) return null;
  const keys: CurveKey[] = ['net', 'ev', 'showdown', 'nonShowdown', 'rake'];
  const result = Object.fromEntries(keys.map((k) => [k, { min: Infinity, max: -Infinity }])) as CurveExtremes;
  for (let i = 1; i < points.length; i++) {
    for (const k of keys) {
      result[k].min = Math.min(result[k].min, points[i][k]);
      result[k].max = Math.max(result[k].max, points[i][k]);
    }
  }
  return result;
}

export interface CurvePoint {
  /** X axis: hand number, or tournament number for tournament-only views. */
  x: number;
  /** Epoch ms of the hand / tournament end reached at this point. */
  time: number;
  /** Hand reached at this point (hand curves only; the origin has none). */
  handId?: string;
  net: number;
  ev: number;
  showdown: number;
  nonShowdown: number;
  /** Hero's share of the rake, as a loss. */
  rake: number;
}

function downsample<T>(items: T[], maxPoints: number, toPoint: (item: T, i: number) => CurvePoint | null): CurvePoint[] {
  const points: CurvePoint[] = [{ x: 0, time: 0, net: 0, ev: 0, showdown: 0, nonShowdown: 0, rake: 0 }];
  const step = Math.max(1, Math.ceil(items.length / maxPoints));
  items.forEach((item, i) => {
    const point = toPoint(item, i);
    if (point && ((i + 1) % step === 0 || i === items.length - 1)) points.push(point);
  });
  points[0].time = points[1]?.time ?? 0;
  return points;
}

/**
 * Cumulative curves by hand. Cash hands drive every line; in € mode, each finished
 * tournament's result is added to Net Won / All-In EV at the moment it ended.
 */
export function buildCurves(
  hands: HandRecord[],
  tournaments: TournamentRecord[],
  unit: Unit,
  maxPoints = 1500,
): CurvePoint[] {
  const results = unit === 'eur' ? tournaments.filter((t) => t.finished).sort((a, b) => a.endTime - b.endTime) : [];
  let r = 0;
  let net = 0;
  let ev = 0;
  let sd = 0;
  let nsd = 0;
  let rake = 0;
  const addResultsUntil = (time: number) => {
    for (; r < results.length && results[r].endTime <= time; r++) {
      net += tournamentProfit(results[r]);
      ev += tournamentProfit(results[r]);
    }
  };

  const points = downsample(hands, maxPoints, (h, i) => {
    addResultsUntil(h.timestamp);
    if (isCashHand(h)) {
      const factor = unit === 'bb' ? 1 / (h.bigBlind || 1) : 1;
      net += h.net * factor;
      ev += h.allInEv * factor;
      rake -= (h.heroRake ?? 0) * factor;
      if (h.showdown) sd += h.net * factor;
      else nsd += h.net * factor;
    }
    return { x: i + 1, time: h.timestamp, handId: h.id, net, ev, showdown: sd, nonShowdown: nsd, rake };
  });

  const lastResult = results[results.length - 1];
  addResultsUntil(Infinity);
  const last = points[points.length - 1];
  if (last.net !== net) {
    points.push({
      x: hands.length,
      time: Math.max(last.time, lastResult?.endTime ?? 0),
      handId: hands[hands.length - 1]?.id,
      net,
      ev,
      showdown: sd,
      nonShowdown: nsd,
      rake,
    });
  }
  if (points.length > 1) points[0].time = Math.min(points[1].time, hands[0]?.timestamp ?? Infinity, results[0]?.endTime ?? Infinity);
  return points;
}

/** Cumulative € profit by tournament played (finished ones, chronological). */
export function buildTournamentCurve(tournaments: TournamentRecord[], maxPoints = 1500): CurvePoint[] {
  const finished = tournaments.filter((t) => t.finished).sort((a, b) => a.endTime - b.endTime);
  let net = 0;
  return downsample(finished, maxPoints, (t, i) => {
    net += tournamentProfit(t);
    return { x: i + 1, time: t.endTime, net, ev: net, showdown: 0, nonShowdown: 0, rake: 0 };
  });
}

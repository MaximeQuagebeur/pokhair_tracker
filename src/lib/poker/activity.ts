import type { HandRecord } from './types';

export interface ActivityDay {
  /** Local midnight. */
  time: number;
  hands: number;
  /** 0 = not played, 1..4 = quarter of the played days it belongs to, by volume. */
  level: number;
}

export interface ActivityCalendar {
  /** Oldest first; each week runs from Monday to Sunday, days to come are null. */
  weeks: (ActivityDay | null)[][];
  handsThisMonth: number;
  /** Days played in a row up to today, or up to yesterday when today is not played yet. */
  streak: number;
  activeDays: number;
}

const dayOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Hands played per day over the last weeks, the current one included. */
export function buildActivity(hands: HandRecord[], now = new Date(), weekCount = 26): ActivityCalendar {
  const counts = new Map<string, number>();
  for (const hand of hands) {
    const key = dayOf(new Date(hand.timestamp));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  // Built from calendar dates rather than by adding 24 h: days last 23 or 25 h when the clocks change.
  const handsOn = (offset: number) => counts.get(dayOf(new Date(y, m, d + offset))) ?? 0;
  const weekday = (now.getDay() + 6) % 7;
  const firstOffset = -weekday - 7 * (weekCount - 1);

  const volumes: number[] = [];
  for (let offset = firstOffset; offset <= 0; offset++) if (handsOn(offset)) volumes.push(handsOn(offset));
  volumes.sort((a, b) => a - b);
  const quarters = [0.25, 0.5, 0.75].map((q) => volumes[Math.ceil(q * volumes.length) - 1]);

  const weeks = Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, day): ActivityDay | null => {
      const offset = firstOffset + week * 7 + day;
      if (offset > 0) return null;
      const played = handsOn(offset);
      return { time: new Date(y, m, d + offset).getTime(), hands: played, level: played ? 1 + quarters.filter((q) => played > q).length : 0 };
    }),
  );

  let streak = 0;
  for (let offset = handsOn(0) ? 0 : -1; handsOn(offset); offset--) streak++;
  let handsThisMonth = 0;
  for (let day = 1; day <= d; day++) handsThisMonth += handsOn(day - d);
  return { weeks, handsThisMonth, streak, activeDays: volumes.length };
}

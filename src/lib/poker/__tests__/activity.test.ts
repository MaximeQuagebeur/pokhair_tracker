import { describe, expect, it } from 'vitest';
import { buildActivity } from '../activity';
import type { HandRecord } from '../types';

// Friday.
const NOW = new Date(2027, 0, 1, 15);
const played = (days: [date: Date, hands: number][]) =>
  days.flatMap(([date, hands]) => Array.from({ length: hands }, () => ({ timestamp: date.getTime() }) as HandRecord));

describe('buildActivity', () => {
  it('lays the days out in weeks starting on Monday', () => {
    const { weeks, activeDays } = buildActivity(played([[new Date(2026, 11, 28, 23, 59), 2]]), NOW, 2);
    expect(weeks.map((week) => week.map((day) => day && new Date(day.time).getDate()))).toEqual([
      [21, 22, 23, 24, 25, 26, 27],
      [28, 29, 30, 31, 1, null, null],
    ]);
    expect(weeks[1][0]).toMatchObject({ hands: 2, level: 1 });
    expect(activeDays).toBe(1);
  });

  it('ranks the days by volume', () => {
    const days = [10, 20, 30, 40].map((hands, i): [Date, number] => [new Date(2026, 11, 28 + i), hands]);
    expect(buildActivity(played(days), NOW, 1).weeks[0].map((day) => day?.level)).toEqual([1, 2, 3, 4, 0, undefined, undefined]);
  });

  it('keeps the streak alive until the end of the day', () => {
    const streak = (...days: number[]) => buildActivity(played(days.map((d) => [new Date(2026, 11, d), 1])), NOW).streak;
    expect(streak(29, 30, 31)).toBe(3);
    expect(streak(30, 31, 32)).toBe(3);
    expect(streak(28, 29, 30)).toBe(0);
  });

  it('counts the hands of the current month only', () => {
    expect(buildActivity(played([[new Date(2026, 11, 31), 5], [new Date(2027, 0, 1), 3]]), NOW).handsThisMonth).toBe(3);
  });
});

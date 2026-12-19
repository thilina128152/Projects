/** Daily productivity score from 0 to 100. */
export function productivityScore(i: { dueOrPlanned: number; completed: number; focusMinutes: number; overdue: number }): number {
  if (i.dueOrPlanned === 0 && i.completed === 0 && i.focusMinutes === 0) return 0;
  const completion = i.dueOrPlanned > 0 ? Math.min(i.completed / i.dueOrPlanned, 1) : i.completed > 0 ? 1 : 0;
  const focus = Math.min(i.focusMinutes / 90, 1);
  const hygiene = Math.max(0, 10 - i.overdue * 2);
  return Math.round(completion * 60 + focus * 30 + hygiene);
}

/** Consecutive days ending today (or yesterday, so a streak survives until the day is over). */
export function currentStreak(dayKeys: Iterable<string>, todayKey: string, prev: (k: string) => string): number {
  const set = new Set(dayKeys);
  let cursor = set.has(todayKey) ? todayKey : prev(todayKey);
  let n = 0;
  while (set.has(cursor)) {
    n++;
    cursor = prev(cursor);
  }
  return n;
}

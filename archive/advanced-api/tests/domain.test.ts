import { describe, it, expect } from 'vitest';
import { wouldCreateCycle } from '../src/services/dependencies.js';
import { estimationAccuracy } from '../src/services/estimation.js';
import { detectProcrastination, type PTask } from '../src/services/procrastination.js';
import { nextDueDate } from '../src/services/recurrence.js';
import { currentStreak, productivityScore } from '../src/services/scoring.js';
import { unlockedKeys } from '../src/services/achievements.js';
import { addDays } from '../src/lib/dates.js';

describe('dependencies', () => {
  const edges = [{ taskId: 'b', dependsOnId: 'a' }, { taskId: 'c', dependsOnId: 'b' }];
  it('rejects direct and transitive cycles', () => {
    expect(wouldCreateCycle(edges, 'a', 'a')).toBe(true);
    expect(wouldCreateCycle(edges, 'a', 'c')).toBe(true);
    expect(wouldCreateCycle(edges, 'a', 'b')).toBe(true);
  });
  it('allows valid links', () => {
    expect(wouldCreateCycle(edges, 'd', 'a')).toBe(false);
    expect(wouldCreateCycle(edges, 'c', 'a')).toBe(false);
  });
});

describe('estimation', () => {
  it('reports accuracy and bias', () => {
    const s = estimationAccuracy([{ estimate: 30, actual: 60 }, { estimate: 60, actual: 60 }]);
    expect(s.count).toBe(2);
    expect(s.bias).toBe('underestimate');
    expect(s.accuracyPercent).toBe(75);
  });
  it('handles no data', () => {
    expect(estimationAccuracy([]).accuracyPercent).toBeNull();
  });
});

describe('procrastination', () => {
  const task = (over: Partial<PTask>): PTask => ({ id: 'x', title: 'X', postponeCount: 0, estimateMinutes: 30, subtaskCount: 0, priority: 'MEDIUM', categoryName: null, overdue: false, ...over });
  it('flags repeatedly postponed tasks and suggests splitting big ones', () => {
    const r = detectProcrastination([task({ id: '1', postponeCount: 3, estimateMinutes: 120 }), task({ id: '2', postponeCount: 1 })], []);
    expect(r.flagged).toHaveLength(1);
    expect(r.flagged[0].suggestion).toContain('Break it into steps');
  });
  it('finds the weekday with the most postponements', () => {
    const monday = new Date('2026-12-07T10:00:00Z');
    const r = detectProcrastination([], [{ createdAt: monday }, { createdAt: monday }, { createdAt: monday }]);
    expect(r.mostPostponedWeekday).toBe(1);
  });
});

describe('recurrence', () => {
  it('keeps the local due time across daylight-saving changes', () => {
    expect(nextDueDate(new Date('2026-03-07T14:00:00Z'), 'DAILY', 1, 'America/New_York')?.toISOString()).toBe('2026-03-08T13:00:00.000Z');
    expect(nextDueDate(new Date('2026-10-31T13:00:00Z'), 'DAILY', 1, 'America/New_York')?.toISOString()).toBe('2026-11-01T14:00:00.000Z');
  });
  it('advances daily, weekly and monthly', () => {
    expect(nextDueDate(new Date('2026-12-08T00:00:00Z'), 'DAILY', 2)?.toISOString()).toBe('2026-12-10T00:00:00.000Z');
    expect(nextDueDate(new Date('2026-12-08T00:00:00Z'), 'WEEKLY', 1)?.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(nextDueDate(new Date('2026-01-31T00:00:00Z'), 'MONTHLY', 1)?.toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect(nextDueDate(new Date(), 'NONE')).toBeNull();
  });
});

describe('scoring and streaks', () => {
  it('scores a strong day highly and an idle day at zero', () => {
    expect(productivityScore({ dueOrPlanned: 4, completed: 4, focusMinutes: 90, overdue: 0 })).toBe(100);
    expect(productivityScore({ dueOrPlanned: 0, completed: 0, focusMinutes: 0, overdue: 0 })).toBe(0);
  });
  it('counts consecutive days and survives until the day ends', () => {
    const prev = (k: string) => addDays(k, -1);
    expect(currentStreak(['2026-12-08', '2026-12-07', '2026-12-06', '2026-12-03'], '2026-12-08', prev)).toBe(3);
    expect(currentStreak(['2026-12-07', '2026-12-06'], '2026-12-08', prev)).toBe(2);
    expect(currentStreak(['2026-12-05'], '2026-12-08', prev)).toBe(0);
  });
});

describe('achievements', () => {
  it('unlocks based on stats', () => {
    const keys = unlockedKeys({ completed: 10, streak: 3, focusMinutesTotal: 0, criticalDone: 0, accurateEstimates: 0, level: 1, dependencyChainsDone: 0 });
    expect(keys).toContain('ten_tasks');
    expect(keys).toContain('streak_3');
    expect(keys).not.toContain('focus_1h');
  });
});

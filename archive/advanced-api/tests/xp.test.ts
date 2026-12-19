import { describe, it, expect } from 'vitest';
import { calculateXp, levelFromXp, levelProgress, xpForLevel, type XpInput } from '../src/services/xp.js';

const input: XpInput = { priority: 'MEDIUM', estimateMinutes: 30, taskAgeMinutes: 120, hasDueDate: false, completedOnTime: true, trivialCompletedToday: 0 };

describe('calculateXp', () => {
  it('awards more for harder tasks', () => {
    const med = calculateXp(input).amount;
    const crit = calculateXp({ ...input, priority: 'CRITICAL' }).amount;
    expect(crit).toBeGreaterThan(med * 2);
  });

  it('gives a bonus for difficult long tasks', () => {
    expect(calculateXp({ ...input, estimateMinutes: 120 }).amount).toBeGreaterThan(calculateXp({ ...input, estimateMinutes: 30 }).amount + 5);
  });

  it('awards nothing for tasks completed right after creation', () => {
    expect(calculateXp({ ...input, taskAgeMinutes: 0.5 }).amount).toBe(0);
  });

  it('stops rewarding tiny tasks after the daily limit', () => {
    const tiny = { ...input, priority: 'LOW' as const, estimateMinutes: 2 };
    expect(calculateXp({ ...tiny, trivialCompletedToday: 2 }).amount).toBeGreaterThan(0);
    expect(calculateXp({ ...tiny, trivialCompletedToday: 3 }).amount).toBe(0);
  });

  it('adds an on-time bonus only when a due date exists', () => {
    const a = calculateXp({ ...input, hasDueDate: true, completedOnTime: true }).amount;
    const b = calculateXp({ ...input, hasDueDate: true, completedOnTime: false }).amount;
    expect(a - b).toBe(5);
  });
});

describe('levels', () => {
  it('maps xp to levels and back', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(99)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
    expect(levelFromXp(xpForLevel(6))).toBe(6);
    expect(levelProgress(150).progress).toBeGreaterThan(0);
    expect(levelProgress(150).progress).toBeLessThan(1);
  });
});

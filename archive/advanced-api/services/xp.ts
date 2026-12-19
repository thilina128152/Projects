import type { Priority } from './planner.js';

export interface XpInput {
  priority: Priority;
  estimateMinutes: number | null;
  /** Minutes between the task being created and completed. */
  taskAgeMinutes: number;
  hasDueDate: boolean;
  completedOnTime: boolean;
  /** Trivial (low priority, <= 5 min) tasks the user already completed today. */
  trivialCompletedToday: number;
}

export interface XpResult {
  amount: number;
  reasons: string[];
}

const BASE: Record<Priority, number> = { LOW: 5, MEDIUM: 10, HIGH: 20, CRITICAL: 35 };
export const TRIVIAL_DAILY_LIMIT = 3;
export const MIN_TASK_AGE_MINUTES = 2;

export function calculateXp(i: XpInput): XpResult {
  if (i.taskAgeMinutes < MIN_TASK_AGE_MINUTES) return { amount: 0, reasons: ['Created and completed instantly: no XP'] };

  const trivial = i.priority === 'LOW' && (i.estimateMinutes ?? 5) <= 5;
  if (trivial && i.trivialCompletedToday >= TRIVIAL_DAILY_LIMIT) {
    return { amount: 0, reasons: ['Daily limit of tiny tasks reached: no XP'] };
  }

  const reasons: string[] = [];
  let amount = BASE[i.priority];
  reasons.push(`${i.priority.toLowerCase()} priority: ${amount}`);

  if (i.estimateMinutes) {
    const effort = Math.min(Math.floor(i.estimateMinutes / 15), 8) * 2;
    if (effort > 0) {
      amount += effort;
      reasons.push(`effort: +${effort}`);
    }
  }
  const difficult = i.priority === 'HIGH' || i.priority === 'CRITICAL' || (i.estimateMinutes ?? 0) >= 90;
  if (difficult) {
    const bonus = Math.round(BASE[i.priority] * 0.5);
    amount += bonus;
    reasons.push(`difficult task bonus: +${bonus}`);
  }
  if (i.hasDueDate && i.completedOnTime) {
    amount += 5;
    reasons.push('on time: +5');
  }
  return { amount, reasons };
}

export const xpForLevel = (level: number) => 100 * (level - 1) ** 2;
export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;

export function levelProgress(xp: number) {
  const level = levelFromXp(xp);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, xp, levelStartXp: floor, nextLevelXp: next, progress: (xp - floor) / (next - floor) };
}

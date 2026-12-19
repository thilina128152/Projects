import { addDays } from '../lib/dates.js';

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type Energy = 'LOW' | 'MEDIUM' | 'HIGH';

export interface PlannerTask {
  id: string;
  title: string;
  priority: Priority;
  energy: Energy;
  dueKey: string | null;
  estimateMinutes: number | null;
  blocked: boolean;
  postponeCount: number;
  pinned: boolean;
  excluded: boolean;
}

export interface PlanItem {
  taskId: string;
  minutes: number;
  score: number;
  pinned: boolean;
  reasons: string[];
}

export interface Plan {
  scheduled: PlanItem[];
  deferred: PlanItem[];
  blocked: string[];
  totalMinutes: number;
  capacityMinutes: number;
  remainingMinutes: number;
  overbooked: boolean;
}

export const DEFAULT_ESTIMATE = 30;
const PRIORITY_WEIGHT: Record<Priority, number> = { LOW: 10, MEDIUM: 25, HIGH: 45, CRITICAL: 70 };
const ENERGY_RANK: Record<Energy, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 86_400_000);
}

export function scoreTask(task: PlannerTask, todayKey: string, energy?: Energy): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = PRIORITY_WEIGHT[task.priority];
  if (task.priority === 'CRITICAL' || task.priority === 'HIGH') reasons.push(`${task.priority.toLowerCase()} priority`);

  if (task.dueKey) {
    const d = daysBetween(todayKey, task.dueKey);
    if (d < 0) {
      score += 60 + Math.min(-d, 7) * 3;
      reasons.push(`overdue by ${-d} day${d === -1 ? '' : 's'}`);
    } else if (d === 0) {
      score += 40;
      reasons.push('due today');
    } else if (d === 1) {
      score += 25;
      reasons.push('due tomorrow');
    } else if (d <= 3) {
      score += 15;
      reasons.push(`due in ${d} days`);
    } else if (d <= 7) {
      score += 6;
    }
  }

  if (energy) {
    const gap = Math.abs(ENERGY_RANK[task.energy] - ENERGY_RANK[energy]);
    if (gap === 0) {
      score += 15;
      reasons.push('matches your energy');
    } else if (gap === 2) {
      score -= 15;
      reasons.push('needs a different energy level');
    }
  }

  if (task.postponeCount > 0) score += Math.min(task.postponeCount, 5) * 2;
  if ((task.estimateMinutes ?? DEFAULT_ESTIMATE) <= 15) {
    score += 4;
    reasons.push('quick win');
  }
  return { score, reasons };
}

/**
 * Builds a day plan. Pinned tasks are always scheduled (the user's override wins, and the plan is
 * flagged overbooked if they exceed capacity). Everything else is added by score until time runs out.
 */
export function planDay(input: { tasks: PlannerTask[]; capacityMinutes: number; todayKey: string; energy?: Energy }): Plan {
  const { tasks, capacityMinutes, todayKey, energy } = input;
  const blocked = tasks.filter((t) => t.blocked && !t.excluded).map((t) => t.id);
  const candidates = tasks
    .filter((t) => !t.blocked && !t.excluded)
    .map((t) => {
      const { score, reasons } = scoreTask(t, todayKey, energy);
      return { t, item: { taskId: t.id, minutes: t.estimateMinutes ?? DEFAULT_ESTIMATE, score, pinned: t.pinned, reasons } as PlanItem };
    })
    .sort((a, b) => b.item.score - a.item.score);

  const scheduled: PlanItem[] = [];
  const deferred: PlanItem[] = [];
  let total = 0;

  for (const { item } of candidates.filter((c) => c.item.pinned)) {
    item.reasons.unshift('pinned by you');
    scheduled.push(item);
    total += item.minutes;
  }
  for (const { item } of candidates.filter((c) => !c.item.pinned)) {
    if (total + item.minutes <= capacityMinutes) {
      scheduled.push(item);
      total += item.minutes;
    } else {
      deferred.push(item);
    }
  }

  return {
    scheduled,
    deferred,
    blocked,
    totalMinutes: total,
    capacityMinutes,
    remainingMinutes: Math.max(0, capacityMinutes - total),
    overbooked: total > capacityMinutes,
  };
}

export const tomorrowKey = (todayKey: string) => addDays(todayKey, 1);

import { describe, it, expect } from 'vitest';
import { planDay, scoreTask, type PlannerTask } from '../src/services/planner.js';

const base: PlannerTask = {
  id: 'a', title: 'A', priority: 'MEDIUM', energy: 'MEDIUM', dueKey: null,
  estimateMinutes: 60, blocked: false, postponeCount: 0, pinned: false, excluded: false,
};
const t = (over: Partial<PlannerTask>): PlannerTask => ({ ...base, ...over });
const TODAY = '2026-12-08';

describe('planDay', () => {
  it('orders overdue and critical work before low-priority work', () => {
    const plan = planDay({
      tasks: [t({ id: 'low', priority: 'LOW' }), t({ id: 'overdue', dueKey: '2026-12-05' }), t({ id: 'crit', priority: 'CRITICAL', dueKey: TODAY })],
      capacityMinutes: 480, todayKey: TODAY,
    });
    expect(plan.scheduled.map((s) => s.taskId)).toEqual(['crit', 'overdue', 'low']);
  });

  it('never schedules more than the available time', () => {
    const plan = planDay({
      tasks: [t({ id: '1' }), t({ id: '2' }), t({ id: '3' })],
      capacityMinutes: 150, todayKey: TODAY,
    });
    expect(plan.totalMinutes).toBe(120);
    expect(plan.deferred).toHaveLength(1);
    expect(plan.overbooked).toBe(false);
  });

  it('keeps blocked tasks out of the plan', () => {
    const plan = planDay({ tasks: [t({ id: 'b', blocked: true }), t({ id: 'ok' })], capacityMinutes: 480, todayKey: TODAY });
    expect(plan.scheduled.map((s) => s.taskId)).toEqual(['ok']);
    expect(plan.blocked).toEqual(['b']);
  });

  it('honours manual pins even past capacity and flags the overbooking', () => {
    const plan = planDay({
      tasks: [t({ id: 'pin', pinned: true, priority: 'LOW', estimateMinutes: 120 }), t({ id: 'crit', priority: 'CRITICAL', estimateMinutes: 60 })],
      capacityMinutes: 120, todayKey: TODAY,
    });
    expect(plan.scheduled.map((s) => s.taskId)).toEqual(['pin']);
    expect(plan.deferred.map((s) => s.taskId)).toEqual(['crit']);
    const over = planDay({ tasks: [t({ id: 'p1', pinned: true }), t({ id: 'p2', pinned: true })], capacityMinutes: 60, todayKey: TODAY });
    expect(over.overbooked).toBe(true);
  });

  it('drops excluded tasks entirely', () => {
    const plan = planDay({ tasks: [t({ id: 'x', excluded: true })], capacityMinutes: 480, todayKey: TODAY });
    expect(plan.scheduled).toHaveLength(0);
    expect(plan.deferred).toHaveLength(0);
  });

  it('prefers tasks that match the current energy', () => {
    const admin = t({ id: 'admin', energy: 'LOW', estimateMinutes: 10 });
    const deep = t({ id: 'deep', energy: 'HIGH', estimateMinutes: 90 });
    expect(scoreTask(admin, TODAY, 'LOW').score).toBeGreaterThan(scoreTask(deep, TODAY, 'LOW').score);
    expect(scoreTask(deep, TODAY, 'HIGH').score).toBeGreaterThan(scoreTask(admin, TODAY, 'HIGH').score);
  });
});

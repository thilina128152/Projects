import { prisma } from '../db.js';
import { dayKey } from '../lib/dates.js';
import { planDay, type Energy, type PlannerTask } from './planner.js';
import { serializeTask, taskInclude } from './serialize.js';

export async function buildPlan(userId: string, energyOverride?: Energy) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const todayKey = dayKey(new Date(), user.timezone);
  const tasks = await prisma.task.findMany({ where: { userId, status: { not: 'DONE' } }, include: taskInclude });

  const energy = energyOverride ?? (await prisma.energyLog.findFirst({ where: { userId, createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) } }, orderBy: { createdAt: 'desc' } }))?.level;

  const serialized = tasks.map(serializeTask);
  // A parent task is represented by its unfinished subtasks, so it is only planned once they are all done.
  const open = serialized.filter((t) => t.subtasks.every((s) => s.status === 'DONE'));
  const plannerTasks: PlannerTask[] = open.map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    energy: t.energy,
    dueKey: t.dueDate ? dayKey(t.dueDate, user.timezone) : null,
    estimateMinutes: t.estimateMinutes,
    blocked: t.blocked,
    postponeCount: t.postponeCount,
    pinned: t.plannedFor === todayKey,
    excluded: t.excludedFor === todayKey,
  }));

  const since = new Date(Date.now() - 48 * 3_600_000);
  const [completed, sessions] = await Promise.all([
    prisma.task.findMany({ where: { userId, status: 'DONE', completedAt: { gte: since } }, select: { id: true, completedAt: true, actualMinutes: true, estimateMinutes: true } }),
    prisma.focusSession.findMany({ where: { userId, startedAt: { gte: since } }, select: { taskId: true, startedAt: true, focusedSeconds: true } }),
  ]);
  const doneToday = completed.filter((t) => t.completedAt && dayKey(t.completedAt, user.timezone) === todayKey);
  const completedIds = new Set(doneToday.map((t) => t.id));
  const usedMinutes = doneToday.reduce((sum, t) => sum + (t.actualMinutes ?? t.estimateMinutes ?? 30), 0)
    + Math.round(sessions.filter((s) => dayKey(s.startedAt, user.timezone) === todayKey && (!s.taskId || !completedIds.has(s.taskId))).reduce((sum, s) => sum + s.focusedSeconds, 0) / 60);
  const availableMinutes = Math.max(0, user.dailyCapacityMinutes - usedMinutes);
  const plan = planDay({ tasks: plannerTasks, capacityMinutes: availableMinutes, todayKey, energy });
  const byId = new Map(serialized.map((t) => [t.id, t]));
  const hydrate = <T extends { taskId: string }>(items: T[]) => items.map((i) => ({ ...i, task: byId.get(i.taskId)! }));
  return {
    todayKey,
    energy: energy ?? null,
    plan: {
      ...plan,
      dailyCapacityMinutes: user.dailyCapacityMinutes,
      usedMinutes,
      scheduled: hydrate(plan.scheduled),
      deferred: hydrate(plan.deferred),
      blocked: plan.blocked.map((id) => byId.get(id)!).filter(Boolean),
      excluded: serialized.filter((t) => t.excludedFor === todayKey),
    },
  };
}

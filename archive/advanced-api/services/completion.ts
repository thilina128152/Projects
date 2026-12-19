import { HttpError, notFound } from '../lib/errors.js';
import { dayKey } from '../lib/dates.js';
import { calculateXp, levelFromXp } from './xp.js';
import { nextDueDate } from './recurrence.js';
import { syncAchievements } from './gamification.js';
import { serializeTask, taskInclude } from './serialize.js';
import { withUserLock } from './transaction.js';

export async function completeTask(userId: string, taskId: string, actualOverride?: number) {
  const result = await withUserLock(userId, async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const task = await tx.task.findFirst({ where: { id: taskId, userId }, include: taskInclude });
    if (!task) throw notFound('Task');
    if (task.status === 'DONE') throw new HttpError(409, 'Task is already complete', 'already_done');
    if (task.dependencies.some((d) => d.dependsOn.status !== 'DONE')) throw new HttpError(409, 'Finish the prerequisite tasks first', 'blocked');
    if (task.subtasks.some((s) => s.status !== 'DONE')) throw new HttpError(409, 'Finish the subtasks first', 'unfinished_subtasks');
    if (task.missionStep && (task.missionStep.evidence.trim().length < 20 || task.checklistItems.some((item) => !item.done))) {
      throw new HttpError(409, 'Complete the verification checklist and save your evidence in DevOps Missions first', 'mission_verification_required');
    }
    if (task.missionStep && await tx.missionStep.count({ where: { missionId: task.missionStep.missionId, position: { lt: task.missionStep.position }, task: { status: { not: 'DONE' } } } })) {
      throw new HttpError(409, 'Finish the earlier mission checkpoints first', 'blocked');
    }

    const now = new Date();
    const focus = await tx.focusSession.aggregate({ where: { taskId, userId }, _sum: { focusedSeconds: true } });
    const focusMin = Math.round((focus._sum.focusedSeconds ?? 0) / 60);
    const actual = actualOverride ?? task.actualMinutes ?? (focusMin > 0 ? focusMin : null);
    const today = dayKey(now, user.timezone);
    const doneToday = await tx.task.findMany({
      where: { userId, status: 'DONE', completedAt: { gte: new Date(now.getTime() - 48 * 3_600_000) } },
      select: { priority: true, estimateMinutes: true, completedAt: true },
    });
    const trivialToday = doneToday.filter((t) => t.completedAt && dayKey(t.completedAt, user.timezone) === today && t.priority === 'LOW' && (t.estimateMinutes ?? 5) <= 5).length;
    const previouslyCompleted = await tx.taskEvent.count({ where: { taskId, type: 'COMPLETED' } }) > 0;
    const previouslyRewarded = await tx.xpEvent.count({ where: { taskId, reason: 'task' } }) > 0;
    const xp = previouslyCompleted || previouslyRewarded
      ? { amount: 0, reasons: ['This task has already been completed: no additional XP'] }
      : calculateXp({ priority: task.priority, estimateMinutes: task.estimateMinutes,
        taskAgeMinutes: (now.getTime() - task.createdAt.getTime()) / 60_000,
        hasDueDate: !!task.dueDate, completedOnTime: !task.dueDate || today <= dayKey(task.dueDate, user.timezone), trivialCompletedToday: trivialToday });
    const nextDue = !previouslyCompleted && task.dueDate && task.recurrence !== 'NONE'
      ? nextDueDate(task.dueDate, task.recurrence, task.recurrenceEvery, user.timezone) : null;

    await tx.task.update({ where: { id: taskId }, data: { status: 'DONE', completedAt: now, actualMinutes: actual } });
    await tx.taskEvent.create({ data: { userId, taskId, type: 'COMPLETED' } });
    if (xp.amount > 0) {
      await tx.xpEvent.create({ data: { userId, taskId, amount: xp.amount, reason: 'task' } });
      await tx.user.update({ where: { id: userId }, data: { xp: { increment: xp.amount } } });
    }
    if (nextDue) {
      await tx.task.create({ data: {
        userId, projectId: task.projectId, categoryId: task.categoryId, parentId: task.parentId,
        title: task.title, description: task.description, priority: task.priority, energy: task.energy,
        estimateMinutes: task.estimateMinutes, recurrence: task.recurrence, recurrenceEvery: task.recurrenceEvery,
        dueDate: nextDue, position: task.position + 0.5,
        reminderAt: task.reminderAt && task.dueDate ? new Date(nextDue.getTime() - (task.dueDate.getTime() - task.reminderAt.getTime())) : null,
        tags: { connect: task.tags.map((t) => ({ id: t.id })) },
        checklistItems: { create: task.checklistItems.map((c) => ({ text: c.text, position: c.position })) },
        dependencies: { create: task.dependencies.map((d) => ({ dependsOnId: d.dependsOnId })) },
        events: { create: { userId, type: 'CREATED' } },
      } });
    }
    const updatedUser = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } });
    const updated = await tx.task.findUniqueOrThrow({ where: { id: taskId }, include: taskInclude });
    return { task: serializeTask(updated), xpAwarded: xp.amount, xpReasons: xp.reasons,
      leveledUp: levelFromXp(updatedUser.xp) > levelFromXp(user.xp), level: levelFromXp(updatedUser.xp),
      nextRecurringDue: nextDue, timezone: user.timezone };
  });
  const { timezone, ...response } = result;
  const newAchievements = await syncAchievements(userId, timezone).catch((error) => {
    console.error('Could not sync achievements after completion', error);
    return [];
  });
  return { ...response, newAchievements };
}

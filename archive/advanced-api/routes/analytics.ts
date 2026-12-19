import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { addDays, dayKey, lastNDays, weekdayOf } from '../lib/dates.js';
import { estimationAccuracy } from '../services/estimation.js';
import { detectProcrastination } from '../services/procrastination.js';
import { productivityScore } from '../services/scoring.js';

export const analyticsRouter = Router();
const RANGE_DAYS = { day: 1, week: 7, month: 30 } as const;

analyticsRouter.get('/', wrap(async (req, res) => {
  const { range } = z.object({ range: z.enum(['day', 'week', 'month']).default('week') }).parse(req.query);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const tz = user.timezone;
  const today = dayKey(new Date(), tz);
  const days = lastNDays(today, RANGE_DAYS[range]);
  const since = new Date(Date.now() - 100 * 86_400_000);

  const [tasks, sessions, postponeEvents] = await Promise.all([
    prisma.task.findMany({
      where: { userId: req.userId, OR: [{ status: { not: 'DONE' } }, { completedAt: { gte: since } }] },
      include: { category: { select: { name: true } }, _count: { select: { subtasks: true } } },
    }),
    prisma.focusSession.findMany({ where: { userId: req.userId, startedAt: { gte: since } } }),
    prisma.taskEvent.findMany({ where: { userId: req.userId, type: 'POSTPONED', createdAt: { gte: since } }, select: { createdAt: true } }),
  ]);

  const done = tasks.filter((t) => t.status === 'DONE' && t.completedAt);
  const open = tasks.filter((t) => t.status !== 'DONE');
  const doneKey = (t: (typeof done)[number]) => dayKey(t.completedAt!, tz);

  const series = days.map((day) => {
    const completed = done.filter((t) => doneKey(t) === day).length;
    const created = tasks.filter((t) => dayKey(t.createdAt, tz) === day).length;
    const focusMinutes = Math.round(sessions.filter((s) => dayKey(s.startedAt, tz) === day).reduce((a, s) => a + s.focusedSeconds, 0) / 60);
    const dueThatDay = tasks.filter((t) => t.dueDate && dayKey(t.dueDate, tz) === day).length;
    const overdueThen = open.filter((t) => t.dueDate && dayKey(t.dueDate, tz) < day).length;
    return { day, completed, created, focusMinutes, score: productivityScore({ dueOrPlanned: Math.max(dueThatDay, completed), completed, focusMinutes, overdue: day === today ? overdueThen : 0 }) };
  });

  const inRange = done.filter((t) => days.includes(doneKey(t)));
  const dueInRange = tasks.filter((t) => t.dueDate && days.includes(dayKey(t.dueDate, tz)));
  const completedDueInRange = dueInRange.filter((t) => t.status === 'DONE').length;
  const completionRate = dueInRange.length > 0 ? completedDueInRange / dueInRange.length : null;

  const weekdayTotals = Array<number>(7).fill(0);
  for (const t of done) weekdayTotals[weekdayOf(doneKey(t))]++;
  const best = Math.max(...weekdayTotals);

  const overdueNow = open.filter((t) => t.dueDate && dayKey(t.dueDate, tz) < today);
  const lateInRange = inRange.filter((t) => t.dueDate && dayKey(t.dueDate, tz) < doneKey(t)).length;

  const estimation = estimationAccuracy(
    done.filter((t) => t.estimateMinutes && t.actualMinutes).map((t) => ({ estimate: t.estimateMinutes!, actual: t.actualMinutes! })),
  );

  const procrastination = detectProcrastination(
    open.map((t) => ({
      id: t.id, title: t.title, postponeCount: t.postponeCount, estimateMinutes: t.estimateMinutes, subtaskCount: t._count.subtasks,
      priority: t.priority, categoryName: t.category?.name ?? null, overdue: !!t.dueDate && dayKey(t.dueDate, tz) < today,
    })),
    postponeEvents, tz,
  );

  res.json({
    range,
    series,
    totals: {
      completed: inRange.length,
      focusMinutes: series.reduce((a, s) => a + s.focusMinutes, 0),
      completionRate,
      averageScore: Math.round(series.reduce((a, s) => a + s.score, 0) / series.length),
    },
    overdue: {
      now: overdueNow.length,
      completedLate: lateInRange,
      completedOnTime: inRange.filter((t) => t.dueDate).length - lateInRange,
      oldest: overdueNow.sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime()).slice(0, 5).map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate })),
    },
    productiveDays: weekdayTotals.map((count, weekday) => ({ weekday, count, best: best > 0 && count === best })),
    estimation,
    procrastination,
    since: addDays(today, -99),
  });
}));

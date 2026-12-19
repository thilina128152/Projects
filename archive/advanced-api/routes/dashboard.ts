import { Router } from 'express';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { addDays, dayKey } from '../lib/dates.js';
import { buildPlan } from '../services/planData.js';
import { getStreak } from '../services/gamification.js';
import { productivityScore } from '../services/scoring.js';
import { levelProgress } from '../services/xp.js';
import { serializeTask, taskInclude } from '../services/serialize.js';

export const dashboardRouter = Router();

dashboardRouter.get('/', wrap(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const tz = user.timezone;
  const today = dayKey(new Date(), tz);
  const horizon = addDays(today, 7);
  const since = new Date(Date.now() - 48 * 3_600_000);

  const [open, doneRecent, sessions, streak, planData] = await Promise.all([
    prisma.task.findMany({ where: { userId: req.userId, status: { not: 'DONE' } }, include: taskInclude }),
    prisma.task.findMany({ where: { userId: req.userId, status: 'DONE', completedAt: { gte: since } }, select: { completedAt: true } }),
    prisma.focusSession.findMany({ where: { userId: req.userId, startedAt: { gte: since } }, select: { startedAt: true, focusedSeconds: true } }),
    getStreak(req.userId, tz),
    buildPlan(req.userId),
  ]);

  const doneToday = doneRecent.filter((t) => t.completedAt && dayKey(t.completedAt, tz) === today).length;
  const focusMinutes = Math.round(sessions.filter((s) => dayKey(s.startedAt, tz) === today).reduce((a, s) => a + s.focusedSeconds, 0) / 60);
  const keyOf = (t: { dueDate: Date | null }) => (t.dueDate ? dayKey(t.dueDate, tz) : null);

  const dueToday = open.filter((t) => keyOf(t) === today);
  const overdue = open.filter((t) => keyOf(t) && keyOf(t)! < today).sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  const upcoming = open.filter((t) => keyOf(t) && keyOf(t)! > today && keyOf(t)! <= horizon).sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  const plannedToday = planData.plan.scheduled.length;
  const total = doneToday + Math.max(dueToday.length + overdue.length, plannedToday);

  res.json({
    name: user.name,
    today,
    progress: { done: doneToday, total, remaining: Math.max(0, total - doneToday) },
    tasksRemaining: open.length,
    overdue: overdue.slice(0, 6).map(serializeTask),
    overdueCount: overdue.length,
    upcoming: upcoming.slice(0, 6).map(serializeTask),
    score: productivityScore({ dueOrPlanned: total, completed: doneToday, focusMinutes, overdue: overdue.length }),
    focusMinutes,
    streak: streak.streak,
    activeToday: streak.activeToday,
    level: levelProgress(user.xp),
    energy: planData.energy,
    recommendations: planData.plan.scheduled.slice(0, 3),
    plan: { totalMinutes: planData.plan.totalMinutes, capacityMinutes: planData.plan.capacityMinutes, overbooked: planData.plan.overbooked },
  });
}));

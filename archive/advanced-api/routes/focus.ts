import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError } from '../lib/errors.js';
import { syncAchievements } from '../services/gamification.js';
import { dayKey } from '../lib/dates.js';
import { withUserLock } from '../services/transaction.js';

export const focusRouter = Router();

const sessionBody = z.object({
  id: z.string().uuid().optional(),
  taskId: z.string().uuid().nullable().optional(),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }),
  plannedMinutes: z.number().int().min(1).max(180),
  focusedSeconds: z.number().int().min(0).max(180 * 60),
  completedCycle: z.boolean().default(false),
});

focusRouter.post('/sessions', wrap(async (req, res) => {
  const b = sessionBody.parse(req.body);
  if (new Date(b.endedAt) < new Date(b.startedAt)) throw new HttpError(400, 'Session cannot end before it starts', 'bad_range');
  const elapsedSeconds = Math.ceil((Date.parse(b.endedAt) - Date.parse(b.startedAt)) / 1000);
  if (b.focusedSeconds > elapsedSeconds + 1 || b.focusedSeconds > b.plannedMinutes * 60 || Date.parse(b.endedAt) > Date.now() + 60_000) throw new HttpError(400, 'Focused time must fit within the session', 'bad_range');
  if (b.taskId && !(await prisma.task.count({ where: { id: b.taskId, userId: req.userId } }))) throw new HttpError(400, 'Unknown task', 'bad_reference');
  // Sessions shorter than 10 seconds are noise from accidental starts.
  if (b.focusedSeconds < 10) return res.status(204).end();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const session = await withUserLock(req.userId, async (tx) => {
    if (b.id) {
      const existing = await tx.focusSession.findUnique({ where: { id: b.id } });
      if (existing) {
        if (existing.userId !== req.userId) throw new HttpError(409, 'Session ID is already in use', 'conflict');
        return existing;
      }
    }
    return tx.focusSession.create({
    data: { id: b.id, userId: req.userId, taskId: b.taskId ?? null, startedAt: new Date(b.startedAt), endedAt: new Date(b.endedAt),
      plannedMinutes: b.plannedMinutes, focusedSeconds: b.focusedSeconds, completedCycle: b.completedCycle },
    });
  });
  const newAchievements = await syncAchievements(req.userId, user.timezone).catch(() => []);
  res.status(201).json({ item: session, newAchievements });
}));

/** Sessions for today plus the tasks completed during them (shown after each session). */
focusRouter.get('/today', wrap(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const today = dayKey(new Date(), user.timezone);
  const since = new Date(Date.now() - 48 * 3_600_000);
  const [sessions, done] = await Promise.all([
    prisma.focusSession.findMany({ where: { userId: req.userId, startedAt: { gte: since } }, orderBy: { startedAt: 'desc' }, include: { task: { select: { id: true, title: true } } } }),
    prisma.task.findMany({ where: { userId: req.userId, status: 'DONE', completedAt: { gte: since } }, select: { id: true, title: true, completedAt: true } }),
  ]);
  const todays = sessions.filter((s) => dayKey(s.startedAt, user.timezone) === today);
  res.json({
    sessions: todays,
    focusedSeconds: todays.reduce((a, s) => a + s.focusedSeconds, 0),
    completedToday: done.filter((t) => t.completedAt && dayKey(t.completedAt, user.timezone) === today),
  });
}));

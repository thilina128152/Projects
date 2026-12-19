import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { notFound } from '../lib/errors.js';
import { dayKey } from '../lib/dates.js';
import { buildPlan } from '../services/planData.js';

export const plannerRouter = Router();
const energy = z.enum(['LOW', 'MEDIUM', 'HIGH']);

plannerRouter.get('/today', wrap(async (req, res) => {
  const e = req.query.energy ? energy.parse(req.query.energy) : undefined;
  res.json(await buildPlan(req.userId, e));
}));

/** Manual override: pin a task into today's plan, exclude it, or clear the override. */
plannerRouter.put('/override/:taskId', wrap(async (req, res) => {
  const { mode } = z.object({ mode: z.enum(['pin', 'exclude', 'clear']) }).parse(req.body);
  const [user, task] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: req.userId } }),
    prisma.task.findFirst({ where: { id: req.params.taskId, userId: req.userId } }),
  ]);
  if (!task) throw notFound('Task');
  const today = dayKey(new Date(), user.timezone);
  await prisma.task.update({
    where: { id: task.id },
    data: { plannedFor: mode === 'pin' ? today : null, excludedFor: mode === 'exclude' ? today : null },
  });
  res.json(await buildPlan(req.userId));
}));

plannerRouter.get('/energy', wrap(async (req, res) => {
  const last = await prisma.energyLog.findFirst({ where: { userId: req.userId }, orderBy: { createdAt: 'desc' } });
  res.json({ level: last && Date.now() - last.createdAt.getTime() < 12 * 3_600_000 ? last.level : null });
}));

plannerRouter.post('/energy', wrap(async (req, res) => {
  const { level } = z.object({ level: energy }).parse(req.body);
  await prisma.energyLog.create({ data: { userId: req.userId, level } });
  res.status(201).json({ level });
}));

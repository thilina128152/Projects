import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError, notFound } from '../lib/errors.js';
import { MISSION_TEMPLATES } from '../services/missions.js';
import { serializeTask, taskInclude } from '../services/serialize.js';
import { withUserLock } from '../services/transaction.js';

export const missionsRouter = Router();
const include = { steps: { orderBy: { position: 'asc' }, include: { task: { include: taskInclude } } } } satisfies Prisma.MissionInclude;
type Mission = Prisma.MissionGetPayload<{ include: typeof include }>;
function serialize(mission: Mission) {
  const steps = mission.steps.map((step) => ({ ...step, task: serializeTask(step.task) }));
  const completed = steps.filter((s) => s.task.status === 'DONE').length;
  const next = steps.find((s) => s.task.status !== 'DONE' && !s.task.blocked);
  return { ...mission, steps, completed, total: steps.length,
    progress: steps.length ? Math.round(completed / steps.length * 100) : 0,
    status: steps.length > 0 && completed === steps.length ? 'complete' : 'active', nextStepId: next?.id ?? null };
}

missionsRouter.get('/', wrap(async (req, res) => {
  const items = await prisma.mission.findMany({ where: { userId: req.userId }, include, orderBy: { createdAt: 'desc' } });
  res.json({ templates: MISSION_TEMPLATES, items: items.map(serialize) });
}));

missionsRouter.post('/', wrap(async (req, res) => {
  const { templateKey } = z.object({ templateKey: z.string().max(80) }).parse(req.body);
  const template = MISSION_TEMPLATES.find((t) => t.key === templateKey);
  if (!template) throw new HttpError(400, 'Choose an available mission', 'unknown_mission');
  const result = await withUserLock(req.userId, async (tx) => {
    const existing = await tx.mission.findUnique({ where: { userId_templateKey: { userId: req.userId, templateKey } }, include });
    if (existing) return { created: false, item: serialize(existing) };
    const id = randomUUID();
    const project = await tx.project.create({ data: { userId: req.userId, name: `${template.title.slice(0, 30)} · ${id.slice(0, 6)}`, color: '#1F8A83' } });
    await tx.mission.create({ data: { id, userId: req.userId, projectId: project.id, templateKey, title: template.title } });
    const max = await tx.task.aggregate({ where: { userId: req.userId }, _max: { position: true } });
    let previousId: string | null = null;
    for (const [index, step] of template.steps.entries()) {
      const task = await tx.task.create({ data: {
        userId: req.userId, projectId: project.id, title: step.title,
        description: `${step.objective}\n\nVerification\n${step.verification}\n\nRecovery\n${step.rollback}`,
        priority: 'HIGH', energy: 'HIGH', estimateMinutes: step.minutes, position: (max._max.position ?? 0) + index + 1,
        checklistItems: { create: step.checks.map((text, i) => ({ text, position: i })) },
        events: { create: { userId: req.userId, type: 'CREATED' } },
      } });
      if (previousId) await tx.taskDependency.create({ data: { taskId: task.id, dependsOnId: previousId } });
      await tx.missionStep.create({ data: { missionId: id, taskId: task.id, position: index,
        objective: step.objective, verification: step.verification, rollback: step.rollback } });
      previousId = task.id;
    }
    return { created: true, item: serialize(await tx.mission.findUniqueOrThrow({ where: { id }, include })) };
  });
  res.status(result.created ? 201 : 200).json({ item: result.item });
}));

missionsRouter.patch('/:id/steps/:stepId', wrap(async (req, res) => {
  const { evidence } = z.object({ evidence: z.string().trim().min(20, 'Add at least 20 characters of evidence').max(5000) }).parse(req.body);
  const item = await withUserLock(req.userId, async (tx) => {
    const step = await tx.missionStep.findFirst({ where: { id: req.params.stepId, missionId: req.params.id, mission: { userId: req.userId } } });
    if (!step) throw notFound('Mission step');
    return tx.missionStep.update({ where: { id: step.id }, data: { evidence } });
  });
  res.json({ item });
}));

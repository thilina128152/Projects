import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError, notFound } from '../lib/errors.js';
import { serializeTask, taskInclude } from '../services/serialize.js';
import { completeTask } from '../services/completion.js';
import { wouldCreateCycle } from '../services/dependencies.js';
import { withUserLock } from '../services/transaction.js';

export const tasksRouter = Router();

const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const status = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
const energy = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const isoDate = z.string().datetime({ offset: true }).transform((s) => new Date(s));

const taskBody = z.object({
  title: z.string().trim().min(1, 'Give the task a title').max(200),
  description: z.string().max(5000).default(''),
  priority: priority.default('MEDIUM'),
  status: status.default('TODO'),
  energy: energy.default('MEDIUM'),
  dueDate: isoDate.nullable().optional(),
  reminderAt: isoDate.nullable().optional(),
  recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']).default('NONE'),
  recurrenceEvery: z.number().int().min(1).max(30).default(1),
  estimateMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  actualMinutes: z.number().int().min(0).max(10000).nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  parentId: z.string().uuid().nullable().optional(),
  tagIds: z.array(z.string().uuid()).max(20).default([]),
  plannedFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  excludedFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

/** Make sure every referenced project/category/tag/parent belongs to this user. */
async function assertOwnership(userId: string, b: Partial<z.infer<typeof taskBody>>) {
  const checks: Promise<unknown>[] = [];
  const need = (n: number, got: number, what: string) => { if (got !== n) throw new HttpError(400, `Unknown ${what}`, 'bad_reference'); };
  if (b.projectId) checks.push(prisma.project.count({ where: { id: b.projectId, userId } }).then((c) => need(1, c, 'project')));
  if (b.categoryId) checks.push(prisma.category.count({ where: { id: b.categoryId, userId } }).then((c) => need(1, c, 'category')));
  if (b.parentId) checks.push(prisma.task.count({ where: { id: b.parentId, userId } }).then((c) => need(1, c, 'parent task')));
  if (b.tagIds?.length) checks.push(prisma.tag.count({ where: { id: { in: b.tagIds }, userId } }).then((c) => need(b.tagIds!.length, c, 'tag')));
  await Promise.all(checks);
}

const listQuery = z.object({
  status: status.optional(),
  priority: priority.optional(),
  projectId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  tagId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
  dueFrom: z.string().datetime({ offset: true }).optional(),
  dueTo: z.string().datetime({ offset: true }).optional(),
  includeSubtasks: z.enum(['true', 'false']).default('false'),
  sort: z.enum(['dueDate', 'priority', 'createdAt', 'title', 'position']).default('position'),
  dir: z.enum(['asc', 'desc']).default('asc'),
});

tasksRouter.get('/', wrap(async (req, res) => {
  const q = listQuery.parse(req.query);
  const where: Prisma.TaskWhereInput = {
    userId: req.userId,
    ...(q.includeSubtasks === 'false' && { parentId: null }),
    ...(q.status && { status: q.status }),
    ...(q.priority && { priority: q.priority }),
    ...(q.projectId && { projectId: q.projectId }),
    ...(q.categoryId && { categoryId: q.categoryId }),
    ...(q.tagId && { tags: { some: { id: q.tagId } } }),
    ...(q.q && { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }] }),
    ...((q.dueFrom || q.dueTo) && { dueDate: { ...(q.dueFrom && { gte: new Date(q.dueFrom) }), ...(q.dueTo && { lte: new Date(q.dueTo) }) } }),
  };
  const tasks = await prisma.task.findMany({ where, include: taskInclude, orderBy: { [q.sort]: q.dir } });
  if (q.sort === 'priority') {
    const rank = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 } as const;
    tasks.sort((a, b) => (rank[a.priority] - rank[b.priority]) * (q.dir === 'asc' ? 1 : -1));
  }
  res.json({ items: tasks.map(serializeTask) });
}));

/** Reminders that have come due. Each is returned once, then marked as sent. */
tasksRouter.get('/reminders/due', wrap(async (req, res) => {
  const due = await prisma.task.findMany({
    where: { userId: req.userId, status: { not: 'DONE' }, reminderAt: { lte: new Date() }, reminderSentAt: null },
    select: { id: true, title: true, dueDate: true, reminderAt: true },
  });
  if (due.length) await prisma.task.updateMany({ where: { id: { in: due.map((d) => d.id) } }, data: { reminderSentAt: new Date() } });
  res.json({ items: due });
}));

tasksRouter.post('/', wrap(async (req, res) => {
  const { tagIds, ...b } = taskBody.parse(req.body);
  if (b.status === 'DONE') throw new HttpError(400, 'Create the task first, then use the complete action', 'use_complete');
  if (b.recurrence !== 'NONE' && !b.dueDate) throw new HttpError(400, 'Recurring tasks need a due date', 'validation_error');
  await assertOwnership(req.userId, { ...b, tagIds });
  const max = await prisma.task.aggregate({ where: { userId: req.userId }, _max: { position: true } });
  const task = await prisma.task.create({
    data: { ...b, startedAt: b.status === 'IN_PROGRESS' ? new Date() : null, userId: req.userId, position: (max._max.position ?? 0) + 1, tags: { connect: tagIds.map((id) => ({ id })) },
      events: { create: { userId: req.userId, type: 'CREATED' } } },
    include: taskInclude,
  });
  res.status(201).json({ item: serializeTask(task) });
}));

tasksRouter.post('/reorder', wrap(async (req, res) => {
  const body = z.object({ items: z.array(z.object({ id: z.string().uuid(), status: status.optional(), position: z.number() })).max(500) }).parse(req.body);
  await withUserLock(req.userId, async (tx) => {
  const owned = await tx.task.findMany({ where: { userId: req.userId, id: { in: body.items.map((i) => i.id) } }, select: { id: true, status: true } });
  const ids = new Set(owned.map((o) => o.id));
  if (body.items.some((i) => !ids.has(i.id))) throw notFound('Task');
  if (body.items.some((i) => i.status === 'DONE')) throw new HttpError(400, 'Use the complete action to finish a task', 'use_complete');
  if (body.items.some((i) => i.status && owned.find((o) => o.id === i.id)?.status === 'DONE')) throw new HttpError(400, 'Use the reopen action first', 'use_reopen');
  for (const i of body.items) {
    const s = i.status;
    await tx.task.update({ where: { id: i.id }, data: { position: i.position, ...(s && { status: s, startedAt: s === 'IN_PROGRESS' ? new Date() : undefined }) } });
  }
  });
  res.status(204).end();
}));

tasksRouter.get('/:id', wrap(async (req, res) => {
  const t = await prisma.task.findFirst({ where: { id: req.params.id, userId: req.userId }, include: taskInclude });
  if (!t) throw notFound('Task');
  res.json({ item: serializeTask(t) });
}));

tasksRouter.patch('/:id', wrap(async (req, res) => {
  const body = taskBody.partial().parse(req.body);
  const task = await withUserLock(req.userId, async (tx) => {
  const existing = await tx.task.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!existing) throw notFound('Task');
  if (body.status === 'DONE' && existing.status !== 'DONE') throw new HttpError(400, 'Use the complete action to finish a task', 'use_complete');
  if (body.status && body.status !== 'DONE' && existing.status === 'DONE') throw new HttpError(400, 'Use the reopen action first', 'use_reopen');
  const missionStep = await tx.missionStep.findUnique({ where: { taskId: existing.id } });
  if (missionStep && body.recurrence && body.recurrence !== 'NONE') throw new HttpError(400, 'Mission checkpoints cannot repeat', 'mission_step');
  if ((body.recurrence ?? existing.recurrence) !== 'NONE' && !(body.dueDate === undefined ? existing.dueDate : body.dueDate)) throw new HttpError(400, 'Recurring tasks need a due date', 'validation_error');
  if (body.parentId === existing.id) throw new HttpError(400, 'A task cannot be its own subtask', 'bad_reference');
  await assertOwnership(req.userId, body);
  if (body.parentId) {
    const tasks = await tx.task.findMany({ where: { userId: req.userId }, select: { id: true, parentId: true } });
    const parents = new Map(tasks.map((t) => [t.id, t.parentId]));
    let cursor: string | null | undefined = body.parentId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === existing.id || seen.has(cursor)) throw new HttpError(400, 'That would create a circular subtask hierarchy', 'cycle');
      seen.add(cursor);
      cursor = parents.get(cursor);
    }
    const edges = await tx.taskDependency.findMany({ where: { task: { userId: req.userId } }, select: { taskId: true, dependsOnId: true } });
    const hierarchy = tasks.filter((t) => t.parentId && t.id !== existing.id).map((t) => ({ taskId: t.parentId!, dependsOnId: t.id }));
    if (wouldCreateCycle([...edges, ...hierarchy], body.parentId, existing.id)) throw new HttpError(400, 'That hierarchy conflicts with task dependencies', 'cycle');
  }
  const { tagIds, ...rest } = body;
  return tx.task.update({
    where: { id: existing.id },
    data: {
      ...rest,
      ...(rest.reminderAt !== undefined && { reminderSentAt: null }),
      ...(rest.status === 'IN_PROGRESS' && existing.status !== 'IN_PROGRESS' && { startedAt: new Date() }),
      ...(tagIds && { tags: { set: tagIds.map((id) => ({ id })) } }),
    },
    include: taskInclude,
  });
  });
  res.json({ item: serializeTask(task) });
}));

tasksRouter.delete('/:id', wrap(async (req, res) => {
  if (await prisma.missionStep.count({ where: { taskId: req.params.id, mission: { userId: req.userId } } })) throw new HttpError(409, 'Mission steps belong to a lab. Update or reopen the step instead.', 'mission_step');
  const { count } = await prisma.task.deleteMany({ where: { id: req.params.id, userId: req.userId } });
  if (!count) throw notFound('Task');
  res.status(204).end();
}));

tasksRouter.post('/:id/complete', wrap(async (req, res) => {
  const body = z.object({ actualMinutes: z.number().int().min(0).max(10000).optional() }).parse(req.body ?? {});
  res.json(await completeTask(req.userId, req.params.id, body.actualMinutes));
}));

tasksRouter.post('/:id/reopen', wrap(async (req, res) => {
  const updated = await withUserLock(req.userId, async (tx) => {
  const t = await tx.task.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!t) throw notFound('Task');
  if (t.status !== 'DONE') throw new HttpError(409, 'Task is not complete', 'not_done');
  // XP already earned is kept, and completing the task again pays nothing extra (see completeTask).
  return tx.task.update({
    where: { id: t.id },
    data: { status: 'TODO', completedAt: null, startedAt: null, events: { create: { userId: req.userId, type: 'REOPENED' } } },
    include: taskInclude,
  });
  });
  res.json({ item: serializeTask(updated) });
}));

tasksRouter.post('/:id/postpone', wrap(async (req, res) => {
  const body = z.object({ dueDate: isoDate }).parse(req.body);
  const t = await prisma.task.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!t) throw notFound('Task');
  if (t.status === 'DONE') throw new HttpError(409, 'Completed tasks cannot be postponed', 'already_done');
  const updated = await prisma.task.update({
    where: { id: t.id },
    data: { dueDate: body.dueDate, postponeCount: { increment: 1 }, plannedFor: null,
      events: { create: { userId: req.userId, type: 'POSTPONED', fromDue: t.dueDate, toDue: body.dueDate } } },
    include: taskInclude,
  });
  res.json({ item: serializeTask(updated) });
}));

/* Dependencies */
tasksRouter.post('/:id/dependencies', wrap(async (req, res) => {
  const { dependsOnId } = z.object({ dependsOnId: z.string().uuid() }).parse(req.body);
  const item = await withUserLock(req.userId, async (tx) => {
  const [a, b] = await Promise.all([
    tx.task.findFirst({ where: { id: req.params.id, userId: req.userId } }),
    tx.task.findFirst({ where: { id: dependsOnId, userId: req.userId } }),
  ]);
  if (!a || !b) throw notFound('Task');
  const edges = await tx.taskDependency.findMany({ where: { task: { userId: req.userId } }, select: { taskId: true, dependsOnId: true } });
  const tasks = await tx.task.findMany({ where: { userId: req.userId, parentId: { not: null } }, select: { id: true, parentId: true } });
  edges.push(...tasks.map((t) => ({ taskId: t.parentId!, dependsOnId: t.id })));
  if (wouldCreateCycle(edges, a.id, b.id)) throw new HttpError(400, 'That would create a circular dependency', 'cycle');
  await tx.taskDependency.create({ data: { taskId: a.id, dependsOnId: b.id } });
  return serializeTask(await tx.task.findUniqueOrThrow({ where: { id: a.id }, include: taskInclude }));
  });
  res.status(201).json({ item });
}));

tasksRouter.delete('/:id/dependencies/:depId', wrap(async (req, res) => {
  if (await prisma.missionStep.count({ where: { taskId: req.params.id, mission: { userId: req.userId } } })) throw new HttpError(409, 'Mission prerequisites are part of the runbook', 'mission_step');
  const { count } = await prisma.taskDependency.deleteMany({ where: { taskId: req.params.id, dependsOnId: req.params.depId, task: { userId: req.userId } } });
  if (!count) throw notFound('Dependency');
  res.status(204).end();
}));

/* Checklist */
const checklistBody = z.object({ text: z.string().trim().min(1).max(200), done: z.boolean().optional() });

tasksRouter.post('/:id/checklist', wrap(async (req, res) => {
  const { text } = checklistBody.parse(req.body);
  const t = await prisma.task.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!t) throw notFound('Task');
  const max = await prisma.checklistItem.aggregate({ where: { taskId: t.id }, _max: { position: true } });
  res.status(201).json({ item: await prisma.checklistItem.create({ data: { taskId: t.id, text, position: (max._max.position ?? 0) + 1 } }) });
}));

tasksRouter.patch('/checklist/:itemId', wrap(async (req, res) => {
  const data = checklistBody.partial().parse(req.body);
  const item = await prisma.checklistItem.findFirst({ where: { id: req.params.itemId, task: { userId: req.userId } }, include: { task: { include: { missionStep: true } } } });
  if (!item) throw notFound('Checklist item');
  if (data.text && item.task.missionStep) throw new HttpError(409, 'Mission verification items are part of the runbook', 'mission_step');
  if (data.done === false && item.task.status === 'DONE' && item.task.missionStep) throw new HttpError(409, 'Reopen this mission step before changing its verification', 'reopen_required');
  res.json({ item: await prisma.checklistItem.update({ where: { id: item.id }, data }) });
}));

tasksRouter.delete('/checklist/:itemId', wrap(async (req, res) => {
  if (await prisma.checklistItem.count({ where: { id: req.params.itemId, task: { userId: req.userId, missionStep: { isNot: null } } } })) throw new HttpError(409, 'Mission verification items are part of the runbook', 'mission_step');
  const { count } = await prisma.checklistItem.deleteMany({ where: { id: req.params.itemId, task: { userId: req.userId } } });
  if (!count) throw notFound('Checklist item');
  res.status(204).end();
}));

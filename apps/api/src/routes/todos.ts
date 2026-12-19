import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError, notFound } from '../lib/errors.js';
import { withUserLock } from '../services/transaction.js';
import { newTodo, todoUpdate } from '../lib/todoValidation.js';

export const todosRouter = Router();
const select = {
  id: true, title: true, status: true, dueDate: true, completedAt: true,
  recurrence: true, recurrenceEvery: true, projectId: true,
  project: { select: { name: true, userId: true } }, userId: true,
} satisfies Prisma.TaskSelect;
type Task = Prisma.TaskGetPayload<{ select: typeof select }>;

function serialize(task: Task) {
  return {
    id: task.id,
    title: task.title,
    done: task.status === 'DONE',
    date: task.dueDate?.toISOString().slice(0, 10) ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    weekly: task.recurrence === 'WEEKLY',
    ...(task.project?.userId === task.userId && { projectName: task.project.name }),
  };
}
const owned = (userId: string) => ({ userId, missionStep: null });
const active = (userId: string) => ({ ...owned(userId), deletedAt: null });
const undoWindowMs = 30_000;

todosRouter.get('/', wrap(async (req, res) => {
  const tasks = await prisma.task.findMany({ where: active(req.userId), select, orderBy: { createdAt: 'desc' } });
  res.json({ items: tasks.map(serialize) });
}));

todosRouter.post('/', wrap(async (req, res) => {
  const body = newTodo.parse(req.body);
  const task = await prisma.task.create({
    data: { userId: req.userId, title: body.title, dueDate: body.date ? new Date(`${body.date}T00:00:00.000Z`) : null },
    select,
  });
  res.status(201).json({ item: serialize(task) });
}));

todosRouter.patch('/:id', wrap(async (req, res) => {
  const { done, title, date, weekly } = todoUpdate.parse(req.body);
  const task = await withUserLock(req.userId, async (tx) => {
    const current = await tx.task.findFirst({ where: { id: req.params.id, ...active(req.userId) }, select });
    if (!current) throw notFound('Task');
    if (done === true && current.status !== 'DONE' && current.projectId) {
      const blocker = await tx.taskDependency.findFirst({ where: {
        taskId: current.id, dependsOn: { deletedAt: null, status: { not: 'DONE' } },
      } });
      if (blocker) throw new HttpError(409, 'Finish the prerequisite tasks first.');
    }
    // A repeated request should not move an older completion to today's history.
    const data: Prisma.TaskUpdateInput = {};
    if (title !== undefined) data.title = title;
    const dueDate = date === undefined ? current.dueDate : date ? new Date(`${date}T00:00:00.000Z`) : null;
    if (date !== undefined) data.dueDate = dueDate;
    const repeats = weekly ?? (current.recurrence === 'WEEKLY');
    if (repeats && !dueDate && (weekly !== undefined || date !== undefined)) {
      throw new HttpError(400, 'Choose a date for a weekly task');
    }
    if (weekly !== undefined) {
      data.recurrence = weekly ? 'WEEKLY' : 'NONE';
      data.recurrenceEvery = 1;
    }
    if (done !== undefined) {
      const status = done ? 'DONE' : 'TODO';
      if (current.status !== status) {
        data.status = status;
        data.completedAt = done ? new Date() : null;
      }
    }
    if (Object.keys(data).length === 0) return current;
    const task = await tx.task.update({ where: { id: current.id }, data, select });
    if (done === true && current.status !== 'DONE' && repeats && dueDate) {
      // The user lock serializes completions and keeps retries from creating duplicates.
      const next = await tx.task.findFirst({ where: { userId: req.userId, repeatSourceId: task.id }, select: { id: true } });
      if (next) return task;
      const nextDate = new Date(dueDate);
      nextDate.setUTCDate(nextDate.getUTCDate() + 7 * task.recurrenceEvery);
      if (nextDate.getUTCFullYear() > 9999) throw new HttpError(400, 'The next weekly date is out of range');
      await tx.task.create({
        data: {
          userId: req.userId,
          title: task.title,
          projectId: task.projectId,
          dueDate: nextDate,
          recurrence: 'WEEKLY',
          recurrenceEvery: task.recurrenceEvery,
          repeatSourceId: task.id,
        },
      });
    }
    return task;
  });
  res.json({ item: serialize(task) });
}));

todosRouter.delete('/:id', wrap(async (req, res) => {
  if (req.query.undo === 'true') {
    const deletedAt = await withUserLock(req.userId, async (tx) => {
      const task = await tx.task.findFirst({ where: { id: req.params.id, ...owned(req.userId) }, select: { id: true, deletedAt: true } });
      if (!task) throw notFound('Task');
      if (task.deletedAt) return task.deletedAt;
      const deletedAt = new Date();
      await tx.task.update({ where: { id: task.id }, data: { deletedAt } });
      return deletedAt;
    });
    res.json({ deletedAt: deletedAt.toISOString() });
    return;
  }
  await withUserLock(req.userId, async (tx) => {
    const task = await tx.task.findFirst({ where: { id: req.params.id, ...owned(req.userId) }, select: { id: true } });
    if (!task) throw notFound('Task');
    // Keep any older subtasks as independent list items when deleting their parent.
    await tx.task.updateMany({ where: { userId: req.userId, parentId: task.id }, data: { parentId: null } });
    await tx.task.delete({ where: { id: task.id } });
  });
  res.status(204).end();
}));

todosRouter.post('/:id/restore', wrap(async (req, res) => {
  const stamp = req.body?.deletedAt;
  if (typeof stamp !== 'string') throw notFound('Undo request');
  const deletedAt = new Date(stamp);
  if (Number.isNaN(deletedAt.getTime())) throw notFound('Undo request');

  await withUserLock(req.userId, async (tx) => {
    if (Date.now() - deletedAt.getTime() > undoWindowMs) throw notFound('Undo request');
    const { count } = await tx.task.updateMany({
      where: { id: req.params.id, ...owned(req.userId), deletedAt },
      data: { deletedAt: null },
    });
    if (!count) throw notFound('Undo request');
  });
  res.status(204).end();
}));

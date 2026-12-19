import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { notFound } from '../lib/errors.js';
import { withUserLock } from '../services/transaction.js';
import { newTodo, todoUpdate } from '../lib/todoValidation.js';

export const todosRouter = Router();
const select = { id: true, title: true, status: true, dueDate: true, completedAt: true } satisfies Prisma.TaskSelect;
type Task = Prisma.TaskGetPayload<{ select: typeof select }>;

function serialize(task: Task) {
  return {
    id: task.id,
    title: task.title,
    done: task.status === 'DONE',
    date: task.dueDate?.toISOString().slice(0, 10) ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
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
  const { done, title, date } = todoUpdate.parse(req.body);
  const task = await withUserLock(req.userId, async (tx) => {
    const current = await tx.task.findFirst({ where: { id: req.params.id, ...active(req.userId) }, select });
    if (!current) throw notFound('Task');
    // A repeated request should not move an older completion to today's history.
    const data: Prisma.TaskUpdateInput = {};
    if (title !== undefined) data.title = title;
    if (date !== undefined) data.dueDate = date ? new Date(`${date}T00:00:00.000Z`) : null;
    if (done !== undefined) {
      const status = done ? 'DONE' : 'TODO';
      if (current.status !== status) {
        data.status = status;
        data.completedAt = done ? new Date() : null;
      }
    }
    if (Object.keys(data).length === 0) return current;
    return tx.task.update({ where: { id: current.id }, data, select });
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

import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { taskDate } from '../lib/todoValidation.js';
import { withUserLock } from '../services/transaction.js';

const plan = z.object({
  name: z.string().trim().min(1).max(120),
  goal: z.string().trim().min(1).max(2000),
  tasks: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    milestone: z.string().trim().max(120).optional(),
    date: taskDate.nullish(),
    dependsOn: z.array(z.number().int().positive()).max(100).default([]),
  })).min(1).max(100),
}).superRefine(({ tasks }, ctx) => {
  tasks.forEach((task, index) => {
    if (task.dependsOn.some((position) => position > index)) {
      ctx.addIssue({ code: 'custom', path: ['tasks', index, 'dependsOn'], message: 'Use the number of an earlier task as a prerequisite.' });
    }
  });
});

export const projectsRouter = Router();

projectsRouter.get('/', wrap(async (req, res) => {
  const projects = await prisma.project.findMany({
    where: { userId: req.userId, goal: { not: null }, mission: null },
    orderBy: { name: 'asc' },
    include: { tasks: {
      where: { deletedAt: null, userId: req.userId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { dependencies: { include: { dependsOn: { select: { status: true, deletedAt: true, title: true } } } } },
    } },
  });

  res.json({ items: projects.map((project) => {
    const tasks = project.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      milestone: task.projectMilestone ?? 'Tasks',
      date: task.dueDate?.toISOString().slice(0, 10) ?? null,
      done: task.status === 'DONE',
      waitingFor: task.dependencies.filter(({ dependsOn }) => !dependsOn.deletedAt && dependsOn.status !== 'DONE')
        .map(({ dependsOn }) => dependsOn.title),
    }));
    const ready = tasks.filter((task) => !task.done && task.waitingFor.length === 0);
    ready.sort((a, b) => (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99'));
    return { id: project.id, name: project.name, goal: project.goal, tasks, nextTaskId: ready[0]?.id ?? null };
  }) });
}));

projectsRouter.post('/', wrap(async (req, res) => {
  const { name, goal, tasks } = plan.parse(req.body);
  const id = await withUserLock(req.userId, async (tx) => {
    const project = await tx.project.create({ data: { userId: req.userId, name, goal } });
    const ids = tasks.map(() => randomUUID());
    await tx.task.createMany({ data: tasks.map((task, index) => ({
      id: ids[index], userId: req.userId, projectId: project.id, title: task.title,
      position: index, projectMilestone: task.milestone || null,
      dueDate: task.date ? new Date(`${task.date}T00:00:00.000Z`) : null,
    })) });
    const dependencies = tasks.flatMap((task, index) => [...new Set(task.dependsOn)].map((position) => ({
      taskId: ids[index], dependsOnId: ids[position - 1],
    })));
    if (dependencies.length) await tx.taskDependency.createMany({ data: dependencies });
    return project.id;
  });
  res.status(201).json({ id });
}));

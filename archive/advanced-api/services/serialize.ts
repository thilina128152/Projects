import type { Prisma } from '@prisma/client';

export const taskInclude = {
  missionStep: true,
  tags: true,
  project: true,
  category: true,
  checklistItems: { orderBy: { position: 'asc' } },
  subtasks: { select: { id: true, title: true, status: true }, orderBy: { position: 'asc' } },
  dependencies: { include: { dependsOn: { select: { id: true, title: true, status: true } } } },
  dependents: { include: { task: { select: { id: true, title: true, status: true } } } },
} satisfies Prisma.TaskInclude;

export type TaskWithRels = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

export function serializeTask(t: TaskWithRels) {
  const { dependencies, dependents, ...rest } = t;
  return {
    ...rest,
    prerequisites: dependencies.map((d) => d.dependsOn),
    dependents: dependents.map((d) => d.task),
    blocked: t.status !== 'DONE' && (dependencies.some((d) => d.dependsOn.status !== 'DONE') || t.subtasks.some((s) => s.status !== 'DONE')),
  };
}

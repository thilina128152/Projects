import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { HttpError, notFound } from '../lib/errors.js';

const nameSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

type Model = 'project' | 'category' | 'tag';

/** Projects, categories and tags share one shape, so they share one CRUD router. */
export function metaRouter(model: Model) {
  const r = Router();
  const db = prisma[model] as unknown as {
    findMany: Function; create: Function; findFirst: Function; update: Function; delete: Function;
  };

  r.get('/', wrap(async (req, res) => {
    res.json({ items: await db.findMany({ where: { userId: req.userId }, orderBy: { name: 'asc' } }) });
  }));
  r.post('/', wrap(async (req, res) => {
    const data = nameSchema.parse(req.body);
    res.status(201).json({ item: await db.create({ data: { ...data, userId: req.userId } }) });
  }));
  r.patch('/:id', wrap(async (req, res) => {
    const data = nameSchema.partial().parse(req.body);
    if (!(await db.findFirst({ where: { id: req.params.id, userId: req.userId } }))) throw notFound();
    res.json({ item: await db.update({ where: { id: req.params.id }, data }) });
  }));
  r.delete('/:id', wrap(async (req, res) => {
    if (!(await db.findFirst({ where: { id: req.params.id, userId: req.userId } }))) throw notFound();
    if (model === 'project' && await prisma.mission.count({ where: { userId: req.userId, projectId: req.params.id } })) throw new HttpError(409, 'This project stores a DevOps mission and its evidence', 'mission_project');
    await db.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }));
  return r;
}

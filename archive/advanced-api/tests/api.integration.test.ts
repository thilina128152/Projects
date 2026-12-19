import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { PrismaClient } from '@prisma/client';

// Use a separate database; ordinary unit tests never need database access.
describe.skipIf(!process.env.TEST_DATABASE_URL)('API regressions with PostgreSQL', () => {
  let db: PrismaClient;
  let app: ReturnType<(typeof import('../src/app.js'))['createApp']>;
  let token: string;
  let otherToken: string;
  let userId: string;
  let otherId: string;
  const email = `test-${randomUUID()}@example.com`;
  const password = 'integration-password-123';

  beforeAll(async () => {
    const url = process.env.TEST_DATABASE_URL!;
    if (!new URL(url).pathname.endsWith('/taskforge_test')) throw new Error('Integration tests require the taskforge_test database');
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'integration-test-secret-at-least-32-characters';
    process.env.NODE_ENV = 'test';
    const { prisma } = await import('../src/db.js');
    db = prisma;
    const argon2 = await import('argon2');
    const hash = await argon2.hash(password);
    const user = await db.user.create({ data: { email, name: 'Integration user', passwordHash: hash } });
    const other = await db.user.create({ data: { email: `other-${email}`, name: 'Other user', passwordHash: hash } });
    userId = user.id;
    otherId = other.id;
    const { signAccessToken } = await import('../src/lib/tokens.js');
    token = signAccessToken(userId);
    otherToken = signAccessToken(otherId);
    const { createApp } = await import('../src/app.js');
    app = createApp();
  }, 30_000);

  beforeEach(async () => {
    await db.mission.deleteMany({ where: { userId } });
    await db.task.deleteMany({ where: { userId: { in: [userId, otherId] } } });
    await db.project.deleteMany({ where: { userId } });
    await db.xpEvent.deleteMany({ where: { userId } });
    await db.focusSession.deleteMany({ where: { userId } });
    await db.refreshToken.deleteMany({ where: { userId } });
    await db.user.update({ where: { id: userId }, data: { xp: 0 } });
  });
  afterAll(async () => {
    if (db) {
      await db.user.deleteMany({ where: { id: { in: [userId, otherId].filter(Boolean) } } });
      await db.$disconnect();
    }
  });
  const makeTask = (extra: Record<string, unknown> = {}) => db.task.create({ data: {
    userId, title: 'Test task', createdAt: new Date(Date.now() - 10 * 60_000), ...extra,
  } });

  it('supports a simple add, check, uncheck, and delete flow without rewards or extra steps', async () => {
    const created = await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: '  Buy milk  ' }).expect(201);
    const id = created.body.item.id;
    expect(created.body.item).toEqual({ id, title: 'Buy milk', done: false });
    const list = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.items).toEqual([{ id, title: 'Buy milk', done: false }]);
    const checked = await request(app).patch(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).send({ done: true }).expect(200);
    expect(checked.body.item.done).toBe(true);
    await request(app).patch(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).send({ done: false }).expect(200);
    expect((await db.task.findUniqueOrThrow({ where: { id } })).completedAt).toBeNull();
    expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
    await request(app).delete(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).expect(204);
    expect(await db.task.count({ where: { id } })).toBe(0);
  });

  it('validates simple task input and rejects advanced options', async () => {
    await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: '   ' }).expect(400);
    await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: 'a'.repeat(201) }).expect(400);
    await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: 'Test', priority: 'HIGH' }).expect(400);
    const task = await makeTask();
    await request(app).patch(`/api/v1/todos/${task.id}`).auth(token, { type: 'bearer' }).send({ done: 'yes' }).expect(400);
    await request(app).get('/api/v1/todos').expect(401);
  });

  it('keeps simple lists private to their owners', async () => {
    const task = await makeTask();
    const list = await request(app).get('/api/v1/todos').auth(otherToken, { type: 'bearer' }).expect(200);
    expect(list.body.items).toEqual([]);
    await request(app).patch(`/api/v1/todos/${task.id}`).auth(otherToken, { type: 'bearer' }).send({ done: true }).expect(404);
    await request(app).delete(`/api/v1/todos/${task.id}`).auth(otherToken, { type: 'bearer' }).expect(404);
    expect(await db.task.count({ where: { id: task.id } })).toBe(1);
  });

  it('keeps older task data safe while showing only ordinary tasks in the simple list', async () => {
    await request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'docker-recovery' }).expect(201);
    const parent = await makeTask({ title: 'Older task' });
    const child = await makeTask({ title: 'Older subtask', parentId: parent.id });
    const list = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.items).toHaveLength(2);
    await request(app).delete(`/api/v1/todos/${parent.id}`).auth(token, { type: 'bearer' }).expect(204);
    expect((await db.task.findUniqueOrThrow({ where: { id: child.id } })).parentId).toBeNull();
    expect(await db.mission.count({ where: { userId } })).toBe(1);
  });

  it('lists mission templates without exposing another user’s missions', async () => {
    const initial = await request(app).get('/api/v1/missions').auth(token, { type: 'bearer' }).expect(200);
    expect(initial.body.templates).toHaveLength(3);
    expect(initial.body.items).toEqual([]);
    await request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'docker-recovery' }).expect(201);
    const other = await request(app).get('/api/v1/missions').auth(otherToken, { type: 'bearer' }).expect(200);
    expect(other.body.items).toEqual([]);
  });

  it('creates a mission atomically and resumes it when start is retried', async () => {
    const results = await Promise.all([1, 2].map(() => request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'docker-recovery' })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(results[0].body.item.id).toBe(results[1].body.item.id);
    expect(await db.mission.count({ where: { userId } })).toBe(1);
    expect(await db.project.count({ where: { userId } })).toBe(1);
    const steps = results[0].body.item.steps;
    expect(steps).toHaveLength(5);
    expect(steps.filter((s: { task: { blocked: boolean } }) => !s.task.blocked)).toHaveLength(1);
    expect(steps.every((s: { task: { checklistItems: unknown[] } }) => s.task.checklistItems.length === 3)).toBe(true);
  });

  it('requires saved evidence and verification before completing a mission checkpoint', async () => {
    const started = await request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'docker-recovery' }).expect(201);
    const mission = started.body.item, step = mission.steps[0];
    const complete = () => request(app).post(`/api/v1/tasks/${step.task.id}/complete`).auth(token, { type: 'bearer' }).send({});
    await complete().expect(409);
    for (const item of step.task.checklistItems) await request(app).patch(`/api/v1/tasks/checklist/${item.id}`).auth(token, { type: 'bearer' }).send({ done: true }).expect(200);
    await complete().expect(409);
    const url = `/api/v1/missions/${mission.id}/steps/${step.id}`;
    await request(app).patch(url).auth(token, { type: 'bearer' }).send({ evidence: 'too short' }).expect(400);
    const evidence = 'App smoke test passed; /api/health returned HTTP 200.';
    await request(app).patch(url).auth(otherToken, { type: 'bearer' }).send({ evidence }).expect(404);
    await request(app).patch(url).auth(token, { type: 'bearer' }).send({ evidence }).expect(200);
    await complete().expect(200);
    const saved = await request(app).get('/api/v1/missions').auth(token, { type: 'bearer' }).expect(200);
    expect(saved.body.items[0].completed).toBe(1);
    expect(saved.body.items[0].steps[0].evidence).toBe(evidence);
    expect(saved.body.items[0].steps[1].task.blocked).toBe(false);
    await request(app).patch(`/api/v1/tasks/checklist/${step.task.checklistItems[0].id}`).auth(token, { type: 'bearer' }).send({ done: false }).expect(409);
  });

  it('preserves the mission runbook instead of allowing prerequisite or checklist deletion', async () => {
    const started = await request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'docker-recovery' }).expect(201);
    const mission = started.body.item, first = mission.steps[0], second = mission.steps[1];
    await request(app).delete(`/api/v1/tasks/${first.task.id}`).auth(token, { type: 'bearer' }).expect(409);
    await request(app).delete(`/api/v1/tasks/checklist/${first.task.checklistItems[0].id}`).auth(token, { type: 'bearer' }).expect(409);
    await request(app).delete(`/api/v1/tasks/${second.task.id}/dependencies/${first.task.id}`).auth(token, { type: 'bearer' }).expect(409);
    await request(app).delete(`/api/v1/projects/${mission.projectId}`).auth(token, { type: 'bearer' }).expect(409);
  });

  it('rejects unknown mission templates without leaving partial projects', async () => {
    await request(app).post('/api/v1/missions').auth(token, { type: 'bearer' }).send({ templateKey: 'not-a-template' }).expect(400);
    expect(await db.project.count({ where: { userId } })).toBe(0);
  });

  it('awards XP and generates a recurring task once under concurrent completion', async () => {
    const task = await makeTask({ dueDate: new Date(), recurrence: 'DAILY' });
    const responses = await Promise.all([1, 2].map(() => request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({})));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.xpEvent.count({ where: { taskId: task.id } })).toBe(1);
    expect(await db.task.count({ where: { userId } })).toBe(2);
    const awarded = responses.find((r) => r.status === 200)!.body.xpAwarded;
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).xp).toBe(awarded);
  });

  it('does not generate another occurrence or reward after reopening', async () => {
    const task = await makeTask({ dueDate: new Date(), recurrence: 'DAILY' });
    await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    await request(app).post(`/api/v1/tasks/${task.id}/reopen`).auth(token, { type: 'bearer' }).send({}).expect(200);
    const again = await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    expect(again.body.xpAwarded).toBe(0);
    expect(await db.task.count({ where: { userId } })).toBe(2);
  });

  it('preserves manually entered actual time instead of counting overnight inactivity', async () => {
    const task = await makeTask({ actualMinutes: 12, startedAt: new Date(Date.now() - 86_400_000) });
    const response = await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    expect(response.body.task.actualMinutes).toBe(12);
    const untracked = await makeTask({ startedAt: new Date(Date.now() - 86_400_000) });
    const result = await request(app).post(`/api/v1/tasks/${untracked.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    expect(result.body.task.actualMinutes).toBeNull();
  });

  it('rejects status shortcuts that bypass completion or reopening', async () => {
    await request(app).post('/api/v1/tasks').auth(token, { type: 'bearer' }).send({ title: 'Shortcut', status: 'DONE' }).expect(400);
    const task = await makeTask();
    await request(app).patch(`/api/v1/tasks/${task.id}`).auth(token, { type: 'bearer' }).send({ status: 'DONE' }).expect(400);
    await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    await request(app).patch(`/api/v1/tasks/${task.id}`).auth(token, { type: 'bearer' }).send({ status: 'TODO' }).expect(400);
    await request(app).post('/api/v1/tasks/reorder').auth(token, { type: 'bearer' }).send({ items: [{ id: task.id, position: 1, status: 'TODO' }] }).expect(400);
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).completedAt).not.toBeNull();
  });

  it('rejects ancestor cycles and dependency/hierarchy deadlocks', async () => {
    const parent = await makeTask();
    const child = await makeTask({ parentId: parent.id });
    await request(app).patch(`/api/v1/tasks/${parent.id}`).auth(token, { type: 'bearer' }).send({ parentId: child.id }).expect(400);
    await request(app).post(`/api/v1/tasks/${child.id}/dependencies`).auth(token, { type: 'bearer' }).send({ dependsOnId: parent.id }).expect(400);
    await request(app).post(`/api/v1/tasks/${parent.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(409);
  });

  it('prevents concurrent dependency edits from creating a cycle', async () => {
    const a = await makeTask(), b = await makeTask();
    const results = await Promise.all([
      request(app).post(`/api/v1/tasks/${a.id}/dependencies`).auth(token, { type: 'bearer' }).send({ dependsOnId: b.id }),
      request(app).post(`/api/v1/tasks/${b.id}/dependencies`).auth(token, { type: 'bearer' }).send({ dependsOnId: a.id }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
  });

  it('isolates users and validates foreign references', async () => {
    const task = await makeTask();
    await request(app).get(`/api/v1/tasks/${task.id}`).auth(otherToken, { type: 'bearer' }).expect(404);
    await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(otherToken, { type: 'bearer' }).send({}).expect(404);
    await request(app).post('/api/v1/tasks').auth(otherToken, { type: 'bearer' }).send({ title: 'Foreign child', parentId: task.id }).expect(400);
  });

  it('saves a focus session once when retried, and includes it in actual time', async () => {
    const task = await makeTask();
    const session = { id: randomUUID(), taskId: task.id, startedAt: new Date(Date.now() - 120_000).toISOString(), endedAt: new Date().toISOString(), plannedMinutes: 2, focusedSeconds: 120, completedCycle: true };
    const responses = await Promise.all([1, 2].map(() => request(app).post('/api/v1/focus/sessions').auth(token, { type: 'bearer' }).send(session)));
    expect(responses.every((r) => r.status === 201)).toBe(true);
    expect(await db.focusSession.count({ where: { userId } })).toBe(1);
    const done = await request(app).post(`/api/v1/tasks/${task.id}/complete`).auth(token, { type: 'bearer' }).send({}).expect(200);
    expect(done.body.task.actualMinutes).toBe(2);
    await request(app).post('/api/v1/focus/sessions').auth(token, { type: 'bearer' }).send({ ...session, id: randomUUID(), focusedSeconds: 600 }).expect(400);
  });

  it('rotates concurrent refreshes into one successor without revoking other sessions', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const secondLogin = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const secondCookie = secondLogin.headers['set-cookie'][0].split(';')[0];
    const results = await Promise.all([1, 2].map(() => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({})));
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results[0].headers['set-cookie'][0]).toBe(results[1].headers['set-cookie'][0]);
    const raw = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1));
    const { createHash } = await import('node:crypto');
    await db.refreshToken.update({ where: { tokenHash: createHash('sha256').update(raw).digest('hex') }, data: { revokedAt: new Date(Date.now() - 20_000) } });
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({}).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', secondCookie).send({}).expect(200);
  });

  it('bases completion rate on tasks due in the selected period', async () => {
    await makeTask({ dueDate: new Date() });
    await makeTask({ status: 'DONE', completedAt: new Date() });
    const result = await request(app).get('/api/v1/analytics?range=day').auth(token, { type: 'bearer' }).expect(200);
    expect(result.body.totals.completed).toBe(1);
    expect(result.body.totals.completionRate).toBe(0);
  });

  it('deducts completed work from the remaining planning capacity', async () => {
    await makeTask({ status: 'DONE', completedAt: new Date(), actualMinutes: 60 });
    const plan = await request(app).get('/api/v1/planner/today').auth(token, { type: 'bearer' }).expect(200);
    expect(plan.body.plan.capacityMinutes).toBe(300);
    expect(plan.body.plan.usedMinutes).toBe(60);
  });
});

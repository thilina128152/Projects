import { randomUUID, createHash } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { PrismaClient } from '@prisma/client';

describe.skipIf(!process.env.TEST_DATABASE_URL)('Simple app with PostgreSQL', () => {
  let db: PrismaClient;
  let app: ReturnType<(typeof import('../src/app.js'))['createApp']>;
  let userId: string;
  let otherId: string;
  let token: string;
  let otherToken: string;
  const email = `test-${randomUUID()}@example.com`;
  const password = 'integration-password-123';

  beforeAll(async () => {
    const url = process.env.TEST_DATABASE_URL!;
    if (!new URL(url).pathname.endsWith('/taskforge_test')) throw new Error('Use the separate taskforge_test database');
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'integration-test-secret-at-least-32-characters';
    process.env.NODE_ENV = 'test';
    db = (await import('../src/db.js')).prisma;
    const argon2 = await import('argon2');
    const passwordHash = await argon2.hash(password);
    userId = (await db.user.create({ data: { email, name: 'Test user', passwordHash } })).id;
    otherId = (await db.user.create({ data: { email: `other-${email}`, name: 'Other user', passwordHash } })).id;
    const { signAccessToken } = await import('../src/lib/tokens.js');
    token = signAccessToken(userId);
    otherToken = signAccessToken(otherId);
    app = (await import('../src/app.js')).createApp();
  }, 30_000);

  beforeEach(async () => {
    await db.task.deleteMany({ where: { userId } });
    await db.refreshToken.deleteMany({ where: { userId } });
  });
  afterAll(async () => {
    if (db) {
      await db.user.deleteMany({ where: { id: { in: [userId, otherId].filter(Boolean) } } });
      await db.$disconnect();
    }
  });

  it('adds, saves, checks, unchecks, and deletes a task', async () => {
    const created = await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: '  Buy milk  ' }).expect(201);
    const id = created.body.item.id;
    expect(created.body.item).toEqual({ id, title: 'Buy milk', done: false, date: null, completedAt: null, weekly: false });
    const list = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.items).toEqual([created.body.item]);
    const checked = await request(app).patch(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).send({ done: true }).expect(200);
    expect(checked.body.item.done).toBe(true);
    expect(Date.parse(checked.body.item.completedAt)).toBeGreaterThan(Date.now() - 30_000);
    await request(app).patch(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).send({ done: false }).expect(200);
    expect((await db.task.findUniqueOrThrow({ where: { id } })).completedAt).toBeNull();
    await request(app).delete(`/api/v1/todos/${id}`).auth(token, { type: 'bearer' }).expect(204);
    expect(await db.task.count({ where: { id } })).toBe(0);
  });

  it('saves a future date and preserves the original completion time on retries', async () => {
    const scheduled = await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' })
      .send({ title: 'Pick up a parcel', date: '2099-06-20' }).expect(201);
    expect(scheduled.body.item.date).toBe('2099-06-20');

    const previous = new Date('2025-12-12T18:45:00.000Z');
    const finished = await db.task.create({ data: { userId, title: 'Finished earlier', status: 'DONE', completedAt: previous } });
    const repeated = await request(app).patch(`/api/v1/todos/${finished.id}`).auth(token, { type: 'bearer' })
      .send({ done: true }).expect(200);
    expect(repeated.body.item.completedAt).toBe(previous.toISOString());

    const history = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(history.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: finished.id, completedAt: previous.toISOString() }),
      expect.objectContaining({ id: scheduled.body.item.id, date: '2099-06-20', completedAt: null }),
    ]));
  });

  it('edits a task and restores it with its original completion date', async () => {
    const completedAt = new Date('2025-12-12T18:45:00.000Z');
    const task = await db.task.create({ data: { userId, title: 'Before', status: 'DONE', completedAt } });
    const url = `/api/v1/todos/${task.id}`;
    const edited = await request(app).patch(url).auth(token, { type: 'bearer' })
      .send({ title: 'After', date: '2099-06-20' }).expect(200);
    expect(edited.body.item).toMatchObject({ title: 'After', date: '2099-06-20', done: true, completedAt: completedAt.toISOString() });
    const deleted = await request(app).delete(`${url}?undo=true`).auth(token, { type: 'bearer' }).expect(200);
    const list = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.items).toEqual([]);
    await request(app).post(`${url}/restore`).auth(otherToken, { type: 'bearer' }).send(deleted.body).expect(404);
    await request(app).post(`${url}/restore`).auth(token, { type: 'bearer' }).send(deleted.body).expect(204);
    const restored = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(restored.body.items).toEqual([edited.body.item]);
  });

  it('keeps weekly completions and creates only one next occurrence, even on retries', async () => {
    const task = await db.task.create({ data: { userId, title: 'Bins' } });
    const url = `/api/v1/todos/${task.id}`;
    const patchTask = (body: object) => request(app).patch(url).auth(token, { type: 'bearer' }).send(body);
    await patchTask({ weekly: true }).expect(400);
    await patchTask({ weekly: true, date: '2026-12-29' }).expect(200);
    await Promise.all([patchTask({ done: true }).expect(200), patchTask({ done: true }).expect(200)]);
    await patchTask({ done: false }).expect(200);
    const finished = await patchTask({ done: true }).expect(200);
    const list = await request(app).get('/api/v1/todos').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items).toEqual(expect.arrayContaining([
      finished.body.item,
      expect.objectContaining({ title: 'Bins', date: '2027-01-05', done: false, weekly: true }),
    ]));
  });

  it('imports a private project and advances the next step after a prerequisite is completed', async () => {
    const auth = { type: 'bearer' as const };
    const payload = { name: 'Deploy', goal: 'Publish the app', tasks: [
      { title: 'Build', milestone: 'Prepare' },
      { title: 'Deploy', milestone: 'Release', dependsOn: [1], date: '2099-01-05' },
    ] };
    await request(app).post('/api/v1/projects').auth(token, auth).send({ ...payload, tasks: [{ title: 'Loop', dependsOn: [1] }] }).expect(400);
    const created = await request(app).post('/api/v1/projects').auth(token, auth).send(payload).expect(201);
    const getProjects = () => request(app).get('/api/v1/projects').auth(token, auth).expect(200);
    const project = (await getProjects()).body.items.find((item: { id: string }) => item.id === created.body.id);
    expect(project.nextTaskId).toBe(project.tasks[0].id);
    expect(project.tasks[1].waitingFor).toEqual(['Build']);
    await request(app).patch(`/api/v1/todos/${project.tasks[1].id}`).auth(token, auth).send({ done: true }).expect(409);
    await request(app).patch(`/api/v1/todos/${project.tasks[0].id}`).auth(token, auth).send({ done: true }).expect(200);
    const updated = (await getProjects()).body.items.find((item: { id: string }) => item.id === created.body.id);
    expect(updated.nextTaskId).toBe(project.tasks[1].id);
    expect(updated.tasks[0].done).toBe(true);
    await request(app).post('/api/v1/projects').auth(token, auth)
      .send({ name: 'Website', goal: 'Launch the site', tasks: [{ title: 'Build' }] }).expect(201);
    const todos = await request(app).get('/api/v1/todos').auth(token, auth).expect(200);
    expect(todos.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: project.tasks[0].id, title: 'Build', projectName: 'Deploy' }),
      expect.objectContaining({ title: 'Build', projectName: 'Website' }),
    ]));
    expect((await request(app).get('/api/v1/projects').auth(otherToken, auth).expect(200)).body.items).toEqual([]);
  });

  it('keeps each account’s list private', async () => {
    const task = await db.task.create({ data: { userId, title: 'Private task' } });
    const list = await request(app).get('/api/v1/todos').auth(otherToken, { type: 'bearer' }).expect(200);
    expect(list.body.items).toEqual([]);
    await request(app).patch(`/api/v1/todos/${task.id}`).auth(otherToken, { type: 'bearer' }).send({ done: true }).expect(404);
    await request(app).delete(`/api/v1/todos/${task.id}`).auth(otherToken, { type: 'bearer' }).expect(404);
    await request(app).get('/api/v1/todos').expect(401);
  });

  it('rejects invalid task data', async () => {
    await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: ' ' }).expect(400);
    await request(app).post('/api/v1/todos').auth(token, { type: 'bearer' }).send({ title: 'Task', priority: 'HIGH' }).expect(400);
    await request(app).patch('/api/v1/todos/missing').auth(token, { type: 'bearer' }).send({ done: true }).expect(404);
  });

  it('preserves older subtasks when their parent is deleted', async () => {
    const parent = await db.task.create({ data: { userId, title: 'Old parent' } });
    const child = await db.task.create({ data: { userId, title: 'Old child', parentId: parent.id } });
    await request(app).delete(`/api/v1/todos/${parent.id}`).auth(token, { type: 'bearer' }).expect(204);
    expect((await db.task.findUniqueOrThrow({ where: { id: child.id } })).parentId).toBeNull();
  });

  it('signs in, restores the session, and signs out', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({}).expect(200);
    const latestCookie = refreshed.headers['set-cookie'][0].split(';')[0];
    const me = await request(app).get('/api/v1/auth/me').auth(refreshed.body.accessToken, { type: 'bearer' }).expect(200);
    expect(me.body.user.email).toBe(email);
    expect(me.body.user.passwordHash).toBeUndefined();
    await request(app).post('/api/v1/auth/logout').set('Cookie', latestCookie).send({}).expect(204);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', latestCookie).send({}).expect(401);
  });

  it('handles concurrent refresh requests without signing out another session', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const other = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const otherCookie = other.headers['set-cookie'][0].split(';')[0];
    const results = await Promise.all([1, 2].map(() => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({})));
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const raw = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1));
    await db.refreshToken.update({ where: { tokenHash: createHash('sha256').update(raw).digest('hex') }, data: { revokedAt: new Date(Date.now() - 20_000) } });
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).send({}).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', otherCookie).send({}).expect(200);
  }, 20_000);

  it('exposes health but not the removed feature routes', async () => {
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/v1/missions').auth(token, { type: 'bearer' }).expect(404);
    await request(app).get('/api/v1/planner/today').auth(token, { type: 'bearer' }).expect(404);
  });
});

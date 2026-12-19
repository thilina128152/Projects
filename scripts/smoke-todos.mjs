import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { PrismaClient } from '@prisma/client';

config();
const base = process.env.SMOKE_ORIGIN || 'http://127.0.0.1:8080';
const database = process.env.DATABASE_URL || `postgresql://${encodeURIComponent(process.env.POSTGRES_USER)}:${encodeURIComponent(process.env.POSTGRES_PASSWORD)}@127.0.0.1:${process.env.DB_PORT || 5433}/${encodeURIComponent(process.env.POSTGRES_DB)}`;
const db = new PrismaClient({ datasources: { db: { url: database } } });
let userId;
let token;
async function api(path, method = 'GET', data) {
  const response = await fetch(`${base}/api/v1${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(15_000),
  });
  assert.ok(response.ok, `${method} ${path}: ${response.status}`);
  return response.status === 204 ? null : response.json();
}
try {
  const html = await fetch(base).then((r) => r.text());
  assert.ok(html.includes('<title>Projects</title>'));
  const script = html.match(/src="([^"]+\.js)"/)[1];
  const bundle = await fetch(new URL(script, base)).then((r) => r.text());
  assert.ok(!bundle.includes('DevOps Missions'));
  assert.ok(!bundle.includes('Hide distractions'));
  const account = await api('/auth/register', 'POST', {
    name: 'Temporary list smoke test', email: `todo-smoke-${randomUUID()}@example.invalid`, password: randomBytes(24).toString('hex'), timezone: 'UTC',
  });
  userId = account.user.id;
  token = account.accessToken;
  const retiredRoute = await fetch(`${base}/api/v1/missions`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(retiredRoute.status, 404);
  const { item } = await api('/todos', 'POST', { title: 'A simple task', date: '2099-06-20' });
  assert.deepEqual(item, { id: item.id, title: 'A simple task', done: false, date: '2099-06-20', completedAt: null, weekly: false });
  assert.equal((await api('/todos')).items.length, 1);
  const checked = (await api(`/todos/${item.id}`, 'PATCH', { done: true })).item;
  assert.equal(checked.done, true);
  assert.ok(Date.parse(checked.completedAt));
  assert.equal((await api('/todos')).items[0].completedAt, checked.completedAt);
  const reopened = (await api(`/todos/${item.id}`, 'PATCH', { done: false })).item;
  assert.equal(reopened.done, false);
  assert.equal(reopened.completedAt, null);
  await api(`/todos/${item.id}`, 'DELETE');
  assert.deepEqual((await api('/todos')).items, []);
  console.log('PASS: simple page, future date, saved completion history, check, uncheck, and delete.');
} finally {
  if (userId) await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
}

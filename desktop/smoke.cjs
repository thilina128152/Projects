const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');
const { startDatabase } = require('./database.cjs');

async function main() {
  const payload = process.argv[2] ? resolve(process.argv[2]) : join(__dirname, '.tmp', 'payload');
  const profile = await mkdtemp(join(__dirname, '.tmp', 'desktop-smoke-'));
  const desktopToken = 'virtual-desktop-smoke-test';
  let db;
  let server;
  let api;

  async function open() {
    db = await startDatabase(profile, payload);
    server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    Object.assign(process.env, {
      DATABASE_URL: db.connectionString + '?connection_limit=4',
      JWT_ACCESS_SECRET: db.jwt, NODE_ENV: 'production', CLIENT_ORIGIN: origin,
    });
    const apiPath = join(payload, 'api.cjs');
    delete require.cache[require.resolve(apiPath)];
    api = require(apiPath);
    server.on('request', await api.createDesktopApp(join(payload, 'web'), origin, desktopToken));
    return origin;
  }

  async function close() {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      server = undefined;
    }
    await api?.prisma.$disconnect();
    api = undefined;
    if (db) {
      await db.stop();
      db = undefined;
    }
  }

  function request(origin, path, options = {}) {
    const headers = { 'X-Projects-Desktop': desktopToken, 'Content-Type': 'application/json' };
    return fetch(origin + path, { ...options, headers, signal: AbortSignal.timeout(5000) });
  }

  try {
    let origin = await open();
    const [buffers] = await api.prisma.$queryRaw`SHOW shared_buffers`;
    const [connections] = await api.prisma.$queryRaw`SHOW max_connections`;
    assert.equal(buffers.shared_buffers, '32MB');
    assert.equal(connections.max_connections, '12');
    assert.equal((await fetch(origin)).status, 403);
    assert.equal((await request(origin, '/')).status, 200);
    assert.equal((await request(origin, '/api/v1/auth/me')).status, 200);
    assert.equal((await request(origin, '/api/v1/auth/login', { method: 'POST' })).status, 404);
    const result = await request(origin, '/api/v1/todos', { method: 'POST', body: JSON.stringify({ title: 'Saved offline' }) });
    assert.equal(result.status, 201);
    await close();
    origin = await open();
    const { items } = await (await request(origin, '/api/v1/todos')).json();
    assert.equal(items[0].title, 'Saved offline');
    console.log('Desktop guest workspace and task persistence passed.');
  } finally {
    await close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

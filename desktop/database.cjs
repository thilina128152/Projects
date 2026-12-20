const { randomBytes } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } = require('node:fs/promises');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { Client } = require('pg');

const exec = promisify(execFile);
const host = '127.0.0.1';

async function freePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function readSecrets(data) {
  const file = join(data, 'desktop-secrets.json');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const secrets = { password: randomBytes(32).toString('hex'), jwt: randomBytes(32).toString('hex') };
    await writeFile(file, JSON.stringify(secrets), { flag: 'wx', mode: 0o600 });
    return secrets;
  }
}

async function bootstrap(connectionString, schemaFile) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const { rows: [row] } = await client.query("SELECT to_regclass('public.projects_desktop_schema') AS installed");
    if (row.installed) return;
    const schema = await readFile(schemaFile, 'utf8');
    await client.query('BEGIN');
    await client.query(schema);
    await client.query('CREATE TABLE projects_desktop_schema (version integer PRIMARY KEY)');
    await client.query('INSERT INTO projects_desktop_schema (version) VALUES (1)');
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}

async function startDatabase(data, payload) {
  await mkdir(data, { recursive: true });
  const bin = join(payload, 'postgres', 'native', 'bin');
  const cluster = join(data, 'database');
  const secrets = await readSecrets(data);

  function pg(command, args) {
    return exec(join(bin, command + '.exe'), args, { windowsHide: true, timeout: 70_000 });
  }

  async function stop() {
    await pg('pg_ctl', ['stop', '-D', cluster, '-m', 'fast', '-w', '-t', '20']);
  }

  try {
    await access(join(cluster, 'PG_VERSION'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const temp = await mkdtemp(join(data, 'database-init-'));
    try {
      const passwordFile = join(temp, 'password.txt');
      const initialized = join(temp, 'cluster');
      await writeFile(passwordFile, secrets.password, { mode: 0o600 });
      await pg('initdb', ['-D', initialized, '--username=projects', '--auth=scram-sha-256',
        '--encoding=UTF8', '--locale=C', '--pwfile', passwordFile]);
      await rename(initialized, cluster);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }

  const mayBeRunning = await access(join(cluster, 'postmaster.pid')).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  if (mayBeRunning) {
    const running = await pg('pg_ctl', ['status', '-D', cluster]).then(() => true, (error) => {
      if (error.code === 3) return false;
      throw error;
    });
    if (running) await stop();
  }

  const port = await freePort();
  const connectionString = `postgresql://projects:${secrets.password}@${host}:${port}/postgres`;
  try {
    const starter = spawn(join(bin, 'pg_ctl.exe'), [
      'start', '-D', cluster, '-l', join(data, 'postgres.log'), '-w', '-t', '45',
      '-o', `-h ${host} -p ${port} -c shared_buffers=32MB -c max_connections=12`,
    ], { windowsHide: true, stdio: 'ignore' });
    const [exitCode] = await once(starter, 'exit');
    if (exitCode !== 0) throw new Error('The local PostgreSQL server did not start. See postgres.log for details.');
    await bootstrap(connectionString, join(payload, 'schema.sql'));
    return { connectionString, jwt: secrets.jwt, stop };
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}

module.exports = { startDatabase };

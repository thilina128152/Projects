import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { config as loadEnv } from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
loadEnv({ path: resolve(root, '.env') });
const port = Number(process.env.WEB_PORT || 8080);
const dbPort = Number(process.env.DB_PORT || 5433);
if (![port, dbPort].every((n) => Number.isInteger(n) && n > 0 && n <= 65535)) throw new Error('WEB_PORT and DB_PORT must be valid port numbers');
if (!process.env.POSTGRES_USER || !process.env.POSTGRES_PASSWORD || !process.env.POSTGRES_DB || (process.env.JWT_ACCESS_SECRET?.length ?? 0) < 32) {
  throw new Error('Copy .env.example to .env and configure the database credentials and a JWT secret of at least 32 characters');
}
const cache = resolve(root, '.cache/npm');
const temp = resolve(root, '.tmp');
await Promise.all([mkdir(cache, { recursive: true }), mkdir(temp, { recursive: true })]);
const origin = `http://localhost:${port}`;
const env = { ...process.env, npm_config_cache: cache, TMP: temp, TEMP: temp,
  DATABASE_URL: `postgresql://${encodeURIComponent(process.env.POSTGRES_USER)}:${encodeURIComponent(process.env.POSTGRES_PASSWORD)}@127.0.0.1:${dbPort}/${encodeURIComponent(process.env.POSTGRES_DB)}`,
  CLIENT_ORIGIN: origin, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '4000' };
function run(command, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? resolveRun() : reject(new Error(`${command} exited with code ${code}`)));
  });
}
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
try {
  await run('docker', ['compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.dev.yml', 'up', 'db', '--detach', '--wait', '--wait-timeout', '120']);
  await run(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--schema', 'apps/api/prisma/schema.prisma']);
  if (process.platform === 'win32') await run('cmd.exe', ['/d', '/s', '/c', 'npm.cmd run build']);
  else await run('npm', ['run', 'build']);
  const api = spawn(process.execPath, ['apps/api/dist/server.js'], { cwd: root, env, stdio: 'inherit', windowsHide: true });
  children.push(api);
  api.on('error', (error) => { console.error(error.message); stop(1); });
  api.on('exit', () => { if (!stopping) stop(1); });
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (stopping) throw new Error('API stopped before it was ready');
    ready = await fetch('http://127.0.0.1:4000/api/health', { signal: AbortSignal.timeout(2000) }).then((r) => r.ok).catch(() => false);
    if (ready) break;
    await new Promise((done) => setTimeout(done, 500));
  }
  if (!ready) throw new Error('API did not become healthy');
  const web = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: resolve(root, 'apps/web'), env, stdio: 'inherit', windowsHide: true });
  children.push(web);
  web.on('error', (error) => { console.error(error.message); stop(1); });
  web.on('exit', () => { if (!stopping) stop(1); });
  console.log(`\nProjects is running at ${origin}\nPress Ctrl+C to stop the app. Database data is preserved.\n`);
} catch (error) {
  console.error(`Could not start Projects: ${error.message}`);
  stop(1);
}

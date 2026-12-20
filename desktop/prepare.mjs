import { execFileSync } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const desktop = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(desktop, '..');
const modules = resolve(root, 'node_modules');
const payload = resolve(desktop, '.tmp', 'payload');
const packages = ['@prisma/client', '.prisma/client', 'argon2', '@phc/format', 'node-gyp-build'];
const prisma = resolve(modules, 'prisma', 'build', 'index.js');
const schema = resolve(root, 'apps/api/prisma/schema.prisma');

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Build the Windows installer on an x64 Windows machine.');
}

function runNode(script, args) {
  execFileSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit' });
}

runNode(prisma, ['generate', '--schema', schema]);
runNode(resolve(modules, 'vite/bin/vite.js'), ['build', 'apps/web']);

await rm(payload, { recursive: true, force: true });
await mkdir(payload, { recursive: true });
await build({
  entryPoints: [resolve(desktop, 'api.ts')],
  outfile: resolve(payload, 'api.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['@prisma/client', 'argon2'],
});

const schemaSql = execFileSync(process.execPath, [
  prisma, 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schema, '--script',
], { cwd: root, encoding: 'utf8' });
await writeFile(resolve(payload, 'schema.sql'), schemaSql);
await cp(resolve(root, 'apps/web/dist'), resolve(payload, 'web'), { recursive: true });
for (const name of packages) {
  await cp(resolve(modules, name), resolve(payload, 'node_modules', name), {
    recursive: true,
    // Prisma can leave a temporary engine next to the real DLL if a build was interrupted.
    filter: (path) => !/\.tmp\d+$/.test(path),
  });
}
await cp(resolve(desktop, 'node_modules/@embedded-postgres/windows-x64'), resolve(payload, 'postgres'), {
  recursive: true,
  // The database and its command-line launcher do not use the graphical wxWidgets libraries.
  filter: (path) => !/^wx(?:base|msw).*\.dll$/i.test(basename(path)),
});

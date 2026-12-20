import express from 'express';
import { createApp } from '../apps/api/src/app.js';
import { prisma } from '../apps/api/src/db.js';
import { signAccessToken } from '../apps/api/src/lib/tokens.js';
export { prisma };

export async function createDesktopApp(webRoot: string, origin: string, desktopToken: string) {
  const email = 'local-workspace@projects.invalid';
  const workspace = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Local workspace', passwordHash: '' },
  });
  const host = new URL(origin).host;
  const app = express();
  const api = createApp();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (req.get('host') !== host || req.get('x-projects-desktop') !== desktopToken) {
      res.sendStatus(403);
      return;
    }
    if (req.path.startsWith('/api/v1/auth/') && req.path !== '/api/v1/auth/me') {
      res.sendStatus(404);
    } else if (req.path.startsWith('/api/')) {
      req.headers.authorization = `Bearer ${signAccessToken(workspace.id)}`;
      api(req, res);
    } else {
      next();
    }
  });
  app.use(express.static(webRoot));
  return app;
}

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { prisma } from './db.js';
import { todosRouter } from './routes/todos.js';
import { projectsRouter } from './routes/projects.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    prisma.$queryRaw`SELECT 1`.then(() => res.json({ ok: true })).catch(() => res.status(503).json({ ok: false }));
  });

  const v1 = express.Router();
  v1.use('/auth', authRouter);
  v1.use(requireAuth);
  v1.use('/todos', todosRouter);
  v1.use('/projects', projectsRouter);
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

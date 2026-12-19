import { config } from './config.js';
import { createApp } from './app.js';
import { prisma } from './db.js';

const server = createApp().listen(config.PORT, config.HOST, () => console.log(`TaskForge API listening on ${config.HOST}:${config.PORT}`));

const shutdown = async () => {
  const timeout = setTimeout(() => process.exit(1), 15_000);
  timeout.unref();
  server.close(async () => {
    await prisma.$disconnect();
    clearTimeout(timeout);
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

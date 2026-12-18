import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/db';
import { startScheduler } from './jobs/scheduler';

const app = createApp();
const task = startScheduler();

const server = app.listen(env.port, () => {
  console.log(`Campus360 API server listening on http://localhost:${env.port}`);
});

async function shutdown() {
  console.log('Shutting down Campus360 server...');
  task.stop();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

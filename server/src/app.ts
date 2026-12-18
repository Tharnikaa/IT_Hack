import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import analyticsRoutes from './routes/analytics.routes';
import authRoutes from './routes/auth.routes';
import bookingsRoutes from './routes/bookings.routes';
import buildingsRoutes from './routes/buildings.routes';
import classroomsRoutes from './routes/classrooms.routes';
import issuesRoutes from './routes/issues.routes';
import notificationsRoutes from './routes/notifications.routes';
import usersRoutes from './routes/users.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  // Serve classroom photos statically (issue images are NEVER served publicly)
  const classroomUploadsDir = path.join(env.uploadDir, 'classrooms');
  fs.mkdirSync(classroomUploadsDir, { recursive: true });
  app.use(
    '/uploads/classrooms',
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      next();
    },
    express.static(classroomUploadsDir)
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'campus360-server', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', usersRoutes);
  app.use('/api', buildingsRoutes);
  app.use('/api', classroomsRoutes);
  app.use('/api/bookings', bookingsRoutes);
  app.use('/api', issuesRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/notifications', notificationsRoutes);

  app.use(errorHandler);
  return app;
}

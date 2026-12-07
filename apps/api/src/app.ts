import cors from 'cors';
import express from 'express';
import { MySqlAuthSessionRepository } from './auth/sessionRepository.js';
import type { AuthSessionRepository } from './auth/sessionRepository.js';
import { errorHandler } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { activitiesRouter } from './routes/activities.js';
import { cardsRouter } from './routes/cards.js';
import { childrenRouter } from './routes/children.js';
import { healthRouter } from './routes/health.js';
import { progressRouter } from './routes/progress.js';
import { schedulesRouter } from './routes/schedules.js';
import { settingsRouter } from './routes/settings.js';
import { tasksRouter } from './routes/tasks.js';
import { MySqlUserRepository } from './users/mysqlUserRepository.js';
import type { UserRepository } from './users/userRepository.js';
import { MySqlGroup5Repository } from './group5/repository.js';
import type { Group5Repository } from './group5/repository.js';

export function createApp(
  users: UserRepository = new MySqlUserRepository(),
  group5: Group5Repository = new MySqlGroup5Repository(),
  sessions: AuthSessionRepository = new MySqlAuthSessionRepository(),
) {
  const app = express();
  app.disable('x-powered-by');
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
  app.use((req, res, next) => {
    const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const sameOrigin = `${forwardedProto || req.protocol}://${req.get('host')}`;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
      && req.headers.origin && req.headers.origin !== frontendOrigin && req.headers.origin !== sameOrigin) {
      res.status(403).json({ error: 'Request origin is not allowed' });
      return;
    }
    next();
  });
  app.use(cors({
    credentials: true,
    origin: (origin, callback) => {
      callback(null, !origin || origin === frontendOrigin);
    },
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter(users, sessions));
  app.use('/api/children', childrenRouter(users, sessions));
  app.use('/api/activities', activitiesRouter(users, sessions));
  app.use('/api/schedules', schedulesRouter(users, sessions));
  app.use('/api/tasks', tasksRouter(users, sessions));
  app.use('/api/cards', cardsRouter(users, group5, sessions));
  app.use('/api/progress', progressRouter(users, sessions));
  app.use('/api/settings', settingsRouter(users, group5, sessions));
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(errorHandler);
  return app;
}

export const app = createApp();

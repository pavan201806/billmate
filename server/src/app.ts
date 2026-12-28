import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { getAllowedOrigins } from './config/env';
import { getDatabaseStatus } from './database/mongoose';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createAuthRouter, type AuthRouterDeps } from './modules/auth';

export interface CreateAppOptions {
  auth?: AuthRouterDeps;
  registerExtraRoutes?: (app: Express) => void;
}

export const createApp = (options: CreateAppOptions = {}): Express => {
  const application = express();
  const allowedOriginsProvider = options.auth?.allowedOriginsProvider ?? getAllowedOrigins;

  application.use(helmet());
  application.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowed = allowedOriginsProvider();
        if (allowed.includes(origin.replace(/\/$/, ''))) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  application.use(cookieParser());
  application.use(express.json({ limit: '1mb' }));

  application.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'billmate-server',
      database: getDatabaseStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  application.use('/api/v1/auth', createAuthRouter(options.auth));

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(application);
  }

  application.use(notFoundHandler);
  application.use(errorHandler);

  return application;
};

export const app = createApp();

import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env } from './config/env';

export const app = express();

app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
  }),
);
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'billmate-server',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

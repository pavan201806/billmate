import { app } from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './database/mongoose';

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();
  } catch (err) {
    console.error(
      'Failed to connect to MongoDB:',
      err instanceof Error ? err.message : 'Unknown error',
    );
    if (env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }

  if (!env.JWT_ACCESS_SECRET) {
    console.warn('JWT_ACCESS_SECRET is not set yet. Required before enabling authentication APIs.');
  }

  const server = app.listen(env.PORT, () => {
    console.log(`BillMate server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.info(`Received ${signal}. Shutting down gracefully...`);
    server.close(() => {
      void disconnectDatabase().finally(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

void startServer();

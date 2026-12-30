import { app } from './app';
import { env, getAllowedOrigins } from './config/env';
import { connectDatabase, disconnectDatabase } from './database/mongoose';

const startServer = async (): Promise<void> => {
  try {
    const connected = await connectDatabase();
    if (!connected && env.NODE_ENV === 'production') {
      console.error('MongoDB connection is required in production. Exiting.');
      process.exit(1);
    }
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

  if (env.NODE_ENV === 'production') {
    const origins = getAllowedOrigins();
    const onlyLocalhost = origins.every((origin) =>
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin),
    );
    if (onlyLocalhost) {
      console.warn(
        'WARNING: Only localhost origin is configured in production. Set CLIENT_ORIGIN or ALLOWED_ORIGINS to your deployed frontend URL.',
      );
    }
  }

  const host = '0.0.0.0';
  const server = app.listen(env.PORT, host, () => {
    console.log(`BillMate server listening on ${host}:${env.PORT} (env: ${env.NODE_ENV})`);
  });

  const shutdown = (signal: string): void => {
    console.info(`Received ${signal}. Shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error('Graceful shutdown timed out. Forcing exit.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(() => {
      clearTimeout(forceTimer);
      void disconnectDatabase().finally(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

void startServer();

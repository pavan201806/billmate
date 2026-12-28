import mongoose from 'mongoose';
import { env } from '../config/env';

export type DatabaseStatus = 'connected' | 'connecting' | 'disconnecting' | 'disconnected';

const READY_STATE_MAP: Record<number, DatabaseStatus> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export const getDatabaseStatus = (): DatabaseStatus => {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? 'disconnected';
};

export interface ConnectDatabaseOptions {
  autoIndex?: boolean;
}

export const connectDatabase = async (
  uri: string | undefined = env.MONGODB_URI,
  options: ConnectDatabaseOptions = {},
): Promise<boolean> => {
  if (!uri) {
    console.warn('MONGODB_URI is not configured. Skipping database connection.');
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: options.autoIndex ?? env.NODE_ENV !== 'production',
  });

  const { host, name } = mongoose.connection;
  console.info(`MongoDB connected (host: ${host}, db: ${name})`);
  return true;
};

export const disconnectDatabase = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.info('MongoDB disconnected.');
  }
};

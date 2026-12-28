import { connectDatabase, disconnectDatabase } from '../database/mongoose';
import { ProductCategory } from '../models';

/**
 * Development/staging-only demo seed guard.
 * Strictly refuses to run in production environments.
 */
const run = async (): Promise<void> => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seedDemo.ts is strictly forbidden when NODE_ENV=production.');
  }
  const connected = await connectDatabase(undefined, { autoIndex: false });
  if (!connected) {
    console.error('[SeedDemo] MONGODB_URI must be configured in server/.env.');
    process.exitCode = 1;
    return;
  }
  try {
    const count = await ProductCategory.countDocuments({});
    console.info(`[SeedDemo] Connected cleanly. Existing product categories: ${count}.`);
    console.info(
      '[SeedDemo] Use `npm run seed --prefix server` to provision initial business & OWNER account.',
    );
  } finally {
    await disconnectDatabase();
  }
};

run().catch((err) => {
  console.error('[SeedDemo] Aborted:', err instanceof Error ? err.message : 'Unknown error');
  process.exitCode = 1;
});

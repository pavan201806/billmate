import type { IndexDescription } from 'mongodb';
import mongoose from 'mongoose';
import {
  applyMissingIndexes,
  compareModelIndexes,
  extractDeclaredIndexes,
} from '../database/indexManager';
import { connectDatabase, disconnectDatabase } from '../database/mongoose';
// Ensure all registered models are imported before inspecting indexes.
import {
  AuditLog,
  Beat,
  Business,
  Counter,
  CreditAdjustment,
  Customer,
  DemoSeedRecord,
  IdempotencyKey,
  Invoice,
  PasswordResetToken,
  Payment,
  PaymentAllocation,
  Product,
  ProductCategory,
  Purchase,
  Refund,
  Role,
  SalesReturn,
  Session,
  StaffUser,
  StockAdjustment,
  StockAudit,
  StockMovement,
} from '../models';

const REGISTERED_MODELS: mongoose.Model<unknown>[] = [
  Business as unknown as mongoose.Model<unknown>,
  Role as unknown as mongoose.Model<unknown>,
  StaffUser as unknown as mongoose.Model<unknown>,
  Session as unknown as mongoose.Model<unknown>,
  PasswordResetToken as unknown as mongoose.Model<unknown>,
  AuditLog as unknown as mongoose.Model<unknown>,
  Counter as unknown as mongoose.Model<unknown>,
  DemoSeedRecord as unknown as mongoose.Model<unknown>,
  IdempotencyKey as unknown as mongoose.Model<unknown>,
  Beat as unknown as mongoose.Model<unknown>,
  ProductCategory as unknown as mongoose.Model<unknown>,
  Product as unknown as mongoose.Model<unknown>,
  Customer as unknown as mongoose.Model<unknown>,
  Invoice as unknown as mongoose.Model<unknown>,
  Payment as unknown as mongoose.Model<unknown>,
  PaymentAllocation as unknown as mongoose.Model<unknown>,
  Purchase as unknown as mongoose.Model<unknown>,
  StockAudit as unknown as mongoose.Model<unknown>,
  StockAdjustment as unknown as mongoose.Model<unknown>,
  SalesReturn as unknown as mongoose.Model<unknown>,
  CreditAdjustment as unknown as mongoose.Model<unknown>,
  Refund as unknown as mongoose.Model<unknown>,
  StockMovement as unknown as mongoose.Model<unknown>,
];

const run = async (): Promise<void> => {
  const applyMode = process.argv.includes('--apply');
  const checkOnly =
    !applyMode || process.argv.includes('--check') || process.argv.includes('--dry-run');

  // Keep autoIndex strictly off for all CLI modes so --check/--dry-run remain read-only even in dev.
  const connected = await connectDatabase(undefined, { autoIndex: false });
  if (!connected) {
    console.error('MONGODB_URI must be configured in server/.env before running index sync.');
    process.exitCode = 1;
    return;
  }

  let hasConflicts = false;

  try {
    console.info(
      `[Indexes] Mode: ${applyMode && !checkOnly ? 'APPLY (create missing only, never drop)' : 'CHECK (read-only)'}`,
    );

    for (const model of REGISTERED_MODELS) {
      const collectionName = model.collection.collectionName;
      const declared = extractDeclaredIndexes(model);

      let existing: IndexDescription[] = [];
      try {
        existing = await model.collection.indexes();
      } catch (err) {
        // Collection may not exist yet (NamespaceNotFound = code 26)
        const code = (err as { code?: number }).code;
        if (code === 26) {
          existing = [];
        } else {
          throw err;
        }
      }

      const diff = compareModelIndexes(collectionName, declared, existing);
      console.info(
        `  • ${collectionName}: ${diff.unchanged.length} unchanged, ${diff.missing.length} missing, ${diff.conflicts.length} conflict(s), ${diff.extra.length} extra`,
      );

      for (const extra of diff.extra) {
        console.warn(
          `    [EXTRA] "${extra.name}" exists in MongoDB but is not declared in schema (preserved — not dropped).`,
        );
      }

      for (const conflict of diff.conflicts) {
        hasConflicts = true;
        console.error(`    [CONFLICT] "${conflict.name}": ${conflict.reason}`);
        console.error(`      Declared: ${JSON.stringify(conflict.declared.key)}`);
        console.error(`      Existing: ${JSON.stringify(conflict.existing.key)}`);
      }

      if (diff.missing.length > 0) {
        if (applyMode && !checkOnly && diff.conflicts.length === 0) {
          const created = await applyMissingIndexes(model, diff);
          console.info(`    [CREATED] ${created.join(', ')}`);
        } else if (applyMode && !checkOnly && diff.conflicts.length > 0) {
          console.error(
            `    [SKIPPED] Missing indexes skipped for "${collectionName}" until conflicts are resolved manually.`,
          );
        } else {
          console.info(`    [MISSING] ${diff.missing.map((m) => m.name).join(', ')}`);
        }
      }
    }

    if (hasConflicts) {
      console.error(
        '[Indexes] Index conflicts detected. Resolve manually in MongoDB Atlas/Shell before retrying.',
      );
      process.exitCode = 1;
    } else {
      console.info('[Indexes] Completed cleanly with no conflicts.');
    }
  } finally {
    await disconnectDatabase();
  }
};

run().catch((err: unknown) => {
  console.error('[Indexes] Failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exitCode = 1;
});

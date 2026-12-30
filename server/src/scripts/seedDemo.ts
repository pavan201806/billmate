import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import mongoose, { type Types } from 'mongoose';
import { env } from '../config/env';
import { connectDatabase, disconnectDatabase } from '../database/mongoose';
import { runInTransaction } from '../database/transaction';
import {
  Beat,
  Business,
  CreditAdjustment,
  Customer,
  DemoSeedRecord,
  Invoice,
  Payment,
  PaymentAllocation,
  Product,
  ProductCategory,
  Purchase,
  Refund,
  SalesReturn,
  StaffUser,
  StockMovement,
} from '../models';
import {
  buildDemoDataset,
  checkDemoSeedSafety,
  DEMO_SEED_KEY,
  DEMO_SUPPLIERS,
} from './demoSeedConfig';
import { runReconciliation } from './reconcile';

type Mode = 'seed' | 'status' | 'reset';

const COLLECTION_MODEL_MAP: readonly { name: string; model: mongoose.Model<unknown> }[] = [
  { name: 'beats', model: Beat as unknown as mongoose.Model<unknown> },
  { name: 'product_categories', model: ProductCategory as unknown as mongoose.Model<unknown> },
  { name: 'products', model: Product as unknown as mongoose.Model<unknown> },
  { name: 'customers', model: Customer as unknown as mongoose.Model<unknown> },
  { name: 'purchases', model: Purchase as unknown as mongoose.Model<unknown> },
  { name: 'invoices', model: Invoice as unknown as mongoose.Model<unknown> },
  { name: 'payments', model: Payment as unknown as mongoose.Model<unknown> },
  { name: 'payment_allocations', model: PaymentAllocation as unknown as mongoose.Model<unknown> },
  { name: 'sales_returns', model: SalesReturn as unknown as mongoose.Model<unknown> },
  { name: 'credit_adjustments', model: CreditAdjustment as unknown as mongoose.Model<unknown> },
  { name: 'refunds', model: Refund as unknown as mongoose.Model<unknown> },
  { name: 'stock_movements', model: StockMovement as unknown as mongoose.Model<unknown> },
];

const parseMode = (): Mode => {
  if (process.argv.includes('--status')) return 'status';
  if (process.argv.includes('--reset')) return 'reset';
  return 'seed';
};

const promptConfirmation = async (question: string, expected: string): Promise<boolean> => {
  if (process.argv.includes('--confirm') || process.argv.includes('--yes')) {
    return true;
  }
  if (!stdin.isTTY) {
    console.error(
      `[SeedDemo] Interactive confirmation required. Re-run in a TTY or pass --confirm.`,
    );
    return false;
  }
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await rl.question(`${question} `)).trim();
    return answer === expected;
  } finally {
    rl.close();
  }
};

const getTrackedCounts = async (
  businessId?: Types.ObjectId,
): Promise<{ total: number; byCollection: Record<string, number> }> => {
  const match: Record<string, unknown> = { seedKey: DEMO_SEED_KEY };
  if (businessId) match.businessId = businessId;

  const grouped = await DemoSeedRecord.aggregate<{ _id: string; count: number }>([
    { $match: match },
    { $group: { _id: '$collectionName', count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  const byCollection: Record<string, number> = {};
  let total = 0;
  for (const row of grouped) {
    byCollection[row._id] = row.count;
    total += row.count;
  }
  return { total, byCollection };
};

const printCountsTable = (label: string, counts: Record<string, number>): void => {
  console.info(`\n${label}:`);
  const entries = Object.entries(counts);
  if (entries.length === 0) {
    console.info('  (none)');
    return;
  }
  for (const [col, count] of entries) {
    console.info(`  • ${col.padEnd(22)} : ${count}`);
  }
};

const resolveTargetTenant = async (): Promise<{
  businessId: Types.ObjectId;
  businessName: string;
  businessCode: string;
  actorStaffId: Types.ObjectId;
  actorName: string;
}> => {
  const codeArg = process.argv.find((a) => a.startsWith('--business='))?.split('=')[1];
  const business = codeArg
    ? await Business.findOne({ code: codeArg.trim().toUpperCase() }).lean()
    : await Business.findOne({ status: 'ACTIVE' }).sort({ createdAt: 1 }).lean();

  if (!business) {
    throw new Error(
      'No active business tenant found. Run `npm run seed --prefix server` first to create a business and OWNER account.',
    );
  }

  const staff =
    (await StaffUser.findOne({ businessId: business._id, status: 'ACTIVE' })
      .sort({ createdAt: 1 })
      .lean()) ?? null;

  if (!staff) {
    throw new Error(
      `No active staff user found for business "${business.code}". Provision an OWNER account first.`,
    );
  }

  return {
    businessId: business._id,
    businessName: business.name,
    businessCode: business.code,
    actorStaffId: staff._id,
    actorName: staff.fullName,
  };
};

const runStatus = async (dbName: string): Promise<void> => {
  console.info(`[SeedDemo] Status check`);
  console.info(`  Environment : ${env.NODE_ENV}`);
  console.info(`  Database    : ${dbName}`);
  console.info(`  Seed Key    : ${DEMO_SEED_KEY}`);

  const { total, byCollection } = await getTrackedCounts();
  if (total === 0) {
    console.info('\nDemo data status: NOT SEEDED (0 tracked records).');
    return;
  }

  console.info(`\nDemo data status: SEEDED (${total} tracked records).`);
  printCountsTable('Tracked demo records by collection', byCollection);

  const findings = await runReconciliation();
  if (findings.length === 0) {
    console.info('\nReconciliation: PASS (0 drift findings).');
  } else {
    console.error(`\nReconciliation: FAIL (${findings.length} drift finding(s)).`);
  }
};

const runSeed = async (dbName: string): Promise<void> => {
  const tenant = await resolveTargetTenant();
  const existing = await getTrackedCounts(tenant.businessId);

  console.info('\n=== BillMate Demo Seed Pre-Seed Summary ===');
  console.info(`  Environment : ${env.NODE_ENV}`);
  console.info(`  Database    : ${dbName}`);
  console.info(`  Seed Key    : ${DEMO_SEED_KEY}`);
  console.info(`  Tenant      : ${tenant.businessName} (Code: ${tenant.businessCode})`);
  console.info(`  Actor Staff : ${tenant.actorName}`);
  console.info(`  Suppliers   : ${DEMO_SUPPLIERS.length} (embedded on Purchase bills)`);
  console.info('  Planned     : 3 beats, 8 categories, 36 products, 22 customers, 16 purchases,');
  console.info('                68 invoices (paid/partial/unpaid + 1 cancelled), payments,');
  console.info('                3 sales returns, credit adjustments, refunds & stock movements.');

  if (existing.total > 0) {
    console.info(
      `\n[SeedDemo] Demo seed "${DEMO_SEED_KEY}" is already present (${existing.total} tracked records).`,
    );
    printCountsTable('Existing tracked records', existing.byCollection);
    console.info('No duplicates created. Use `npm run seed:demo:reset` first to re-seed.');
    return;
  }

  const confirmed = await promptConfirmation(
    `\nType YES to insert ${DEMO_SEED_KEY} demo records into database "${dbName}":`,
    'YES',
  );
  if (!confirmed) {
    console.info('[SeedDemo] Cancelled by user. No records were written.');
    return;
  }

  const dataset = buildDemoDataset({
    businessId: tenant.businessId,
    actorStaffId: tenant.actorStaffId,
    actorName: tenant.actorName,
  });

  const collectionWrites: Array<{
    name: string;
    model: mongoose.Model<unknown>;
    docs: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  }> = [
    { name: 'beats', model: Beat as unknown as mongoose.Model<unknown>, docs: dataset.beats },
    {
      name: 'product_categories',
      model: ProductCategory as unknown as mongoose.Model<unknown>,
      docs: dataset.categories,
    },
    {
      name: 'products',
      model: Product as unknown as mongoose.Model<unknown>,
      docs: dataset.products,
    },
    {
      name: 'customers',
      model: Customer as unknown as mongoose.Model<unknown>,
      docs: dataset.customers,
    },
    {
      name: 'purchases',
      model: Purchase as unknown as mongoose.Model<unknown>,
      docs: dataset.purchases,
    },
    {
      name: 'invoices',
      model: Invoice as unknown as mongoose.Model<unknown>,
      docs: dataset.invoices,
    },
    {
      name: 'payments',
      model: Payment as unknown as mongoose.Model<unknown>,
      docs: dataset.payments,
    },
    {
      name: 'payment_allocations',
      model: PaymentAllocation as unknown as mongoose.Model<unknown>,
      docs: dataset.paymentAllocations,
    },
    {
      name: 'sales_returns',
      model: SalesReturn as unknown as mongoose.Model<unknown>,
      docs: dataset.salesReturns,
    },
    {
      name: 'credit_adjustments',
      model: CreditAdjustment as unknown as mongoose.Model<unknown>,
      docs: dataset.creditAdjustments,
    },
    {
      name: 'refunds',
      model: Refund as unknown as mongoose.Model<unknown>,
      docs: dataset.refunds,
    },
    {
      name: 'stock_movements',
      model: StockMovement as unknown as mongoose.Model<unknown>,
      docs: dataset.stockMovements,
    },
  ];

  await runInTransaction(async (session) => {
    const trackingDocs: Array<{
      seedKey: string;
      businessId: Types.ObjectId;
      collectionName: string;
      documentId: Types.ObjectId;
      createdAt: Date;
    }> = [];

    const now = new Date();
    for (const entry of collectionWrites) {
      if (entry.docs.length === 0) continue;
      // Insert with strict schema validation and session participation.
      await entry.model.insertMany(entry.docs, { session, ordered: true });
      for (const doc of entry.docs) {
        trackingDocs.push({
          seedKey: DEMO_SEED_KEY,
          businessId: tenant.businessId,
          collectionName: entry.name,
          documentId: doc._id,
          createdAt: now,
        });
      }
    }

    await DemoSeedRecord.insertMany(trackingDocs, { session, ordered: true });
  });

  const postCounts = await getTrackedCounts(tenant.businessId);
  console.info(`\n[SeedDemo] Seeded ${postCounts.total} tracked documents successfully.`);
  printCountsTable('Seeded record counts', postCounts.byCollection);

  const findings = await runReconciliation();
  if (findings.length === 0) {
    console.info('\n[SeedDemo] Post-seed reconciliation: PASS (0 drift findings).');
  } else {
    console.error(`\n[SeedDemo] Post-seed reconciliation: FAIL (${findings.length} finding(s)).`);
    process.exitCode = 1;
  }
};

const runReset = async (dbName: string): Promise<void> => {
  const existing = await getTrackedCounts();
  console.info('\n=== BillMate Demo Seed Reset Preview ===');
  console.info(`  Environment : ${env.NODE_ENV}`);
  console.info(`  Database    : ${dbName}`);
  console.info(`  Seed Key    : ${DEMO_SEED_KEY}`);
  printCountsTable('ONLY these tracked demo records will be deleted', existing.byCollection);
  console.info(
    '  Protected   : Existing user records, counters, indexes, users & tenants are NEVER touched.',
  );

  if (existing.total === 0) {
    console.info('\n[SeedDemo] Nothing to delete. No demo records found.');
    return;
  }

  const confirmed = await promptConfirmation(
    `\nType RESET to permanently delete ONLY these ${existing.total} tracked demo records from "${dbName}":`,
    'RESET',
  );
  if (!confirmed) {
    console.info('[SeedDemo] Reset cancelled by user. No records were deleted.');
    return;
  }

  const allTracking = await DemoSeedRecord.find({ seedKey: DEMO_SEED_KEY }).lean();
  const idsByCollection = new Map<string, Types.ObjectId[]>();
  const bizIdsSet = new Set<string>();
  for (const rec of allTracking) {
    const arr = idsByCollection.get(rec.collectionName) ?? [];
    arr.push(rec.documentId);
    idsByCollection.set(rec.collectionName, arr);
    bizIdsSet.add(rec.businessId.toString());
  }
  const bizIds = Array.from(bizIdsSet).map((id) => new mongoose.Types.ObjectId(id));

  const deletedCounts: Record<string, number> = {};

  await runInTransaction(async (session) => {
    // Delete in reverse dependency order using native collection driver so immutable
    // ledger delete hooks do not block cleaning up ONLY verified tracked demo IDs.
    for (let i = COLLECTION_MODEL_MAP.length - 1; i >= 0; i -= 1) {
      const { name, model } = COLLECTION_MODEL_MAP[i];
      const ids = idsByCollection.get(name);
      if (!ids || ids.length === 0) continue;
      const res = await model.collection.deleteMany(
        { _id: { $in: ids }, businessId: { $in: bizIds } },
        { session },
      );
      deletedCounts[name] = res.deletedCount;
    }

    await DemoSeedRecord.deleteMany({ seedKey: DEMO_SEED_KEY }, { session });
  });

  console.info('\n[SeedDemo] Reset completed. Real user data, users & tenants remain intact.');
  printCountsTable('Deleted demo records', deletedCounts);
};

const run = async (): Promise<void> => {
  const mode = parseMode();

  if (env.NODE_ENV === 'production') {
    throw new Error('seedDemo.ts is strictly forbidden when NODE_ENV=production.');
  }

  const connected = await connectDatabase(undefined, { autoIndex: false });
  if (!connected) {
    console.error('[SeedDemo] MONGODB_URI must be configured in server/.env.');
    process.exitCode = 1;
    return;
  }

  try {
    const dbName = mongoose.connection.name;
    const extraForbidden = (process.env.DEMO_SEED_FORBIDDEN_DBS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const safety = checkDemoSeedSafety({
      nodeEnv: env.NODE_ENV,
      dbName,
      extraForbiddenDbs: extraForbidden,
    });
    if (!safety.safe) {
      throw new Error(safety.reason ?? 'Unsafe target database.');
    }

    if (mode === 'status') {
      await runStatus(dbName);
    } else if (mode === 'reset') {
      await runReset(dbName);
    } else {
      await runSeed(dbName);
    }
  } finally {
    await disconnectDatabase();
  }
};

run().catch((err) => {
  console.error('[SeedDemo] Aborted:', err instanceof Error ? err.message : 'Unknown error');
  process.exitCode = 1;
});

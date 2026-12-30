import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import mongoose, { Types } from 'mongoose';
import {
  AuditLog,
  Business,
  Counter,
  Customer,
  IdempotencyKey,
  Invoice,
  Payment,
  PaymentAllocation,
  Product,
  ProductCategory,
  Role,
  StaffUser,
  StockMovement,
} from '../../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../../src/modules/auth/auth.constants';
import { mongooseInvoicesRepository } from '../../src/modules/invoices/invoices.repository';
import { createInvoicesService } from '../../src/modules/invoices/invoices.service';
import {
  mongoosePaymentsRepository,
  type PaymentsRepository,
} from '../../src/modules/payments/payments.repository';
import {
  createPaymentsService,
  derivePaymentStatus,
} from '../../src/modules/payments/payments.service';
import { counterService } from '../../src/services/counter.service';
import { idempotencyService } from '../../src/services/idempotency.service';
import type { AuthContext } from '../../src/types/auth';
import { getIndianFinancialYearPeriod } from '../../src/utils/billing';
import { hashPassword } from '../../src/utils/password';

const FORBIDDEN_DB_NAMES = new Set([
  '',
  'admin',
  'local',
  'config',
  'test', // Explicitly forbidden because Atlas defaults to `test` (used as dev DB in this project).
  'billmate',
  'billmate_prod',
  'billmate_dev',
  'prod',
  'production',
  'main',
  'dev',
  'development',
]);

const SAFE_TEST_DB_PATTERN = /(^|[-_])(test|testing|integration|ci)([-_]|$)/i;

const assertSafeTestDatabaseName = (dbName: string): void => {
  const normalized = dbName.trim().toLowerCase();
  if (
    FORBIDDEN_DB_NAMES.has(normalized) ||
    normalized === 'test' ||
    !SAFE_TEST_DB_PATTERN.test(normalized) ||
    normalized.includes('prod')
  ) {
    throw new Error(
      `Refusing to run integration tests against non-test database "${dbName}". ` +
        'Use a dedicated database name containing "test" or "integration" (for example: billmate_integration_test). ' +
        'Bare "test" is explicitly rejected for safety.',
    );
  }
};

const extractDatabaseNameFromUri = (uri: string): string => {
  try {
    const parsed = new URL(uri);
    const dbPath = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    return decodeURIComponent(dbPath);
  } catch {
    throw new Error('MONGODB_TEST_URI is not a valid MongoDB connection URI.');
  }
};

const safeHostOfUri = (uri: string): string => {
  try {
    const parsed = new URL(uri);
    return parsed.hostname;
  } catch {
    return 'unknown-host';
  }
};

const testUri = process.env.MONGODB_TEST_URI?.trim() ?? '';
const hasTestUri = testUri.length > 0;

if (!hasTestUri) {
  console.warn(
    '[Integration] MONGODB_TEST_URI is not set. Skipping real MongoDB replica-set tests. ' +
      'Set MONGODB_TEST_URI to a dedicated disposable replica-set test database (e.g. billmate_integration_test) to execute.',
  );
}

const cleanupTestBusiness = async (businessId: Types.ObjectId): Promise<void> => {
  const db = mongoose.connection.db;
  if (!db) return;
  assertSafeTestDatabaseName(mongoose.connection.name);
  const filter = { businessId };
  await Promise.all([
    db.collection('payment_allocations').deleteMany(filter),
    db.collection('payments').deleteMany(filter),
    db.collection('stock_movements').deleteMany(filter),
    db.collection('invoices').deleteMany(filter),
    db.collection('audit_logs').deleteMany(filter),
    db.collection('idempotency_keys').deleteMany(filter),
    db.collection('counters').deleteMany(filter),
    db.collection('products').deleteMany(filter),
    db.collection('product_categories').deleteMany(filter),
    db.collection('customers').deleteMany(filter),
    db.collection('staff_users').deleteMany(filter),
    db.collection('roles').deleteMany(filter),
    db.collection('businesses').deleteOne({ _id: businessId }),
  ]);
};

const createFixture = async (opts?: { initialStock?: number; sellingPricePaise?: number }) => {
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  const business = await Business.create({
    name: `Integration Test Mart ${suffix}`,
    code: `IT${suffix}`,
    status: 'ACTIVE',
  });

  const role = await Role.create({
    businessId: business._id,
    key: 'OWNER',
    name: 'Owner',
    defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    isSystem: true,
  });

  const passwordHash = await hashPassword('IntegrationPass123!');
  const user = await StaffUser.create({
    businessId: business._id,
    roleId: role._id,
    fullName: 'Integration Tester',
    username: `it.${suffix.toLowerCase()}`,
    phone: '9876543210',
    passwordHash,
    grantedPermissions: [],
    revokedPermissions: [],
    status: 'ACTIVE',
  });

  const category = await ProductCategory.create({
    businessId: business._id,
    name: 'Integration Grocery',
    normalizedName: 'integration grocery',
    slug: 'integration-grocery',
    isActive: true,
    createdBy: user._id,
    updatedBy: user._id,
  });

  const product = await Product.create({
    businessId: business._id,
    name: 'Test Sunflower Oil 1L',
    normalizedName: 'test sunflower oil 1l',
    sku: `IT-OIL-${suffix}`,
    categoryId: category._id,
    category: category.name,
    purchasePricePaise: 8000,
    sellingPricePaise: opts?.sellingPricePaise ?? 10000, // ₹100.00 (0% GST => ₹100 total)
    taxRatePercent: 0,
    unit: 'Bottle',
    availableStock: opts?.initialStock ?? 20,
    lowStockThreshold: 2,
    status: 'ACTIVE',
    createdBy: user._id,
    updatedBy: user._id,
  });

  const customer = await Customer.create({
    businessId: business._id,
    customerCode: `IT-${suffix}`,
    name: 'Integration Customer',
    normalizedName: 'integration customer',
    phone: '9876543211',
    customerType: 'RETAIL',
    openingBalancePaise: 0,
    status: 'ACTIVE',
    createdBy: user._id,
    updatedBy: user._id,
  });

  const auth: AuthContext = {
    userId: user._id.toString(),
    businessId: business._id.toString(),
    sessionId: new Types.ObjectId().toHexString(),
    roleKey: 'OWNER',
    permissions: [...ROLE_DEFAULT_PERMISSIONS.OWNER],
  };

  return { business, user, product, customer, auth };
};

const assertLedgerConsistency = async (businessId: Types.ObjectId) => {
  const invoices = await Invoice.find({ businessId }).lean();
  for (const inv of invoices) {
    const allocs = await PaymentAllocation.find({
      businessId,
      invoiceId: inv._id,
    }).lean();
    const allocatedSum = allocs.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    assert.equal(
      inv.amountPaidPaise,
      allocatedSum,
      `Invoice ${inv.invoiceNumber} amountPaidPaise (${inv.amountPaidPaise}) !== allocation sum (${allocatedSum})`,
    );
    const collectible = Math.max(0, inv.grandTotalPaise - inv.returnedCreditPaise);
    const expectedBalance =
      inv.invoiceStatus === 'CANCELLED' ? 0 : Math.max(0, collectible - inv.amountPaidPaise);
    assert.equal(
      inv.effectiveBalanceDuePaise,
      expectedBalance,
      `Invoice ${inv.invoiceNumber} balance mismatch`,
    );
    if (inv.invoiceStatus === 'ACTIVE') {
      assert.equal(
        inv.paymentStatus,
        derivePaymentStatus(inv.amountPaidPaise, inv.effectiveBalanceDuePaise),
        `Invoice ${inv.invoiceNumber} paymentStatus mismatch`,
      );
    }
  }
};

describe(
  'Real MongoDB Replica-Set — Atomic Checkout Integration',
  { skip: !hasTestUri ? 'MONGODB_TEST_URI is not configured.' : false },
  () => {
    const createdBusinessIds: Types.ObjectId[] = [];
    const invoicesService = createInvoicesService({
      repo: mongooseInvoicesRepository,
      paymentsRepo: mongoosePaymentsRepository,
      counterService,
      idempotencyService,
    });
    const paymentsService = createPaymentsService({
      repo: mongoosePaymentsRepository,
      counterService,
      idempotencyService,
    });
    const todayDate = new Date().toISOString().slice(0, 10);
    const fyPeriod = getIndianFinancialYearPeriod(new Date());

    before(async () => {
      // Strictly validate URI database name BEFORE opening any connection.
      const uriDbName = extractDatabaseNameFromUri(testUri);
      assertSafeTestDatabaseName(uriDbName);

      mongoose.set('strictQuery', true);
      await mongoose.connect(testUri, {
        serverSelectionTimeoutMS: 10000,
        autoIndex: false,
      });

      // Double-check resolved database name post-connect.
      assertSafeTestDatabaseName(mongoose.connection.name);
      console.info(
        `[Integration] Connected to disposable test DB "${mongoose.connection.name}" on host "${safeHostOfUri(testUri)}"`,
      );

      // Verify replica-set / sharded cluster multi-document transaction capability.
      const hello = (await mongoose.connection.db!.admin().command({ hello: 1 })) as {
        setName?: string;
        msg?: string;
      };
      const supportsTransactions = Boolean(hello.setName) || hello.msg === 'isdbgrid';
      if (!supportsTransactions) {
        await mongoose.disconnect();
        throw new Error(
          'Connected MongoDB instance is standalone and does not support multi-document transactions. ' +
            'Start a replica set (--replSet) or use a disposable Atlas test cluster.',
        );
      }

      // Ensure unique indexes exist for concurrency & idempotency tests on the dedicated test DB.
      await Promise.all([
        Counter.createIndexes(),
        IdempotencyKey.createIndexes(),
        Invoice.createIndexes(),
        Payment.createIndexes(),
        PaymentAllocation.createIndexes(),
        Product.createIndexes(),
        StockMovement.createIndexes(),
        AuditLog.createIndexes(),
      ]);
    });

    after(async () => {
      try {
        for (const bid of createdBusinessIds) {
          await cleanupTestBusiness(bid);
        }
      } finally {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.disconnect();
        }
      }
    });

    it('1. creates unpaid invoice without payment or allocation records', async () => {
      const fx = await createFixture();
      createdBusinessIds.push(fx.business._id);

      const res = await invoicesService.createInvoice(
        fx.auth,
        {
          customerId: fx.customer._id.toString(),
          items: [{ productId: fx.product._id.toString(), quantity: 2 }],
          discountPaise: 0,
          paymentMethod: 'CASH',
        },
        `it-unpaid-${crypto.randomUUID()}`,
        '127.0.0.1',
      );

      assert.equal(res.statusCode, 201);
      assert.equal(res.invoice.grandTotalPaise, 20000);
      assert.equal(res.invoice.amountPaidPaise, 0);
      assert.equal(res.invoice.effectiveBalanceDuePaise, 20000);
      assert.equal(res.invoice.paymentStatus, 'PENDING');
      assert.equal(res.invoice.initialPaymentReceipt, undefined);

      const [updatedProduct, paymentCount, allocCount, moveCount] = await Promise.all([
        Product.findById(fx.product._id).lean(),
        Payment.countDocuments({ businessId: fx.business._id }),
        PaymentAllocation.countDocuments({ businessId: fx.business._id }),
        StockMovement.countDocuments({ businessId: fx.business._id, movementType: 'SALE_OUT' }),
      ]);
      assert.equal(updatedProduct?.availableStock, 18);
      assert.equal(paymentCount, 0);
      assert.equal(allocCount, 0);
      assert.equal(moveCount, 1);

      await assertLedgerConsistency(fx.business._id);
    });

    it('2. completes atomic full-payment checkout inside a single MongoDB transaction', async () => {
      const fx = await createFixture();
      createdBusinessIds.push(fx.business._id);

      const res = await invoicesService.createInvoice(
        fx.auth,
        {
          customerId: fx.customer._id.toString(),
          items: [{ productId: fx.product._id.toString(), quantity: 3 }],
          discountPaise: 0,
          paymentMethod: 'UPI',
          initialPayment: {
            amountPaise: 30000,
            paymentMethod: 'UPI',
            paymentDate: todayDate,
            transactionReference: 'UTR-IT-FULL-01',
          },
        },
        `it-full-${crypto.randomUUID()}`,
        '127.0.0.1',
      );

      assert.equal(res.statusCode, 201);
      assert.equal(res.invoice.paymentStatus, 'PAID');
      assert.equal(res.invoice.amountPaidPaise, 30000);
      assert.equal(res.invoice.effectiveBalanceDuePaise, 0);
      assert.ok(res.invoice.initialPaymentReceipt?.receiptReference.startsWith(`REC-${fyPeriod}-`));

      const [updatedProduct, payments, allocs, audits] = await Promise.all([
        Product.findById(fx.product._id).lean(),
        Payment.find({ businessId: fx.business._id }).lean(),
        PaymentAllocation.find({ businessId: fx.business._id }).lean(),
        AuditLog.find({ businessId: fx.business._id }).lean(),
      ]);
      assert.equal(updatedProduct?.availableStock, 17);
      assert.equal(payments.length, 1);
      assert.equal(allocs.length, 1);
      assert.equal(allocs[0].allocatedAmountPaise, 30000);
      const actions = new Set(audits.map((a) => a.action));
      assert.ok(actions.has('INVOICE_CREATED'));
      assert.ok(actions.has('PAYMENT_RECORDED'));

      await assertLedgerConsistency(fx.business._id);
    });

    it('3 & 4. completes partial-payment checkout and settles remaining balance via Payment-In', async () => {
      const fx = await createFixture();
      createdBusinessIds.push(fx.business._id);

      const checkout = await invoicesService.createInvoice(
        fx.auth,
        {
          customerId: fx.customer._id.toString(),
          items: [{ productId: fx.product._id.toString(), quantity: 5 }],
          discountPaise: 0,
          paymentMethod: 'CASH',
          initialPayment: {
            amountPaise: 20050, // ₹200.50 integer paise
            paymentMethod: 'CASH',
            paymentDate: todayDate,
          },
        },
        `it-partial-${crypto.randomUUID()}`,
        '127.0.0.1',
      );
      assert.equal(checkout.invoice.paymentStatus, 'PARTIAL');
      assert.equal(checkout.invoice.amountPaidPaise, 20050);
      assert.equal(checkout.invoice.effectiveBalanceDuePaise, 29950);

      const settle = await paymentsService.createPayment(
        fx.auth,
        {
          amountPaise: 29950,
          paymentMethod: 'BANK_TRANSFER',
          paymentDate: todayDate,
          allocations: [{ invoiceId: checkout.invoice.id, amountPaise: 29950 }],
        },
        `it-settle-${crypto.randomUUID()}`,
        '127.0.0.1',
      );
      assert.equal(settle.statusCode, 201);
      assert.equal(settle.result.updatedInvoices[0].paymentStatus, 'PAID');
      assert.equal(settle.result.updatedInvoices[0].amountPaidPaise, 50000);
      assert.equal(settle.result.updatedInvoices[0].effectiveBalanceDuePaise, 0);

      const paymentCount = await Payment.countDocuments({ businessId: fx.business._id });
      const allocCount = await PaymentAllocation.countDocuments({ businessId: fx.business._id });
      assert.equal(paymentCount, 2);
      assert.equal(allocCount, 2);

      await assertLedgerConsistency(fx.business._id);
    });

    it('5. rolls back invoice, stock, movements, counters, and audit logs when payment write fails', async () => {
      const fx = await createFixture({ initialStock: 10 });
      createdBusinessIds.push(fx.business._id);

      const failingPaymentsRepo: PaymentsRepository = {
        ...mongoosePaymentsRepository,
        createPayment: async () => {
          throw new Error('Injected real MongoDB rollback failure');
        },
      };
      const failingService = createInvoicesService({
        repo: mongooseInvoicesRepository,
        paymentsRepo: failingPaymentsRepo,
        counterService,
        idempotencyService,
      });

      await assert.rejects(
        () =>
          failingService.createInvoice(
            fx.auth,
            {
              customerId: fx.customer._id.toString(),
              items: [{ productId: fx.product._id.toString(), quantity: 4 }],
              discountPaise: 0,
              paymentMethod: 'CASH',
              initialPayment: {
                amountPaise: 20000,
                paymentMethod: 'CASH',
                paymentDate: todayDate,
              },
            },
            `it-rollback-${crypto.randomUUID()}`,
            '127.0.0.1',
          ),
        /Injected real MongoDB rollback failure/,
      );

      const [productAfter, invCount, payCount, allocCount, moveCount, auditCount, counterCount] =
        await Promise.all([
          Product.findById(fx.product._id).lean(),
          Invoice.countDocuments({ businessId: fx.business._id }),
          Payment.countDocuments({ businessId: fx.business._id }),
          PaymentAllocation.countDocuments({ businessId: fx.business._id }),
          StockMovement.countDocuments({ businessId: fx.business._id }),
          AuditLog.countDocuments({ businessId: fx.business._id }),
          Counter.countDocuments({ businessId: fx.business._id }),
        ]);

      assert.equal(productAfter?.availableStock, 10, 'Stock deduction was not rolled back');
      assert.equal(invCount, 0, 'Invoice was not rolled back');
      assert.equal(payCount, 0, 'Payment was not rolled back');
      assert.equal(allocCount, 0, 'Payment allocation was not rolled back');
      assert.equal(moveCount, 0, 'Stock movement was not rolled back');
      assert.equal(auditCount, 0, 'Audit logs were not rolled back');
      assert.equal(counterCount, 0, 'Counter increments were not rolled back');
    });

    it('6. replays identical idempotent checkout without duplicates and rejects changed payload', async () => {
      const fx = await createFixture({ initialStock: 10 });
      createdBusinessIds.push(fx.business._id);
      const idemKey = `it-idem-${crypto.randomUUID()}`;
      const payload = {
        customerId: fx.customer._id.toString(),
        items: [{ productId: fx.product._id.toString(), quantity: 2 }],
        discountPaise: 0,
        paymentMethod: 'UPI' as const,
        initialPayment: {
          amountPaise: 20000,
          paymentMethod: 'UPI' as const,
          paymentDate: todayDate,
        },
      };

      const first = await invoicesService.createInvoice(fx.auth, payload, idemKey, '127.0.0.1');
      const replay = await invoicesService.createInvoice(fx.auth, payload, idemKey, '127.0.0.1');

      assert.equal(first.replayed, false);
      assert.equal(replay.replayed, true);
      assert.equal(replay.invoice.invoiceNumber, first.invoice.invoiceNumber);
      assert.equal(
        replay.invoice.initialPaymentReceipt?.receiptReference,
        first.invoice.initialPaymentReceipt?.receiptReference,
      );

      await assert.rejects(
        () =>
          invoicesService.createInvoice(
            fx.auth,
            {
              ...payload,
              initialPayment: { ...payload.initialPayment, amountPaise: 10000 },
            },
            idemKey,
            '127.0.0.1',
          ),
        /IDEMPOTENCY_KEY_REUSED|different request payload/i,
      );

      const [productAfter, invCount, payCount, allocCount] = await Promise.all([
        Product.findById(fx.product._id).lean(),
        Invoice.countDocuments({ businessId: fx.business._id }),
        Payment.countDocuments({ businessId: fx.business._id }),
        PaymentAllocation.countDocuments({ businessId: fx.business._id }),
      ]);
      assert.equal(productAfter?.availableStock, 8);
      assert.equal(invCount, 1);
      assert.equal(payCount, 1);
      assert.equal(allocCount, 1);

      await assertLedgerConsistency(fx.business._id);
    });

    it('7. allocates unique sequential invoice numbers under concurrent checkouts', async () => {
      const fx = await createFixture({ initialStock: 20 });
      createdBusinessIds.push(fx.business._id);

      const outcomes = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          invoicesService.createInvoice(
            fx.auth,
            {
              customerId: fx.customer._id.toString(),
              items: [{ productId: fx.product._id.toString(), quantity: 1 }],
              discountPaise: 0,
              paymentMethod: 'CASH',
              initialPayment: {
                amountPaise: 10000,
                paymentMethod: 'CASH',
                paymentDate: todayDate,
              },
            },
            `it-conc-inv-${idx}-${crypto.randomUUID()}`,
            '127.0.0.1',
          ),
        ),
      );

      const numbers = new Set(outcomes.map((o) => o.invoice.invoiceNumber));
      const receipts = new Set(
        outcomes.map((o) => o.invoice.initialPaymentReceipt?.receiptReference),
      );
      assert.equal(numbers.size, 5);
      assert.equal(receipts.size, 5);

      const productAfter = await Product.findById(fx.product._id).lean();
      assert.equal(productAfter?.availableStock, 15);
      await assertLedgerConsistency(fx.business._id);
    });

    it('8 & 9. prevents concurrent payment over-allocation and preserves ledger consistency', async () => {
      const fx = await createFixture({ initialStock: 5, sellingPricePaise: 100000 }); // ₹1,000
      createdBusinessIds.push(fx.business._id);

      const invRes = await invoicesService.createInvoice(
        fx.auth,
        {
          customerId: fx.customer._id.toString(),
          items: [{ productId: fx.product._id.toString(), quantity: 1 }],
          discountPaise: 0,
          paymentMethod: 'CASH',
        },
        `it-conc-base-${crypto.randomUUID()}`,
        '127.0.0.1',
      );
      const invoiceId = invRes.invoice.id;

      const settled = await Promise.allSettled([
        paymentsService.createPayment(
          fx.auth,
          {
            amountPaise: 100000,
            paymentMethod: 'CASH',
            paymentDate: todayDate,
            allocations: [{ invoiceId, amountPaise: 100000 }],
          },
          `it-conc-pay-a-${crypto.randomUUID()}`,
          '127.0.0.1',
        ),
        paymentsService.createPayment(
          fx.auth,
          {
            amountPaise: 100000,
            paymentMethod: 'UPI',
            paymentDate: todayDate,
            allocations: [{ invoiceId, amountPaise: 100000 }],
          },
          `it-conc-pay-b-${crypto.randomUUID()}`,
          '127.0.0.1',
        ),
      ]);

      const succeeded = settled.filter((r) => r.status === 'fulfilled');
      const rejected = settled.filter((r) => r.status === 'rejected');
      assert.equal(succeeded.length, 1, 'Exactly one concurrent full payment must succeed');
      assert.equal(rejected.length, 1, 'Competing concurrent full payment must be rejected');

      await assertLedgerConsistency(fx.business._id);
    });
  },
);

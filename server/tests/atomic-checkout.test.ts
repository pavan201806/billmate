import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  CreateInvoiceRecordInput,
  CustomerLookupRecord,
  InvoiceRecord,
  InvoicesRepository,
  ProductLookupRecord,
  StockMovementEntryInput,
} from '../src/modules/invoices';
import type {
  CreatePaymentRecordInput,
  PaymentInvoiceSnapshot,
  PaymentRecord,
  PaymentsRepository,
} from '../src/modules/payments';
import type { AuditEntryInput } from '../src/services/audit.service';
import { createCounterService, type CounterStore } from '../src/services/counter.service';
import {
  createIdempotencyService,
  type IdempotencyRecord,
  type IdempotencyReclaimCondition,
  type IdempotencyRepository,
} from '../src/services/idempotency.service';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'atomic-checkout-test-secret-32-chars-min!!';

const clone = <T>(val: T): T => structuredClone(val);

class InMemoryIdempotencyRepository implements IdempotencyRepository {
  public records = new Map<string, IdempotencyRecord>();
  private keyOf = (b: string, k: string) => `${b}::${k}`;

  async findByBusinessAndKey(businessId: string, key: string) {
    const rec = this.records.get(this.keyOf(businessId, key));
    return rec ? clone(rec) : null;
  }

  async insertProcessing(data: {
    businessId: string;
    staffUserId: string;
    key: string;
    operation: string;
    requestHash: string;
    lockToken: string;
    lockedAt: Date;
    expiresAt: Date;
  }) {
    const k = this.keyOf(data.businessId, data.key);
    const existing = this.records.get(k);
    if (existing) return { created: false, record: clone(existing) };
    const created: IdempotencyRecord = {
      id: new Types.ObjectId().toHexString(),
      ...data,
      status: 'PROCESSING',
      responseStatusCode: null,
      responseBody: null,
    };
    this.records.set(k, created);
    return { created: true, record: clone(created) };
  }

  async reclaimRecord(
    businessId: string,
    key: string,
    condition: IdempotencyReclaimCondition,
    data: {
      staffUserId: string;
      operation: string;
      requestHash: string;
      lockToken: string;
      lockedAt: Date;
      expiresAt: Date;
    },
  ) {
    const rec = this.records.get(this.keyOf(businessId, key));
    if (
      !rec ||
      rec.status !== condition.expectedStatus ||
      rec.lockToken !== condition.expectedLockToken
    ) {
      return null;
    }
    Object.assign(rec, data, {
      status: 'PROCESSING',
      responseStatusCode: null,
      responseBody: null,
    });
    return clone(rec);
  }

  async markCompleted(
    businessId: string,
    key: string,
    responseStatusCode: number,
    responseBody: Record<string, unknown> | null,
    lockToken?: string,
  ) {
    const rec = this.records.get(this.keyOf(businessId, key));
    if (!rec || rec.status !== 'PROCESSING') return false;
    if (lockToken !== undefined && rec.lockToken !== lockToken) return false;
    rec.status = 'COMPLETED';
    rec.responseStatusCode = responseStatusCode;
    rec.responseBody = responseBody ? clone(responseBody) : null;
    rec.lockToken = null;
    return true;
  }

  async markFailed(businessId: string, key: string, lockToken?: string) {
    const rec = this.records.get(this.keyOf(businessId, key));
    if (!rec || rec.status !== 'PROCESSING') return false;
    if (lockToken !== undefined && rec.lockToken !== lockToken) return false;
    rec.status = 'FAILED';
    rec.lockToken = null;
    return true;
  }

  async verifyAndExtendLock(businessId: string, key: string, lockToken: string, now: Date) {
    const rec = this.records.get(this.keyOf(businessId, key));
    if (!rec || rec.status !== 'PROCESSING' || rec.lockToken !== lockToken) return false;
    rec.lockedAt = new Date(now);
    return true;
  }
}

class SharedAtomicStore {
  public customers = new Map<string, CustomerLookupRecord & { businessId: string }>();
  public products = new Map<string, ProductLookupRecord & { businessId: string }>();
  public invoices = new Map<string, InvoiceRecord>();
  public movements: Array<StockMovementEntryInput & { businessId: string }> = [];
  public payments = new Map<string, Omit<PaymentRecord, 'allocations'>>();
  public allocations: Array<{
    businessId: string;
    paymentId: string;
    invoiceId: string;
    allocatedAmountPaise: number;
  }> = [];
  public auditLogs: AuditEntryInput[] = [];
  public failNextCreatePayment = false;

  snapshot() {
    return {
      products: clone(this.products),
      invoices: clone(this.invoices),
      movements: clone(this.movements),
      payments: clone(this.payments),
      allocations: clone(this.allocations),
      auditLogs: clone(this.auditLogs),
    };
  }

  restore(snap: ReturnType<SharedAtomicStore['snapshot']>) {
    this.products = snap.products;
    this.invoices = snap.invoices;
    this.movements = snap.movements;
    this.payments = snap.payments;
    this.allocations = snap.allocations;
    this.auditLogs = snap.auditLogs;
  }

  createInvoicesRepo(): InvoicesRepository {
    return {
      findActiveOrAnyCustomerById: async (businessId, customerId) => {
        const c = this.customers.get(customerId);
        return c && c.businessId === businessId ? { ...c } : null;
      },
      findProductById: async (businessId, productId) => {
        const p = this.products.get(productId);
        return p && p.businessId === businessId ? { ...p } : null;
      },
      decrementProductStockAtomic: async (businessId, productId, quantity) => {
        const p = this.products.get(productId);
        if (!p || p.businessId !== businessId || p.status !== 'ACTIVE') return null;
        if (p.availableStock < quantity) return null;
        p.availableStock -= quantity;
        return p.availableStock;
      },
      incrementProductStockAtomic: async (businessId, productId, quantity) => {
        const p = this.products.get(productId);
        if (!p || p.businessId !== businessId) return null;
        p.availableStock += quantity;
        return p.availableStock;
      },
      createInvoice: async (businessId, data: CreateInvoiceRecordInput) => {
        const nowIso = data.invoiceDate.toISOString();
        const record: InvoiceRecord = {
          id: new Types.ObjectId().toHexString(),
          businessId,
          invoiceNumber: data.invoiceNumber,
          customerId: data.customerId,
          customerSnapshot: clone(data.customerSnapshot),
          invoiceDate: nowIso,
          businessDateKey: data.businessDateKey,
          items: clone(data.items),
          subtotalPaise: data.subtotalPaise,
          discountPaise: data.discountPaise,
          taxableAmountPaise: data.taxableAmountPaise,
          taxPaise: data.taxPaise,
          grandTotalPaise: data.grandTotalPaise,
          initialPaymentMethod: data.initialPaymentMethod,
          invoiceStatus: 'ACTIVE',
          cancelledAt: null,
          cancelReason: null,
          amountPaidPaise: 0,
          returnedCreditPaise: 0,
          effectiveBalanceDuePaise: data.grandTotalPaise,
          paymentStatus: data.grandTotalPaise === 0 ? 'PAID' : 'PENDING',
          createdBy: data.createdBy,
          createdByName: data.createdByName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.invoices.set(record.id, record);
        return clone(record);
      },
      listInvoices: async (businessId) => {
        const items = Array.from(this.invoices.values())
          .filter((i) => i.businessId === businessId)
          .map((i) => clone(i));
        return {
          items,
          totalItems: items.length,
          summary: {
            totalCount: items.length,
            totalSalesPaise: items.reduce((s, i) => s + i.grandTotalPaise, 0),
            paidCount: items.filter((i) => i.paymentStatus === 'PAID').length,
            paidPercent: 0,
            partialCount: items.filter((i) => i.paymentStatus === 'PARTIAL').length,
            partialPercent: 0,
            pendingCount: items.filter((i) => i.paymentStatus === 'PENDING').length,
            pendingBalancePaise: items.reduce((s, i) => s + i.effectiveBalanceDuePaise, 0),
          },
        };
      },
      findInvoiceById: async (businessId, invoiceId) => {
        const rec = this.invoices.get(invoiceId);
        return rec && rec.businessId === businessId ? clone(rec) : null;
      },
      markInvoiceCancelled: async (businessId, invoiceId, _cancelledBy, cancelledAt, reason) => {
        const rec = this.invoices.get(invoiceId);
        if (!rec || rec.businessId !== businessId) return null;
        if (
          rec.invoiceStatus !== 'ACTIVE' ||
          rec.amountPaidPaise > 0 ||
          rec.returnedCreditPaise > 0
        ) {
          return null;
        }
        rec.invoiceStatus = 'CANCELLED';
        rec.cancelledAt = cancelledAt.toISOString();
        rec.cancelReason = reason;
        rec.effectiveBalanceDuePaise = 0;
        rec.updatedAt = cancelledAt.toISOString();
        return clone(rec);
      },
      createStockMovements: async (businessId, entries) => {
        for (const entry of entries) {
          this.movements.push({ ...clone(entry), businessId });
        }
      },
      createAuditLog: async (entry) => {
        this.auditLogs.push(clone(entry));
      },
    };
  }

  createPaymentsRepo(): PaymentsRepository {
    const toSnapshot = (inv: InvoiceRecord): PaymentInvoiceSnapshot => ({
      id: inv.id,
      businessId: inv.businessId,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerSnapshot: clone(inv.customerSnapshot),
      grandTotalPaise: inv.grandTotalPaise,
      amountPaidPaise: inv.amountPaidPaise,
      returnedCreditPaise: inv.returnedCreditPaise,
      effectiveBalanceDuePaise: inv.effectiveBalanceDuePaise,
      paymentStatus: inv.paymentStatus,
      invoiceStatus: inv.invoiceStatus,
    });
    const hydrate = (p: Omit<PaymentRecord, 'allocations'>): PaymentRecord => ({
      ...clone(p),
      allocations: this.allocations
        .filter((a) => a.businessId === p.businessId && a.paymentId === p.id)
        .map((a) => ({
          invoiceId: a.invoiceId,
          invoiceNumber: this.invoices.get(a.invoiceId)?.invoiceNumber ?? 'UNKNOWN',
          allocatedAmountPaise: a.allocatedAmountPaise,
        })),
    });

    return {
      findInvoiceForPayment: async (businessId, invoiceId) => {
        const inv = this.invoices.get(invoiceId);
        return inv && inv.businessId === businessId ? toSnapshot(inv) : null;
      },
      sumAllocatedForInvoice: async (businessId, invoiceId) => {
        return this.allocations
          .filter((a) => a.businessId === businessId && a.invoiceId === invoiceId)
          .reduce((s, a) => s + a.allocatedAmountPaise, 0);
      },
      updateInvoicePaymentSummaryAtomic: async (
        businessId,
        invoiceId,
        expectedAmountPaidPaise,
        expectedReturnedCreditPaise,
        nextAmountPaidPaise,
        nextEffectiveBalanceDuePaise,
        nextPaymentStatus,
      ) => {
        const inv = this.invoices.get(invoiceId);
        if (!inv || inv.businessId !== businessId || inv.invoiceStatus !== 'ACTIVE') return null;
        if (
          inv.amountPaidPaise !== expectedAmountPaidPaise ||
          inv.returnedCreditPaise !== expectedReturnedCreditPaise
        ) {
          return null;
        }
        inv.amountPaidPaise = nextAmountPaidPaise;
        inv.effectiveBalanceDuePaise = nextEffectiveBalanceDuePaise;
        inv.paymentStatus = nextPaymentStatus;
        return toSnapshot(inv);
      },
      createPayment: async (businessId, data: CreatePaymentRecordInput) => {
        if (this.failNextCreatePayment) {
          this.failNextCreatePayment = false;
          throw new Error('Simulated payment persistence failure');
        }
        const id = new Types.ObjectId().toHexString();
        const rec: Omit<PaymentRecord, 'allocations'> = {
          id,
          businessId,
          receiptReference: data.receiptReference,
          customerId: data.customerId,
          customerSnapshot: clone(data.customerSnapshot),
          amountPaise: data.amountPaise,
          paymentMethod: data.paymentMethod,
          paymentDate: data.paymentDate,
          paidAt: data.paidAt.toISOString(),
          ...(data.transactionReference ? { transactionReference: data.transactionReference } : {}),
          ...(data.notes ? { notes: data.notes } : {}),
          recordedBy: data.recordedBy,
          recordedByName: data.recordedByName,
          status: 'POSTED',
          createdAt: data.paidAt.toISOString(),
        };
        this.payments.set(id, rec);
        return clone(rec);
      },
      createAllocations: async (businessId, paymentId, allocations) => {
        for (const a of allocations) {
          this.allocations.push({ businessId, paymentId, ...a });
        }
      },
      listPayments: async (businessId) => {
        const items = Array.from(this.payments.values())
          .filter((p) => p.businessId === businessId)
          .map(hydrate);
        return { items, totalItems: items.length };
      },
      findPaymentById: async (businessId, paymentId) => {
        const rec = this.payments.get(paymentId);
        return rec && rec.businessId === businessId ? hydrate(rec) : null;
      },
      getCollectionsSummary: async (businessId) => {
        const invs = Array.from(this.invoices.values()).filter(
          (i) => i.businessId === businessId && i.invoiceStatus === 'ACTIVE',
        );
        const pays = Array.from(this.payments.values()).filter(
          (p) => p.businessId === businessId && p.status === 'POSTED',
        );
        return {
          totalOutstandingPaise: invs.reduce((s, i) => s + i.effectiveBalanceDuePaise, 0),
          totalCollectedPaise: pays.reduce((s, p) => s + p.amountPaise, 0),
          pendingCount: invs.filter((i) => i.paymentStatus === 'PENDING').length,
          partialCount: invs.filter((i) => i.paymentStatus === 'PARTIAL').length,
          outstandingInvoiceCount: invs.filter((i) => i.effectiveBalanceDuePaise > 0).length,
        };
      },
      createAuditLog: async (entry) => {
        this.auditLogs.push(clone(entry));
      },
    };
  }
}

const parseCookies = (setCookieHeader: string[]): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const raw of setCookieHeader) {
    const [pair] = raw.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
  }
  return map;
};

describe('Atomic Checkout (POST /api/v1/invoices with optional initialPayment)', () => {
  let authRepo: InMemoryAuthRepository;
  let sharedStore: SharedAtomicStore;
  let idemRepo: InMemoryIdempotencyRepository;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;

  let ownerPassHash: string;
  let billingOnlyPassHash: string;

  let ownerTokenA: string;
  let billingOnlyTokenA: string;
  let ownerTokenB: string;

  let bizAId: string;
  let custAId: string;
  let prodOilAId: string;

  const fixedNow = new Date('2026-12-28T10:30:00.000Z');

  const login = async (identifier: string, password: string): Promise<string> => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf`);
    const csrfJson = (await csrfRes.json()) as { data: { csrfToken: string } };
    const cookies = parseCookies(csrfRes.headers.getSetCookie());
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        'X-CSRF-Token': csrfJson.data.csrfToken,
      },
      body: JSON.stringify({ identifier, password }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { data: { accessToken: string } };
    return body.data.accessToken;
  };

  const api = async (
    method: string,
    path: string,
    token: string,
    body?: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: ORIGIN,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as {
      success: boolean;
      data?: Record<string, unknown>;
      error?: { code: string; message: string; details?: unknown };
    };
    return { status: res.status, headers: res.headers, json };
  };

  before(async () => {
    ownerPassHash = await hashPassword('OwnerPass123');
    billingOnlyPassHash = await hashPassword('BillingOnly123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    authRepo = new InMemoryAuthRepository();
    sharedStore = new SharedAtomicStore();
    idemRepo = new InMemoryIdempotencyRepository();
    counterMap = new Map();

    const counterStore: CounterStore = {
      async incrementAtomic(businessId, key, period) {
        const k = `${businessId}:${key}:${period}`;
        const next = (counterMap.get(k) ?? 0) + 1;
        counterMap.set(k, next);
        return next;
      },
    };
    const counterService = createCounterService(counterStore);

    const txRunner = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
      const snap = sharedStore.snapshot();
      const counterSnap = new Map(counterMap);
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        sharedStore.restore(snap);
        counterMap = counterSnap;
        throw err;
      }
    };

    const idempotencyService = createIdempotencyService(idemRepo, {
      now: () => fixedNow,
      transactionRunner: txRunner,
    });

    const bizA = authRepo.seedBusiness({
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    });
    const bizB = authRepo.seedBusiness({ name: 'Kaveri Mart', code: 'KVM02', status: 'ACTIVE' });
    bizAId = bizA.id;

    const ownerRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const billingOnlyRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Only',
      defaultPermissions: ['billing:create', 'billing:view_history'],
    });
    const ownerRoleB = authRepo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });

    authRepo.seedUser({
      businessId: bizA.id,
      roleId: ownerRoleA.id,
      fullName: 'Rajesh Sharma',
      username: 'rajesh.owner',
      phone: '9876543210',
      passwordHash: ownerPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: billingOnlyRoleA.id,
      fullName: 'Counter Only',
      username: 'counter.only',
      phone: '9876543211',
      passwordHash: billingOnlyPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizB.id,
      roleId: ownerRoleB.id,
      fullName: 'Kaveri Owner',
      username: 'kaveri.owner',
      phone: '9876543299',
      passwordHash: ownerPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    custAId = new Types.ObjectId().toHexString();
    sharedStore.customers.set(custAId, {
      id: custAId,
      businessId: bizAId,
      customerCode: 'CUST-1001',
      name: 'Ravi Stores',
      phone: '9876543210',
      customerType: 'WHOLESALE',
      status: 'ACTIVE',
    });

    prodOilAId = new Types.ObjectId().toHexString();
    sharedStore.products.set(prodOilAId, {
      id: prodOilAId,
      businessId: bizAId,
      name: 'Gold Drop Refined Oil 15 kg',
      sku: 'OIL-GD15',
      category: 'Edible Oils',
      unit: 'Tin',
      sellingPricePaise: 240000, // ₹2,400 + 5% GST = ₹2,520
      taxRatePercent: 5,
      availableStock: 10,
      status: 'ACTIVE',
    });

    const paymentsRepo = sharedStore.createPaymentsRepo();
    const invoicesRepo = sharedStore.createInvoicesRepo();

    const application = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      invoices: {
        repo: invoicesRepo,
        paymentsRepo,
        authRepo,
        counterService,
        idempotencyService,
        now: () => fixedNow,
        transactionRunner: txRunner,
      },
      payments: {
        repo: paymentsRepo,
        authRepo,
        counterService,
        idempotencyService,
        now: () => fixedNow,
        transactionRunner: txRunner,
      },
    });

    server = http.createServer(application);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    ownerTokenA = await login('rajesh.owner', 'OwnerPass123');
    billingOnlyTokenA = await login('counter.only', 'BillingOnly123');
    ownerTokenB = await login('kaveri.owner', 'OwnerPass123');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('creates an unpaid invoice without initialPayment (no payment or allocation created)', async () => {
    const res = await api(
      'POST',
      '/api/v1/invoices',
      billingOnlyTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'atomic-unpaid-0001' },
    );
    assert.equal(res.status, 201);
    assert.equal(res.json.data?.grandTotalPaise, 252000);
    assert.equal(res.json.data?.amountPaidPaise, 0);
    assert.equal(res.json.data?.effectiveBalanceDuePaise, 252000);
    assert.equal(res.json.data?.paymentStatus, 'PENDING');
    assert.equal(res.json.data?.initialPaymentReceipt, undefined);
    assert.equal(sharedStore.payments.size, 0);
    assert.equal(sharedStore.allocations.length, 0);
    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 9);
  });

  it('creates PAID invoice, receipt, allocation, stock deduction, and audit logs atomically for full initialPayment', async () => {
    const res = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'UPI',
        initialPayment: {
          amountPaise: 252000,
          paymentMethod: 'UPI',
          paymentDate: '2026-12-28',
          transactionReference: 'UTR-998877',
          notes: 'Paid at counter',
        },
      },
      { 'Idempotency-Key': 'atomic-full-0001' },
    );
    assert.equal(res.status, 201);
    assert.equal(res.json.data?.invoiceNumber, 'INV-2627-0001');
    assert.equal(res.json.data?.grandTotalPaise, 252000);
    assert.equal(res.json.data?.amountPaidPaise, 252000);
    assert.equal(res.json.data?.effectiveBalanceDuePaise, 0);
    assert.equal(res.json.data?.paymentStatus, 'PAID');

    const receipt = res.json.data?.initialPaymentReceipt as {
      id: string;
      receiptReference: string;
      amountPaise: number;
      paymentMethod: string;
      transactionReference?: string;
    };
    assert.ok(receipt);
    assert.equal(receipt.receiptReference, 'REC-2627-0001');
    assert.equal(receipt.amountPaise, 252000);
    assert.equal(receipt.paymentMethod, 'UPI');
    assert.equal(receipt.transactionReference, 'UTR-998877');

    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 9);
    assert.equal(sharedStore.movements.length, 1);
    assert.equal(sharedStore.movements[0].movementType, 'SALE_OUT');
    assert.equal(sharedStore.payments.size, 1);
    assert.equal(sharedStore.allocations.length, 1);
    assert.equal(sharedStore.allocations[0].allocatedAmountPaise, 252000);

    const actions = sharedStore.auditLogs.map((l) => l.action);
    assert.ok(actions.includes('PAYMENT_RECORDED'));
    assert.ok(actions.includes('INVOICE_CREATED'));
  });

  it('creates PARTIAL invoice and allows settling the remaining balance later via Payment-In', async () => {
    const checkout = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
        initialPayment: {
          amountPaise: 100050, // ₹1,000.50 integer-paise accuracy
          paymentMethod: 'CASH',
          paymentDate: '2026-12-28',
        },
      },
      { 'Idempotency-Key': 'atomic-partial-0001' },
    );
    assert.equal(checkout.status, 201);
    assert.equal(checkout.json.data?.paymentStatus, 'PARTIAL');
    assert.equal(checkout.json.data?.amountPaidPaise, 100050);
    assert.equal(checkout.json.data?.effectiveBalanceDuePaise, 151950);

    const invoiceId = checkout.json.data!.id as string;

    // Settle remaining balance using standalone POST /api/v1/payments
    const settle = await api(
      'POST',
      '/api/v1/payments',
      ownerTokenA,
      {
        amountPaise: 151950,
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: '2026-12-29',
        allocations: [{ invoiceId, amountPaise: 151950 }],
      },
      { 'Idempotency-Key': 'atomic-settle-0002' },
    );
    assert.equal(settle.status, 201);
    assert.equal(sharedStore.invoices.get(invoiceId)?.paymentStatus, 'PAID');
    assert.equal(sharedStore.invoices.get(invoiceId)?.amountPaidPaise, 252000);
    assert.equal(sharedStore.invoices.get(invoiceId)?.effectiveBalanceDuePaise, 0);
    assert.equal(sharedStore.payments.size, 2);
    assert.equal(sharedStore.allocations.length, 2);
  });

  it('rejects invalid initialPayment amounts (0, negative, exceeding total) without mutating stock or counters', async () => {
    const basePayload = {
      customerId: custAId,
      items: [{ productId: prodOilAId, quantity: 1 }],
      discountPaise: 0,
      paymentMethod: 'CASH',
    };

    const zeroRes = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        ...basePayload,
        initialPayment: { amountPaise: 0, paymentMethod: 'CASH', paymentDate: '2026-12-28' },
      },
      { 'Idempotency-Key': 'atomic-bad-zero' },
    );
    assert.equal(zeroRes.status, 400);

    const negRes = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        ...basePayload,
        initialPayment: { amountPaise: -500, paymentMethod: 'CASH', paymentDate: '2026-12-28' },
      },
      { 'Idempotency-Key': 'atomic-bad-neg' },
    );
    assert.equal(negRes.status, 400);

    const overRes = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        ...basePayload,
        initialPayment: { amountPaise: 252001, paymentMethod: 'CASH', paymentDate: '2026-12-28' },
      },
      { 'Idempotency-Key': 'atomic-bad-over' },
    );
    assert.equal(overRes.status, 400);

    assert.equal(sharedStore.invoices.size, 0);
    assert.equal(sharedStore.payments.size, 0);
    assert.equal(sharedStore.allocations.length, 0);
    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 10);
    assert.equal(counterMap.size, 0);
  });

  it('rolls back invoice, stock deduction, movements, counters, and audit logs if payment creation fails', async () => {
    sharedStore.failNextCreatePayment = true;

    const res = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 2 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
        initialPayment: {
          amountPaise: 100000,
          paymentMethod: 'CASH',
          paymentDate: '2026-12-28',
        },
      },
      { 'Idempotency-Key': 'atomic-rollback-0001' },
    );
    assert.equal(res.status, 500);
    assert.equal(sharedStore.invoices.size, 0);
    assert.equal(sharedStore.payments.size, 0);
    assert.equal(sharedStore.allocations.length, 0);
    assert.equal(sharedStore.movements.length, 0);
    assert.equal(sharedStore.auditLogs.length, 0);
    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 10);
    assert.equal(counterMap.size, 0);
  });

  it('replays identical idempotent checkout with initialPayment without duplicates and rejects changed payload', async () => {
    const payload = {
      customerId: custAId,
      items: [{ productId: prodOilAId, quantity: 1 }],
      discountPaise: 0,
      paymentMethod: 'UPI',
      initialPayment: {
        amountPaise: 252000,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
      },
    };
    const first = await api('POST', '/api/v1/invoices', ownerTokenA, payload, {
      'Idempotency-Key': 'atomic-idem-0001',
    });
    assert.equal(first.status, 201);

    const replay = await api('POST', '/api/v1/invoices', ownerTokenA, payload, {
      'Idempotency-Key': 'atomic-idem-0001',
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(replay.json.data?.invoiceNumber, first.json.data?.invoiceNumber);
    assert.equal(
      (replay.json.data?.initialPaymentReceipt as { receiptReference: string }).receiptReference,
      (first.json.data?.initialPaymentReceipt as { receiptReference: string }).receiptReference,
    );
    assert.equal(sharedStore.invoices.size, 1);
    assert.equal(sharedStore.payments.size, 1);
    assert.equal(sharedStore.allocations.length, 1);
    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 9);

    const mismatch = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        ...payload,
        initialPayment: {
          amountPaise: 100000,
          paymentMethod: 'UPI',
          paymentDate: '2026-12-28',
        },
      },
      { 'Idempotency-Key': 'atomic-idem-0001' },
    );
    assert.equal(mismatch.status, 409);
  });

  it('enforces payments:record permission when initialPayment is supplied', async () => {
    const res = await api(
      'POST',
      '/api/v1/invoices',
      billingOnlyTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
        initialPayment: {
          amountPaise: 100000,
          paymentMethod: 'CASH',
          paymentDate: '2026-12-28',
        },
      },
      { 'Idempotency-Key': 'atomic-rbac-0001' },
    );
    assert.equal(res.status, 403);
    assert.equal(sharedStore.invoices.size, 0);
    assert.equal(sharedStore.payments.size, 0);
    assert.equal(sharedStore.products.get(prodOilAId)?.availableStock, 10);
  });

  it('blocks cancelling a paid checkout invoice and isolates data across tenants', async () => {
    const created = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
        initialPayment: {
          amountPaise: 252000,
          paymentMethod: 'CASH',
          paymentDate: '2026-12-28',
        },
      },
      { 'Idempotency-Key': 'atomic-cancel-guard' },
    );
    assert.equal(created.status, 201);
    const invoiceId = created.json.data!.id as string;
    const paymentId = (created.json.data!.initialPaymentReceipt as { id: string }).id;

    const cancelRes = await api('POST', `/api/v1/invoices/${invoiceId}/cancel`, ownerTokenA, {
      reason: 'Customer changed mind',
    });
    assert.equal(cancelRes.status, 409);

    const crossInv = await api('GET', `/api/v1/invoices/${invoiceId}`, ownerTokenB);
    assert.equal(crossInv.status, 404);
    const crossPay = await api('GET', `/api/v1/payments/${paymentId}`, ownerTokenB);
    assert.equal(crossPay.status, 404);
  });
});

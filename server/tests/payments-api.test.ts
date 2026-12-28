import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Payment, PaymentAllocation } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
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
env.JWT_ACCESS_SECRET = 'payments-integration-test-secret-32-chars-min!!';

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
    if (!rec || rec.status !== condition.expectedStatus || rec.lockToken !== condition.expectedLockToken) {
      return null;
    }
    Object.assign(rec, data, { status: 'PROCESSING', responseStatusCode: null, responseBody: null });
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

class InMemoryPaymentsRepository implements PaymentsRepository {
  public invoices = new Map<string, PaymentInvoiceSnapshot>();
  public payments = new Map<string, Omit<PaymentRecord, 'allocations'>>();
  public allocations: Array<{
    businessId: string;
    paymentId: string;
    invoiceId: string;
    allocatedAmountPaise: number;
  }> = [];
  public auditLogs: AuditEntryInput[] = [];

  snapshot() {
    return {
      invoices: clone(this.invoices),
      payments: clone(this.payments),
      allocations: clone(this.allocations),
      auditLogs: clone(this.auditLogs),
    };
  }

  restore(snap: ReturnType<InMemoryPaymentsRepository['snapshot']>) {
    this.invoices = snap.invoices;
    this.payments = snap.payments;
    this.allocations = snap.allocations;
    this.auditLogs = snap.auditLogs;
  }

  async findInvoiceForPayment(businessId: string, invoiceId: string) {
    const inv = this.invoices.get(invoiceId);
    return inv && inv.businessId === businessId ? clone(inv) : null;
  }

  async sumAllocatedForInvoice(businessId: string, invoiceId: string) {
    return this.allocations
      .filter((a) => a.businessId === businessId && a.invoiceId === invoiceId)
      .reduce((s, a) => s + a.allocatedAmountPaise, 0);
  }

  async updateInvoicePaymentSummaryAtomic(
    businessId: string,
    invoiceId: string,
    expectedAmountPaidPaise: number,
    expectedReturnedCreditPaise: number,
    nextAmountPaidPaise: number,
    nextEffectiveBalanceDuePaise: number,
    nextPaymentStatus: 'PAID' | 'PARTIAL' | 'PENDING',
  ) {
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
    return clone(inv);
  }

  async createPayment(businessId: string, data: CreatePaymentRecordInput) {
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
  }

  async createAllocations(
    businessId: string,
    paymentId: string,
    allocations: readonly { invoiceId: string; allocatedAmountPaise: number }[],
  ) {
    for (const a of allocations) {
      this.allocations.push({ businessId, paymentId, ...a });
    }
  }

  private hydrate(p: Omit<PaymentRecord, 'allocations'>): PaymentRecord {
    const allocs = this.allocations
      .filter((a) => a.businessId === p.businessId && a.paymentId === p.id)
      .map((a) => ({
        invoiceId: a.invoiceId,
        invoiceNumber: this.invoices.get(a.invoiceId)?.invoiceNumber ?? 'UNKNOWN',
        allocatedAmountPaise: a.allocatedAmountPaise,
      }));
    return { ...clone(p), allocations: allocs };
  }

  async listPayments(businessId: string, query: { page: number; limit: number; search?: string }) {
    const q = query.search?.toLowerCase();
    const filtered = Array.from(this.payments.values())
      .filter((p) => p.businessId === businessId)
      .filter((p) => {
        if (!q) return true;
        return (
          p.receiptReference.toLowerCase().includes(q) ||
          p.customerSnapshot.name.toLowerCase().includes(q) ||
          (p.transactionReference?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((p) => this.hydrate(p)),
      totalItems: filtered.length,
    };
  }

  async findPaymentById(businessId: string, paymentId: string) {
    const p = this.payments.get(paymentId);
    return p && p.businessId === businessId ? this.hydrate(p) : null;
  }

  async getCollectionsSummary(businessId: string) {
    let totalOutstandingPaise = 0;
    let pendingCount = 0;
    let partialCount = 0;
    let outstandingInvoiceCount = 0;
    for (const inv of this.invoices.values()) {
      if (inv.businessId !== businessId || inv.invoiceStatus !== 'ACTIVE') continue;
      if (inv.effectiveBalanceDuePaise > 0) {
        totalOutstandingPaise += inv.effectiveBalanceDuePaise;
        outstandingInvoiceCount += 1;
        if (inv.paymentStatus === 'PENDING') pendingCount += 1;
        else if (inv.paymentStatus === 'PARTIAL') partialCount += 1;
      }
    }
    const totalCollectedPaise = Array.from(this.payments.values())
      .filter((p) => p.businessId === businessId && p.status === 'POSTED')
      .reduce((s, p) => s + p.amountPaise, 0);
    return {
      totalOutstandingPaise,
      totalCollectedPaise,
      pendingCount,
      partialCount,
      outstandingInvoiceCount,
    };
  }

  async createAuditLog(entry: AuditEntryInput) {
    this.auditLogs.push(clone(entry));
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

describe('Payment & PaymentAllocation schema indexes & immutability', () => {
  it('declares unique indexes and blocks delete/update mutations', async () => {
    assert.equal(
      Payment.schema.indexes().some(
        ([f, o]) => f.businessId === 1 && f.receiptReference === 1 && o?.unique === true,
      ),
      true,
    );
    assert.equal(
      PaymentAllocation.schema.indexes().some(
        ([f, o]) => f.businessId === 1 && f.paymentId === 1 && f.invoiceId === 1 && o?.unique === true,
      ),
      true,
    );
    await assert.rejects(() => Payment.deleteMany({}), /immutable/i);
    await assert.rejects(() => PaymentAllocation.updateMany({}, {}), /immutable/i);
  });
});

describe('Payments & Collections APIs (Integration — isolated in-memory repos)', () => {
  let authRepo: InMemoryAuthRepository;
  let payRepo: InMemoryPaymentsRepository;
  let idemRepo: InMemoryIdempotencyRepository;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;
  let billingPassHash: string;
  let inventoryPassHash: string;
  let billingTokenA: string;
  let inventoryTokenA: string;
  let ownerTokenB: string;
  let bizAId: string;
  let inv1Id: string;
  let inv2Id: string;
  let invOtherCustId: string;
  let invCancelledId: string;

  const fixedNow = new Date('2026-12-28T11:00:00.000Z');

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
    return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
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
      error?: { code: string; message: string };
    };
    return { status: res.status, headers: res.headers, json };
  };

  before(async () => {
    billingPassHash = await hashPassword('BillingPass123');
    inventoryPassHash = await hashPassword('InventoryPass123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    authRepo = new InMemoryAuthRepository();
    payRepo = new InMemoryPaymentsRepository();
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
      const snap = payRepo.snapshot();
      const counterSnap = new Map(counterMap);
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        payRepo.restore(snap);
        counterMap = counterSnap;
        throw err;
      }
    };

    const idempotencyService = createIdempotencyService(idemRepo, {
      now: () => fixedNow,
      transactionRunner: txRunner,
    });

    const bizA = authRepo.seedBusiness({ name: 'Sri Balaji Mart', code: 'SBM01', status: 'ACTIVE' });
    const bizB = authRepo.seedBusiness({ name: 'Kaveri Mart', code: 'KSM02', status: 'ACTIVE' });
    bizAId = bizA.id;

    const billRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.BILLING,
    });
    const invRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'INVENTORY',
      name: 'Inventory Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.INVENTORY,
    });
    const ownerRoleB = authRepo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });

    authRepo.seedUser({
      businessId: bizA.id,
      roleId: billRole.id,
      fullName: 'Suresh Kumar',
      username: 'suresh.pos1',
      phone: '9876543211',
      passwordHash: billingPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: invRole.id,
      fullName: 'Meena Devi',
      username: 'meena.inv1',
      phone: '9876543212',
      passwordHash: inventoryPassHash,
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
      passwordHash: billingPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    const cust1 = new Types.ObjectId().toHexString();
    const cust2 = new Types.ObjectId().toHexString();
    inv1Id = new Types.ObjectId().toHexString();
    inv2Id = new Types.ObjectId().toHexString();
    invOtherCustId = new Types.ObjectId().toHexString();
    invCancelledId = new Types.ObjectId().toHexString();

    payRepo.invoices.set(inv1Id, {
      id: inv1Id,
      businessId: bizAId,
      invoiceNumber: 'INV-2627-0001',
      customerId: cust1,
      customerSnapshot: {
        customerCode: 'CUST-1001',
        name: 'Ravi Stores',
        phone: '9876543210',
        customerType: 'WHOLESALE',
      },
      grandTotalPaise: 100000,
      amountPaidPaise: 0,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 100000,
      paymentStatus: 'PENDING',
      invoiceStatus: 'ACTIVE',
    });
    payRepo.invoices.set(inv2Id, {
      id: inv2Id,
      businessId: bizAId,
      invoiceNumber: 'INV-2627-0002',
      customerId: cust1,
      customerSnapshot: {
        customerCode: 'CUST-1001',
        name: 'Ravi Stores',
        phone: '9876543210',
        customerType: 'WHOLESALE',
      },
      grandTotalPaise: 50000,
      amountPaidPaise: 0,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 50000,
      paymentStatus: 'PENDING',
      invoiceStatus: 'ACTIVE',
    });
    payRepo.invoices.set(invOtherCustId, {
      id: invOtherCustId,
      businessId: bizAId,
      invoiceNumber: 'INV-2627-0003',
      customerId: cust2,
      customerSnapshot: {
        customerCode: 'CUST-1002',
        name: 'Kumar Mart',
        phone: '9876500001',
        customerType: 'RETAIL',
      },
      grandTotalPaise: 40000,
      amountPaidPaise: 0,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 40000,
      paymentStatus: 'PENDING',
      invoiceStatus: 'ACTIVE',
    });
    payRepo.invoices.set(invCancelledId, {
      id: invCancelledId,
      businessId: bizAId,
      invoiceNumber: 'INV-2627-0004',
      customerId: cust1,
      customerSnapshot: {
        customerCode: 'CUST-1001',
        name: 'Ravi Stores',
        phone: '9876543210',
        customerType: 'WHOLESALE',
      },
      grandTotalPaise: 25000,
      amountPaidPaise: 0,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 0,
      paymentStatus: 'PENDING',
      invoiceStatus: 'CANCELLED',
    });

    const application = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      payments: { repo: payRepo, authRepo, counterService, idempotencyService, now: () => fixedNow },
    });
    server = http.createServer(application);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    billingTokenA = await login('suresh.pos1', 'BillingPass123');
    inventoryTokenA = await login('meena.inv1', 'InventoryPass123');
    ownerTokenB = await login('kaveri.owner', 'BillingPass123');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('records partial, multi-invoice, and full payments, updates invoice summaries, and replays idempotently', async () => {
    const partial = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 40000,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
        transactionReference: 'UTR-1001',
        allocations: [{ invoiceId: inv1Id, amountPaise: 40000 }],
      },
      { 'Idempotency-Key': 'pay-partial-0001' },
    );
    assert.equal(partial.status, 201);
    assert.equal((partial.json.data?.payment as { receiptReference: string }).receiptReference, 'REC-2627-0001');
    assert.equal(payRepo.invoices.get(inv1Id)?.paymentStatus, 'PARTIAL');
    assert.equal(payRepo.invoices.get(inv1Id)?.effectiveBalanceDuePaise, 60000);

    // Idempotent replay returns 200 without duplicating payment or allocation
    const replay = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 40000,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
        transactionReference: 'UTR-1001',
        allocations: [{ invoiceId: inv1Id, amountPaise: 40000 }],
      },
      { 'Idempotency-Key': 'pay-partial-0001' },
    );
    assert.equal(replay.status, 200);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(payRepo.payments.size, 1);

    // Multi-invoice allocation settling remaining inv1 (60000) + full inv2 (50000)
    const multi = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 110000,
        paymentMethod: 'BANK_TRANSFER',
        paymentDate: '2026-12-28',
        allocations: [
          { invoiceId: inv1Id, amountPaise: 60000 },
          { invoiceId: inv2Id, amountPaise: 50000 },
        ],
      },
      { 'Idempotency-Key': 'pay-multi-0002' },
    );
    assert.equal(multi.status, 201);
    assert.equal(payRepo.invoices.get(inv1Id)?.paymentStatus, 'PAID');
    assert.equal(payRepo.invoices.get(inv2Id)?.paymentStatus, 'PAID');

    const sum = await api('GET', '/api/v1/collections/summary', billingTokenA);
    assert.equal(sum.status, 200);
    assert.equal(sum.json.data?.totalCollectedPaise, 150000);
    assert.equal(sum.json.data?.totalOutstandingPaise, 40000);
    assert.equal(sum.json.data?.outstandingInvoiceCount, 1);
  });

  it('rejects overpayment, allocation mismatch, customer mismatch, cancelled/paid invoices, RBAC violations, and cross-tenant access', async () => {
    const mismatchSum = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 20000,
        paymentMethod: 'CASH',
        paymentDate: '2026-12-28',
        allocations: [{ invoiceId: inv1Id, amountPaise: 15000 }],
      },
      { 'Idempotency-Key': 'pay-mismatch-01' },
    );
    assert.equal(mismatchSum.status, 400);

    const overpay = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 150000,
        paymentMethod: 'CASH',
        paymentDate: '2026-12-28',
        allocations: [{ invoiceId: inv1Id, amountPaise: 150000 }],
      },
      { 'Idempotency-Key': 'pay-overpay-0001' },
    );
    assert.equal(overpay.status, 409);
    assert.equal(overpay.json.error?.code, 'PAYMENT_EXCEEDS_BALANCE');

    const custMismatch = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 20000,
        paymentMethod: 'CASH',
        paymentDate: '2026-12-28',
        allocations: [
          { invoiceId: inv1Id, amountPaise: 10000 },
          { invoiceId: invOtherCustId, amountPaise: 10000 },
        ],
      },
      { 'Idempotency-Key': 'pay-cust-mix-01' },
    );
    assert.equal(custMismatch.status, 400);
    assert.equal(custMismatch.json.error?.code, 'CUSTOMER_MISMATCH');

    const cancelledPay = await api(
      'POST',
      '/api/v1/payments',
      billingTokenA,
      {
        amountPaise: 10000,
        paymentMethod: 'CASH',
        paymentDate: '2026-12-28',
        allocations: [{ invoiceId: invCancelledId, amountPaise: 10000 }],
      },
      { 'Idempotency-Key': 'pay-cancelled-01' },
    );
    assert.equal(cancelledPay.status, 409);
    assert.equal(cancelledPay.json.error?.code, 'INVOICE_CANCELLED');

    const invRole = await api('GET', '/api/v1/payments', inventoryTokenA);
    assert.equal(invRole.status, 403);

    const crossTenant = await api(
      'POST',
      '/api/v1/payments',
      ownerTokenB,
      {
        amountPaise: 10000,
        paymentMethod: 'CASH',
        paymentDate: '2026-12-28',
        allocations: [{ invoiceId: inv1Id, amountPaise: 10000 }],
      },
      { 'Idempotency-Key': 'pay-cross-biz-01' },
    );
    assert.equal(crossTenant.status, 404);
  });
});

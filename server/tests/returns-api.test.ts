import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { CreditAdjustment, Refund, SalesReturn } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  RefundDTO,
  ReturnInvoiceLookup,
  ReturnsRepository,
  SalesReturnDTO,
} from '../src/modules/returns';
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
env.JWT_ACCESS_SECRET = 'returns-integration-test-secret-32-chars-min!!';
const clone = <T>(v: T): T => structuredClone(v);

class InMemIdemRepo implements IdempotencyRepository {
  records = new Map<string, IdempotencyRecord>();
  private k = (b: string, key: string) => `${b}::${key}`;
  async findByBusinessAndKey(b: string, key: string) {
    const r = this.records.get(this.k(b, key));
    return r ? clone(r) : null;
  }
  async insertProcessing(d: {
    businessId: string;
    staffUserId: string;
    key: string;
    operation: string;
    requestHash: string;
    lockToken: string;
    lockedAt: Date;
    expiresAt: Date;
  }) {
    const key = this.k(d.businessId, d.key);
    if (this.records.get(key)) return { created: false };
    const r: IdempotencyRecord = {
      id: new Types.ObjectId().toHexString(),
      ...d,
      status: 'PROCESSING',
      responseStatusCode: null,
      responseBody: null,
    };
    this.records.set(key, r);
    return { created: true, record: clone(r) };
  }
  async reclaimRecord(
    b: string,
    key: string,
    cond: IdempotencyReclaimCondition,
    d: {
      staffUserId: string;
      operation: string;
      requestHash: string;
      lockToken: string;
      lockedAt: Date;
      expiresAt: Date;
    },
  ) {
    const r = this.records.get(this.k(b, key));
    if (!r || r.status !== cond.expectedStatus || r.lockToken !== cond.expectedLockToken)
      return null;
    Object.assign(r, d, { status: 'PROCESSING', responseStatusCode: null, responseBody: null });
    return clone(r);
  }
  async markCompleted(
    b: string,
    key: string,
    code: number,
    body: Record<string, unknown> | null,
    tok?: string,
  ) {
    const r = this.records.get(this.k(b, key));
    if (!r || r.status !== 'PROCESSING' || (tok && r.lockToken !== tok)) return false;
    r.status = 'COMPLETED';
    r.responseStatusCode = code;
    r.responseBody = body ? clone(body) : null;
    r.lockToken = null;
    return true;
  }
  async markFailed(b: string, key: string, tok?: string) {
    const r = this.records.get(this.k(b, key));
    if (!r || r.status !== 'PROCESSING' || (tok && r.lockToken !== tok)) return false;
    r.status = 'FAILED';
    r.lockToken = null;
    return true;
  }
  async verifyAndExtendLock(b: string, key: string, tok: string, now: Date) {
    const r = this.records.get(this.k(b, key));
    if (!r || r.status !== 'PROCESSING' || r.lockToken !== tok) return false;
    r.lockedAt = new Date(now);
    return true;
  }
}

class InMemReturnsRepo implements ReturnsRepository {
  invoices = new Map<string, ReturnInvoiceLookup & { businessId: string }>();
  paidByInvoice = new Map<string, number>();
  returns = new Map<string, SalesReturnDTO & { businessId: string }>();
  credits: Array<{ businessId: string; invoiceId: string; returnId: string; amountPaise: number }> =
    [];
  refunds: Array<RefundDTO & { businessId: string }> = [];
  stock = new Map<string, number>();
  movements: Array<{ productId: string; delta: number; type: string }> = [];
  auditLogs: AuditEntryInput[] = [];

  snapshot() {
    return {
      invoices: clone(this.invoices),
      returns: clone(this.returns),
      credits: clone(this.credits),
      refunds: clone(this.refunds),
      stock: clone(this.stock),
      movements: clone(this.movements),
    };
  }
  restore(s: ReturnType<InMemReturnsRepo['snapshot']>) {
    this.invoices = s.invoices;
    this.returns = s.returns;
    this.credits = s.credits;
    this.refunds = s.refunds;
    this.stock = s.stock;
    this.movements = s.movements;
  }

  async listReturns(b: string) {
    const items = Array.from(this.returns.values()).filter((r) => r.businessId === b);
    return {
      items: clone(items),
      totalItems: items.length,
      summary: {
        totalReturns: items.length,
        totalReturnedQuantity: items.reduce((s, r) => s + r.totalReturnQuantity, 0),
        totalRefundedPaise: this.refunds
          .filter((f) => f.businessId === b)
          .reduce((s, f) => s + f.amountPaise, 0),
        pendingRefundCount: items.filter((r) => r.refundableCapPaise > r.refundedAmountPaise)
          .length,
        pendingRefundAmountPaise: items.reduce(
          (s, r) => s + Math.max(0, r.refundableCapPaise - r.refundedAmountPaise),
          0,
        ),
      },
    };
  }
  async findReturnById(b: string, id: string) {
    const r = this.returns.get(id);
    return r && r.businessId === b ? clone(r) : null;
  }
  async listRefunds(b: string) {
    const items = this.refunds.filter((f) => f.businessId === b);
    return { items: clone(items), totalItems: items.length };
  }
  async findInvoiceForReturn(b: string, id: string) {
    const inv = this.invoices.get(id);
    return inv && inv.businessId === b ? clone(inv) : null;
  }
  async listReturnsForInvoice(b: string, invoiceId: string) {
    return Array.from(this.returns.values())
      .filter((r) => r.businessId === b && r.invoiceId === invoiceId)
      .map((r) => clone(r));
  }
  async sumAllocatedForInvoice(_b: string, invoiceId: string) {
    return this.paidByInvoice.get(invoiceId) ?? 0;
  }
  async sumCreditAdjustmentsForInvoice(b: string, invoiceId: string) {
    return this.credits
      .filter((c) => c.businessId === b && c.invoiceId === invoiceId)
      .reduce((s, c) => s + c.amountPaise, 0);
  }
  async sumRefundsForInvoice(b: string, invoiceId: string) {
    return this.refunds
      .filter((f) => f.businessId === b && f.invoiceId === invoiceId)
      .reduce((s, f) => s + f.amountPaise, 0);
  }
  async sumRefundsForReturn(b: string, returnId: string) {
    return this.refunds
      .filter((f) => f.businessId === b && f.returnId === returnId)
      .reduce((s, f) => s + f.amountPaise, 0);
  }
  async lockAndUpdateInvoiceCreditAtomic(
    b: string,
    id: string,
    expectedCredit: number,
    nextCredit: number,
    nextDue: number,
  ) {
    const inv = this.invoices.get(id);
    if (!inv || inv.businessId !== b || inv.returnedCreditPaise !== expectedCredit) return false;
    inv.returnedCreditPaise = nextCredit;
    inv.effectiveBalanceDuePaise = nextDue;
    return true;
  }
  async incrementProductStockForRestock(_b: string, pid: string, qty: number) {
    if (!this.stock.has(pid)) return null;
    const next = this.stock.get(pid)! + qty;
    this.stock.set(pid, next);
    return next;
  }
  async createSalesReturn(
    businessId: string,
    d: Omit<SalesReturnDTO, 'id' | 'createdAt' | 'createdBy'> & {
      createdBy: string;
      createdByName: string;
    },
  ) {
    const id = new Types.ObjectId().toHexString();
    const rec: SalesReturnDTO & { businessId: string } = {
      ...clone(d),
      id,
      businessId,
      createdBy: d.createdByName,
      createdAt: new Date().toISOString(),
    };
    this.returns.set(id, rec);
    return clone(rec);
  }
  async createCreditAdjustment(
    businessId: string,
    d: { returnId: string; invoiceId: string; amountPaise: number },
  ) {
    this.credits.push({
      businessId,
      returnId: d.returnId,
      invoiceId: d.invoiceId,
      amountPaise: d.amountPaise,
    });
  }
  async createRestockMovements(
    _b: string,
    entries: readonly { productId: string; quantityDelta: number }[],
  ) {
    for (const e of entries) {
      this.movements.push({
        productId: e.productId,
        delta: e.quantityDelta,
        type: 'RETURN_RESTOCK_IN',
      });
    }
  }
  async createRefund(
    businessId: string,
    d: Omit<RefundDTO, 'id' | 'createdAt' | 'processedBy'> & {
      processedBy: string;
      processedByName: string;
    },
  ) {
    const rec: RefundDTO & { businessId: string } = {
      ...clone(d),
      id: new Types.ObjectId().toHexString(),
      businessId,
      processedBy: d.processedByName,
      createdAt: new Date().toISOString(),
    };
    this.refunds.push(rec);
    return clone(rec);
  }
  async updateReturnRefundSummaryAtomic(
    b: string,
    id: string,
    expected: number,
    next: number,
    status: SalesReturnDTO['refundStatus'],
  ) {
    const r = this.returns.get(id);
    if (!r || r.businessId !== b || r.refundedAmountPaise !== expected) return null;
    r.refundedAmountPaise = next;
    r.refundStatus = status;
    return clone(r);
  }
  async createAuditLog(entry: AuditEntryInput) {
    this.auditLogs.push(clone(entry));
  }
}

const parseCookies = (headers: string[]) => {
  const m: Record<string, string> = {};
  for (const h of headers) {
    const [pair] = h.split(';');
    const i = pair.indexOf('=');
    if (i > 0) m[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return m;
};

describe('SalesReturn, CreditAdjustment & Refund schemas & credit-note-first APIs', () => {
  let authRepo: InMemoryAuthRepository;
  let repo: InMemReturnsRepo;
  let idemRepo: InMemIdemRepo;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;
  let passHash: string;
  let ownerToken: string;
  let inv1Id: string;
  let inv2Id: string;
  let prodId: string;
  const fixedNow = new Date('2026-12-28T11:00:00.000Z');

  const login = async (identifier: string) => {
    const cRes = await fetch(`${baseUrl}/api/v1/auth/csrf`);
    const cJson = (await cRes.json()) as { data: { csrfToken: string } };
    const cookies = parseCookies(cRes.headers.getSetCookie());
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        'X-CSRF-Token': cJson.data.csrfToken,
      },
      body: JSON.stringify({ identifier, password: 'OwnerPassword123' }),
    });
    return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
  };

  const api = async (
    method: string,
    path: string,
    token: string,
    body?: Record<string, unknown>,
    extra?: Record<string, string>,
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: ORIGIN,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...extra,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: res.status,
      json: (await res.json()) as {
        success: boolean;
        data?: Record<string, unknown>;
        error?: { code: string };
      },
    };
  };

  before(async () => {
    passHash = await hashPassword('OwnerPassword123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
    authRepo = new InMemoryAuthRepository();
    repo = new InMemReturnsRepo();
    idemRepo = new InMemIdemRepo();
    counterMap = new Map();

    const counterStore: CounterStore = {
      async incrementAtomic(b, k, p) {
        const key = `${b}:${k}:${p}`;
        const next = (counterMap.get(key) ?? 0) + 1;
        counterMap.set(key, next);
        return next;
      },
    };
    const txRunner = async <T>(fn: (s: ClientSession) => Promise<T>): Promise<T> => {
      const snap = repo.snapshot();
      const cSnap = new Map(counterMap);
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        repo.restore(snap);
        counterMap = cSnap;
        throw err;
      }
    };
    const idemSvc = createIdempotencyService(idemRepo, {
      now: () => fixedNow,
      transactionRunner: txRunner,
    });

    const biz = authRepo.seedBusiness({ name: 'Sri Balaji', code: 'SBM01', status: 'ACTIVE' });
    const role = authRepo.seedRole({
      businessId: biz.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    authRepo.seedUser({
      businessId: biz.id,
      roleId: role.id,
      fullName: 'Owner',
      username: 'owner.ret',
      phone: '9876543210',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    prodId = new Types.ObjectId().toHexString();
    repo.stock.set(prodId, 10);

    // Example 1: ₹10,000 invoice, ₹4,000 paid, ₹6,000 due => ₹3,000 return gives ₹3,000 due & ₹0 refundable
    inv1Id = new Types.ObjectId().toHexString();
    repo.invoices.set(inv1Id, {
      id: inv1Id,
      businessId: biz.id,
      invoiceNumber: 'INV-2627-0001',
      invoiceDate: fixedNow.toISOString(),
      customerId: null,
      customerCode: 'WALK-IN',
      customerName: 'Walk-in',
      customerPhone: '—',
      grandTotalPaise: 1000000,
      amountPaidPaise: 400000,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 600000,
      invoiceStatus: 'ACTIVE',
      items: [
        {
          productId: prodId,
          productName: 'Item A',
          sku: 'ITEM-A',
          unit: 'Unit',
          quantity: 10,
          unitPricePaise: 100000,
          taxRatePercent: 0,
          lineSubtotalPaise: 1000000,
          lineDiscountPaise: 0,
          lineTaxPaise: 0,
          lineTotalPaise: 1000000,
        },
      ],
    });
    repo.paidByInvoice.set(inv1Id, 400000);

    // Example 2: ₹10,000 invoice, ₹8,000 paid, ₹2,000 due => ₹3,000 return gives ₹0 due & ₹1,000 refundable max
    inv2Id = new Types.ObjectId().toHexString();
    repo.invoices.set(inv2Id, {
      id: inv2Id,
      businessId: biz.id,
      invoiceNumber: 'INV-2627-0002',
      invoiceDate: fixedNow.toISOString(),
      customerId: null,
      customerCode: 'WALK-IN',
      customerName: 'Walk-in',
      customerPhone: '—',
      grandTotalPaise: 1000000,
      amountPaidPaise: 800000,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise: 200000,
      invoiceStatus: 'ACTIVE',
      items: [
        {
          productId: prodId,
          productName: 'Item A',
          sku: 'ITEM-A',
          unit: 'Unit',
          quantity: 10,
          unitPricePaise: 100000,
          taxRatePercent: 0,
          lineSubtotalPaise: 1000000,
          lineDiscountPaise: 0,
          lineTaxPaise: 0,
          lineTotalPaise: 1000000,
        },
      ],
    });
    repo.paidByInvoice.set(inv2Id, 800000);

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      returns: {
        repo,
        authRepo,
        counterService: createCounterService(counterStore),
        idempotencyService: idemSvc,
        now: () => fixedNow,
      },
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    ownerToken = await login('owner.ret');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('declares unique credit adjustment & reference indexes and enforces immutability', async () => {
    assert.equal(
      SalesReturn.schema
        .indexes()
        .some(([f, o]) => f.businessId === 1 && f.returnNumber === 1 && o?.unique === true),
      true,
    );
    assert.equal(
      CreditAdjustment.schema
        .indexes()
        .some(([f, o]) => f.businessId === 1 && f.returnId === 1 && o?.unique === true),
      true,
    );
    assert.equal(
      Refund.schema
        .indexes()
        .some(([f, o]) => f.businessId === 1 && f.refundReference === 1 && o?.unique === true),
      true,
    );
    await assert.rejects(() => CreditAdjustment.updateMany({}, {}), /immutable/i);
    await assert.rejects(() => Refund.deleteMany({}), /immutable/i);
  });

  it('enforces credit-note-first accounting, blocks damaged restock, caps refunds, and writes RETURN_RESTOCK_IN', async () => {
    // Example 1: ₹10k invoice, ₹4k paid, ₹6k due, ₹3k return (Damaged => NEVER restocked)
    const r1 = await api(
      'POST',
      '/api/v1/returns',
      ownerToken,
      {
        invoiceId: inv1Id,
        returnDate: '2026-12-28',
        reason: 'DEFECTIVE_DAMAGED',
        items: [{ productId: prodId, returnQuantity: 3, condition: 'DAMAGED', restock: true }],
      },
      { 'Idempotency-Key': 'ret-example-1-001' },
    );
    assert.equal(r1.status, 201);
    assert.equal(r1.json.data?.returnTotalPaise, 300000);
    assert.equal(r1.json.data?.outstandingAdjustmentPaise, 300000);
    assert.equal(r1.json.data?.refundableCapPaise, 0);
    assert.equal(r1.json.data?.refundStatus, 'NOT_ELIGIBLE');
    assert.equal(r1.json.data?.restockStatus, 'NO_RESTOCK');
    assert.equal(repo.invoices.get(inv1Id)?.effectiveBalanceDuePaise, 300000);
    assert.equal(repo.stock.get(prodId), 10); // Damaged NEVER restocked!
    assert.equal(repo.refunds.length, 0);

    // Example 2: ₹10k invoice, ₹8k paid, ₹2k due, ₹3k return (Good => restocked)
    const r2 = await api(
      'POST',
      '/api/v1/returns',
      ownerToken,
      {
        invoiceId: inv2Id,
        returnDate: '2026-12-28',
        reason: 'CHANGED_MIND',
        items: [{ productId: prodId, returnQuantity: 3, condition: 'GOOD_SEALED', restock: true }],
      },
      { 'Idempotency-Key': 'ret-example-2-001' },
    );
    assert.equal(r2.status, 201);
    assert.equal(r2.json.data?.outstandingAdjustmentPaise, 200000);
    assert.equal(r2.json.data?.refundableCapPaise, 100000); // ₹1,000 max refundable!
    assert.equal(r2.json.data?.refundStatus, 'PENDING');
    assert.equal(repo.invoices.get(inv2Id)?.effectiveBalanceDuePaise, 0);
    assert.equal(repo.stock.get(prodId), 13);
    assert.equal(repo.movements[0].type, 'RETURN_RESTOCK_IN');

    const ret2Id = r2.json.data!.id as string;

    // Over-refund blocked (> ₹1,000)
    const overRefund = await api(
      'POST',
      `/api/v1/returns/${ret2Id}/refunds`,
      ownerToken,
      { amountPaise: 150000, refundMethod: 'UPI', refundDate: '2026-12-28' },
      { 'Idempotency-Key': 'ref-over-00000001' },
    );
    assert.equal(overRefund.status, 409);

    // Valid exact refund (₹1,000)
    const okRefund = await api(
      'POST',
      `/api/v1/returns/${ret2Id}/refunds`,
      ownerToken,
      { amountPaise: 100000, refundMethod: 'UPI', refundDate: '2026-12-28' },
      { 'Idempotency-Key': 'ref-exact-0000001' },
    );
    assert.equal(okRefund.status, 201);
    assert.equal(
      (okRefund.json.data?.salesReturn as { refundStatus: string }).refundStatus,
      'REFUNDED',
    );
    assert.equal(repo.refunds.length, 1);

    // Duplicate refund with SAME key replays without creating a second refund record
    const replayRefund = await api(
      'POST',
      `/api/v1/returns/${ret2Id}/refunds`,
      ownerToken,
      { amountPaise: 100000, refundMethod: 'UPI', refundDate: '2026-12-28' },
      { 'Idempotency-Key': 'ref-exact-0000001' },
    );
    assert.equal(replayRefund.status, 200);
    assert.equal(repo.refunds.length, 1);

    // Duplicate return with SAME key replays without double-restocking
    const replayReturn = await api(
      'POST',
      '/api/v1/returns',
      ownerToken,
      {
        invoiceId: inv2Id,
        returnDate: '2026-12-28',
        reason: 'CHANGED_MIND',
        items: [{ productId: prodId, returnQuantity: 3, condition: 'GOOD_SEALED', restock: true }],
      },
      { 'Idempotency-Key': 'ret-example-2-001' },
    );
    assert.equal(replayReturn.status, 200);
    assert.equal(repo.stock.get(prodId), 13);
    assert.equal(repo.movements.length, 1);

    // Over-return (> remaining 7 on inv2Id) rejected atomically
    const overReturn = await api(
      'POST',
      '/api/v1/returns',
      ownerToken,
      {
        invoiceId: inv2Id,
        returnDate: '2026-12-28',
        reason: 'OTHER',
        items: [{ productId: prodId, returnQuantity: 8, condition: 'GOOD_SEALED', restock: true }],
      },
      { 'Idempotency-Key': 'ret-over-00000001' },
    );
    assert.equal(overReturn.status, 409);
    assert.equal(repo.stock.get(prodId), 13);
  });
});

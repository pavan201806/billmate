import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Invoice } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  CreateInvoiceRecordInput,
  CustomerLookupRecord,
  InvoiceRecord,
  InvoicesRepository,
  ProductLookupRecord,
  StockMovementEntryInput,
} from '../src/modules/invoices';
import type { AuditEntryInput } from '../src/services/audit.service';
import { createCounterService, type CounterStore } from '../src/services/counter.service';
import {
  createIdempotencyService,
  type IdempotencyRecord,
  type IdempotencyReclaimCondition,
  type IdempotencyRepository,
} from '../src/services/idempotency.service';
import {
  calculateInvoiceTotals,
  getBusinessDateKey,
  getIndianFinancialYearPeriod,
} from '../src/utils/billing';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'invoices-integration-test-secret-32-chars-min!!';

const clone = <T>(val: T): T => structuredClone(val);

class InMemoryIdempotencyRepository implements IdempotencyRepository {
  public records = new Map<string, IdempotencyRecord>();
  private keyOf = (businessId: string, key: string) => `${businessId}::${key}`;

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
    if (existing) {
      return { created: false, record: clone(existing) };
    }
    const created: IdempotencyRecord = {
      id: new Types.ObjectId().toHexString(),
      businessId: data.businessId,
      staffUserId: data.staffUserId,
      key: data.key,
      operation: data.operation,
      requestHash: data.requestHash,
      status: 'PROCESSING',
      responseStatusCode: null,
      responseBody: null,
      lockToken: data.lockToken,
      lockedAt: new Date(data.lockedAt),
      expiresAt: new Date(data.expiresAt),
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
    const k = this.keyOf(businessId, key);
    const rec = this.records.get(k);
    if (!rec) return null;
    if (rec.status !== condition.expectedStatus) return null;
    if (rec.lockToken !== condition.expectedLockToken) return null;
    if (
      condition.expectedExpiresAtOrBefore &&
      rec.expiresAt > condition.expectedExpiresAtOrBefore
    ) {
      return null;
    }
    if (condition.expectedLockedAtOrBefore && rec.lockedAt > condition.expectedLockedAtOrBefore) {
      return null;
    }
    const updated: IdempotencyRecord = {
      ...rec,
      staffUserId: data.staffUserId,
      operation: data.operation,
      requestHash: data.requestHash,
      status: 'PROCESSING',
      responseStatusCode: null,
      responseBody: null,
      lockToken: data.lockToken,
      lockedAt: new Date(data.lockedAt),
      expiresAt: new Date(data.expiresAt),
    };
    this.records.set(k, updated);
    return clone(updated);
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

class InMemoryInvoicesRepository implements InvoicesRepository {
  public customers = new Map<string, CustomerLookupRecord & { businessId: string }>();
  public products = new Map<string, ProductLookupRecord & { businessId: string }>();
  public invoices = new Map<string, InvoiceRecord>();
  public movements: Array<StockMovementEntryInput & { businessId: string }> = [];
  public auditLogs: AuditEntryInput[] = [];

  snapshot() {
    return {
      products: clone(this.products),
      invoices: clone(this.invoices),
      movements: clone(this.movements),
      auditLogs: clone(this.auditLogs),
    };
  }

  restore(snap: ReturnType<InMemoryInvoicesRepository['snapshot']>) {
    this.products = snap.products;
    this.invoices = snap.invoices;
    this.movements = snap.movements;
    this.auditLogs = snap.auditLogs;
  }

  async findActiveOrAnyCustomerById(businessId: string, customerId: string) {
    const c = this.customers.get(customerId);
    if (!c || c.businessId !== businessId) return null;
    return { ...c };
  }

  async findProductById(businessId: string, productId: string) {
    const p = this.products.get(productId);
    if (!p || p.businessId !== businessId) return null;
    return { ...p };
  }

  async decrementProductStockAtomic(businessId: string, productId: string, quantity: number) {
    const p = this.products.get(productId);
    if (!p || p.businessId !== businessId || p.status !== 'ACTIVE') return null;
    if (p.availableStock < quantity) return null;
    p.availableStock -= quantity;
    return p.availableStock;
  }

  async incrementProductStockAtomic(businessId: string, productId: string, quantity: number) {
    const p = this.products.get(productId);
    if (!p || p.businessId !== businessId) return null;
    p.availableStock += quantity;
    return p.availableStock;
  }

  async createInvoice(businessId: string, data: CreateInvoiceRecordInput) {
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
  }

  async listInvoices(
    businessId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      fromDate?: string;
      toDate?: string;
      paymentStatus?: 'PAID' | 'PARTIAL' | 'PENDING';
      invoiceStatus?: 'ACTIVE' | 'CANCELLED';
      paymentMethod?: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';
      customerId?: string;
      sortBy: 'invoiceDate' | 'grandTotal' | 'invoiceNumber';
      sortOrder: 'asc' | 'desc';
    },
  ) {
    const bizRows = Array.from(this.invoices.values()).filter((i) => i.businessId === businessId);

    const activeRows = bizRows.filter((i) => i.invoiceStatus === 'ACTIVE');
    const totalCount = activeRows.length;
    let totalSalesPaise = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let pendingBalancePaise = 0;

    for (const inv of activeRows) {
      totalSalesPaise += inv.grandTotalPaise;
      if (inv.paymentStatus === 'PAID') paidCount += 1;
      else if (inv.paymentStatus === 'PARTIAL') partialCount += 1;
      else pendingCount += 1;
      pendingBalancePaise += inv.effectiveBalanceDuePaise;
    }

    const q = query.search?.toLowerCase();
    const filtered = bizRows
      .filter((inv) => (query.paymentStatus ? inv.paymentStatus === query.paymentStatus : true))
      .filter((inv) => (query.invoiceStatus ? inv.invoiceStatus === query.invoiceStatus : true))
      .filter((inv) =>
        query.paymentMethod ? inv.initialPaymentMethod === query.paymentMethod : true,
      )
      .filter((inv) => (query.customerId ? inv.customerId === query.customerId : true))
      .filter((inv) => (query.fromDate ? inv.businessDateKey >= query.fromDate : true))
      .filter((inv) => (query.toDate ? inv.businessDateKey <= query.toDate : true))
      .filter((inv) => {
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerSnapshot.name.toLowerCase().includes(q) ||
          inv.customerSnapshot.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = query.sortOrder === 'desc' ? -1 : 1;
        if (query.sortBy === 'grandTotal') return (a.grandTotalPaise - b.grandTotalPaise) * dir;
        if (query.sortBy === 'invoiceNumber') {
          return a.invoiceNumber.localeCompare(b.invoiceNumber) * dir;
        }
        return a.invoiceDate.localeCompare(b.invoiceDate) * dir;
      });

    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((i) => clone(i)),
      totalItems: filtered.length,
      summary: {
        totalCount,
        totalSalesPaise,
        paidCount,
        paidPercent: totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0,
        partialCount,
        partialPercent: totalCount > 0 ? Math.round((partialCount / totalCount) * 100) : 0,
        pendingCount,
        pendingBalancePaise,
      },
    };
  }

  async findInvoiceById(businessId: string, invoiceId: string) {
    const rec = this.invoices.get(invoiceId);
    if (!rec || rec.businessId !== businessId) return null;
    return clone(rec);
  }

  async markInvoiceCancelled(
    businessId: string,
    invoiceId: string,
    _cancelledBy: string,
    cancelledAt: Date,
    reason: string | null,
  ) {
    const rec = this.invoices.get(invoiceId);
    if (!rec || rec.businessId !== businessId) return null;
    if (rec.invoiceStatus !== 'ACTIVE' || rec.amountPaidPaise > 0 || rec.returnedCreditPaise > 0) {
      return null;
    }
    rec.invoiceStatus = 'CANCELLED';
    rec.cancelledAt = cancelledAt.toISOString();
    rec.cancelReason = reason;
    rec.effectiveBalanceDuePaise = 0;
    rec.updatedAt = cancelledAt.toISOString();
    return clone(rec);
  }

  async createStockMovements(businessId: string, entries: readonly StockMovementEntryInput[]) {
    for (const entry of entries) {
      this.movements.push({ ...clone(entry), businessId });
    }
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

describe('Invoice calculation & date utilities', () => {
  it('computes Indian FY periods and Asia/Kolkata businessDateKey accurately', () => {
    assert.equal(getIndianFinancialYearPeriod(new Date('2026-12-28T10:00:00.000Z')), '2627');
    assert.equal(getIndianFinancialYearPeriod(new Date('2027-03-31T18:29:59.000Z')), '2627');
    // 2027-03-31T18:30:00Z is 2027-04-01T00:00:00+05:30 (start of FY 27-28)
    assert.equal(getIndianFinancialYearPeriod(new Date('2027-03-31T18:30:00.000Z')), '2728');
    assert.equal(getBusinessDateKey(new Date('2027-03-31T18:30:00.000Z')), '2027-04-01');
  });

  it('matches client integer-paise rounding parity for 1/3 splits and 0% GST', () => {
    const split = calculateInvoiceTotals(
      [
        { productId: 'p1', unitPricePaise: 10000, quantity: 1, taxRatePercent: 5 },
        { productId: 'p2', unitPricePaise: 10000, quantity: 1, taxRatePercent: 5 },
        { productId: 'p3', unitPricePaise: 10000, quantity: 1, taxRatePercent: 5 },
      ],
      100, // ₹1 discount across 3 equal lines => 33, 33, 34 remainder on last line
    );
    assert.equal(split.subtotalPaise, 30000);
    assert.equal(split.discountPaise, 100);
    assert.equal(split.lines[0].lineDiscountPaise, 33);
    assert.equal(split.lines[1].lineDiscountPaise, 33);
    assert.equal(split.lines[2].lineDiscountPaise, 34);
    assert.equal(split.taxableAmountPaise, 29900);
    assert.equal(
      split.taxPaise,
      split.lines.reduce((s, l) => s + l.lineTaxPaise, 0),
    );
    assert.equal(split.grandTotalPaise, split.taxableAmountPaise + split.taxPaise);

    const zeroGst = calculateInvoiceTotals(
      [{ productId: 'p1', unitPricePaise: 25050, quantity: 2, taxRatePercent: 0 }],
      50,
    );
    assert.equal(zeroGst.subtotalPaise, 50100);
    assert.equal(zeroGst.taxPaise, 0);
    assert.equal(zeroGst.grandTotalPaise, 50050);
  });
});

describe('Invoice Mongoose schema indexes & immutability hooks', () => {
  it('declares unique business-scoped invoiceNumber and reporting indexes', () => {
    const indexes = Invoice.schema.indexes();
    const hasUniqueNumber = indexes.some(
      ([fields, opts]) =>
        fields.businessId === 1 && fields.invoiceNumber === 1 && opts?.unique === true,
    );
    const hasDateIdx = indexes.some(
      ([fields]) => fields.businessId === 1 && fields.businessDateKey === -1,
    );
    const hasCustomerIdx = indexes.some(
      ([fields]) => fields.businessId === 1 && fields.customerId === 1,
    );
    assert.equal(hasUniqueNumber, true);
    assert.equal(hasDateIdx, true);
    assert.equal(hasCustomerIdx, true);
  });

  it('blocks deleteOne, deleteMany, and findOneAndDelete on Invoice model', async () => {
    await assert.rejects(() => Invoice.deleteMany({}), /cannot be deleted/i);
    await assert.rejects(() => Invoice.deleteOne({}), /cannot be deleted/i);
    await assert.rejects(() => Invoice.findOneAndDelete({}), /cannot be deleted/i);
  });
});

describe('Invoices APIs (Integration — isolated in-memory repos)', () => {
  let authRepo: InMemoryAuthRepository;
  let invRepo: InMemoryInvoicesRepository;
  let idemRepo: InMemoryIdempotencyRepository;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;

  let ownerPassHash: string;
  let billingPassHash: string;
  let inventoryPassHash: string;

  let ownerTokenA: string;
  let billingTokenA: string;
  let inventoryTokenA: string;
  let ownerTokenB: string;

  let bizAId: string;
  let custAId: string;
  let inactiveCustAId: string;
  let prodOilAId: string;
  let prodRiceAId: string;
  let inactiveProdAId: string;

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
    billingPassHash = await hashPassword('BillingPass123');
    inventoryPassHash = await hashPassword('InventoryPass123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    authRepo = new InMemoryAuthRepository();
    invRepo = new InMemoryInvoicesRepository();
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

    // Transactional rollback simulation so stock/invoice/movement failures stay atomic in tests.
    const txRunner = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
      const snap = invRepo.snapshot();
      const counterSnap = new Map(counterMap);
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        invRepo.restore(snap);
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
    const bizB = authRepo.seedBusiness({
      name: 'Kaveri Supermart',
      code: 'KSM02',
      status: 'ACTIVE',
    });
    bizAId = bizA.id;

    const ownerRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const billingRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.BILLING,
    });
    const invRoleA = authRepo.seedRole({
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
      roleId: billingRoleA.id,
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
      roleId: invRoleA.id,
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
      passwordHash: ownerPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    custAId = new Types.ObjectId().toHexString();
    inactiveCustAId = new Types.ObjectId().toHexString();
    invRepo.customers.set(custAId, {
      id: custAId,
      businessId: bizAId,
      customerCode: 'CUST-1001',
      name: 'Ravi Stores',
      phone: '9876543210',
      customerType: 'WHOLESALE',
      status: 'ACTIVE',
    });
    invRepo.customers.set(inactiveCustAId, {
      id: inactiveCustAId,
      businessId: bizAId,
      customerCode: 'CUST-1002',
      name: 'Old Inactive Shop',
      phone: '9876543200',
      customerType: 'RETAIL',
      status: 'INACTIVE',
    });

    prodOilAId = new Types.ObjectId().toHexString();
    prodRiceAId = new Types.ObjectId().toHexString();
    inactiveProdAId = new Types.ObjectId().toHexString();
    invRepo.products.set(prodOilAId, {
      id: prodOilAId,
      businessId: bizAId,
      name: 'Gold Drop Refined Oil 15 kg',
      sku: 'OIL-GD15',
      category: 'Edible Oils',
      unit: 'Tin',
      sellingPricePaise: 240000,
      taxRatePercent: 5,
      availableStock: 10,
      status: 'ACTIVE',
    });
    invRepo.products.set(prodRiceAId, {
      id: prodRiceAId,
      businessId: bizAId,
      name: 'Sona Masoori Rice 25 kg',
      sku: 'RICE-SM25',
      category: 'Rice & Grains',
      unit: 'Bag',
      sellingPricePaise: 150000,
      taxRatePercent: 0,
      availableStock: 2,
      status: 'ACTIVE',
    });
    invRepo.products.set(inactiveProdAId, {
      id: inactiveProdAId,
      businessId: bizAId,
      name: 'Discontinued Sugar Pack',
      sku: 'SUG-OLD',
      category: 'Sugar & Pulses',
      unit: 'Bag',
      sellingPricePaise: 10000,
      taxRatePercent: 5,
      availableStock: 50,
      status: 'INACTIVE',
    });

    const application = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      invoices: {
        repo: invRepo,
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
    billingTokenA = await login('suresh.pos1', 'BillingPass123');
    inventoryTokenA = await login('meena.inv1', 'InventoryPass123');
    ownerTokenB = await login('kaveri.owner', 'OwnerPass123');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('creates walk-in and registered invoices, freezes snapshots, deducts stock, and writes SALE_OUT movements', async () => {
    const walkInRes = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: null,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 40000, // ₹400 discount => ₹2,000 taxable + ₹100 GST = ₹2,100
        paymentMethod: 'UPI',
        grandTotalPaise: 1, // ignored tampered client total!
      },
      { 'Idempotency-Key': 'checkout-walkin-0001' },
    );
    assert.equal(walkInRes.status, 201);
    assert.equal(walkInRes.json.data?.invoiceNumber, 'INV-2627-0001');
    assert.equal(walkInRes.json.data?.grandTotalPaise, 210000);
    assert.equal(walkInRes.json.data?.amountPaidPaise, 0);
    assert.equal(walkInRes.json.data?.effectiveBalanceDuePaise, 210000);
    assert.equal(walkInRes.json.data?.paymentStatus, 'PENDING');
    assert.equal(
      (walkInRes.json.data?.customerSnapshot as { name: string }).name,
      'Walk-in Customer',
    );
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 9);
    assert.equal(invRepo.movements.length, 1);
    assert.equal(invRepo.movements[0].movementType, 'SALE_OUT');
    assert.equal(invRepo.movements[0].quantityDelta, -1);

    const regRes = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 2 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'checkout-reg-0002' },
    );
    assert.equal(regRes.status, 201);
    assert.equal(regRes.json.data?.invoiceNumber, 'INV-2627-0002');
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 7);

    // Mutate live customer & product — snapshot must remain untouched!
    invRepo.customers.get(custAId)!.name = 'Renamed Ravi Enterprises';
    invRepo.products.get(prodOilAId)!.name = 'Renamed Gold Drop Oil';

    const getRes = await api(
      'GET',
      `/api/v1/invoices/${regRes.json.data!.id as string}`,
      billingTokenA,
    );
    assert.equal(getRes.status, 200);
    assert.equal((getRes.json.data?.customerSnapshot as { name: string }).name, 'Ravi Stores');
    assert.equal(
      (getRes.json.data?.items as Array<{ productName: string }>)[0].productName,
      'Gold Drop Refined Oil 15 kg',
    );
  });

  it('replays identical idempotent request without double-deducting and rejects payload mismatch', async () => {
    const payload = {
      customerId: null,
      items: [{ productId: prodOilAId, quantity: 2 }],
      discountPaise: 0,
      paymentMethod: 'CASH',
    };
    const first = await api('POST', '/api/v1/invoices', billingTokenA, payload, {
      'Idempotency-Key': 'idem-key-same-0001',
    });
    assert.equal(first.status, 201);
    assert.equal(first.headers.get('x-idempotent-replay'), null);
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 8);

    const replay = await api('POST', '/api/v1/invoices', billingTokenA, payload, {
      'Idempotency-Key': 'idem-key-same-0001',
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(replay.json.data?.invoiceNumber, first.json.data?.invoiceNumber);
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 8);
    assert.equal(invRepo.invoices.size, 1);

    const mismatch = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      { ...payload, discountPaise: 1000 },
      { 'Idempotency-Key': 'idem-key-same-0001' },
    );
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.json.error?.code, 'IDEMPOTENCY_KEY_REUSED');
  });

  it('rolls back all stock deductions atomically on insufficient stock', async () => {
    const res = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: null,
        items: [
          { productId: prodOilAId, quantity: 2 }, // succeeds if not rolled back
          { productId: prodRiceAId, quantity: 5 }, // only 2 available
        ],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'rollback-stock-0001' },
    );
    assert.equal(res.status, 409);
    assert.equal(res.json.error?.code, 'INSUFFICIENT_STOCK');
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 10);
    assert.equal(invRepo.products.get(prodRiceAId)?.availableStock, 2);
    assert.equal(invRepo.invoices.size, 0);
    assert.equal(invRepo.movements.length, 0);
  });

  it('validates Idempotency-Key, duplicate lines, discount limits, and inactive entities', async () => {
    const missingKey = await api('POST', '/api/v1/invoices', billingTokenA, {
      customerId: null,
      items: [{ productId: prodOilAId, quantity: 1 }],
      discountPaise: 0,
      paymentMethod: 'CASH',
    });
    assert.equal(missingKey.status, 400);
    assert.equal(missingKey.json.error?.code, 'INVALID_IDEMPOTENCY_KEY');

    const dupLine = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: null,
        items: [
          { productId: prodOilAId, quantity: 1 },
          { productId: prodOilAId, quantity: 1 },
        ],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'dup-line-test-0001' },
    );
    assert.equal(dupLine.status, 400);
    assert.equal(dupLine.json.error?.code, 'DUPLICATE_PRODUCT_LINE');

    const badDiscount = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: null,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 999999,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'bad-discount-0001' },
    );
    assert.equal(badDiscount.status, 400);
    assert.equal(badDiscount.json.error?.code, 'INVALID_DISCOUNT');

    const inactiveCust = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: inactiveCustAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'inactive-cust-0001' },
    );
    assert.equal(inactiveCust.status, 400);
    assert.equal(inactiveCust.json.error?.code, 'CUSTOMER_INACTIVE');

    const inactiveProd = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: null,
        items: [{ productId: inactiveProdAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'inactive-prod-0001' },
    );
    assert.equal(inactiveProd.status, 400);
    assert.equal(inactiveProd.json.error?.code, 'PRODUCT_INACTIVE');
  });

  it('gates price overrides behind pos:edit_wholesale_rate', async () => {
    const denied = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1, overrideUnitPricePaise: 220000 }],
        discountPaise: 0,
        paymentMethod: 'UPI',
      },
      { 'Idempotency-Key': 'override-deny-0001' },
    );
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error?.code, 'PERMISSION_DENIED');

    const allowed = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1, overrideUnitPricePaise: 220000 }],
        discountPaise: 0,
        paymentMethod: 'UPI',
      },
      { 'Idempotency-Key': 'override-allow-0001' },
    );
    assert.equal(allowed.status, 201);
    const line = (allowed.json.data?.items as Array<Record<string, unknown>>)[0];
    assert.equal(line.unitPricePaise, 220000);
    assert.equal(line.standardPricePaise, 240000);
    assert.ok(line.priceOverriddenBy);
  });

  it('cancels eligible active unpaid invoice, restores stock, and blocks double/paid cancel', async () => {
    const created = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 3 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'cancel-test-0001' },
    );
    const invId = created.json.data!.id as string;
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 7);

    // Billing staff lacks billing:cancel_adjust
    const forbidden = await api('POST', `/api/v1/invoices/${invId}/cancel`, billingTokenA, {
      reason: 'Customer changed mind',
    });
    assert.equal(forbidden.status, 403);

    const cancelled = await api('POST', `/api/v1/invoices/${invId}/cancel`, ownerTokenA, {
      reason: 'Customer changed mind',
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.data?.invoiceStatus, 'CANCELLED');
    assert.equal(invRepo.products.get(prodOilAId)?.availableStock, 10);
    assert.equal(invRepo.movements[1].movementType, 'SALE_CANCEL_IN');
    assert.equal(invRepo.movements[1].quantityDelta, 3);

    const secondCancel = await api('POST', `/api/v1/invoices/${invId}/cancel`, ownerTokenA, {});
    assert.equal(secondCancel.status, 409);
    assert.equal(secondCancel.json.error?.code, 'ALREADY_CANCELLED');

    // Paid invoice cannot be cancelled
    const paidInv = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: null,
        items: [{ productId: prodRiceAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'cancel-paid-guard-01' },
    );
    const paidId = paidInv.json.data!.id as string;
    invRepo.invoices.get(paidId)!.amountPaidPaise = 10000;
    const blockPaid = await api('POST', `/api/v1/invoices/${paidId}/cancel`, ownerTokenA, {});
    assert.equal(blockPaid.status, 409);
    assert.equal(blockPaid.json.error?.code, 'INVOICE_NOT_CANCELLABLE');

    // Returned invoice cannot be cancelled
    const retInv = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: null,
        items: [{ productId: prodRiceAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'cancel-return-guard-01' },
    );
    const retId = retInv.json.data!.id as string;
    const stockBeforeBlockedCancel = invRepo.products.get(prodRiceAId)?.availableStock;
    invRepo.invoices.get(retId)!.returnedCreditPaise = 5000;
    const blockReturned = await api('POST', `/api/v1/invoices/${retId}/cancel`, ownerTokenA, {});
    assert.equal(blockReturned.status, 409);
    assert.equal(blockReturned.json.error?.code, 'INVOICE_NOT_CANCELLABLE');
    assert.equal(invRepo.products.get(prodRiceAId)?.availableStock, stockBeforeBlockedCancel);

    // Missing product during cancellation rolls back invoice status atomically
    const orphanInv = await api(
      'POST',
      '/api/v1/invoices',
      ownerTokenA,
      {
        customerId: null,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'cancel-rollback-0001' },
    );
    const orphanId = orphanInv.json.data!.id as string;
    const oilBackup = invRepo.products.get(prodOilAId)!;
    invRepo.products.delete(prodOilAId);
    const failRestore = await api('POST', `/api/v1/invoices/${orphanId}/cancel`, ownerTokenA, {});
    assert.equal(failRestore.status, 409);
    assert.equal(invRepo.invoices.get(orphanId)?.invoiceStatus, 'ACTIVE');
    invRepo.products.set(prodOilAId, oilBackup);
  });

  it('allows safe retry with same Idempotency-Key after insufficient-stock rollback once stock is replenished', async () => {
    const payload = {
      customerId: null,
      items: [{ productId: prodRiceAId, quantity: 5 }], // only 2 available initially
      discountPaise: 0,
      paymentMethod: 'CASH',
    };
    const key = 'retry-after-stock-01';

    const failed = await api('POST', '/api/v1/invoices', billingTokenA, payload, {
      'Idempotency-Key': key,
    });
    assert.equal(failed.status, 409);
    assert.equal(failed.json.error?.code, 'INSUFFICIENT_STOCK');
    assert.equal(invRepo.invoices.size, 0);
    assert.equal(invRepo.movements.length, 0);
    assert.equal(invRepo.products.get(prodRiceAId)?.availableStock, 2);

    // Replenish stock and retry the exact same request with the same Idempotency-Key
    invRepo.products.get(prodRiceAId)!.availableStock = 5;
    const retried = await api('POST', '/api/v1/invoices', billingTokenA, payload, {
      'Idempotency-Key': key,
    });
    assert.equal(retried.status, 201);
    assert.equal(retried.json.data?.invoiceNumber, 'INV-2627-0001');
    assert.equal(invRepo.invoices.size, 1);
    assert.equal(invRepo.movements.length, 1);
    assert.equal(invRepo.products.get(prodRiceAId)?.availableStock, 0);
  });

  it('enforces RBAC, tenant isolation, and supports list filtering & pagination', async () => {
    const created = await api(
      'POST',
      '/api/v1/invoices',
      billingTokenA,
      {
        customerId: custAId,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'UPI',
      },
      { 'Idempotency-Key': 'list-filter-0001' },
    );
    const invId = created.json.data!.id as string;

    // Cross-tenant isolation returns 404
    const crossGet = await api('GET', `/api/v1/invoices/${invId}`, ownerTokenB);
    assert.equal(crossGet.status, 404);
    const crossCancel = await api('POST', `/api/v1/invoices/${invId}/cancel`, ownerTokenB, {});
    assert.equal(crossCancel.status, 404);

    // Inventory role cannot list or create invoices
    const invRoleList = await api('GET', '/api/v1/invoices', inventoryTokenA);
    assert.equal(invRoleList.status, 403);
    const invRoleCreate = await api(
      'POST',
      '/api/v1/invoices',
      inventoryTokenA,
      {
        customerId: null,
        items: [{ productId: prodOilAId, quantity: 1 }],
        discountPaise: 0,
        paymentMethod: 'CASH',
      },
      { 'Idempotency-Key': 'rbac-inv-create-01' },
    );
    assert.equal(invRoleCreate.status, 403);

    // Filtered list returns summary & items
    const listRes = await api(
      'GET',
      '/api/v1/invoices?search=Ravi&paymentMethod=UPI&fromDate=2026-12-28&toDate=2026-12-28',
      billingTokenA,
    );
    assert.equal(listRes.status, 200);
    assert.equal((listRes.json.data?.items as unknown[]).length, 1);
    assert.equal((listRes.json.data?.summary as { totalCount: number }).totalCount, 1);
  });
});

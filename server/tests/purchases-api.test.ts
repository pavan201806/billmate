import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Purchase } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  CreatePurchaseRecordInput,
  PurchaseItemDTO,
  PurchaseProductLookup,
  PurchaseRecord,
  PurchasesRepository,
  StockReceiptEntryDTO,
} from '../src/modules/purchases';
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
env.JWT_ACCESS_SECRET = 'purchases-integration-test-secret-32-chars-min!!';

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
    const e = this.records.get(key);
    if (e) return { created: false, record: clone(e) };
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
    if (!r || r.status !== cond.expectedStatus || r.lockToken !== cond.expectedLockToken) return null;
    Object.assign(r, d, { status: 'PROCESSING', responseStatusCode: null, responseBody: null });
    return clone(r);
  }
  async markCompleted(b: string, key: string, code: number, body: Record<string, unknown> | null, tok?: string) {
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

class InMemPurchasesRepo implements PurchasesRepository {
  products = new Map<string, PurchaseProductLookup & { businessId: string }>();
  purchases = new Map<string, PurchaseRecord>();
  movements: Array<{ productId: string; quantityDelta: number; resultingQuantity: number; reference: string }> = [];
  auditLogs: AuditEntryInput[] = [];

  snapshot() {
    return {
      products: clone(this.products),
      purchases: clone(this.purchases),
      movements: clone(this.movements),
    };
  }
  restore(s: ReturnType<InMemPurchasesRepo['snapshot']>) {
    this.products = s.products;
    this.purchases = s.purchases;
    this.movements = s.movements;
  }

  async listPurchases(businessId: string, q: { page: number; limit: number; search?: string }) {
    const all = Array.from(this.purchases.values()).filter((p) => p.businessId === businessId);
    const active = all.filter((p) => p.stockStatus !== 'CANCELLED');
    const s = q.search?.toLowerCase();
    const filtered = all.filter(
      (p) => !s || p.purchaseReference.toLowerCase().includes(s) || p.supplierName.toLowerCase().includes(s),
    );
    const start = (q.page - 1) * q.limit;
    return {
      items: filtered.slice(start, start + q.limit).map((p) => clone(p)),
      totalItems: filtered.length,
      summary: {
        totalPurchases: active.length,
        totalPurchaseValuePaise: active.reduce((sum, p) => sum + p.grandTotalPaise, 0),
        pendingCount: active.filter((p) => p.stockStatus !== 'RECEIVED').length,
        receivedCount: active.filter((p) => p.stockStatus === 'RECEIVED').length,
      },
    };
  }
  async findPurchaseById(businessId: string, id: string) {
    const p = this.purchases.get(id);
    return p && p.businessId === businessId ? clone(p) : null;
  }
  async findProductById(businessId: string, id: string) {
    const p = this.products.get(id);
    return p && p.businessId === businessId ? clone(p) : null;
  }
  async createPurchase(businessId: string, d: CreatePurchaseRecordInput) {
    const now = new Date().toISOString();
    const rec: PurchaseRecord = {
      id: new Types.ObjectId().toHexString(),
      businessId,
      purchaseReference: d.purchaseReference,
      supplierName: d.supplierName,
      supplierPhone: d.supplierPhone,
      ...(d.supplierEmail ? { supplierEmail: d.supplierEmail } : {}),
      ...(d.supplierInvoiceRef ? { supplierInvoiceRef: d.supplierInvoiceRef } : {}),
      purchaseDate: d.purchaseDate,
      items: clone(d.items),
      subtotalPaise: d.subtotalPaise,
      discountPaise: d.discountPaise,
      taxPaise: d.taxPaise,
      grandTotalPaise: d.grandTotalPaise,
      amountPaidPaise: d.amountPaidPaise,
      balanceDuePaise: d.balanceDuePaise,
      paymentStatus: d.paymentStatus,
      stockStatus: d.stockStatus,
      receiptHistory: [],
      ...(d.notes ? { notes: d.notes } : {}),
      createdBy: d.createdByName,
      createdAt: now,
      updatedAt: now,
    };
    this.purchases.set(rec.id, rec);
    return clone(rec);
  }
  async incrementProductStockAtomic(businessId: string, id: string, qty: number) {
    const p = this.products.get(id);
    if (!p || p.businessId !== businessId || p.status !== 'ACTIVE') return null;
    p.availableStock += qty;
    return p.availableStock;
  }
  async applyPurchaseReceiptAtomic(
    businessId: string,
    id: string,
    expectedStatus: PurchaseRecord['stockStatus'],
    nextItems: PurchaseItemDTO[],
    nextStatus: PurchaseRecord['stockStatus'],
    entry: {
      id: string;
      receivedDate: string;
      recordedBy: string;
      recordedByName: string;
      notes?: string;
      lines: StockReceiptEntryDTO['lines'];
      createdAt: Date;
    },
  ) {
    const p = this.purchases.get(id);
    if (!p || p.businessId !== businessId || p.stockStatus !== expectedStatus) return null;
    p.items = clone(nextItems);
    p.stockStatus = nextStatus;
    p.receiptHistory.push({
      id: entry.id,
      receivedDate: entry.receivedDate,
      recordedBy: entry.recordedByName,
      ...(entry.notes ? { notes: entry.notes } : {}),
      lines: clone(entry.lines),
      createdAt: entry.createdAt.toISOString(),
    });
    return clone(p);
  }
  async cancelPurchaseAtomic(businessId: string, id: string) {
    const p = this.purchases.get(id);
    if (!p || p.businessId !== businessId || (p.stockStatus !== 'DRAFT' && p.stockStatus !== 'PENDING')) {
      return null;
    }
    p.stockStatus = 'CANCELLED';
    return clone(p);
  }
  async createPurchaseMovements(
    _b: string,
    entries: readonly { productId: string; quantityDelta: number; resultingQuantity: number; reference: string }[],
  ) {
    for (const e of entries) this.movements.push(clone(e));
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

describe('Purchase schema & Purchases APIs', () => {
  let authRepo: InMemoryAuthRepository;
  let poRepo: InMemPurchasesRepo;
  let idemRepo: InMemIdemRepo;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;
  let invPassHash: string;
  let invTokenA: string;
  let manageOnlyTokenA: string;
  let ownerTokenB: string;
  let prodId: string;

  const fixedNow = new Date('2026-12-28T11:00:00.000Z');

  const login = async (identifier: string, password: string) => {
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
      headers: res.headers,
      json: (await res.json()) as {
        success: boolean;
        data?: Record<string, unknown>;
        error?: { code: string };
      },
    };
  };

  before(async () => {
    invPassHash = await hashPassword('InventoryPass123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
    authRepo = new InMemoryAuthRepository();
    poRepo = new InMemPurchasesRepo();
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
      const snap = poRepo.snapshot();
      const cSnap = new Map(counterMap);
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        poRepo.restore(snap);
        counterMap = cSnap;
        throw err;
      }
    };
    const idemSvc = createIdempotencyService(idemRepo, { now: () => fixedNow, transactionRunner: txRunner });

    const bizA = authRepo.seedBusiness({ name: 'Sri Balaji', code: 'SBM01', status: 'ACTIVE' });
    const bizB = authRepo.seedBusiness({ name: 'Kaveri', code: 'KSM02', status: 'ACTIVE' });
    const invRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'INVENTORY',
      name: 'Inventory',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.INVENTORY,
    });
    const mgrRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Catalog Manager',
      defaultPermissions: ['inventory:manage_products'],
    });
    const ownerB = authRepo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: invRole.id,
      fullName: 'Meena',
      username: 'meena.inv',
      phone: '9876543212',
      passwordHash: invPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: mgrRole.id,
      fullName: 'Arun',
      username: 'arun.mgr',
      phone: '9876543213',
      passwordHash: invPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizB.id,
      roleId: ownerB.id,
      fullName: 'Other',
      username: 'other.owner',
      phone: '9876543299',
      passwordHash: invPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    prodId = new Types.ObjectId().toHexString();
    poRepo.products.set(prodId, {
      id: prodId,
      businessId: bizA.id,
      name: 'Gold Drop Oil 15kg',
      sku: 'OIL-GD15',
      unit: 'Tin',
      taxRatePercent: 5,
      availableStock: 10,
      status: 'ACTIVE',
    });

    const application = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      purchases: {
        repo: poRepo,
        authRepo,
        counterService: createCounterService(counterStore),
        idempotencyService: idemSvc,
        now: () => fixedNow,
        transactionRunner: txRunner,
      },
    });
    server = http.createServer(application);
    await new Promise<void>((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    invTokenA = await login('meena.inv', 'InventoryPass123');
    manageOnlyTokenA = await login('arun.mgr', 'InventoryPass123');
    ownerTokenB = await login('other.owner', 'InventoryPass123');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('declares unique PO index and blocks hard delete', async () => {
    assert.equal(
      Purchase.schema.indexes().some(
        ([f, o]) => f.businessId === 1 && f.purchaseReference === 1 && o?.unique === true,
      ),
      true,
    );
    await assert.rejects(() => Purchase.deleteMany({}), /cannot be deleted/i);
  });

  it('creates PO without changing stock, supports partial + final receive, blocks over-receive, replays idempotently, and enforces RBAC & tenant isolation', async () => {
    const createRes = await api('POST', '/api/v1/purchases', invTokenA, {
      supplierName: 'Deccan Agro',
      supplierPhone: '9876543210',
      purchaseDate: '2026-12-28',
      items: [{ productId: prodId, quantityOrdered: 10, unitPurchasePricePaise: 200000 }],
      discountPaise: 0,
      amountPaidPaise: 0,
      initialStatus: 'PENDING',
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.data?.purchaseReference, 'PO-2627-0001');
    assert.equal(poRepo.products.get(prodId)?.availableStock, 10); // Stock UNCHANGED!
    const poId = createRes.json.data!.id as string;

    // RBAC: inventory:manage_products without inventory:update_stock cannot receive
    const forbidden = await api(
      'POST',
      `/api/v1/purchases/${poId}/receive`,
      manageOnlyTokenA,
      { receivedDate: '2026-12-28', lines: [{ productId: prodId, quantity: 4 }] },
      { 'Idempotency-Key': 'rcv-forbidden-01' },
    );
    assert.equal(forbidden.status, 403);

    // Partial receive (+4 => 14)
    const rcv1 = await api(
      'POST',
      `/api/v1/purchases/${poId}/receive`,
      invTokenA,
      { receivedDate: '2026-12-28', lines: [{ productId: prodId, quantity: 4 }] },
      { 'Idempotency-Key': 'rcv-partial-0001' },
    );
    assert.equal(rcv1.status, 200);
    assert.equal((rcv1.json.data?.purchase as { stockStatus: string }).stockStatus, 'PARTIALLY_RECEIVED');
    assert.equal(poRepo.products.get(prodId)?.availableStock, 14);

    // Idempotent replay does NOT double-receive
    const replay = await api(
      'POST',
      `/api/v1/purchases/${poId}/receive`,
      invTokenA,
      { receivedDate: '2026-12-28', lines: [{ productId: prodId, quantity: 4 }] },
      { 'Idempotency-Key': 'rcv-partial-0001' },
    );
    assert.equal(replay.status, 200);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(poRepo.products.get(prodId)?.availableStock, 14);

    // Over-receive blocked (+7 > 6 remaining)
    const over = await api(
      'POST',
      `/api/v1/purchases/${poId}/receive`,
      invTokenA,
      { receivedDate: '2026-12-28', lines: [{ productId: prodId, quantity: 7 }] },
      { 'Idempotency-Key': 'rcv-over-000001' },
    );
    assert.equal(over.status, 409);
    assert.equal(over.json.error?.code, 'OVER_RECEIVE_NOT_ALLOWED');

    // Cancel blocked once partially received
    const cancelBlocked = await api('POST', `/api/v1/purchases/${poId}/cancel`, invTokenA);
    assert.equal(cancelBlocked.status, 409);

    // Final receive (+6 => 20)
    const rcv2 = await api(
      'POST',
      `/api/v1/purchases/${poId}/receive`,
      invTokenA,
      { receivedDate: '2026-12-28', lines: [{ productId: prodId, quantity: 6 }] },
      { 'Idempotency-Key': 'rcv-final-00001' },
    );
    assert.equal(rcv2.status, 200);
    assert.equal((rcv2.json.data?.purchase as { stockStatus: string }).stockStatus, 'RECEIVED');
    assert.equal(poRepo.products.get(prodId)?.availableStock, 20);
    assert.equal(poRepo.movements.length, 2);

    // Cross-tenant GET returns 404
    const cross = await api('GET', `/api/v1/purchases/${poId}`, ownerTokenB);
    assert.equal(cross.status, 404);
  });
});

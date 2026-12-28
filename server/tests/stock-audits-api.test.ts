import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { StockAdjustment, StockAudit } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  AuditProductLookup,
  StockAdjustmentDTO,
  StockAuditItemDTO,
  StockAuditRecord,
  StockAuditsRepository,
} from '../src/modules/stock-audits';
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
env.JWT_ACCESS_SECRET = 'stock-audits-integration-test-secret-32-chars-min!!';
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

class InMemAuditsRepo implements StockAuditsRepository {
  products = new Map<string, AuditProductLookup & { businessId: string }>();
  audits = new Map<string, StockAuditRecord>();
  adjustments: (StockAdjustmentDTO & { businessId: string })[] = [];
  movements: Array<{ productId: string; quantityDelta: number }> = [];
  auditLogs: AuditEntryInput[] = [];

  snapshot() {
    return {
      products: clone(this.products),
      audits: clone(this.audits),
      adjustments: clone(this.adjustments),
      movements: clone(this.movements),
    };
  }
  restore(s: ReturnType<InMemAuditsRepo['snapshot']>) {
    this.products = s.products;
    this.audits = s.audits;
    this.adjustments = s.adjustments;
    this.movements = s.movements;
  }

  async listAudits(businessId: string) {
    const all = Array.from(this.audits.values()).filter((a) => a.businessId === businessId);
    return {
      items: clone(all),
      totalItems: all.length,
      summary: {
        totalAudits: all.length,
        draftCount: all.filter((a) => a.status === 'DRAFT').length,
        completedCount: all.filter((a) => a.status === 'COMPLETED').length,
        totalDiscrepancyProducts: this.adjustments.filter((a) => a.businessId === businessId)
          .length,
      },
    };
  }
  async findAuditById(businessId: string, id: string) {
    const a = this.audits.get(id);
    if (!a || a.businessId !== businessId) return null;
    const adjs = this.adjustments.filter((x) => x.businessId === businessId && x.auditId === id);
    return { ...clone(a), adjustments: clone(adjs) };
  }
  async findProductById(businessId: string, id: string) {
    const p = this.products.get(id);
    return p && p.businessId === businessId ? clone(p) : null;
  }
  async createAudit(
    businessId: string,
    d: {
      auditReference: string;
      title?: string;
      auditDate: string;
      notes?: string;
      items: StockAuditItemDTO[];
      createdBy: string;
      createdByName: string;
    },
  ) {
    const now = new Date().toISOString();
    const rec: StockAuditRecord = {
      id: new Types.ObjectId().toHexString(),
      businessId,
      auditReference: d.auditReference,
      ...(d.title ? { title: d.title } : {}),
      auditDate: d.auditDate,
      status: 'DRAFT',
      ...(d.notes ? { notes: d.notes } : {}),
      items: clone(d.items),
      adjustments: [],
      createdBy: d.createdByName,
      createdAt: now,
      updatedAt: now,
    };
    this.audits.set(rec.id, rec);
    return clone(rec);
  }
  async updateDraftAudit(
    businessId: string,
    id: string,
    patch: { auditDate?: string; title?: string; notes?: string; items: StockAuditItemDTO[] },
  ) {
    const a = this.audits.get(id);
    if (!a || a.businessId !== businessId || a.status !== 'DRAFT') return null;
    a.items = clone(patch.items);
    if (patch.auditDate) a.auditDate = patch.auditDate;
    if (patch.title !== undefined) a.title = patch.title;
    if (patch.notes !== undefined) a.notes = patch.notes;
    return clone(a);
  }
  async applyProductDeltaAtomic(businessId: string, id: string, expected: number, delta: number) {
    const p = this.products.get(id);
    if (
      !p ||
      p.businessId !== businessId ||
      p.status !== 'ACTIVE' ||
      p.availableStock !== expected
    ) {
      return null;
    }
    p.availableStock += delta;
    return p.availableStock;
  }
  async completeAuditAtomic(businessId: string, id: string, _u: string, name: string, at: Date) {
    const a = this.audits.get(id);
    if (!a || a.businessId !== businessId || a.status !== 'DRAFT') return null;
    a.status = 'COMPLETED';
    a.completedBy = name;
    a.completedAt = at.toISOString();
    return clone(a);
  }
  async cancelAuditAtomic(businessId: string, id: string) {
    const a = this.audits.get(id);
    if (!a || a.businessId !== businessId || a.status !== 'DRAFT') return null;
    a.status = 'CANCELLED';
    return clone(a);
  }
  async createAdjustments(
    businessId: string,
    entries: readonly {
      auditId: string;
      auditReference: string;
      productId: string;
      productName: string;
      sku: string;
      unit: string;
      systemQtyBefore: number;
      physicalQuantity: number;
      difference: number;
      systemQtyAfter: number;
      adjustmentDate: string;
      reason?: string;
      appliedBy: string;
      appliedByName: string;
    }[],
  ) {
    const created: StockAdjustmentDTO[] = [];
    for (const e of entries) {
      const dto: StockAdjustmentDTO = {
        id: new Types.ObjectId().toHexString(),
        auditId: e.auditId,
        auditReference: e.auditReference,
        productId: e.productId,
        productName: e.productName,
        sku: e.sku,
        unit: e.unit,
        systemQtyBefore: e.systemQtyBefore,
        physicalQuantity: e.physicalQuantity,
        difference: e.difference,
        systemQtyAfter: e.systemQtyAfter,
        adjustmentDate: e.adjustmentDate,
        ...(e.reason ? { reason: e.reason } : {}),
        appliedBy: e.appliedByName,
        createdAt: new Date().toISOString(),
      };
      this.adjustments.push({ ...dto, businessId });
      created.push(dto);
    }
    return created;
  }
  async createAuditMovements(
    _b: string,
    entries: readonly { productId: string; quantityDelta: number }[],
  ) {
    for (const e of entries)
      this.movements.push({ productId: e.productId, quantityDelta: e.quantityDelta });
  }
  async listAdjustments(businessId: string) {
    const items = this.adjustments.filter((a) => a.businessId === businessId);
    return { items: clone(items), totalItems: items.length };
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

describe('StockAudit & StockAdjustment schemas & APIs', () => {
  let authRepo: InMemoryAuthRepository;
  let repo: InMemAuditsRepo;
  let idemRepo: InMemIdemRepo;
  let counterMap: Map<string, number>;
  let server: http.Server;
  let baseUrl: string;
  let passHash: string;
  let ownerTokenA: string;
  let invTokenA: string;
  let prod1Id: string;
  let prod2Id: string;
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
      body: JSON.stringify({ identifier, password: 'TestPassword123' }),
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
        error?: { code: string; details?: { affected?: unknown[] } };
      },
    };
  };

  before(async () => {
    passHash = await hashPassword('TestPassword123');
  });

  beforeEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
    authRepo = new InMemoryAuthRepository();
    repo = new InMemAuditsRepo();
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

    const bizA = authRepo.seedBusiness({ name: 'Sri Balaji', code: 'SBM01', status: 'ACTIVE' });
    const ownerRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const invRole = authRepo.seedRole({
      businessId: bizA.id,
      key: 'INVENTORY',
      name: 'Inventory',
      defaultPermissions: ['inventory:update_stock'],
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: ownerRole.id,
      fullName: 'Owner',
      username: 'owner.a',
      phone: '9876543210',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      roleId: invRole.id,
      fullName: 'Counter',
      username: 'inv.a',
      phone: '9876543211',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    prod1Id = new Types.ObjectId().toHexString();
    prod2Id = new Types.ObjectId().toHexString();
    repo.products.set(prod1Id, {
      id: prod1Id,
      businessId: bizA.id,
      name: 'Oil 15kg',
      sku: 'OIL-15',
      unit: 'Tin',
      availableStock: 10,
      status: 'ACTIVE',
    });
    repo.products.set(prod2Id, {
      id: prod2Id,
      businessId: bizA.id,
      name: 'Rice 25kg',
      sku: 'RICE-25',
      unit: 'Bag',
      availableStock: 20,
      status: 'ACTIVE',
    });

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      stockAudits: {
        repo,
        authRepo,
        counterService: createCounterService(counterStore),
        idempotencyService: idemSvc,
        now: () => fixedNow,
        transactionRunner: txRunner,
      },
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    ownerTokenA = await login('owner.a');
    invTokenA = await login('inv.a');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('declares unique double-adjust guard index and blocks mutations', async () => {
    assert.equal(
      StockAudit.schema
        .indexes()
        .some(([f, o]) => f.businessId === 1 && f.auditReference === 1 && o?.unique === true),
      true,
    );
    assert.equal(
      StockAdjustment.schema
        .indexes()
        .some(
          ([f, o]) =>
            f.businessId === 1 && f.auditId === 1 && f.productId === 1 && o?.unique === true,
        ),
      true,
    );
    await assert.rejects(() => StockAdjustment.updateMany({}, {}), /immutable/i);
  });

  it('detects stale snapshots, aborts atomically, refreshes only stale items, enforces RBAC, and finalizes after recount', async () => {
    const draftRes = await api('POST', '/api/v1/stock-audits', invTokenA, {
      auditDate: '2026-12-28',
      items: [
        { productId: prod1Id, physicalQuantity: 8 },
        { productId: prod2Id, physicalQuantity: 20 },
      ],
    });
    assert.equal(draftRes.status, 201);
    const auditId = draftRes.json.data!.id as string;

    // RBAC: inventory:update_stock without inventory:approve_writeoff cannot finalize
    const denied = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/finalize`,
      invTokenA,
      { adjustmentDate: '2026-12-28' },
      { 'Idempotency-Key': 'aud-fin-denied-01' },
    );
    assert.equal(denied.status, 403);

    // Mutate prod1 stock AFTER snapshot => stale stock!
    repo.products.get(prod1Id)!.availableStock = 15;
    const stale = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/finalize`,
      ownerTokenA,
      { adjustmentDate: '2026-12-28' },
      { 'Idempotency-Key': 'aud-fin-stale-001' },
    );
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error?.code, 'STALE_STOCK_SNAPSHOT');
    assert.equal(stale.json.error?.details?.affected?.length, 1);
    assert.equal(repo.products.get(prod1Id)?.availableStock, 15);
    assert.equal(repo.products.get(prod2Id)?.availableStock, 20);
    assert.equal(repo.audits.get(auditId)?.status, 'DRAFT');

    // Refresh stale items => clears prod1 physicalQuantity, preserves prod2 count (20)!
    const refreshed = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/refresh-stale`,
      invTokenA,
      {},
    );
    assert.equal(refreshed.status, 200);
    const items = refreshed.json.data!.items as StockAuditItemDTO[];
    assert.equal(items.find((i) => i.productId === prod1Id)?.systemQuantity, 15);
    assert.equal(items.find((i) => i.productId === prod1Id)?.physicalQuantity, null);
    assert.equal(items.find((i) => i.productId === prod2Id)?.physicalQuantity, 20);

    // Recount prod1 = 13 (shortage -2) and finalize
    await api('PATCH', `/api/v1/stock-audits/${auditId}`, invTokenA, {
      counts: { [prod1Id]: 13 },
    });
    const fin = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/finalize`,
      ownerTokenA,
      { adjustmentDate: '2026-12-28', reason: 'Damaged tins' },
      { 'Idempotency-Key': 'aud-fin-ok-000001' },
    );
    assert.equal(fin.status, 200);
    assert.equal(repo.products.get(prod1Id)?.availableStock, 13);
    assert.equal(repo.products.get(prod2Id)?.availableStock, 20); // Matched => untouched!
    assert.equal(repo.adjustments.length, 1);
    assert.equal(repo.movements.length, 1);
    assert.equal(repo.movements[0].quantityDelta, -2);

    // Duplicate finalization with same Idempotency-Key replays without double-adjusting stock
    const replay = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/finalize`,
      ownerTokenA,
      { adjustmentDate: '2026-12-28', reason: 'Damaged tins' },
      { 'Idempotency-Key': 'aud-fin-ok-000001' },
    );
    assert.equal(replay.status, 200);
    assert.equal(repo.products.get(prod1Id)?.availableStock, 13);
    assert.equal(repo.adjustments.length, 1);
    assert.equal(repo.movements.length, 1);

    // Re-finalizing a COMPLETED audit with a NEW key is rejected
    const secondFin = await api(
      'POST',
      `/api/v1/stock-audits/${auditId}/finalize`,
      ownerTokenA,
      { adjustmentDate: '2026-12-28' },
      { 'Idempotency-Key': 'aud-fin-dup-new-key' },
    );
    assert.equal(secondFin.status, 409);
    assert.equal(repo.products.get(prod1Id)?.availableStock, 13);
  });
});

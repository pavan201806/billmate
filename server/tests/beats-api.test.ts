import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createApp } from '../src/app';
import { Beat } from '../src/models/Beat';
import { Counter } from '../src/models/Counter';
import { Customer } from '../src/models/Customer';
import { Invoice } from '../src/models/Invoice';
import { Payment } from '../src/models/Payment';
import {
  type BeatDetailDTO,
  type BeatOptionDTO,
  type BeatRecord,
  type BeatsRepository,
} from '../src/modules/beats';
import type {
  CustomerBeatSummaryDTO,
  CustomerRecord,
  CustomersRepository,
} from '../src/modules/customers';
import type { ReportsRepository } from '../src/modules/reports/reports.routes';
import type { CounterService } from '../src/services/counter.service';
import { env } from '../src/config/env';
import { signAccessToken } from '../src/utils/jwt';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

env.JWT_ACCESS_SECRET = 'beats-integration-test-secret-32-chars-minimum!!';

const ORIGIN = 'http://localhost:5173';
const BIZ_A = '507f1f77bcf86cd799439011';
const BIZ_B = '507f1f77bcf86cd799439012';
const STAFF_OWNER = '507f1f77bcf86cd799439021';
const STAFF_INVENTORY = '507f1f77bcf86cd799439022';
const STAFF_OTHER_BIZ = '507f1f77bcf86cd799439023';

const newOid = (n: number): string => `507f1f77bcf86cd79944${String(n).padStart(4, '0')}`;

const makeBearer = (userId: string, businessId: string, role: string, sessionId: string) =>
  `Bearer ${signAccessToken({
    sub: userId,
    bid: businessId,
    sid: sessionId,
    role: role as never,
  })}`;

describe('Beat model, Counter & historical snapshot schema configuration', () => {
  it('declares unique tenant-scoped Beat indexes and blocks hard delete', () => {
    const indexes = Beat.schema.indexes();
    assert.ok(
      indexes.some(
        ([k, opts]) =>
          k.businessId === 1 && k.beatCode === 1 && (opts as { unique?: boolean }).unique,
      ),
    );
    assert.ok(
      indexes.some(
        ([k, opts]) =>
          k.businessId === 1 && k.normalizedName === 1 && (opts as { unique?: boolean }).unique,
      ),
    );
    assert.ok(
      (Counter.schema.path('key') as { enumValues?: string[] }).enumValues?.includes('BEAT'),
    );
    assert.ok(Customer.schema.path('beatId'));
    const invSnap = Invoice.schema.path('customerSnapshot') as {
      schema?: { path: (k: string) => unknown };
    };
    assert.ok(invSnap.schema?.path('beatId'));
    assert.ok(invSnap.schema?.path('beatCode'));
    assert.ok(invSnap.schema?.path('beatName'));
    const paySnap = Payment.schema.path('customerSnapshot') as {
      schema?: { path: (k: string) => unknown };
    };
    assert.ok(paySnap.schema?.path('beatId'));
  });
});

describe('Beats APIs + Customer + Reports Integration (in-memory repos)', () => {
  it('creates beats with auto-generated unique codes, prevents duplicates, links customers, enforces inactive beat guard, and isolates tenants', async () => {
    const authRepo = new InMemoryAuthRepository();

    const ownerToken = makeBearer(STAFF_OWNER, BIZ_A, 'OWNER', '507f1f77bcf86cd799439099');
    const invToken = makeBearer(STAFF_INVENTORY, BIZ_A, 'INVENTORY', '507f1f77bcf86cd799439098');
    const otherBizToken = makeBearer(STAFF_OTHER_BIZ, BIZ_B, 'OWNER', '507f1f77bcf86cd799439097');

    authRepo.seedBusiness({ id: BIZ_A, name: 'Biz A', code: 'BIZA', status: 'ACTIVE' });
    authRepo.seedBusiness({ id: BIZ_B, name: 'Biz B', code: 'BIZB', status: 'ACTIVE' });
    authRepo.seedRole({
      id: 'role-owner-a',
      businessId: BIZ_A,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ['app:full_access'],
    });
    authRepo.seedRole({
      id: 'role-inv-a',
      businessId: BIZ_A,
      key: 'INVENTORY',
      name: 'Inventory',
      defaultPermissions: ['inventory:update_stock'],
    });
    authRepo.seedRole({
      id: 'role-owner-b',
      businessId: BIZ_B,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ['app:full_access'],
    });
    authRepo.seedUser({
      id: STAFF_OWNER,
      businessId: BIZ_A,
      roleId: 'role-owner-a',
      fullName: 'Arjun Rao',
      username: 'arjun',
      phone: '9876543210',
      passwordHash: 'hash',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      permissionOverrides: { granted: [], revoked: [] },
      lastLoginAt: null,
      passwordChangedAt: new Date(),
    });
    authRepo.seedUser({
      id: STAFF_INVENTORY,
      businessId: BIZ_A,
      roleId: 'role-inv-a',
      fullName: 'Store Clerk',
      username: 'clerk',
      phone: '9876543211',
      passwordHash: 'hash',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      permissionOverrides: { granted: [], revoked: [] },
      lastLoginAt: null,
      passwordChangedAt: new Date(),
    });
    authRepo.seedUser({
      id: STAFF_OTHER_BIZ,
      businessId: BIZ_B,
      roleId: 'role-owner-b',
      fullName: 'Other Owner',
      username: 'other',
      phone: '9876543212',
      passwordHash: 'hash',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      permissionOverrides: { granted: [], revoked: [] },
      lastLoginAt: null,
      passwordChangedAt: new Date(),
    });
    authRepo.sessions.set('507f1f77bcf86cd799439099', {
      id: '507f1f77bcf86cd799439099',
      businessId: BIZ_A,
      staffUserId: STAFF_OWNER,
      refreshTokenHash: 'h',
      deviceLabel: 'Test',
      ipAddress: '127.0.0.1',
      rememberTerminal: false,
      lastActiveAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });
    authRepo.sessions.set('507f1f77bcf86cd799439098', {
      id: '507f1f77bcf86cd799439098',
      businessId: BIZ_A,
      staffUserId: STAFF_INVENTORY,
      refreshTokenHash: 'h',
      deviceLabel: 'Test',
      ipAddress: '127.0.0.1',
      rememberTerminal: false,
      lastActiveAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });
    authRepo.sessions.set('507f1f77bcf86cd799439097', {
      id: '507f1f77bcf86cd799439097',
      businessId: BIZ_B,
      staffUserId: STAFF_OTHER_BIZ,
      refreshTokenHash: 'h',
      deviceLabel: 'Test',
      ipAddress: '127.0.0.1',
      rememberTerminal: false,
      lastActiveAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });
    const invSessionToken = invToken;
    const otherBizSessionToken = otherBizToken;

    const beats = new Map<string, BeatRecord>();
    const customers = new Map<string, CustomerRecord>();
    let seq = 0;
    let custSeq = 0;
    let idSeq = 1;

    const fakeCounters: CounterService = {
      async nextSequence(_bid, key) {
        if (key === 'BEAT') {
          seq += 1;
          return { key, period: 'GLOBAL', seq };
        }
        custSeq += 1;
        return { key, period: 'GLOBAL', seq: custSeq };
      },
    };

    const beatsRepo: BeatsRepository = {
      async listBeats(businessId, query) {
        const all = Array.from(beats.values()).filter((b) => b.businessId === businessId);
        const active = all.filter((b) => b.status === 'ACTIVE').length;
        const bizCusts = Array.from(customers.values()).filter((c) => c.businessId === businessId);
        const assignedCustomers = bizCusts.filter((c) => c.beatId).length;
        const filtered = all
          .filter((b) => (query.status === 'ALL' ? true : b.status === query.status))
          .filter((b) =>
            query.search
              ? b.name.toLowerCase().includes(query.search.toLowerCase()) ||
                b.beatCode.toLowerCase().includes(query.search.toLowerCase()) ||
                (b.area ?? '').toLowerCase().includes(query.search.toLowerCase())
              : true,
          )
          .map((b) => ({
            ...b,
            customerCount: bizCusts.filter((c) => c.beatId === b.id).length,
            activeCustomerCount: bizCusts.filter((c) => c.beatId === b.id && c.status === 'ACTIVE')
              .length,
          }));
        return {
          items: filtered,
          totalItems: filtered.length,
          summary: {
            total: all.length,
            active,
            inactive: all.length - active,
            assignedCustomers,
            unassignedCustomers: bizCusts.length - assignedCustomers,
          },
        };
      },
      async listBeatOptions(businessId, includeInactive): Promise<BeatOptionDTO[]> {
        return Array.from(beats.values())
          .filter((b) => b.businessId === businessId && (includeInactive || b.status === 'ACTIVE'))
          .map((b) => ({
            id: b.id,
            beatCode: b.beatCode,
            name: b.name,
            ...(b.area ? { area: b.area } : {}),
            ...(b.assignedSalespersonName
              ? { assignedSalespersonName: b.assignedSalespersonName }
              : {}),
            status: b.status,
          }));
      },
      async listSalespersonOptions(businessId) {
        return Array.from(authRepo.users.values())
          .filter((u) => u.businessId === businessId && u.status === 'ACTIVE')
          .map((u) => ({ id: u.id, fullName: u.fullName, username: u.username }));
      },
      async findSalespersonById(businessId, staffUserId) {
        const u = authRepo.users.get(staffUserId);
        if (!u || u.businessId !== businessId) return null;
        return { id: u.id, fullName: u.fullName, status: u.status };
      },
      async findBeatById(businessId, beatId) {
        const b = beats.get(beatId);
        if (!b || b.businessId !== businessId) return null;
        const bizCusts = Array.from(customers.values()).filter((c) => c.beatId === b.id);
        return { ...b, customerCount: bizCusts.length, activeCustomerCount: bizCusts.length };
      },
      async getBeatDetail(businessId, beatId): Promise<BeatDetailDTO | null> {
        const b = beats.get(beatId);
        if (!b || b.businessId !== businessId) return null;
        const list = Array.from(customers.values()).filter(
          (c) => c.businessId === businessId && c.beatId === b.id,
        );
        return {
          ...b,
          customerCount: list.length,
          activeCustomerCount: list.filter((c) => c.status === 'ACTIVE').length,
          totalSalesPaise: 150000,
          totalCollectedPaise: 50000,
          totalOutstandingPaise: 100000,
          customers: list.map((c) => ({
            id: c.id,
            customerCode: c.customerCode,
            name: c.name,
            phone: c.phone,
            customerType: c.customerType,
            status: c.status,
            openingBalancePaise: c.openingBalancePaise,
            outstandingBalancePaise: c.outstandingBalancePaise,
            totalSalesPaise: 150000,
          })),
        };
      },
      async findBeatByCode(businessId, beatCode, excludeBeatId) {
        return (
          Array.from(beats.values()).find(
            (b) => b.businessId === businessId && b.beatCode === beatCode && b.id !== excludeBeatId,
          ) ?? null
        );
      },
      async findBeatByName(businessId, normalizedName, excludeBeatId) {
        return (
          Array.from(beats.values()).find(
            (b) =>
              b.businessId === businessId &&
              b.normalizedName === normalizedName &&
              b.id !== excludeBeatId,
          ) ?? null
        );
      },
      async createBeat(businessId, data) {
        const id = newOid(idSeq++);
        const now = new Date().toISOString();
        const rec: BeatRecord = {
          id,
          businessId,
          beatCode: data.beatCode,
          name: data.name,
          normalizedName: data.normalizedName,
          ...(data.area ? { area: data.area } : {}),
          ...(data.description ? { description: data.description } : {}),
          assignedSalespersonId: data.assignedSalespersonId,
          ...(data.assignedSalespersonName
            ? { assignedSalespersonName: data.assignedSalespersonName }
            : {}),
          status: data.status,
          customerCount: 0,
          activeCustomerCount: 0,
          totalSalesPaise: 0,
          totalOutstandingPaise: 0,
          createdAt: now,
          updatedAt: now,
        };
        beats.set(id, rec);
        return rec;
      },
      async updateBeat(businessId, beatId, data) {
        const cur = beats.get(beatId);
        if (!cur || cur.businessId !== businessId) return null;
        const next: BeatRecord = {
          ...cur,
          beatCode: data.beatCode,
          name: data.name,
          normalizedName: data.normalizedName,
          area: data.area,
          description: data.description,
          assignedSalespersonId: data.assignedSalespersonId,
          assignedSalespersonName: data.assignedSalespersonName,
          updatedAt: new Date().toISOString(),
        };
        beats.set(beatId, next);
        return next;
      },
      async setBeatStatus(businessId, beatId, status) {
        const cur = beats.get(beatId);
        if (!cur || cur.businessId !== businessId) return null;
        const count = Array.from(customers.values()).filter((c) => c.beatId === beatId).length;
        const next: BeatRecord = {
          ...cur,
          status,
          customerCount: count,
          activeCustomerCount: count,
          updatedAt: new Date().toISOString(),
        };
        beats.set(beatId, next);
        return next;
      },
      async createAuditLog() {},
    };

    const customersRepo: CustomersRepository = {
      async findBeatById(businessId, beatId): Promise<CustomerBeatSummaryDTO | null> {
        const b = beats.get(beatId);
        if (!b || b.businessId !== businessId) return null;
        return {
          id: b.id,
          beatCode: b.beatCode,
          name: b.name,
          ...(b.area ? { area: b.area } : {}),
          ...(b.assignedSalespersonName
            ? { assignedSalespersonName: b.assignedSalespersonName }
            : {}),
          status: b.status,
        };
      },
      async listCustomers(businessId, query) {
        const filtered = Array.from(customers.values()).filter((c) => {
          if (c.businessId !== businessId) return false;
          if (query.beatId === 'UNASSIGNED') return !c.beatId;
          if (query.beatId) return c.beatId === query.beatId;
          return true;
        });
        return {
          items: filtered.map((c) => {
            const b = c.beatId ? beats.get(c.beatId) : undefined;
            return {
              ...c,
              ...(b
                ? {
                    beat: {
                      id: b.id,
                      beatCode: b.beatCode,
                      name: b.name,
                      status: b.status,
                    },
                  }
                : {}),
            };
          }),
          totalItems: filtered.length,
          summary: {
            total: filtered.length,
            active: filtered.length,
            inactiveCount: 0,
            wholesale: 0,
            retail: filtered.length,
            withDues: 0,
            totalOutstandingPaise: 0,
          },
        };
      },
      async findCustomerById(businessId, customerId) {
        const c = customers.get(customerId);
        if (!c || c.businessId !== businessId) return null;
        const b = c.beatId ? beats.get(c.beatId) : undefined;
        return {
          ...c,
          ...(b
            ? {
                beat: {
                  id: b.id,
                  beatCode: b.beatCode,
                  name: b.name,
                  status: b.status,
                },
              }
            : {}),
        };
      },
      async findCustomerByCode(businessId, code, exclude) {
        return (
          Array.from(customers.values()).find(
            (c) => c.businessId === businessId && c.customerCode === code && c.id !== exclude,
          ) ?? null
        );
      },
      async findCustomerByPhone(businessId, phone, exclude) {
        return (
          Array.from(customers.values()).find(
            (c) => c.businessId === businessId && c.phone === phone && c.id !== exclude,
          ) ?? null
        );
      },
      async createCustomer(businessId, data) {
        const id = newOid(idSeq++);
        const b = data.beatId ? beats.get(data.beatId) : undefined;
        const rec: CustomerRecord = {
          id,
          businessId,
          customerCode: data.customerCode,
          name: data.name,
          normalizedName: data.normalizedName,
          phone: data.phone,
          customerType: data.customerType,
          openingBalancePaise: data.openingBalancePaise,
          outstandingBalancePaise: data.openingBalancePaise,
          beatId: data.beatId ?? null,
          ...(b
            ? { beat: { id: b.id, beatCode: b.beatCode, name: b.name, status: b.status } }
            : {}),
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        customers.set(id, rec);
        return rec;
      },
      async updateCustomer(businessId, customerId, data) {
        const cur = customers.get(customerId);
        if (!cur || cur.businessId !== businessId) return null;
        const nextBeatId = data.beatId !== undefined ? data.beatId : cur.beatId;
        const b = nextBeatId ? beats.get(nextBeatId) : undefined;
        const updated: CustomerRecord = {
          ...cur,
          customerCode: data.customerCode,
          name: data.name,
          normalizedName: data.normalizedName,
          phone: data.phone,
          customerType: data.customerType,
          beatId: nextBeatId,
          beat: b ? { id: b.id, beatCode: b.beatCode, name: b.name, status: b.status } : undefined,
          updatedAt: new Date().toISOString(),
        };
        customers.set(customerId, updated);
        return updated;
      },
      async setCustomerStatus(businessId, customerId, status) {
        const cur = customers.get(customerId);
        if (!cur || cur.businessId !== businessId) return null;
        const updated = { ...cur, status };
        customers.set(customerId, updated);
        return updated;
      },
      async createAuditLog() {},
    };

    const reportsRepo: ReportsRepository = {
      async getInventoryCounts() {
        return { totalProducts: 0, lowStockCount: 0, outOfStockCount: 0 };
      },
      async getFinancialSummary() {
        return {
          invoiceCount: 1,
          grossSalesPaise: 150000,
          returnCreditsPaise: 0,
          netSalesPaise: 150000,
          totalCollectedPaise: 50000,
          totalOutstandingPaise: 100000,
          pendingInvoiceCount: 1,
          activeCustomerCount: 2,
          activeBeatCount: 1,
          byBeat: [
            {
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              customerCount: 1,
              netSalesPaise: 150000,
              outstandingPaise: 100000,
            },
          ],
        };
      },
      async getSalesData(_bid, from, to, beatId) {
        return {
          range: { from, to },
          summary: {
            totalInvoices: beatId ? 1 : 2,
            grossSalesPaise: beatId ? 150000 : 250000,
            returnCreditsPaise: 0,
            netSalesPaise: beatId ? 150000 : 250000,
            averageInvoicePaise: 125000,
          },
          trend: [
            {
              dateKey: from,
              invoiceCount: beatId ? 1 : 2,
              grossSalesPaise: beatId ? 150000 : 250000,
              returnCreditsPaise: 0,
              netSalesPaise: beatId ? 150000 : 250000,
              taxPaise: 0,
            },
          ],
          byBeat: [
            {
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              invoiceCount: 1,
              grossSalesPaise: 150000,
              returnCreditsPaise: 0,
              netSalesPaise: 150000,
            },
          ],
        };
      },
      async getCollectionsData(_bid, from, to) {
        return {
          range: { from, to },
          totalCollectedPaise: 50000,
          outgoingRefundsPaise: 0,
          outgoingRefundCount: 0,
          byMethod: [{ method: 'CASH', count: 1, amountPaise: 50000 }],
          trend: [{ dateKey: from, count: 1, amountPaise: 50000 }],
          byBeat: [
            {
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              count: 1,
              amountPaise: 50000,
            },
          ],
        };
      },
      async getOutstandingData() {
        return {
          totalOutstandingPaise: 100000,
          items: [
            {
              invoiceId: 'i1',
              invoiceNumber: 'INV-0001',
              customerName: 'Ravi Store',
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              dateKey: '2026-12-01',
              grandTotalPaise: 150000,
              amountPaidPaise: 50000,
              returnedCreditPaise: 0,
              effectiveBalanceDuePaise: 100000,
              paymentStatus: 'PARTIAL',
            },
          ],
          byBeat: [
            {
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              invoiceCount: 1,
              outstandingPaise: 100000,
            },
          ],
        };
      },
      async getPurchasesData(_bid, from, to) {
        return { range: { from, to }, totalPurchaseValuePaise: 0, trend: [], exportRows: [] };
      },
      async getProductsData(_bid, from, to) {
        return { range: { from, to }, items: [] };
      },
      async getCustomersData(_bid, from, to) {
        return {
          range: { from, to },
          items: [
            {
              customerId: 'c1',
              customerName: 'Ravi Store',
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              invoiceCount: 1,
              grossSalesPaise: 150000,
              outstandingPaise: 100000,
            },
          ],
          byBeat: [
            {
              beatId: 'b1',
              beatCode: 'BEAT-0001',
              beatName: 'Old Town Route',
              customerCount: 1,
              activeCustomerCount: 1,
              invoiceCount: 1,
              grossSalesPaise: 150000,
              outstandingPaise: 100000,
            },
          ],
        };
      },
      async getInventoryData() {
        return {
          totalActiveSkus: 0,
          totalUnitsInStock: 0,
          lowStockCount: 0,
          outOfStockCount: 0,
          items: [],
        };
      },
    };

    const txRunner = async <T>(fn: (s: never) => Promise<T>) => fn({} as never);

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      beats: {
        repo: beatsRepo,
        authRepo,
        counterService: fakeCounters,
        transactionRunner: txRunner,
        allowedOriginsProvider: () => [ORIGIN],
      },
      customers: {
        repo: customersRepo,
        authRepo,
        counterService: fakeCounters,
        transactionRunner: txRunner,
        allowedOriginsProvider: () => [ORIGIN],
      },
      reports: { repo: reportsRepo, authRepo },
    });

    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}/api/v1`;

    try {
      // 1. Auto-generate BEAT-0001
      const c1 = await fetch(`${base}/beats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Authorization: ownerToken,
        },
        body: JSON.stringify({
          name: 'Old Town Route',
          area: 'Main Bazaar',
          assignedSalespersonId: STAFF_OWNER,
        }),
      });
      assert.equal(c1.status, 201);
      const b1Json = (await c1.json()) as { data: BeatRecord };
      assert.equal(b1Json.data.beatCode, 'BEAT-0001');
      assert.equal(b1Json.data.assignedSalespersonName, 'Arjun Rao');

      // 2. Duplicate beat name rejected
      const dupName = await fetch(`${base}/beats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Authorization: ownerToken,
        },
        body: JSON.stringify({ name: 'old town route' }),
      });
      assert.equal(dupName.status, 409);

      // 3. RBAC blocks INVENTORY role from creating/reading beats
      const rbacDenied = await fetch(`${base}/beats`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Authorization: invSessionToken,
        },
        body: JSON.stringify({ name: 'Unauthorized Beat' }),
      });
      assert.equal(rbacDenied.status, 403);

      // 4. Create customer assigned to Beat 1 + unassigned customer
      const custBeat = await fetch(`${base}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: ownerToken },
        body: JSON.stringify({
          name: 'Ravi Store',
          phone: '9876543299',
          customerType: 'RETAIL',
          beatId: b1Json.data.id,
        }),
      });
      assert.equal(custBeat.status, 201);
      const cust1 = (await custBeat.json()) as { data: CustomerRecord };
      assert.equal(cust1.data.beatId, b1Json.data.id);
      assert.equal(cust1.data.beat?.name, 'Old Town Route');

      const custUnassigned = await fetch(`${base}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: ownerToken },
        body: JSON.stringify({
          name: 'Walk Street Shop',
          phone: '9876543298',
          customerType: 'RETAIL',
        }),
      });
      assert.equal(custUnassigned.status, 201);

      // 5. Filter customers by UNASSIGNED and by beatId
      const unRes = await fetch(`${base}/customers?beatId=UNASSIGNED`, {
        headers: { Authorization: ownerToken },
      });
      const unJson = (await unRes.json()) as { data: { items: CustomerRecord[] } };
      assert.equal(unJson.data.items.length, 1);
      assert.equal(unJson.data.items[0].name, 'Walk Street Shop');

      // 6. Deactivate Beat 1 (returns warning because 1 customer assigned)
      const deact = await fetch(`${base}/beats/${b1Json.data.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: ownerToken },
        body: JSON.stringify({ status: 'INACTIVE' }),
      });
      assert.equal(deact.status, 200);
      const deactJson = (await deact.json()) as { warning?: string };
      assert.ok(deactJson.warning?.includes('1 customer'));

      // 7. Block assigning inactive beat to new customer
      const blockNew = await fetch(`${base}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: ownerToken },
        body: JSON.stringify({
          name: 'Blocked Customer',
          phone: '9876543297',
          customerType: 'RETAIL',
          beatId: b1Json.data.id,
        }),
      });
      assert.equal(blockNew.status, 400);

      // 8. Allow keeping existing inactive beat during unrelated edit on cust1
      const keepExisting = await fetch(`${base}/customers/${cust1.data.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: ownerToken },
        body: JSON.stringify({
          customerCode: cust1.data.customerCode,
          name: 'Ravi Store Updated',
          phone: cust1.data.phone,
          customerType: 'RETAIL',
          beatId: b1Json.data.id,
        }),
      });
      assert.equal(keepExisting.status, 200);

      // 9. Cross-tenant isolation (Biz B gets 404 on Biz A beat)
      const cross = await fetch(`${base}/beats/${b1Json.data.id}`, {
        headers: { Authorization: otherBizSessionToken },
      });
      assert.equal(cross.status, 404);

      // 10. CSV exports include Beat columns and beats summary CSV works
      const outCsv = await fetch(
        `${base}/reports/outstanding/export?from=2026-12-01&to=2026-12-31`,
        { headers: { Authorization: ownerToken } },
      );
      assert.equal(outCsv.status, 200);
      const outCsvText = await outCsv.text();
      assert.ok(outCsvText.includes('Beat Code,Beat Name'));
      assert.ok(outCsvText.includes('BEAT-0001,Old Town Route'));

      const beatsCsv = await fetch(`${base}/reports/beats/export?from=2026-12-01&to=2026-12-31`, {
        headers: { Authorization: ownerToken },
      });
      assert.equal(beatsCsv.status, 200);
      assert.ok((await beatsCsv.text()).includes('Beat Code,Beat Name,Invoices'));
    } finally {
      server.close();
    }
  });
});

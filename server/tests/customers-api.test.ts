import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { Customer } from '../src/models';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  CreateCustomerRecordInput,
  CustomerRecord,
  CustomersRepository,
  UpdateCustomerRecordInput,
} from '../src/modules/customers';
import type { AuditEntryInput } from '../src/services/audit.service';
import { createCounterService, type CounterStore } from '../src/services/counter.service';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'customers-integration-test-secret-32-chars-min!!';

class InMemoryCustomersRepository implements CustomersRepository {
  public customers = new Map<string, CustomerRecord>();
  public auditLogs: AuditEntryInput[] = [];

  async listCustomers(
    businessId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      customerType?: 'RETAIL' | 'WHOLESALE';
      balanceStatus?: 'DUE' | 'SETTLED';
      status: 'ACTIVE' | 'INACTIVE' | 'ALL';
      sortBy: 'name' | 'createdAt' | 'creditLimit' | 'openingBalance';
      sortOrder: 'asc' | 'desc';
    },
  ) {
    const bizRows = Array.from(this.customers.values()).filter((c) => c.businessId === businessId);

    const summary = {
      total: 0,
      active: 0,
      inactiveCount: 0,
      wholesale: 0,
      retail: 0,
      withDues: 0,
      totalOutstandingPaise: 0,
    };
    for (const c of bizRows) {
      if (c.status !== 'ACTIVE') {
        summary.inactiveCount += 1;
        continue;
      }
      summary.total += 1;
      summary.active += 1;
      if (c.customerType === 'WHOLESALE') summary.wholesale += 1;
      else summary.retail += 1;
      if (c.openingBalancePaise > 0) {
        summary.withDues += 1;
        summary.totalOutstandingPaise += c.openingBalancePaise;
      }
    }

    const q = query.search?.toLowerCase();
    const filtered = bizRows
      .filter((c) => (query.status === 'ALL' ? true : c.status === query.status))
      .filter((c) => (query.customerType ? c.customerType === query.customerType : true))
      .filter((c) => {
        if (query.balanceStatus === 'DUE') return c.openingBalancePaise > 0;
        if (query.balanceStatus === 'SETTLED') return c.openingBalancePaise === 0;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = query.sortOrder === 'desc' ? -1 : 1;
        if (query.sortBy === 'name') return a.normalizedName.localeCompare(b.normalizedName) * dir;
        if (query.sortBy === 'creditLimit') {
          return ((a.creditLimitPaise ?? 0) - (b.creditLimitPaise ?? 0)) * dir;
        }
        if (query.sortBy === 'openingBalance') {
          return (a.openingBalancePaise - b.openingBalancePaise) * dir;
        }
        return a.createdAt.localeCompare(b.createdAt) * dir;
      });

    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((c) => ({ ...c })),
      totalItems: filtered.length,
      summary,
    };
  }

  async findCustomerById(businessId: string, customerId: string) {
    const rec = this.customers.get(customerId);
    if (!rec || rec.businessId !== businessId) return null;
    return { ...rec };
  }

  async findCustomerByCode(businessId: string, customerCode: string, excludeCustomerId?: string) {
    for (const c of this.customers.values()) {
      if (c.businessId !== businessId) continue;
      if (excludeCustomerId && c.id === excludeCustomerId) continue;
      if (c.customerCode === customerCode) return { ...c };
    }
    return null;
  }

  async findCustomerByPhone(businessId: string, phone: string, excludeCustomerId?: string) {
    for (const c of this.customers.values()) {
      if (c.businessId !== businessId) continue;
      if (excludeCustomerId && c.id === excludeCustomerId) continue;
      if (c.phone === phone) return { ...c };
    }
    return null;
  }

  async createCustomer(businessId: string, data: CreateCustomerRecordInput) {
    const now = new Date().toISOString();
    const rec: CustomerRecord = {
      id: new Types.ObjectId().toString(),
      businessId,
      customerCode: data.customerCode,
      name: data.name,
      normalizedName: data.normalizedName,
      phone: data.phone,
      ...(data.email ? { email: data.email } : {}),
      customerType: data.customerType,
      ...(data.address ? { address: data.address } : {}),
      ...(data.gstin ? { gstin: data.gstin } : {}),
      ...(data.creditLimitPaise !== undefined ? { creditLimitPaise: data.creditLimitPaise } : {}),
      openingBalancePaise: data.openingBalancePaise,
      outstandingBalancePaise: data.openingBalancePaise,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    this.customers.set(rec.id, rec);
    return { ...rec };
  }

  async updateCustomer(businessId: string, customerId: string, data: UpdateCustomerRecordInput) {
    const cur = this.customers.get(customerId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: CustomerRecord = {
      ...cur,
      customerCode: data.customerCode,
      name: data.name,
      normalizedName: data.normalizedName,
      phone: data.phone,
      email: data.email,
      customerType: data.customerType,
      address: data.address,
      gstin: data.gstin,
      creditLimitPaise: data.creditLimitPaise,
      updatedAt: new Date().toISOString(),
    };
    this.customers.set(customerId, next);
    return { ...next };
  }

  async setCustomerStatus(businessId: string, customerId: string, status: 'ACTIVE' | 'INACTIVE') {
    const cur = this.customers.get(customerId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: CustomerRecord = { ...cur, status, updatedAt: new Date().toISOString() };
    this.customers.set(customerId, next);
    return { ...next };
  }

  async createAuditLog(entry: AuditEntryInput) {
    this.auditLogs.push(entry);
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

describe('Customers APIs (Integration — isolated in-memory repos)', () => {
  let authRepo: InMemoryAuthRepository;
  let customersRepo: InMemoryCustomersRepository;
  let server: http.Server;
  let baseUrl: string;

  let ownerPassHash: string;
  let billingPassHash: string;
  let inventoryPassHash: string;

  let billingTokenA: string;
  let inventoryTokenA: string;
  let viewOnlyTokenA: string;
  let ownerTokenB: string;
  let bizBId: string;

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
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: ORIGIN,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as {
      success: boolean;
      data?: Record<string, unknown>;
      error?: { code: string; message: string; details?: unknown };
    };
    return { status: res.status, json };
  };

  before(async () => {
    ownerPassHash = await hashPassword('OwnerPass123');
    billingPassHash = await hashPassword('BillingPass123');
    inventoryPassHash = await hashPassword('InventoryPass123');
  });

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    authRepo = new InMemoryAuthRepository();
    customersRepo = new InMemoryCustomersRepository();

    const seqMap = new Map<string, number>();
    const counterStore: CounterStore = {
      async incrementAtomic(businessId, key, period) {
        const k = `${businessId}:${key}:${period}`;
        const next = (seqMap.get(k) ?? 0) + 1;
        seqMap.set(k, next);
        return next;
      },
    };

    const bizA = authRepo.seedBusiness({
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    });
    const bizB = authRepo.seedBusiness({ name: 'Ganesh Mart', code: 'GWM01', status: 'ACTIVE' });
    bizBId = bizB.id;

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
      fullName: 'Suresh Billing',
      username: 'suresh.bill',
      email: 'billing.a@example.com',
      phone: '9876543211',
      passwordHash: billingPassHash,
      roleId: billingRoleA.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      fullName: 'Read Only Viewer',
      username: 'viewer.a',
      email: 'viewer.a@example.com',
      phone: '9876543215',
      passwordHash: billingPassHash,
      roleId: billingRoleA.id,
      grantedPermissions: [],
      revokedPermissions: ['billing:create', 'payments:record'],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      fullName: 'Meena Inventory',
      username: 'meena.inv',
      email: 'inv.a@example.com',
      phone: '9876543212',
      passwordHash: inventoryPassHash,
      roleId: invRoleA.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizB.id,
      fullName: 'Ganesh Owner',
      username: 'ganesh.owner',
      email: 'owner.b@example.com',
      phone: '9876543299',
      passwordHash: ownerPassHash,
      roleId: ownerRoleB.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      customers: {
        repo: customersRepo,
        authRepo,
        counterService: createCounterService(counterStore),
        allowedOriginsProvider: () => [ORIGIN],
        transactionRunner: async (fn) => fn({} as ClientSession),
      },
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    billingTokenA = await login('billing.a@example.com', 'BillingPass123');
    viewOnlyTokenA = await login('viewer.a@example.com', 'BillingPass123');
    inventoryTokenA = await login('inv.a@example.com', 'InventoryPass123');
    ownerTokenB = await login('owner.b@example.com', 'OwnerPass123');
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('defines unique tenant-scoped indexes and immutable openingBalancePaise on Customer schema', () => {
    const indexes = Customer.schema.indexes();
    assert.equal(
      indexes.some(([f, o]) => f.businessId === 1 && f.customerCode === 1 && o?.unique === true),
      true,
    );
    assert.equal(
      indexes.some(([f, o]) => f.businessId === 1 && f.phone === 1 && o?.unique === true),
      true,
    );
    assert.equal(Customer.schema.path('openingBalancePaise').options.immutable, true);
    assert.equal(Customer.schema.path('businessId').options.immutable, true);
  });

  it('supports CRUD, auto-generated codes, uniqueness, balance guards, filtering, pagination, RBAC, and tenant isolation', async () => {
    // 1. Create with auto-generated business-scoped customerCode & openingBalancePaise
    const c1 = await api('POST', '/api/v1/customers', billingTokenA, {
      businessId: bizBId, // Ignored — always scoped to auth business A!
      name: '  Ravi   Stores ',
      phone: '+91 98765 43210',
      email: 'RAVI@EXAMPLE.COM',
      customerType: 'WHOLESALE',
      gstin: '29aabcr1234f1z5',
      creditLimitPaise: 10000000,
      openingBalancePaise: 500000,
    });
    assert.equal(c1.status, 201);
    const c1Id = String(c1.json.data?.id);
    assert.equal(c1.json.data?.customerCode, 'CUST-0001');
    assert.equal(c1.json.data?.name, 'Ravi Stores');
    assert.equal(c1.json.data?.phone, '9876543210');
    assert.equal(c1.json.data?.email, 'ravi@example.com');
    assert.equal(c1.json.data?.gstin, '29AABCR1234F1Z5');
    assert.equal(c1.json.data?.openingBalancePaise, 500000);
    assert.equal(c1.json.data?.outstandingBalancePaise, 500000);

    // 2. Manual code collision is skipped by auto-generator
    const cManual = await api('POST', '/api/v1/customers', billingTokenA, {
      customerCode: 'cust-0002',
      name: 'Kumar General',
      phone: '9876543211',
      customerType: 'WHOLESALE',
      openingBalancePaise: 0,
    });
    assert.equal(cManual.status, 201);
    assert.equal(cManual.json.data?.customerCode, 'CUST-0002');

    const cAutoSkip = await api('POST', '/api/v1/customers', billingTokenA, {
      name: 'Ramesh Nair',
      phone: '9876543212',
      customerType: 'RETAIL',
      openingBalancePaise: 200000,
    });
    assert.equal(cAutoSkip.status, 201);
    assert.equal(cAutoSkip.json.data?.customerCode, 'CUST-0003');

    // 3. Duplicate code & phone rejected per business (409)
    const dupCode = await api('POST', '/api/v1/customers', billingTokenA, {
      customerCode: 'CUST-0001',
      name: 'Other',
      phone: '9000000001',
      customerType: 'RETAIL',
    });
    assert.equal(dupCode.status, 409);
    assert.equal(dupCode.json.error?.code, 'DUPLICATE_CUSTOMER_CODE');

    const dupPhone = await api('POST', '/api/v1/customers', billingTokenA, {
      name: 'Other Phone',
      phone: '9876543210',
      customerType: 'RETAIL',
    });
    assert.equal(dupPhone.status, 409);
    assert.equal(dupPhone.json.error?.code, 'DUPLICATE_PHONE');

    // 4. Same phone & code allowed in Business B (tenant isolation)
    const bizBCust = await api('POST', '/api/v1/customers', ownerTokenB, {
      customerCode: 'CUST-0001',
      name: 'Ganesh Customer',
      phone: '9876543210',
      customerType: 'RETAIL',
    });
    assert.equal(bizBCust.status, 201);

    // 5. Validation failures: bad phone, bad GSTIN, float creditLimit, direct balance writes
    assert.equal(
      (
        await api('POST', '/api/v1/customers', billingTokenA, {
          name: 'Bad Phone',
          phone: '12345',
          customerType: 'RETAIL',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await api('POST', '/api/v1/customers', billingTokenA, {
          name: 'Bad GST',
          phone: '9000000002',
          customerType: 'WHOLESALE',
          gstin: 'BADGST',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await api('POST', '/api/v1/customers', billingTokenA, {
          name: 'Direct Outstanding',
          phone: '9000000003',
          customerType: 'RETAIL',
          outstandingBalancePaise: 999,
        })
      ).status,
      400,
    );
    const openingUpdate = await api('PATCH', `/api/v1/customers/${c1Id}`, billingTokenA, {
      customerCode: 'CUST-0001',
      name: 'Ravi Stores',
      phone: '9876543210',
      customerType: 'WHOLESALE',
      openingBalancePaise: 0,
    });
    assert.equal(openingUpdate.status, 400);
    assert.equal(openingUpdate.json.error?.code, 'OPENING_BALANCE_IMMUTABLE');

    // 6. Search, filter, pagination & summary counts
    const list = await api(
      'GET',
      '/api/v1/customers?page=1&limit=2&sortBy=name&sortOrder=asc',
      billingTokenA,
    );
    assert.equal(list.status, 200);
    const items = list.json.data?.items as Array<{ customerCode: string }>;
    const summary = list.json.data?.summary as {
      total: number;
      wholesale: number;
      retail: number;
      withDues: number;
      totalOutstandingPaise: number;
    };
    assert.equal(items.length, 2);
    assert.equal(items[0].customerCode, 'CUST-0002'); // Kumar General
    assert.deepEqual(summary, {
      total: 3,
      active: 3,
      inactiveCount: 0,
      wholesale: 2,
      retail: 1,
      withDues: 2,
      totalOutstandingPaise: 700000,
    });

    const dueOnly = await api('GET', '/api/v1/customers?balanceStatus=DUE', billingTokenA);
    assert.equal((dueOnly.json.data?.items as unknown[]).length, 2);

    const byPhone = await api('GET', '/api/v1/customers?search=9876543212', billingTokenA);
    assert.equal((byPhone.json.data?.items as Array<{ name: string }>)[0].name, 'Ramesh Nair');

    // 7. Cross-business GET / PATCH / status return 404
    assert.equal((await api('GET', `/api/v1/customers/${c1Id}`, ownerTokenB)).status, 404);
    assert.equal(
      (
        await api('PATCH', `/api/v1/customers/${c1Id}/status`, ownerTokenB, {
          status: 'INACTIVE',
        })
      ).status,
      404,
    );

    // 8. Soft deactivate / reactivate
    const deactivated = await api('PATCH', `/api/v1/customers/${c1Id}/status`, billingTokenA, {
      status: 'INACTIVE',
    });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.json.data?.status, 'INACTIVE');

    // 9. RBAC: view-only can GET but not POST/PATCH; INVENTORY cannot GET
    assert.equal((await api('GET', '/api/v1/customers', viewOnlyTokenA)).status, 200);
    assert.equal(
      (
        await api('POST', '/api/v1/customers', viewOnlyTokenA, {
          name: 'Denied',
          phone: '9000000099',
          customerType: 'RETAIL',
        })
      ).status,
      403,
    );
    assert.equal((await api('GET', '/api/v1/customers', inventoryTokenA)).status, 403);
    assert.ok(customersRepo.auditLogs.length >= 4);
  });
});

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import type {
  AdminSessionDTO,
  AuditLogItemDTO,
  BusinessProfileDTO,
  SettingsRepository,
} from '../src/modules/settings/settings.routes';
import type {
  StaffRepository,
  StaffRoleRecord,
  StaffUserRecord,
} from '../src/modules/staff/staff.routes';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'staff-settings-integration-test-secret-32-chars!!';

const clone = <T>(v: T): T => structuredClone(v);

const stripPasswordHash = (u: StaffUserRecord & { passwordHash: string }): StaffUserRecord => ({
  id: u.id,
  businessId: u.businessId,
  roleId: u.roleId,
  fullName: u.fullName,
  username: u.username,
  ...(u.email ? { email: u.email } : {}),
  phone: u.phone,
  status: u.status,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});

class InMemStaffRepo implements StaffRepository {
  roles: Array<StaffRoleRecord & { businessId: string }> = [];
  users = new Map<string, StaffUserRecord & { passwordHash: string }>();
  revokedSessions: Array<{ businessId: string; staffUserId: string; reason: string }> = [];
  auditLogs: Array<Record<string, unknown>> = [];

  snapshot() {
    return { users: clone(this.users), auditLogs: clone(this.auditLogs) };
  }
  restore(s: ReturnType<InMemStaffRepo['snapshot']>) {
    this.users = s.users;
    this.auditLogs = s.auditLogs;
  }

  async listRoles(businessId: string) {
    return this.roles
      .filter((r) => r.businessId === businessId)
      .map(({ id, key, name }) => ({ id, key, name }));
  }
  async listStaff(
    businessId: string,
    query: { page: number; limit: number; search?: string; status?: 'ACTIVE' | 'INACTIVE' },
    roleIdFilter?: string,
  ) {
    const q = query.search?.toLowerCase();
    const filtered = Array.from(this.users.values())
      .filter((u) => u.businessId === businessId)
      .filter((u) => !query.status || u.status === query.status)
      .filter((u) => !roleIdFilter || u.roleId === roleIdFilter)
      .filter(
        (u) =>
          !q ||
          u.fullName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (u.email?.toLowerCase().includes(q) ?? false) ||
          u.phone.includes(q),
      );
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((u) => clone(stripPasswordHash(u))),
      totalItems: filtered.length,
    };
  }
  async findStaffById(businessId: string, staffId: string) {
    const u = this.users.get(staffId);
    if (!u || u.businessId !== businessId) return null;
    return clone(stripPasswordHash(u));
  }
  async findStaffByUsername(businessId: string, username: string) {
    for (const u of this.users.values()) {
      if (u.businessId === businessId && u.username === username) {
        return clone(stripPasswordHash(u));
      }
    }
    return null;
  }
  async countActiveByRole(businessId: string, roleId: string) {
    return Array.from(this.users.values()).filter(
      (u) => u.businessId === businessId && u.roleId === roleId && u.status === 'ACTIVE',
    ).length;
  }
  async createStaff(
    businessId: string,
    d: {
      roleId: string;
      fullName: string;
      username: string;
      email?: string;
      phone: string;
      passwordHash: string;
    },
  ) {
    const id = new Types.ObjectId().toHexString();
    const now = new Date().toISOString();
    const rec: StaffUserRecord & { passwordHash: string } = {
      id,
      businessId,
      roleId: d.roleId,
      fullName: d.fullName,
      username: d.username,
      ...(d.email ? { email: d.email } : {}),
      phone: d.phone,
      passwordHash: d.passwordHash,
      status: 'ACTIVE',
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(id, rec);
    return clone(stripPasswordHash(rec));
  }
  async updateStaff(
    businessId: string,
    staffId: string,
    patch: { fullName?: string; email?: string; phone?: string; roleId?: string },
  ) {
    const u = this.users.get(staffId);
    if (!u || u.businessId !== businessId) return null;
    if (patch.fullName !== undefined) u.fullName = patch.fullName;
    if (patch.email !== undefined) u.email = patch.email;
    if (patch.phone !== undefined) u.phone = patch.phone;
    if (patch.roleId !== undefined) u.roleId = patch.roleId;
    u.updatedAt = new Date().toISOString();
    return clone(stripPasswordHash(u));
  }
  async setStaffStatus(businessId: string, staffId: string, status: 'ACTIVE' | 'INACTIVE') {
    const u = this.users.get(staffId);
    if (!u || u.businessId !== businessId) return null;
    u.status = status;
    u.updatedAt = new Date().toISOString();
    return clone(stripPasswordHash(u));
  }
  async revokeActiveSessions(businessId: string, staffId: string, reason: string) {
    this.revokedSessions.push({ businessId, staffUserId: staffId, reason });
  }
  async createAuditLog(entry: Record<string, unknown>) {
    this.auditLogs.push(clone(entry));
  }
}

class InMemSettingsRepo implements SettingsRepository {
  businesses = new Map<string, BusinessProfileDTO>();
  auditLogs: Array<AuditLogItemDTO & { businessId: string }> = [];
  sessions: Array<AdminSessionDTO & { businessId: string; revoked: boolean }> = [];

  async getBusiness(businessId: string) {
    const b = this.businesses.get(businessId);
    return b ? clone(b) : null;
  }
  async updateBusiness(businessId: string, patch: Record<string, unknown>) {
    const b = this.businesses.get(businessId);
    if (!b) return null;
    if (typeof patch.name === 'string') b.name = patch.name;
    if (typeof patch.phone === 'string') b.phone = patch.phone;
    if (typeof patch.email === 'string') b.email = patch.email;
    if (patch.settings && typeof patch.settings === 'object') {
      b.settings = {
        ...b.settings,
        ...(patch.settings as Record<string, unknown>),
        allowBillingStockNegative: false,
      };
    }
    b.updatedAt = new Date().toISOString();
    return clone(b);
  }
  async createAuditLog(entry: {
    businessId: string;
    staffUserId: string;
    category: 'SETTINGS';
    action: string;
    entityType: 'Business';
    entityId: string;
    details: string;
    metadata: Record<string, unknown>;
    ipAddress: string;
  }) {
    this.auditLogs.push({
      id: new Types.ObjectId().toHexString(),
      businessId: entry.businessId,
      staffUserId: entry.staffUserId,
      category: entry.category,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      details: entry.details,
      metadata: entry.metadata,
      ipAddress: entry.ipAddress,
      createdAt: new Date().toISOString(),
    });
  }
  async listAuditLogs(
    businessId: string,
    query: { page: number; limit: number; category?: string; action?: string },
  ) {
    const filtered = this.auditLogs
      .filter((l) => l.businessId === businessId)
      .filter((l) => !query.category || l.category === query.category)
      .filter((l) => !query.action || l.action === query.action);
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((l) => ({
        id: l.id,
        staffUserId: l.staffUserId,
        category: l.category,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        details: l.details,
        metadata: clone(l.metadata),
        ipAddress: l.ipAddress,
        createdAt: l.createdAt,
      })),
      totalItems: filtered.length,
    };
  }
  async listActiveSessions(businessId: string) {
    return this.sessions
      .filter((s) => s.businessId === businessId && !s.revoked)
      .map((s) => ({
        id: s.id,
        staffUserId: s.staffUserId,
        deviceLabel: s.deviceLabel,
        rememberTerminal: s.rememberTerminal,
        lastActiveAt: s.lastActiveAt,
        expiresAt: s.expiresAt,
      }));
  }
  async revokeSession(businessId: string, sessionId: string) {
    const s = this.sessions.find(
      (x) => x.businessId === businessId && x.id === sessionId && !x.revoked,
    );
    if (!s) return false;
    s.revoked = true;
    return true;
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

describe('Task 9 APIs: Staff, Business Settings, Audit Logs & Admin Sessions', () => {
  let authRepo: InMemoryAuthRepository;
  let staffRepo: InMemStaffRepo;
  let settingsRepo: InMemSettingsRepo;
  let server: http.Server;
  let baseUrl: string;
  let passHash: string;
  let ownerTokenA: string;
  let billingTokenA: string;
  let ownerTokenB: string;
  let ownerUserAId: string;
  let sessionAId: string;
  let sessionBId: string;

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
    assert.equal(res.status, 200);
    return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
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
    return {
      status: res.status,
      json: (await res.json()) as {
        success: boolean;
        data?: unknown;
        error?: { code: string };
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
    staffRepo = new InMemStaffRepo();
    settingsRepo = new InMemSettingsRepo();

    const bizA = authRepo.seedBusiness({ name: 'Sri Balaji', code: 'SBM01', status: 'ACTIVE' });
    const bizB = authRepo.seedBusiness({ name: 'Kaveri', code: 'KSM02', status: 'ACTIVE' });

    const ownerRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const billRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.BILLING,
    });
    const ownerRoleB = authRepo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });

    const ownerUserA = authRepo.seedUser({
      businessId: bizA.id,
      roleId: ownerRoleA.id,
      fullName: 'Rajesh Sharma',
      username: 'owner.a',
      phone: '9876543210',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    ownerUserAId = ownerUserA.id;

    authRepo.seedUser({
      businessId: bizA.id,
      roleId: billRoleA.id,
      fullName: 'Suresh',
      username: 'bill.a',
      phone: '9876543211',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizB.id,
      roleId: ownerRoleB.id,
      fullName: 'Kaveri Owner',
      username: 'owner.b',
      phone: '9876543299',
      passwordHash: passHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    // Mirror roles & owner into staffRepo
    staffRepo.roles = [
      { id: ownerRoleA.id, businessId: bizA.id, key: 'OWNER', name: 'Owner' },
      { id: billRoleA.id, businessId: bizA.id, key: 'BILLING', name: 'Billing Staff' },
      { id: ownerRoleB.id, businessId: bizB.id, key: 'OWNER', name: 'Owner' },
    ];
    staffRepo.users.set(ownerUserA.id, {
      id: ownerUserA.id,
      businessId: bizA.id,
      roleId: ownerRoleA.id,
      fullName: 'Rajesh Sharma',
      username: 'owner.a',
      phone: '9876543210',
      passwordHash: passHash,
      status: 'ACTIVE',
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    settingsRepo.businesses.set(bizA.id, {
      id: bizA.id,
      name: 'Sri Balaji',
      code: 'SBM01',
      status: 'ACTIVE',
      settings: {
        invoicePrefix: 'INV',
        printerPaperWidth: '80mm',
        autoPrintReceipt: false,
        allowBillingStockNegative: false,
      },
      updatedAt: new Date().toISOString(),
    });
    sessionAId = new Types.ObjectId().toHexString();
    sessionBId = new Types.ObjectId().toHexString();
    settingsRepo.sessions = [
      {
        id: sessionAId,
        businessId: bizA.id,
        staffUserId: ownerUserA.id,
        deviceLabel: 'Counter 1',
        rememberTerminal: false,
        lastActiveAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        revoked: false,
      },
      {
        id: sessionBId,
        businessId: bizB.id,
        staffUserId: new Types.ObjectId().toHexString(),
        deviceLabel: 'Other Biz Counter',
        rememberTerminal: false,
        lastActiveAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        revoked: false,
      },
    ];

    const txRunner = async <T>(fn: (s: ClientSession) => Promise<T>): Promise<T> => {
      const snap = staffRepo.snapshot();
      try {
        return await fn({} as ClientSession);
      } catch (err) {
        staffRepo.restore(snap);
        throw err;
      }
    };

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      staff: {
        repo: staffRepo,
        authRepo,
        allowedOriginsProvider: () => [ORIGIN],
        transactionRunner: txRunner,
      },
      settings: { repo: settingsRepo, authRepo, allowedOriginsProvider: () => [ORIGIN] },
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    ownerTokenA = await login('owner.a');
    billingTokenA = await login('bill.a');
    ownerTokenB = await login('owner.b');
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('supports staff CRUD without exposing passwordHash, protects self/last-OWNER, revokes sessions on deactivation, and enforces RBAC & tenant isolation', async () => {
    // BILLING denied
    assert.equal((await api('GET', '/api/v1/staff', billingTokenA)).status, 403);

    // Self-demotion & self-deactivation blocked
    const selfDemote = await api('PATCH', `/api/v1/staff/${ownerUserAId}`, ownerTokenA, {
      role: 'BILLING',
    });
    assert.equal(selfDemote.status, 409);
    assert.equal(selfDemote.json.error?.code, 'SELF_DEMOTION_BLOCKED');

    const selfDeact = await api('PATCH', `/api/v1/staff/${ownerUserAId}/status`, ownerTokenA, {
      status: 'INACTIVE',
    });
    assert.equal(selfDeact.status, 409);
    assert.equal(selfDeact.json.error?.code, 'SELF_DEACTIVATION_BLOCKED');

    // Create billing staff
    const createRes = await api('POST', '/api/v1/staff', ownerTokenA, {
      fullName: 'Kiran Patel',
      username: 'kiran.pos4',
      phone: '9876501234',
      role: 'BILLING',
    });
    assert.equal(createRes.status, 201);
    const created = createRes.json.data as Record<string, unknown>;
    assert.equal('passwordHash' in created, false);
    const staffId = created.id as string;

    // Duplicate username rejected
    const dup = await api('POST', '/api/v1/staff', ownerTokenA, {
      fullName: 'Dup',
      username: 'kiran.pos4',
      phone: '9876509999',
      role: 'BILLING',
    });
    assert.equal(dup.status, 409);

    // Cross-tenant GET returns 404
    assert.equal((await api('GET', `/api/v1/staff/${staffId}`, ownerTokenB)).status, 404);

    // Deactivation revokes all active sessions
    const deact = await api('PATCH', `/api/v1/staff/${staffId}/status`, ownerTokenA, {
      status: 'INACTIVE',
    });
    assert.equal(deact.status, 200);
    assert.equal(staffRepo.revokedSessions.length, 1);
    assert.equal(staffRepo.revokedSessions[0].staffUserId, staffId);
    assert.equal(staffRepo.revokedSessions[0].reason, 'ACCOUNT_DEACTIVATED');
  });

  it('updates business settings, enforces allowBillingStockNegative=false, filters audit logs, and isolates admin sessions', async () => {
    assert.equal((await api('GET', '/api/v1/settings/business', billingTokenA)).status, 403);

    // Invalid GSTIN rejected
    const badGst = await api('PATCH', '/api/v1/settings/business', ownerTokenA, {
      settings: { gstin: 'BAD' },
    });
    assert.equal(badGst.status, 400);

    // Valid update writes audit log and forces allowBillingStockNegative false
    const upd = await api('PATCH', '/api/v1/settings/business', ownerTokenA, {
      name: 'Sri Balaji Super Mart',
      settings: { gstin: '29ABCDE1234F1Z5', printerPaperWidth: '58mm', autoPrintReceipt: true },
    });
    assert.equal(upd.status, 200);
    const data = upd.json.data as BusinessProfileDTO;
    assert.equal(data.name, 'Sri Balaji Super Mart');
    assert.equal(data.settings.allowBillingStockNegative, false);

    // Audit log filter
    const logs = await api('GET', '/api/v1/audit-logs?category=SETTINGS', ownerTokenA);
    assert.equal(logs.status, 200);
    assert.equal((logs.json.data as { items: AuditLogItemDTO[] }).items.length, 1);

    // Admin session listing is tenant-scoped and cross-tenant revoke returns 404
    const listA = await api('GET', '/api/v1/admin/sessions', ownerTokenA);
    assert.equal(listA.status, 200);
    assert.equal((listA.json.data as AdminSessionDTO[]).length, 1);
    assert.equal((listA.json.data as AdminSessionDTO[])[0].id, sessionAId);

    const crossRevoke = await api('DELETE', `/api/v1/admin/sessions/${sessionBId}`, ownerTokenA);
    assert.equal(crossRevoke.status, 404);

    const okRevoke = await api('DELETE', `/api/v1/admin/sessions/${sessionAId}`, ownerTokenA);
    assert.equal(okRevoke.status, 200);
  });
});

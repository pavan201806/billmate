import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import type { MailMessage, Mailer } from '../src/config/mailer';
import { createRequireAuth } from '../src/middleware/requireAuth';
import { requirePermission } from '../src/middleware/requirePermission';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import { sanitizeAuditMetadata } from '../src/services/audit.service';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'integration-test-jwt-secret-key-32-chars-minimum!!';

class MockMailer implements Mailer {
  public sent: MailMessage[] = [];
  async sendMail(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}

const parseCookies = (setCookieHeader: string[] | null): Record<string, string> => {
  const map: Record<string, string> = {};
  if (!setCookieHeader) return map;
  for (const raw of setCookieHeader) {
    const [pair] = raw.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
    }
  }
  return map;
};

const extractSetCookies = (res: Response): string[] => {
  if (typeof res.headers.getSetCookie === 'function') {
    return res.headers.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
};

const toCookieHeader = (cookies: Record<string, string>): string => {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
};

describe('Backend Authentication APIs (Integration — isolated in-memory repo)', () => {
  let repo: InMemoryAuthRepository;
  let mailer: MockMailer;
  let server: http.Server;
  let baseUrl: string;
  let currentTime: Date;

  let ownerPassHash: string;
  let billingPassHash: string;

  let bizAId: string;
  let bizBId: string;
  let ownerUserId: string;
  let billingUserId: string;
  let bizBOwnerUserId: string;

  const bootstrapCsrf = async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/csrf`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { data: { csrfToken: string } };
    const cookies = parseCookies(extractSetCookies(res));
    return { csrfToken: body.data.csrfToken, cookies };
  };

  const loginAs = async (
    identifier: string,
    password: string,
    extra: Record<string, unknown> = {},
  ) => {
    const { csrfToken, cookies } = await bootstrapCsrf();
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: toCookieHeader(cookies),
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ identifier, password, ...extra }),
    });
    const setCookies = extractSetCookies(res);
    const parsedCookies = { ...cookies, ...parseCookies(setCookies) };
    const json = (await res.json()) as {
      success: boolean;
      data?: Record<string, unknown>;
      error?: { code: string; message: string };
    };
    return { res, json, cookies: parsedCookies, setCookies };
  };

  before(async () => {
    ownerPassHash = await hashPassword('OwnerPass123');
    billingPassHash = await hashPassword('BillingPass123');
  });

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    currentTime = new Date();
    repo = new InMemoryAuthRepository();
    mailer = new MockMailer();

    const bizA = repo.seedBusiness({ name: 'Sri Balaji Mart', code: 'SBM01', status: 'ACTIVE' });
    const bizB = repo.seedBusiness({ name: 'Ganesh Wholesale', code: 'GWM01', status: 'ACTIVE' });
    bizAId = bizA.id;
    bizBId = bizB.id;

    const ownerRoleA = repo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner / Administrator',
      defaultPermissions: [...ROLE_DEFAULT_PERMISSIONS.OWNER],
    });
    const billingRoleA = repo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Staff',
      defaultPermissions: [...ROLE_DEFAULT_PERMISSIONS.BILLING],
    });
    const ownerRoleB = repo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner / Administrator',
      defaultPermissions: [...ROLE_DEFAULT_PERMISSIONS.OWNER],
    });

    ownerUserId = repo.seedUser({
      businessId: bizA.id,
      roleId: ownerRoleA.id,
      fullName: 'Rajesh Sharma',
      username: 'rajesh.owner',
      email: 'rajesh@sbm.in',
      phone: '9876543210',
      passwordHash: ownerPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      passwordChangedAt: null,
    }).id;

    billingUserId = repo.seedUser({
      businessId: bizA.id,
      roleId: billingRoleA.id,
      fullName: 'Suresh Kumar',
      username: 'suresh.pos1',
      email: 'suresh@sbm.in',
      phone: '9880112233',
      passwordHash: billingPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      passwordChangedAt: null,
    }).id;

    bizBOwnerUserId = repo.seedUser({
      businessId: bizB.id,
      roleId: ownerRoleB.id,
      fullName: 'Mahesh Trader',
      username: 'rajesh.owner', // Intentionally same username in different business!
      email: 'mahesh@gwm.in',
      phone: '9980123456',
      passwordHash: ownerPassHash,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      passwordChangedAt: null,
    }).id;

    const app = createApp({
      auth: {
        repo,
        mailer,
        allowedOriginsProvider: () => [ORIGIN],
        rateLimits: {
          loginMax: 50,
          refreshMax: 50,
          forgotMax: 50,
          resetMax: 50,
          changePasswordMax: 50,
        },
        now: () => currentTime,
      },
      registerExtraRoutes: (extraApp) => {
        // Test-only RBAC routes mounted before notFoundHandler to verify requireAuth + requirePermission.
        const requireAuth = createRequireAuth(repo);
        extraApp.get(
          '/api/v1/test-admin-only',
          requireAuth,
          requirePermission('admin:staff_settings'),
          (_req, res) => res.status(200).json({ ok: true }),
        );
        extraApp.get(
          '/api/v1/test-wholesale-rate',
          requireAuth,
          requirePermission('pos:edit_wholesale_rate'),
          (_req, res) => res.status(200).json({ ok: true }),
        );
      },
    });

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('logs in with email, sets HttpOnly refresh cookie + CSRF cookie, and never exposes hashes', async () => {
    const { res, json, setCookies } = await loginAs('rajesh@sbm.in', 'OwnerPass123', {
      counterLabel: 'Counter 1',
    });
    assert.equal(res.status, 200);
    assert.equal(json.success, true);
    assert.ok(typeof json.data?.accessToken === 'string');

    const rtCookie = setCookies.find((c) => c.startsWith(`${env.REFRESH_COOKIE_NAME}=`));
    assert.ok(rtCookie);
    assert.match(rtCookie, /HttpOnly/i);
    assert.match(rtCookie, /SameSite=Lax/i);
    assert.match(rtCookie, /Path=\/api\/v1\/auth/i);

    const bodyText = JSON.stringify(json);
    assert.equal(bodyText.includes('passwordHash'), false);
    assert.equal(bodyText.includes('refreshTokenHash'), false);
    assert.equal(
      repo.auditLogs.some((l) => l.action === 'STAFF_LOGIN' && l.businessId === bizAId),
      true,
    );
  });

  it('requires businessCode when identical username exists in multiple businesses', async () => {
    const collision = await loginAs('rajesh.owner', 'OwnerPass123');
    assert.equal(collision.res.status, 409);
    assert.equal(collision.json.error?.code, 'BUSINESS_CODE_REQUIRED');

    const bizALogin = await loginAs('rajesh.owner', 'OwnerPass123', { businessCode: 'SBM01' });
    assert.equal(bizALogin.res.status, 200);
    assert.equal((bizALogin.json.data?.business as { code: string }).code, 'SBM01');

    const bizBLogin = await loginAs('rajesh.owner', 'OwnerPass123', { businessCode: 'GWM01' });
    assert.equal(bizBLogin.res.status, 200);
    assert.equal((bizBLogin.json.data?.user as { id: string }).id, bizBOwnerUserId);
  });

  it('rejects wrong password, logs failure, and locks account after 5 attempts', async () => {
    for (let i = 0; i < 5; i += 1) {
      const fail = await loginAs('suresh@sbm.in', 'WrongPass123');
      assert.equal(fail.res.status, 401);
      assert.equal(fail.json.error?.code, 'INVALID_CREDENTIALS');
    }

    const locked = await loginAs('suresh@sbm.in', 'BillingPass123');
    assert.equal(locked.res.status, 423);
    assert.equal(locked.json.error?.code, 'ACCOUNT_LOCKED');
    assert.equal(repo.auditLogs.filter((l) => l.action === 'LOGIN_FAILED').length >= 5, true);
  });

  it('blocks inactive users and suspended businesses', async () => {
    const suresh = repo.users.get(billingUserId)!;
    suresh.status = 'INACTIVE';
    const inactiveRes = await loginAs('suresh@sbm.in', 'BillingPass123');
    assert.equal(inactiveRes.res.status, 403);
    assert.equal(inactiveRes.json.error?.code, 'ACCOUNT_INACTIVE');

    const bizB = repo.businesses.get(bizBId)!;
    bizB.status = 'SUSPENDED';
    const suspendedRes = await loginAs('mahesh@gwm.in', 'OwnerPass123');
    assert.equal(suspendedRes.res.status, 403);
    assert.equal(suspendedRes.json.error?.code, 'BUSINESS_SUSPENDED');
  });

  it('rotates refresh token, supports concurrent grace window, and detects reuse attacks', async () => {
    const login = await loginAs('rajesh@sbm.in', 'OwnerPass123');
    const oldToken = login.cookies[env.REFRESH_COOKIE_NAME];
    const oldCsrf = login.cookies[env.CSRF_COOKIE_NAME];

    // 1. Rotate token
    const refresh1 = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(login.cookies),
        'X-CSRF-Token': oldCsrf,
      },
    });
    assert.equal(refresh1.status, 200);
    const rotatedCookies = { ...login.cookies, ...parseCookies(extractSetCookies(refresh1)) };
    const newToken = rotatedCookies[env.REFRESH_COOKIE_NAME];
    assert.notEqual(newToken, oldToken);

    // 2. Concurrent retry inside 10s grace window succeeds safely
    currentTime = new Date(currentTime.getTime() + 3000);
    const graceRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(login.cookies),
        'X-CSRF-Token': oldCsrf,
      },
    });
    assert.equal(graceRefresh.status, 200);

    // 3. Reusing old token AFTER grace window triggers reuse detection & revokes session
    currentTime = new Date(currentTime.getTime() + 20_000);
    const reuseRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(login.cookies),
        'X-CSRF-Token': oldCsrf,
      },
    });
    assert.equal(reuseRes.status, 401);
    const reuseJson = (await reuseRes.json()) as { error: { code: string } };
    assert.equal(reuseJson.error.code, 'SESSION_REVOKED');
    assert.equal(
      repo.auditLogs.some((l) => l.action === 'TOKEN_REUSE_DETECTED'),
      true,
    );

    // Even the rotated token is now dead
    const afterRevoke = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(rotatedCookies),
        'X-CSRF-Token': rotatedCookies[env.CSRF_COOKIE_NAME],
      },
    });
    assert.equal(afterRevoke.status, 401);
  });

  it('enforces 30-min idle timeout by default and 12-hour rememberTerminal window', async () => {
    const standard = await loginAs('rajesh@sbm.in', 'OwnerPass123', { rememberTerminal: false });
    const remembered = await loginAs('suresh@sbm.in', 'BillingPass123', { rememberTerminal: true });

    // Advance 35 minutes
    currentTime = new Date(currentTime.getTime() + 35 * 60 * 1000);

    const stdRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(standard.cookies),
        'X-CSRF-Token': standard.cookies[env.CSRF_COOKIE_NAME],
      },
    });
    assert.equal(stdRefresh.status, 401);

    const remRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(remembered.cookies),
        'X-CSRF-Token': remembered.cookies[env.CSRF_COOKIE_NAME],
      },
    });
    assert.equal(remRefresh.status, 200);
  });

  it('returns /me, enforces logout, and revokes session', async () => {
    const login = await loginAs('rajesh@sbm.in', 'OwnerPass123');
    const accessToken = login.json.data?.accessToken as string;

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { data: { user: { username: string } } };
    assert.equal(meJson.data.user.username, 'rajesh.owner');

    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: toCookieHeader(login.cookies),
        'X-CSRF-Token': login.cookies[env.CSRF_COOKIE_NAME],
      },
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(meAfterLogout.status, 401);
    assert.equal(
      repo.auditLogs.some((l) => l.action === 'STAFF_LOGOUT'),
      true,
    );
  });

  it('enforces backend RBAC permissions, overrides, and cross-business isolation', async () => {
    const ownerA = await loginAs('rajesh@sbm.in', 'OwnerPass123');
    const billingA = await loginAs('suresh@sbm.in', 'BillingPass123');
    const ownerB = await loginAs('mahesh@gwm.in', 'OwnerPass123');

    const ownerAToken = ownerA.json.data?.accessToken as string;
    const billingAToken = billingA.json.data?.accessToken as string;
    const ownerBToken = ownerB.json.data?.accessToken as string;

    // Owner allowed on admin route; Billing denied
    const ownerAdminRes = await fetch(`${baseUrl}/api/v1/test-admin-only`, {
      headers: { Authorization: `Bearer ${ownerAToken}` },
    });
    assert.equal(ownerAdminRes.status, 200);

    const billingAdminRes = await fetch(`${baseUrl}/api/v1/test-admin-only`, {
      headers: { Authorization: `Bearer ${billingAToken}` },
    });
    assert.equal(billingAdminRes.status, 403);

    // Individual override grants Billing permission dynamically
    repo.users.get(billingUserId)!.grantedPermissions = ['pos:edit_wholesale_rate'];
    const overrideRes = await fetch(`${baseUrl}/api/v1/test-wholesale-rate`, {
      headers: { Authorization: `Bearer ${billingAToken}` },
    });
    assert.equal(overrideRes.status, 200);

    // Cross-business session revocation MUST return 404 (not reveal existence)
    const bizASessionId = (ownerA.json.data?.session as { id: string }).id;
    const crossTenantRes = await fetch(`${baseUrl}/api/v1/auth/sessions/${bizASessionId}`, {
      method: 'DELETE',
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${ownerBToken}`,
      },
    });
    assert.equal(crossTenantRes.status, 404);

    // Same-business owner CAN list and revoke billing staff's session
    const billingSessionId = (billingA.json.data?.session as { id: string }).id;
    const revokeRes = await fetch(`${baseUrl}/api/v1/auth/sessions/${billingSessionId}`, {
      method: 'DELETE',
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${ownerAToken}`,
      },
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(
      repo.auditLogs.some((l) => l.action === 'SESSION_REVOKED' && l.entityId === billingSessionId),
      true,
    );
  });

  it('keeps forgot-password responses consistent, enforces single-use & expiry on reset, and revokes sessions', async () => {
    const existingLogin = await loginAs('rajesh@sbm.in', 'OwnerPass123');
    assert.equal(existingLogin.res.status, 200);

    const forgotExisting = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ identifier: 'rajesh@sbm.in' }),
    });
    const forgotMissing = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ identifier: 'nobody@unknown.in' }),
    });

    assert.equal(forgotExisting.status, 200);
    assert.equal(forgotMissing.status, 200);
    const bodyExisting = await forgotExisting.json();
    const bodyMissing = await forgotMissing.json();
    assert.deepEqual(bodyExisting, bodyMissing);
    assert.equal(mailer.sent.length, 1);

    const match = mailer.sent[0].text.match(/token=([^&\s]+)/);
    assert.ok(match);
    const rawToken = decodeURIComponent(match[1]);

    // Ensure token is stored hashed, never raw
    const stored = Array.from(repo.resetTokens.values())[0];
    assert.notEqual(stored.tokenHash, rawToken);

    // Valid reset succeeds and revokes existing session
    const resetOk = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        token: rawToken,
        newPassword: 'NewOwnerPass456',
        confirmPassword: 'NewOwnerPass456',
      }),
    });
    assert.equal(resetOk.status, 200);

    // Single-use enforced
    const reuseReset = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        token: rawToken,
        newPassword: 'AnotherPass789',
        confirmPassword: 'AnotherPass789',
      }),
    });
    assert.equal(reuseReset.status, 400);

    // Old session is revoked
    const oldSessionRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${existingLogin.json.data?.accessToken as string}` },
    });
    assert.equal(oldSessionRes.status, 401);

    // New password works
    const newLogin = await loginAs('rajesh@sbm.in', 'NewOwnerPass456');
    assert.equal(newLogin.res.status, 200);

    // Expired reset token is rejected
    await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ identifier: 'rajesh@sbm.in' }),
    });
    const rawToken2 = decodeURIComponent(mailer.sent[1].text.match(/token=([^&\s]+)/)![1]);
    currentTime = new Date(currentTime.getTime() + 45 * 60 * 1000);

    const expiredReset = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        token: rawToken2,
        newPassword: 'ExpiredTestPass9',
        confirmPassword: 'ExpiredTestPass9',
      }),
    });
    assert.equal(expiredReset.status, 400);
  });

  it('changes password, revokes other sessions, and keeps current session active', async () => {
    const dev1 = await loginAs('rajesh@sbm.in', 'OwnerPass123', { counterLabel: 'Counter 1' });
    const dev2 = await loginAs('rajesh@sbm.in', 'OwnerPass123', { counterLabel: 'Counter 2' });

    const wrongCurr = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Authorization: `Bearer ${dev1.json.data?.accessToken as string}`,
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword1',
        newPassword: 'UpdatedPass999',
        confirmPassword: 'UpdatedPass999',
      }),
    });
    assert.equal(wrongCurr.status, 401);

    const ok = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Authorization: `Bearer ${dev1.json.data?.accessToken as string}`,
      },
      body: JSON.stringify({
        currentPassword: 'OwnerPass123',
        newPassword: 'UpdatedPass999',
        confirmPassword: 'UpdatedPass999',
      }),
    });
    assert.equal(ok.status, 200);
    const okJson = (await ok.json()) as { data: { accessToken: string } };

    // New token on dev1 works; dev2 is revoked
    const dev1Me = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${okJson.data.accessToken}` },
    });
    assert.equal(dev1Me.status, 200);

    const dev2Me = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${dev2.json.data?.accessToken as string}` },
    });
    assert.equal(dev2Me.status, 401);
    assert.equal(
      repo.auditLogs.some((l) => l.action === 'PASSWORD_CHANGED' && l.staffUserId === ownerUserId),
      true,
    );
  });

  it('blocks bad origins, cross-site requests, and missing/mismatched CSRF tokens', async () => {
    const { csrfToken, cookies } = await bootstrapCsrf();

    const badOrigin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
        Cookie: toCookieHeader(cookies),
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ identifier: 'rajesh@sbm.in', password: 'OwnerPass123' }),
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(
      ((await badOrigin.json()) as { error: { code: string } }).error.code,
      'ORIGIN_NOT_ALLOWED',
    );

    const crossSite = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        'Sec-Fetch-Site': 'cross-site',
        Cookie: toCookieHeader(cookies),
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ identifier: 'rajesh@sbm.in', password: 'OwnerPass123' }),
    });
    assert.equal(crossSite.status, 403);

    const missingCsrf = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: toCookieHeader(cookies),
      },
      body: JSON.stringify({ identifier: 'rajesh@sbm.in', password: 'OwnerPass123' }),
    });
    assert.equal(missingCsrf.status, 403);
    assert.equal(
      ((await missingCsrf.json()) as { error: { code: string } }).error.code,
      'CSRF_TOKEN_INVALID',
    );
  });

  it('enforces rate limiting and sanitizes audit metadata', async () => {
    const limitedApp = createApp({
      auth: {
        repo,
        mailer,
        allowedOriginsProvider: () => [ORIGIN],
        rateLimits: { loginMax: 2, windowMs: 60_000 },
      },
    });
    const limitedServer = await new Promise<http.Server>((resolve) => {
      const s = limitedApp.listen(0, () => resolve(s));
    });
    try {
      const addr = limitedServer.address();
      assert.ok(addr && typeof addr === 'object');
      const url = `http://127.0.0.1:${addr.port}`;

      const csrfRes = await fetch(`${url}/api/v1/auth/csrf`);
      const { data } = (await csrfRes.json()) as { data: { csrfToken: string } };
      const cookies = parseCookies(extractSetCookies(csrfRes));

      for (let i = 0; i < 2; i += 1) {
        const res = await fetch(`${url}/api/v1/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: ORIGIN,
            Cookie: toCookieHeader(cookies),
            'X-CSRF-Token': data.csrfToken,
          },
          body: JSON.stringify({ identifier: 'nobody@sbm.in', password: 'WrongPassword1' }),
        });
        assert.equal(res.status, 401);
      }

      const blocked = await fetch(`${url}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Cookie: toCookieHeader(cookies),
          'X-CSRF-Token': data.csrfToken,
        },
        body: JSON.stringify({ identifier: 'nobody@sbm.in', password: 'WrongPassword1' }),
      });
      assert.equal(blocked.status, 429);
      assert.equal(
        ((await blocked.json()) as { error: { code: string } }).error.code,
        'RATE_LIMITED',
      );
    } finally {
      await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
    }

    const sanitized = sanitizeAuditMetadata({
      reason: 'invalid_password',
      password: 'plain',
      nested: { refreshToken: 'raw', safeKey: true },
    });
    assert.deepEqual(sanitized, {
      reason: 'invalid_password',
      nested: { safeKey: true },
    });
  });
});

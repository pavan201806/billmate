import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';
import { createApp } from '../src/app';
import { env, normalizeOrigin, parseTrustProxySetting } from '../src/config/env';
import { ConsoleMailerAdapter, createMailer, ResendMailerAdapter } from '../src/config/mailer';
import { createOriginCheck } from '../src/middleware/originCheck';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import { AppError } from '../src/utils/AppError';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const runOriginCheck = (
  headers: Record<string, string>,
  allowedOrigins: string[],
): Promise<unknown> =>
  new Promise((resolve) => {
    const middleware = createOriginCheck(() => allowedOrigins);
    const req = { headers } as unknown as Request;
    const res = {} as Response;
    middleware(req, res, (err?: unknown) => resolve(err ?? null));
  });

describe('Vercel proxy configuration & Render TRUST_PROXY compatibility', () => {
  it('defines /api/:path* rewrite strictly before SPA fallback in client/vercel.json', () => {
    const configPath = path.resolve(__dirname, '../../client/vercel.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      rewrites: Array<{ source: string; destination: string }>;
    };

    assert.ok(Array.isArray(parsed.rewrites) && parsed.rewrites.length >= 2);
    const apiIdx = parsed.rewrites.findIndex((r) => r.source === '/api/:path*');
    const spaIdx = parsed.rewrites.findIndex((r) => r.destination === '/index.html');
    assert.ok(apiIdx >= 0, 'Missing /api/:path* proxy rewrite');
    assert.ok(spaIdx > apiIdx, 'SPA fallback must come strictly after /api/:path* rewrite');
    assert.ok(
      parsed.rewrites[spaIdx].source.includes('(?!api/)'),
      'SPA fallback should explicitly exclude /api/',
    );
    assert.equal(
      parsed.rewrites[apiIdx].destination,
      'https://billmate-54zq.onrender.com/api/:path*',
    );
  });

  it('parses Render TRUST_PROXY=1 as explicit hop count 1', () => {
    assert.equal(parseTrustProxySetting('1'), 1);
    assert.equal(parseTrustProxySetting('false'), false);
    assert.throws(() => parseTrustProxySetting('true'));
  });
});

describe('originCheck with Vercel same-origin proxy requests', () => {
  const allowed = ['https://BillMate-Client.vercel.app/'];

  it('allows same-origin proxied requests matching allowlist (normalized case & trailing slash)', async () => {
    const err = await runOriginCheck(
      {
        origin: 'https://billmate-client.vercel.app/',
        'sec-fetch-site': 'same-origin',
      },
      allowed,
    );
    assert.equal(err, null);
  });

  it('allows allowlisted Referer fallback when Origin header is omitted', async () => {
    const err = await runOriginCheck(
      {
        referer: 'https://billmate-client.vercel.app/login',
        'sec-fetch-site': 'same-origin',
      },
      allowed,
    );
    assert.equal(err, null);
  });

  it('rejects cross-site, null, and unallowlisted origins with 403', async () => {
    const crossSite = await runOriginCheck(
      {
        origin: 'https://billmate-client.vercel.app',
        'sec-fetch-site': 'cross-site',
      },
      allowed,
    );
    assert.ok(crossSite instanceof AppError && crossSite.statusCode === 403);

    const nullOrigin = await runOriginCheck({ origin: 'null' }, allowed);
    assert.ok(nullOrigin instanceof AppError && nullOrigin.statusCode === 403);

    const evilOrigin = await runOriginCheck({ origin: 'https://evil.example.com' }, allowed);
    assert.ok(evilOrigin instanceof AppError && evilOrigin.statusCode === 403);
  });

  it('normalizes production Vercel origin, rejects malformed/missing origins, and keeps CORS/CSRF aligned', async () => {
    const prodOrigin = 'https://billmate-blond.vercel.app';
    assert.equal(normalizeOrigin('HTTPS://BillMate-Blond.vercel.app/login'), prodOrigin);
    assert.equal(normalizeOrigin('not-a-valid-url'), null);
    assert.equal(normalizeOrigin('ftp://billmate-blond.vercel.app'), null);
    assert.equal(normalizeOrigin('null'), null);

    // Rejects missing and malformed origins strictly
    const missing = await runOriginCheck({}, [prodOrigin]);
    assert.ok(missing instanceof AppError && missing.code === 'ORIGIN_NOT_ALLOWED');
    const malformed = await runOriginCheck({ origin: 'not-a-url' }, [prodOrigin]);
    assert.ok(malformed instanceof AppError && malformed.code === 'ORIGIN_NOT_ALLOWED');
    const directCrossSite = await runOriginCheck(
      { origin: prodOrigin, 'sec-fetch-site': 'cross-site' },
      [prodOrigin],
    );
    assert.ok(directCrossSite instanceof AppError && directCrossSite.code === 'ORIGIN_NOT_ALLOWED');

    // Full HTTP regression test for same-origin Vercel proxy login, unknown origin, and CSRF
    const prevSecret = env.JWT_ACCESS_SECRET;
    env.JWT_ACCESS_SECRET = 'origin-regression-test-secret-32-chars-min!!';
    const authRepo = new InMemoryAuthRepository();
    const biz = authRepo.seedBusiness({
      name: 'BillMate Prod Test',
      code: 'BMPT',
      status: 'ACTIVE',
    });
    const role = authRepo.seedRole({
      businessId: biz.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    authRepo.seedUser({
      businessId: biz.id,
      roleId: role.id,
      fullName: 'Prod Tester',
      username: 'prod.owner',
      phone: '9876543210',
      passwordHash: await hashPassword('ProdTestPass123'),
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    const application = createApp({
      auth: {
        repo: authRepo,
        allowedOriginsProvider: () => ['HTTPS://BillMate-Blond.vercel.app/'],
      },
    });
    const server = http.createServer(application);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Bootstrap CSRF cookie (same-origin proxy)
      const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf`, {
        headers: { Origin: prodOrigin, 'Sec-Fetch-Site': 'same-origin' },
      });
      assert.equal(csrfRes.status, 200);
      assert.equal(csrfRes.headers.get('access-control-allow-origin'), prodOrigin);
      const csrfJson = (await csrfRes.json()) as { data: { csrfToken: string } };
      const cookieHeader = csrfRes.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');

      // 2. Production origin via same-origin proxy + valid CSRF succeeds
      const loginOk = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: prodOrigin,
          'Sec-Fetch-Site': 'same-origin',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfJson.data.csrfToken,
        },
        body: JSON.stringify({ identifier: 'prod.owner', password: 'ProdTestPass123' }),
      });
      assert.equal(loginOk.status, 200);
      assert.equal(loginOk.headers.get('access-control-allow-origin'), prodOrigin);

      // 3. Same production origin WITHOUT CSRF token is rejected
      const missingCsrf = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: prodOrigin,
          'Sec-Fetch-Site': 'same-origin',
          Cookie: cookieHeader,
        },
        body: JSON.stringify({ identifier: 'prod.owner', password: 'ProdTestPass123' }),
      });
      assert.equal(missingCsrf.status, 403);
      assert.equal(
        ((await missingCsrf.json()) as { error: { code: string } }).error.code,
        'CSRF_TOKEN_INVALID',
      );

      // 4. Unknown origin is rejected by originCheck
      const unknownOrigin = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example.com',
          'Sec-Fetch-Site': 'same-origin',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfJson.data.csrfToken,
        },
        body: JSON.stringify({ identifier: 'prod.owner', password: 'ProdTestPass123' }),
      });
      assert.equal(unknownOrigin.status, 403);
      assert.equal(
        ((await unknownOrigin.json()) as { error: { code: string } }).error.code,
        'ORIGIN_NOT_ALLOWED',
      );
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      env.JWT_ACCESS_SECRET = prevSecret;
    }
  });
});

describe('Production Mailer adapter (Resend)', () => {
  it('delivers password-reset email through Resend API with Authorization Bearer header', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ id: 'msg_123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const adapter = new ResendMailerAdapter({
      apiKey: 're_test_secret_key',
      from: 'BillMate <no-reply@example.com>',
      fetchImpl: mockFetch,
    });

    await adapter.sendMail({
      to: 'owner@example.com',
      subject: 'Reset your BillMate password',
      text: 'Reset link: https://app.example.com/reset-password?token=abc',
    });

    assert.equal(capturedUrl, 'https://api.resend.com/emails');
    assert.equal(capturedHeaders.Authorization, 'Bearer re_test_secret_key');
    assert.equal(capturedBody.from, 'BillMate <no-reply@example.com>');
    assert.deepEqual(capturedBody.to, ['owner@example.com']);
    assert.equal(capturedBody.subject, 'Reset your BillMate password');
  });

  it('throws sanitized error on HTTP rejection and never leaks API key', async () => {
    const adapter = new ResendMailerAdapter({
      apiKey: 're_super_secret_do_not_leak',
      from: 'BillMate <no-reply@example.com>',
      fetchImpl: async () =>
        new Response('invalid api key re_super_secret_do_not_leak', { status: 401 }),
    });

    await assert.rejects(
      () => adapter.sendMail({ to: 'a@b.com', subject: 's', text: 't' }),
      (err: Error) => {
        assert.match(err.message, /HTTP 401/);
        assert.ok(!err.message.includes('re_super_secret_do_not_leak'));
        return true;
      },
    );
  });

  it('throws sanitized error on network failure', async () => {
    const adapter = new ResendMailerAdapter({
      apiKey: 're_test_key',
      from: 'BillMate <no-reply@example.com>',
      fetchImpl: async () => {
        throw new Error('ECONNRESET');
      },
    });

    await assert.rejects(
      () => adapter.sendMail({ to: 'a@b.com', subject: 's', text: 't' }),
      /network or timeout error/i,
    );
  });

  it('fails closed in production when Resend is unconfigured and keeps Console in development', async () => {
    const prodUnconfigured = createMailer({
      nodeEnv: 'production',
      provider: 'resend',
      resendApiKey: undefined,
      mailFrom: undefined,
    });
    await assert.rejects(
      () => prodUnconfigured.sendMail({ to: 'a@b.com', subject: 's', text: 't' }),
      /not configured/i,
    );

    const devMailer = createMailer({ nodeEnv: 'development', provider: 'console' });
    assert.ok(devMailer instanceof ConsoleMailerAdapter);

    const prodConsole = new ConsoleMailerAdapter('production');
    await assert.rejects(
      () => prodConsole.sendMail({ to: 'a@b.com', subject: 's', text: 't' }),
      /cannot be used in production/i,
    );
  });
});

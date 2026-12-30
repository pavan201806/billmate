import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';
import { parseTrustProxySetting } from '../src/config/env';
import { ConsoleMailerAdapter, createMailer, ResendMailerAdapter } from '../src/config/mailer';
import { createOriginCheck } from '../src/middleware/originCheck';
import { AppError } from '../src/utils/AppError';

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
    assert.match(parsed.rewrites[apiIdx].destination, /^https:\/\/.+\/api\/:path\*$/);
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

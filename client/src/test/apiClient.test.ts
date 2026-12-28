import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  configureAuthBridge,
  ensureCsrfToken,
  resetApiClientInternalsForTests,
  setCsrfToken,
} from '../lib/apiClient';
import { getSafeNextPath } from '../lib/safeRedirect';

const makeResponse = (config: InternalAxiosRequestConfig, status: number, data: unknown) => ({
  data,
  status,
  statusText: String(status),
  headers: {},
  config,
});

const makeAxiosError = (
  config: InternalAxiosRequestConfig,
  status: number,
  code: string,
  message = code,
) =>
  new AxiosError(message, String(status), config, undefined, {
    data: { success: false, error: { code, message } },
    status,
    statusText: String(status),
    headers: {},
    config,
  });

describe('apiClient CSRF, single-flight refresh, and safe redirects', () => {
  beforeEach(() => {
    resetApiClientInternalsForTests();
    document.cookie = 'bm_csrf=; Max-Age=0; path=/';
  });

  it('bootstraps CSRF token once across concurrent callers', async () => {
    let csrfCalls = 0;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/csrf') {
        csrfCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return makeResponse(config, 200, {
          success: true,
          data: { csrfToken: 'csrf-token-abc' },
        });
      }
      throw new Error(`Unexpected url: ${config.url}`);
    };
    apiClient.defaults.adapter = adapter;

    const [t1, t2] = await Promise.all([ensureCsrfToken(), ensureCsrfToken()]);
    expect(t1).toBe('csrf-token-abc');
    expect(t2).toBe('csrf-token-abc');
    expect(csrfCalls).toBe(1);
  });

  it('deduplicates concurrent 401 refresh calls and retries original requests with new token', async () => {
    let accessToken: string | null = 'expired-token';
    let refreshCalls = 0;
    const expiredSpy = vi.fn();

    setCsrfToken('valid-csrf-token');
    configureAuthBridge({
      getAccessToken: () => accessToken,
      onTokenRefreshed: (data) => {
        accessToken = data.accessToken;
      },
      onSessionExpired: expiredSpy,
    });

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        expect(config.headers['X-CSRF-Token']).toBe('valid-csrf-token');
        await new Promise((r) => setTimeout(r, 15));
        return makeResponse(config, 200, {
          success: true,
          data: {
            accessToken: 'fresh-token',
            csrfToken: 'rotated-csrf-token',
            user: {
              id: 'u1',
              fullName: 'Rajesh',
              username: 'rajesh',
              phone: '9876543210',
              status: 'ACTIVE',
              lastLoginAt: null,
            },
            business: { id: 'b1', name: 'Sri Balaji Mart', code: 'SBM01', status: 'ACTIVE' },
            role: { key: 'OWNER', name: 'Owner' },
            permissions: ['app:full_access'],
          },
        });
      }

      if (config.headers.Authorization === 'Bearer fresh-token') {
        return makeResponse(config, 200, { success: true, data: { url: config.url } });
      }
      throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Expired');
    };
    apiClient.defaults.adapter = adapter;

    const results = await Promise.all([
      apiClient.get('/protected-1'),
      apiClient.get('/protected-2'),
      apiClient.get('/protected-3'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(expiredSpy).not.toHaveBeenCalled();
    expect(results.every((r) => r.status === 200)).toBe(true);
  });

  it('prevents infinite refresh loops and notifies onSessionExpired on failed refresh', async () => {
    let refreshCalls = 0;
    const expiredSpy = vi.fn();

    setCsrfToken('valid-csrf-token');
    configureAuthBridge({
      getAccessToken: () => 'bad-token',
      onTokenRefreshed: () => undefined,
      onSessionExpired: expiredSpy,
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        throw makeAxiosError(config, 401, 'SESSION_REVOKED', 'Revoked');
      }
      throw makeAxiosError(config, 401, 'TOKEN_EXPIRED', 'Expired');
    };

    await expect(apiClient.get('/protected-fail')).rejects.toBeTruthy();
    expect(refreshCalls).toBe(1);
    expect(expiredSpy).toHaveBeenCalledWith('revoked');
  });

  it('sanitizes next redirects against open-redirect payloads', () => {
    expect(getSafeNextPath('/dashboard')).toBe('/dashboard');
    expect(getSafeNextPath('/account/change-password')).toBe('/account/change-password');
    expect(getSafeNextPath('//evil.example.com')).toBe('/dashboard');
    expect(getSafeNextPath('https://evil.example.com')).toBe('/dashboard');
    expect(getSafeNextPath('/login')).toBe('/dashboard');
    expect(getSafeNextPath(null)).toBe('/dashboard');
  });

  it('prefers the live bm_csrf cookie over a stale in-memory token', async () => {
    setCsrfToken('stale-memory-token');
    document.cookie = 'bm_csrf=fresh-cookie-token; path=/';

    const resolved = await ensureCsrfToken();
    expect(resolved).toBe('fresh-cookie-token');
  });
});

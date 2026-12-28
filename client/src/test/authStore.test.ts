import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiClientInternalsForTests } from '../lib/apiClient';
import { authApi } from '../features/auth/api/authApi';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import type { LoginResponseData } from '../types/auth';

vi.mock('../lib/apiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/apiClient')>();
  return {
    ...actual,
    ensureCsrfToken: vi.fn().mockResolvedValue('csrf-123'),
    executeSingleFlightRefresh: vi.fn(),
  };
});

const sampleLoginResponse: LoginResponseData = {
  accessToken: 'in-memory-jwt',
  csrfToken: 'csrf-rotated',
  user: {
    id: 'u1',
    fullName: 'Rajesh Sharma',
    username: 'rajesh.owner',
    email: 'rajesh@sbm.in',
    phone: '9876543210',
    status: 'ACTIVE',
    lastLoginAt: null,
  },
  business: {
    id: 'b1',
    name: 'Sri Balaji Mart',
    code: 'SBM01',
    status: 'ACTIVE',
  },
  role: { key: 'OWNER', name: 'Owner / Administrator' },
  permissions: ['app:full_access'],
  session: {
    id: 's1',
    deviceLabel: 'Counter 1 — Chrome (Windows)',
    rememberTerminal: false,
    lastActiveAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  },
};

describe('useAuthStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = 'bm_csrf=; Max-Age=0; path=/';
    resetApiClientInternalsForTests();
    resetAuthStoreForTests();
  });

  it('stores access token strictly in memory (never web storage) on login', async () => {
    vi.spyOn(authApi, 'login').mockResolvedValue(sampleLoginResponse);

    await useAuthStore.getState().login({
      identifier: 'rajesh.owner',
      password: 'Password123',
      rememberTerminal: false,
    });

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.accessToken).toBe('in-memory-jwt');
    expect(state.hasPermission('admin:staff_settings')).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('clears all auth state and session hint on logout', async () => {
    vi.spyOn(authApi, 'login').mockResolvedValue(sampleLoginResponse);
    vi.spyOn(authApi, 'logout').mockResolvedValue();

    await useAuthStore.getState().login({
      identifier: 'rajesh.owner',
      password: 'Password123',
    });
    await useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.accessToken).toBeNull();
    expect(state.user).toBeNull();
    expect(state.lastSessionHint).toBeNull();
    expect(state.isInitialized).toBe(true);
  });

  it('records non-sensitive hint and sets sessionExpired on expiration', async () => {
    vi.spyOn(authApi, 'login').mockResolvedValue(sampleLoginResponse);
    await useAuthStore.getState().login({
      identifier: 'rajesh.owner',
      password: 'Password123',
    });

    useAuthStore.getState().handleSessionExpired('idle');
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.accessToken).toBeNull();
    expect(state.sessionExpired).toBe(true);
    expect(state.sessionExpiredReason).toBe('idle');
    expect(state.lastSessionHint?.username).toBe('rajesh.owner');
  });

  it('restores session via refresh + /me when CSRF cookie exists', async () => {
    document.cookie = 'bm_csrf=existing-csrf-cookie; path=/';
    const { executeSingleFlightRefresh } = await import('../lib/apiClient');
    vi.mocked(executeSingleFlightRefresh).mockResolvedValue({
      accessToken: 'restored-jwt',
      user: sampleLoginResponse.user,
      business: sampleLoginResponse.business,
      role: sampleLoginResponse.role,
      permissions: sampleLoginResponse.permissions,
    });
    vi.spyOn(authApi, 'getMe').mockResolvedValue({
      user: sampleLoginResponse.user,
      business: sampleLoginResponse.business,
      role: sampleLoginResponse.role,
      permissions: sampleLoginResponse.permissions,
      session: sampleLoginResponse.session,
    });

    await useAuthStore.getState().initializeAuth();
    const state = useAuthStore.getState();
    expect(state.isInitialized).toBe(true);
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.username).toBe('rajesh.owner');
  });

  it('clears stale CSRF token when initial refresh fails', async () => {
    document.cookie = 'bm_csrf=stale-csrf-cookie; path=/';
    const apiClientMod = await import('../lib/apiClient');
    const setCsrfSpy = vi.spyOn(apiClientMod, 'setCsrfToken');
    vi.mocked(apiClientMod.executeSingleFlightRefresh).mockRejectedValue(
      new Error('401 SESSION_EXPIRED'),
    );

    await useAuthStore.getState().initializeAuth();
    const state = useAuthStore.getState();
    expect(state.isInitialized).toBe(true);
    expect(state.isAuthenticated).toBe(false);
    expect(state.accessToken).toBeNull();
    expect(state.sessionExpired).toBe(false);
    expect(setCsrfSpy).toHaveBeenCalledWith(null);
  });
});

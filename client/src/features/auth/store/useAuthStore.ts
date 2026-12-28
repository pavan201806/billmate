import { create } from 'zustand';
import {
  configureAuthBridge,
  ensureCsrfToken,
  executeSingleFlightRefresh,
  getCsrfCookieFromDocument,
  setCsrfToken,
} from '../../../lib/apiClient';
import type {
  AuthBusiness,
  AuthRole,
  AuthSession,
  AuthUser,
  ChangePasswordResponseData,
  LoginPayload,
  LoginResponseData,
  PermissionCode,
  RefreshResponseData,
  SessionExpiredReason,
} from '../../../types/auth';
import { authApi } from '../api/authApi';

export interface LastSessionHint {
  username: string;
  deviceLabel?: string;
  businessName?: string;
}

interface AuthState {
  user: AuthUser | null;
  business: AuthBusiness | null;
  role: AuthRole | null;
  permissions: PermissionCode[];
  session: AuthSession | null;
  accessToken: string | null;
  isInitialized: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  sessionExpiredReason: SessionExpiredReason | null;
  lastSessionHint: LastSessionHint | null;

  initializeAuth: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<LoginResponseData>;
  logout: () => Promise<void>;
  applyRefreshedSession: (data: RefreshResponseData) => void;
  applyPasswordChange: (data: ChangePasswordResponseData) => void;
  handleSessionExpired: (reason?: SessionExpiredReason) => void;
  clearSessionExpired: () => void;
  hasPermission: (permission: PermissionCode) => boolean;
}

const initialState = {
  user: null,
  business: null,
  role: null,
  permissions: [] as PermissionCode[],
  session: null,
  accessToken: null,
  isInitialized: false,
  isInitializing: false,
  isLoading: false,
  isAuthenticated: false,
  sessionExpired: false,
  sessionExpiredReason: null as SessionExpiredReason | null,
  lastSessionHint: null as LastSessionHint | null,
};

let initPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  ...initialState,

  initializeAuth: async () => {
    if (get().isInitialized) {
      return;
    }
    if (initPromise) {
      return initPromise;
    }

    set({ isInitializing: true });

    initPromise = (async () => {
      try {
        const existingCsrf = getCsrfCookieFromDocument();
        if (!existingCsrf) {
          await ensureCsrfToken().catch(() => undefined);
          set({ isInitialized: true, isInitializing: false, isAuthenticated: false });
          return;
        }

        setCsrfToken(existingCsrf);
        await executeSingleFlightRefresh();
        const me = await authApi.getMe();
        set({
          user: me.user,
          business: me.business,
          role: me.role,
          permissions: me.permissions,
          session: me.session,
          isAuthenticated: true,
          isInitialized: true,
          isInitializing: false,
          sessionExpired: false,
          sessionExpiredReason: null,
        });
      } catch {
        setCsrfToken(null);
        set({
          user: null,
          business: null,
          role: null,
          permissions: [],
          session: null,
          accessToken: null,
          isAuthenticated: false,
          isInitialized: true,
          isInitializing: false,
        });
      } finally {
        initPromise = null;
      }
    })();

    return initPromise;
  },

  login: async (payload: LoginPayload) => {
    set({ isLoading: true });
    try {
      const data = await authApi.login(payload);
      setCsrfToken(data.csrfToken);
      set({
        user: data.user,
        business: data.business,
        role: data.role,
        permissions: data.permissions,
        session: data.session,
        accessToken: data.accessToken,
        isAuthenticated: true,
        isInitialized: true,
        isLoading: false,
        sessionExpired: false,
        sessionExpiredReason: null,
        lastSessionHint: {
          username: data.user.username,
          deviceLabel: data.session.deviceLabel,
          businessName: data.business.name,
        },
      });
      return data;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    set({ isLoading: true });
    try {
      await authApi.logout();
    } catch {
      // Clear local auth state even if session is already expired on the server.
    } finally {
      setCsrfToken(null);
      set({
        ...initialState,
        isInitialized: true,
      });
    }
  },

  applyRefreshedSession: (data: RefreshResponseData) => {
    if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
    set({
      accessToken: data.accessToken,
      user: data.user,
      business: data.business,
      role: data.role,
      permissions: data.permissions,
      isAuthenticated: true,
      sessionExpired: false,
      sessionExpiredReason: null,
      lastSessionHint: {
        username: data.user.username,
        deviceLabel: get().session?.deviceLabel,
        businessName: data.business.name,
      },
    });
  },

  applyPasswordChange: (data: ChangePasswordResponseData) => {
    setCsrfToken(data.csrfToken);
    set({ accessToken: data.accessToken });
  },

  handleSessionExpired: (reason: SessionExpiredReason = 'expired') => {
    const current = get();
    const hint: LastSessionHint | null = current.user
      ? {
          username: current.user.username,
          deviceLabel: current.session?.deviceLabel,
          businessName: current.business?.name,
        }
      : current.lastSessionHint;

    setCsrfToken(null);
    set({
      user: null,
      business: null,
      role: null,
      permissions: [],
      session: null,
      accessToken: null,
      isAuthenticated: false,
      isInitialized: true,
      isInitializing: false,
      isLoading: false,
      sessionExpired: true,
      sessionExpiredReason: reason,
      lastSessionHint: hint,
    });
  },

  clearSessionExpired: () => {
    set({ sessionExpired: false, sessionExpiredReason: null });
  },

  hasPermission: (permission: PermissionCode) => {
    const perms = get().permissions;
    return perms.includes('app:full_access') || perms.includes(permission);
  },
}));

configureAuthBridge({
  getAccessToken: () => useAuthStore.getState().accessToken,
  onTokenRefreshed: (data) => useAuthStore.getState().applyRefreshedSession(data),
  onSessionExpired: (reason) => useAuthStore.getState().handleSessionExpired(reason),
});

export const resetAuthStoreForTests = (): void => {
  initPromise = null;
  setCsrfToken(null);
  useAuthStore.setState({ ...initialState });
};

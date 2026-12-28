import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import type {
  ApiErrorBody,
  ApiSuccess,
  ParsedApiError,
  RefreshResponseData,
  SessionExpiredReason,
} from '../types/auth';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';
const CSRF_COOKIE_NAME = 'bm_csrf';
const CSRF_HEADER_NAME = 'X-CSRF-Token';

const CSRF_REQUIRED_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout'];
const PUBLIC_AUTH_PATHS = [
  '/auth/csrf',
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];
const NO_REFRESH_RETRY_PATHS = [...PUBLIC_AUTH_PATHS, '/auth/change-password'];

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface AuthBridgeHandlers {
  getAccessToken: () => string | null;
  onTokenRefreshed: (data: RefreshResponseData) => void;
  onSessionExpired: (reason: SessionExpiredReason) => void;
}

let inMemoryCsrfToken: string | null = null;
let csrfPromise: Promise<string> | null = null;
let refreshPromise: Promise<RefreshResponseData> | null = null;

let bridge: AuthBridgeHandlers = {
  getAccessToken: () => null,
  onTokenRefreshed: () => undefined,
  onSessionExpired: () => undefined,
};

export const configureAuthBridge = (handlers: AuthBridgeHandlers): void => {
  bridge = handlers;
};

export const setCsrfToken = (token: string | null): void => {
  inMemoryCsrfToken = token;
};

export const getCsrfCookieFromDocument = (): string | null => {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const cookies = document.cookie.split(';');
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${CSRF_COOKIE_NAME}=`)) {
      const value = trimmed.slice(CSRF_COOKIE_NAME.length + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
};

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const matchesPath = (url: string | undefined, paths: readonly string[]): boolean => {
  if (!url) return false;
  return paths.some((path) => url === path || url.startsWith(`${path}?`));
};

export const ensureCsrfToken = async (forceRefresh = false): Promise<string> => {
  if (!forceRefresh) {
    // Prefer the live browser cookie when readable so rotated/cleared cookies never leave a stale token in memory.
    const cookieToken = getCsrfCookieFromDocument();
    if (cookieToken) {
      inMemoryCsrfToken = cookieToken;
      return cookieToken;
    }
    if (inMemoryCsrfToken) {
      return inMemoryCsrfToken;
    }
  }

  if (!csrfPromise) {
    csrfPromise = apiClient
      .get<ApiSuccess<{ csrfToken: string }>>('/auth/csrf')
      .then((res) => {
        const token = res.data.data.csrfToken;
        inMemoryCsrfToken = token;
        return token;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }

  return csrfPromise;
};

export const executeSingleFlightRefresh = async (): Promise<RefreshResponseData> => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const csrfToken = await ensureCsrfToken();
      const res = await apiClient.post<ApiSuccess<RefreshResponseData>>(
        '/auth/refresh',
        undefined,
        {
          headers: {
            [CSRF_HEADER_NAME]: csrfToken,
          },
        },
      );
      const data = res.data.data;
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      bridge.onTokenRefreshed(data);
      return data;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
};

apiClient.interceptors.request.use(async (config) => {
  const url = config.url;

  if (!matchesPath(url, PUBLIC_AUTH_PATHS)) {
    const accessToken = bridge.getAccessToken();
    if (accessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  if (matchesPath(url, CSRF_REQUIRED_PATHS) && !config.headers[CSRF_HEADER_NAME]) {
    const csrfToken = getCsrfCookieFromDocument() ?? inMemoryCsrfToken;
    if (csrfToken) {
      config.headers[CSRF_HEADER_NAME] = csrfToken;
    }
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const config = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;

    if (
      status === 401 &&
      config &&
      !config._retry &&
      !matchesPath(config.url, NO_REFRESH_RETRY_PATHS)
    ) {
      if (code === 'SESSION_REVOKED') {
        bridge.onSessionExpired('revoked');
        return Promise.reject(error);
      }
      if (code === 'SESSION_EXPIRED') {
        bridge.onSessionExpired('expired');
        return Promise.reject(error);
      }

      config._retry = true;
      try {
        const refreshed = await executeSingleFlightRefresh();
        config.headers.Authorization = `Bearer ${refreshed.accessToken}`;
        return apiClient(config);
      } catch (refreshError) {
        const parsed = extractApiError(refreshError);
        const reason: SessionExpiredReason =
          parsed.code === 'SESSION_REVOKED' ? 'revoked' : 'expired';
        bridge.onSessionExpired(reason);
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);

export const extractApiError = (error: unknown): ParsedApiError => {
  if (axios.isAxiosError<ApiErrorBody>(error)) {
    const status = error.response?.status ?? 0;
    const payload = error.response?.data?.error;
    if (payload) {
      return {
        status,
        code: payload.code,
        message: payload.message,
        details: payload.details,
      };
    }
    if (status === 0) {
      return {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Please check your connection and try again.',
      };
    }
    return {
      status,
      code: 'REQUEST_FAILED',
      message: error.message || 'Request failed. Please try again.',
    };
  }

  if (error instanceof Error) {
    return { status: 0, code: 'UNKNOWN_ERROR', message: error.message };
  }

  return {
    status: 0,
    code: 'UNKNOWN_ERROR',
    message: 'An unexpected error occurred.',
  };
};

export const resetApiClientInternalsForTests = (): void => {
  inMemoryCsrfToken = null;
  csrfPromise = null;
  refreshPromise = null;
};

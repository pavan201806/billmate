import type { CookieOptions } from 'express';
import { env } from './env';

export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const resolveCookieSecure = (): boolean => {
  if (env.COOKIE_SECURE !== undefined) {
    return env.COOKIE_SECURE;
  }
  return env.NODE_ENV === 'production';
};

const baseCookieOptions = (httpOnly: boolean, path: string): CookieOptions => {
  const options: CookieOptions = {
    httpOnly,
    secure: resolveCookieSecure(),
    sameSite: env.COOKIE_SAME_SITE,
    path,
  };

  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }

  return options;
};

export const getRefreshCookieOptions = (maxAgeMs: number): CookieOptions => ({
  ...baseCookieOptions(true, REFRESH_COOKIE_PATH),
  maxAge: maxAgeMs,
});

export const getClearRefreshCookieOptions = (): CookieOptions =>
  baseCookieOptions(true, REFRESH_COOKIE_PATH);

export const getCsrfCookieOptions = (maxAgeMs: number): CookieOptions => ({
  ...baseCookieOptions(false, '/'),
  maxAge: maxAgeMs,
});

export const getClearCsrfCookieOptions = (): CookieOptions => baseCookieOptions(false, '/');

export const getSessionMaxAgeMs = (rememberTerminal: boolean): number => {
  const hours = rememberTerminal ? env.REMEMBER_TERMINAL_HOURS : env.SESSION_ABSOLUTE_MAX_HOURS;
  return hours * 60 * 60 * 1000;
};

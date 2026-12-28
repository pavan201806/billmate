import type { CookieOptions } from 'express';
import { env } from './env';

export const REFRESH_COOKIE_PATH = '/api/v1/auth';

const resolveCookieSecure = (): boolean => {
  if (env.COOKIE_SECURE !== undefined) {
    return env.COOKIE_SECURE;
  }
  return env.NODE_ENV === 'production';
};

export const getRefreshCookieOptions = (maxAgeMs: number): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: resolveCookieSecure(),
    sameSite: env.COOKIE_SAME_SITE,
    path: REFRESH_COOKIE_PATH,
    maxAge: maxAgeMs,
  };

  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }

  return options;
};

export const getClearRefreshCookieOptions = (): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: resolveCookieSecure(),
    sameSite: env.COOKIE_SAME_SITE,
    path: REFRESH_COOKIE_PATH,
  };

  if (env.COOKIE_DOMAIN) {
    options.domain = env.COOKIE_DOMAIN;
  }

  return options;
};

export const getSessionMaxAgeMs = (rememberTerminal: boolean): number => {
  const hours = rememberTerminal ? env.REMEMBER_TERMINAL_HOURS : env.SESSION_ABSOLUTE_MAX_HOURS;
  return hours * 60 * 60 * 1000;
};

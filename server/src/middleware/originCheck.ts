import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins } from '../config/env';
import { AppError } from '../utils/AppError';

const normalizeOrigin = (value: string | undefined | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return null;
  }
};

const extractOriginFromReferer = (referer: string | undefined): string | null => {
  return normalizeOrigin(referer);
};

/**
 * Validates Origin (or Referer fallback) against configured allowlist
 * and rejects cross-site browser requests via Sec-Fetch-Site.
 * Works cleanly with both local Vite dev proxy and Vercel same-origin /api/* rewrites.
 */
export const createOriginCheck = (allowedOriginsProvider: () => string[] = getAllowedOrigins) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite === 'cross-site') {
      next(AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Cross-site requests are not permitted.'));
      return;
    }

    const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : null;
    if (rawOrigin === 'null') {
      next(
        AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Requests from null origin are not permitted.'),
      );
      return;
    }

    const candidateOrigin =
      normalizeOrigin(rawOrigin) ?? extractOriginFromReferer(req.headers.referer);
    const allowedOrigins = allowedOriginsProvider()
      .map((origin) => normalizeOrigin(origin))
      .filter((origin): origin is string => origin !== null);

    if (!candidateOrigin || !allowedOrigins.includes(candidateOrigin)) {
      next(AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.'));
      return;
    }

    next();
  };
};

export const originCheck = createOriginCheck();

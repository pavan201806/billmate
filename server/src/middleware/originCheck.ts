import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins, normalizeOrigin } from '../config/env';
import { AppError } from '../utils/AppError';

const firstHeaderValue = (value: string | string[] | undefined): string | null => {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0].trim();
  return null;
};

/**
 * Validates Origin (or Referer fallback) against configured allowlist
 * and rejects cross-site browser requests via Sec-Fetch-Site.
 * Works cleanly with both local Vite dev proxy and Vercel same-origin /api/* rewrites.
 */
export const createOriginCheck = (allowedOriginsProvider: () => string[] = getAllowedOrigins) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fetchSite = firstHeaderValue(req.headers['sec-fetch-site'])?.toLowerCase();
    if (fetchSite === 'cross-site') {
      next(AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Cross-site requests are not permitted.'));
      return;
    }

    const rawOrigin = firstHeaderValue(req.headers.origin);
    if (rawOrigin === 'null') {
      next(
        AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Requests from null origin are not permitted.'),
      );
      return;
    }

    const rawReferer = firstHeaderValue(req.headers.referer);
    const candidateOrigin = normalizeOrigin(rawOrigin) ?? normalizeOrigin(rawReferer);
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

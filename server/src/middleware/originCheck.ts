import type { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins } from '../config/env';
import { AppError } from '../utils/AppError';

const extractOriginFromReferer = (referer: string | undefined): string | null => {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
};

/**
 * Validates Origin (or Referer fallback) against configured allowlist
 * and rejects cross-site browser requests via Sec-Fetch-Site.
 */
export const createOriginCheck = (allowedOriginsProvider: () => string[] = getAllowedOrigins) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite === 'cross-site') {
      next(AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Cross-site requests are not permitted.'));
      return;
    }

    const originHeader =
      typeof req.headers.origin === 'string' ? req.headers.origin.trim().replace(/\/$/, '') : null;

    if (originHeader === 'null') {
      next(
        AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Requests from null origin are not permitted.'),
      );
      return;
    }

    const candidateOrigin = originHeader ?? extractOriginFromReferer(req.headers.referer);
    const allowedOrigins = allowedOriginsProvider();

    if (!candidateOrigin || !allowedOrigins.includes(candidateOrigin)) {
      next(AppError.forbidden('ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.'));
      return;
    }

    next();
  };
};

export const originCheck = createOriginCheck();

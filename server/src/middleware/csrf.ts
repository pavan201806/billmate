import type { NextFunction, Request, Response } from 'express';
import { CSRF_HEADER_NAME } from '../config/cookies';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { safeCompareHashes } from '../utils/token';

/**
 * Double-submit cookie CSRF protection for cookie-authenticated state-changing endpoints.
 * Requires the client to echo the non-HttpOnly CSRF cookie inside the X-CSRF-Token header.
 */
export const csrfProtection = (req: Request, _res: Response, next: NextFunction): void => {
  const cookieToken = req.cookies?.[env.CSRF_COOKIE_NAME];
  const headerValue = req.headers[CSRF_HEADER_NAME];
  const headerToken = typeof headerValue === 'string' ? headerValue.trim() : '';

  if (
    typeof cookieToken !== 'string' ||
    cookieToken.length < 32 ||
    headerToken.length < 32 ||
    !safeCompareHashes(cookieToken, headerToken)
  ) {
    next(AppError.forbidden('CSRF_TOKEN_INVALID', 'Invalid or missing CSRF token.'));
    return;
  }

  next();
};

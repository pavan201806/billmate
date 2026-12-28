import type { Request, Response } from 'express';
import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';

export interface AuthRateLimitConfig {
  loginMax?: number;
  refreshMax?: number;
  forgotMax?: number;
  resetMax?: number;
  changePasswordMax?: number;
  windowMs?: number;
}

export interface AuthRateLimiters {
  login: RateLimitRequestHandler;
  refresh: RateLimitRequestHandler;
  forgotPassword: RateLimitRequestHandler;
  resetPassword: RateLimitRequestHandler;
  changePassword: RateLimitRequestHandler;
}

const buildLimiter = (windowMs: number, max: number, message: string): RateLimitRequestHandler => {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
};

export const createAuthRateLimiters = (config: AuthRateLimitConfig = {}): AuthRateLimiters => {
  const windowMs = config.windowMs ?? 15 * 60 * 1000;
  return {
    login: buildLimiter(
      windowMs,
      config.loginMax ?? 10,
      'Too many login attempts. Please wait and try again.',
    ),
    refresh: buildLimiter(
      windowMs,
      config.refreshMax ?? 30,
      'Too many token refresh requests. Please wait and try again.',
    ),
    forgotPassword: buildLimiter(
      windowMs,
      config.forgotMax ?? 5,
      'Too many password reset requests. Please wait and try again.',
    ),
    resetPassword: buildLimiter(
      windowMs,
      config.resetMax ?? 5,
      'Too many password reset attempts. Please wait and try again.',
    ),
    changePassword: buildLimiter(
      windowMs,
      config.changePasswordMax ?? 5,
      'Too many password change attempts. Please wait and try again.',
    ),
  };
};

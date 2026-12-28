import type { NextFunction, Request, Response } from 'express';
import {
  getClearCsrfCookieOptions,
  getClearRefreshCookieOptions,
  getCsrfCookieOptions,
  getRefreshCookieOptions,
} from '../../config/cookies';
import { env } from '../../config/env';
import { getRequestIp, getUserAgent } from '../../utils/device';
import { generateOpaqueToken } from '../../utils/token';
import type { AuthService } from './auth.service';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
} from './auth.schemas';

const extractMeta = (req: Request) => ({
  ipAddress: getRequestIp(req),
  userAgent: getUserAgent(req),
});

const clearAuthCookies = (res: Response): void => {
  res.clearCookie(env.REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
  res.clearCookie(env.CSRF_COOKIE_NAME, getClearCsrfCookieOptions());
};

const setAuthCookies = (
  res: Response,
  refreshToken: string,
  csrfToken: string,
  maxAgeMs: number,
): void => {
  res.cookie(env.REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions(maxAgeMs));
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(maxAgeMs));
};

export const createAuthController = (authService: AuthService) => {
  return {
    issueCsrfToken(_req: Request, res: Response): void {
      const csrfToken = generateOpaqueToken(32);
      res.cookie(env.CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(24 * 60 * 60 * 1000));
      res.status(200).json({
        success: true,
        data: { csrfToken },
      });
    },

    async login(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await authService.login(req.body as LoginInput, extractMeta(req));
        setAuthCookies(res, result.refreshToken, result.csrfToken, result.cookieMaxAgeMs);

        res.status(200).json({
          success: true,
          data: {
            accessToken: result.accessToken,
            csrfToken: result.csrfToken,
            user: result.user,
            business: result.business,
            role: result.role,
            permissions: result.permissions,
            session: result.session,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const rawRefreshToken = req.cookies?.[env.REFRESH_COOKIE_NAME] as string | undefined;
        const result = await authService.refresh(rawRefreshToken, extractMeta(req));

        if (result.refreshToken && result.csrfToken && result.cookieMaxAgeMs !== undefined) {
          setAuthCookies(res, result.refreshToken, result.csrfToken, result.cookieMaxAgeMs);
        }

        res.status(200).json({
          success: true,
          data: {
            accessToken: result.accessToken,
            ...(result.csrfToken ? { csrfToken: result.csrfToken } : {}),
            user: result.user,
            business: result.business,
            role: result.role,
            permissions: result.permissions,
          },
        });
      } catch (err) {
        clearAuthCookies(res);
        next(err);
      }
    },

    async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const rawRefreshToken = req.cookies?.[env.REFRESH_COOKIE_NAME] as string | undefined;
        await authService.logout(rawRefreshToken, req.auth, extractMeta(req));
        clearAuthCookies(res);
        res.status(200).json({
          success: true,
          data: { message: 'Signed out successfully.' },
        });
      } catch (err) {
        clearAuthCookies(res);
        next(err);
      }
    },

    async me(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await authService.getMe(req.auth!);
        res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await authService.forgotPassword(
          req.body as ForgotPasswordInput,
          extractMeta(req),
        );
        res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await authService.resetPassword(
          req.body as ResetPasswordInput,
          extractMeta(req),
        );
        clearAuthCookies(res);
        res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await authService.changePassword(
          req.auth!,
          req.body as ChangePasswordInput,
          extractMeta(req),
        );
        setAuthCookies(res, result.refreshToken, result.csrfToken, result.cookieMaxAgeMs);

        res.status(200).json({
          success: true,
          data: {
            message: result.message,
            accessToken: result.accessToken,
            csrfToken: result.csrfToken,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const sessions = await authService.listSessions(req.auth!);
        res.status(200).json({
          success: true,
          data: { sessions },
        });
      } catch (err) {
        next(err);
      }
    },

    async revokeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await authService.revokeSession(
          req.auth!,
          req.params.sessionId,
          extractMeta(req),
        );
        if (req.params.sessionId === req.auth!.sessionId) {
          clearAuthCookies(res);
        }
        res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        next(err);
      }
    },
  };
};

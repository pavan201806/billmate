import { Router } from 'express';
import { mailer as defaultMailer, type Mailer } from '../../config/mailer';
import { csrfProtection } from '../../middleware/csrf';
import { createOriginCheck } from '../../middleware/originCheck';
import { createAuthRateLimiters, type AuthRateLimitConfig } from '../../middleware/rateLimiters';
import { createRequireAuth } from '../../middleware/requireAuth';
import { validateRequest } from '../../middleware/validate';
import { createAuthController } from './auth.controller';
import { mongooseAuthRepository, type AuthRepository } from './auth.repository';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  sessionIdParamSchema,
} from './auth.schemas';
import { createAuthService } from './auth.service';

export interface AuthRouterDeps {
  repo?: AuthRepository;
  mailer?: Mailer;
  rateLimits?: AuthRateLimitConfig;
  allowedOriginsProvider?: () => string[];
  now?: () => Date;
}

export const createAuthRouter = (deps: AuthRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseAuthRepository;
  const authService = createAuthService({
    repo,
    mailer: deps.mailer ?? defaultMailer,
    now: deps.now,
  });
  const controller = createAuthController(authService);
  const requireAuth = createRequireAuth(repo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);
  const limiters = createAuthRateLimiters(deps.rateLimits);

  const router = Router();

  // Optional CSRF bootstrap endpoint for SPA initial load before calling login/refresh.
  router.get('/csrf', controller.issueCsrfToken);

  // Public auth endpoints (origin-checked against allowlist + rate-limited)
  router.post(
    '/login',
    limiters.login,
    originCheck,
    csrfProtection,
    validateRequest({ body: loginSchema }),
    controller.login,
  );

  router.post('/refresh', limiters.refresh, originCheck, csrfProtection, controller.refresh);

  router.post('/logout', originCheck, csrfProtection, controller.logout);

  router.post(
    '/forgot-password',
    limiters.forgotPassword,
    originCheck,
    validateRequest({ body: forgotPasswordSchema }),
    controller.forgotPassword,
  );

  router.post(
    '/reset-password',
    limiters.resetPassword,
    originCheck,
    validateRequest({ body: resetPasswordSchema }),
    controller.resetPassword,
  );

  // Authenticated endpoints (Bearer JWT + active user/business/session verification)
  router.get('/me', requireAuth, controller.me);

  router.post(
    '/change-password',
    requireAuth,
    limiters.changePassword,
    originCheck,
    validateRequest({ body: changePasswordSchema }),
    controller.changePassword,
  );

  router.get('/sessions', requireAuth, controller.listSessions);

  router.delete(
    '/sessions/:sessionId',
    requireAuth,
    originCheck,
    validateRequest({ params: sessionIdParamSchema }),
    controller.revokeSession,
  );

  return router;
};

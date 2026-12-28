import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { resolveEffectivePermissions } from '../modules/auth/auth.constants';
import type { AuthRepository } from '../modules/auth/auth.repository';
import { AppError } from '../utils/AppError';
import { verifyAccessToken } from '../utils/jwt';

const ACTIVITY_TOUCH_INTERVAL_MS = 60 * 1000;

export const createRequireAuth = (repo: AuthRepository) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw AppError.unauthorized('TOKEN_MISSING', 'Authorization Bearer token is required.');
      }

      const rawToken = authHeader.slice('Bearer '.length).trim();
      if (!rawToken) {
        throw AppError.unauthorized('TOKEN_MISSING', 'Authorization Bearer token is required.');
      }

      const claims = verifyAccessToken(rawToken);
      const now = new Date();

      const session = await repo.findSessionById(claims.bid, claims.sid);
      if (!session || session.staffUserId !== claims.sub) {
        throw AppError.unauthorized('SESSION_EXPIRED', 'Session is invalid or expired.');
      }

      if (session.revokedAt) {
        throw AppError.unauthorized('SESSION_REVOKED', 'Session has been revoked.');
      }

      if (session.expiresAt.getTime() <= now.getTime()) {
        throw AppError.unauthorized('SESSION_EXPIRED', 'Session has expired.');
      }

      const idleLimitMs = session.rememberTerminal
        ? env.REMEMBER_TERMINAL_HOURS * 60 * 60 * 1000
        : env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;

      if (now.getTime() - session.lastActiveAt.getTime() > idleLimitMs) {
        await repo.revokeSession(session.businessId, session.id, 'IDLE_TIMEOUT', now);
        throw AppError.unauthorized('SESSION_EXPIRED', 'Session timed out due to inactivity.');
      }

      const [business, user] = await Promise.all([
        repo.findBusinessById(claims.bid),
        repo.findStaffUserById(claims.bid, claims.sub),
      ]);

      if (!business || business.status !== 'ACTIVE') {
        throw AppError.forbidden('BUSINESS_SUSPENDED', 'This business account is not active.');
      }

      if (!user || user.status !== 'ACTIVE') {
        throw AppError.forbidden('ACCOUNT_INACTIVE', 'Your staff account is inactive.');
      }

      // Invalidate tokens issued before the user's last password change/reset.
      if (
        user.passwordChangedAt &&
        claims.iat !== undefined &&
        claims.iat * 1000 + 1000 < user.passwordChangedAt.getTime()
      ) {
        throw AppError.unauthorized(
          'TOKEN_INVALIDATED',
          'Password was recently changed. Please sign in again.',
        );
      }

      const role = await repo.findRoleById(claims.bid, user.roleId);
      if (!role) {
        throw AppError.forbidden('ROLE_NOT_FOUND', 'Assigned role could not be resolved.');
      }

      const permissions = resolveEffectivePermissions(
        role.defaultPermissions,
        user.grantedPermissions,
        user.revokedPermissions,
      );

      if (now.getTime() - session.lastActiveAt.getTime() >= ACTIVITY_TOUCH_INTERVAL_MS) {
        await repo.touchSessionActivity(session.businessId, session.id, now);
      }

      req.auth = {
        userId: user.id,
        businessId: business.id,
        sessionId: session.id,
        roleKey: role.key,
        permissions,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
};

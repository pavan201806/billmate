import { env } from '../../config/env';
import { getSessionMaxAgeMs } from '../../config/cookies';
import { mailer as defaultMailer, type Mailer } from '../../config/mailer';
import type { AuthContext, PermissionCode, RoleKey } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { buildDeviceLabel } from '../../utils/device';
import { signAccessToken } from '../../utils/jwt';
import { hashPassword, verifyPassword } from '../../utils/password';
import { generateOpaqueToken, hashToken } from '../../utils/token';
import { hasPermission, resolveEffectivePermissions } from './auth.constants';
import type {
  AuthRepository,
  BusinessRecord,
  RoleRecord,
  SessionRecord,
  StaffUserRecord,
} from './auth.repository';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
} from './auth.schemas';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const REFRESH_GRACE_WINDOW_MS = 10 * 1000;

export const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an active staff account matches those details, password reset instructions have been sent to the registered email.';

export interface SafeUserPayload {
  id: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  status: string;
  lastLoginAt: Date | null;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  cookieMaxAgeMs: number;
  user: SafeUserPayload;
  business: BusinessRecord;
  role: { key: RoleKey; name: string };
  permissions: PermissionCode[];
  session: {
    id: string;
    deviceLabel: string;
    rememberTerminal: boolean;
    lastActiveAt: Date;
    expiresAt: Date;
  };
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken?: string;
  csrfToken?: string;
  cookieMaxAgeMs?: number;
  user: SafeUserPayload;
  business: BusinessRecord;
  role: { key: RoleKey; name: string };
  permissions: PermissionCode[];
}

export interface RequestMeta {
  ipAddress: string;
  userAgent: string;
}

export interface AuthServiceDeps {
  repo: AuthRepository;
  mailer?: Mailer;
  now?: () => Date;
}

const toSafeUser = (user: StaffUserRecord): SafeUserPayload => ({
  id: user.id,
  fullName: user.fullName,
  username: user.username,
  ...(user.email ? { email: user.email } : {}),
  phone: user.phone,
  status: user.status,
  lastLoginAt: user.lastLoginAt,
});

const toSafeSession = (session: SessionRecord, currentSessionId?: string) => ({
  id: session.id,
  deviceLabel: session.deviceLabel,
  ipAddress: session.ipAddress,
  rememberTerminal: session.rememberTerminal,
  lastActiveAt: session.lastActiveAt,
  expiresAt: session.expiresAt,
  createdAt: session.createdAt,
  isCurrent: currentSessionId ? session.id === currentSessionId : false,
});

const isSessionIdle = (session: SessionRecord, now: Date): boolean => {
  const idleLimitMs = session.rememberTerminal
    ? env.REMEMBER_TERMINAL_HOURS * 60 * 60 * 1000
    : env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;
  return now.getTime() - session.lastActiveAt.getTime() > idleLimitMs;
};

let cachedDummyHash: string | null = null;
const getDummyPasswordHash = async (): Promise<string> => {
  if (!cachedDummyHash) {
    cachedDummyHash = await hashPassword('__billmate_dummy_timing_guard_1__');
  }
  return cachedDummyHash;
};

export const createAuthService = ({
  repo,
  mailer = defaultMailer,
  now: clock = () => new Date(),
}: AuthServiceDeps) => {
  const resolveIdentifier = async (
    identifier: string,
    businessCode?: string,
    includePassword = false,
  ): Promise<{ user: StaffUserRecord | null; ambiguous: boolean }> => {
    const normalized = identifier.trim().toLowerCase();

    if (normalized.includes('@')) {
      const user = await repo.findStaffUserByEmail(normalized, includePassword);
      if (!user) return { user: null, ambiguous: false };

      if (businessCode) {
        const business = await repo.findBusinessByCode(businessCode);
        if (!business || business.id !== user.businessId) {
          return { user: null, ambiguous: false };
        }
      }
      return { user, ambiguous: false };
    }

    let scopedBusinessId: string | undefined;
    if (businessCode) {
      const business = await repo.findBusinessByCode(businessCode);
      if (!business) {
        return { user: null, ambiguous: false };
      }
      scopedBusinessId = business.id;
    }

    const matches = await repo.findStaffUsersByUsername(
      normalized,
      scopedBusinessId,
      includePassword,
    );
    if (matches.length > 1) {
      return { user: null, ambiguous: true };
    }
    return { user: matches[0] ?? null, ambiguous: false };
  };

  const buildAuthBundle = (
    user: StaffUserRecord,
    business: BusinessRecord,
    role: RoleRecord,
    sessionId: string,
  ) => {
    const permissions = resolveEffectivePermissions(
      role.defaultPermissions,
      user.grantedPermissions,
      user.revokedPermissions,
    );
    const accessToken = signAccessToken({
      sub: user.id,
      bid: business.id,
      sid: sessionId,
      role: role.key,
    });
    return {
      accessToken,
      user: toSafeUser(user),
      business,
      role: { key: role.key, name: role.name },
      permissions,
    };
  };

  return {
    async login(input: LoginInput, meta: RequestMeta): Promise<AuthSessionResponse> {
      const now = clock();
      const { user, ambiguous } = await resolveIdentifier(
        input.identifier,
        input.businessCode,
        true,
      );

      if (ambiguous) {
        throw AppError.conflict(
          'BUSINESS_CODE_REQUIRED',
          'Multiple businesses match this username. Please provide your business code.',
        );
      }

      if (!user || !user.passwordHash) {
        // Equalize response timing to limit username/email enumeration.
        await verifyPassword(await getDummyPasswordHash(), input.password);
        throw AppError.unauthorized('INVALID_CREDENTIALS', 'Incorrect username/email or password.');
      }

      if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
        await repo.writeAuditLog({
          businessId: user.businessId,
          staffUserId: user.id,
          category: 'AUTH',
          action: 'LOGIN_FAILED',
          entityType: 'StaffUser',
          entityId: user.id,
          details: `Blocked login attempt for locked account (@${user.username}).`,
          metadata: { reason: 'account_locked' },
          ipAddress: meta.ipAddress,
        });
        throw new AppError(
          423,
          'ACCOUNT_LOCKED',
          'Account is temporarily locked due to multiple failed sign-in attempts. Try again later.',
        );
      }

      const passwordValid = await verifyPassword(user.passwordHash, input.password);
      if (!passwordValid) {
        const failedAttempts = user.failedLoginAttempts + 1;
        const lockedUntil =
          failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
            ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
            : null;

        await repo.recordLoginFailure(user.businessId, user.id, failedAttempts, lockedUntil);
        await repo.writeAuditLog({
          businessId: user.businessId,
          staffUserId: user.id,
          category: 'AUTH',
          action: 'LOGIN_FAILED',
          entityType: 'StaffUser',
          entityId: user.id,
          details: `Failed login attempt for @${user.username}.`,
          metadata: {
            reason: 'invalid_password',
            failedAttempts,
            locked: Boolean(lockedUntil),
          },
          ipAddress: meta.ipAddress,
        });

        throw AppError.unauthorized('INVALID_CREDENTIALS', 'Incorrect username/email or password.');
      }

      const business = await repo.findBusinessById(user.businessId);
      if (!business || business.status !== 'ACTIVE') {
        throw AppError.forbidden(
          'BUSINESS_SUSPENDED',
          'This business account is currently suspended.',
        );
      }

      if (user.status !== 'ACTIVE') {
        await repo.writeAuditLog({
          businessId: user.businessId,
          staffUserId: user.id,
          category: 'AUTH',
          action: 'LOGIN_FAILED',
          entityType: 'StaffUser',
          entityId: user.id,
          details: `Blocked login for inactive staff account (@${user.username}).`,
          metadata: { reason: 'account_inactive' },
          ipAddress: meta.ipAddress,
        });
        throw AppError.forbidden(
          'ACCOUNT_INACTIVE',
          'Your staff account has been deactivated. Contact your administrator.',
        );
      }

      const role = await repo.findRoleById(user.businessId, user.roleId);
      if (!role) {
        throw AppError.forbidden('ROLE_NOT_FOUND', 'Assigned role could not be resolved.');
      }

      const refreshToken = generateOpaqueToken(48);
      const csrfToken = generateOpaqueToken(32);
      const cookieMaxAgeMs = getSessionMaxAgeMs(input.rememberTerminal);
      const expiresAt = new Date(now.getTime() + cookieMaxAgeMs);
      const deviceLabel = buildDeviceLabel(meta.userAgent, input.counterLabel);

      const session = await repo.createSession({
        businessId: business.id,
        staffUserId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        deviceLabel,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        rememberTerminal: input.rememberTerminal,
        lastActiveAt: now,
        expiresAt,
      });

      await repo.updateLoginSuccess(business.id, user.id, now);
      await repo.writeAuditLog({
        businessId: business.id,
        staffUserId: user.id,
        category: 'AUTH',
        action: 'STAFF_LOGIN',
        entityType: 'Session',
        entityId: session.id,
        details: `@${user.username} signed in from ${deviceLabel}.`,
        metadata: { rememberTerminal: input.rememberTerminal },
        ipAddress: meta.ipAddress,
      });

      const bundle = buildAuthBundle({ ...user, lastLoginAt: now }, business, role, session.id);

      return {
        ...bundle,
        refreshToken,
        csrfToken,
        cookieMaxAgeMs,
        session: {
          id: session.id,
          deviceLabel: session.deviceLabel,
          rememberTerminal: session.rememberTerminal,
          lastActiveAt: session.lastActiveAt,
          expiresAt: session.expiresAt,
        },
      };
    },

    async refresh(
      rawRefreshToken: string | undefined,
      meta: RequestMeta,
    ): Promise<RefreshResponse> {
      if (!rawRefreshToken) {
        throw AppError.unauthorized('SESSION_EXPIRED', 'Refresh token is missing.');
      }

      const now = clock();
      const incomingHash = hashToken(rawRefreshToken);
      const activeSession = await repo.findSessionByRefreshHash(incomingHash);

      if (!activeSession) {
        // Check if this token was recently rotated (grace window vs reuse attack).
        const reusedSession = await repo.findSessionByPreviousHash(incomingHash);
        if (reusedSession) {
          const withinGrace =
            reusedSession.revokedAt === null &&
            reusedSession.previousTokenGraceUntil !== null &&
            reusedSession.previousTokenGraceUntil.getTime() > now.getTime();

          if (withinGrace) {
            if (
              reusedSession.expiresAt.getTime() <= now.getTime() ||
              isSessionIdle(reusedSession, now)
            ) {
              await repo.revokeSession(
                reusedSession.businessId,
                reusedSession.id,
                'IDLE_TIMEOUT',
                now,
              );
              throw AppError.unauthorized('SESSION_EXPIRED', 'Session has expired.');
            }

            const [business, user] = await Promise.all([
              repo.findBusinessById(reusedSession.businessId),
              repo.findStaffUserById(reusedSession.businessId, reusedSession.staffUserId),
            ]);
            if (!business || business.status !== 'ACTIVE' || !user || user.status !== 'ACTIVE') {
              throw AppError.unauthorized('SESSION_REVOKED', 'Session is no longer valid.');
            }
            const role = await repo.findRoleById(business.id, user.roleId);
            if (!role) {
              throw AppError.unauthorized('SESSION_REVOKED', 'Role could not be resolved.');
            }

            // Do not rotate again inside the concurrent grace window.
            return buildAuthBundle(user, business, role, reusedSession.id);
          }

          await repo.revokeSession(reusedSession.businessId, reusedSession.id, 'TOKEN_REUSE', now);
          await repo.writeAuditLog({
            businessId: reusedSession.businessId,
            staffUserId: reusedSession.staffUserId,
            category: 'AUTH',
            action: 'TOKEN_REUSE_DETECTED',
            entityType: 'Session',
            entityId: reusedSession.id,
            details: 'Detected refresh-token reuse; compromised session revoked.',
            ipAddress: meta.ipAddress,
          });
          throw AppError.unauthorized(
            'SESSION_REVOKED',
            'Session was revoked for security reasons. Please sign in again.',
          );
        }

        throw AppError.unauthorized('SESSION_EXPIRED', 'Session is invalid or expired.');
      }

      if (activeSession.revokedAt) {
        throw AppError.unauthorized('SESSION_REVOKED', 'Session has been revoked.');
      }

      if (activeSession.expiresAt.getTime() <= now.getTime()) {
        throw AppError.unauthorized('SESSION_EXPIRED', 'Session has expired.');
      }

      if (isSessionIdle(activeSession, now)) {
        await repo.revokeSession(activeSession.businessId, activeSession.id, 'IDLE_TIMEOUT', now);
        throw AppError.unauthorized('SESSION_EXPIRED', 'Session timed out due to inactivity.');
      }

      const [business, user] = await Promise.all([
        repo.findBusinessById(activeSession.businessId),
        repo.findStaffUserById(activeSession.businessId, activeSession.staffUserId),
      ]);

      if (!business || business.status !== 'ACTIVE') {
        await repo.revokeSession(
          activeSession.businessId,
          activeSession.id,
          'ACCOUNT_DEACTIVATED',
          now,
        );
        throw AppError.forbidden('BUSINESS_SUSPENDED', 'This business account is suspended.');
      }

      if (!user || user.status !== 'ACTIVE') {
        await repo.revokeSession(
          activeSession.businessId,
          activeSession.id,
          'ACCOUNT_DEACTIVATED',
          now,
        );
        throw AppError.forbidden('ACCOUNT_INACTIVE', 'Your staff account is inactive.');
      }

      const role = await repo.findRoleById(business.id, user.roleId);
      if (!role) {
        throw AppError.forbidden('ROLE_NOT_FOUND', 'Assigned role could not be resolved.');
      }

      const newRefreshToken = generateOpaqueToken(48);
      const newCsrfToken = generateOpaqueToken(32);
      const graceUntil = new Date(now.getTime() + REFRESH_GRACE_WINDOW_MS);

      await repo.rotateSessionToken(
        activeSession.businessId,
        activeSession.id,
        hashToken(newRefreshToken),
        incomingHash,
        graceUntil,
        now,
      );

      const remainingMs = Math.max(0, activeSession.expiresAt.getTime() - now.getTime());
      const bundle = buildAuthBundle(user, business, role, activeSession.id);

      return {
        ...bundle,
        refreshToken: newRefreshToken,
        csrfToken: newCsrfToken,
        cookieMaxAgeMs: remainingMs,
      };
    },

    async logout(
      rawRefreshToken: string | undefined,
      auth: AuthContext | undefined,
      meta: RequestMeta,
    ): Promise<void> {
      const now = clock();
      let session: SessionRecord | null = null;

      if (auth) {
        session = await repo.findSessionById(auth.businessId, auth.sessionId);
      } else if (rawRefreshToken) {
        session = await repo.findSessionByRefreshHash(hashToken(rawRefreshToken));
      }

      if (!session || session.revokedAt) {
        return;
      }

      await repo.revokeSession(session.businessId, session.id, 'USER_LOGOUT', now);
      await repo.writeAuditLog({
        businessId: session.businessId,
        staffUserId: session.staffUserId,
        category: 'AUTH',
        action: 'STAFF_LOGOUT',
        entityType: 'Session',
        entityId: session.id,
        details: `Signed out from ${session.deviceLabel}.`,
        ipAddress: meta.ipAddress,
      });
    },

    async getMe(auth: AuthContext) {
      const user = await repo.findStaffUserById(auth.businessId, auth.userId);
      if (!user) {
        throw AppError.unauthorized(
          'SESSION_EXPIRED',
          'Authenticated session could not be loaded.',
        );
      }

      const [business, role, session] = await Promise.all([
        repo.findBusinessById(auth.businessId),
        repo.findRoleById(auth.businessId, user.roleId),
        repo.findSessionById(auth.businessId, auth.sessionId),
      ]);

      if (!business || !role || !session) {
        throw AppError.unauthorized(
          'SESSION_EXPIRED',
          'Authenticated session could not be loaded.',
        );
      }

      return {
        user: toSafeUser(user),
        business,
        role: { key: role.key, name: role.name },
        permissions: auth.permissions,
        session: toSafeSession(session, auth.sessionId),
      };
    },

    async forgotPassword(
      input: ForgotPasswordInput,
      meta: RequestMeta,
    ): Promise<{ message: string }> {
      const now = clock();
      const { user, ambiguous } = await resolveIdentifier(
        input.identifier,
        input.businessCode,
        false,
      );

      // Always return identical success message to prevent account enumeration.
      if (ambiguous || !user || user.status !== 'ACTIVE' || !user.email) {
        return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
      }

      const business = await repo.findBusinessById(user.businessId);
      if (!business || business.status !== 'ACTIVE') {
        return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
      }

      await repo.invalidateUnusedResetTokens(business.id, user.id, now);

      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(now.getTime() + env.RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);

      await repo.createResetToken({
        businessId: business.id,
        staffUserId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt,
        requestedIp: meta.ipAddress,
      });

      const resetUrl = `${env.CLIENT_ORIGIN.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;

      await mailer.sendMail({
        to: user.email,
        subject: 'BillMate Password Reset Request',
        text: [
          `Hello ${user.fullName},`,
          '',
          `We received a request to reset your BillMate password for ${business.name}.`,
          `Use the link below within ${env.RESET_TOKEN_EXPIRY_MINUTES} minutes:`,
          resetUrl,
          '',
          'If you did not request this reset, you can safely ignore this message.',
        ].join('\n'),
      });

      await repo.writeAuditLog({
        businessId: business.id,
        staffUserId: user.id,
        category: 'AUTH',
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'StaffUser',
        entityId: user.id,
        details: `Password reset requested for @${user.username}.`,
        ipAddress: meta.ipAddress,
      });

      return { message: GENERIC_FORGOT_PASSWORD_MESSAGE };
    },

    async resetPassword(
      input: ResetPasswordInput,
      meta: RequestMeta,
    ): Promise<{ message: string }> {
      const now = clock();
      const tokenHash = hashToken(input.token);
      const consumed = await repo.consumeResetToken(tokenHash, now);

      if (!consumed) {
        throw AppError.badRequest(
          'INVALID_OR_EXPIRED_TOKEN',
          'Password reset token is invalid, expired, or has already been used.',
        );
      }

      const [business, user] = await Promise.all([
        repo.findBusinessById(consumed.businessId),
        repo.findStaffUserById(consumed.businessId, consumed.staffUserId),
      ]);

      if (!business || business.status !== 'ACTIVE' || !user || user.status !== 'ACTIVE') {
        throw AppError.badRequest(
          'INVALID_OR_EXPIRED_TOKEN',
          'Password reset token is invalid or account is inactive.',
        );
      }

      const passwordHash = await hashPassword(input.newPassword);
      await repo.updatePassword(business.id, user.id, passwordHash, now);
      await repo.revokeAllUserSessions(business.id, user.id, 'PASSWORD_RESET', now);
      await repo.invalidateUnusedResetTokens(business.id, user.id, now);

      await repo.writeAuditLog({
        businessId: business.id,
        staffUserId: user.id,
        category: 'AUTH',
        action: 'PASSWORD_RESET',
        entityType: 'StaffUser',
        entityId: user.id,
        details: `Password reset completed for @${user.username}; all active sessions revoked.`,
        ipAddress: meta.ipAddress,
      });

      return { message: 'Password updated successfully. You may now sign in.' };
    },

    async changePassword(
      auth: AuthContext,
      input: ChangePasswordInput,
      meta: RequestMeta,
    ): Promise<{
      message: string;
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      cookieMaxAgeMs: number;
    }> {
      const now = clock();
      const user = await repo.findStaffUserById(auth.businessId, auth.userId, true);
      if (!user || !user.passwordHash || user.status !== 'ACTIVE') {
        throw AppError.unauthorized('ACCOUNT_INACTIVE', 'Staff account is not active.');
      }

      const currentValid = await verifyPassword(user.passwordHash, input.currentPassword);
      if (!currentValid) {
        throw AppError.unauthorized('INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
      }

      const session = await repo.findSessionById(auth.businessId, auth.sessionId, true);
      if (!session || session.revokedAt) {
        throw AppError.unauthorized('SESSION_REVOKED', 'Current session is no longer valid.');
      }

      const newHash = await hashPassword(input.newPassword);
      await repo.updatePassword(auth.businessId, user.id, newHash, now);
      const revokedCount = await repo.revokeAllUserSessions(
        auth.businessId,
        user.id,
        'PASSWORD_CHANGED',
        now,
        session.id,
      );

      // Rotate current session token and issue a fresh JWT so the caller stays signed in cleanly.
      const newRefreshToken = generateOpaqueToken(48);
      const newCsrfToken = generateOpaqueToken(32);
      await repo.rotateSessionToken(
        auth.businessId,
        session.id,
        hashToken(newRefreshToken),
        session.refreshTokenHash ?? '',
        new Date(now.getTime()),
        now,
      );

      const accessToken = signAccessToken({
        sub: user.id,
        bid: auth.businessId,
        sid: session.id,
        role: auth.roleKey,
      });

      await repo.writeAuditLog({
        businessId: auth.businessId,
        staffUserId: user.id,
        category: 'AUTH',
        action: 'PASSWORD_CHANGED',
        entityType: 'StaffUser',
        entityId: user.id,
        details: `Password updated for @${user.username}; ${revokedCount} other session(s) revoked.`,
        metadata: { revokedOtherSessions: revokedCount },
        ipAddress: meta.ipAddress,
      });

      const remainingMs = Math.max(0, session.expiresAt.getTime() - now.getTime());

      return {
        message: 'Your password has been changed successfully.',
        accessToken,
        refreshToken: newRefreshToken,
        csrfToken: newCsrfToken,
        cookieMaxAgeMs: remainingMs,
      };
    },

    async listSessions(auth: AuthContext) {
      const sessions = await repo.listActiveSessions(auth.businessId, auth.userId, clock());
      return sessions.map((session) => toSafeSession(session, auth.sessionId));
    },

    async revokeSession(
      auth: AuthContext,
      targetSessionId: string,
      meta: RequestMeta,
    ): Promise<{ message: string }> {
      const now = clock();
      const target = await repo.findSessionById(auth.businessId, targetSessionId);

      // Always return 404 when not found within the caller's businessId.
      if (!target) {
        throw AppError.notFound('SESSION_NOT_FOUND', 'Session not found.');
      }

      const isSelf = target.staffUserId === auth.userId;
      const isAdmin = hasPermission(auth.permissions, 'admin:staff_settings');

      if (!isSelf && !isAdmin) {
        throw AppError.forbidden(
          'PERMISSION_DENIED',
          'You do not have permission to revoke another staff member session.',
        );
      }

      if (!target.revokedAt) {
        await repo.revokeSession(
          auth.businessId,
          target.id,
          isSelf ? 'USER_LOGOUT' : 'ADMIN_REVOKED',
          now,
        );
        await repo.writeAuditLog({
          businessId: auth.businessId,
          staffUserId: auth.userId,
          category: 'AUTH',
          action: 'SESSION_REVOKED',
          entityType: 'Session',
          entityId: target.id,
          details: isSelf
            ? `Revoked own session (${target.deviceLabel}).`
            : `Administrator revoked session (${target.deviceLabel}).`,
          metadata: { targetUserId: target.staffUserId, selfRevoke: isSelf },
          ipAddress: meta.ipAddress,
        });
      }

      return { message: 'Session revoked.' };
    },
  };
};

export type AuthService = ReturnType<typeof createAuthService>;

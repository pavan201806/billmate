import { Types } from 'mongoose';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../src/services/audit.service';
import type {
  AuthRepository,
  BusinessRecord,
  PasswordResetTokenRecord,
  RoleRecord,
  SessionRecord,
  StaffUserRecord,
} from '../../src/modules/auth/auth.repository';

export class InMemoryAuthRepository implements AuthRepository {
  public businesses = new Map<string, BusinessRecord>();
  public roles = new Map<string, RoleRecord>();
  public users = new Map<string, StaffUserRecord>();
  public sessions = new Map<string, SessionRecord>();
  public resetTokens = new Map<string, PasswordResetTokenRecord>();
  public auditLogs: AuditEntryInput[] = [];

  seedBusiness(data: Omit<BusinessRecord, 'id'> & { id?: string }): BusinessRecord {
    const record: BusinessRecord = { id: data.id ?? new Types.ObjectId().toString(), ...data };
    this.businesses.set(record.id, record);
    return record;
  }

  seedRole(data: Omit<RoleRecord, 'id'> & { id?: string }): RoleRecord {
    const record: RoleRecord = { id: data.id ?? new Types.ObjectId().toString(), ...data };
    this.roles.set(record.id, record);
    return record;
  }

  seedUser(data: Omit<StaffUserRecord, 'id'> & { id?: string }): StaffUserRecord {
    const record: StaffUserRecord = {
      id: data.id ?? new Types.ObjectId().toString(),
      ...data,
      username: data.username.toLowerCase(),
      email: data.email?.toLowerCase(),
    };
    this.users.set(record.id, record);
    return record;
  }

  async findBusinessById(businessId: string) {
    return this.businesses.get(businessId) ?? null;
  }

  async findBusinessByCode(code: string) {
    const upper = code.toUpperCase();
    for (const b of this.businesses.values()) {
      if (b.code === upper) return b;
    }
    return null;
  }

  async findRoleById(businessId: string, roleId: string) {
    const role = this.roles.get(roleId);
    return role && role.businessId === businessId ? role : null;
  }

  async findStaffUserById(businessId: string, userId: string, includePassword = false) {
    const user = this.users.get(userId);
    if (!user || user.businessId !== businessId) return null;
    if (includePassword) return { ...user };
    const copy = { ...user };
    delete copy.passwordHash;
    return copy;
  }

  async findStaffUserByEmail(email: string, includePassword = false) {
    const lower = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === lower) {
        if (includePassword) return { ...user };
        const copy = { ...user };
        delete copy.passwordHash;
        return copy;
      }
    }
    return null;
  }

  async findStaffUsersByUsername(username: string, businessId?: string, includePassword = false) {
    const lower = username.toLowerCase();
    const matches: StaffUserRecord[] = [];
    for (const user of this.users.values()) {
      if (user.username === lower && (!businessId || user.businessId === businessId)) {
        if (includePassword) {
          matches.push({ ...user });
        } else {
          const copy = { ...user };
          delete copy.passwordHash;
          matches.push(copy);
        }
      }
    }
    return matches;
  }

  async updateLoginSuccess(businessId: string, userId: string, loginAt: Date) {
    const user = this.users.get(userId);
    if (!user || user.businessId !== businessId) return;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.lastLoginAt = loginAt;
  }

  async recordLoginFailure(
    businessId: string,
    userId: string,
    failedAttempts: number,
    lockedUntil: Date | null,
  ) {
    const user = this.users.get(userId);
    if (!user || user.businessId !== businessId) return;
    user.failedLoginAttempts = failedAttempts;
    user.lockedUntil = lockedUntil;
  }

  async updatePassword(businessId: string, userId: string, passwordHash: string, changedAt: Date) {
    const user = this.users.get(userId);
    if (!user || user.businessId !== businessId) return;
    user.passwordHash = passwordHash;
    user.passwordChangedAt = changedAt;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
  }

  async createSession(
    data: Omit<
      SessionRecord,
      | 'id'
      | 'revokedAt'
      | 'revokeReason'
      | 'createdAt'
      | 'previousTokenHash'
      | 'previousTokenGraceUntil'
    >,
  ) {
    const session: SessionRecord = {
      id: new Types.ObjectId().toString(),
      ...data,
      previousTokenHash: null,
      previousTokenGraceUntil: null,
      revokedAt: null,
      revokeReason: null,
      createdAt: new Date(data.lastActiveAt),
    };
    this.sessions.set(session.id, session);
    return { ...session };
  }

  async findSessionById(businessId: string, sessionId: string, includeHashes = false) {
    const session = this.sessions.get(sessionId);
    if (!session || session.businessId !== businessId) return null;
    if (includeHashes) return { ...session };
    const copy = { ...session };
    delete copy.refreshTokenHash;
    delete copy.previousTokenHash;
    return copy;
  }

  async findSessionByRefreshHash(tokenHash: string) {
    for (const session of this.sessions.values()) {
      if (session.refreshTokenHash === tokenHash) return { ...session };
    }
    return null;
  }

  async findSessionByPreviousHash(tokenHash: string) {
    for (const session of this.sessions.values()) {
      if (session.previousTokenHash === tokenHash) return { ...session };
    }
    return null;
  }

  async rotateSessionToken(
    businessId: string,
    sessionId: string,
    newTokenHash: string,
    oldTokenHash: string,
    graceUntil: Date,
    lastActiveAt: Date,
  ) {
    const session = this.sessions.get(sessionId);
    if (!session || session.businessId !== businessId) return;
    session.refreshTokenHash = newTokenHash;
    session.previousTokenHash = oldTokenHash;
    session.previousTokenGraceUntil = graceUntil;
    session.lastActiveAt = lastActiveAt;
  }

  async touchSessionActivity(businessId: string, sessionId: string, lastActiveAt: Date) {
    const session = this.sessions.get(sessionId);
    if (!session || session.businessId !== businessId) return;
    session.lastActiveAt = lastActiveAt;
  }

  async revokeSession(
    businessId: string,
    sessionId: string,
    reason: SessionRecord['revokeReason'],
    revokedAt: Date,
  ) {
    const session = this.sessions.get(sessionId);
    if (!session || session.businessId !== businessId || session.revokedAt) return false;
    session.revokedAt = revokedAt;
    session.revokeReason = reason;
    return true;
  }

  async revokeAllUserSessions(
    businessId: string,
    userId: string,
    reason: SessionRecord['revokeReason'],
    revokedAt: Date,
    exceptSessionId?: string,
  ) {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (
        session.businessId === businessId &&
        session.staffUserId === userId &&
        !session.revokedAt &&
        session.id !== exceptSessionId
      ) {
        session.revokedAt = revokedAt;
        session.revokeReason = reason;
        count += 1;
      }
    }
    return count;
  }

  async listActiveSessions(businessId: string, userId: string, now: Date) {
    return Array.from(this.sessions.values())
      .filter(
        (s) =>
          s.businessId === businessId &&
          s.staffUserId === userId &&
          !s.revokedAt &&
          s.expiresAt.getTime() > now.getTime(),
      )
      .sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime())
      .map((s) => {
        const copy = { ...s };
        delete copy.refreshTokenHash;
        delete copy.previousTokenHash;
        return copy;
      });
  }

  async invalidateUnusedResetTokens(businessId: string, userId: string, usedAt: Date) {
    for (const token of this.resetTokens.values()) {
      if (token.businessId === businessId && token.staffUserId === userId && !token.usedAt) {
        token.usedAt = usedAt;
      }
    }
  }

  async createResetToken(data: Omit<PasswordResetTokenRecord, 'id' | 'usedAt'>) {
    const record: PasswordResetTokenRecord = {
      id: new Types.ObjectId().toString(),
      ...data,
      usedAt: null,
    };
    this.resetTokens.set(record.id, record);
    return { ...record };
  }

  async consumeResetToken(tokenHash: string, now: Date) {
    for (const token of this.resetTokens.values()) {
      if (
        token.tokenHash === tokenHash &&
        !token.usedAt &&
        token.expiresAt.getTime() > now.getTime()
      ) {
        token.usedAt = now;
        return { ...token };
      }
    }
    return null;
  }

  async writeAuditLog(entry: AuditEntryInput) {
    this.auditLogs.push({
      ...entry,
      metadata: sanitizeAuditMetadata(entry.metadata),
    });
  }
}

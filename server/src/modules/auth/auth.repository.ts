import mongoose, { Types } from 'mongoose';
import {
  AuditLog,
  Business,
  PasswordResetToken,
  Role,
  Session,
  StaffUser,
  type IBusiness,
  type IPasswordResetToken,
  type IRole,
  type ISession,
  type IStaffUser,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import type {
  BusinessStatus,
  PermissionCode,
  RoleKey,
  SessionRevokeReason,
  StaffStatus,
} from '../../types/auth';

export interface BusinessRecord {
  id: string;
  name: string;
  code: string;
  status: BusinessStatus;
  phone?: string;
  legalName?: string;
  gstin?: string;
  address?: string;
  printerPaperWidth?: '58mm' | '80mm' | 'A4';
}

export interface RoleRecord {
  id: string;
  businessId: string;
  key: RoleKey;
  name: string;
  defaultPermissions: PermissionCode[];
}

export interface StaffUserRecord {
  id: string;
  businessId: string;
  roleId: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  passwordHash?: string;
  grantedPermissions: PermissionCode[];
  revokedPermissions: PermissionCode[];
  status: StaffStatus;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
}

export interface SessionRecord {
  id: string;
  businessId: string;
  staffUserId: string;
  refreshTokenHash?: string;
  previousTokenHash?: string | null;
  previousTokenGraceUntil: Date | null;
  deviceLabel: string;
  userAgent: string;
  ipAddress: string;
  rememberTerminal: boolean;
  lastActiveAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokeReason: SessionRevokeReason | null;
  createdAt: Date;
}

export interface PasswordResetTokenRecord {
  id: string;
  businessId: string;
  staffUserId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  requestedIp: string;
}

export interface CreateSessionData {
  businessId: string;
  staffUserId: string;
  refreshTokenHash: string;
  deviceLabel: string;
  userAgent: string;
  ipAddress: string;
  rememberTerminal: boolean;
  lastActiveAt: Date;
  expiresAt: Date;
}

export interface AuthRepository {
  findBusinessById(businessId: string): Promise<BusinessRecord | null>;
  findBusinessByCode(code: string): Promise<BusinessRecord | null>;
  findRoleById(businessId: string, roleId: string): Promise<RoleRecord | null>;
  findStaffUserById(
    businessId: string,
    userId: string,
    includePassword?: boolean,
  ): Promise<StaffUserRecord | null>;
  findStaffUserByEmail(email: string, includePassword?: boolean): Promise<StaffUserRecord | null>;
  findStaffUsersByUsername(
    username: string,
    businessId?: string,
    includePassword?: boolean,
  ): Promise<StaffUserRecord[]>;
  updateLoginSuccess(businessId: string, userId: string, loginAt: Date): Promise<void>;
  recordLoginFailure(
    businessId: string,
    userId: string,
    failedAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void>;
  updatePassword(
    businessId: string,
    userId: string,
    passwordHash: string,
    changedAt: Date,
  ): Promise<void>;
  createSession(data: CreateSessionData): Promise<SessionRecord>;
  findSessionById(
    businessId: string,
    sessionId: string,
    includeHashes?: boolean,
  ): Promise<SessionRecord | null>;
  findSessionByRefreshHash(tokenHash: string): Promise<SessionRecord | null>;
  findSessionByPreviousHash(tokenHash: string): Promise<SessionRecord | null>;
  rotateSessionToken(
    businessId: string,
    sessionId: string,
    newTokenHash: string,
    oldTokenHash: string,
    graceUntil: Date,
    lastActiveAt: Date,
  ): Promise<void>;
  touchSessionActivity(businessId: string, sessionId: string, lastActiveAt: Date): Promise<void>;
  revokeSession(
    businessId: string,
    sessionId: string,
    reason: SessionRevokeReason,
    revokedAt: Date,
  ): Promise<boolean>;
  revokeAllUserSessions(
    businessId: string,
    userId: string,
    reason: SessionRevokeReason,
    revokedAt: Date,
    exceptSessionId?: string,
  ): Promise<number>;
  listActiveSessions(businessId: string, userId: string, now: Date): Promise<SessionRecord[]>;
  invalidateUnusedResetTokens(businessId: string, userId: string, usedAt: Date): Promise<void>;
  createResetToken(data: {
    businessId: string;
    staffUserId: string;
    tokenHash: string;
    expiresAt: Date;
    requestedIp: string;
  }): Promise<PasswordResetTokenRecord>;
  consumeResetToken(tokenHash: string, now: Date): Promise<PasswordResetTokenRecord | null>;
  writeAuditLog(entry: AuditEntryInput): Promise<void>;
}

const mapBusiness = (doc: IBusiness): BusinessRecord => ({
  id: doc._id.toString(),
  name: doc.name,
  code: doc.code,
  status: doc.status,
  ...(doc.phone ? { phone: doc.phone } : {}),
  ...(doc.settings?.legalName ? { legalName: doc.settings.legalName } : {}),
  ...(doc.settings?.gstin ? { gstin: doc.settings.gstin } : {}),
  ...(doc.settings?.address ? { address: doc.settings.address } : {}),
  ...(doc.settings?.printerPaperWidth ? { printerPaperWidth: doc.settings.printerPaperWidth } : {}),
});

const mapRole = (doc: IRole): RoleRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  key: doc.key,
  name: doc.name,
  defaultPermissions: doc.defaultPermissions,
});

const mapUser = (doc: IStaffUser, includePassword = false): StaffUserRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  roleId: doc.roleId.toString(),
  fullName: doc.fullName,
  username: doc.username,
  email: doc.email,
  phone: doc.phone,
  ...(includePassword ? { passwordHash: doc.passwordHash } : {}),
  grantedPermissions: doc.grantedPermissions,
  revokedPermissions: doc.revokedPermissions,
  status: doc.status,
  failedLoginAttempts: doc.failedLoginAttempts,
  lockedUntil: doc.lockedUntil,
  lastLoginAt: doc.lastLoginAt,
  passwordChangedAt: doc.passwordChangedAt,
});

const mapSession = (doc: ISession, includeHashes = false): SessionRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  staffUserId: doc.staffUserId.toString(),
  ...(includeHashes
    ? { refreshTokenHash: doc.refreshTokenHash, previousTokenHash: doc.previousTokenHash }
    : {}),
  previousTokenGraceUntil: doc.previousTokenGraceUntil,
  deviceLabel: doc.deviceLabel,
  userAgent: doc.userAgent,
  ipAddress: doc.ipAddress,
  rememberTerminal: doc.rememberTerminal,
  lastActiveAt: doc.lastActiveAt,
  expiresAt: doc.expiresAt,
  revokedAt: doc.revokedAt,
  revokeReason: doc.revokeReason,
  createdAt: doc.createdAt,
});

const mapResetToken = (doc: IPasswordResetToken): PasswordResetTokenRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  staffUserId: doc.staffUserId.toString(),
  tokenHash: doc.tokenHash,
  expiresAt: doc.expiresAt,
  usedAt: doc.usedAt,
  requestedIp: doc.requestedIp,
});

const toObjectId = (id: string): Types.ObjectId | null => {
  if (!mongoose.isValidObjectId(id)) return null;
  return new Types.ObjectId(id);
};

export const mongooseAuthRepository: AuthRepository = {
  async findBusinessById(businessId) {
    const oid = toObjectId(businessId);
    if (!oid) return null;
    const doc = await Business.findById(oid);
    return doc ? mapBusiness(doc) : null;
  },

  async findBusinessByCode(code) {
    const doc = await Business.findOne({ code: code.toUpperCase() });
    return doc ? mapBusiness(doc) : null;
  },

  async findRoleById(businessId, roleId) {
    const bid = toObjectId(businessId);
    const rid = toObjectId(roleId);
    if (!bid || !rid) return null;
    const doc = await Role.findOne({ _id: rid, businessId: bid });
    return doc ? mapRole(doc) : null;
  },

  async findStaffUserById(businessId, userId, includePassword = false) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return null;
    const query = StaffUser.findOne({ _id: uid, businessId: bid });
    if (includePassword) query.select('+passwordHash');
    const doc = await query;
    return doc ? mapUser(doc, includePassword) : null;
  },

  async findStaffUserByEmail(email, includePassword = false) {
    const query = StaffUser.findOne({ email: email.toLowerCase() });
    if (includePassword) query.select('+passwordHash');
    const doc = await query;
    return doc ? mapUser(doc, includePassword) : null;
  },

  async findStaffUsersByUsername(username, businessId, includePassword = false) {
    const filter: Record<string, unknown> = { username: username.toLowerCase() };
    if (businessId) {
      const bid = toObjectId(businessId);
      if (!bid) return [];
      filter.businessId = bid;
    }
    const query = StaffUser.find(filter).limit(2);
    if (includePassword) query.select('+passwordHash');
    const docs = await query;
    return docs.map((doc) => mapUser(doc, includePassword));
  },

  async updateLoginSuccess(businessId, userId, loginAt) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return;
    await StaffUser.updateOne(
      { _id: uid, businessId: bid },
      { $set: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: loginAt } },
    );
  },

  async recordLoginFailure(businessId, userId, failedAttempts, lockedUntil) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return;
    await StaffUser.updateOne(
      { _id: uid, businessId: bid },
      { $set: { failedLoginAttempts: failedAttempts, lockedUntil } },
    );
  },

  async updatePassword(businessId, userId, passwordHash, changedAt) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return;
    await StaffUser.updateOne(
      { _id: uid, businessId: bid },
      {
        $set: {
          passwordHash,
          passwordChangedAt: changedAt,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      },
    );
  },

  async createSession(data) {
    const doc = await Session.create({
      businessId: new Types.ObjectId(data.businessId),
      staffUserId: new Types.ObjectId(data.staffUserId),
      refreshTokenHash: data.refreshTokenHash,
      deviceLabel: data.deviceLabel,
      userAgent: data.userAgent,
      ipAddress: data.ipAddress,
      rememberTerminal: data.rememberTerminal,
      lastActiveAt: data.lastActiveAt,
      expiresAt: data.expiresAt,
    });
    return mapSession(doc, true);
  },

  async findSessionById(businessId, sessionId, includeHashes = false) {
    const bid = toObjectId(businessId);
    const sid = toObjectId(sessionId);
    if (!bid || !sid) return null;
    const query = Session.findOne({ _id: sid, businessId: bid });
    if (includeHashes) query.select('+refreshTokenHash +previousTokenHash');
    const doc = await query;
    return doc ? mapSession(doc, includeHashes) : null;
  },

  async findSessionByRefreshHash(tokenHash) {
    const doc = await Session.findOne({ refreshTokenHash: tokenHash }).select(
      '+refreshTokenHash +previousTokenHash',
    );
    return doc ? mapSession(doc, true) : null;
  },

  async findSessionByPreviousHash(tokenHash) {
    const doc = await Session.findOne({ previousTokenHash: tokenHash }).select(
      '+refreshTokenHash +previousTokenHash',
    );
    return doc ? mapSession(doc, true) : null;
  },

  async rotateSessionToken(
    businessId,
    sessionId,
    newTokenHash,
    oldTokenHash,
    graceUntil,
    lastActiveAt,
  ) {
    const bid = toObjectId(businessId);
    const sid = toObjectId(sessionId);
    if (!bid || !sid) return;
    await Session.updateOne(
      { _id: sid, businessId: bid },
      {
        $set: {
          refreshTokenHash: newTokenHash,
          previousTokenHash: oldTokenHash,
          previousTokenGraceUntil: graceUntil,
          lastActiveAt,
        },
      },
    );
  },

  async touchSessionActivity(businessId, sessionId, lastActiveAt) {
    const bid = toObjectId(businessId);
    const sid = toObjectId(sessionId);
    if (!bid || !sid) return;
    await Session.updateOne({ _id: sid, businessId: bid }, { $set: { lastActiveAt } });
  },

  async revokeSession(businessId, sessionId, reason, revokedAt) {
    const bid = toObjectId(businessId);
    const sid = toObjectId(sessionId);
    if (!bid || !sid) return false;
    const result = await Session.updateOne(
      { _id: sid, businessId: bid, revokedAt: null },
      { $set: { revokedAt, revokeReason: reason } },
    );
    return result.matchedCount > 0;
  },

  async revokeAllUserSessions(businessId, userId, reason, revokedAt, exceptSessionId) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return 0;
    const filter: Record<string, unknown> = {
      businessId: bid,
      staffUserId: uid,
      revokedAt: null,
    };
    if (exceptSessionId) {
      const exceptOid = toObjectId(exceptSessionId);
      if (exceptOid) filter._id = { $ne: exceptOid };
    }
    const result = await Session.updateMany(filter, {
      $set: { revokedAt, revokeReason: reason },
    });
    return result.modifiedCount;
  },

  async listActiveSessions(businessId, userId, now) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return [];
    const docs = await Session.find({
      businessId: bid,
      staffUserId: uid,
      revokedAt: null,
      expiresAt: { $gt: now },
    }).sort({ lastActiveAt: -1 });
    return docs.map((doc) => mapSession(doc, false));
  },

  async invalidateUnusedResetTokens(businessId, userId, usedAt) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(userId);
    if (!bid || !uid) return;
    await PasswordResetToken.updateMany(
      { businessId: bid, staffUserId: uid, usedAt: null },
      { $set: { usedAt } },
    );
  },

  async createResetToken(data) {
    const doc = await PasswordResetToken.create({
      businessId: new Types.ObjectId(data.businessId),
      staffUserId: new Types.ObjectId(data.staffUserId),
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
      requestedIp: data.requestedIp,
    });
    return mapResetToken(doc);
  },

  async consumeResetToken(tokenHash, now) {
    const doc = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      { new: true },
    ).select('+tokenHash');
    return doc ? mapResetToken(doc) : null;
  },

  async writeAuditLog(entry) {
    const bid = toObjectId(entry.businessId);
    if (!bid) return;
    const uid = entry.staffUserId ? toObjectId(entry.staffUserId) : null;
    await AuditLog.create({
      businessId: bid,
      staffUserId: uid,
      category: entry.category,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      details: entry.details,
      metadata: sanitizeAuditMetadata(entry.metadata),
      ipAddress: (entry.ipAddress ?? '').slice(0, 64),
    });
  },
};

import mongoose, { type Document, Schema, Types } from 'mongoose';
import type { SessionRevokeReason } from '../types/auth';

const REVOKE_REASONS: readonly SessionRevokeReason[] = [
  'USER_LOGOUT',
  'IDLE_TIMEOUT',
  'ADMIN_REVOKED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'ACCOUNT_DEACTIVATED',
  'TOKEN_REUSE',
];

export interface ISession extends Document {
  businessId: Types.ObjectId;
  staffUserId: Types.ObjectId;
  refreshTokenHash: string;
  previousTokenHash: string | null;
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
  updatedAt: Date;
}

const stripTokenHashes = (_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> => {
  delete ret.refreshTokenHash;
  delete ret.previousTokenHash;
  return ret;
};

const sessionSchema = new Schema<ISession>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
      index: true,
    },
    staffUserId: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      required: true,
      immutable: true,
    },
    refreshTokenHash: { type: String, required: true, unique: true, select: false },
    previousTokenHash: { type: String, default: null, select: false },
    previousTokenGraceUntil: { type: Date, default: null },
    deviceLabel: { type: String, required: true, trim: true, maxlength: 120 },
    userAgent: { type: String, default: '', maxlength: 512 },
    ipAddress: { type: String, default: '', maxlength: 64 },
    rememberTerminal: { type: Boolean, default: false },
    lastActiveAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokeReason: { type: String, enum: REVOKE_REASONS, default: null },
  },
  {
    timestamps: true,
    collection: 'sessions',
    toJSON: { transform: stripTokenHashes },
    toObject: { transform: stripTokenHashes },
  },
);

sessionSchema.index({ businessId: 1, staffUserId: 1, revokedAt: 1 });
// Retain expired sessions for 7 days for security/audit review, then clean up automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 604800 });

export const Session =
  (mongoose.models.Session as mongoose.Model<ISession> | undefined) ??
  mongoose.model<ISession>('Session', sessionSchema);

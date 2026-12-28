import mongoose, { type Document, Schema, Types } from 'mongoose';
import { ALL_PERMISSIONS } from '../modules/auth/auth.constants';
import type { PermissionCode, StaffStatus } from '../types/auth';

export interface IStaffUser extends Document {
  businessId: Types.ObjectId;
  roleId: Types.ObjectId;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  passwordHash: string;
  grantedPermissions: PermissionCode[];
  revokedPermissions: PermissionCode[];
  status: StaffStatus;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const stripSensitiveFields = (
  _doc: unknown,
  ret: Record<string, unknown>,
): Record<string, unknown> => {
  delete ret.passwordHash;
  return ret;
};

const staffUserSchema = new Schema<IStaffUser>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
      index: true,
    },
    roleId: {
      type: Schema.Types.ObjectId,
      ref: 'Role',
      required: true,
    },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    username: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9._-]{3,32}$/,
    },
    email: { type: String, lowercase: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    passwordHash: { type: String, required: true, select: false },
    grantedPermissions: {
      type: [{ type: String, enum: ALL_PERMISSIONS }],
      default: [],
    },
    revokedPermissions: {
      type: [{ type: String, enum: ALL_PERMISSIONS }],
      default: [],
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
    },
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'staff_users',
    toJSON: { transform: stripSensitiveFields },
    toObject: { transform: stripSensitiveFields },
  },
);

// Username uniqueness is strictly scoped per business, never globally.
staffUserSchema.index({ businessId: 1, username: 1 }, { unique: true });

// Email, when provided, is globally unique to allow unambiguous email-based login.
staffUserSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
);

staffUserSchema.index({ businessId: 1, status: 1 });

export const StaffUser =
  (mongoose.models.StaffUser as mongoose.Model<IStaffUser> | undefined) ??
  mongoose.model<IStaffUser>('StaffUser', staffUserSchema);

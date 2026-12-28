import mongoose, { type Document, Schema, Types } from 'mongoose';
import { ALL_PERMISSIONS, ROLE_KEYS } from '../modules/auth/auth.constants';
import type { PermissionCode, RoleKey } from '../types/auth';

export interface IRole extends Document {
  businessId: Types.ObjectId;
  key: RoleKey;
  name: string;
  defaultPermissions: PermissionCode[];
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<IRole>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
      index: true,
    },
    key: {
      type: String,
      enum: ROLE_KEYS,
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    defaultPermissions: {
      type: [{ type: String, enum: ALL_PERMISSIONS }],
      default: [],
    },
    isSystem: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: 'roles',
  },
);

roleSchema.index({ businessId: 1, key: 1 }, { unique: true });

export const Role =
  (mongoose.models.Role as mongoose.Model<IRole> | undefined) ??
  mongoose.model<IRole>('Role', roleSchema);

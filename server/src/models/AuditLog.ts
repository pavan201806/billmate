import mongoose, { type Document, Schema, Types } from 'mongoose';
import type { AuditCategory } from '../types/auth';

const AUDIT_CATEGORIES: readonly AuditCategory[] = [
  'AUTH',
  'STAFF',
  'BILLING',
  'PAYMENT',
  'INVENTORY',
  'SETTINGS',
];

export interface IAuditLog extends Document {
  businessId: Types.ObjectId;
  staffUserId: Types.ObjectId | null;
  category: AuditCategory;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    staffUserId: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
      immutable: true,
    },
    category: {
      type: String,
      enum: AUDIT_CATEGORIES,
      required: true,
      immutable: true,
    },
    action: { type: String, required: true, trim: true, maxlength: 80, immutable: true },
    entityType: { type: String, required: true, trim: true, maxlength: 60, immutable: true },
    entityId: { type: String, default: null, maxlength: 64, immutable: true },
    details: { type: String, required: true, trim: true, maxlength: 500, immutable: true },
    metadata: { type: Schema.Types.Mixed, default: () => ({}), immutable: true },
    ipAddress: { type: String, default: '', maxlength: 64, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'audit_logs',
  },
);

auditLogSchema.index({ businessId: 1, createdAt: -1 });
auditLogSchema.index({ businessId: 1, category: 1, createdAt: -1 });

export const AuditLog =
  (mongoose.models.AuditLog as mongoose.Model<IAuditLog> | undefined) ??
  mongoose.model<IAuditLog>('AuditLog', auditLogSchema);

import mongoose, { type Document, Schema, Types } from 'mongoose';

export const IDEMPOTENCY_STATUSES = ['PROCESSING', 'COMPLETED', 'FAILED'] as const;
export type IdempotencyStatus = (typeof IDEMPOTENCY_STATUSES)[number];

export interface IIdempotencyKey extends Document {
  businessId: Types.ObjectId;
  staffUserId: Types.ObjectId;
  key: string;
  operation: string;
  requestHash: string;
  status: IdempotencyStatus;
  responseStatusCode: number | null;
  responseBody: Record<string, unknown> | null;
  lockToken: string | null;
  lockedAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const idempotencyKeySchema = new Schema<IIdempotencyKey>(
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
      required: true,
      immutable: true,
    },
    key: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
      match: /^[A-Za-z0-9._:-]+$/,
      immutable: true,
    },
    operation: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    requestHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    status: {
      type: String,
      enum: IDEMPOTENCY_STATUSES,
      required: true,
      default: 'PROCESSING',
    },
    responseStatusCode: {
      type: Number,
      default: null,
      min: 100,
      max: 599,
    },
    responseBody: {
      type: Schema.Types.Mixed,
      default: null,
    },
    // Fencing token assigned on each PROCESSING claim/reclaim so a stalled worker cannot
    // overwrite or fail a record that another worker subsequently reclaimed.
    lockToken: {
      type: String,
      default: null,
      maxlength: 64,
    },
    lockedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'idempotency_keys',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.lockToken;
        delete ret.requestHash;
        return ret;
      },
    },
  },
);

// Intentionally business-wide uniqueness scope so retries/duplicate submissions across staff
// accounts or POS terminals within the same business cannot execute the same key twice,
// while different businesses remain completely isolated.
idempotencyKeySchema.index({ businessId: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ businessId: 1, staffUserId: 1, status: 1 });
// Background cleanup only; service logic ALWAYS checks expiresAt and lease expiry explicitly.
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyKey =
  (mongoose.models.IdempotencyKey as mongoose.Model<IIdempotencyKey> | undefined) ??
  mongoose.model<IIdempotencyKey>('IdempotencyKey', idempotencyKeySchema);

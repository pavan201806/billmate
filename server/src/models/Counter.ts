import mongoose, { type Document, Schema, Types } from 'mongoose';

export const COUNTER_KEYS = [
  'INVOICE',
  'PAYMENT',
  'PURCHASE',
  'AUDIT',
  'RETURN',
  'REFUND',
  'CUSTOMER',
  'BEAT',
] as const;

export type CounterKey = (typeof COUNTER_KEYS)[number];

export interface ICounter extends Document {
  businessId: Types.ObjectId;
  key: CounterKey;
  period: string;
  seq: number;
  createdAt: Date;
  updatedAt: Date;
}

const counterSchema = new Schema<ICounter>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    key: {
      type: String,
      enum: COUNTER_KEYS,
      required: true,
      immutable: true,
    },
    period: {
      type: String,
      required: true,
      default: 'GLOBAL',
      immutable: true,
      match: /^(GLOBAL|\d{4}|\d{6})$/,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value),
        message: 'Counter sequence must be a safe integer.',
      },
    },
  },
  {
    timestamps: true,
    collection: 'counters',
  },
);

// Guarantees unique per-business, per-document-type, per-period sequence allocation.
counterSchema.index({ businessId: 1, key: 1, period: 1 }, { unique: true });

export const Counter =
  (mongoose.models.Counter as mongoose.Model<ICounter> | undefined) ??
  mongoose.model<ICounter>('Counter', counterSchema);

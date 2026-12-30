import mongoose, { type Document, Schema, Types } from 'mongoose';

export const CUSTOMER_TYPES = ['RETAIL', 'WHOLESALE'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export interface ICustomer extends Document {
  businessId: Types.ObjectId;
  customerCode: string;
  name: string;
  normalizedName: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  /**
   * Explicit opening receivable balance recorded at customer creation (integer paise).
   * Stored separately from future invoice-derived dues so live `outstandingBalancePaise`
   * is always derived as: `openingBalancePaise + sum(active invoices effectiveBalanceDuePaise)`.
   */
  openingBalancePaise: number;
  beatId: Types.ObjectId | null;
  status: CustomerStatus;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const safeNonNegativeIntValidator = {
  validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
  message: 'Value must be a non-negative safe integer.',
};

const customerSchema = new Schema<ICustomer>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    customerCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z0-9_-]{3,24}$/,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 160,
      default: undefined,
    },
    customerType: {
      type: String,
      enum: CUSTOMER_TYPES,
      required: true,
      default: 'RETAIL',
    },
    address: {
      type: String,
      trim: true,
      maxlength: 250,
      default: undefined,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      match: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
      default: undefined,
    },
    creditLimitPaise: {
      type: Number,
      min: 0,
      validate: safeNonNegativeIntValidator,
      default: undefined,
    },
    openingBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    beatId: {
      type: Schema.Types.ObjectId,
      ref: 'Beat',
      default: null,
    },
    status: {
      type: String,
      enum: CUSTOMER_STATUSES,
      required: true,
      default: 'ACTIVE',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
      immutable: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'customers',
  },
);

// Business-scoped uniqueness on customer code and normalized 10-digit Indian mobile number.
customerSchema.index({ businessId: 1, customerCode: 1 }, { unique: true });
customerSchema.index({ businessId: 1, phone: 1 }, { unique: true });
// Common directory filter and sort indexes scoped by business.
customerSchema.index({ businessId: 1, status: 1, customerType: 1 });
customerSchema.index({ businessId: 1, beatId: 1, status: 1 });
customerSchema.index({ businessId: 1, normalizedName: 1 });

export const Customer =
  (mongoose.models.Customer as mongoose.Model<ICustomer> | undefined) ??
  mongoose.model<ICustomer>('Customer', customerSchema);

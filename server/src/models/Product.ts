import mongoose, { type Document, Schema, Types } from 'mongoose';

export const PRODUCT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export interface IProduct extends Document {
  businessId: Types.ObjectId;
  name: string;
  normalizedName: string;
  sku: string;
  barcode?: string;
  categoryId: Types.ObjectId;
  category: string;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const safeNonNegativeIntValidator = {
  validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
  message: 'Value must be a non-negative safe integer.',
};

const productSchema = new Schema<IProduct>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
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
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 32,
      match: /^[A-Z0-9._-]+$/,
    },
    barcode: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 40,
      default: undefined,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductCategory',
      required: true,
    },
    // Denormalized display name kept synchronized when category is renamed.
    category: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    imageUrl: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
    purchasePricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    sellingPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    taxRatePercent: {
      type: Number,
      required: true,
      min: 0,
      max: 28,
      validate: {
        validator: (value: number) =>
          Number.isFinite(value) &&
          value >= 0 &&
          value <= 28 &&
          /^\d+(\.\d{1,2})?$/.test(String(value)),
        message: 'GST percentage must be between 0 and 28 with at most 2 decimal places.',
      },
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 24,
    },
    availableStock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    lowStockThreshold: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    status: {
      type: String,
      enum: PRODUCT_STATUSES,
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
    collection: 'products',
  },
);

// Business-scoped SKU uniqueness.
productSchema.index({ businessId: 1, sku: 1 }, { unique: true });
// Business-scoped barcode uniqueness only when barcode is a string (empty strings normalized to undefined).
productSchema.index(
  { businessId: 1, barcode: 1 },
  {
    unique: true,
    partialFilterExpression: { barcode: { $type: 'string' } },
  },
);
// Common catalog filter, search, and sort indexes scoped by business.
productSchema.index({ businessId: 1, status: 1, categoryId: 1 });
productSchema.index({ businessId: 1, status: 1, availableStock: 1 });
productSchema.index({ businessId: 1, status: 1, normalizedName: 1 });
productSchema.index({ businessId: 1, status: 1, sellingPricePaise: 1 });

export const Product =
  (mongoose.models.Product as mongoose.Model<IProduct> | undefined) ??
  mongoose.model<IProduct>('Product', productSchema);

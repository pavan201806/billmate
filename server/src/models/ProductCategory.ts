import mongoose, { type Document, Schema, Types } from 'mongoose';

export interface IProductCategory extends Document {
  businessId: Types.ObjectId;
  name: string;
  normalizedName: string;
  slug: string;
  isActive: boolean;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const productCategorySchema = new Schema<IProductCategory>(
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
      maxlength: 60,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 60,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 64,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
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
    collection: 'product_categories',
  },
);

// Prevent duplicate normalized category names and slugs within the same business.
productCategorySchema.index({ businessId: 1, normalizedName: 1 }, { unique: true });
productCategorySchema.index({ businessId: 1, slug: 1 }, { unique: true });
productCategorySchema.index({ businessId: 1, isActive: 1, normalizedName: 1 });

export const ProductCategory =
  (mongoose.models.ProductCategory as mongoose.Model<IProductCategory> | undefined) ??
  mongoose.model<IProductCategory>('ProductCategory', productCategorySchema);

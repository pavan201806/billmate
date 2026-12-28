import mongoose, { type Document, Schema, Types } from 'mongoose';

export interface IStockAdjustment extends Document {
  businessId: Types.ObjectId;
  auditId: Types.ObjectId;
  auditReference: string;
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  unit: string;
  systemQtyBefore: number;
  physicalQuantity: number;
  difference: number;
  systemQtyAfter: number;
  adjustmentDate: string;
  reason?: string;
  appliedBy: Types.ObjectId;
  appliedByName: string;
  createdAt: Date;
}

const stockAdjustmentSchema = new Schema<IStockAdjustment>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'StockAudit', required: true, immutable: true },
    auditReference: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      immutable: true,
    },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
    productName: { type: String, required: true, trim: true, maxlength: 160, immutable: true },
    sku: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 60,
      immutable: true,
    },
    unit: { type: String, required: true, trim: true, maxlength: 40, immutable: true },
    systemQtyBefore: { type: Number, required: true, min: 0, immutable: true },
    physicalQuantity: { type: Number, required: true, min: 0, immutable: true },
    difference: {
      type: Number,
      required: true,
      immutable: true,
      validate: {
        validator: (v: number) => Number.isSafeInteger(v) && v !== 0,
        message: 'Adjustment difference must be a non-zero safe integer.',
      },
    },
    systemQtyAfter: { type: Number, required: true, min: 0, immutable: true },
    adjustmentDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
    reason: { type: String, trim: true, maxlength: 300, immutable: true },
    appliedBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true, immutable: true },
    appliedByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'stock_adjustments',
  },
);

const rejectMutation = function () {
  throw new Error('Stock adjustments are immutable ledger records and cannot be modified.');
};
stockAdjustmentSchema.pre('deleteOne', { document: true, query: false }, rejectMutation);
stockAdjustmentSchema.pre('deleteOne', { document: false, query: true }, rejectMutation);
stockAdjustmentSchema.pre('deleteMany', rejectMutation);
stockAdjustmentSchema.pre('findOneAndDelete', rejectMutation);
stockAdjustmentSchema.pre('updateOne', rejectMutation);
stockAdjustmentSchema.pre('updateMany', rejectMutation);
stockAdjustmentSchema.pre('findOneAndUpdate', rejectMutation);

// Hard DB guarantee against double-adjusting the same product in the same audit.
stockAdjustmentSchema.index({ businessId: 1, auditId: 1, productId: 1 }, { unique: true });
stockAdjustmentSchema.index({ businessId: 1, productId: 1, createdAt: -1 });

export const StockAdjustment =
  (mongoose.models.StockAdjustment as mongoose.Model<IStockAdjustment> | undefined) ??
  mongoose.model<IStockAdjustment>('StockAdjustment', stockAdjustmentSchema);

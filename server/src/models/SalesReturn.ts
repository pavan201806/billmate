import mongoose, { type Document, Schema, Types } from 'mongoose';

export const RETURN_REASONS = [
  'DEFECTIVE_DAMAGED',
  'WRONG_ITEM',
  'QUALITY_ISSUE',
  'CHANGED_MIND',
  'EXPIRED',
  'OTHER',
] as const;
export type ReturnReasonCode = (typeof RETURN_REASONS)[number];

export const RETURN_CONDITIONS = ['GOOD_SEALED', 'OPENED', 'DAMAGED'] as const;
export type ReturnConditionCode = (typeof RETURN_CONDITIONS)[number];

export const REFUND_STATUSES = [
  'NOT_ELIGIBLE',
  'PENDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type RefundStatusCode = (typeof REFUND_STATUSES)[number];

export const RESTOCK_STATUSES = ['RESTOCKED', 'PARTIAL_RESTOCK', 'NO_RESTOCK'] as const;
export type RestockStatusCode = (typeof RESTOCK_STATUSES)[number];

export interface ISalesReturnItemSnapshot {
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  unit: string;
  originalQuantity: number;
  previouslyReturnedQuantity: number;
  returnQuantity: number;
  unitSellingPricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
  condition: ReturnConditionCode;
  restock: boolean;
  restockApplied: boolean;
}

export interface ISalesReturn extends Document {
  businessId: Types.ObjectId;
  returnNumber: string;
  invoiceId: Types.ObjectId;
  invoiceNumber: string;
  invoiceDate: Date;
  customerId: Types.ObjectId | null;
  customerSnapshot: {
    customerCode: string;
    name: string;
    phone: string;
  };
  returnDate: string;
  reason: ReturnReasonCode;
  notes?: string;
  items: ISalesReturnItemSnapshot[];
  totalReturnQuantity: number;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  returnTotalPaise: number;
  outstandingAdjustmentPaise: number;
  refundableCapPaise: number;
  refundedAmountPaise: number;
  returnStatus: 'CONFIRMED';
  refundStatus: RefundStatusCode;
  restockStatus: RestockStatusCode;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
}

const returnItemSchema = new Schema<ISalesReturnItemSnapshot>(
  {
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
    originalQuantity: { type: Number, required: true, min: 1, immutable: true },
    previouslyReturnedQuantity: { type: Number, required: true, min: 0, immutable: true },
    returnQuantity: { type: Number, required: true, min: 1, immutable: true },
    unitSellingPricePaise: { type: Number, required: true, min: 0, immutable: true },
    taxRatePercent: { type: Number, required: true, min: 0, max: 28, immutable: true },
    lineSubtotalPaise: { type: Number, required: true, min: 0, immutable: true },
    lineDiscountPaise: { type: Number, required: true, min: 0, immutable: true },
    lineTaxPaise: { type: Number, required: true, min: 0, immutable: true },
    lineTotalPaise: { type: Number, required: true, min: 0, immutable: true },
    condition: { type: String, enum: RETURN_CONDITIONS, required: true, immutable: true },
    restock: { type: Boolean, required: true, immutable: true },
    restockApplied: { type: Boolean, required: true, immutable: true },
  },
  { _id: false },
);

const salesReturnSchema = new Schema<ISalesReturn>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    returnNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      immutable: true,
    },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, immutable: true },
    invoiceNumber: { type: String, required: true, trim: true, maxlength: 32, immutable: true },
    invoiceDate: { type: Date, required: true, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null, immutable: true },
    customerSnapshot: {
      type: new Schema(
        {
          customerCode: { type: String, required: true, trim: true, maxlength: 32 },
          name: { type: String, required: true, trim: true, maxlength: 120 },
          phone: { type: String, required: true, trim: true, maxlength: 20 },
        },
        { _id: false },
      ),
      required: true,
      immutable: true,
    },
    returnDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
    reason: { type: String, enum: RETURN_REASONS, required: true, immutable: true },
    notes: { type: String, trim: true, maxlength: 500, immutable: true },
    items: { type: [returnItemSchema], required: true, immutable: true },
    totalReturnQuantity: { type: Number, required: true, min: 1, immutable: true },
    subtotalPaise: { type: Number, required: true, min: 0, immutable: true },
    discountPaise: { type: Number, required: true, min: 0, immutable: true },
    taxPaise: { type: Number, required: true, min: 0, immutable: true },
    returnTotalPaise: { type: Number, required: true, min: 0, immutable: true },
    outstandingAdjustmentPaise: { type: Number, required: true, min: 0, immutable: true },
    refundableCapPaise: { type: Number, required: true, min: 0, immutable: true },
    refundedAmountPaise: { type: Number, required: true, default: 0, min: 0 },
    returnStatus: { type: String, enum: ['CONFIRMED'], default: 'CONFIRMED', required: true },
    refundStatus: { type: String, enum: REFUND_STATUSES, required: true },
    restockStatus: { type: String, enum: RESTOCK_STATUSES, required: true, immutable: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true, immutable: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'sales_returns',
  },
);

const rejectDelete = function () {
  throw new Error('Sales returns are permanent accounting records and cannot be deleted.');
};
salesReturnSchema.pre('deleteOne', { document: true, query: false }, rejectDelete);
salesReturnSchema.pre('deleteOne', { document: false, query: true }, rejectDelete);
salesReturnSchema.pre('deleteMany', rejectDelete);
salesReturnSchema.pre('findOneAndDelete', rejectDelete);

salesReturnSchema.index({ businessId: 1, returnNumber: 1 }, { unique: true });
salesReturnSchema.index({ businessId: 1, invoiceId: 1 });
salesReturnSchema.index({ businessId: 1, returnDate: -1 });
salesReturnSchema.index({ businessId: 1, refundStatus: 1 });

export const SalesReturn =
  (mongoose.models.SalesReturn as mongoose.Model<ISalesReturn> | undefined) ??
  mongoose.model<ISalesReturn>('SalesReturn', salesReturnSchema);

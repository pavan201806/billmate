import mongoose, { type Document, Schema, Types } from 'mongoose';

export const STOCK_AUDIT_STATUSES = ['DRAFT', 'COMPLETED', 'CANCELLED'] as const;
export type StockAuditStatus = (typeof STOCK_AUDIT_STATUSES)[number];

export interface IStockAuditItemSnapshot {
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  unit: string;
  systemQuantity: number;
  physicalQuantity: number | null;
}

export interface IStockAudit extends Document {
  businessId: Types.ObjectId;
  auditReference: string;
  title?: string;
  auditDate: string;
  status: StockAuditStatus;
  notes?: string;
  items: IStockAuditItemSnapshot[];
  createdBy: Types.ObjectId;
  createdByName: string;
  completedBy?: Types.ObjectId | null;
  completedByName?: string | null;
  completedAt?: Date | null;
  cancelledBy?: Types.ObjectId | null;
  cancelledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const auditItemSchema = new Schema<IStockAuditItemSnapshot>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 60 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    systemQuantity: { type: Number, required: true, min: 0 },
    physicalQuantity: { type: Number, default: null, min: 0 },
  },
  { _id: false },
);

const stockAuditSchema = new Schema<IStockAudit>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    auditReference: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      immutable: true,
    },
    title: { type: String, trim: true, maxlength: 140 },
    auditDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: STOCK_AUDIT_STATUSES, default: 'DRAFT', required: true },
    notes: { type: String, trim: true, maxlength: 500 },
    items: { type: [auditItemSchema], required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true, immutable: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    completedBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    completedByName: { type: String, default: null, maxlength: 120 },
    completedAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'stock_audits' },
);

const rejectDelete = function () {
  throw new Error('Stock audits are permanent records and cannot be deleted.');
};
stockAuditSchema.pre('deleteOne', { document: true, query: false }, rejectDelete);
stockAuditSchema.pre('deleteOne', { document: false, query: true }, rejectDelete);
stockAuditSchema.pre('deleteMany', rejectDelete);
stockAuditSchema.pre('findOneAndDelete', rejectDelete);

stockAuditSchema.index({ businessId: 1, auditReference: 1 }, { unique: true });
stockAuditSchema.index({ businessId: 1, status: 1, auditDate: -1 });

export const StockAudit =
  (mongoose.models.StockAudit as mongoose.Model<IStockAudit> | undefined) ??
  mongoose.model<IStockAudit>('StockAudit', stockAuditSchema);

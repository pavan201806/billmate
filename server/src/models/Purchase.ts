import mongoose, { type Document, Schema, Types } from 'mongoose';

export const PURCHASE_STOCK_STATUSES = [
  'DRAFT',
  'PENDING',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type PurchaseStockStatus = (typeof PURCHASE_STOCK_STATUSES)[number];

export const PURCHASE_PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID'] as const;
export type PurchasePaymentStatus = (typeof PURCHASE_PAYMENT_STATUSES)[number];

export interface IPurchaseSupplier {
  name: string;
  phone: string;
  email?: string;
  invoiceRef?: string;
}

export interface IPurchaseItemSnapshot {
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  unit: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitPurchasePricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
}

export interface IStockReceiptLine {
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  unit: string;
  quantity: number;
}

export interface IStockReceiptEntry {
  id: string;
  receivedDate: string;
  recordedBy: Types.ObjectId;
  recordedByName: string;
  notes?: string;
  lines: IStockReceiptLine[];
  createdAt: Date;
}

export interface IPurchase extends Document {
  businessId: Types.ObjectId;
  purchaseReference: string;
  supplier: IPurchaseSupplier;
  purchaseDate: string;
  items: IPurchaseItemSnapshot[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PurchasePaymentStatus;
  stockStatus: PurchaseStockStatus;
  receiptHistory: IStockReceiptEntry[];
  notes?: string;
  createdBy: Types.ObjectId;
  createdByName: string;
  cancelledBy?: Types.ObjectId | null;
  cancelledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const supplierSchema = new Schema<IPurchaseSupplier>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 160 },
    invoiceRef: { type: String, trim: true, maxlength: 80 },
  },
  { _id: false },
);

const purchaseItemSchema = new Schema<IPurchaseItemSnapshot>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 60 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    quantityOrdered: { type: Number, required: true, min: 1 },
    quantityReceived: { type: Number, required: true, default: 0, min: 0 },
    unitPurchasePricePaise: { type: Number, required: true, min: 0 },
    taxRatePercent: { type: Number, required: true, min: 0, max: 28 },
    lineSubtotalPaise: { type: Number, required: true, min: 0 },
    lineDiscountPaise: { type: Number, required: true, default: 0, min: 0 },
    lineTaxPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const receiptLineSchema = new Schema<IStockReceiptLine>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 60 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const receiptEntrySchema = new Schema<IStockReceiptEntry>(
  {
    id: { type: String, required: true, maxlength: 64 },
    receivedDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true },
    recordedByName: { type: String, required: true, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 300 },
    lines: { type: [receiptLineSchema], required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const purchaseSchema = new Schema<IPurchase>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    purchaseReference: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      immutable: true,
    },
    supplier: { type: supplierSchema, required: true },
    purchaseDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    items: { type: [purchaseItemSchema], required: true },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, required: true, default: 0, min: 0 },
    taxPaise: { type: Number, required: true, min: 0 },
    grandTotalPaise: { type: Number, required: true, min: 0 },
    amountPaidPaise: { type: Number, required: true, default: 0, min: 0 },
    balanceDuePaise: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: PURCHASE_PAYMENT_STATUSES, required: true },
    stockStatus: { type: String, enum: PURCHASE_STOCK_STATUSES, required: true },
    receiptHistory: { type: [receiptEntrySchema], default: [] },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true, immutable: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'purchases' },
);

const rejectDelete = function () {
  throw new Error('Purchases are permanent procurement records and cannot be deleted.');
};
purchaseSchema.pre('deleteOne', { document: true, query: false }, rejectDelete);
purchaseSchema.pre('deleteOne', { document: false, query: true }, rejectDelete);
purchaseSchema.pre('deleteMany', rejectDelete);
purchaseSchema.pre('findOneAndDelete', rejectDelete);

purchaseSchema.index({ businessId: 1, purchaseReference: 1 }, { unique: true });
purchaseSchema.index({ businessId: 1, purchaseDate: -1 });
purchaseSchema.index({ businessId: 1, stockStatus: 1, purchaseDate: -1 });
purchaseSchema.index({ businessId: 1, paymentStatus: 1 });

export const Purchase =
  (mongoose.models.Purchase as mongoose.Model<IPurchase> | undefined) ??
  mongoose.model<IPurchase>('Purchase', purchaseSchema);

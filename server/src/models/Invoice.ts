import mongoose, { type Document, Schema, Types } from 'mongoose';

export const INVOICE_PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER'] as const;
export type InvoicePaymentMethod = (typeof INVOICE_PAYMENT_METHODS)[number];

export const INVOICE_PAYMENT_STATUSES = ['PAID', 'PARTIAL', 'PENDING'] as const;
export type InvoicePaymentStatus = (typeof INVOICE_PAYMENT_STATUSES)[number];

export const INVOICE_STATUSES = ['ACTIVE', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_CUSTOMER_TYPES = ['WHOLESALE', 'RETAIL', 'WALK_IN'] as const;
export type InvoiceCustomerType = (typeof INVOICE_CUSTOMER_TYPES)[number];

export interface IInvoiceCustomerSnapshot {
  customerCode: string;
  name: string;
  phone: string;
  gstin?: string;
  address?: string;
  customerType: InvoiceCustomerType;
  beatId?: Types.ObjectId;
  beatCode?: string;
  beatName?: string;
}

export interface IInvoiceItemSnapshot {
  productId: Types.ObjectId;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  standardPricePaise: number;
  priceOverriddenBy?: Types.ObjectId;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxablePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface IInvoice extends Document {
  businessId: Types.ObjectId;
  invoiceNumber: string;
  customerId: Types.ObjectId | null;
  customerSnapshot: IInvoiceCustomerSnapshot;
  invoiceDate: Date;
  businessDateKey: string;
  items: IInvoiceItemSnapshot[];
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  initialPaymentMethod: InvoicePaymentMethod;
  invoiceStatus: InvoiceStatus;
  cancelledAt: Date | null;
  cancelledBy: Types.ObjectId | null;
  cancelReason: string | null;
  // Cached summary fields maintained strictly inside transactions by future Tasks 5 & 8.
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: InvoicePaymentStatus;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const safeNonNegativeIntValidator = {
  validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
  message: 'Value must be a non-negative safe integer.',
};

const safePositiveIntValidator = {
  validator: (value: number) => Number.isSafeInteger(value) && value > 0,
  message: 'Value must be a positive safe integer.',
};

const customerSnapshotSchema = new Schema<IInvoiceCustomerSnapshot>(
  {
    customerCode: { type: String, required: true, trim: true, maxlength: 24 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    gstin: { type: String, trim: true, maxlength: 20, default: undefined },
    address: { type: String, trim: true, maxlength: 250, default: undefined },
    customerType: { type: String, enum: INVOICE_CUSTOMER_TYPES, required: true },
    beatId: { type: Schema.Types.ObjectId, ref: 'Beat', default: undefined },
    beatCode: { type: String, trim: true, maxlength: 24, default: undefined },
    beatName: { type: String, trim: true, maxlength: 120, default: undefined },
  },
  { _id: false },
);

const invoiceItemSnapshotSchema = new Schema<IInvoiceItemSnapshot>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 120 },
    sku: { type: String, required: true, trim: true, maxlength: 32 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    unit: { type: String, required: true, trim: true, maxlength: 24 },
    quantity: { type: Number, required: true, min: 1, validate: safePositiveIntValidator },
    unitPricePaise: { type: Number, required: true, min: 0, validate: safeNonNegativeIntValidator },
    standardPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    priceOverriddenBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', default: undefined },
    taxRatePercent: { type: Number, required: true, min: 0, max: 28 },
    lineSubtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    lineDiscountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    lineTaxablePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    lineTaxPaise: { type: Number, required: true, min: 0, validate: safeNonNegativeIntValidator },
    lineTotalPaise: { type: Number, required: true, min: 0, validate: safeNonNegativeIntValidator },
  },
  { _id: false },
);

const invoiceSchema = new Schema<IInvoice>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
      immutable: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
      immutable: true,
    },
    customerSnapshot: {
      type: customerSnapshotSchema,
      required: true,
      immutable: true,
    },
    invoiceDate: {
      type: Date,
      required: true,
      immutable: true,
    },
    businessDateKey: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    items: {
      type: [invoiceItemSnapshotSchema],
      required: true,
      immutable: true,
      validate: {
        validator: (value: IInvoiceItemSnapshot[]) => Array.isArray(value) && value.length > 0,
        message: 'Invoice must contain at least one line item.',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    discountPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    taxableAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    taxPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: safeNonNegativeIntValidator,
    },
    initialPaymentMethod: {
      type: String,
      enum: INVOICE_PAYMENT_METHODS,
      required: true,
      immutable: true,
    },
    invoiceStatus: {
      type: String,
      enum: INVOICE_STATUSES,
      required: true,
      default: 'ACTIVE',
    },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    cancelReason: { type: String, trim: true, maxlength: 300, default: null },
    amountPaidPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    returnedCreditPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    effectiveBalanceDuePaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: safeNonNegativeIntValidator,
    },
    paymentStatus: {
      type: String,
      enum: INVOICE_PAYMENT_STATUSES,
      required: true,
      default: 'PENDING',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      required: true,
      immutable: true,
    },
    createdByName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
  },
  {
    timestamps: true,
    collection: 'invoices',
  },
);

// Prevent hard deletion of financial invoice records at the Mongoose model layer.
const rejectDelete = function (): never {
  throw new Error('Invoice records cannot be deleted. Use cancellation workflow instead.');
};
invoiceSchema.pre('deleteOne', { document: true, query: true }, rejectDelete);
invoiceSchema.pre('deleteMany', rejectDelete);
invoiceSchema.pre('findOneAndDelete', rejectDelete);

// Business-scoped invoice number uniqueness and reporting/history indexes.
invoiceSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ businessId: 1, businessDateKey: -1, invoiceStatus: 1 });
invoiceSchema.index({ businessId: 1, customerId: 1, invoiceStatus: 1 });
invoiceSchema.index({ businessId: 1, 'customerSnapshot.beatId': 1, businessDateKey: -1 });
invoiceSchema.index({
  businessId: 1,
  invoiceStatus: 1,
  paymentStatus: 1,
  effectiveBalanceDuePaise: 1,
});

export const Invoice =
  (mongoose.models.Invoice as mongoose.Model<IInvoice> | undefined) ??
  mongoose.model<IInvoice>('Invoice', invoiceSchema);

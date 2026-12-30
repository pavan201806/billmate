import mongoose, { type Document, Schema, Types } from 'mongoose';
import {
  INVOICE_CUSTOMER_TYPES,
  INVOICE_PAYMENT_METHODS,
  type InvoiceCustomerType,
  type InvoicePaymentMethod,
} from './Invoice';

export const PAYMENT_STATUSES = ['POSTED', 'VOIDED'] as const;
export type PaymentRecordStatus = (typeof PAYMENT_STATUSES)[number];

export interface IPaymentCustomerSnapshot {
  customerCode: string;
  name: string;
  phone: string;
  customerType: InvoiceCustomerType;
  beatId?: Types.ObjectId;
  beatCode?: string;
  beatName?: string;
}

export interface IPayment extends Document {
  businessId: Types.ObjectId;
  receiptReference: string;
  customerId: Types.ObjectId | null;
  customerSnapshot: IPaymentCustomerSnapshot;
  amountPaise: number;
  paymentMethod: InvoicePaymentMethod;
  paymentDate: string; // YYYY-MM-DD (business timezone)
  paidAt: Date;
  transactionReference?: string;
  notes?: string;
  recordedBy: Types.ObjectId;
  recordedByName: string;
  status: PaymentRecordStatus;
  createdAt: Date;
}

const paymentCustomerSnapshotSchema = new Schema<IPaymentCustomerSnapshot>(
  {
    customerCode: { type: String, required: true, trim: true, maxlength: 32, immutable: true },
    name: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    phone: { type: String, required: true, trim: true, maxlength: 20, immutable: true },
    customerType: {
      type: String,
      enum: INVOICE_CUSTOMER_TYPES,
      required: true,
      immutable: true,
    },
    beatId: { type: Schema.Types.ObjectId, ref: 'Beat', default: undefined, immutable: true },
    beatCode: { type: String, trim: true, maxlength: 24, default: undefined, immutable: true },
    beatName: { type: String, trim: true, maxlength: 120, default: undefined, immutable: true },
  },
  { _id: false },
);

const paymentSchema = new Schema<IPayment>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    receiptReference: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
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
      type: paymentCustomerSnapshotSchema,
      required: true,
      immutable: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value > 0,
        message: 'Payment amount must be a positive safe integer (paise).',
      },
    },
    paymentMethod: {
      type: String,
      enum: INVOICE_PAYMENT_METHODS,
      required: true,
      immutable: true,
    },
    paymentDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    paidAt: { type: Date, required: true, immutable: true },
    transactionReference: { type: String, trim: true, maxlength: 80, immutable: true },
    notes: { type: String, trim: true, maxlength: 300, immutable: true },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      required: true,
      immutable: true,
    },
    recordedByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'POSTED',
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'payments',
  },
);

const rejectDelete = function () {
  throw new Error('Payments are immutable financial ledger records and cannot be deleted.');
};

paymentSchema.pre('deleteOne', { document: true, query: false }, rejectDelete);
paymentSchema.pre('deleteOne', { document: false, query: true }, rejectDelete);
paymentSchema.pre('deleteMany', rejectDelete);
paymentSchema.pre('findOneAndDelete', rejectDelete);

paymentSchema.index({ businessId: 1, receiptReference: 1 }, { unique: true });
paymentSchema.index({ businessId: 1, paymentDate: -1 });
paymentSchema.index({ businessId: 1, paymentMethod: 1, paymentDate: -1 });
paymentSchema.index({ businessId: 1, customerId: 1, paymentDate: -1 });
paymentSchema.index({ businessId: 1, 'customerSnapshot.beatId': 1, paymentDate: -1 });

export const Payment =
  (mongoose.models.Payment as mongoose.Model<IPayment> | undefined) ??
  mongoose.model<IPayment>('Payment', paymentSchema);

import mongoose, { type Document, Schema, Types } from 'mongoose';
import { INVOICE_PAYMENT_METHODS, type InvoicePaymentMethod } from './Invoice';

export interface IRefund extends Document {
  businessId: Types.ObjectId;
  refundReference: string;
  returnId: Types.ObjectId;
  returnNumber: string;
  invoiceId: Types.ObjectId;
  invoiceNumber: string;
  customerId: Types.ObjectId | null;
  customerName: string;
  amountPaise: number;
  refundMethod: InvoicePaymentMethod;
  refundDate: string;
  transactionReference?: string;
  notes?: string;
  processedBy: Types.ObjectId;
  processedByName: string;
  createdAt: Date;
}

const refundSchema = new Schema<IRefund>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    refundReference: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      immutable: true,
    },
    returnId: { type: Schema.Types.ObjectId, ref: 'SalesReturn', required: true, immutable: true },
    returnNumber: { type: String, required: true, trim: true, maxlength: 32, immutable: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, immutable: true },
    invoiceNumber: { type: String, required: true, trim: true, maxlength: 32, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null, immutable: true },
    customerName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: {
        validator: (v: number) => Number.isSafeInteger(v) && v > 0,
        message: 'Refund amount must be a positive safe integer (paise).',
      },
    },
    refundMethod: { type: String, enum: INVOICE_PAYMENT_METHODS, required: true, immutable: true },
    refundDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
    transactionReference: { type: String, trim: true, maxlength: 80, immutable: true },
    notes: { type: String, trim: true, maxlength: 300, immutable: true },
    processedBy: { type: Schema.Types.ObjectId, ref: 'StaffUser', required: true, immutable: true },
    processedByName: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'refunds',
  },
);

const rejectMutation = function () {
  throw new Error('Refunds are immutable outgoing ledger records and cannot be modified.');
};
refundSchema.pre('deleteOne', { document: true, query: false }, rejectMutation);
refundSchema.pre('deleteOne', { document: false, query: true }, rejectMutation);
refundSchema.pre('deleteMany', rejectMutation);
refundSchema.pre('findOneAndDelete', rejectMutation);
refundSchema.pre('updateOne', rejectMutation);
refundSchema.pre('updateMany', rejectMutation);
refundSchema.pre('findOneAndUpdate', rejectMutation);

refundSchema.index({ businessId: 1, refundReference: 1 }, { unique: true });
refundSchema.index({ businessId: 1, returnId: 1 });
refundSchema.index({ businessId: 1, invoiceId: 1 });
refundSchema.index({ businessId: 1, refundDate: -1 });

export const Refund =
  (mongoose.models.Refund as mongoose.Model<IRefund> | undefined) ??
  mongoose.model<IRefund>('Refund', refundSchema);

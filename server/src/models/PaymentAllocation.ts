import mongoose, { type Document, Schema, Types } from 'mongoose';

export interface IPaymentAllocation extends Document {
  businessId: Types.ObjectId;
  paymentId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  allocatedAmountPaise: number;
  createdAt: Date;
}

const paymentAllocationSchema = new Schema<IPaymentAllocation>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      immutable: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: 'Invoice',
      required: true,
      immutable: true,
    },
    allocatedAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value > 0,
        message: 'Allocated amount must be a positive safe integer (paise).',
      },
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'payment_allocations',
  },
);

const rejectMutation = function () {
  throw new Error('Payment allocations are immutable ledger records and cannot be modified.');
};

paymentAllocationSchema.pre('deleteOne', { document: true, query: false }, rejectMutation);
paymentAllocationSchema.pre('deleteOne', { document: false, query: true }, rejectMutation);
paymentAllocationSchema.pre('deleteMany', rejectMutation);
paymentAllocationSchema.pre('findOneAndDelete', rejectMutation);
paymentAllocationSchema.pre('updateOne', rejectMutation);
paymentAllocationSchema.pre('updateMany', rejectMutation);
paymentAllocationSchema.pre('findOneAndUpdate', rejectMutation);

paymentAllocationSchema.index({ businessId: 1, paymentId: 1, invoiceId: 1 }, { unique: true });
paymentAllocationSchema.index({ businessId: 1, invoiceId: 1 });

export const PaymentAllocation =
  (mongoose.models.PaymentAllocation as mongoose.Model<IPaymentAllocation> | undefined) ??
  mongoose.model<IPaymentAllocation>('PaymentAllocation', paymentAllocationSchema);

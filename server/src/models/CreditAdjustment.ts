import mongoose, { type Document, Schema, Types } from 'mongoose';

export interface ICreditAdjustment extends Document {
  businessId: Types.ObjectId;
  returnId: Types.ObjectId;
  returnNumber: string;
  invoiceId: Types.ObjectId;
  amountPaise: number;
  outstandingReductionPaise: number;
  refundableExcessPaise: number;
  adjustmentDate: string;
  createdAt: Date;
}

const creditAdjustmentSchema = new Schema<ICreditAdjustment>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, immutable: true },
    returnId: { type: Schema.Types.ObjectId, ref: 'SalesReturn', required: true, immutable: true },
    returnNumber: { type: String, required: true, trim: true, maxlength: 32, immutable: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, immutable: true },
    amountPaise: { type: Number, required: true, min: 0, immutable: true },
    outstandingReductionPaise: { type: Number, required: true, min: 0, immutable: true },
    refundableExcessPaise: { type: Number, required: true, min: 0, immutable: true },
    adjustmentDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'credit_adjustments',
  },
);

const rejectMutation = function () {
  throw new Error('Credit adjustments are immutable ledger records and cannot be modified.');
};
creditAdjustmentSchema.pre('deleteOne', { document: true, query: false }, rejectMutation);
creditAdjustmentSchema.pre('deleteOne', { document: false, query: true }, rejectMutation);
creditAdjustmentSchema.pre('deleteMany', rejectMutation);
creditAdjustmentSchema.pre('findOneAndDelete', rejectMutation);
creditAdjustmentSchema.pre('updateOne', rejectMutation);
creditAdjustmentSchema.pre('updateMany', rejectMutation);
creditAdjustmentSchema.pre('findOneAndUpdate', rejectMutation);

creditAdjustmentSchema.index({ businessId: 1, returnId: 1 }, { unique: true });
creditAdjustmentSchema.index({ businessId: 1, invoiceId: 1 });

export const CreditAdjustment =
  (mongoose.models.CreditAdjustment as mongoose.Model<ICreditAdjustment> | undefined) ??
  mongoose.model<ICreditAdjustment>('CreditAdjustment', creditAdjustmentSchema);

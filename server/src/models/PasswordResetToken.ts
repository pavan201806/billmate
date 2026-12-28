import mongoose, { type Document, Schema, Types } from 'mongoose';

export interface IPasswordResetToken extends Document {
  businessId: Types.ObjectId;
  staffUserId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  requestedIp: string;
  createdAt: Date;
  updatedAt: Date;
}

const stripTokenHash = (_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> => {
  delete ret.tokenHash;
  return ret;
};

const passwordResetTokenSchema = new Schema<IPasswordResetToken>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
      index: true,
    },
    staffUserId: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      required: true,
      immutable: true,
    },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    requestedIp: { type: String, default: '', maxlength: 64 },
  },
  {
    timestamps: true,
    collection: 'password_reset_tokens',
    toJSON: { transform: stripTokenHash },
    toObject: { transform: stripTokenHash },
  },
);

passwordResetTokenSchema.index({ staffUserId: 1, usedAt: 1 });
// Clean up expired reset tokens 24 hours after expiration.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const PasswordResetToken =
  (mongoose.models.PasswordResetToken as mongoose.Model<IPasswordResetToken> | undefined) ??
  mongoose.model<IPasswordResetToken>('PasswordResetToken', passwordResetTokenSchema);

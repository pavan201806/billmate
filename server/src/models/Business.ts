import mongoose, { type Document, Schema } from 'mongoose';
import type { BusinessStatus } from '../types/auth';

export interface IBusinessSettings {
  idleTimeoutMinutes: number;
  rememberTerminalHours: number;
}

export interface IBusiness extends Document {
  name: string;
  code: string;
  email?: string;
  phone?: string;
  status: BusinessStatus;
  settings: IBusinessSettings;
  createdAt: Date;
  updatedAt: Date;
}

const businessSettingsSchema = new Schema<IBusinessSettings>(
  {
    idleTimeoutMinutes: { type: Number, default: 30, min: 5, max: 1440 },
    rememberTerminalHours: { type: Number, default: 12, min: 1, max: 72 },
  },
  { _id: false },
);

const businessSchema = new Schema<IBusiness>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 20,
    },
    email: { type: String, lowercase: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 20 },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    settings: { type: businessSettingsSchema, default: () => ({}) },
  },
  {
    timestamps: true,
    collection: 'businesses',
  },
);

export const Business =
  (mongoose.models.Business as mongoose.Model<IBusiness> | undefined) ??
  mongoose.model<IBusiness>('Business', businessSchema);

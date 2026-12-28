import mongoose, { type Document, Schema } from 'mongoose';
import type { BusinessStatus } from '../types/auth';

export interface IBusinessNotifications {
  lowStockEnabled: boolean;
  paymentDueEnabled: boolean;
}

export interface IBusinessSettings {
  idleTimeoutMinutes: number;
  rememberTerminalHours: number;
  legalName?: string;
  gstin?: string;
  address?: string;
  stateCode?: string;
  invoicePrefix: string;
  purchasePrefix: string;
  returnPrefix: string;
  refundPrefix: string;
  auditPrefix: string;
  currency: 'INR';
  printerPaperWidth: '58mm' | '80mm' | 'A4';
  autoPrintReceipt: boolean;
  notifications: IBusinessNotifications;
  allowBillingStockNegative: false;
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
    legalName: { type: String, trim: true, maxlength: 160 },
    gstin: { type: String, uppercase: true, trim: true, maxlength: 15 },
    address: { type: String, trim: true, maxlength: 300 },
    stateCode: { type: String, trim: true, maxlength: 2 },
    invoicePrefix: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'INV',
      match: /^[A-Z0-9]{2,8}$/,
    },
    purchasePrefix: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'PO',
      match: /^[A-Z0-9]{2,8}$/,
    },
    returnPrefix: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'RET',
      match: /^[A-Z0-9]{2,8}$/,
    },
    refundPrefix: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'REF',
      match: /^[A-Z0-9]{2,8}$/,
    },
    auditPrefix: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'AUD',
      match: /^[A-Z0-9]{2,8}$/,
    },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    printerPaperWidth: { type: String, enum: ['58mm', '80mm', 'A4'], default: '80mm' },
    autoPrintReceipt: { type: Boolean, default: false },
    notifications: {
      type: new Schema<IBusinessNotifications>(
        {
          lowStockEnabled: { type: Boolean, default: true },
          paymentDueEnabled: { type: Boolean, default: true },
        },
        { _id: false },
      ),
      default: () => ({ lowStockEnabled: true, paymentDueEnabled: true }),
    },
    allowBillingStockNegative: { type: Boolean, default: false },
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

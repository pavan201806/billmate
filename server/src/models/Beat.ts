import mongoose, { type Document, Schema, Types } from 'mongoose';

export const BEAT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type BeatStatus = (typeof BEAT_STATUSES)[number];

export interface IBeat extends Document {
  businessId: Types.ObjectId;
  beatCode: string;
  name: string;
  normalizedName: string;
  area?: string;
  description?: string;
  assignedSalespersonId: Types.ObjectId | null;
  assignedSalespersonName?: string;
  status: BeatStatus;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const beatSchema = new Schema<IBeat>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    beatCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: /^[A-Z0-9_-]{3,24}$/,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
    },
    area: {
      type: String,
      trim: true,
      maxlength: 160,
      default: undefined,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: undefined,
    },
    assignedSalespersonId: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
    },
    assignedSalespersonName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: undefined,
    },
    status: {
      type: String,
      enum: BEAT_STATUSES,
      required: true,
      default: 'ACTIVE',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
      immutable: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'beats',
  },
);

// Prevent hard deletion of beats to preserve customer links and historical reporting.
const rejectDelete = function (): never {
  throw new Error('Beat records cannot be deleted. Deactivate the beat instead.');
};
beatSchema.pre('deleteOne', { document: true, query: true }, rejectDelete);
beatSchema.pre('deleteMany', rejectDelete);
beatSchema.pre('findOneAndDelete', rejectDelete);

// Business-scoped uniqueness on beat code and normalized beat name.
beatSchema.index({ businessId: 1, beatCode: 1 }, { unique: true });
beatSchema.index({ businessId: 1, normalizedName: 1 }, { unique: true });
beatSchema.index({ businessId: 1, status: 1, normalizedName: 1 });
beatSchema.index({ businessId: 1, assignedSalespersonId: 1, status: 1 });

export const Beat =
  (mongoose.models.Beat as mongoose.Model<IBeat> | undefined) ??
  mongoose.model<IBeat>('Beat', beatSchema);

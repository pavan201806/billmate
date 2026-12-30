import mongoose, { type Document, Schema, Types } from 'mongoose';

/**
 * Dedicated tracking collection for temporary demo-data seeding.
 * Keeps existing domain collections clean with zero schema pollution while
 * guaranteeing exact, tenant-scoped traceability and safe reset of ONLY demo records.
 */
export interface IDemoSeedRecord extends Document {
  seedKey: string;
  businessId: Types.ObjectId;
  collectionName: string;
  documentId: Types.ObjectId;
  createdAt: Date;
}

const demoSeedRecordSchema = new Schema<IDemoSeedRecord>(
  {
    seedKey: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
      immutable: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    collectionName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
      immutable: true,
    },
    documentId: {
      type: Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'demo_seed_records',
  },
);

demoSeedRecordSchema.index({ seedKey: 1, collectionName: 1, documentId: 1 }, { unique: true });
demoSeedRecordSchema.index({ seedKey: 1, businessId: 1, collectionName: 1 });

export const DemoSeedRecord =
  (mongoose.models.DemoSeedRecord as mongoose.Model<IDemoSeedRecord> | undefined) ??
  mongoose.model<IDemoSeedRecord>('DemoSeedRecord', demoSeedRecordSchema);

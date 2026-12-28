import mongoose, { type Document, Schema, Types } from 'mongoose';

/**
 * Canonical inventory movement types for the append-only ledger.
 *
 * - `OPENING_STOCK`: records initial quantity when a product is created with non-zero opening stock,
 *   ensuring `sum(quantityDelta) === current availableStock` from creation onward.
 * - `SALE_OUT`: deducts quantity when an invoice/sale is finalized (`sourceType: 'Invoice'`).
 * - `SALE_CANCEL_IN`: restores quantity when a finalized invoice is cancelled (`sourceType: 'Invoice'`),
 *   distinct from a customer `RETURN_RESTOCK_IN` (`sourceType: 'SalesReturn'`) for accurate reporting.
 * - `PURCHASE_IN`: adds quantity received from a supplier purchase (`sourceType: 'Purchase'`).
 * - `AUDIT_ADJUSTMENT`: records positive or negative reconciliation from a physical stock audit (`sourceType: 'StockAudit'`).
 * - `RETURN_RESTOCK_IN`: adds restockable returned quantity from a sales return (`sourceType: 'SalesReturn'`).
 */
export const STOCK_MOVEMENT_TYPES = [
  'OPENING_STOCK',
  'SALE_OUT',
  'SALE_CANCEL_IN',
  'PURCHASE_IN',
  'AUDIT_ADJUSTMENT',
  'RETURN_RESTOCK_IN',
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_MOVEMENT_SOURCE_TYPES = [
  'Product',
  'Invoice',
  'Purchase',
  'StockAudit',
  'SalesReturn',
] as const;

export type StockMovementSourceType = (typeof STOCK_MOVEMENT_SOURCE_TYPES)[number];

export interface IStockMovement extends Document {
  businessId: Types.ObjectId;
  productId: Types.ObjectId;
  movementType: StockMovementType;
  quantityDelta: number;
  resultingQuantity: number;
  sourceType: StockMovementSourceType;
  sourceId: Types.ObjectId;
  actorStaffId: Types.ObjectId;
  reference: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  occurredAt: Date;
  createdAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      immutable: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      immutable: true,
    },
    movementType: {
      type: String,
      enum: STOCK_MOVEMENT_TYPES,
      required: true,
      immutable: true,
    },
    quantityDelta: {
      type: Number,
      required: true,
      immutable: true,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value !== 0,
        message: 'quantityDelta must be a non-zero safe integer.',
      },
    },
    resultingQuantity: {
      type: Number,
      required: true,
      immutable: true,
      min: 0,
      validate: {
        validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
        message: 'resultingQuantity must be a non-negative safe integer.',
      },
    },
    sourceType: {
      type: String,
      enum: STOCK_MOVEMENT_SOURCE_TYPES,
      required: true,
      immutable: true,
    },
    sourceId: {
      type: Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    actorStaffId: {
      type: Schema.Types.ObjectId,
      ref: 'StaffUser',
      required: true,
      immutable: true,
    },
    reference: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
      immutable: true,
    },
    reason: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
      immutable: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
      immutable: true,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: () => new Date(),
      immutable: true,
    },
  },
  {
    // Append-only ledger: never updated after insert.
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'stock_movements',
  },
);

// Append-only enforcement at the Mongoose model layer:
// 1. Block re-saving an existing document via doc.save().
stockMovementSchema.pre('save', function enforceInsertOnly(next) {
  if (!this.isNew) {
    next(new Error('StockMovement records are append-only and cannot be modified after creation.'));
    return;
  }
  next();
});

// 2. Block updates and deletes across both query and document middleware paths.
const rejectMutation = function (): never {
  throw new Error('StockMovement records are append-only and cannot be modified or deleted.');
};

const BLOCKED_QUERY_AND_DOC_HOOKS = ['updateOne', 'deleteOne'] as const;
const BLOCKED_QUERY_ONLY_HOOKS = [
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteMany',
  'findOneAndDelete',
] as const;

for (const hook of BLOCKED_QUERY_AND_DOC_HOOKS) {
  stockMovementSchema.pre(hook, { document: true, query: true }, rejectMutation);
}

for (const hook of BLOCKED_QUERY_ONLY_HOOKS) {
  stockMovementSchema.pre(hook, rejectMutation);
}

// Chronological history scoped by business & product.
stockMovementSchema.index({ businessId: 1, productId: 1, occurredAt: -1, createdAt: -1 });
// Fast lookup of all movements produced by a specific source document (invoice, PO, audit, return).
stockMovementSchema.index({ businessId: 1, sourceType: 1, sourceId: 1 });
// Movement-type reporting scoped by business & time.
stockMovementSchema.index({ businessId: 1, movementType: 1, occurredAt: -1 });

export const StockMovement =
  (mongoose.models.StockMovement as mongoose.Model<IStockMovement> | undefined) ??
  mongoose.model<IStockMovement>('StockMovement', stockMovementSchema);

// 3. Guard Model.bulkWrite() so only append-only `insertOne` operations are permitted.
// (Direct native driver calls via `StockMovement.collection.*` cannot be intercepted by Mongoose
// and must be restricted via MongoDB RBAC in production — insert + find only.)
type GuardedModel = mongoose.Model<IStockMovement> & { __bmBulkWriteGuarded?: boolean };
const guardedModel = StockMovement as GuardedModel;
if (!guardedModel.__bmBulkWriteGuarded) {
  const originalBulkWrite = guardedModel.bulkWrite.bind(guardedModel);
  guardedModel.bulkWrite = ((ops, options) => {
    for (const op of ops) {
      if (typeof op !== 'object' || op === null || !('insertOne' in op)) {
        return Promise.reject(
          new Error(
            'StockMovement records are append-only: bulkWrite allows insertOne operations only.',
          ),
        );
      }
    }
    return originalBulkWrite(ops, options);
  }) as typeof guardedModel.bulkWrite;
  guardedModel.__bmBulkWriteGuarded = true;
}

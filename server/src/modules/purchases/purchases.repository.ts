import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Product,
  Purchase,
  StockMovement,
  type IPurchase,
  type ProductStatus,
  type PurchasePaymentStatus,
  type PurchaseStockStatus,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { ListPurchasesQuery } from './purchases.schemas';

export interface PurchaseItemDTO {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitPurchasePricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
}

export interface StockReceiptEntryDTO {
  id: string;
  receivedDate: string;
  recordedBy: string;
  notes?: string;
  lines: Array<{
    productId: string;
    productName: string;
    sku: string;
    unit: string;
    quantity: number;
  }>;
  createdAt: string;
}

export interface PurchaseDTO {
  id: string;
  purchaseReference: string;
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string;
  items: PurchaseItemDTO[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PurchasePaymentStatus;
  stockStatus: PurchaseStockStatus;
  receiptHistory: StockReceiptEntryDTO[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRecord extends PurchaseDTO {
  businessId: string;
}

export interface PurchaseSummaryCounts {
  totalPurchases: number;
  totalPurchaseValuePaise: number;
  pendingCount: number;
  receivedCount: number;
}

export interface PurchaseProductLookup {
  id: string;
  name: string;
  sku: string;
  unit: string;
  taxRatePercent: number;
  availableStock: number;
  status: ProductStatus;
}

export interface CreatePurchaseRecordInput {
  purchaseReference: string;
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string;
  items: PurchaseItemDTO[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PurchasePaymentStatus;
  stockStatus: PurchaseStockStatus;
  notes?: string;
  createdBy: string;
  createdByName: string;
}

export interface PurchasesRepository {
  listPurchases(
    businessId: string,
    query: ListPurchasesQuery,
  ): Promise<{ items: PurchaseRecord[]; totalItems: number; summary: PurchaseSummaryCounts }>;
  findPurchaseById(
    businessId: string,
    purchaseId: string,
    session?: ClientSession,
  ): Promise<PurchaseRecord | null>;
  findProductById(
    businessId: string,
    productId: string,
    session?: ClientSession,
  ): Promise<PurchaseProductLookup | null>;
  createPurchase(
    businessId: string,
    data: CreatePurchaseRecordInput,
    session?: ClientSession,
  ): Promise<PurchaseRecord>;
  incrementProductStockAtomic(
    businessId: string,
    productId: string,
    quantity: number,
    session?: ClientSession,
  ): Promise<number | null>;
  applyPurchaseReceiptAtomic(
    businessId: string,
    purchaseId: string,
    expectedStockStatus: PurchaseStockStatus,
    nextItems: PurchaseItemDTO[],
    nextStockStatus: PurchaseStockStatus,
    receiptEntry: {
      id: string;
      receivedDate: string;
      recordedBy: string;
      recordedByName: string;
      notes?: string;
      lines: StockReceiptEntryDTO['lines'];
      createdAt: Date;
    },
    session?: ClientSession,
  ): Promise<PurchaseRecord | null>;
  cancelPurchaseAtomic(
    businessId: string,
    purchaseId: string,
    cancelledBy: string,
    cancelledAt: Date,
    session?: ClientSession,
  ): Promise<PurchaseRecord | null>;
  createPurchaseMovements(
    businessId: string,
    entries: readonly {
      productId: string;
      quantityDelta: number;
      resultingQuantity: number;
      sourceId: string;
      actorStaffId: string;
      reference: string;
      reason: string;
      occurredAt: Date;
    }[],
    session?: ClientSession,
  ): Promise<void>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapPurchase = (doc: IPurchase): PurchaseRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  purchaseReference: doc.purchaseReference,
  supplierName: doc.supplier.name,
  supplierPhone: doc.supplier.phone,
  ...(doc.supplier.email ? { supplierEmail: doc.supplier.email } : {}),
  ...(doc.supplier.invoiceRef ? { supplierInvoiceRef: doc.supplier.invoiceRef } : {}),
  purchaseDate: doc.purchaseDate,
  items: doc.items.map((i) => ({
    productId: i.productId.toString(),
    productName: i.productName,
    sku: i.sku,
    unit: i.unit,
    quantityOrdered: i.quantityOrdered,
    quantityReceived: i.quantityReceived,
    unitPurchasePricePaise: i.unitPurchasePricePaise,
    taxRatePercent: i.taxRatePercent,
    lineSubtotalPaise: i.lineSubtotalPaise,
    lineDiscountPaise: i.lineDiscountPaise,
    lineTaxPaise: i.lineTaxPaise,
  })),
  subtotalPaise: doc.subtotalPaise,
  discountPaise: doc.discountPaise,
  taxPaise: doc.taxPaise,
  grandTotalPaise: doc.grandTotalPaise,
  amountPaidPaise: doc.amountPaidPaise,
  balanceDuePaise: doc.balanceDuePaise,
  paymentStatus: doc.paymentStatus,
  stockStatus: doc.stockStatus,
  receiptHistory: doc.receiptHistory.map((r) => ({
    id: r.id,
    receivedDate: r.receivedDate,
    recordedBy: r.recordedByName,
    ...(r.notes ? { notes: r.notes } : {}),
    lines: r.lines.map((l) => ({
      productId: l.productId.toString(),
      productName: l.productName,
      sku: l.sku,
      unit: l.unit,
      quantity: l.quantity,
    })),
    createdAt: r.createdAt.toISOString(),
  })),
  ...(doc.notes ? { notes: doc.notes } : {}),
  createdBy: doc.createdByName,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

export const mongoosePurchasesRepository: PurchasesRepository = {
  async listPurchases(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: {
          totalPurchases: 0,
          totalPurchaseValuePaise: 0,
          pendingCount: 0,
          receivedCount: 0,
        },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.stockStatus) filter.stockStatus = query.stockStatus;
    if (query.fromDate || query.toDate) {
      const cond: Record<string, string> = {};
      if (query.fromDate) cond.$gte = query.fromDate;
      if (query.toDate) cond.$lte = query.toDate;
      filter.purchaseDate = cond;
    }
    if (query.search?.trim()) {
      const safe = escapeRegex(query.search.trim());
      filter.$or = [
        { purchaseReference: { $regex: safe, $options: 'i' } },
        { 'supplier.name': { $regex: safe, $options: 'i' } },
        { 'supplier.invoiceRef': { $regex: safe, $options: 'i' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems, sumRows] = await Promise.all([
      Purchase.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).skip(skip).limit(query.limit),
      Purchase.countDocuments(filter),
      Purchase.aggregate<PurchaseSummaryCounts>([
        { $match: { businessId: bid, stockStatus: { $ne: 'CANCELLED' } } },
        {
          $group: {
            _id: null,
            totalPurchases: { $sum: 1 },
            totalPurchaseValuePaise: { $sum: '$grandTotalPaise' },
            receivedCount: { $sum: { $cond: [{ $eq: ['$stockStatus', 'RECEIVED'] }, 1, 0] } },
            pendingCount: { $sum: { $cond: [{ $ne: ['$stockStatus', 'RECEIVED'] }, 1, 0] } },
          },
        },
      ]),
    ]);

    return {
      items: docs.map(mapPurchase),
      totalItems,
      summary: sumRows[0] ?? {
        totalPurchases: 0,
        totalPurchaseValuePaise: 0,
        pendingCount: 0,
        receivedCount: 0,
      },
    };
  },

  async findPurchaseById(businessId, purchaseId, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(purchaseId);
    if (!bid || !pid) return null;
    const q = Purchase.findOne({ _id: pid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapPurchase(doc) : null;
  },

  async findProductById(businessId, productId, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const q = Product.findOne({ _id: pid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      name: doc.name,
      sku: doc.sku,
      unit: doc.unit,
      taxRatePercent: doc.taxRatePercent,
      availableStock: doc.availableStock,
      status: doc.status,
    };
  },

  async createPurchase(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.createdBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for purchase creation');

    const [doc] = await Purchase.create(
      [
        {
          businessId: bid,
          purchaseReference: data.purchaseReference,
          supplier: {
            name: data.supplierName,
            phone: data.supplierPhone,
            ...(data.supplierEmail ? { email: data.supplierEmail } : {}),
            ...(data.supplierInvoiceRef ? { invoiceRef: data.supplierInvoiceRef } : {}),
          },
          purchaseDate: data.purchaseDate,
          items: data.items.map((item) => ({
            ...item,
            productId: toObjectId(item.productId)!,
          })),
          subtotalPaise: data.subtotalPaise,
          discountPaise: data.discountPaise,
          taxPaise: data.taxPaise,
          grandTotalPaise: data.grandTotalPaise,
          amountPaidPaise: data.amountPaidPaise,
          balanceDuePaise: data.balanceDuePaise,
          paymentStatus: data.paymentStatus,
          stockStatus: data.stockStatus,
          receiptHistory: [],
          ...(data.notes ? { notes: data.notes } : {}),
          createdBy: uid,
          createdByName: data.createdByName,
        },
      ],
      session ? { session } : {},
    );
    return mapPurchase(doc);
  },

  async incrementProductStockAtomic(businessId, productId, quantity, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const doc = await Product.findOneAndUpdate(
      { _id: pid, businessId: bid, status: 'ACTIVE' },
      { $inc: { availableStock: quantity } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? doc.availableStock : null;
  },

  async applyPurchaseReceiptAtomic(
    businessId,
    purchaseId,
    expectedStockStatus,
    nextItems,
    nextStockStatus,
    receiptEntry,
    session,
  ) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(purchaseId);
    const uid = toObjectId(receiptEntry.recordedBy);
    if (!bid || !pid || !uid) return null;
    const doc = await Purchase.findOneAndUpdate(
      {
        _id: pid,
        businessId: bid,
        stockStatus: expectedStockStatus,
      },
      {
        $set: {
          items: nextItems.map((i) => ({ ...i, productId: toObjectId(i.productId)! })),
          stockStatus: nextStockStatus,
        },
        $push: {
          receiptHistory: {
            id: receiptEntry.id,
            receivedDate: receiptEntry.receivedDate,
            recordedBy: uid,
            recordedByName: receiptEntry.recordedByName,
            ...(receiptEntry.notes ? { notes: receiptEntry.notes } : {}),
            lines: receiptEntry.lines.map((l) => ({
              ...l,
              productId: toObjectId(l.productId)!,
            })),
            createdAt: receiptEntry.createdAt,
          },
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapPurchase(doc) : null;
  },

  async cancelPurchaseAtomic(businessId, purchaseId, cancelledBy, cancelledAt, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(purchaseId);
    const uid = toObjectId(cancelledBy);
    if (!bid || !pid || !uid) return null;
    const doc = await Purchase.findOneAndUpdate(
      { _id: pid, businessId: bid, stockStatus: { $in: ['DRAFT', 'PENDING'] } },
      { $set: { stockStatus: 'CANCELLED', cancelledBy: uid, cancelledAt } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapPurchase(doc) : null;
  },

  async createPurchaseMovements(businessId, entries, session) {
    if (entries.length === 0) return;
    const bid = toObjectId(businessId);
    if (!bid) return;
    await StockMovement.insertMany(
      entries.map((entry) => ({
        businessId: bid,
        productId: toObjectId(entry.productId)!,
        movementType: 'PURCHASE_IN',
        quantityDelta: entry.quantityDelta,
        resultingQuantity: entry.resultingQuantity,
        sourceType: 'Purchase',
        sourceId: toObjectId(entry.sourceId)!,
        actorStaffId: toObjectId(entry.actorStaffId)!,
        reference: entry.reference,
        reason: entry.reason,
        occurredAt: entry.occurredAt,
      })),
      session ? { session } : {},
    );
  },

  async createAuditLog(entry, session) {
    const bid = toObjectId(entry.businessId);
    if (!bid) return;
    await AuditLog.create(
      [
        {
          businessId: bid,
          staffUserId: entry.staffUserId ? toObjectId(entry.staffUserId) : null,
          category: entry.category,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          details: entry.details,
          metadata: sanitizeAuditMetadata(entry.metadata),
          ipAddress: entry.ipAddress ?? '',
        },
      ],
      session ? { session } : {},
    );
  },
};

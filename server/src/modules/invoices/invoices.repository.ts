import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Beat,
  Customer,
  Invoice,
  Product,
  StockMovement,
  type IInvoice,
  type IInvoiceCustomerSnapshot,
  type InvoiceCustomerType,
  type InvoicePaymentMethod,
  type InvoicePaymentStatus,
  type InvoiceStatus,
  type ProductStatus,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { InvoiceSortField, ListInvoicesQuery } from './invoices.schemas';

export interface InvoiceItemDTO {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  standardPricePaise: number;
  priceOverriddenBy?: string;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxablePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface InvoiceCustomerSnapshotDTO {
  customerCode: string;
  name: string;
  phone: string;
  gstin?: string;
  address?: string;
  customerType: InvoiceCustomerType;
  beatId?: string;
  beatCode?: string;
  beatName?: string;
}

export interface InvoiceDTO {
  id: string;
  invoiceNumber: string;
  customerId: string | null;
  customerSnapshot: InvoiceCustomerSnapshotDTO;
  invoiceDate: string;
  businessDateKey: string;
  items: InvoiceItemDTO[];
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  initialPaymentMethod: InvoicePaymentMethod;
  invoiceStatus: InvoiceStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: InvoicePaymentStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRecord extends InvoiceDTO {
  businessId: string;
}

export interface InvoiceSummaryCounts {
  totalCount: number;
  totalSalesPaise: number;
  paidCount: number;
  paidPercent: number;
  partialCount: number;
  partialPercent: number;
  pendingCount: number;
  pendingBalancePaise: number;
}

export interface PaginatedInvoicesResult {
  items: InvoiceRecord[];
  totalItems: number;
  summary: InvoiceSummaryCounts;
}

export interface CustomerLookupRecord {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  gstin?: string;
  address?: string;
  customerType: 'RETAIL' | 'WHOLESALE';
  status: 'ACTIVE' | 'INACTIVE';
  beatId?: string | null;
  beatCode?: string;
  beatName?: string;
}

export interface ProductLookupRecord {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  sellingPricePaise: number;
  taxRatePercent: number;
  availableStock: number;
  status: ProductStatus;
}

export interface CreateInvoiceRecordInput {
  invoiceNumber: string;
  customerId: string | null;
  customerSnapshot: InvoiceCustomerSnapshotDTO;
  invoiceDate: Date;
  businessDateKey: string;
  items: InvoiceItemDTO[];
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  initialPaymentMethod: InvoicePaymentMethod;
  createdBy: string;
  createdByName: string;
}

export interface StockMovementEntryInput {
  productId: string;
  movementType: 'SALE_OUT' | 'SALE_CANCEL_IN';
  quantityDelta: number;
  resultingQuantity: number;
  sourceId: string;
  actorStaffId: string;
  reference: string;
  reason: string;
  occurredAt: Date;
}

export interface InvoicesRepository {
  findActiveOrAnyCustomerById(
    businessId: string,
    customerId: string,
    session?: ClientSession,
  ): Promise<CustomerLookupRecord | null>;
  findProductById(
    businessId: string,
    productId: string,
    session?: ClientSession,
  ): Promise<ProductLookupRecord | null>;
  /**
   * Atomically decrements stock only if product is ACTIVE and has sufficient stock.
   * Returns updated `availableStock`, or `null` when insufficient stock / inactive / missing.
   */
  decrementProductStockAtomic(
    businessId: string,
    productId: string,
    quantity: number,
    session?: ClientSession,
  ): Promise<number | null>;
  incrementProductStockAtomic(
    businessId: string,
    productId: string,
    quantity: number,
    session?: ClientSession,
  ): Promise<number | null>;
  createInvoice(
    businessId: string,
    data: CreateInvoiceRecordInput,
    session?: ClientSession,
  ): Promise<InvoiceRecord>;
  listInvoices(businessId: string, query: ListInvoicesQuery): Promise<PaginatedInvoicesResult>;
  findInvoiceById(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<InvoiceRecord | null>;
  markInvoiceCancelled(
    businessId: string,
    invoiceId: string,
    cancelledBy: string,
    cancelledAt: Date,
    reason: string | null,
    session?: ClientSession,
  ): Promise<InvoiceRecord | null>;
  createStockMovements(
    businessId: string,
    entries: readonly StockMovementEntryInput[],
    session?: ClientSession,
  ): Promise<void>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapCustomerSnapshot = (snap: IInvoiceCustomerSnapshot): InvoiceCustomerSnapshotDTO => ({
  customerCode: snap.customerCode,
  name: snap.name,
  phone: snap.phone,
  ...(snap.gstin ? { gstin: snap.gstin } : {}),
  ...(snap.address ? { address: snap.address } : {}),
  customerType: snap.customerType,
  ...(snap.beatId ? { beatId: snap.beatId.toString() } : {}),
  ...(snap.beatCode ? { beatCode: snap.beatCode } : {}),
  ...(snap.beatName ? { beatName: snap.beatName } : {}),
});

const mapInvoice = (doc: IInvoice): InvoiceRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  invoiceNumber: doc.invoiceNumber,
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerSnapshot: mapCustomerSnapshot(doc.customerSnapshot),
  invoiceDate: doc.invoiceDate.toISOString(),
  businessDateKey: doc.businessDateKey,
  items: doc.items.map((item) => ({
    productId: item.productId.toString(),
    productName: item.productName,
    sku: item.sku,
    category: item.category,
    unit: item.unit,
    quantity: item.quantity,
    unitPricePaise: item.unitPricePaise,
    standardPricePaise: item.standardPricePaise,
    ...(item.priceOverriddenBy ? { priceOverriddenBy: item.priceOverriddenBy.toString() } : {}),
    taxRatePercent: item.taxRatePercent,
    lineSubtotalPaise: item.lineSubtotalPaise,
    lineDiscountPaise: item.lineDiscountPaise,
    lineTaxablePaise: item.lineTaxablePaise,
    lineTaxPaise: item.lineTaxPaise,
    lineTotalPaise: item.lineTotalPaise,
  })),
  subtotalPaise: doc.subtotalPaise,
  discountPaise: doc.discountPaise,
  taxableAmountPaise: doc.taxableAmountPaise,
  taxPaise: doc.taxPaise,
  grandTotalPaise: doc.grandTotalPaise,
  initialPaymentMethod: doc.initialPaymentMethod,
  invoiceStatus: doc.invoiceStatus,
  cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
  cancelReason: doc.cancelReason ?? null,
  amountPaidPaise: doc.amountPaidPaise,
  returnedCreditPaise: doc.returnedCreditPaise,
  effectiveBalanceDuePaise: doc.effectiveBalanceDuePaise,
  paymentStatus: doc.paymentStatus,
  createdBy: doc.createdBy.toString(),
  createdByName: doc.createdByName,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

const SORT_FIELD_MAP: Record<InvoiceSortField, string> = {
  invoiceDate: 'invoiceDate',
  grandTotal: 'grandTotalPaise',
  invoiceNumber: 'invoiceNumber',
};

const EMPTY_SUMMARY: InvoiceSummaryCounts = {
  totalCount: 0,
  totalSalesPaise: 0,
  paidCount: 0,
  paidPercent: 0,
  partialCount: 0,
  partialPercent: 0,
  pendingCount: 0,
  pendingBalancePaise: 0,
};

export const mongooseInvoicesRepository: InvoicesRepository = {
  async findActiveOrAnyCustomerById(businessId, customerId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(customerId);
    if (!bid || !cid) return null;
    const q = Customer.findOne({ _id: cid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    let beatCode: string | undefined;
    let beatName: string | undefined;
    const beatIdStr = doc.beatId ? doc.beatId.toString() : null;
    if (doc.beatId) {
      const bq = Beat.findOne(
        { _id: doc.beatId, businessId: bid },
        { beatCode: 1, name: 1 },
      ).lean();
      if (session) bq.session(session);
      const beatDoc = await bq;
      if (beatDoc) {
        beatCode = beatDoc.beatCode;
        beatName = beatDoc.name;
      }
    }
    return {
      id: doc._id.toString(),
      customerCode: doc.customerCode,
      name: doc.name,
      phone: doc.phone,
      ...(doc.gstin ? { gstin: doc.gstin } : {}),
      ...(doc.address ? { address: doc.address } : {}),
      customerType: doc.customerType,
      status: doc.status,
      beatId: beatIdStr,
      ...(beatCode ? { beatCode } : {}),
      ...(beatName ? { beatName } : {}),
    };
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
      category: doc.category,
      unit: doc.unit,
      sellingPricePaise: doc.sellingPricePaise,
      taxRatePercent: doc.taxRatePercent,
      availableStock: doc.availableStock,
      status: doc.status,
    };
  },

  async decrementProductStockAtomic(businessId, productId, quantity, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const doc = await Product.findOneAndUpdate(
      {
        _id: pid,
        businessId: bid,
        status: 'ACTIVE',
        availableStock: { $gte: quantity },
      },
      { $inc: { availableStock: -quantity } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? doc.availableStock : null;
  },

  async incrementProductStockAtomic(businessId, productId, quantity, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const doc = await Product.findOneAndUpdate(
      { _id: pid, businessId: bid },
      { $inc: { availableStock: quantity } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? doc.availableStock : null;
  },

  async createInvoice(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.createdBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for invoice creation');

    const [doc] = await Invoice.create(
      [
        {
          businessId: bid,
          invoiceNumber: data.invoiceNumber,
          customerId: data.customerId ? toObjectId(data.customerId) : null,
          customerSnapshot: {
            customerCode: data.customerSnapshot.customerCode,
            name: data.customerSnapshot.name,
            phone: data.customerSnapshot.phone,
            ...(data.customerSnapshot.gstin ? { gstin: data.customerSnapshot.gstin } : {}),
            ...(data.customerSnapshot.address ? { address: data.customerSnapshot.address } : {}),
            customerType: data.customerSnapshot.customerType,
            ...(data.customerSnapshot.beatId
              ? { beatId: toObjectId(data.customerSnapshot.beatId)! }
              : {}),
            ...(data.customerSnapshot.beatCode ? { beatCode: data.customerSnapshot.beatCode } : {}),
            ...(data.customerSnapshot.beatName ? { beatName: data.customerSnapshot.beatName } : {}),
          },
          invoiceDate: data.invoiceDate,
          businessDateKey: data.businessDateKey,
          items: data.items.map((item) => ({
            productId: toObjectId(item.productId)!,
            productName: item.productName,
            sku: item.sku,
            category: item.category,
            unit: item.unit,
            quantity: item.quantity,
            unitPricePaise: item.unitPricePaise,
            standardPricePaise: item.standardPricePaise,
            ...(item.priceOverriddenBy
              ? { priceOverriddenBy: toObjectId(item.priceOverriddenBy)! }
              : {}),
            taxRatePercent: item.taxRatePercent,
            lineSubtotalPaise: item.lineSubtotalPaise,
            lineDiscountPaise: item.lineDiscountPaise,
            lineTaxablePaise: item.lineTaxablePaise,
            lineTaxPaise: item.lineTaxPaise,
            lineTotalPaise: item.lineTotalPaise,
          })),
          subtotalPaise: data.subtotalPaise,
          discountPaise: data.discountPaise,
          taxableAmountPaise: data.taxableAmountPaise,
          taxPaise: data.taxPaise,
          grandTotalPaise: data.grandTotalPaise,
          initialPaymentMethod: data.initialPaymentMethod,
          invoiceStatus: 'ACTIVE',
          amountPaidPaise: 0,
          returnedCreditPaise: 0,
          effectiveBalanceDuePaise: data.grandTotalPaise,
          paymentStatus: data.grandTotalPaise === 0 ? 'PAID' : 'PENDING',
          createdBy: uid,
          createdByName: data.createdByName,
        },
      ],
      session ? { session } : {},
    );
    return mapInvoice(doc);
  },

  async listInvoices(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return { items: [], totalItems: 0, summary: { ...EMPTY_SUMMARY } };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.invoiceStatus) filter.invoiceStatus = query.invoiceStatus;
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.paymentMethod) filter.initialPaymentMethod = query.paymentMethod;
    if (query.customerId) {
      const cid = toObjectId(query.customerId);
      if (cid) filter.customerId = cid;
    }
    const andClauses: Record<string, unknown>[] = [];
    if (query.beatId === 'UNASSIGNED') {
      andClauses.push({
        $or: [
          { 'customerSnapshot.beatId': null },
          { 'customerSnapshot.beatId': { $exists: false } },
        ],
      });
    } else if (query.beatId) {
      const beatOid = toObjectId(query.beatId);
      if (beatOid) filter['customerSnapshot.beatId'] = beatOid;
    }
    if (query.fromDate || query.toDate) {
      const range: Record<string, string> = {};
      if (query.fromDate) range.$gte = query.fromDate;
      if (query.toDate) range.$lte = query.toDate;
      filter.businessDateKey = range;
    }
    if (query.search) {
      const pattern = escapeRegex(query.search);
      andClauses.push({
        $or: [
          { invoiceNumber: { $regex: pattern, $options: 'i' } },
          { 'customerSnapshot.name': { $regex: pattern, $options: 'i' } },
          { 'customerSnapshot.phone': { $regex: pattern, $options: 'i' } },
        ],
      });
    }
    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortField = SORT_FIELD_MAP[query.sortBy] ?? 'invoiceDate';
    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems, summaryRows] = await Promise.all([
      Invoice.find(filter)
        .sort({ [sortField]: sortDir, _id: -1 })
        .skip(skip)
        .limit(query.limit),
      Invoice.countDocuments(filter),
      Invoice.aggregate<{
        totalCount: number;
        totalSalesPaise: number;
        paidCount: number;
        partialCount: number;
        pendingCount: number;
        pendingBalancePaise: number;
      }>([
        { $match: { businessId: bid, invoiceStatus: 'ACTIVE' } },
        {
          $group: {
            _id: null,
            totalCount: { $sum: 1 },
            totalSalesPaise: {
              $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
            },
            paidCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'PAID'] }, 1, 0] } },
            partialCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'PARTIAL'] }, 1, 0] } },
            pendingCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'PENDING'] }, 1, 0] } },
            pendingBalancePaise: { $sum: '$effectiveBalanceDuePaise' },
          },
        },
      ]),
    ]);

    const raw = summaryRows[0];
    const pct = (count: number, total: number) =>
      total === 0 ? 0 : Math.round((count / total) * 100);

    return {
      items: docs.map(mapInvoice),
      totalItems,
      summary: raw
        ? {
            totalCount: raw.totalCount,
            totalSalesPaise: raw.totalSalesPaise,
            paidCount: raw.paidCount,
            paidPercent: pct(raw.paidCount, raw.totalCount),
            partialCount: raw.partialCount,
            partialPercent: pct(raw.partialCount, raw.totalCount),
            pendingCount: raw.pendingCount,
            pendingBalancePaise: raw.pendingBalancePaise,
          }
        : { ...EMPTY_SUMMARY },
    };
  },

  async findInvoiceById(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return null;
    const q = Invoice.findOne({ _id: iid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapInvoice(doc) : null;
  },

  async markInvoiceCancelled(businessId, invoiceId, cancelledBy, cancelledAt, reason, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    const uid = toObjectId(cancelledBy);
    if (!bid || !iid || !uid) return null;
    const doc = await Invoice.findOneAndUpdate(
      {
        _id: iid,
        businessId: bid,
        invoiceStatus: 'ACTIVE',
        amountPaidPaise: 0,
        returnedCreditPaise: 0,
      },
      {
        $set: {
          invoiceStatus: 'CANCELLED',
          cancelledAt,
          cancelledBy: uid,
          cancelReason: reason,
          effectiveBalanceDuePaise: 0,
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapInvoice(doc) : null;
  },

  async createStockMovements(businessId, entries, session) {
    if (entries.length === 0) return;
    const bid = toObjectId(businessId);
    if (!bid) throw new Error('Invalid businessId for stock movements');
    await StockMovement.insertMany(
      entries.map((entry) => ({
        businessId: bid,
        productId: toObjectId(entry.productId)!,
        movementType: entry.movementType,
        quantityDelta: entry.quantityDelta,
        resultingQuantity: entry.resultingQuantity,
        sourceType: 'Invoice',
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

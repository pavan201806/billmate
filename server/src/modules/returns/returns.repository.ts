import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  CreditAdjustment,
  Invoice,
  PaymentAllocation,
  Product,
  Refund,
  SalesReturn,
  StockMovement,
  type IInvoice,
  type IRefund,
  type ISalesReturn,
  type InvoicePaymentMethod,
  type InvoicePaymentStatus,
  type RefundStatusCode,
  type RestockStatusCode,
  type ReturnConditionCode,
  type ReturnReasonCode,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { ListRefundsQuery, ListReturnsQuery } from './returns.schemas';

export interface SalesReturnItemDTO {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  originalQuantity: number;
  previouslyReturnedQuantity: number;
  returnQuantity: number;
  unitSellingPricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
  condition: ReturnConditionCode;
  restock: boolean;
  restockApplied: boolean;
}

export interface SalesReturnDTO {
  id: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string | null;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  returnDate: string;
  reason: ReturnReasonCode;
  notes?: string;
  items: SalesReturnItemDTO[];
  totalReturnQuantity: number;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  returnTotalPaise: number;
  outstandingAdjustmentPaise: number;
  refundableCapPaise: number;
  refundedAmountPaise: number;
  returnStatus: 'CONFIRMED';
  refundStatus: RefundStatusCode;
  restockStatus: RestockStatusCode;
  createdBy: string;
  createdAt: string;
}

export interface RefundDTO {
  id: string;
  refundReference: string;
  returnId: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string;
  amountPaise: number;
  refundMethod: InvoicePaymentMethod;
  refundDate: string;
  transactionReference?: string;
  notes?: string;
  processedBy: string;
  createdAt: string;
}

export interface ReturnsSummaryCounts {
  totalReturns: number;
  totalReturnedQuantity: number;
  totalRefundedPaise: number;
  pendingRefundCount: number;
  pendingRefundAmountPaise: number;
}

export interface ReturnInvoiceLookup {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string | null;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  grandTotalPaise: number;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  invoiceStatus: 'ACTIVE' | 'CANCELLED';
  items: Array<{
    productId: string;
    productName: string;
    sku: string;
    unit: string;
    quantity: number;
    unitPricePaise: number;
    taxRatePercent: number;
    lineSubtotalPaise: number;
    lineDiscountPaise: number;
    lineTaxPaise: number;
    lineTotalPaise: number;
  }>;
}

export interface ReturnsRepository {
  listReturns(
    businessId: string,
    query: ListReturnsQuery,
  ): Promise<{ items: SalesReturnDTO[]; totalItems: number; summary: ReturnsSummaryCounts }>;
  findReturnById(
    businessId: string,
    returnId: string,
    session?: ClientSession,
  ): Promise<SalesReturnDTO | null>;
  listRefunds(
    businessId: string,
    query: ListRefundsQuery,
  ): Promise<{ items: RefundDTO[]; totalItems: number }>;
  findInvoiceForReturn(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<ReturnInvoiceLookup | null>;
  listReturnsForInvoice(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<SalesReturnDTO[]>;
  sumAllocatedForInvoice(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<number>;
  sumCreditAdjustmentsForInvoice(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<number>;
  sumRefundsForInvoice(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<number>;
  sumRefundsForReturn(
    businessId: string,
    returnId: string,
    session?: ClientSession,
  ): Promise<number>;
  lockAndUpdateInvoiceCreditAtomic(
    businessId: string,
    invoiceId: string,
    expectedReturnedCreditPaise: number,
    nextReturnedCreditPaise: number,
    nextEffectiveBalanceDuePaise: number,
    nextPaymentStatus: InvoicePaymentStatus,
    session?: ClientSession,
  ): Promise<boolean>;
  incrementProductStockForRestock(
    businessId: string,
    productId: string,
    quantity: number,
    session?: ClientSession,
  ): Promise<number | null>;
  createSalesReturn(
    businessId: string,
    data: Omit<SalesReturnDTO, 'id' | 'createdAt' | 'createdBy'> & {
      createdBy: string;
      createdByName: string;
    },
    session?: ClientSession,
  ): Promise<SalesReturnDTO>;
  createCreditAdjustment(
    businessId: string,
    data: {
      returnId: string;
      returnNumber: string;
      invoiceId: string;
      amountPaise: number;
      outstandingReductionPaise: number;
      refundableExcessPaise: number;
      adjustmentDate: string;
    },
    session?: ClientSession,
  ): Promise<void>;
  createRestockMovements(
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
  createRefund(
    businessId: string,
    data: Omit<RefundDTO, 'id' | 'createdAt' | 'processedBy'> & {
      processedBy: string;
      processedByName: string;
    },
    session?: ClientSession,
  ): Promise<RefundDTO>;
  updateReturnRefundSummaryAtomic(
    businessId: string,
    returnId: string,
    expectedRefundedPaise: number,
    nextRefundedPaise: number,
    nextRefundStatus: RefundStatusCode,
    session?: ClientSession,
  ): Promise<SalesReturnDTO | null>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapReturn = (doc: ISalesReturn): SalesReturnDTO => ({
  id: doc._id.toString(),
  returnNumber: doc.returnNumber,
  invoiceId: doc.invoiceId.toString(),
  invoiceNumber: doc.invoiceNumber,
  invoiceDate: doc.invoiceDate.toISOString(),
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerCode: doc.customerSnapshot.customerCode,
  customerName: doc.customerSnapshot.name,
  customerPhone: doc.customerSnapshot.phone,
  returnDate: doc.returnDate,
  reason: doc.reason,
  ...(doc.notes ? { notes: doc.notes } : {}),
  items: doc.items.map((i) => ({
    productId: i.productId.toString(),
    productName: i.productName,
    sku: i.sku,
    unit: i.unit,
    originalQuantity: i.originalQuantity,
    previouslyReturnedQuantity: i.previouslyReturnedQuantity,
    returnQuantity: i.returnQuantity,
    unitSellingPricePaise: i.unitSellingPricePaise,
    taxRatePercent: i.taxRatePercent,
    lineSubtotalPaise: i.lineSubtotalPaise,
    lineDiscountPaise: i.lineDiscountPaise,
    lineTaxPaise: i.lineTaxPaise,
    lineTotalPaise: i.lineTotalPaise,
    condition: i.condition,
    restock: i.restock,
    restockApplied: i.restockApplied,
  })),
  totalReturnQuantity: doc.totalReturnQuantity,
  subtotalPaise: doc.subtotalPaise,
  discountPaise: doc.discountPaise,
  taxPaise: doc.taxPaise,
  returnTotalPaise: doc.returnTotalPaise,
  outstandingAdjustmentPaise: doc.outstandingAdjustmentPaise,
  refundableCapPaise: doc.refundableCapPaise,
  refundedAmountPaise: doc.refundedAmountPaise,
  returnStatus: doc.returnStatus,
  refundStatus: doc.refundStatus,
  restockStatus: doc.restockStatus,
  createdBy: doc.createdByName,
  createdAt: doc.createdAt.toISOString(),
});

const mapRefund = (doc: IRefund): RefundDTO => ({
  id: doc._id.toString(),
  refundReference: doc.refundReference,
  returnId: doc.returnId.toString(),
  returnNumber: doc.returnNumber,
  invoiceId: doc.invoiceId.toString(),
  invoiceNumber: doc.invoiceNumber,
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerName: doc.customerName,
  amountPaise: doc.amountPaise,
  refundMethod: doc.refundMethod,
  refundDate: doc.refundDate,
  ...(doc.transactionReference ? { transactionReference: doc.transactionReference } : {}),
  ...(doc.notes ? { notes: doc.notes } : {}),
  processedBy: doc.processedByName,
  createdAt: doc.createdAt.toISOString(),
});

const mapInvoice = (doc: IInvoice): ReturnInvoiceLookup => ({
  id: doc._id.toString(),
  invoiceNumber: doc.invoiceNumber,
  invoiceDate: doc.invoiceDate.toISOString(),
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerCode: doc.customerSnapshot.customerCode,
  customerName: doc.customerSnapshot.name,
  customerPhone: doc.customerSnapshot.phone,
  grandTotalPaise: doc.grandTotalPaise,
  amountPaidPaise: doc.amountPaidPaise,
  returnedCreditPaise: doc.returnedCreditPaise,
  effectiveBalanceDuePaise: doc.effectiveBalanceDuePaise,
  invoiceStatus: doc.invoiceStatus,
  items: doc.items.map((i) => ({
    productId: i.productId.toString(),
    productName: i.productName,
    sku: i.sku,
    unit: i.unit,
    quantity: i.quantity,
    unitPricePaise: i.unitPricePaise,
    taxRatePercent: i.taxRatePercent,
    lineSubtotalPaise: i.lineSubtotalPaise,
    lineDiscountPaise: i.lineDiscountPaise,
    lineTaxPaise: i.lineTaxPaise,
    lineTotalPaise: i.lineTotalPaise,
  })),
});

export const mongooseReturnsRepository: ReturnsRepository = {
  async listReturns(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: {
          totalReturns: 0,
          totalReturnedQuantity: 0,
          totalRefundedPaise: 0,
          pendingRefundCount: 0,
          pendingRefundAmountPaise: 0,
        },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.refundStatus) filter.refundStatus = query.refundStatus;
    if (query.invoiceId) {
      const iid = toObjectId(query.invoiceId);
      if (iid) filter.invoiceId = iid;
    }
    if (query.fromDate || query.toDate) {
      const cond: Record<string, string> = {};
      if (query.fromDate) cond.$gte = query.fromDate;
      if (query.toDate) cond.$lte = query.toDate;
      filter.returnDate = cond;
    }
    if (query.search?.trim()) {
      const safe = escapeRegex(query.search.trim());
      filter.$or = [
        { returnNumber: { $regex: safe, $options: 'i' } },
        { invoiceNumber: { $regex: safe, $options: 'i' } },
        { 'customerSnapshot.name': { $regex: safe, $options: 'i' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems, allReturns, refundSumRows] = await Promise.all([
      SalesReturn.find(filter)
        .sort({ returnDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(query.limit),
      SalesReturn.countDocuments(filter),
      SalesReturn.find(
        { businessId: bid },
        { totalReturnQuantity: 1, refundableCapPaise: 1, refundedAmountPaise: 1, refundStatus: 1 },
      ).lean(),
      Refund.aggregate<{ total: number }>([
        { $match: { businessId: bid } },
        { $group: { _id: null, total: { $sum: '$amountPaise' } } },
      ]),
    ]);

    let totalReturnedQuantity = 0;
    let pendingRefundCount = 0;
    let pendingRefundAmountPaise = 0;
    for (const r of allReturns) {
      totalReturnedQuantity += r.totalReturnQuantity;
      const pending = Math.max(0, r.refundableCapPaise - r.refundedAmountPaise);
      if (pending > 0) {
        pendingRefundCount += 1;
        pendingRefundAmountPaise += pending;
      }
    }

    return {
      items: docs.map(mapReturn),
      totalItems,
      summary: {
        totalReturns: allReturns.length,
        totalReturnedQuantity,
        totalRefundedPaise: refundSumRows[0]?.total ?? 0,
        pendingRefundCount,
        pendingRefundAmountPaise,
      },
    };
  },

  async findReturnById(businessId, returnId, session) {
    const bid = toObjectId(businessId);
    const rid = toObjectId(returnId);
    if (!bid || !rid) return null;
    const q = SalesReturn.findOne({ _id: rid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapReturn(doc) : null;
  },

  async listRefunds(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) return { items: [], totalItems: 0 };
    const filter: Record<string, unknown> = { businessId: bid };
    if (query.invoiceId) {
      const iid = toObjectId(query.invoiceId);
      if (iid) filter.invoiceId = iid;
    }
    if (query.returnId) {
      const rid = toObjectId(query.returnId);
      if (rid) filter.returnId = rid;
    }
    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      Refund.find(filter).sort({ refundDate: -1, createdAt: -1 }).skip(skip).limit(query.limit),
      Refund.countDocuments(filter),
    ]);
    return { items: docs.map(mapRefund), totalItems };
  },

  async findInvoiceForReturn(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return null;
    const q = Invoice.findOne({ _id: iid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapInvoice(doc) : null;
  },

  async listReturnsForInvoice(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return [];
    const q = SalesReturn.find({ businessId: bid, invoiceId: iid });
    if (session) q.session(session);
    const docs = await q;
    return docs.map(mapReturn);
  },

  async sumAllocatedForInvoice(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return 0;
    const agg = PaymentAllocation.aggregate<{ total: number }>([
      { $match: { businessId: bid, invoiceId: iid } },
      { $group: { _id: null, total: { $sum: '$allocatedAmountPaise' } } },
    ]);
    if (session) agg.session(session);
    return (await agg)[0]?.total ?? 0;
  },

  async sumCreditAdjustmentsForInvoice(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return 0;
    const agg = CreditAdjustment.aggregate<{ total: number }>([
      { $match: { businessId: bid, invoiceId: iid } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]);
    if (session) agg.session(session);
    return (await agg)[0]?.total ?? 0;
  },

  async sumRefundsForInvoice(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return 0;
    const agg = Refund.aggregate<{ total: number }>([
      { $match: { businessId: bid, invoiceId: iid } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]);
    if (session) agg.session(session);
    return (await agg)[0]?.total ?? 0;
  },

  async sumRefundsForReturn(businessId, returnId, session) {
    const bid = toObjectId(businessId);
    const rid = toObjectId(returnId);
    if (!bid || !rid) return 0;
    const agg = Refund.aggregate<{ total: number }>([
      { $match: { businessId: bid, returnId: rid } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]);
    if (session) agg.session(session);
    return (await agg)[0]?.total ?? 0;
  },

  async lockAndUpdateInvoiceCreditAtomic(
    businessId,
    invoiceId,
    expectedReturnedCreditPaise,
    nextReturnedCreditPaise,
    nextEffectiveBalanceDuePaise,
    nextPaymentStatus,
    session,
  ) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return false;
    const res = await Invoice.updateOne(
      {
        _id: iid,
        businessId: bid,
        invoiceStatus: 'ACTIVE',
        returnedCreditPaise: expectedReturnedCreditPaise,
      },
      {
        $set: {
          returnedCreditPaise: nextReturnedCreditPaise,
          effectiveBalanceDuePaise: nextEffectiveBalanceDuePaise,
          paymentStatus: nextPaymentStatus,
        },
      },
      session ? { session } : {},
    );
    return res.matchedCount > 0;
  },

  async incrementProductStockForRestock(businessId, productId, quantity, session) {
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

  async createSalesReturn(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.createdBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for sales return');
    const [doc] = await SalesReturn.create(
      [
        {
          businessId: bid,
          returnNumber: data.returnNumber,
          invoiceId: toObjectId(data.invoiceId)!,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: new Date(data.invoiceDate),
          customerId: data.customerId ? toObjectId(data.customerId) : null,
          customerSnapshot: {
            customerCode: data.customerCode,
            name: data.customerName,
            phone: data.customerPhone,
          },
          returnDate: data.returnDate,
          reason: data.reason,
          ...(data.notes ? { notes: data.notes } : {}),
          items: data.items.map((i) => ({ ...i, productId: toObjectId(i.productId)! })),
          totalReturnQuantity: data.totalReturnQuantity,
          subtotalPaise: data.subtotalPaise,
          discountPaise: data.discountPaise,
          taxPaise: data.taxPaise,
          returnTotalPaise: data.returnTotalPaise,
          outstandingAdjustmentPaise: data.outstandingAdjustmentPaise,
          refundableCapPaise: data.refundableCapPaise,
          refundedAmountPaise: 0,
          returnStatus: 'CONFIRMED',
          refundStatus: data.refundStatus,
          restockStatus: data.restockStatus,
          createdBy: uid,
          createdByName: data.createdByName,
        },
      ],
      session ? { session } : {},
    );
    return mapReturn(doc);
  },

  async createCreditAdjustment(businessId, data, session) {
    const bid = toObjectId(businessId);
    if (!bid) return;
    await CreditAdjustment.create(
      [
        {
          businessId: bid,
          returnId: toObjectId(data.returnId)!,
          returnNumber: data.returnNumber,
          invoiceId: toObjectId(data.invoiceId)!,
          amountPaise: data.amountPaise,
          outstandingReductionPaise: data.outstandingReductionPaise,
          refundableExcessPaise: data.refundableExcessPaise,
          adjustmentDate: data.adjustmentDate,
        },
      ],
      session ? { session } : {},
    );
  },

  async createRestockMovements(businessId, entries, session) {
    if (entries.length === 0) return;
    const bid = toObjectId(businessId);
    if (!bid) return;
    await StockMovement.insertMany(
      entries.map((e) => ({
        businessId: bid,
        productId: toObjectId(e.productId)!,
        // Canonical Task 1 StockMovement enum: RETURN_RESTOCK_IN
        movementType: 'RETURN_RESTOCK_IN',
        quantityDelta: e.quantityDelta,
        resultingQuantity: e.resultingQuantity,
        sourceType: 'SalesReturn',
        sourceId: toObjectId(e.sourceId)!,
        actorStaffId: toObjectId(e.actorStaffId)!,
        reference: e.reference,
        reason: e.reason,
        occurredAt: e.occurredAt,
      })),
      session ? { session } : {},
    );
  },

  async createRefund(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.processedBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for refund');
    const [doc] = await Refund.create(
      [
        {
          businessId: bid,
          refundReference: data.refundReference,
          returnId: toObjectId(data.returnId)!,
          returnNumber: data.returnNumber,
          invoiceId: toObjectId(data.invoiceId)!,
          invoiceNumber: data.invoiceNumber,
          customerId: data.customerId ? toObjectId(data.customerId) : null,
          customerName: data.customerName,
          amountPaise: data.amountPaise,
          refundMethod: data.refundMethod,
          refundDate: data.refundDate,
          ...(data.transactionReference ? { transactionReference: data.transactionReference } : {}),
          ...(data.notes ? { notes: data.notes } : {}),
          processedBy: uid,
          processedByName: data.processedByName,
        },
      ],
      session ? { session } : {},
    );
    return mapRefund(doc);
  },

  async updateReturnRefundSummaryAtomic(
    businessId,
    returnId,
    expectedRefundedPaise,
    nextRefundedPaise,
    nextRefundStatus,
    session,
  ) {
    const bid = toObjectId(businessId);
    const rid = toObjectId(returnId);
    if (!bid || !rid) return null;
    const doc = await SalesReturn.findOneAndUpdate(
      { _id: rid, businessId: bid, refundedAmountPaise: expectedRefundedPaise },
      { $set: { refundedAmountPaise: nextRefundedPaise, refundStatus: nextRefundStatus } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapReturn(doc) : null;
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

import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Invoice,
  Payment,
  PaymentAllocation,
  type IInvoice,
  type IPayment,
  type InvoiceCustomerType,
  type InvoicePaymentMethod,
  type InvoicePaymentStatus,
  type InvoiceStatus,
  type PaymentRecordStatus,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { ListPaymentsQuery } from './payments.schemas';

export interface PaymentAllocationDTO {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmountPaise: number;
}

export interface PaymentDTO {
  id: string;
  receiptReference: string;
  customerId: string | null;
  customerSnapshot: {
    customerCode: string;
    name: string;
    phone: string;
    customerType: InvoiceCustomerType;
    beatId?: string;
    beatCode?: string;
    beatName?: string;
  };
  amountPaise: number;
  paymentMethod: InvoicePaymentMethod;
  paymentDate: string;
  paidAt: string;
  transactionReference?: string;
  notes?: string;
  recordedBy: string;
  recordedByName: string;
  status: PaymentRecordStatus;
  allocations: PaymentAllocationDTO[];
  createdAt: string;
}

export interface PaymentRecord extends PaymentDTO {
  businessId: string;
}

export interface PaymentInvoiceSnapshot {
  id: string;
  businessId: string;
  invoiceNumber: string;
  customerId: string | null;
  customerSnapshot: {
    customerCode: string;
    name: string;
    phone: string;
    customerType: InvoiceCustomerType;
    beatId?: string;
    beatCode?: string;
    beatName?: string;
  };
  grandTotalPaise: number;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: InvoicePaymentStatus;
  invoiceStatus: InvoiceStatus;
}

export interface CollectionsSummaryDTO {
  totalOutstandingPaise: number;
  totalCollectedPaise: number;
  pendingCount: number;
  partialCount: number;
  outstandingInvoiceCount: number;
}

export interface CreatePaymentRecordInput {
  receiptReference: string;
  customerId: string | null;
  customerSnapshot: {
    customerCode: string;
    name: string;
    phone: string;
    customerType: InvoiceCustomerType;
    beatId?: string;
    beatCode?: string;
    beatName?: string;
  };
  amountPaise: number;
  paymentMethod: InvoicePaymentMethod;
  paymentDate: string;
  paidAt: Date;
  transactionReference?: string;
  notes?: string;
  recordedBy: string;
  recordedByName: string;
}

export interface PaymentsRepository {
  findInvoiceForPayment(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<PaymentInvoiceSnapshot | null>;
  sumAllocatedForInvoice(
    businessId: string,
    invoiceId: string,
    session?: ClientSession,
  ): Promise<number>;
  updateInvoicePaymentSummaryAtomic(
    businessId: string,
    invoiceId: string,
    expectedAmountPaidPaise: number,
    expectedReturnedCreditPaise: number,
    nextAmountPaidPaise: number,
    nextEffectiveBalanceDuePaise: number,
    nextPaymentStatus: InvoicePaymentStatus,
    session?: ClientSession,
  ): Promise<PaymentInvoiceSnapshot | null>;
  createPayment(
    businessId: string,
    data: CreatePaymentRecordInput,
    session?: ClientSession,
  ): Promise<Omit<PaymentRecord, 'allocations'>>;
  createAllocations(
    businessId: string,
    paymentId: string,
    allocations: readonly { invoiceId: string; allocatedAmountPaise: number }[],
    session?: ClientSession,
  ): Promise<void>;
  listPayments(
    businessId: string,
    query: ListPaymentsQuery,
  ): Promise<{ items: PaymentRecord[]; totalItems: number }>;
  findPaymentById(businessId: string, paymentId: string): Promise<PaymentRecord | null>;
  getCollectionsSummary(businessId: string): Promise<CollectionsSummaryDTO>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapInvoiceSnapshot = (doc: IInvoice): PaymentInvoiceSnapshot => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  invoiceNumber: doc.invoiceNumber,
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerSnapshot: {
    customerCode: doc.customerSnapshot.customerCode,
    name: doc.customerSnapshot.name,
    phone: doc.customerSnapshot.phone,
    customerType: doc.customerSnapshot.customerType,
    ...(doc.customerSnapshot.beatId ? { beatId: doc.customerSnapshot.beatId.toString() } : {}),
    ...(doc.customerSnapshot.beatCode ? { beatCode: doc.customerSnapshot.beatCode } : {}),
    ...(doc.customerSnapshot.beatName ? { beatName: doc.customerSnapshot.beatName } : {}),
  },
  grandTotalPaise: doc.grandTotalPaise,
  amountPaidPaise: doc.amountPaidPaise,
  returnedCreditPaise: doc.returnedCreditPaise,
  effectiveBalanceDuePaise: doc.effectiveBalanceDuePaise,
  paymentStatus: doc.paymentStatus,
  invoiceStatus: doc.invoiceStatus,
});

const mapPaymentBase = (doc: IPayment): Omit<PaymentRecord, 'allocations'> => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  receiptReference: doc.receiptReference,
  customerId: doc.customerId ? doc.customerId.toString() : null,
  customerSnapshot: {
    customerCode: doc.customerSnapshot.customerCode,
    name: doc.customerSnapshot.name,
    phone: doc.customerSnapshot.phone,
    customerType: doc.customerSnapshot.customerType,
    ...(doc.customerSnapshot.beatId ? { beatId: doc.customerSnapshot.beatId.toString() } : {}),
    ...(doc.customerSnapshot.beatCode ? { beatCode: doc.customerSnapshot.beatCode } : {}),
    ...(doc.customerSnapshot.beatName ? { beatName: doc.customerSnapshot.beatName } : {}),
  },
  amountPaise: doc.amountPaise,
  paymentMethod: doc.paymentMethod,
  paymentDate: doc.paymentDate,
  paidAt: doc.paidAt.toISOString(),
  ...(doc.transactionReference ? { transactionReference: doc.transactionReference } : {}),
  ...(doc.notes ? { notes: doc.notes } : {}),
  recordedBy: doc.recordedBy.toString(),
  recordedByName: doc.recordedByName,
  status: doc.status,
  createdAt: doc.createdAt.toISOString(),
});

const hydrateAllocations = async (
  businessId: Types.ObjectId,
  paymentIds: Types.ObjectId[],
): Promise<Map<string, PaymentAllocationDTO[]>> => {
  const result = new Map<string, PaymentAllocationDTO[]>();
  if (paymentIds.length === 0) return result;

  const allocDocs = await PaymentAllocation.find({
    businessId,
    paymentId: { $in: paymentIds },
  }).lean();

  const invoiceIds = Array.from(new Set(allocDocs.map((a) => a.invoiceId.toString()))).map(
    (id) => new Types.ObjectId(id),
  );
  const invoices = await Invoice.find(
    { businessId, _id: { $in: invoiceIds } },
    { invoiceNumber: 1 },
  ).lean();
  const invNumberMap = new Map(invoices.map((i) => [i._id.toString(), i.invoiceNumber]));

  for (const alloc of allocDocs) {
    const pid = alloc.paymentId.toString();
    const iid = alloc.invoiceId.toString();
    const list = result.get(pid) ?? [];
    list.push({
      invoiceId: iid,
      invoiceNumber: invNumberMap.get(iid) ?? 'UNKNOWN',
      allocatedAmountPaise: alloc.allocatedAmountPaise,
    });
    result.set(pid, list);
  }
  return result;
};

export const mongoosePaymentsRepository: PaymentsRepository = {
  async findInvoiceForPayment(businessId, invoiceId, session) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return null;
    const q = Invoice.findOne({ _id: iid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapInvoiceSnapshot(doc) : null;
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
    const rows = await agg;
    return rows[0]?.total ?? 0;
  },

  async updateInvoicePaymentSummaryAtomic(
    businessId,
    invoiceId,
    expectedAmountPaidPaise,
    expectedReturnedCreditPaise,
    nextAmountPaidPaise,
    nextEffectiveBalanceDuePaise,
    nextPaymentStatus,
    session,
  ) {
    const bid = toObjectId(businessId);
    const iid = toObjectId(invoiceId);
    if (!bid || !iid) return null;
    const doc = await Invoice.findOneAndUpdate(
      {
        _id: iid,
        businessId: bid,
        invoiceStatus: 'ACTIVE',
        amountPaidPaise: expectedAmountPaidPaise,
        returnedCreditPaise: expectedReturnedCreditPaise,
      },
      {
        $set: {
          amountPaidPaise: nextAmountPaidPaise,
          effectiveBalanceDuePaise: nextEffectiveBalanceDuePaise,
          paymentStatus: nextPaymentStatus,
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapInvoiceSnapshot(doc) : null;
  },

  async createPayment(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.recordedBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for payment creation');

    const [doc] = await Payment.create(
      [
        {
          businessId: bid,
          receiptReference: data.receiptReference,
          customerId: data.customerId ? toObjectId(data.customerId) : null,
          customerSnapshot: {
            customerCode: data.customerSnapshot.customerCode,
            name: data.customerSnapshot.name,
            phone: data.customerSnapshot.phone,
            customerType: data.customerSnapshot.customerType,
            ...(data.customerSnapshot.beatId
              ? { beatId: toObjectId(data.customerSnapshot.beatId)! }
              : {}),
            ...(data.customerSnapshot.beatCode ? { beatCode: data.customerSnapshot.beatCode } : {}),
            ...(data.customerSnapshot.beatName ? { beatName: data.customerSnapshot.beatName } : {}),
          },
          amountPaise: data.amountPaise,
          paymentMethod: data.paymentMethod,
          paymentDate: data.paymentDate,
          paidAt: data.paidAt,
          ...(data.transactionReference ? { transactionReference: data.transactionReference } : {}),
          ...(data.notes ? { notes: data.notes } : {}),
          recordedBy: uid,
          recordedByName: data.recordedByName,
          status: 'POSTED',
        },
      ],
      session ? { session } : {},
    );
    return mapPaymentBase(doc);
  },

  async createAllocations(businessId, paymentId, allocations, session) {
    if (allocations.length === 0) return;
    const bid = toObjectId(businessId);
    const pid = toObjectId(paymentId);
    if (!bid || !pid) throw new Error('Invalid identifiers for payment allocations');
    await PaymentAllocation.insertMany(
      allocations.map((alloc) => ({
        businessId: bid,
        paymentId: pid,
        invoiceId: toObjectId(alloc.invoiceId)!,
        allocatedAmountPaise: alloc.allocatedAmountPaise,
      })),
      session ? { session } : {},
    );
  },

  async listPayments(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) return { items: [], totalItems: 0 };

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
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
      const dateCond: Record<string, string> = {};
      if (query.fromDate) dateCond.$gte = query.fromDate;
      if (query.toDate) dateCond.$lte = query.toDate;
      filter.paymentDate = dateCond;
    }
    if (query.invoiceId) {
      const iid = toObjectId(query.invoiceId);
      if (iid) {
        const allocRows = await PaymentAllocation.find(
          { businessId: bid, invoiceId: iid },
          { paymentId: 1 },
        ).lean();
        filter._id = { $in: allocRows.map((a) => a.paymentId) };
      }
    }
    if (query.search?.trim()) {
      const safe = escapeRegex(query.search.trim());
      andClauses.push({
        $or: [
          { receiptReference: { $regex: safe, $options: 'i' } },
          { transactionReference: { $regex: safe, $options: 'i' } },
          { 'customerSnapshot.name': { $regex: safe, $options: 'i' } },
          { 'customerSnapshot.phone': { $regex: safe, $options: 'i' } },
        ],
      });
    }
    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      Payment.find(filter).sort({ paidAt: -1, _id: -1 }).skip(skip).limit(query.limit),
      Payment.countDocuments(filter),
    ]);

    const allocMap = await hydrateAllocations(
      bid,
      docs.map((d) => d._id),
    );
    const items = docs.map((d) => ({
      ...mapPaymentBase(d),
      allocations: allocMap.get(d._id.toString()) ?? [],
    }));
    return { items, totalItems };
  },

  async findPaymentById(businessId, paymentId) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(paymentId);
    if (!bid || !pid) return null;
    const doc = await Payment.findOne({ _id: pid, businessId: bid });
    if (!doc) return null;
    const allocMap = await hydrateAllocations(bid, [doc._id]);
    return {
      ...mapPaymentBase(doc),
      allocations: allocMap.get(doc._id.toString()) ?? [],
    };
  },

  async getCollectionsSummary(businessId) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        totalOutstandingPaise: 0,
        totalCollectedPaise: 0,
        pendingCount: 0,
        partialCount: 0,
        outstandingInvoiceCount: 0,
      };
    }

    const [invoiceAgg, paymentAgg] = await Promise.all([
      Invoice.aggregate<{
        totalOutstandingPaise: number;
        pendingCount: number;
        partialCount: number;
        outstandingInvoiceCount: number;
      }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            effectiveBalanceDuePaise: { $gt: 0 },
          },
        },
        {
          $group: {
            _id: null,
            totalOutstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
            pendingCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'PENDING'] }, 1, 0] } },
            partialCount: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'PARTIAL'] }, 1, 0] } },
            outstandingInvoiceCount: { $sum: 1 },
          },
        },
      ]),
      Payment.aggregate<{ totalCollectedPaise: number }>([
        { $match: { businessId: bid, status: 'POSTED' } },
        { $group: { _id: null, totalCollectedPaise: { $sum: '$amountPaise' } } },
      ]),
    ]);

    return {
      totalOutstandingPaise: invoiceAgg[0]?.totalOutstandingPaise ?? 0,
      totalCollectedPaise: paymentAgg[0]?.totalCollectedPaise ?? 0,
      pendingCount: invoiceAgg[0]?.pendingCount ?? 0,
      partialCount: invoiceAgg[0]?.partialCount ?? 0,
      outstandingInvoiceCount: invoiceAgg[0]?.outstandingInvoiceCount ?? 0,
    };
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

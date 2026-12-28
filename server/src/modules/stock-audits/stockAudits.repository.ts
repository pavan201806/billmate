import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Product,
  StockAdjustment,
  StockAudit,
  StockMovement,
  type IStockAdjustment,
  type IStockAudit,
  type ProductStatus,
  type StockAuditStatus,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { ListAdjustmentsQuery, ListAuditsQuery } from './stockAudits.schemas';

export interface StockAuditItemDTO {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  systemQuantity: number;
  physicalQuantity: number | null;
}

export interface StockAdjustmentDTO {
  id: string;
  auditId: string;
  auditReference: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  systemQtyBefore: number;
  physicalQuantity: number;
  difference: number;
  systemQtyAfter: number;
  adjustmentDate: string;
  reason?: string;
  appliedBy: string;
  createdAt: string;
}

export interface StockAuditDTO {
  id: string;
  auditReference: string;
  title?: string;
  auditDate: string;
  status: StockAuditStatus;
  notes?: string;
  items: StockAuditItemDTO[];
  adjustments: StockAdjustmentDTO[];
  createdBy: string;
  completedBy?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockAuditRecord extends StockAuditDTO {
  businessId: string;
}

export interface AuditProductLookup {
  id: string;
  name: string;
  sku: string;
  unit: string;
  availableStock: number;
  status: ProductStatus;
}

export interface AuditDashboardSummary {
  totalAudits: number;
  draftCount: number;
  completedCount: number;
  totalDiscrepancyProducts: number;
}

export interface StockAuditsRepository {
  listAudits(
    businessId: string,
    query: ListAuditsQuery,
  ): Promise<{ items: StockAuditRecord[]; totalItems: number; summary: AuditDashboardSummary }>;
  findAuditById(
    businessId: string,
    auditId: string,
    session?: ClientSession,
  ): Promise<StockAuditRecord | null>;
  findProductById(
    businessId: string,
    productId: string,
    session?: ClientSession,
  ): Promise<AuditProductLookup | null>;
  createAudit(
    businessId: string,
    data: {
      auditReference: string;
      title?: string;
      auditDate: string;
      notes?: string;
      items: StockAuditItemDTO[];
      createdBy: string;
      createdByName: string;
    },
    session?: ClientSession,
  ): Promise<StockAuditRecord>;
  updateDraftAudit(
    businessId: string,
    auditId: string,
    patch: { auditDate?: string; title?: string; notes?: string; items: StockAuditItemDTO[] },
    session?: ClientSession,
  ): Promise<StockAuditRecord | null>;
  applyProductDeltaAtomic(
    businessId: string,
    productId: string,
    expectedSystemQty: number,
    delta: number,
    session?: ClientSession,
  ): Promise<number | null>;
  completeAuditAtomic(
    businessId: string,
    auditId: string,
    completedBy: string,
    completedByName: string,
    completedAt: Date,
    session?: ClientSession,
  ): Promise<StockAuditRecord | null>;
  cancelAuditAtomic(
    businessId: string,
    auditId: string,
    cancelledBy: string,
    cancelledAt: Date,
    session?: ClientSession,
  ): Promise<StockAuditRecord | null>;
  createAdjustments(
    businessId: string,
    entries: readonly {
      auditId: string;
      auditReference: string;
      productId: string;
      productName: string;
      sku: string;
      unit: string;
      systemQtyBefore: number;
      physicalQuantity: number;
      difference: number;
      systemQtyAfter: number;
      adjustmentDate: string;
      reason?: string;
      appliedBy: string;
      appliedByName: string;
    }[],
    session?: ClientSession,
  ): Promise<StockAdjustmentDTO[]>;
  createAuditMovements(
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
  listAdjustments(
    businessId: string,
    query: ListAdjustmentsQuery,
  ): Promise<{ items: StockAdjustmentDTO[]; totalItems: number }>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapAdjustment = (doc: IStockAdjustment): StockAdjustmentDTO => ({
  id: doc._id.toString(),
  auditId: doc.auditId.toString(),
  auditReference: doc.auditReference,
  productId: doc.productId.toString(),
  productName: doc.productName,
  sku: doc.sku,
  unit: doc.unit,
  systemQtyBefore: doc.systemQtyBefore,
  physicalQuantity: doc.physicalQuantity,
  difference: doc.difference,
  systemQtyAfter: doc.systemQtyAfter,
  adjustmentDate: doc.adjustmentDate,
  ...(doc.reason ? { reason: doc.reason } : {}),
  appliedBy: doc.appliedByName,
  createdAt: doc.createdAt.toISOString(),
});

const mapAudit = (doc: IStockAudit, adjustments: StockAdjustmentDTO[] = []): StockAuditRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  auditReference: doc.auditReference,
  ...(doc.title ? { title: doc.title } : {}),
  auditDate: doc.auditDate,
  status: doc.status,
  ...(doc.notes ? { notes: doc.notes } : {}),
  items: doc.items.map((i) => ({
    productId: i.productId.toString(),
    productName: i.productName,
    sku: i.sku,
    unit: i.unit,
    systemQuantity: i.systemQuantity,
    physicalQuantity: i.physicalQuantity,
  })),
  adjustments,
  createdBy: doc.createdByName,
  ...(doc.completedByName ? { completedBy: doc.completedByName } : {}),
  ...(doc.completedAt ? { completedAt: doc.completedAt.toISOString() } : {}),
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

export const mongooseStockAuditsRepository: StockAuditsRepository = {
  async listAudits(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: { totalAudits: 0, draftCount: 0, completedCount: 0, totalDiscrepancyProducts: 0 },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status) filter.status = query.status;
    if (query.fromDate || query.toDate) {
      const cond: Record<string, string> = {};
      if (query.fromDate) cond.$gte = query.fromDate;
      if (query.toDate) cond.$lte = query.toDate;
      filter.auditDate = cond;
    }
    if (query.search?.trim()) {
      const safe = escapeRegex(query.search.trim());
      filter.$or = [
        { auditReference: { $regex: safe, $options: 'i' } },
        { title: { $regex: safe, $options: 'i' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems, allActiveAudits, adjCount] = await Promise.all([
      StockAudit.find(filter).sort({ auditDate: -1, createdAt: -1 }).skip(skip).limit(query.limit),
      StockAudit.countDocuments(filter),
      StockAudit.find({ businessId: bid }, { status: 1 }).lean(),
      StockAdjustment.countDocuments({ businessId: bid }),
    ]);

    const auditIds = docs.map((d) => d._id);
    const adjDocs =
      auditIds.length > 0
        ? await StockAdjustment.find({ businessId: bid, auditId: { $in: auditIds } })
        : [];
    const adjMap = new Map<string, StockAdjustmentDTO[]>();
    for (const a of adjDocs) {
      const k = a.auditId.toString();
      const list = adjMap.get(k) ?? [];
      list.push(mapAdjustment(a));
      adjMap.set(k, list);
    }

    return {
      items: docs.map((d) => mapAudit(d, adjMap.get(d._id.toString()) ?? [])),
      totalItems,
      summary: {
        totalAudits: allActiveAudits.length,
        draftCount: allActiveAudits.filter((a) => a.status === 'DRAFT').length,
        completedCount: allActiveAudits.filter((a) => a.status === 'COMPLETED').length,
        totalDiscrepancyProducts: adjCount,
      },
    };
  },

  async findAuditById(businessId, auditId, session) {
    const bid = toObjectId(businessId);
    const aid = toObjectId(auditId);
    if (!bid || !aid) return null;
    const q = StockAudit.findOne({ _id: aid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    const adjQ = StockAdjustment.find({ businessId: bid, auditId: aid });
    if (session) adjQ.session(session);
    const adjDocs = await adjQ;
    return mapAudit(doc, adjDocs.map(mapAdjustment));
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
      availableStock: doc.availableStock,
      status: doc.status,
    };
  },

  async createAudit(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.createdBy);
    if (!bid || !uid) throw new Error('Invalid identifiers for audit creation');
    const [doc] = await StockAudit.create(
      [
        {
          businessId: bid,
          auditReference: data.auditReference,
          ...(data.title ? { title: data.title } : {}),
          auditDate: data.auditDate,
          status: 'DRAFT',
          ...(data.notes ? { notes: data.notes } : {}),
          items: data.items.map((i) => ({ ...i, productId: toObjectId(i.productId)! })),
          createdBy: uid,
          createdByName: data.createdByName,
        },
      ],
      session ? { session } : {},
    );
    return mapAudit(doc, []);
  },

  async updateDraftAudit(businessId, auditId, patch, session) {
    const bid = toObjectId(businessId);
    const aid = toObjectId(auditId);
    if (!bid || !aid) return null;
    const setFields: Record<string, unknown> = {
      items: patch.items.map((i) => ({ ...i, productId: toObjectId(i.productId)! })),
    };
    if (patch.auditDate !== undefined) setFields.auditDate = patch.auditDate;
    if (patch.title !== undefined) setFields.title = patch.title;
    if (patch.notes !== undefined) setFields.notes = patch.notes;
    const doc = await StockAudit.findOneAndUpdate(
      { _id: aid, businessId: bid, status: 'DRAFT' },
      { $set: setFields },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapAudit(doc, []) : null;
  },

  async applyProductDeltaAtomic(businessId, productId, expectedSystemQty, delta, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const doc = await Product.findOneAndUpdate(
      { _id: pid, businessId: bid, status: 'ACTIVE', availableStock: expectedSystemQty },
      { $inc: { availableStock: delta } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? doc.availableStock : null;
  },

  async completeAuditAtomic(
    businessId,
    auditId,
    completedBy,
    completedByName,
    completedAt,
    session,
  ) {
    const bid = toObjectId(businessId);
    const aid = toObjectId(auditId);
    const uid = toObjectId(completedBy);
    if (!bid || !aid || !uid) return null;
    const doc = await StockAudit.findOneAndUpdate(
      { _id: aid, businessId: bid, status: 'DRAFT' },
      {
        $set: {
          status: 'COMPLETED',
          completedBy: uid,
          completedByName,
          completedAt,
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapAudit(doc, []) : null;
  },

  async cancelAuditAtomic(businessId, auditId, cancelledBy, cancelledAt, session) {
    const bid = toObjectId(businessId);
    const aid = toObjectId(auditId);
    const uid = toObjectId(cancelledBy);
    if (!bid || !aid || !uid) return null;
    const doc = await StockAudit.findOneAndUpdate(
      { _id: aid, businessId: bid, status: 'DRAFT' },
      { $set: { status: 'CANCELLED', cancelledBy: uid, cancelledAt } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapAudit(doc, []) : null;
  },

  async createAdjustments(businessId, entries, session) {
    if (entries.length === 0) return [];
    const bid = toObjectId(businessId);
    if (!bid) return [];
    const docs = await StockAdjustment.insertMany(
      entries.map((e) => ({
        businessId: bid,
        auditId: toObjectId(e.auditId)!,
        auditReference: e.auditReference,
        productId: toObjectId(e.productId)!,
        productName: e.productName,
        sku: e.sku,
        unit: e.unit,
        systemQtyBefore: e.systemQtyBefore,
        physicalQuantity: e.physicalQuantity,
        difference: e.difference,
        systemQtyAfter: e.systemQtyAfter,
        adjustmentDate: e.adjustmentDate,
        ...(e.reason ? { reason: e.reason } : {}),
        appliedBy: toObjectId(e.appliedBy)!,
        appliedByName: e.appliedByName,
      })),
      session ? { session } : {},
    );
    return docs.map((d) => mapAdjustment(d as unknown as IStockAdjustment));
  },

  async createAuditMovements(businessId, entries, session) {
    if (entries.length === 0) return;
    const bid = toObjectId(businessId);
    if (!bid) return;
    await StockMovement.insertMany(
      entries.map((e) => ({
        businessId: bid,
        productId: toObjectId(e.productId)!,
        movementType: 'AUDIT_ADJUSTMENT',
        quantityDelta: e.quantityDelta,
        resultingQuantity: e.resultingQuantity,
        sourceType: 'StockAudit',
        sourceId: toObjectId(e.sourceId)!,
        actorStaffId: toObjectId(e.actorStaffId)!,
        reference: e.reference,
        reason: e.reason,
        occurredAt: e.occurredAt,
      })),
      session ? { session } : {},
    );
  },

  async listAdjustments(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) return { items: [], totalItems: 0 };
    const filter: Record<string, unknown> = { businessId: bid };
    if (query.productId) {
      const pid = toObjectId(query.productId);
      if (pid) filter.productId = pid;
    }
    if (query.auditId) {
      const aid = toObjectId(query.auditId);
      if (aid) filter.auditId = aid;
    }
    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      StockAdjustment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      StockAdjustment.countDocuments(filter),
    ]);
    return { items: docs.map(mapAdjustment), totalItems };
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

import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Beat,
  Customer,
  Invoice,
  type BeatStatus,
  type CustomerStatus,
  type CustomerType,
  type ICustomer,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { CustomerSortField, ListCustomersQuery } from './customers.schemas';

export interface CustomerBeatSummaryDTO {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  assignedSalespersonName?: string;
  status: BeatStatus;
}

export interface CustomerDTO {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  openingBalancePaise: number;
  /**
   * Derived receivable balance.
   * (`openingBalancePaise + sum(active invoices effectiveBalanceDuePaise)`).
   */
  outstandingBalancePaise: number;
  beatId: string | null;
  beat?: CustomerBeatSummaryDTO;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSummaryCounts {
  total: number;
  active: number;
  inactiveCount: number;
  wholesale: number;
  retail: number;
  withDues: number;
  totalOutstandingPaise: number;
}

export interface CustomerRecord extends CustomerDTO {
  businessId: string;
  normalizedName: string;
}

export interface PaginatedCustomersResult {
  items: CustomerRecord[];
  totalItems: number;
  summary: CustomerSummaryCounts;
}

export interface CreateCustomerRecordInput {
  customerCode: string;
  name: string;
  normalizedName: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  openingBalancePaise: number;
  beatId?: string | null;
  actorStaffId: string;
}

export interface UpdateCustomerRecordInput {
  customerCode: string;
  name: string;
  normalizedName: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  beatId?: string | null;
  actorStaffId: string;
}

export interface CustomersRepository {
  findBeatById(
    businessId: string,
    beatId: string,
    session?: ClientSession,
  ): Promise<CustomerBeatSummaryDTO | null>;
  listCustomers(businessId: string, query: ListCustomersQuery): Promise<PaginatedCustomersResult>;
  findCustomerById(
    businessId: string,
    customerId: string,
    session?: ClientSession,
  ): Promise<CustomerRecord | null>;
  findCustomerByCode(
    businessId: string,
    customerCode: string,
    excludeCustomerId?: string,
    session?: ClientSession,
  ): Promise<CustomerRecord | null>;
  findCustomerByPhone(
    businessId: string,
    phone: string,
    excludeCustomerId?: string,
    session?: ClientSession,
  ): Promise<CustomerRecord | null>;
  createCustomer(
    businessId: string,
    data: CreateCustomerRecordInput,
    session?: ClientSession,
  ): Promise<CustomerRecord>;
  updateCustomer(
    businessId: string,
    customerId: string,
    data: UpdateCustomerRecordInput,
    session?: ClientSession,
  ): Promise<CustomerRecord | null>;
  setCustomerStatus(
    businessId: string,
    customerId: string,
    status: CustomerStatus,
    actorStaffId: string,
    session?: ClientSession,
  ): Promise<CustomerRecord | null>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const computeInvoiceDuesByCustomer = async (
  businessId: Types.ObjectId,
  customerIds?: Types.ObjectId[],
): Promise<Map<string, number>> => {
  const match: Record<string, unknown> = {
    businessId,
    invoiceStatus: 'ACTIVE',
    effectiveBalanceDuePaise: { $gt: 0 },
    customerId: customerIds ? { $in: customerIds } : { $ne: null },
  };
  const rows = await Invoice.aggregate<{ _id: Types.ObjectId; duePaise: number }>([
    { $match: match },
    { $group: { _id: '$customerId', duePaise: { $sum: '$effectiveBalanceDuePaise' } } },
  ]);
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row._id) map.set(row._id.toString(), row.duePaise);
  }
  return map;
};

const loadBeatsMap = async (
  businessId: Types.ObjectId,
  beatIds: Types.ObjectId[],
  session?: ClientSession,
): Promise<Map<string, CustomerBeatSummaryDTO>> => {
  const map = new Map<string, CustomerBeatSummaryDTO>();
  if (beatIds.length === 0) return map;
  const q = Beat.find(
    { businessId, _id: { $in: beatIds } },
    { beatCode: 1, name: 1, area: 1, assignedSalespersonName: 1, status: 1 },
  ).lean();
  if (session) q.session(session);
  const docs = await q;
  for (const d of docs) {
    map.set(d._id.toString(), {
      id: d._id.toString(),
      beatCode: d.beatCode,
      name: d.name,
      ...(d.area ? { area: d.area } : {}),
      ...(d.assignedSalespersonName ? { assignedSalespersonName: d.assignedSalespersonName } : {}),
      status: d.status,
    });
  }
  return map;
};

const mapCustomer = (
  doc: ICustomer,
  invoiceDuesPaise = 0,
  beatsMap?: Map<string, CustomerBeatSummaryDTO>,
): CustomerRecord => {
  const beatIdStr = doc.beatId ? doc.beatId.toString() : null;
  const beat = beatIdStr && beatsMap ? beatsMap.get(beatIdStr) : undefined;
  return {
    id: doc._id.toString(),
    businessId: doc.businessId.toString(),
    customerCode: doc.customerCode,
    name: doc.name,
    normalizedName: doc.normalizedName,
    phone: doc.phone,
    ...(doc.email ? { email: doc.email } : {}),
    customerType: doc.customerType,
    ...(doc.address ? { address: doc.address } : {}),
    ...(doc.gstin ? { gstin: doc.gstin } : {}),
    ...(doc.creditLimitPaise !== undefined ? { creditLimitPaise: doc.creditLimitPaise } : {}),
    openingBalancePaise: doc.openingBalancePaise,
    // Derived live from immutable openingBalancePaise + sum(active invoice effectiveBalanceDuePaise).
    outstandingBalancePaise: doc.openingBalancePaise + invoiceDuesPaise,
    beatId: beatIdStr,
    ...(beat ? { beat } : {}),
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
};

const SORT_FIELD_MAP: Record<CustomerSortField, string> = {
  name: 'normalizedName',
  createdAt: 'createdAt',
  creditLimit: 'creditLimitPaise',
  openingBalance: 'openingBalancePaise',
};

export const mongooseCustomersRepository: CustomersRepository = {
  async findBeatById(businessId, beatId, session) {
    const bid = toObjectId(businessId);
    const id = toObjectId(beatId);
    if (!bid || !id) return null;
    const q = Beat.findOne(
      { _id: id, businessId: bid },
      { beatCode: 1, name: 1, area: 1, assignedSalespersonName: 1, status: 1 },
    ).lean();
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      beatCode: doc.beatCode,
      name: doc.name,
      ...(doc.area ? { area: doc.area } : {}),
      ...(doc.assignedSalespersonName
        ? { assignedSalespersonName: doc.assignedSalespersonName }
        : {}),
      status: doc.status,
    };
  },

  async listCustomers(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: {
          total: 0,
          active: 0,
          inactiveCount: 0,
          wholesale: 0,
          retail: 0,
          withDues: 0,
          totalOutstandingPaise: 0,
        },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status !== 'ALL') {
      filter.status = query.status;
    }
    if (query.customerType) {
      filter.customerType = query.customerType;
    }
    const andClauses: Record<string, unknown>[] = [];
    if (query.beatId === 'UNASSIGNED') {
      andClauses.push({ $or: [{ beatId: null }, { beatId: { $exists: false } }] });
    } else if (query.beatId) {
      const beatOid = toObjectId(query.beatId);
      if (beatOid) filter.beatId = beatOid;
    }
    if (query.search) {
      const pattern = escapeRegex(query.search);
      andClauses.push({
        $or: [
          { name: { $regex: pattern, $options: 'i' } },
          { phone: { $regex: pattern, $options: 'i' } },
          { customerCode: { $regex: pattern, $options: 'i' } },
        ],
      });
    }

    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    const sortField = SORT_FIELD_MAP[query.sortBy] ?? 'normalizedName';
    const skip = (query.page - 1) * query.limit;

    const allDuesMap = await computeInvoiceDuesByCustomer(bid);

    if (query.balanceStatus === 'DUE' || query.balanceStatus === 'SETTLED') {
      const dueCustomerIds = Array.from(allDuesMap.keys()).map((id) => new Types.ObjectId(id));
      if (query.balanceStatus === 'DUE') {
        andClauses.push({
          $or: [{ openingBalancePaise: { $gt: 0 } }, { _id: { $in: dueCustomerIds } }],
        });
      } else {
        filter.openingBalancePaise = 0;
        if (dueCustomerIds.length > 0) {
          filter._id = { $nin: dueCustomerIds };
        }
      }
    }
    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const [docs, totalItems, activeCustomersForSummary, inactiveCount] = await Promise.all([
      Customer.find(filter)
        .sort({ [sortField]: sortDir, _id: 1 })
        .skip(skip)
        .limit(query.limit),
      Customer.countDocuments(filter),
      Customer.find(
        { businessId: bid, status: 'ACTIVE' },
        { _id: 1, customerType: 1, openingBalancePaise: 1 },
      ).lean(),
      Customer.countDocuments({ businessId: bid, status: 'INACTIVE' }),
    ]);

    let wholesale = 0;
    let retail = 0;
    let withDues = 0;
    let totalOutstandingPaise = 0;
    for (const c of activeCustomersForSummary) {
      if (c.customerType === 'WHOLESALE') wholesale += 1;
      else retail += 1;
      const derivedDue = c.openingBalancePaise + (allDuesMap.get(c._id.toString()) ?? 0);
      if (derivedDue > 0) {
        withDues += 1;
        totalOutstandingPaise += derivedDue;
      }
    }

    const beatIds = Array.from(
      new Set(docs.map((d) => (d.beatId ? d.beatId.toString() : null)).filter(Boolean)),
    ).map((id) => new Types.ObjectId(id!));
    const beatsMap = await loadBeatsMap(bid, beatIds);

    return {
      items: docs.map((d) => mapCustomer(d, allDuesMap.get(d._id.toString()) ?? 0, beatsMap)),
      totalItems,
      summary: {
        total: activeCustomersForSummary.length,
        active: activeCustomersForSummary.length,
        inactiveCount,
        wholesale,
        retail,
        withDues,
        totalOutstandingPaise,
      },
    };
  },

  async findCustomerById(businessId, customerId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(customerId);
    if (!bid || !cid) return null;
    const q = Customer.findOne({ _id: cid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    const duesMap = session
      ? new Map<string, number>()
      : await computeInvoiceDuesByCustomer(bid, [doc._id]);
    const beatsMap = doc.beatId ? await loadBeatsMap(bid, [doc.beatId], session) : undefined;
    return mapCustomer(doc, duesMap.get(doc._id.toString()) ?? 0, beatsMap);
  },

  async findCustomerByCode(businessId, customerCode, excludeCustomerId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, customerCode };
    if (excludeCustomerId) {
      const eid = toObjectId(excludeCustomerId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Customer.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    const duesMap = session
      ? new Map<string, number>()
      : await computeInvoiceDuesByCustomer(bid, [doc._id]);
    return mapCustomer(doc, duesMap.get(doc._id.toString()) ?? 0);
  },

  async findCustomerByPhone(businessId, phone, excludeCustomerId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, phone };
    if (excludeCustomerId) {
      const eid = toObjectId(excludeCustomerId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Customer.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    const duesMap = session
      ? new Map<string, number>()
      : await computeInvoiceDuesByCustomer(bid, [doc._id]);
    return mapCustomer(doc, duesMap.get(doc._id.toString()) ?? 0);
  },

  async createCustomer(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid) throw new Error('Invalid businessId');
    const [doc] = await Customer.create(
      [
        {
          businessId: bid,
          customerCode: data.customerCode,
          name: data.name,
          normalizedName: data.normalizedName,
          phone: data.phone,
          ...(data.email ? { email: data.email } : {}),
          customerType: data.customerType,
          ...(data.address ? { address: data.address } : {}),
          ...(data.gstin ? { gstin: data.gstin } : {}),
          ...(data.creditLimitPaise !== undefined
            ? { creditLimitPaise: data.creditLimitPaise }
            : {}),
          openingBalancePaise: data.openingBalancePaise,
          beatId: data.beatId ? toObjectId(data.beatId) : null,
          status: 'ACTIVE',
          createdBy: uid,
          updatedBy: uid,
        },
      ],
      session ? { session } : undefined,
    );
    const beatsMap = doc.beatId ? await loadBeatsMap(bid, [doc.beatId], session) : undefined;
    return mapCustomer(doc, 0, beatsMap);
  },

  async updateCustomer(businessId, customerId, data, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(customerId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid || !cid) return null;

    // Never touch openingBalancePaise or derived outstandingBalancePaise during profile edits.
    const setFields: Record<string, unknown> = {
      customerCode: data.customerCode,
      name: data.name,
      normalizedName: data.normalizedName,
      phone: data.phone,
      customerType: data.customerType,
      updatedBy: uid,
    };
    const unsetFields: Record<string, 1> = {};

    if (data.email) setFields.email = data.email;
    else unsetFields.email = 1;

    if (data.address) setFields.address = data.address;
    else unsetFields.address = 1;

    if (data.gstin) setFields.gstin = data.gstin;
    else unsetFields.gstin = 1;

    if (data.creditLimitPaise !== undefined) setFields.creditLimitPaise = data.creditLimitPaise;
    else unsetFields.creditLimitPaise = 1;

    if (data.beatId !== undefined) {
      setFields.beatId = data.beatId ? toObjectId(data.beatId) : null;
    }

    const update: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) {
      update.$unset = unsetFields;
    }

    const doc = await Customer.findOneAndUpdate({ _id: cid, businessId: bid }, update, {
      new: true,
      runValidators: true,
      ...(session ? { session } : {}),
    });
    if (!doc) return null;
    const duesMap = session
      ? new Map<string, number>()
      : await computeInvoiceDuesByCustomer(bid, [doc._id]);
    const beatsMap = doc.beatId ? await loadBeatsMap(bid, [doc.beatId], session) : undefined;
    return mapCustomer(doc, duesMap.get(doc._id.toString()) ?? 0, beatsMap);
  },

  async setCustomerStatus(businessId, customerId, status, actorStaffId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(customerId);
    const uid = toObjectId(actorStaffId);
    if (!bid || !cid) return null;
    const doc = await Customer.findOneAndUpdate(
      { _id: cid, businessId: bid },
      { $set: { status, updatedBy: uid } },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!doc) return null;
    const duesMap = session
      ? new Map<string, number>()
      : await computeInvoiceDuesByCustomer(bid, [doc._id]);
    const beatsMap = doc.beatId ? await loadBeatsMap(bid, [doc.beatId], session) : undefined;
    return mapCustomer(doc, duesMap.get(doc._id.toString()) ?? 0, beatsMap);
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
      session ? { session } : undefined,
    );
  },
};

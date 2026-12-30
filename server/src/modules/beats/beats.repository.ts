import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Beat,
  Customer,
  Invoice,
  Payment,
  StaffUser,
  type BeatStatus,
  type CustomerStatus,
  type CustomerType,
  type IBeat,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { BeatSortField, ListBeatsQuery } from './beats.schemas';

export interface BeatDTO {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  description?: string;
  assignedSalespersonId: string | null;
  assignedSalespersonName?: string;
  status: BeatStatus;
  customerCount: number;
  activeCustomerCount: number;
  totalSalesPaise: number;
  totalOutstandingPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface BeatOptionDTO {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  assignedSalespersonName?: string;
  status: BeatStatus;
}

export interface BeatSalespersonOptionDTO {
  id: string;
  fullName: string;
  username: string;
}

export interface BeatCustomerItemDTO {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  status: CustomerStatus;
  openingBalancePaise: number;
  outstandingBalancePaise: number;
  totalSalesPaise: number;
}

export interface BeatDetailDTO extends BeatDTO {
  totalCollectedPaise: number;
  customers: BeatCustomerItemDTO[];
}

export interface BeatSummaryCounts {
  total: number;
  active: number;
  inactive: number;
  assignedCustomers: number;
  unassignedCustomers: number;
}

export interface BeatRecord extends BeatDTO {
  businessId: string;
  normalizedName: string;
}

export interface PaginatedBeatsResult {
  items: BeatRecord[];
  totalItems: number;
  summary: BeatSummaryCounts;
}

export interface CreateBeatRecordInput {
  beatCode: string;
  name: string;
  normalizedName: string;
  area?: string;
  description?: string;
  assignedSalespersonId: string | null;
  assignedSalespersonName?: string;
  status: BeatStatus;
  actorStaffId: string;
}

export interface UpdateBeatRecordInput {
  beatCode: string;
  name: string;
  normalizedName: string;
  area?: string;
  description?: string;
  assignedSalespersonId: string | null;
  assignedSalespersonName?: string;
  actorStaffId: string;
}

export interface BeatsRepository {
  listBeats(businessId: string, query: ListBeatsQuery): Promise<PaginatedBeatsResult>;
  listBeatOptions(businessId: string, includeInactive: boolean): Promise<BeatOptionDTO[]>;
  listSalespersonOptions(businessId: string): Promise<BeatSalespersonOptionDTO[]>;
  findSalespersonById(
    businessId: string,
    staffUserId: string,
    session?: ClientSession,
  ): Promise<{ id: string; fullName: string; status: string } | null>;
  findBeatById(
    businessId: string,
    beatId: string,
    session?: ClientSession,
  ): Promise<BeatRecord | null>;
  getBeatDetail(businessId: string, beatId: string): Promise<BeatDetailDTO | null>;
  findBeatByCode(
    businessId: string,
    beatCode: string,
    excludeBeatId?: string,
    session?: ClientSession,
  ): Promise<BeatRecord | null>;
  findBeatByName(
    businessId: string,
    normalizedName: string,
    excludeBeatId?: string,
    session?: ClientSession,
  ): Promise<BeatRecord | null>;
  createBeat(
    businessId: string,
    data: CreateBeatRecordInput,
    session?: ClientSession,
  ): Promise<BeatRecord>;
  updateBeat(
    businessId: string,
    beatId: string,
    data: UpdateBeatRecordInput,
    session?: ClientSession,
  ): Promise<BeatRecord | null>;
  setBeatStatus(
    businessId: string,
    beatId: string,
    status: BeatStatus,
    actorStaffId: string,
    session?: ClientSession,
  ): Promise<BeatRecord | null>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

interface BeatAggStats {
  customerCount: number;
  activeCustomerCount: number;
  totalSalesPaise: number;
  totalOutstandingPaise: number;
}

const EMPTY_STATS: BeatAggStats = {
  customerCount: 0,
  activeCustomerCount: 0,
  totalSalesPaise: 0,
  totalOutstandingPaise: 0,
};

const mapBeat = (doc: IBeat, stats: BeatAggStats = EMPTY_STATS): BeatRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  beatCode: doc.beatCode,
  name: doc.name,
  normalizedName: doc.normalizedName,
  ...(doc.area ? { area: doc.area } : {}),
  ...(doc.description ? { description: doc.description } : {}),
  assignedSalespersonId: doc.assignedSalespersonId ? doc.assignedSalespersonId.toString() : null,
  ...(doc.assignedSalespersonName ? { assignedSalespersonName: doc.assignedSalespersonName } : {}),
  status: doc.status,
  customerCount: stats.customerCount,
  activeCustomerCount: stats.activeCustomerCount,
  totalSalesPaise: stats.totalSalesPaise,
  totalOutstandingPaise: stats.totalOutstandingPaise,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

const computeBeatStatsMap = async (
  businessId: Types.ObjectId,
): Promise<{
  statsByBeatId: Map<string, BeatAggStats>;
  assignedCustomers: number;
  unassignedCustomers: number;
}> => {
  const [customerCounts, salesByBeat, duesByBeat, unassignedCustomers] = await Promise.all([
    Customer.aggregate<{
      _id: Types.ObjectId;
      customerCount: number;
      activeCustomerCount: number;
      openingBalanceSum: number;
    }>([
      { $match: { businessId, beatId: { $ne: null } } },
      {
        $group: {
          _id: '$beatId',
          customerCount: { $sum: 1 },
          activeCustomerCount: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
          openingBalanceSum: { $sum: '$openingBalancePaise' },
        },
      },
    ]),
    // Historical beat attribution uses immutable invoice customerSnapshot.beatId.
    Invoice.aggregate<{ _id: Types.ObjectId; totalSalesPaise: number }>([
      {
        $match: {
          businessId,
          invoiceStatus: 'ACTIVE',
          'customerSnapshot.beatId': { $ne: null },
        },
      },
      {
        $group: {
          _id: '$customerSnapshot.beatId',
          totalSalesPaise: {
            $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
          },
        },
      },
    ]),
    Invoice.aggregate<{ _id: Types.ObjectId; invoiceDuePaise: number }>([
      {
        $match: {
          businessId,
          invoiceStatus: 'ACTIVE',
          effectiveBalanceDuePaise: { $gt: 0 },
          'customerSnapshot.beatId': { $ne: null },
        },
      },
      {
        $group: {
          _id: '$customerSnapshot.beatId',
          invoiceDuePaise: { $sum: '$effectiveBalanceDuePaise' },
        },
      },
    ]),
    Customer.countDocuments({
      businessId,
      $or: [{ beatId: null }, { beatId: { $exists: false } }],
    }),
  ]);

  const statsByBeatId = new Map<string, BeatAggStats>();
  let assignedCustomers = 0;

  for (const row of customerCounts) {
    if (!row._id) continue;
    const id = row._id.toString();
    assignedCustomers += row.customerCount;
    statsByBeatId.set(id, {
      customerCount: row.customerCount,
      activeCustomerCount: row.activeCustomerCount,
      totalSalesPaise: 0,
      totalOutstandingPaise: row.openingBalanceSum,
    });
  }

  for (const row of salesByBeat) {
    if (!row._id) continue;
    const id = row._id.toString();
    const existing = statsByBeatId.get(id) ?? { ...EMPTY_STATS };
    existing.totalSalesPaise += row.totalSalesPaise;
    statsByBeatId.set(id, existing);
  }

  for (const row of duesByBeat) {
    if (!row._id) continue;
    const id = row._id.toString();
    const existing = statsByBeatId.get(id) ?? { ...EMPTY_STATS };
    existing.totalOutstandingPaise += row.invoiceDuePaise;
    statsByBeatId.set(id, existing);
  }

  return { statsByBeatId, assignedCustomers, unassignedCustomers };
};

const SORT_FIELD_MAP: Record<Exclude<BeatSortField, 'customerCount'>, string> = {
  name: 'normalizedName',
  beatCode: 'beatCode',
  createdAt: 'createdAt',
};

export const mongooseBeatsRepository: BeatsRepository = {
  async listBeats(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: {
          total: 0,
          active: 0,
          inactive: 0,
          assignedCustomers: 0,
          unassignedCustomers: 0,
        },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status !== 'ALL') {
      filter.status = query.status;
    }
    if (query.assignedSalespersonId === 'UNASSIGNED') {
      filter.$or = [{ assignedSalespersonId: null }, { assignedSalespersonId: { $exists: false } }];
    } else if (query.assignedSalespersonId) {
      const sid = toObjectId(query.assignedSalespersonId);
      if (sid) filter.assignedSalespersonId = sid;
    }
    if (query.search) {
      const pattern = escapeRegex(query.search);
      const searchOr = [
        { name: { $regex: pattern, $options: 'i' } },
        { beatCode: { $regex: pattern, $options: 'i' } },
        { area: { $regex: pattern, $options: 'i' } },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const [{ statsByBeatId, assignedCustomers, unassignedCustomers }, allBeatsCount, activeCount] =
      await Promise.all([
        computeBeatStatsMap(bid),
        Beat.countDocuments({ businessId: bid }),
        Beat.countDocuments({ businessId: bid, status: 'ACTIVE' }),
      ]);

    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    const skip = (query.page - 1) * query.limit;

    let mapped: BeatRecord[];
    let totalItems: number;

    if (query.sortBy === 'customerCount') {
      const allDocs = await Beat.find(filter).sort({ normalizedName: 1 });
      totalItems = allDocs.length;
      const allMapped = allDocs.map((d) => mapBeat(d, statsByBeatId.get(d._id.toString())));
      allMapped.sort((a, b) => (a.customerCount - b.customerCount) * sortDir);
      mapped = allMapped.slice(skip, skip + query.limit);
    } else {
      const sortField = SORT_FIELD_MAP[query.sortBy] ?? 'normalizedName';
      const [docs, count] = await Promise.all([
        Beat.find(filter)
          .sort({ [sortField]: sortDir, _id: 1 })
          .skip(skip)
          .limit(query.limit),
        Beat.countDocuments(filter),
      ]);
      totalItems = count;
      mapped = docs.map((d) => mapBeat(d, statsByBeatId.get(d._id.toString())));
    }

    return {
      items: mapped,
      totalItems,
      summary: {
        total: allBeatsCount,
        active: activeCount,
        inactive: Math.max(0, allBeatsCount - activeCount),
        assignedCustomers,
        unassignedCustomers,
      },
    };
  },

  async listBeatOptions(businessId, includeInactive) {
    const bid = toObjectId(businessId);
    if (!bid) return [];
    const filter: Record<string, unknown> = { businessId: bid };
    if (!includeInactive) filter.status = 'ACTIVE';
    const docs = await Beat.find(filter, {
      beatCode: 1,
      name: 1,
      area: 1,
      assignedSalespersonName: 1,
      status: 1,
    })
      .sort({ normalizedName: 1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      beatCode: d.beatCode,
      name: d.name,
      ...(d.area ? { area: d.area } : {}),
      ...(d.assignedSalespersonName ? { assignedSalespersonName: d.assignedSalespersonName } : {}),
      status: d.status,
    }));
  },

  async listSalespersonOptions(businessId) {
    const bid = toObjectId(businessId);
    if (!bid) return [];
    const docs = await StaffUser.find(
      { businessId: bid, status: 'ACTIVE' },
      { fullName: 1, username: 1 },
    )
      .sort({ fullName: 1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      fullName: d.fullName,
      username: d.username,
    }));
  },

  async findSalespersonById(businessId, staffUserId, session) {
    const bid = toObjectId(businessId);
    const sid = toObjectId(staffUserId);
    if (!bid || !sid) return null;
    const q = StaffUser.findOne({ _id: sid, businessId: bid }, { fullName: 1, status: 1 });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    return { id: doc._id.toString(), fullName: doc.fullName, status: doc.status };
  },

  async findBeatById(businessId, beatId, session) {
    const bid = toObjectId(businessId);
    const id = toObjectId(beatId);
    if (!bid || !id) return null;
    const q = Beat.findOne({ _id: id, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    if (!doc) return null;
    if (session) return mapBeat(doc);
    const customerCount = await Customer.countDocuments({ businessId: bid, beatId: doc._id });
    const activeCustomerCount = await Customer.countDocuments({
      businessId: bid,
      beatId: doc._id,
      status: 'ACTIVE',
    });
    return mapBeat(doc, {
      customerCount,
      activeCustomerCount,
      totalSalesPaise: 0,
      totalOutstandingPaise: 0,
    });
  },

  async getBeatDetail(businessId, beatId) {
    const bid = toObjectId(businessId);
    const id = toObjectId(beatId);
    if (!bid || !id) return null;

    const beatDoc = await Beat.findOne({ _id: id, businessId: bid });
    if (!beatDoc) return null;

    const [customers, beatSalesAgg, beatCollectedAgg, beatDuesAgg] = await Promise.all([
      Customer.find({ businessId: bid, beatId: beatDoc._id }).sort({ normalizedName: 1 }).lean(),
      Invoice.aggregate<{ _id: Types.ObjectId; totalSalesPaise: number }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            'customerSnapshot.beatId': beatDoc._id,
          },
        },
        {
          $group: {
            _id: null,
            totalSalesPaise: {
              $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
            },
          },
        },
      ]),
      Payment.aggregate<{ totalCollectedPaise: number }>([
        {
          $match: {
            businessId: bid,
            status: 'POSTED',
            'customerSnapshot.beatId': beatDoc._id,
          },
        },
        { $group: { _id: null, totalCollectedPaise: { $sum: '$amountPaise' } } },
      ]),
      Invoice.aggregate<{ totalDuePaise: number }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            effectiveBalanceDuePaise: { $gt: 0 },
            'customerSnapshot.beatId': beatDoc._id,
          },
        },
        { $group: { _id: null, totalDuePaise: { $sum: '$effectiveBalanceDuePaise' } } },
      ]),
    ]);

    const customerIds = customers.map((c) => c._id);
    const customerSalesMap = new Map<string, number>();
    const customerDuesMap = new Map<string, number>();

    if (customerIds.length > 0) {
      const [custSales, custDues] = await Promise.all([
        Invoice.aggregate<{ _id: Types.ObjectId; totalSalesPaise: number }>([
          {
            $match: {
              businessId: bid,
              invoiceStatus: 'ACTIVE',
              customerId: { $in: customerIds },
            },
          },
          {
            $group: {
              _id: '$customerId',
              totalSalesPaise: {
                $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
              },
            },
          },
        ]),
        Invoice.aggregate<{ _id: Types.ObjectId; duePaise: number }>([
          {
            $match: {
              businessId: bid,
              invoiceStatus: 'ACTIVE',
              effectiveBalanceDuePaise: { $gt: 0 },
              customerId: { $in: customerIds },
            },
          },
          { $group: { _id: '$customerId', duePaise: { $sum: '$effectiveBalanceDuePaise' } } },
        ]),
      ]);
      for (const r of custSales) customerSalesMap.set(r._id.toString(), r.totalSalesPaise);
      for (const r of custDues) customerDuesMap.set(r._id.toString(), r.duePaise);
    }

    const openingSum = customers.reduce((sum, c) => sum + c.openingBalancePaise, 0);
    const activeCustomerCount = customers.filter((c) => c.status === 'ACTIVE').length;
    const totalSalesPaise = beatSalesAgg[0]?.totalSalesPaise ?? 0;
    const totalCollectedPaise = beatCollectedAgg[0]?.totalCollectedPaise ?? 0;
    const totalOutstandingPaise = openingSum + (beatDuesAgg[0]?.totalDuePaise ?? 0);

    const base = mapBeat(beatDoc, {
      customerCount: customers.length,
      activeCustomerCount,
      totalSalesPaise,
      totalOutstandingPaise,
    });

    return {
      ...base,
      totalCollectedPaise,
      customers: customers.map((c) => ({
        id: c._id.toString(),
        customerCode: c.customerCode,
        name: c.name,
        phone: c.phone,
        ...(c.email ? { email: c.email } : {}),
        customerType: c.customerType,
        ...(c.address ? { address: c.address } : {}),
        status: c.status,
        openingBalancePaise: c.openingBalancePaise,
        outstandingBalancePaise:
          c.openingBalancePaise + (customerDuesMap.get(c._id.toString()) ?? 0),
        totalSalesPaise: customerSalesMap.get(c._id.toString()) ?? 0,
      })),
    };
  },

  async findBeatByCode(businessId, beatCode, excludeBeatId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, beatCode };
    if (excludeBeatId) {
      const eid = toObjectId(excludeBeatId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Beat.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapBeat(doc) : null;
  },

  async findBeatByName(businessId, normalizedName, excludeBeatId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, normalizedName };
    if (excludeBeatId) {
      const eid = toObjectId(excludeBeatId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Beat.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapBeat(doc) : null;
  },

  async createBeat(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid) throw new Error('Invalid businessId');
    const [doc] = await Beat.create(
      [
        {
          businessId: bid,
          beatCode: data.beatCode,
          name: data.name,
          normalizedName: data.normalizedName,
          ...(data.area ? { area: data.area } : {}),
          ...(data.description ? { description: data.description } : {}),
          assignedSalespersonId: data.assignedSalespersonId
            ? toObjectId(data.assignedSalespersonId)
            : null,
          ...(data.assignedSalespersonName
            ? { assignedSalespersonName: data.assignedSalespersonName }
            : {}),
          status: data.status,
          createdBy: uid,
          updatedBy: uid,
        },
      ],
      session ? { session } : undefined,
    );
    return mapBeat(doc);
  },

  async updateBeat(businessId, beatId, data, session) {
    const bid = toObjectId(businessId);
    const id = toObjectId(beatId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid || !id) return null;

    const setFields: Record<string, unknown> = {
      beatCode: data.beatCode,
      name: data.name,
      normalizedName: data.normalizedName,
      assignedSalespersonId: data.assignedSalespersonId
        ? toObjectId(data.assignedSalespersonId)
        : null,
      updatedBy: uid,
    };
    const unsetFields: Record<string, 1> = {};

    if (data.area) setFields.area = data.area;
    else unsetFields.area = 1;

    if (data.description) setFields.description = data.description;
    else unsetFields.description = 1;

    if (data.assignedSalespersonName) {
      setFields.assignedSalespersonName = data.assignedSalespersonName;
    } else {
      unsetFields.assignedSalespersonName = 1;
    }

    const update: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) update.$unset = unsetFields;

    const doc = await Beat.findOneAndUpdate({ _id: id, businessId: bid }, update, {
      new: true,
      runValidators: true,
      ...(session ? { session } : {}),
    });
    if (!doc) return null;
    const customerCount = await Customer.countDocuments({ businessId: bid, beatId: doc._id });
    const activeCustomerCount = await Customer.countDocuments({
      businessId: bid,
      beatId: doc._id,
      status: 'ACTIVE',
    });
    return mapBeat(doc, {
      customerCount,
      activeCustomerCount,
      totalSalesPaise: 0,
      totalOutstandingPaise: 0,
    });
  },

  async setBeatStatus(businessId, beatId, status, actorStaffId, session) {
    const bid = toObjectId(businessId);
    const id = toObjectId(beatId);
    const uid = toObjectId(actorStaffId);
    if (!bid || !id) return null;
    const doc = await Beat.findOneAndUpdate(
      { _id: id, businessId: bid },
      { $set: { status, updatedBy: uid } },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!doc) return null;
    const customerCount = await Customer.countDocuments({ businessId: bid, beatId: doc._id });
    const activeCustomerCount = await Customer.countDocuments({
      businessId: bid,
      beatId: doc._id,
      status: 'ACTIVE',
    });
    return mapBeat(doc, {
      customerCount,
      activeCustomerCount,
      totalSalesPaise: 0,
      totalOutstandingPaise: 0,
    });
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

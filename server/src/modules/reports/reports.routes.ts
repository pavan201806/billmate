import { Router, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { Types } from 'mongoose';
import { z } from 'zod';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import {
  Beat,
  CreditAdjustment,
  Customer,
  Invoice,
  Payment,
  Product,
  Purchase,
  Refund,
  SalesReturn,
} from '../../models';
import { AppError } from '../../utils/AppError';
import { getBusinessDateKey } from '../../utils/billing';
import { hasPermission } from '../auth/auth.constants';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { buildRfc4180Csv } from './csvExport';
import {
  buildDailyStockRegisterCsv,
  computeDailyStockRegister,
  mongooseDailyStockRegisterRepository,
  registerDateQuerySchema,
  registerExportQuerySchema,
  registerMovementsQuerySchema,
  type DailyStockRegisterRepository,
} from './dailyStockRegister';

const dateKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const MAX_WINDOW_DAYS = 366;

const parseRange = (from: string, to: string): { from: string; to: string } => {
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw AppError.badRequest('INVALID_DATE_RANGE', 'Invalid report date range.');
  }
  if (start > end) {
    throw AppError.badRequest('INVALID_DATE_RANGE', '"from" date cannot be after "to" date.');
  }
  const diffDays = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (diffDays > MAX_WINDOW_DAYS) {
    throw AppError.badRequest(
      'DATE_RANGE_TOO_LARGE',
      `Report date range cannot exceed ${MAX_WINDOW_DAYS} days.`,
    );
  }
  return { from, to };
};

const beatFilterSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || val === 'UNASSIGNED' || /^[a-fA-F0-9]{24}$/.test(val),
    'Invalid beat filter.',
  );

const reportRangeQuerySchema = z.object({
  from: dateKeySchema,
  to: dateKeySchema,
  granularity: z.enum(['day', 'week', 'month']).default('day'),
  beatId: beatFilterSchema,
});

const outstandingQuerySchema = z.object({
  beatId: beatFilterSchema,
});

const EXPORT_TYPES = [
  'sales',
  'collections',
  'outstanding',
  'purchases',
  'products',
  'customers',
  'inventory',
  'beats',
] as const;

const exportParamSchema = z.object({
  type: z.enum(EXPORT_TYPES),
});

const reportRateLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many report requests. Please slow down.' },
  },
});

const formatPaiseCsv = (paise: number): string => (paise / 100).toFixed(2);

export interface ReportsRepository {
  getInventoryCounts(businessId: string): Promise<{
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
  }>;
  getFinancialSummary(businessId: string): Promise<{
    invoiceCount: number;
    grossSalesPaise: number;
    returnCreditsPaise: number;
    netSalesPaise: number;
    totalCollectedPaise: number;
    totalOutstandingPaise: number;
    pendingInvoiceCount: number;
    activeCustomerCount: number;
    activeBeatCount?: number;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      customerCount: number;
      netSalesPaise: number;
      outstandingPaise: number;
    }>;
  }>;
  getSalesData(
    businessId: string,
    from: string,
    to: string,
    beatId?: string,
  ): Promise<{
    range: { from: string; to: string };
    summary: {
      totalInvoices: number;
      grossSalesPaise: number;
      returnCreditsPaise: number;
      netSalesPaise: number;
      averageInvoicePaise: number;
    };
    trend: Array<{
      dateKey: string;
      invoiceCount: number;
      grossSalesPaise: number;
      returnCreditsPaise: number;
      netSalesPaise: number;
      taxPaise: number;
    }>;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      invoiceCount: number;
      grossSalesPaise: number;
      returnCreditsPaise: number;
      netSalesPaise: number;
    }>;
    byCustomer?: Array<{
      customerId: string | null;
      customerName: string;
      invoiceCount: number;
      grossSalesPaise: number;
      netSalesPaise: number;
    }>;
  }>;
  getCollectionsData(
    businessId: string,
    from: string,
    to: string,
    beatId?: string,
  ): Promise<{
    range: { from: string; to: string };
    totalCollectedPaise: number;
    outgoingRefundsPaise: number;
    outgoingRefundCount: number;
    byMethod: Array<{ method: string; count: number; amountPaise: number }>;
    trend: Array<{ dateKey: string; count: number; amountPaise: number }>;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      count: number;
      amountPaise: number;
    }>;
    byCustomer?: Array<{
      customerId: string | null;
      customerName: string;
      count: number;
      amountPaise: number;
    }>;
  }>;
  getOutstandingData(
    businessId: string,
    beatId?: string,
  ): Promise<{
    totalOutstandingPaise: number;
    items: Array<{
      invoiceId: string;
      invoiceNumber: string;
      customerName: string;
      beatId?: string | null;
      beatCode?: string;
      beatName?: string;
      dateKey: string;
      grandTotalPaise: number;
      amountPaidPaise: number;
      returnedCreditPaise: number;
      effectiveBalanceDuePaise: number;
      paymentStatus: string;
    }>;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      invoiceCount: number;
      outstandingPaise: number;
    }>;
  }>;
  getPurchasesData(
    businessId: string,
    from: string,
    to: string,
  ): Promise<{
    range: { from: string; to: string };
    totalPurchaseValuePaise: number;
    trend: Array<{ dateKey: string; count: number; totalValuePaise: number }>;
    exportRows: Array<{
      purchaseReference: string;
      supplierName: string;
      purchaseDate: string;
      grandTotalPaise: number;
      stockStatus: string;
    }>;
  }>;
  getProductsData(
    businessId: string,
    from: string,
    to: string,
  ): Promise<{
    range: { from: string; to: string };
    items: Array<{
      productId: string;
      sku: string;
      productName: string;
      category: string;
      quantitySold: number;
      quantityReturned: number;
      grossSalesPaise: number;
      returnCreditsPaise: number;
      netSalesPaise: number;
    }>;
  }>;
  getCustomersData(
    businessId: string,
    from: string,
    to: string,
    beatId?: string,
  ): Promise<{
    range: { from: string; to: string };
    items: Array<{
      customerId: string | null;
      customerName: string;
      beatId?: string | null;
      beatCode?: string;
      beatName?: string;
      invoiceCount: number;
      grossSalesPaise: number;
      outstandingPaise: number;
    }>;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      customerCount: number;
      activeCustomerCount: number;
      invoiceCount: number;
      grossSalesPaise: number;
      outstandingPaise: number;
    }>;
  }>;
  getInventoryData(businessId: string): Promise<{
    totalActiveSkus: number;
    totalUnitsInStock: number;
    lowStockCount: number;
    outOfStockCount: number;
    items: Array<{
      productId: string;
      name: string;
      sku: string;
      category: string;
      unit: string;
      availableStock: number;
      lowStockThreshold: number;
    }>;
  }>;
}

const buildBeatMatch = (beatId?: string): Record<string, unknown> => {
  if (!beatId) return {};
  if (beatId === 'UNASSIGNED') {
    return {
      $or: [{ 'customerSnapshot.beatId': null }, { 'customerSnapshot.beatId': { $exists: false } }],
    };
  }
  return { 'customerSnapshot.beatId': new Types.ObjectId(beatId) };
};

const loadLiveBeatInfoMap = async (
  businessId: Types.ObjectId,
): Promise<Map<string, { beatCode: string; beatName: string }>> => {
  const beats = await Beat.find({ businessId }, { beatCode: 1, name: 1 }).lean();
  const map = new Map<string, { beatCode: string; beatName: string }>();
  for (const b of beats) {
    map.set(b._id.toString(), { beatCode: b.beatCode, beatName: b.name });
  }
  return map;
};

const resolveBeatLabel = (
  beatId: string | null,
  beatMap: Map<string, { beatCode: string; beatName: string }>,
  fallbackCode?: string,
  fallbackName?: string,
): { beatCode: string; beatName: string } => {
  if (!beatId) return { beatCode: 'UNASSIGNED', beatName: 'Unassigned / Walk-in' };
  const live = beatMap.get(beatId);
  if (live) return live;
  return {
    beatCode: fallbackCode ?? 'REMOVED',
    beatName: fallbackName ?? 'Unknown Beat',
  };
};

const mongooseReportsRepository: ReportsRepository = {
  async getInventoryCounts(businessId) {
    const bid = new Types.ObjectId(businessId);
    const productAgg = await Product.aggregate<{
      totalProducts: number;
      lowStockCount: number;
      outOfStockCount: number;
    }>([
      { $match: { businessId: bid, status: 'ACTIVE' } },
      {
        $group: {
          _id: null,
          totalProducts: { $sum: 1 },
          outOfStockCount: { $sum: { $cond: [{ $eq: ['$availableStock', 0] }, 1, 0] } },
          lowStockCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: ['$availableStock', 0] },
                    { $lte: ['$availableStock', '$lowStockThreshold'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    return productAgg[0] ?? { totalProducts: 0, lowStockCount: 0, outOfStockCount: 0 };
  },
  async getFinancialSummary(businessId) {
    const bid = new Types.ObjectId(businessId);
    const [invAgg, payAgg, retAgg, custCount, activeBeatCount, custByBeat, invByBeat, beatMap] =
      await Promise.all([
        Invoice.aggregate<{
          invoiceCount: number;
          grossSalesPaise: number;
          outstandingPaise: number;
          pendingCount: number;
        }>([
          { $match: { businessId: bid, invoiceStatus: 'ACTIVE' } },
          {
            $group: {
              _id: null,
              invoiceCount: { $sum: 1 },
              grossSalesPaise: { $sum: '$grandTotalPaise' },
              outstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
              pendingCount: { $sum: { $cond: [{ $gt: ['$effectiveBalanceDuePaise', 0] }, 1, 0] } },
            },
          },
        ]),
        Payment.aggregate<{ totalCollectedPaise: number }>([
          { $match: { businessId: bid, status: 'POSTED' } },
          { $group: { _id: null, totalCollectedPaise: { $sum: '$amountPaise' } } },
        ]),
        CreditAdjustment.aggregate<{ returnCreditsPaise: number }>([
          { $match: { businessId: bid } },
          { $group: { _id: null, returnCreditsPaise: { $sum: '$amountPaise' } } },
        ]),
        Customer.countDocuments({ businessId: bid, status: 'ACTIVE' }),
        Beat.countDocuments({ businessId: bid, status: 'ACTIVE' }),
        Customer.aggregate<{ _id: Types.ObjectId | null; count: number }>([
          { $match: { businessId: bid, status: 'ACTIVE' } },
          { $group: { _id: '$beatId', count: { $sum: 1 } } },
        ]),
        Invoice.aggregate<{
          _id: Types.ObjectId | null;
          beatCode?: string;
          beatName?: string;
          netSalesPaise: number;
          outstandingPaise: number;
        }>([
          { $match: { businessId: bid, invoiceStatus: 'ACTIVE' } },
          {
            $group: {
              _id: '$customerSnapshot.beatId',
              beatCode: { $first: '$customerSnapshot.beatCode' },
              beatName: { $first: '$customerSnapshot.beatName' },
              netSalesPaise: {
                $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
              },
              outstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
            },
          },
        ]),
        loadLiveBeatInfoMap(bid),
      ]);
    const custCountMap = new Map(
      custByBeat.map((r) => [r._id ? r._id.toString() : 'UNASSIGNED', r.count]),
    );
    const byBeatMap = new Map<
      string,
      {
        beatId: string | null;
        beatCode: string;
        beatName: string;
        customerCount: number;
        netSalesPaise: number;
        outstandingPaise: number;
      }
    >();
    for (const row of invByBeat) {
      const idStr = row._id ? row._id.toString() : null;
      const key = idStr ?? 'UNASSIGNED';
      const label = resolveBeatLabel(idStr, beatMap, row.beatCode, row.beatName);
      byBeatMap.set(key, {
        beatId: idStr,
        beatCode: label.beatCode,
        beatName: label.beatName,
        customerCount: custCountMap.get(key) ?? 0,
        netSalesPaise: row.netSalesPaise,
        outstandingPaise: row.outstandingPaise,
      });
    }
    for (const [key, count] of custCountMap.entries()) {
      if (!byBeatMap.has(key)) {
        const idStr = key === 'UNASSIGNED' ? null : key;
        const label = resolveBeatLabel(idStr, beatMap);
        byBeatMap.set(key, {
          beatId: idStr,
          beatCode: label.beatCode,
          beatName: label.beatName,
          customerCount: count,
          netSalesPaise: 0,
          outstandingPaise: 0,
        });
      }
    }
    const byBeat = Array.from(byBeatMap.values())
      .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
      .slice(0, 5);

    const grossSalesPaise = invAgg[0]?.grossSalesPaise ?? 0;
    const returnCreditsPaise = retAgg[0]?.returnCreditsPaise ?? 0;
    return {
      invoiceCount: invAgg[0]?.invoiceCount ?? 0,
      grossSalesPaise,
      returnCreditsPaise,
      netSalesPaise: Math.max(0, grossSalesPaise - returnCreditsPaise),
      totalCollectedPaise: payAgg[0]?.totalCollectedPaise ?? 0,
      totalOutstandingPaise: invAgg[0]?.outstandingPaise ?? 0,
      pendingInvoiceCount: invAgg[0]?.pendingCount ?? 0,
      activeCustomerCount: custCount,
      activeBeatCount,
      byBeat,
    };
  },
  async getSalesData(businessId, from, to, beatId) {
    const bid = new Types.ObjectId(businessId);
    const beatMatch = buildBeatMatch(beatId);
    const invMatch = {
      businessId: bid,
      invoiceStatus: 'ACTIVE',
      businessDateKey: { $gte: from, $lte: to },
      ...beatMatch,
    };

    const [byDate, byBeatRaw, byCustomerRaw, beatMap] = await Promise.all([
      Invoice.aggregate<{
        _id: string;
        invoiceCount: number;
        grossSalesPaise: number;
        taxPaise: number;
      }>([
        { $match: invMatch },
        {
          $group: {
            _id: '$businessDateKey',
            invoiceCount: { $sum: 1 },
            grossSalesPaise: { $sum: '$grandTotalPaise' },
            taxPaise: { $sum: '$taxPaise' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Invoice.aggregate<{
        _id: Types.ObjectId | null;
        beatCode?: string;
        beatName?: string;
        invoiceCount: number;
        grossSalesPaise: number;
        returnCreditsPaise: number;
      }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            businessDateKey: { $gte: from, $lte: to },
          },
        },
        {
          $group: {
            _id: '$customerSnapshot.beatId',
            beatCode: { $first: '$customerSnapshot.beatCode' },
            beatName: { $first: '$customerSnapshot.beatName' },
            invoiceCount: { $sum: 1 },
            grossSalesPaise: { $sum: '$grandTotalPaise' },
            returnCreditsPaise: { $sum: '$returnedCreditPaise' },
          },
        },
      ]),
      beatId
        ? Invoice.aggregate<{
            _id: Types.ObjectId | null;
            customerName: string;
            invoiceCount: number;
            grossSalesPaise: number;
            netSalesPaise: number;
          }>([
            { $match: invMatch },
            {
              $group: {
                _id: '$customerId',
                customerName: { $first: '$customerSnapshot.name' },
                invoiceCount: { $sum: 1 },
                grossSalesPaise: { $sum: '$grandTotalPaise' },
                netSalesPaise: {
                  $sum: { $max: [0, { $subtract: ['$grandTotalPaise', '$returnedCreditPaise'] }] },
                },
              },
            },
            { $sort: { netSalesPaise: -1 } },
          ])
        : Promise.resolve([]),
      loadLiveBeatInfoMap(bid),
    ]);

    let returnRows: Array<{ _id: string; returnCreditsPaise: number }>;
    if (beatId) {
      const beatInvoices = await Invoice.find({ businessId: bid, ...beatMatch }, { _id: 1 }).lean();
      const beatInvoiceIds = beatInvoices.map((i) => i._id);
      returnRows =
        beatInvoiceIds.length > 0
          ? await CreditAdjustment.aggregate<{ _id: string; returnCreditsPaise: number }>([
              {
                $match: {
                  businessId: bid,
                  invoiceId: { $in: beatInvoiceIds },
                  adjustmentDate: { $gte: from, $lte: to },
                },
              },
              { $group: { _id: '$adjustmentDate', returnCreditsPaise: { $sum: '$amountPaise' } } },
            ])
          : [];
    } else {
      returnRows = await CreditAdjustment.aggregate<{ _id: string; returnCreditsPaise: number }>([
        { $match: { businessId: bid, adjustmentDate: { $gte: from, $lte: to } } },
        { $group: { _id: '$adjustmentDate', returnCreditsPaise: { $sum: '$amountPaise' } } },
      ]);
    }

    const retMap = new Map(returnRows.map((r) => [r._id, r.returnCreditsPaise]));
    const totalGross = byDate.reduce((s, r) => s + r.grossSalesPaise, 0);
    const totalReturns = returnRows.reduce((s, r) => s + r.returnCreditsPaise, 0);
    const totalInvoices = byDate.reduce((s, r) => s + r.invoiceCount, 0);
    return {
      range: { from, to },
      summary: {
        totalInvoices,
        grossSalesPaise: totalGross,
        returnCreditsPaise: totalReturns,
        netSalesPaise: Math.max(0, totalGross - totalReturns),
        averageInvoicePaise: totalInvoices > 0 ? Math.round(totalGross / totalInvoices) : 0,
      },
      trend: byDate.map((r) => {
        const ret = retMap.get(r._id) ?? 0;
        return {
          dateKey: r._id,
          invoiceCount: r.invoiceCount,
          grossSalesPaise: r.grossSalesPaise,
          returnCreditsPaise: ret,
          netSalesPaise: Math.max(0, r.grossSalesPaise - ret),
          taxPaise: r.taxPaise,
        };
      }),
      byBeat: byBeatRaw
        .map((r) => {
          const idStr = r._id ? r._id.toString() : null;
          const label = resolveBeatLabel(idStr, beatMap, r.beatCode, r.beatName);
          return {
            beatId: idStr,
            beatCode: label.beatCode,
            beatName: label.beatName,
            invoiceCount: r.invoiceCount,
            grossSalesPaise: r.grossSalesPaise,
            returnCreditsPaise: r.returnCreditsPaise,
            netSalesPaise: Math.max(0, r.grossSalesPaise - r.returnCreditsPaise),
          };
        })
        .sort((a, b) => b.netSalesPaise - a.netSalesPaise),
      ...(beatId
        ? {
            byCustomer: byCustomerRaw.map((c) => ({
              customerId: c._id ? c._id.toString() : null,
              customerName: c.customerName,
              invoiceCount: c.invoiceCount,
              grossSalesPaise: c.grossSalesPaise,
              netSalesPaise: c.netSalesPaise,
            })),
          }
        : {}),
    };
  },
  async getCollectionsData(businessId, from, to, beatId) {
    const bid = new Types.ObjectId(businessId);
    const beatMatch = buildBeatMatch(beatId);
    const payMatch = {
      businessId: bid,
      status: 'POSTED',
      paymentDate: { $gte: from, $lte: to },
      ...beatMatch,
    };
    const [byMethod, byDate, byBeatRaw, byCustomerRaw, refundAgg, beatMap] = await Promise.all([
      Payment.aggregate<{ _id: string; count: number; amountPaise: number }>([
        { $match: payMatch },
        {
          $group: {
            _id: '$paymentMethod',
            count: { $sum: 1 },
            amountPaise: { $sum: '$amountPaise' },
          },
        },
      ]),
      Payment.aggregate<{ _id: string; count: number; amountPaise: number }>([
        { $match: payMatch },
        {
          $group: {
            _id: '$paymentDate',
            count: { $sum: 1 },
            amountPaise: { $sum: '$amountPaise' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Payment.aggregate<{
        _id: Types.ObjectId | null;
        beatCode?: string;
        beatName?: string;
        count: number;
        amountPaise: number;
      }>([
        { $match: { businessId: bid, status: 'POSTED', paymentDate: { $gte: from, $lte: to } } },
        {
          $group: {
            _id: '$customerSnapshot.beatId',
            beatCode: { $first: '$customerSnapshot.beatCode' },
            beatName: { $first: '$customerSnapshot.beatName' },
            count: { $sum: 1 },
            amountPaise: { $sum: '$amountPaise' },
          },
        },
      ]),
      beatId
        ? Payment.aggregate<{
            _id: Types.ObjectId | null;
            customerName: string;
            count: number;
            amountPaise: number;
          }>([
            { $match: payMatch },
            {
              $group: {
                _id: '$customerId',
                customerName: { $first: '$customerSnapshot.name' },
                count: { $sum: 1 },
                amountPaise: { $sum: '$amountPaise' },
              },
            },
            { $sort: { amountPaise: -1 } },
          ])
        : Promise.resolve([]),
      // Outgoing refunds tracked strictly separately from incoming collections!
      Refund.aggregate<{ totalRefundedPaise: number; count: number }>([
        { $match: { businessId: bid, refundDate: { $gte: from, $lte: to } } },
        { $group: { _id: null, totalRefundedPaise: { $sum: '$amountPaise' }, count: { $sum: 1 } } },
      ]),
      loadLiveBeatInfoMap(bid),
    ]);
    return {
      range: { from, to },
      totalCollectedPaise: byDate.reduce((s, r) => s + r.amountPaise, 0),
      outgoingRefundsPaise: refundAgg[0]?.totalRefundedPaise ?? 0,
      outgoingRefundCount: refundAgg[0]?.count ?? 0,
      byMethod: byMethod.map((r) => ({
        method: r._id,
        count: r.count,
        amountPaise: r.amountPaise,
      })),
      trend: byDate.map((r) => ({ dateKey: r._id, count: r.count, amountPaise: r.amountPaise })),
      byBeat: byBeatRaw
        .map((r) => {
          const idStr = r._id ? r._id.toString() : null;
          const label = resolveBeatLabel(idStr, beatMap, r.beatCode, r.beatName);
          return {
            beatId: idStr,
            beatCode: label.beatCode,
            beatName: label.beatName,
            count: r.count,
            amountPaise: r.amountPaise,
          };
        })
        .sort((a, b) => b.amountPaise - a.amountPaise),
      ...(beatId
        ? {
            byCustomer: byCustomerRaw.map((c) => ({
              customerId: c._id ? c._id.toString() : null,
              customerName: c.customerName,
              count: c.count,
              amountPaise: c.amountPaise,
            })),
          }
        : {}),
    };
  },
  async getOutstandingData(businessId, beatId) {
    const bid = new Types.ObjectId(businessId);
    const beatMatch = buildBeatMatch(beatId);
    const [docs, allOutstanding, beatMap] = await Promise.all([
      Invoice.find(
        {
          businessId: bid,
          invoiceStatus: 'ACTIVE',
          effectiveBalanceDuePaise: { $gt: 0 },
          ...beatMatch,
        },
        {
          invoiceNumber: 1,
          customerSnapshot: 1,
          businessDateKey: 1,
          grandTotalPaise: 1,
          amountPaidPaise: 1,
          returnedCreditPaise: 1,
          effectiveBalanceDuePaise: 1,
          paymentStatus: 1,
        },
      )
        .sort({ businessDateKey: 1 })
        .lean(),
      Invoice.aggregate<{
        _id: Types.ObjectId | null;
        beatCode?: string;
        beatName?: string;
        invoiceCount: number;
        outstandingPaise: number;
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
            _id: '$customerSnapshot.beatId',
            beatCode: { $first: '$customerSnapshot.beatCode' },
            beatName: { $first: '$customerSnapshot.beatName' },
            invoiceCount: { $sum: 1 },
            outstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
          },
        },
      ]),
      loadLiveBeatInfoMap(bid),
    ]);
    return {
      totalOutstandingPaise: docs.reduce((s, d) => s + d.effectiveBalanceDuePaise, 0),
      items: docs.map((d) => {
        const beatIdStr = d.customerSnapshot.beatId ? d.customerSnapshot.beatId.toString() : null;
        const label = resolveBeatLabel(
          beatIdStr,
          beatMap,
          d.customerSnapshot.beatCode,
          d.customerSnapshot.beatName,
        );
        return {
          invoiceId: d._id.toString(),
          invoiceNumber: d.invoiceNumber,
          customerName: d.customerSnapshot.name,
          beatId: beatIdStr,
          beatCode: label.beatCode,
          beatName: label.beatName,
          dateKey: d.businessDateKey,
          grandTotalPaise: d.grandTotalPaise,
          amountPaidPaise: d.amountPaidPaise,
          returnedCreditPaise: d.returnedCreditPaise,
          effectiveBalanceDuePaise: d.effectiveBalanceDuePaise,
          paymentStatus: d.paymentStatus,
        };
      }),
      byBeat: allOutstanding
        .map((r) => {
          const idStr = r._id ? r._id.toString() : null;
          const label = resolveBeatLabel(idStr, beatMap, r.beatCode, r.beatName);
          return {
            beatId: idStr,
            beatCode: label.beatCode,
            beatName: label.beatName,
            invoiceCount: r.invoiceCount,
            outstandingPaise: r.outstandingPaise,
          };
        })
        .sort((a, b) => b.outstandingPaise - a.outstandingPaise),
    };
  },
  async getPurchasesData(businessId, from, to) {
    const bid = new Types.ObjectId(businessId);
    const [rows, docs] = await Promise.all([
      Purchase.aggregate<{ _id: string; count: number; totalValuePaise: number }>([
        {
          $match: {
            businessId: bid,
            stockStatus: { $ne: 'CANCELLED' },
            purchaseDate: { $gte: from, $lte: to },
          },
        },
        {
          $group: {
            _id: '$purchaseDate',
            count: { $sum: 1 },
            totalValuePaise: { $sum: '$grandTotalPaise' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Purchase.find(
        {
          businessId: bid,
          stockStatus: { $ne: 'CANCELLED' },
          purchaseDate: { $gte: from, $lte: to },
        },
        {
          purchaseReference: 1,
          supplier: 1,
          purchaseDate: 1,
          grandTotalPaise: 1,
          stockStatus: 1,
        },
      ).lean(),
    ]);
    return {
      range: { from, to },
      totalPurchaseValuePaise: rows.reduce((s, r) => s + r.totalValuePaise, 0),
      trend: rows.map((r) => ({
        dateKey: r._id,
        count: r.count,
        totalValuePaise: r.totalValuePaise,
      })),
      exportRows: docs.map((d) => ({
        purchaseReference: d.purchaseReference,
        supplierName: d.supplier.name,
        purchaseDate: d.purchaseDate,
        grandTotalPaise: d.grandTotalPaise,
        stockStatus: d.stockStatus,
      })),
    };
  },
  async getProductsData(businessId, from, to) {
    const bid = new Types.ObjectId(businessId);
    const [salesRows, returnRows] = await Promise.all([
      Invoice.aggregate<{
        _id: string;
        sku: string;
        productName: string;
        category: string;
        quantitySold: number;
        grossSalesPaise: number;
      }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            businessDateKey: { $gte: from, $lte: to },
          },
        },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            sku: { $first: '$items.sku' },
            productName: { $first: '$items.productName' },
            category: { $first: '$items.category' },
            quantitySold: { $sum: '$items.quantity' },
            grossSalesPaise: { $sum: '$items.lineTotalPaise' },
          },
        },
      ]),
      SalesReturn.aggregate<{ _id: string; quantityReturned: number; returnCreditPaise: number }>([
        { $match: { businessId: bid, returnDate: { $gte: from, $lte: to } } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            quantityReturned: { $sum: '$items.returnQuantity' },
            returnCreditPaise: { $sum: '$items.lineTotalPaise' },
          },
        },
      ]),
    ]);
    const retMap = new Map(returnRows.map((r) => [r._id.toString(), r]));
    const items = salesRows
      .map((s) => {
        const ret = retMap.get(s._id.toString());
        const returnCreditsPaise = ret?.returnCreditPaise ?? 0;
        return {
          productId: s._id.toString(),
          sku: s.sku,
          productName: s.productName,
          category: s.category,
          quantitySold: s.quantitySold,
          quantityReturned: ret?.quantityReturned ?? 0,
          grossSalesPaise: s.grossSalesPaise,
          returnCreditsPaise,
          netSalesPaise: Math.max(0, s.grossSalesPaise - returnCreditsPaise),
        };
      })
      .sort((a, b) => b.netSalesPaise - a.netSalesPaise);
    return { range: { from, to }, items };
  },
  async getCustomersData(businessId, from, to, beatId) {
    const bid = new Types.ObjectId(businessId);
    const beatMatch = buildBeatMatch(beatId);
    const [rows, custDist, invByBeat, beatMap] = await Promise.all([
      Invoice.aggregate<{
        _id: { customerId: Types.ObjectId | null; beatId: Types.ObjectId | null };
        customerName: string;
        beatCode?: string;
        beatName?: string;
        invoiceCount: number;
        grossSalesPaise: number;
        outstandingPaise: number;
      }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            businessDateKey: { $gte: from, $lte: to },
            ...beatMatch,
          },
        },
        {
          $group: {
            // Group by (customerId, snapshot beatId) so mid-period beat changes keep historical attribution exact.
            _id: {
              customerId: '$customerId',
              beatId: { $ifNull: ['$customerSnapshot.beatId', null] },
            },
            customerName: { $first: '$customerSnapshot.name' },
            beatCode: { $first: '$customerSnapshot.beatCode' },
            beatName: { $first: '$customerSnapshot.beatName' },
            invoiceCount: { $sum: 1 },
            grossSalesPaise: { $sum: '$grandTotalPaise' },
            outstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
          },
        },
        { $sort: { grossSalesPaise: -1 } },
      ]),
      Customer.aggregate<{
        _id: Types.ObjectId | null;
        customerCount: number;
        activeCustomerCount: number;
      }>([
        { $match: { businessId: bid } },
        {
          $group: {
            _id: '$beatId',
            customerCount: { $sum: 1 },
            activeCustomerCount: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
          },
        },
      ]),
      Invoice.aggregate<{
        _id: Types.ObjectId | null;
        beatCode?: string;
        beatName?: string;
        invoiceCount: number;
        grossSalesPaise: number;
        outstandingPaise: number;
      }>([
        {
          $match: {
            businessId: bid,
            invoiceStatus: 'ACTIVE',
            businessDateKey: { $gte: from, $lte: to },
          },
        },
        {
          $group: {
            _id: '$customerSnapshot.beatId',
            beatCode: { $first: '$customerSnapshot.beatCode' },
            beatName: { $first: '$customerSnapshot.beatName' },
            invoiceCount: { $sum: 1 },
            grossSalesPaise: { $sum: '$grandTotalPaise' },
            outstandingPaise: { $sum: '$effectiveBalanceDuePaise' },
          },
        },
      ]),
      loadLiveBeatInfoMap(bid),
    ]);

    const distMap = new Map<string, { customerCount: number; activeCustomerCount: number }>();
    for (const c of custDist) {
      distMap.set(c._id ? c._id.toString() : 'UNASSIGNED', {
        customerCount: c.customerCount,
        activeCustomerCount: c.activeCustomerCount,
      });
    }
    const byBeatMap = new Map<
      string,
      {
        beatId: string | null;
        beatCode: string;
        beatName: string;
        customerCount: number;
        activeCustomerCount: number;
        invoiceCount: number;
        grossSalesPaise: number;
        outstandingPaise: number;
      }
    >();
    for (const [key, d] of distMap.entries()) {
      const idStr = key === 'UNASSIGNED' ? null : key;
      const label = resolveBeatLabel(idStr, beatMap);
      byBeatMap.set(key, {
        beatId: idStr,
        beatCode: label.beatCode,
        beatName: label.beatName,
        customerCount: d.customerCount,
        activeCustomerCount: d.activeCustomerCount,
        invoiceCount: 0,
        grossSalesPaise: 0,
        outstandingPaise: 0,
      });
    }
    for (const r of invByBeat) {
      const idStr = r._id ? r._id.toString() : null;
      const key = idStr ?? 'UNASSIGNED';
      const existing = byBeatMap.get(key);
      if (existing) {
        existing.invoiceCount = r.invoiceCount;
        existing.grossSalesPaise = r.grossSalesPaise;
        existing.outstandingPaise = r.outstandingPaise;
      } else {
        const label = resolveBeatLabel(idStr, beatMap, r.beatCode, r.beatName);
        byBeatMap.set(key, {
          beatId: idStr,
          beatCode: label.beatCode,
          beatName: label.beatName,
          customerCount: 0,
          activeCustomerCount: 0,
          invoiceCount: r.invoiceCount,
          grossSalesPaise: r.grossSalesPaise,
          outstandingPaise: r.outstandingPaise,
        });
      }
    }

    return {
      range: { from, to },
      items: rows.map((r) => {
        const beatIdStr = r._id.beatId ? r._id.beatId.toString() : null;
        const label = resolveBeatLabel(beatIdStr, beatMap, r.beatCode, r.beatName);
        return {
          customerId: r._id.customerId ? r._id.customerId.toString() : null,
          customerName: r.customerName,
          beatId: beatIdStr,
          beatCode: label.beatCode,
          beatName: label.beatName,
          invoiceCount: r.invoiceCount,
          grossSalesPaise: r.grossSalesPaise,
          outstandingPaise: r.outstandingPaise,
        };
      }),
      byBeat: Array.from(byBeatMap.values()).sort((a, b) => b.grossSalesPaise - a.grossSalesPaise),
    };
  },
  async getInventoryData(businessId) {
    const bid = new Types.ObjectId(businessId);
    const products = await Product.find(
      { businessId: bid, status: 'ACTIVE' },
      {
        name: 1,
        sku: 1,
        category: 1,
        unit: 1,
        availableStock: 1,
        lowStockThreshold: 1,
      },
    )
      .sort({ availableStock: 1, name: 1 })
      .lean();
    return {
      totalActiveSkus: products.length,
      totalUnitsInStock: products.reduce((s, p) => s + p.availableStock, 0),
      lowStockCount: products.filter(
        (p) => p.availableStock > 0 && p.availableStock <= p.lowStockThreshold,
      ).length,
      outOfStockCount: products.filter((p) => p.availableStock === 0).length,
      items: products.map((p) => ({
        productId: p._id.toString(),
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        availableStock: p.availableStock,
        lowStockThreshold: p.lowStockThreshold,
      })),
    };
  },
};

export interface ReportsRouterDeps {
  repo?: ReportsRepository;
  authRepo?: AuthRepository;
  dailyStockRegisterRepo?: DailyStockRegisterRepository;
}

export const createDashboardRouter = (deps: ReportsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseReportsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const router = Router();
  router.use(requireAuth, reportRateLimiter);

  router.get('/summary', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = req.auth!;
      const canViewFinancials = hasPermission(auth.permissions, 'reports:export');
      const inventory = await repo.getInventoryCounts(auth.businessId);

      if (!canViewFinancials) {
        res.status(200).json({
          success: true,
          data: {
            inventory,
            financials: null,
          },
        });
        return;
      }

      const financials = await repo.getFinancialSummary(auth.businessId);
      res.status(200).json({
        success: true,
        data: {
          inventory,
          financials,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
};

export const createReportsRouter = (deps: ReportsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseReportsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const router = Router();
  router.use(requireAuth, reportRateLimiter);

  router.get(
    '/sales',
    requirePermission('reports:export'),
    validateRequest({ query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        res.status(200).json({
          success: true,
          data: await repo.getSalesData(req.auth!.businessId, from, to, q.beatId),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/collections',
    requirePermission('reports:export'),
    validateRequest({ query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        res.status(200).json({
          success: true,
          data: await repo.getCollectionsData(req.auth!.businessId, from, to, q.beatId),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/outstanding',
    requirePermission('reports:export'),
    validateRequest({ query: outstandingQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof outstandingQuerySchema>;
        res.status(200).json({
          success: true,
          data: await repo.getOutstandingData(req.auth!.businessId, q.beatId),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/purchases',
    requirePermission('reports:export'),
    validateRequest({ query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        const data = await repo.getPurchasesData(req.auth!.businessId, from, to);
        res.status(200).json({
          success: true,
          data: {
            range: data.range,
            totalPurchaseValuePaise: data.totalPurchaseValuePaise,
            trend: data.trend,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/products',
    requirePermission('reports:export'),
    validateRequest({ query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        res.status(200).json({
          success: true,
          data: await repo.getProductsData(req.auth!.businessId, from, to),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/customers',
    requirePermission('reports:export'),
    validateRequest({ query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        res.status(200).json({
          success: true,
          data: await repo.getCustomersData(req.auth!.businessId, from, to, q.beatId),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // Inventory report deliberately contains zero financial sales revenue.
  router.get(
    '/inventory',
    requireAnyPermission(['inventory:view_reports', 'reports:export']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        res.status(200).json({
          success: true,
          data: await repo.getInventoryData(req.auth!.businessId),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  const registerRepo = deps.dailyStockRegisterRepo ?? mongooseDailyStockRegisterRepository;

  // Daily Stock & Sales Register — quantities & movement audit only (no financial revenue leaked).
  router.get(
    '/daily-stock-register',
    requireAnyPermission([
      'inventory:view_reports',
      'reports:export',
      'billing:view_history',
      'billing:create',
    ]),
    validateRequest({ query: registerDateQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof registerDateQuerySchema>;
        const todayDateKey = getBusinessDateKey(new Date());
        const dateKey = q.date ?? todayDateKey;
        const { products, movements } = await registerRepo.getProductsAndMovements(
          req.auth!.businessId,
        );
        res.status(200).json({
          success: true,
          data: computeDailyStockRegister({ dateKey, todayDateKey, products, movements }),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/daily-stock-register/movements',
    requireAnyPermission(['inventory:view_reports', 'reports:export', 'inventory:update_stock']),
    validateRequest({ query: registerMovementsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof registerMovementsQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        const items = await registerRepo.getProductMovementsInRange(
          req.auth!.businessId,
          q.productId,
          from,
          to,
        );
        res.status(200).json({
          success: true,
          data: {
            productId: q.productId,
            range: { from, to },
            items,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/daily-stock-register/export',
    requireAnyPermission(['inventory:view_reports', 'reports:export']),
    validateRequest({ query: registerExportQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const q = req.query as unknown as z.infer<typeof registerExportQuerySchema>;
        const todayDateKey = getBusinessDateKey(new Date());
        const dateKey = q.date ?? q.from ?? todayDateKey;
        const bid = req.auth!.businessId;

        if (q.mode === 'movements') {
          const rangeFrom = q.from ?? dateKey;
          const rangeTo = q.to ?? dateKey;
          const { from, to } = parseRange(rangeFrom, rangeTo);
          const { products, movements } = await registerRepo.getProductsAndMovements(bid);
          const register = computeDailyStockRegister({
            dateKey,
            todayDateKey,
            products,
            movements,
          });
          const movementRows = await registerRepo.getProductMovementsInRange(
            bid,
            q.productId,
            from,
            to,
          );
          const csv = buildDailyStockRegisterCsv('movements', register, movementRows);
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="billmate-stock-movements-${from}-to-${to}.csv"`,
          );
          res.status(200).send(csv);
          return;
        }

        const { products, movements } = await registerRepo.getProductsAndMovements(bid);
        const register = computeDailyStockRegister({
          dateKey,
          todayDateKey,
          products,
          movements,
        });
        const csv = buildDailyStockRegisterCsv(q.mode, register);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="billmate-daily-register-${q.mode}-${dateKey}.csv"`,
        );
        res.status(200).send(csv);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:type/export',
    requirePermission('reports:export'),
    validateRequest({ params: exportParamSchema, query: reportRangeQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const type = req.params.type as (typeof EXPORT_TYPES)[number];
        const q = req.query as unknown as z.infer<typeof reportRangeQuerySchema>;
        const { from, to } = parseRange(q.from, q.to);
        const bid = req.auth!.businessId;

        let csv = '';
        if (type === 'sales') {
          const d = await repo.getSalesData(bid, from, to, q.beatId);
          csv = buildRfc4180Csv(
            [
              'Date',
              'Invoices',
              'Gross Sales (INR)',
              'Return Credits (INR)',
              'Net Sales (INR)',
              'Tax (INR)',
            ],
            d.trend.map((r) => [
              r.dateKey,
              r.invoiceCount,
              formatPaiseCsv(r.grossSalesPaise),
              formatPaiseCsv(r.returnCreditsPaise),
              formatPaiseCsv(r.netSalesPaise),
              formatPaiseCsv(r.taxPaise),
            ]),
          );
        } else if (type === 'collections') {
          const d = await repo.getCollectionsData(bid, from, to, q.beatId);
          csv = buildRfc4180Csv(
            ['Date', 'Payments Count', 'Collected (INR)'],
            d.trend.map((r) => [r.dateKey, r.count, formatPaiseCsv(r.amountPaise)]),
          );
        } else if (type === 'beats') {
          const [salesData, colData] = await Promise.all([
            repo.getSalesData(bid, from, to),
            repo.getCollectionsData(bid, from, to),
          ]);
          const merged = new Map<
            string,
            {
              beatCode: string;
              beatName: string;
              invoiceCount: number;
              grossSalesPaise: number;
              returnCreditsPaise: number;
              netSalesPaise: number;
              collectedPaise: number;
            }
          >();
          for (const r of salesData.byBeat ?? []) {
            merged.set(r.beatId ?? 'UNASSIGNED', {
              beatCode: r.beatCode,
              beatName: r.beatName,
              invoiceCount: r.invoiceCount,
              grossSalesPaise: r.grossSalesPaise,
              returnCreditsPaise: r.returnCreditsPaise,
              netSalesPaise: r.netSalesPaise,
              collectedPaise: 0,
            });
          }
          for (const c of colData.byBeat ?? []) {
            const key = c.beatId ?? 'UNASSIGNED';
            const existing = merged.get(key);
            if (existing) {
              existing.collectedPaise = c.amountPaise;
            } else {
              merged.set(key, {
                beatCode: c.beatCode,
                beatName: c.beatName,
                invoiceCount: 0,
                grossSalesPaise: 0,
                returnCreditsPaise: 0,
                netSalesPaise: 0,
                collectedPaise: c.amountPaise,
              });
            }
          }
          const beatRows = Array.from(merged.values()).sort(
            (a, b) => b.netSalesPaise - a.netSalesPaise || b.collectedPaise - a.collectedPaise,
          );
          csv = buildRfc4180Csv(
            [
              'Beat Code',
              'Beat Name',
              'Invoices',
              'Gross Sales (INR)',
              'Return Credits (INR)',
              'Net Sales (INR)',
              'Collected (INR)',
            ],
            beatRows.map((r) => [
              r.beatCode,
              r.beatName,
              r.invoiceCount,
              formatPaiseCsv(r.grossSalesPaise),
              formatPaiseCsv(r.returnCreditsPaise),
              formatPaiseCsv(r.netSalesPaise),
              formatPaiseCsv(r.collectedPaise),
            ]),
          );
        } else if (type === 'products') {
          const d = await repo.getProductsData(bid, from, to);
          csv = buildRfc4180Csv(
            [
              'SKU',
              'Product',
              'Category',
              'Qty Sold',
              'Qty Returned',
              'Gross Sales (INR)',
              'Return Credits (INR)',
              'Net Sales (INR)',
            ],
            d.items.map((r) => [
              r.sku,
              r.productName,
              r.category,
              r.quantitySold,
              r.quantityReturned,
              formatPaiseCsv(r.grossSalesPaise),
              formatPaiseCsv(r.returnCreditsPaise),
              formatPaiseCsv(r.netSalesPaise),
            ]),
          );
        } else if (type === 'inventory') {
          const d = await repo.getInventoryData(bid);
          csv = buildRfc4180Csv(
            ['SKU', 'Product', 'Category', 'Unit', 'Available Stock', 'Low Stock Threshold'],
            d.items.map((r) => [
              r.sku,
              r.name,
              r.category,
              r.unit,
              r.availableStock,
              r.lowStockThreshold,
            ]),
          );
        } else if (type === 'outstanding') {
          const d = await repo.getOutstandingData(bid, q.beatId);
          csv = buildRfc4180Csv(
            [
              'Invoice #',
              'Customer',
              'Beat Code',
              'Beat Name',
              'Date',
              'Total (INR)',
              'Paid (INR)',
              'Balance Due (INR)',
              'Status',
            ],
            d.items.map((r) => [
              r.invoiceNumber,
              r.customerName,
              r.beatCode ?? 'UNASSIGNED',
              r.beatName ?? 'Unassigned / Walk-in',
              r.dateKey,
              formatPaiseCsv(r.grandTotalPaise),
              formatPaiseCsv(r.amountPaidPaise),
              formatPaiseCsv(r.effectiveBalanceDuePaise),
              r.paymentStatus,
            ]),
          );
        } else if (type === 'purchases') {
          const d = await repo.getPurchasesData(bid, from, to);
          csv = buildRfc4180Csv(
            ['PO Ref', 'Supplier', 'Date', 'Total (INR)', 'Stock Status'],
            d.exportRows.map((r) => [
              r.purchaseReference,
              r.supplierName,
              r.purchaseDate,
              formatPaiseCsv(r.grandTotalPaise),
              r.stockStatus,
            ]),
          );
        } else {
          const d = await repo.getCustomersData(bid, from, to, q.beatId);
          csv = buildRfc4180Csv(
            [
              'Customer',
              'Beat Code',
              'Beat Name',
              'Invoices',
              'Gross Sales (INR)',
              'Outstanding (INR)',
            ],
            d.items.map((r) => [
              r.customerName,
              r.beatCode ?? 'UNASSIGNED',
              r.beatName ?? 'Unassigned / Walk-in',
              r.invoiceCount,
              formatPaiseCsv(r.grossSalesPaise),
              formatPaiseCsv(r.outstandingPaise),
            ]),
          );
        }

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="billmate-${type}-${from}-to-${to}.csv"`,
        );
        res.status(200).send(csv);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
};

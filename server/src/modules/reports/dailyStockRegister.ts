import { Types } from 'mongoose';
import { z } from 'zod';
import { Product, StaffUser, StockMovement, type StockMovementType } from '../../models';
import { AppError } from '../../utils/AppError';
import { getBusinessDateKey } from '../../utils/billing';
import { buildRfc4180Csv } from './csvExport';

export const REGISTER_EXPORT_MODES = [
  'register',
  'sales',
  'received',
  'closing',
  'movements',
] as const;
export type RegisterExportMode = (typeof REGISTER_EXPORT_MODES)[number];

export const registerDateQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.')
    .optional(),
});

export const registerMovementsQuerySchema = z.object({
  productId: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{24}$/, 'Invalid productId.'),
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.'),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.'),
});

export const registerExportQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.')
    .optional(),
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.')
    .optional(),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.')
    .optional(),
  mode: z.enum(REGISTER_EXPORT_MODES).default('register'),
  productId: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{24}$/, 'Invalid productId.')
    .optional(),
});

/**
 * Returns exact UTC Date boundaries for a business date in Asia/Kolkata (+05:30).
 * India observes no Daylight Saving Time, so the offset is always +05:30.
 */
export const getIstDayBounds = (dateKey: string): { start: Date; endExclusive: Date } => {
  const start = new Date(`${dateKey}T00:00:00.000+05:30`);
  if (Number.isNaN(start.getTime()) || getBusinessDateKey(start) !== dateKey) {
    throw AppError.badRequest('INVALID_DATE', `Invalid calendar date: ${dateKey}.`);
  }
  return {
    start,
    endExclusive: new Date(start.getTime() + 86_400_000),
  };
};

export interface RegisterProductRecord {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface RegisterMovementRecord {
  id: string;
  productId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  resultingQuantity: number;
  sourceType: string;
  sourceId: string;
  actorStaffId: string;
  actorName?: string;
  reference: string | null;
  reason: string | null;
  occurredAt: Date;
}

export interface DailyStockRegisterRow {
  serialNo: number;
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  status: 'ACTIVE' | 'INACTIVE';
  lowStockThreshold: number;
  /** Previous day's closing stock (ledger sum strictly before selected date). */
  previousClosingQty: number;
  /** Additional stock received on selected date: PURCHASE_IN + RETURN_RESTOCK_IN + OPENING_STOCK. */
  stockReceivedQty: number;
  /** Breakdown of stock additions on the selected date. */
  purchaseInQty: number;
  returnRestockInQty: number;
  openingEntryQty: number;
  /** Net quantity sold on selected date: gross SALE_OUT - SALE_CANCEL_IN. */
  saleQty: number;
  grossSaleOutQty: number;
  saleCancelInQty: number;
  /** Net physical audit stock adjustments on selected date (can be negative). */
  auditAdjustmentQty: number;
  /** Calculated closing stock at end of selected date: prev + stockReceived - sale + auditAdjustment. */
  closingStockQty: number;
  /** Current live product.availableStock from catalog (for reconciliation visibility). */
  liveStockQty: number;
  /** True when live catalog stock matches the cumulative ledger (relevant when viewing today). */
  reconciled: boolean;
  /** Stock health classification based on closingStockQty and lowStockThreshold. */
  stockHealth: 'OUT' | 'LOW' | 'OK';
  /** Number of ledger movements recorded on the selected date. */
  movementCount: number;
  /** Human-readable movement sources recorded on the selected date. */
  sources: string[];
}

export interface DailyStockRegisterSummary {
  totalProducts: number;
  totalPreviousClosingQty: number;
  totalStockReceivedQty: number;
  totalSaleQty: number;
  totalAuditAdjustmentQty: number;
  totalClosingStockQty: number;
  totalCurrentStockQty: number;
  zeroStockCount: number;
  lowStockCount: number;
  unreconciledCount: number;
}

export interface DailyStockRegisterDTO {
  date: string;
  todayDate: string;
  isToday: boolean;
  timezone: 'Asia/Kolkata';
  summary: DailyStockRegisterSummary;
  rows: DailyStockRegisterRow[];
}

const SOURCE_LABEL_BY_TYPE: Record<StockMovementType, string> = {
  OPENING_STOCK: 'Opening Entry',
  PURCHASE_IN: 'Purchase Bill',
  RETURN_RESTOCK_IN: 'Sales Return Restock',
  SALE_OUT: 'Sale Invoice',
  SALE_CANCEL_IN: 'Cancelled Invoice',
  AUDIT_ADJUSTMENT: 'Stock Audit',
};

/**
 * Pure, deterministic calculation engine for the Daily Stock & Sales Register.
 * Uses the append-only StockMovement ledger as the single source of truth so:
 *   closingStockQty = previousClosingQty + stockReceivedQty - saleQty + auditAdjustmentQty
 * always reconciles to cumulative sum(quantityDelta) up to end of selected business date.
 */
export const computeDailyStockRegister = (params: {
  dateKey: string;
  todayDateKey: string;
  products: readonly RegisterProductRecord[];
  movements: readonly RegisterMovementRecord[];
}): DailyStockRegisterDTO => {
  const { dateKey, todayDateKey, products, movements } = params;
  const { start, endExclusive } = getIstDayBounds(dateKey);
  const startMs = start.getTime();
  const endMs = endExclusive.getTime();

  interface Acc {
    previousClosing: number;
    purchaseIn: number;
    returnRestockIn: number;
    openingEntry: number;
    grossSaleOut: number;
    saleCancelIn: number;
    auditAdjustment: number;
    cumulativeAll: number;
    movementCount: number;
    sourceSet: Set<string>;
  }

  const accByProduct = new Map<string, Acc>();
  const getAcc = (productId: string): Acc => {
    let acc = accByProduct.get(productId);
    if (!acc) {
      acc = {
        previousClosing: 0,
        purchaseIn: 0,
        returnRestockIn: 0,
        openingEntry: 0,
        grossSaleOut: 0,
        saleCancelIn: 0,
        auditAdjustment: 0,
        cumulativeAll: 0,
        movementCount: 0,
        sourceSet: new Set<string>(),
      };
      accByProduct.set(productId, acc);
    }
    return acc;
  };

  for (const m of movements) {
    const acc = getAcc(m.productId);
    acc.cumulativeAll += m.quantityDelta;
    const ts = m.occurredAt.getTime();

    if (ts < startMs) {
      acc.previousClosing += m.quantityDelta;
    } else if (ts < endMs) {
      acc.movementCount += 1;
      acc.sourceSet.add(SOURCE_LABEL_BY_TYPE[m.movementType] ?? m.sourceType);
      switch (m.movementType) {
        case 'PURCHASE_IN':
          acc.purchaseIn += m.quantityDelta;
          break;
        case 'RETURN_RESTOCK_IN':
          acc.returnRestockIn += m.quantityDelta;
          break;
        case 'OPENING_STOCK':
          acc.openingEntry += m.quantityDelta;
          break;
        case 'SALE_OUT':
          acc.grossSaleOut += Math.abs(m.quantityDelta);
          break;
        case 'SALE_CANCEL_IN':
          acc.saleCancelIn += m.quantityDelta;
          break;
        case 'AUDIT_ADJUSTMENT':
          acc.auditAdjustment += m.quantityDelta;
          break;
      }
    }
  }

  // Include all ACTIVE products (even with zero movement) plus INACTIVE products
  // that had movement on the selected date or non-zero closing stock on that date.
  const sortedProducts = [...products]
    .filter((p) => {
      if (p.status === 'ACTIVE') return true;
      const acc = accByProduct.get(p.id);
      if (!acc) return false;
      const closing =
        acc.previousClosing +
        acc.purchaseIn +
        acc.returnRestockIn +
        acc.openingEntry -
        (acc.grossSaleOut - acc.saleCancelIn) +
        acc.auditAdjustment;
      return acc.movementCount > 0 || closing !== 0;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en-IN'));

  let totalPreviousClosingQty = 0;
  let totalStockReceivedQty = 0;
  let totalSaleQty = 0;
  let totalAuditAdjustmentQty = 0;
  let totalClosingStockQty = 0;
  let totalCurrentStockQty = 0;
  let zeroStockCount = 0;
  let lowStockCount = 0;
  let unreconciledCount = 0;

  const rows: DailyStockRegisterRow[] = sortedProducts.map((p, idx) => {
    const acc = getAcc(p.id);
    const stockReceivedQty = acc.purchaseIn + acc.returnRestockIn + acc.openingEntry;
    const saleQty = acc.grossSaleOut - acc.saleCancelIn;
    const closingStockQty = acc.previousClosing + stockReceivedQty - saleQty + acc.auditAdjustment;
    const reconciled = acc.cumulativeAll === p.availableStock;
    const stockHealth: DailyStockRegisterRow['stockHealth'] =
      closingStockQty <= 0
        ? 'OUT'
        : p.lowStockThreshold > 0 && closingStockQty <= p.lowStockThreshold
          ? 'LOW'
          : 'OK';

    totalPreviousClosingQty += acc.previousClosing;
    totalStockReceivedQty += stockReceivedQty;
    totalSaleQty += saleQty;
    totalAuditAdjustmentQty += acc.auditAdjustment;
    totalClosingStockQty += closingStockQty;
    totalCurrentStockQty += p.availableStock;
    if (closingStockQty <= 0) zeroStockCount += 1;
    else if (stockHealth === 'LOW') lowStockCount += 1;
    if (!reconciled) unreconciledCount += 1;

    return {
      serialNo: idx + 1,
      productId: p.id,
      productName: p.name,
      sku: p.sku,
      category: p.category,
      unit: p.unit,
      status: p.status,
      lowStockThreshold: p.lowStockThreshold,
      previousClosingQty: acc.previousClosing,
      stockReceivedQty,
      purchaseInQty: acc.purchaseIn,
      returnRestockInQty: acc.returnRestockIn,
      openingEntryQty: acc.openingEntry,
      saleQty,
      grossSaleOutQty: acc.grossSaleOut,
      saleCancelInQty: acc.saleCancelIn,
      auditAdjustmentQty: acc.auditAdjustment,
      closingStockQty,
      liveStockQty: p.availableStock,
      reconciled,
      stockHealth,
      movementCount: acc.movementCount,
      sources: Array.from(acc.sourceSet),
    };
  });

  return {
    date: dateKey,
    todayDate: todayDateKey,
    isToday: dateKey === todayDateKey,
    timezone: 'Asia/Kolkata',
    summary: {
      totalProducts: rows.length,
      totalPreviousClosingQty,
      totalStockReceivedQty,
      totalSaleQty,
      totalAuditAdjustmentQty,
      totalClosingStockQty,
      totalCurrentStockQty,
      zeroStockCount,
      lowStockCount,
      unreconciledCount,
    },
    rows,
  };
};

export interface DailyStockRegisterRepository {
  getProductsAndMovements(businessId: string): Promise<{
    products: RegisterProductRecord[];
    movements: RegisterMovementRecord[];
  }>;
  getProductMovementsInRange(
    businessId: string,
    productId: string | undefined,
    fromDateKey: string,
    toDateKey: string,
  ): Promise<
    Array<
      RegisterMovementRecord & {
        productName: string;
        sku: string;
        unit: string;
      }
    >
  >;
}

export const mongooseDailyStockRegisterRepository: DailyStockRegisterRepository = {
  async getProductsAndMovements(businessId) {
    const bid = new Types.ObjectId(businessId);
    const [products, movements] = await Promise.all([
      Product.find({ businessId: bid })
        .select('name sku category unit availableStock lowStockThreshold status')
        .lean(),
      StockMovement.find({ businessId: bid })
        .select(
          'productId movementType quantityDelta resultingQuantity sourceType sourceId actorStaffId reference reason occurredAt',
        )
        .lean(),
    ]);

    return {
      products: products.map((p) => ({
        id: String(p._id),
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        availableStock: p.availableStock,
        lowStockThreshold: p.lowStockThreshold,
        status: p.status,
      })),
      movements: movements.map((m) => ({
        id: String(m._id),
        productId: String(m.productId),
        movementType: m.movementType,
        quantityDelta: m.quantityDelta,
        resultingQuantity: m.resultingQuantity,
        sourceType: m.sourceType,
        sourceId: String(m.sourceId),
        actorStaffId: String(m.actorStaffId),
        reference: m.reference ?? null,
        reason: m.reason ?? null,
        occurredAt: new Date(m.occurredAt),
      })),
    };
  },

  async getProductMovementsInRange(businessId, productId, fromDateKey, toDateKey) {
    const bid = new Types.ObjectId(businessId);
    const { start } = getIstDayBounds(fromDateKey);
    const { endExclusive } = getIstDayBounds(toDateKey);

    const filter: Record<string, unknown> = {
      businessId: bid,
      occurredAt: { $gte: start, $lt: endExclusive },
    };
    if (productId) {
      filter.productId = new Types.ObjectId(productId);
    }

    const [movements, products, staffUsers] = await Promise.all([
      StockMovement.find(filter).sort({ occurredAt: -1, createdAt: -1 }).lean(),
      Product.find({
        businessId: bid,
        ...(productId ? { _id: new Types.ObjectId(productId) } : {}),
      })
        .select('name sku unit')
        .lean(),
      StaffUser.find({ businessId: bid }).select('fullName').lean(),
    ]);

    const productMap = new Map(products.map((p) => [String(p._id), p]));
    const staffMap = new Map(staffUsers.map((s) => [String(s._id), s.fullName]));

    return movements.map((m) => {
      const prod = productMap.get(String(m.productId));
      return {
        id: String(m._id),
        productId: String(m.productId),
        productName: prod?.name ?? 'Unknown Item',
        sku: prod?.sku ?? '—',
        unit: prod?.unit ?? 'unit',
        movementType: m.movementType,
        quantityDelta: m.quantityDelta,
        resultingQuantity: m.resultingQuantity,
        sourceType: m.sourceType,
        sourceId: String(m.sourceId),
        actorStaffId: String(m.actorStaffId),
        actorName: staffMap.get(String(m.actorStaffId)) ?? 'Staff',
        reference: m.reference ?? null,
        reason: m.reason ?? null,
        occurredAt: new Date(m.occurredAt),
      };
    });
  },
};

export const buildDailyStockRegisterCsv = (
  mode: RegisterExportMode,
  register: DailyStockRegisterDTO,
  movementRows: readonly (RegisterMovementRecord & {
    productName: string;
    sku: string;
    unit: string;
  })[] = [],
): string => {
  switch (mode) {
    case 'register':
      return buildRfc4180Csv(
        [
          'S.No',
          'Product Description',
          'SKU / Item Code',
          'Unit',
          'Closing (Prev)',
          'Stock Received',
          'Sale',
          'Audit Adj.',
          'New Closing',
          'Sources',
        ],
        register.rows.map((r) => [
          r.serialNo,
          r.productName,
          r.sku,
          r.unit,
          r.previousClosingQty,
          r.stockReceivedQty,
          r.saleQty,
          r.auditAdjustmentQty,
          r.closingStockQty,
          r.sources.join('; '),
        ]),
      );
    case 'sales':
      return buildRfc4180Csv(
        [
          'S.No',
          'Date',
          'Product Description',
          'SKU / Item Code',
          'Unit',
          'Gross Sale Out',
          'Cancelled Invoice Restored',
          'Net Sale Qty',
        ],
        register.rows.map((r) => [
          r.serialNo,
          register.date,
          r.productName,
          r.sku,
          r.unit,
          r.grossSaleOutQty,
          r.saleCancelInQty,
          r.saleQty,
        ]),
      );
    case 'received':
      return buildRfc4180Csv(
        [
          'S.No',
          'Date',
          'Product Description',
          'SKU / Item Code',
          'Unit',
          'Purchase In',
          'Sales Return Restock',
          'Opening Entry',
          'Total Stock Received',
        ],
        register.rows.map((r) => [
          r.serialNo,
          register.date,
          r.productName,
          r.sku,
          r.unit,
          r.purchaseInQty,
          r.returnRestockInQty,
          r.openingEntryQty,
          r.stockReceivedQty,
        ]),
      );
    case 'closing':
      return buildRfc4180Csv(
        [
          'S.No',
          'Date',
          'Product Description',
          'SKU / Item Code',
          'Unit',
          'Closing Stock',
          'Low Stock Threshold',
          'Status',
        ],
        register.rows.map((r) => [
          r.serialNo,
          register.date,
          r.productName,
          r.sku,
          r.unit,
          r.closingStockQty,
          r.lowStockThreshold,
          r.stockHealth,
        ]),
      );
    case 'movements':
      return buildRfc4180Csv(
        [
          'Date (IST)',
          'Product Description',
          'SKU / Item Code',
          'Unit',
          'Movement Type',
          'Delta',
          'Resulting Qty',
          'Source',
          'Reference',
          'Reason',
          'Recorded By',
        ],
        movementRows.map((m) => [
          getBusinessDateKey(m.occurredAt),
          m.productName,
          m.sku,
          m.unit,
          m.movementType,
          m.quantityDelta,
          m.resultingQuantity,
          m.sourceType,
          m.reference ?? '',
          m.reason ?? '',
          m.actorName ?? '',
        ]),
      );
  }
};

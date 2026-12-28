import type { Product } from '../../products/types';
import type {
  AuditDashboardSummary,
  AuditLineStatus,
  AuditLineSummary,
  StaleStockItem,
  StockAuditItemSnapshot,
  StockAuditRecord,
} from '../types';

export const detectStaleAuditItems = (
  audit: Pick<StockAuditRecord, 'items'>,
  products: readonly Product[],
): StaleStockItem[] => {
  const stale: StaleStockItem[] = [];
  for (const item of audit.items) {
    const live = products.find((p) => p.id === item.productId);
    if (!live) continue;
    if (live.availableStock !== item.systemQuantity) {
      stale.push({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
        snapshotQty: item.systemQuantity,
        currentQty: live.availableStock,
      });
    }
  }
  return stale;
};

export const calculateLineDifference = (
  item: Pick<StockAuditItemSnapshot, 'systemQuantity' | 'physicalQuantity'>,
): number | null => {
  if (item.physicalQuantity === null) return null;
  return item.physicalQuantity - item.systemQuantity;
};

export const getAuditLineStatus = (
  item: Pick<StockAuditItemSnapshot, 'systemQuantity' | 'physicalQuantity'>,
): AuditLineStatus => {
  const diff = calculateLineDifference(item);
  if (diff === null) return 'Not Counted';
  if (diff === 0) return 'Matched';
  if (diff < 0) return 'Shortage';
  return 'Excess';
};

export const summarizeAuditLines = (
  items: readonly Pick<StockAuditItemSnapshot, 'systemQuantity' | 'physicalQuantity'>[],
): AuditLineSummary => {
  let countedCount = 0;
  let uncountedCount = 0;
  let matchedCount = 0;
  let shortageCount = 0;
  let excessCount = 0;
  let totalShortageQty = 0;
  let totalExcessQty = 0;

  for (const item of items) {
    const diff = calculateLineDifference(item);
    if (diff === null) {
      uncountedCount += 1;
    } else {
      countedCount += 1;
      if (diff === 0) {
        matchedCount += 1;
      } else if (diff < 0) {
        shortageCount += 1;
        totalShortageQty += Math.abs(diff);
      } else {
        excessCount += 1;
        totalExcessQty += diff;
      }
    }
  }

  return {
    totalSelected: items.length,
    countedCount,
    uncountedCount,
    matchedCount,
    shortageCount,
    excessCount,
    discrepancyCount: shortageCount + excessCount,
    totalShortageQty,
    totalExcessQty,
  };
};

export const computeAuditDashboardSummary = (
  audits: readonly StockAuditRecord[],
): AuditDashboardSummary => {
  let draftCount = 0;
  let completedCount = 0;
  let totalDiscrepancyProducts = 0;

  for (const audit of audits) {
    if (audit.status === 'Draft') draftCount += 1;
    else if (audit.status === 'Completed') {
      completedCount += 1;
      totalDiscrepancyProducts += summarizeAuditLines(audit.items).discrepancyCount;
    }
  }

  return {
    totalAudits: audits.length,
    draftCount,
    completedCount,
    totalDiscrepancyProducts,
  };
};

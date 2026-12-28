export type StockAuditStatus = 'Draft' | 'Completed' | 'Cancelled';

export type AuditLineStatus = 'Not Counted' | 'Matched' | 'Shortage' | 'Excess';

/**
 * Immutable product snapshot captured when a physical audit line is created.
 * Editing the live product catalog must never mutate historical audit snapshots.
 */
export interface StockAuditItemSnapshot {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  systemQuantity: number;
  physicalQuantity: number | null;
}

export interface StockAdjustmentRecord {
  id: string;
  auditId: string;
  auditReference: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  systemQtyBefore: number;
  physicalQuantity: number;
  difference: number; // physicalQuantity - systemQtyBefore (non-zero)
  systemQtyAfter: number;
  adjustmentDate: string; // YYYY-MM-DD
  reason?: string;
  appliedBy: string;
  createdAt: string; // ISO timestamp
}

export interface StockAuditRecord {
  id: string;
  auditReference: string; // Mock ref (e.g., AUD-SAMPLE-0001)
  title?: string;
  auditDate: string; // YYYY-MM-DD
  status: StockAuditStatus;
  notes?: string;
  items: readonly StockAuditItemSnapshot[];
  adjustments: readonly StockAdjustmentRecord[];
  createdBy: string;
  completedBy?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStockAuditInput {
  auditDate: string;
  title?: string;
  notes?: string;
  createdBy: string;
  items: readonly {
    productId: string;
    productName: string;
    sku: string;
    unit: string;
    systemQuantity: number;
    physicalQuantity: number | null;
  }[];
}

export interface AuditLineSummary {
  totalSelected: number;
  countedCount: number;
  uncountedCount: number;
  matchedCount: number;
  shortageCount: number;
  excessCount: number;
  discrepancyCount: number;
  totalShortageQty: number;
  totalExcessQty: number;
}

export interface AuditDashboardSummary {
  totalAudits: number;
  draftCount: number;
  completedCount: number;
  totalDiscrepancyProducts: number;
}

export interface StaleStockItem {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  snapshotQty: number;
  currentQty: number;
}

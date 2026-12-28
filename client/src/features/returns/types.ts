import type { PaymentMethod } from '../billing/types';

export type ReturnReason =
  | 'Defective / Damaged'
  | 'Wrong Item Delivered'
  | 'Quality Issue'
  | 'Customer Changed Mind'
  | 'Expired / Near Expiry'
  | 'Other';

export type ReturnItemCondition = 'Good / Sealed' | 'Opened' | 'Damaged';

export type ReturnStatus = 'Confirmed';

export type RefundStatus = 'Not Eligible' | 'Pending' | 'Partially Refunded' | 'Refunded';

export type RestockSummaryStatus = 'Restocked' | 'Partial Restock' | 'No Restock';

/**
 * Immutable returned line-item snapshot tied to the original invoice snapshot.
 * Never depends on live mutable product names/prices for display.
 */
export interface SalesReturnItemSnapshot {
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
  condition: ReturnItemCondition;
  restock: boolean;
  restockApplied: boolean;
}

/**
 * Outgoing refund ledger entry stored separately from incoming payment collections.
 */
export interface RefundRecord {
  id: string;
  refundReference: string; // Mock ref (e.g., REF-SAMPLE-0001)
  returnId: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  amountPaise: number;
  refundMethod: PaymentMethod;
  refundDate: string; // YYYY-MM-DD
  transactionReference?: string;
  notes?: string;
  processedBy: string;
  createdAt: string; // ISO timestamp
}

export interface SalesReturnRecord {
  id: string;
  returnNumber: string; // Mock ref (e.g., RET-SAMPLE-0001)
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string; // ISO timestamp snapshot
  customerId: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  returnDate: string; // YYYY-MM-DD
  reason: ReturnReason;
  notes?: string;
  items: readonly SalesReturnItemSnapshot[];
  totalReturnQuantity: number;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  returnTotalPaise: number;
  /** Portion of return value applied to reduce the invoice's unpaid outstanding balance first. */
  outstandingAdjustmentPaise: number;
  /** Remaining return value attributable to already-paid goods (eligible for outgoing refund). */
  refundableCapPaise: number;
  refundedAmountPaise: number;
  returnStatus: ReturnStatus;
  refundStatus: RefundStatus;
  restockStatus: RestockSummaryStatus;
  restockBatchApplied: boolean;
  createdBy: string;
  createdAt: string; // ISO timestamp
}

export interface CreateSalesReturnLineInput {
  productId: string;
  returnQuantity: number;
  condition: ReturnItemCondition;
  restock: boolean;
}

export interface CreateSalesReturnInput {
  invoiceId: string;
  returnDate: string;
  reason: ReturnReason;
  notes?: string;
  createdBy: string;
  canApplyRestock: boolean;
  items: readonly CreateSalesReturnLineInput[];
}

export interface ProcessRefundInput {
  returnId: string;
  amountPaise: number;
  refundMethod: PaymentMethod;
  refundDate: string;
  transactionReference?: string;
  notes?: string;
  processedBy: string;
}

export interface SalesReturnsSummary {
  totalReturns: number;
  totalReturnedQuantity: number;
  totalRefundedPaise: number;
  pendingRefundCount: number;
  pendingRefundAmountPaise: number;
}

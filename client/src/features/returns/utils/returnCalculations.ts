import type { BillingHistoryInvoice } from '../../billing-history/types';
import type {
  RefundRecord,
  RefundStatus,
  RestockSummaryStatus,
  SalesReturnItemSnapshot,
  SalesReturnRecord,
  SalesReturnsSummary,
} from '../types';

export interface AllocatedInvoiceLineValues {
  productId: string;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  netTotalPaise: number;
}

/**
 * Allocates invoice-level discount proportionally across original invoice snapshot lines
 * so sum(netTotalPaise) equals invoice.grandTotalPaise EXACTLY (zero rounding drift).
 */
export const allocateInvoiceLines = (
  invoice: BillingHistoryInvoice,
): AllocatedInvoiceLineValues[] => {
  const { items, subtotalPaise, discountPaise, grandTotalPaise } = invoice;
  if (items.length === 0) return [];
  if (subtotalPaise <= 0) {
    return items.map((item) => ({
      productId: item.productId,
      subtotalPaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      netTotalPaise: 0,
    }));
  }

  const clampedDiscount = Math.min(Math.max(0, discountPaise), subtotalPaise);
  let allocatedDiscount = 0;
  let totalNet = 0;

  const result: AllocatedInvoiceLineValues[] = items.map((item, idx) => {
    const isLast = idx === items.length - 1;
    const lineDiscount = isLast
      ? clampedDiscount - allocatedDiscount
      : Math.round((item.lineSubtotalPaise * clampedDiscount) / subtotalPaise);
    allocatedDiscount += lineDiscount;

    const lineTaxable = Math.max(0, item.lineSubtotalPaise - lineDiscount);
    const netTotalPaise = lineTaxable + item.lineTaxPaise;
    totalNet += netTotalPaise;

    return {
      productId: item.productId,
      subtotalPaise: item.lineSubtotalPaise,
      discountPaise: lineDiscount,
      taxPaise: item.lineTaxPaise,
      netTotalPaise,
    };
  });

  const drift = grandTotalPaise - totalNet;
  if (drift !== 0) {
    result[result.length - 1].netTotalPaise += drift;
  }

  return result;
};

export const getPreviouslyReturnedQtyMap = (
  invoiceId: string,
  returns: readonly SalesReturnRecord[],
): Map<string, number> => {
  const map = new Map<string, number>();
  for (const ret of returns) {
    if (ret.invoiceId !== invoiceId) continue;
    for (const item of ret.items) {
      map.set(item.productId, (map.get(item.productId) ?? 0) + item.returnQuantity);
    }
  }
  return map;
};

export const getPreviouslyReturnedValueMap = (
  invoiceId: string,
  returns: readonly SalesReturnRecord[],
): Map<
  string,
  { subtotalPaise: number; discountPaise: number; taxPaise: number; totalPaise: number }
> => {
  const map = new Map<
    string,
    { subtotalPaise: number; discountPaise: number; taxPaise: number; totalPaise: number }
  >();
  for (const ret of returns) {
    if (ret.invoiceId !== invoiceId) continue;
    for (const item of ret.items) {
      const prev = map.get(item.productId) ?? {
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
      };
      map.set(item.productId, {
        subtotalPaise: prev.subtotalPaise + item.lineSubtotalPaise,
        discountPaise: prev.discountPaise + item.lineDiscountPaise,
        taxPaise: prev.taxPaise + item.lineTaxPaise,
        totalPaise: prev.totalPaise + item.lineTotalPaise,
      });
    }
  }
  return map;
};

/**
 * Computes exact integer-paise return amounts for a single line item.
 * When returning the final remaining units of a line, assigns the exact remainder
 * so cumulative full returns equal the original invoice total to the exact paise.
 */
export const computeReturnLineAmounts = (
  allocatedLine: AllocatedInvoiceLineValues,
  originalQty: number,
  previouslyReturnedQty: number,
  previouslyReturnedValues: {
    subtotalPaise: number;
    discountPaise: number;
    taxPaise: number;
    totalPaise: number;
  },
  returnQty: number,
): {
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
} => {
  if (originalQty <= 0 || returnQty <= 0) {
    return { lineSubtotalPaise: 0, lineDiscountPaise: 0, lineTaxPaise: 0, lineTotalPaise: 0 };
  }

  const isFinalRemainder = previouslyReturnedQty + returnQty >= originalQty;
  if (isFinalRemainder) {
    return {
      lineSubtotalPaise: Math.max(
        0,
        allocatedLine.subtotalPaise - previouslyReturnedValues.subtotalPaise,
      ),
      lineDiscountPaise: Math.max(
        0,
        allocatedLine.discountPaise - previouslyReturnedValues.discountPaise,
      ),
      lineTaxPaise: Math.max(0, allocatedLine.taxPaise - previouslyReturnedValues.taxPaise),
      lineTotalPaise: Math.max(
        0,
        allocatedLine.netTotalPaise - previouslyReturnedValues.totalPaise,
      ),
    };
  }

  const lineSubtotalPaise = Math.round((allocatedLine.subtotalPaise * returnQty) / originalQty);
  const lineDiscountPaise = Math.round((allocatedLine.discountPaise * returnQty) / originalQty);
  const lineTaxPaise = Math.round((allocatedLine.taxPaise * returnQty) / originalQty);
  const lineTotalPaise = Math.max(0, lineSubtotalPaise - lineDiscountPaise + lineTaxPaise);

  return { lineSubtotalPaise, lineDiscountPaise, lineTaxPaise, lineTotalPaise };
};

export const getTotalRefundedForInvoice = (
  invoiceId: string,
  refundLedger: readonly RefundRecord[],
): number => {
  let sum = 0;
  for (const ref of refundLedger) {
    if (ref.invoiceId === invoiceId) {
      sum += ref.amountPaise;
    }
  }
  return sum;
};

export const getRemainingPaidPoolForInvoice = (
  invoice: Pick<BillingHistoryInvoice, 'id' | 'amountPaidPaise'>,
  refundLedger: readonly RefundRecord[],
): number =>
  Math.max(0, invoice.amountPaidPaise - getTotalRefundedForInvoice(invoice.id, refundLedger));

export const deriveRefundStatus = (
  refundableCapPaise: number,
  refundedAmountPaise: number,
): RefundStatus => {
  if (refundableCapPaise <= 0) return 'Not Eligible';
  if (refundedAmountPaise >= refundableCapPaise) return 'Refunded';
  if (refundedAmountPaise > 0) return 'Partially Refunded';
  return 'Pending';
};

export const deriveRestockStatus = (
  items: readonly Pick<SalesReturnItemSnapshot, 'restockApplied'>[],
): RestockSummaryStatus => {
  const restockedCount = items.filter((i) => i.restockApplied).length;
  if (restockedCount === 0) return 'No Restock';
  if (restockedCount === items.length) return 'Restocked';
  return 'Partial Restock';
};

export const computeSalesReturnsSummary = (
  returns: readonly SalesReturnRecord[],
  refundLedger: readonly RefundRecord[],
): SalesReturnsSummary => {
  let totalReturnedQuantity = 0;
  let pendingRefundCount = 0;
  let pendingRefundAmountPaise = 0;

  for (const ret of returns) {
    totalReturnedQuantity += ret.totalReturnQuantity;
    const remaining = Math.max(0, ret.refundableCapPaise - ret.refundedAmountPaise);
    if (
      (ret.refundStatus === 'Pending' || ret.refundStatus === 'Partially Refunded') &&
      remaining > 0
    ) {
      pendingRefundCount += 1;
      pendingRefundAmountPaise += remaining;
    }
  }

  let totalRefundedPaise = 0;
  for (const ref of refundLedger) {
    totalRefundedPaise += ref.amountPaise;
  }

  return {
    totalReturns: returns.length,
    totalReturnedQuantity,
    totalRefundedPaise,
    pendingRefundCount,
    pendingRefundAmountPaise,
  };
};

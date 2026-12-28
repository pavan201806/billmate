import type {
  CreatePurchaseLineInput,
  PurchaseItemSnapshot,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseStockStatus,
  PurchaseSummary,
} from '../types';

export interface PurchaseTotalsResult {
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  lineSubtotalsPaise: number[];
  lineTaxesPaise: number[];
}

/**
 * Integer-paise purchase calculator matching billingCalculations.ts discount allocation.
 */
export const calculatePurchaseTotals = (
  items: readonly Pick<
    CreatePurchaseLineInput,
    'quantityOrdered' | 'unitPurchasePricePaise' | 'taxRatePercent'
  >[],
  requestedDiscountPaise: number,
): PurchaseTotalsResult => {
  const lineSubtotalsPaise: number[] = [];
  let subtotalPaise = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantityOrdered));
    const unitPrice = Math.max(0, Math.round(item.unitPurchasePricePaise));
    const lineSub = qty * unitPrice;
    lineSubtotalsPaise.push(lineSub);
    subtotalPaise += lineSub;
  }

  const clampedDiscountPaise =
    subtotalPaise > 0
      ? Math.min(Math.max(0, Math.round(requestedDiscountPaise)), subtotalPaise)
      : 0;

  const taxableAmountPaise = subtotalPaise - clampedDiscountPaise;
  const lineTaxesPaise: number[] = [];
  let taxPaise = 0;

  if (subtotalPaise > 0) {
    let allocatedDiscount = 0;
    items.forEach((item, index) => {
      const isLast = index === items.length - 1;
      const lineSub = lineSubtotalsPaise[index];
      const lineDiscount = isLast
        ? clampedDiscountPaise - allocatedDiscount
        : Math.round((lineSub * clampedDiscountPaise) / subtotalPaise);
      allocatedDiscount += lineDiscount;

      const lineTaxable = Math.max(0, lineSub - lineDiscount);
      const lineTax = Math.round((lineTaxable * item.taxRatePercent) / 100);
      lineTaxesPaise.push(lineTax);
      taxPaise += lineTax;
    });
  } else {
    for (let i = 0; i < items.length; i++) lineTaxesPaise.push(0);
  }

  return {
    subtotalPaise,
    discountPaise: clampedDiscountPaise,
    taxableAmountPaise,
    taxPaise,
    grandTotalPaise: taxableAmountPaise + taxPaise,
    lineSubtotalsPaise,
    lineTaxesPaise,
  };
};

export const derivePurchasePaymentStatus = (
  amountPaidPaise: number,
  grandTotalPaise: number,
): PurchasePaymentStatus => {
  if (grandTotalPaise > 0 && amountPaidPaise >= grandTotalPaise) return 'Paid';
  if (amountPaidPaise > 0) return 'Partially Paid';
  return 'Unpaid';
};

export const derivePurchaseStockStatus = (
  items: readonly Pick<PurchaseItemSnapshot, 'quantityOrdered' | 'quantityReceived'>[],
  currentStatus: PurchaseStockStatus,
): PurchaseStockStatus => {
  if (currentStatus === 'Cancelled') return 'Cancelled';
  if (items.length === 0) return currentStatus;

  const totalOrdered = items.reduce((s, i) => s + i.quantityOrdered, 0);
  const totalReceived = items.reduce((s, i) => s + i.quantityReceived, 0);

  if (totalReceived >= totalOrdered && totalOrdered > 0) return 'Received';
  if (totalReceived > 0) return 'Partially Received';
  return currentStatus === 'Draft' ? 'Draft' : 'Pending';
};

export const getRemainingQuantity = (
  item: Pick<PurchaseItemSnapshot, 'quantityOrdered' | 'quantityReceived'>,
): number => Math.max(0, item.quantityOrdered - item.quantityReceived);

export const canReceivePurchase = (purchase: Pick<PurchaseRecord, 'stockStatus' | 'items'>) => {
  if (purchase.stockStatus === 'Cancelled' || purchase.stockStatus === 'Received') {
    return false;
  }
  return purchase.items.some((item) => getRemainingQuantity(item) > 0);
};

export const computePurchaseSummary = (purchases: readonly PurchaseRecord[]): PurchaseSummary => {
  let totalPurchases = 0;
  let totalPurchaseValuePaise = 0;
  let pendingCount = 0;
  let receivedCount = 0;

  for (const po of purchases) {
    if (po.stockStatus === 'Cancelled') continue;
    totalPurchases += 1;
    totalPurchaseValuePaise += po.grandTotalPaise;
    if (po.stockStatus === 'Received') {
      receivedCount += 1;
    } else {
      pendingCount += 1;
    }
  }

  return {
    totalPurchases,
    totalPurchaseValuePaise,
    pendingCount,
    receivedCount,
  };
};

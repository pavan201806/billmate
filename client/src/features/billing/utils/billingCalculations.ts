import type { BillTotals, CartItem, CartLineCalculation, PosProduct, StockStatus } from '../types';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Converts integer paise to formatted Indian Rupee currency string.
 * Shows decimals only when paise are non-zero unless `forceDecimals` is true.
 */
export const formatPaiseToINR = (paise: number, forceDecimals = false): string => {
  const safePaise = Math.round(Number.isFinite(paise) ? paise : 0);
  const rupees = safePaise / 100;
  if (!forceDecimals && safePaise % 100 === 0) {
    return inrWholeFormatter.format(rupees);
  }
  return inrFormatter.format(rupees);
};

/**
 * Parses a user-entered rupee string (e.g., "125.50") safely into integer paise.
 * Returns null if the input is negative or not a valid number.
 */
export const parseRupeesToPaise = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paise = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise < 0) return null;
  return paise;
};

export const getStockStatus = (
  product: Pick<PosProduct, 'availableStock' | 'lowStockThreshold'>,
): StockStatus => {
  if (product.availableStock <= 0) return 'Out of Stock';
  if (product.availableStock <= product.lowStockThreshold) return 'Low Stock';
  return 'In Stock';
};

/**
 * Centralized integer-paise billing calculation.
 * Discount is applied proportionally across taxable lines so tax reflects post-discount value cleanly.
 */
export const calculateBillTotals = (
  items: readonly CartItem[],
  requestedDiscountPaise: number,
): BillTotals => {
  const lines: Record<string, CartLineCalculation> = {};
  let subtotalPaise = 0;
  let totalQuantity = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    const lineSubtotalPaise = item.product.sellingPricePaise * qty;
    subtotalPaise += lineSubtotalPaise;
    totalQuantity += qty;
    lines[item.product.id] = {
      productId: item.product.id,
      lineSubtotalPaise,
      lineTaxPaise: 0,
    };
  }

  const clampedDiscountPaise =
    subtotalPaise > 0
      ? Math.min(Math.max(0, Math.round(requestedDiscountPaise)), subtotalPaise)
      : 0;

  const taxableAmountPaise = subtotalPaise - clampedDiscountPaise;

  let taxPaise = 0;
  if (subtotalPaise > 0) {
    let allocatedDiscountPaise = 0;
    items.forEach((item, index) => {
      const line = lines[item.product.id];
      const isLast = index === items.length - 1;
      const lineDiscountPaise = isLast
        ? clampedDiscountPaise - allocatedDiscountPaise
        : Math.round((line.lineSubtotalPaise * clampedDiscountPaise) / subtotalPaise);
      allocatedDiscountPaise += lineDiscountPaise;

      const lineTaxablePaise = Math.max(0, line.lineSubtotalPaise - lineDiscountPaise);
      const lineTaxPaise = Math.round((lineTaxablePaise * item.product.taxRatePercent) / 100);
      line.lineTaxPaise = lineTaxPaise;
      taxPaise += lineTaxPaise;
    });
  }

  const grandTotalPaise = taxableAmountPaise + taxPaise;

  return {
    itemCount: items.length,
    totalQuantity,
    subtotalPaise,
    discountPaise: clampedDiscountPaise,
    taxableAmountPaise,
    taxPaise,
    grandTotalPaise,
    lines,
  };
};

export const validateCheckout = (
  items: readonly CartItem[],
  paymentMethod: string | null,
  discountPaise: number,
  subtotalPaise: number,
): string | null => {
  if (items.length === 0) {
    return 'Add at least one product to the cart before checkout.';
  }
  for (const item of items) {
    if (item.quantity <= 0) {
      return `Invalid quantity for ${item.product.name}.`;
    }
    if (item.quantity > item.product.availableStock) {
      return `Quantity for ${item.product.name} exceeds available stock (${item.product.availableStock}).`;
    }
  }
  if (discountPaise < 0 || discountPaise > subtotalPaise) {
    return 'Discount cannot exceed the bill subtotal.';
  }
  if (!paymentMethod) {
    return 'Please select a payment method to review the bill.';
  }
  return null;
};

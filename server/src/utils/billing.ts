export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Kolkata';

export interface InvoiceCalculationInputLine {
  productId: string;
  unitPricePaise: number;
  quantity: number;
  taxRatePercent: number;
}

export interface CalculatedInvoiceLine {
  productId: string;
  quantity: number;
  unitPricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxablePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface CalculatedInvoiceTotals {
  lines: CalculatedInvoiceLine[];
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
}

/**
 * Computes invoice totals strictly in integer paise (₹1 = 100 paise).
 *
 * Mirrors `client/src/features/billing/utils/billingCalculations.ts` identically:
 * - Proportional line-level discount allocation
 * - Exact remainder absorbed by the last line so sum(lineDiscountPaise) === discountPaise
 * - Post-discount GST per line rounded to nearest integer paise
 */
export const calculateInvoiceTotals = (
  items: readonly InvoiceCalculationInputLine[],
  requestedDiscountPaise: number,
): CalculatedInvoiceTotals => {
  const baseLines = items.map((item) => {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('Line quantity must be a positive safe integer.');
    }
    if (!Number.isSafeInteger(item.unitPricePaise) || item.unitPricePaise < 0) {
      throw new Error('Line unit price must be a non-negative safe integer.');
    }
    const lineSubtotalPaise = item.unitPricePaise * item.quantity;
    if (!Number.isSafeInteger(lineSubtotalPaise)) {
      throw new Error('Line subtotal overflowed safe integer range.');
    }
    return {
      ...item,
      lineSubtotalPaise,
    };
  });

  const subtotalPaise = baseLines.reduce((sum, l) => sum + l.lineSubtotalPaise, 0);
  if (!Number.isSafeInteger(subtotalPaise)) {
    throw new Error('Invoice subtotal overflowed safe integer range.');
  }

  const clampedDiscountPaise =
    subtotalPaise > 0
      ? Math.min(Math.max(0, Math.round(requestedDiscountPaise)), subtotalPaise)
      : 0;

  let allocatedDiscountPaise = 0;
  let taxPaise = 0;

  const lines: CalculatedInvoiceLine[] = baseLines.map((line, index) => {
    const isLast = index === baseLines.length - 1;
    const lineDiscountPaise =
      subtotalPaise <= 0
        ? 0
        : isLast
          ? clampedDiscountPaise - allocatedDiscountPaise
          : Math.round((line.lineSubtotalPaise * clampedDiscountPaise) / subtotalPaise);
    allocatedDiscountPaise += lineDiscountPaise;

    const lineTaxablePaise = Math.max(0, line.lineSubtotalPaise - lineDiscountPaise);
    const lineTaxPaise = Math.round((lineTaxablePaise * line.taxRatePercent) / 100);
    const lineTotalPaise = lineTaxablePaise + lineTaxPaise;
    taxPaise += lineTaxPaise;

    return {
      productId: line.productId,
      quantity: line.quantity,
      unitPricePaise: line.unitPricePaise,
      taxRatePercent: line.taxRatePercent,
      lineSubtotalPaise: line.lineSubtotalPaise,
      lineDiscountPaise,
      lineTaxablePaise,
      lineTaxPaise,
      lineTotalPaise,
    };
  });

  const taxableAmountPaise = subtotalPaise - clampedDiscountPaise;
  const grandTotalPaise = taxableAmountPaise + taxPaise;

  return {
    lines,
    subtotalPaise,
    discountPaise: clampedDiscountPaise,
    taxableAmountPaise,
    taxPaise,
    grandTotalPaise,
  };
};

/**
 * Formats a Date into deterministic `YYYY-MM-DD` in the business timezone (default Asia/Kolkata).
 */
export const getBusinessDateKey = (date: Date, timeZone = DEFAULT_BUSINESS_TIMEZONE): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
};

/**
 * Returns the 4-digit Indian Financial Year period string (April–March) matching Counter's regex.
 * Examples:
 * - 2026-12-28 -> "2627"
 * - 2027-02-15 -> "2627"
 * - 2027-04-01 -> "2728"
 */
export const getIndianFinancialYearPeriod = (
  date: Date,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
): string => {
  const dateKey = getBusinessDateKey(date, timeZone);
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}${String(endYear).slice(-2)}`;
};

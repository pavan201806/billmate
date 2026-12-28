import type { BillingHistoryInvoice, BillingHistorySummary } from '../types';

export const formatInvoiceDateTime = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
};

export const toLocalDateKey = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Computes summary KPIs across active (non-cancelled) invoices using integer paise.
 */
export const computeBillingHistorySummary = (
  invoices: readonly BillingHistoryInvoice[],
): BillingHistorySummary => {
  const activeInvoices = invoices.filter((inv) => inv.invoiceStatus === 'Active');
  const totalCount = activeInvoices.length;
  let totalSalesPaise = 0;
  let paidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;
  let pendingBalancePaise = 0;

  for (const inv of activeInvoices) {
    totalSalesPaise += inv.grandTotalPaise;
    if (inv.paymentStatus === 'Paid') {
      paidCount += 1;
    } else if (inv.paymentStatus === 'Partial') {
      partialCount += 1;
      pendingBalancePaise += inv.balanceDuePaise;
    } else {
      pendingCount += 1;
      pendingBalancePaise += inv.balanceDuePaise;
    }
  }

  const pct = (count: number) => (totalCount === 0 ? 0 : Math.round((count / totalCount) * 100));

  return {
    totalCount,
    totalSalesPaise,
    paidCount,
    paidPercent: pct(paidCount),
    partialCount,
    partialPercent: pct(partialCount),
    pendingCount,
    pendingBalancePaise,
  };
};

import { getStockStatus } from '../../billing/utils/billingCalculations';
import type { PaymentMethod } from '../../billing/types';
import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import type { Customer } from '../../customers/types';
import { getEffectiveInvoiceAccounting } from '../../payments/store/useInvoicePaymentStore';
import type { InvoiceCreditAdjustment, PaymentRecord } from '../../payments/types';
import type { Product } from '../../products/types';
import type {
  CategorySalesItem,
  CustomerAnalytics,
  CustomerOutstandingRow,
  CustomerSalesContribution,
  InventoryAnalytics,
  PaymentAnalytics,
  PaymentMethodBreakdownItem,
  ProductSalesRow,
  ReportsSnapshot,
  ResolvedDateRange,
  SalesAnalytics,
  SalesTrendBucket,
  TrendGranularity,
} from '../types';
import {
  addDaysToDateKey,
  determineGranularity,
  formatDayMonth,
  formatMonthYear,
  isDateKeyInRange,
  parseDateKey,
  toDateKeyFromParts,
} from './dateRangeUtils';

const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'UPI',
  'Cash',
  'Card',
  'Bank Transfer',
] as const;

const roundPercent = (part: number, whole: number): number => {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
};

/**
 * Allocates invoice-level discount proportionally across line snapshots so
 * sum(lineRevenuePaise) equals invoice.grandTotalPaise exactly (zero integer drift).
 */
const allocateInvoiceLineRevenues = (invoice: BillingHistoryInvoice): number[] => {
  const { items, subtotalPaise, discountPaise, grandTotalPaise } = invoice;
  if (items.length === 0) return [];
  if (subtotalPaise <= 0) return items.map(() => 0);

  const clampedDiscount = Math.min(Math.max(0, discountPaise), subtotalPaise);
  let allocatedDiscount = 0;
  const revenues: number[] = [];
  let sumRevenue = 0;

  items.forEach((item, idx) => {
    const isLast = idx === items.length - 1;
    const lineDiscount = isLast
      ? clampedDiscount - allocatedDiscount
      : Math.round((item.lineSubtotalPaise * clampedDiscount) / subtotalPaise);
    allocatedDiscount += lineDiscount;

    const lineTaxable = Math.max(0, item.lineSubtotalPaise - lineDiscount);
    const lineTotal = lineTaxable + item.lineTaxPaise;
    revenues.push(lineTotal);
    sumRevenue += lineTotal;
  });

  // Absorb any ±1 paise rounding difference into the last line so totals reconcile exactly.
  const drift = grandTotalPaise - sumRevenue;
  if (drift !== 0) {
    revenues[revenues.length - 1] += drift;
  }

  return revenues;
};

const getBucketKeyAndLabel = (
  dateKey: string,
  granularity: TrendGranularity,
): { key: string; label: string } => {
  if (granularity === 'day') {
    return { key: dateKey, label: formatDayMonth(dateKey) };
  }

  const parsed = parseDateKey(dateKey);
  if (!parsed) return { key: dateKey, label: dateKey };

  if (granularity === 'week') {
    // ISO-style Monday start of week
    const dayOfWeek = parsed.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = addDaysToDateKey(dateKey, diffToMonday);
    return { key: weekStart, label: `Wk ${formatDayMonth(weekStart)}` };
  }

  const monthStart = toDateKeyFromParts(parsed.getFullYear(), parsed.getMonth(), 1);
  return { key: monthStart, label: formatMonthYear(monthStart) };
};

const buildTrendBuckets = (
  activeInvoices: readonly BillingHistoryInvoice[],
  paymentsInRange: readonly PaymentRecord[],
  dateRange: ResolvedDateRange,
  granularity: TrendGranularity,
): SalesTrendBucket[] => {
  const bucketMap = new Map<string, SalesTrendBucket>();

  // Pre-seed continuous daily buckets for short ranges (≤ 14 days) so chart timeline is unbroken.
  if (granularity === 'day' && dateRange.from <= dateRange.to) {
    let cursor = dateRange.from;
    let safety = 0;
    while (cursor <= dateRange.to && safety < 15) {
      const { key, label } = getBucketKeyAndLabel(cursor, granularity);
      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          key,
          label,
          wholesalePaise: 0,
          retailPaise: 0,
          totalSalesPaise: 0,
          collectedPaise: 0,
          invoiceCount: 0,
        });
      }
      cursor = addDaysToDateKey(cursor, 1);
      safety += 1;
    }
  }

  const ensureBucket = (dateKey: string): SalesTrendBucket => {
    const { key, label } = getBucketKeyAndLabel(dateKey, granularity);
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        label,
        wholesalePaise: 0,
        retailPaise: 0,
        totalSalesPaise: 0,
        collectedPaise: 0,
        invoiceCount: 0,
      };
      bucketMap.set(key, bucket);
    }
    return bucket;
  };

  for (const inv of activeInvoices) {
    const invDateKey = toLocalDateKey(inv.invoiceDate);
    const bucket = ensureBucket(invDateKey);
    if (inv.customerType === 'Wholesale') {
      bucket.wholesalePaise += inv.grandTotalPaise;
    } else {
      bucket.retailPaise += inv.grandTotalPaise;
    }
    bucket.totalSalesPaise += inv.grandTotalPaise;
    bucket.invoiceCount += 1;
  }

  for (const pay of paymentsInRange) {
    const bucket = ensureBucket(pay.paymentDate);
    bucket.collectedPaise += pay.amountPaise;
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
};

export const computeReportsSnapshot = (
  invoices: readonly BillingHistoryInvoice[],
  payments: readonly PaymentRecord[],
  products: readonly Product[],
  customers: readonly Customer[],
  dateRange: ResolvedDateRange,
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): ReportsSnapshot => {
  const { from, to } = dateRange;

  const cancelledInvoiceIds = new Set<string>();
  for (const inv of invoices) {
    if (inv.invoiceStatus === 'Cancelled') {
      cancelledInvoiceIds.add(inv.id);
    }
  }

  // Filter invoices by INVOICE DATE. Exclude cancelled invoices from all sales calculations.
  const activeInvoicesInRange: BillingHistoryInvoice[] = [];
  let cancelledExcludedCount = 0;

  for (const inv of invoices) {
    const invDateKey = toLocalDateKey(inv.invoiceDate);
    if (!isDateKeyInRange(invDateKey, from, to)) continue;
    if (inv.invoiceStatus === 'Cancelled') {
      cancelledExcludedCount += 1;
      continue;
    }
    activeInvoicesInRange.push(inv);
  }

  // Filter payments by PAYMENT DATE and deduplicate by payment ID to prevent double counting.
  const seenPaymentIds = new Set<string>();
  const paymentsInRange: PaymentRecord[] = [];
  let totalCollectedPaise = 0;

  for (const pay of payments) {
    if (seenPaymentIds.has(pay.id)) continue;
    if (cancelledInvoiceIds.has(pay.invoiceId)) continue;
    if (!isDateKeyInRange(pay.paymentDate, from, to)) continue;
    seenPaymentIds.add(pay.id);
    paymentsInRange.push(pay);
    totalCollectedPaise += pay.amountPaise;
  }

  // Sort tables newest first for clear reading
  activeInvoicesInRange.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  paymentsInRange.sort((a, b) => {
    const dateCmp = b.paymentDate.localeCompare(a.paymentDate);
    return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
  });

  // Lookup live product categories by productId (non-mutating; snapshots retain name/sku/unit)
  const productCategoryMap = new Map<string, string>();
  for (const p of products) {
    productCategoryMap.set(p.id, p.category);
  }

  // Aggregate sales metrics, channels, categories, product sales, and invoice status counts
  let totalSalesPaise = 0;
  let totalOutstandingPaise = 0;
  let wholesaleSalesPaise = 0;
  let retailSalesPaise = 0;
  let paidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;

  const categoryTotals = new Map<string, number>();
  const productAgg = new Map<string, ProductSalesRow>();
  const customerSalesAgg = new Map<string, CustomerSalesContribution>();

  for (const inv of activeInvoicesInRange) {
    const eff = getEffectiveInvoiceAccounting(inv, creditAdjustments);
    totalSalesPaise += eff.effectiveCollectiblePaise;
    totalOutstandingPaise += eff.effectiveBalanceDuePaise;

    if (inv.customerType === 'Wholesale') {
      wholesaleSalesPaise += eff.effectiveCollectiblePaise;
    } else {
      retailSalesPaise += eff.effectiveCollectiblePaise;
    }

    if (eff.effectivePaymentStatus === 'Paid') paidCount += 1;
    else if (eff.effectivePaymentStatus === 'Partial') partialCount += 1;
    else pendingCount += 1;

    // Customer sales contribution uses historical invoice snapshots net of confirmed returns
    const existingCust = customerSalesAgg.get(inv.customerId);
    if (existingCust) {
      existingCust.invoiceCount += 1;
      existingCust.totalSalesPaise += eff.effectiveCollectiblePaise;
    } else {
      customerSalesAgg.set(inv.customerId, {
        customerId: inv.customerId,
        customerCode: inv.customerCode,
        customerName: inv.customerName,
        invoiceCount: 1,
        totalSalesPaise: eff.effectiveCollectiblePaise,
      });
    }

    // Product sales & category breakdown from invoice line snapshots
    const lineRevenues = allocateInvoiceLineRevenues(inv);
    inv.items.forEach((item, idx) => {
      const lineRev = lineRevenues[idx] ?? 0;
      const category = productCategoryMap.get(item.productId) ?? 'Uncategorized';
      categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + lineRev);

      const existingProd = productAgg.get(item.productId);
      if (existingProd) {
        existingProd.quantitySold += item.quantity;
        existingProd.revenuePaise += lineRev;
      } else {
        productAgg.set(item.productId, {
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          unit: item.unit,
          category,
          quantitySold: item.quantity,
          revenuePaise: lineRev,
        });
      }
    });
  }

  const totalInvoices = activeInvoicesInRange.length;
  const averageInvoiceValuePaise =
    totalInvoices === 0 ? 0 : Math.round(totalSalesPaise / totalInvoices);

  const granularity = determineGranularity(from, to);
  const trendBuckets = buildTrendBuckets(
    activeInvoicesInRange,
    paymentsInRange,
    dateRange,
    granularity,
  );

  const categoryBreakdown: CategorySalesItem[] = Array.from(categoryTotals.entries())
    .map(([category, revenuePaise]) => ({
      category,
      revenuePaise,
      sharePercent: roundPercent(revenuePaise, totalSalesPaise),
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise);

  const sales: SalesAnalytics = {
    totalSalesPaise,
    totalInvoices,
    cancelledExcludedCount,
    averageInvoiceValuePaise,
    totalCollectedPaise,
    totalOutstandingPaise,
    wholesaleSalesPaise,
    wholesaleSharePercent: roundPercent(wholesaleSalesPaise, totalSalesPaise),
    retailSalesPaise,
    retailSharePercent: roundPercent(retailSalesPaise, totalSalesPaise),
    granularity,
    trendBuckets,
    categoryBreakdown,
    activeInvoicesInRange,
  };

  // Payment method distribution strictly from deduplicated payment records in date range
  const methodTotals = new Map<PaymentMethod, { amountPaise: number; count: number }>();
  for (const m of ALL_PAYMENT_METHODS) {
    methodTotals.set(m, { amountPaise: 0, count: 0 });
  }
  for (const pay of paymentsInRange) {
    const entry = methodTotals.get(pay.paymentMethod);
    if (entry) {
      entry.amountPaise += pay.amountPaise;
      entry.count += 1;
    }
  }

  const byMethod: PaymentMethodBreakdownItem[] = ALL_PAYMENT_METHODS.map((method) => {
    const entry = methodTotals.get(method) ?? { amountPaise: 0, count: 0 };
    return {
      method,
      amountPaise: entry.amountPaise,
      count: entry.count,
      sharePercent: roundPercent(entry.amountPaise, totalCollectedPaise),
    };
  }).sort((a, b) => b.amountPaise - a.amountPaise);

  const paymentAnalytics: PaymentAnalytics = {
    totalCollectedPaise,
    collectionRatioPercent: roundPercent(totalCollectedPaise, totalSalesPaise),
    paymentsInRange,
    byMethod,
    paidCount,
    partialCount,
    pendingCount,
    periodOutstandingPaise: totalOutstandingPaise,
  };

  // Inventory analytics strictly from live product store (no invented stock movement or profit)
  const activeProducts = products.filter((p) => p.status === 'Active');
  const inactiveCount = products.length - activeProducts.length;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  const lowStockProducts: Product[] = [];
  const outOfStockProducts: Product[] = [];

  for (const p of activeProducts) {
    const status = getStockStatus(p);
    if (status === 'In Stock') {
      inStockCount += 1;
    } else if (status === 'Low Stock') {
      lowStockCount += 1;
      lowStockProducts.push(p);
    } else {
      outOfStockCount += 1;
      outOfStockProducts.push(p);
    }
  }

  lowStockProducts.sort((a, b) => a.availableStock - b.availableStock);

  const productSalesRows = Array.from(productAgg.values()).sort(
    (a, b) => b.revenuePaise - a.revenuePaise,
  );

  const inventory: InventoryAnalytics = {
    totalActiveProducts: activeProducts.length,
    inactiveCount,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    lowStockProducts,
    outOfStockProducts,
    productSalesRows,
  };

  // Customer analytics: active counts & type split from useCustomerStore;
  // historical sales contribution & period invoice dues from immutable invoice snapshots.
  const activeCustomers = customers.filter((c) => c.status === 'Active');
  const inactiveCustomersCount = customers.length - activeCustomers.length;
  const wholesaleCount = activeCustomers.filter((c) => c.customerType === 'Wholesale').length;
  const retailCount = activeCustomers.filter((c) => c.customerType === 'Retail').length;

  // Map latest payment date per customer across all recorded payments (for reference in Outstanding tab)
  const lastPaymentByCustomer = new Map<string, string>();
  for (const pay of payments) {
    if (cancelledInvoiceIds.has(pay.invoiceId)) continue;
    const prev = lastPaymentByCustomer.get(pay.customerId);
    if (!prev || pay.paymentDate > prev) {
      lastPaymentByCustomer.set(pay.customerId, pay.paymentDate);
    }
  }

  // Group pending dues for active invoices in the selected date range by snapshot customer (net of return credits)
  const outstandingAgg = new Map<string, CustomerOutstandingRow>();
  for (const inv of activeInvoicesInRange) {
    const eff = getEffectiveInvoiceAccounting(inv, creditAdjustments);
    if (eff.effectiveBalanceDuePaise <= 0) continue;
    const invDateKey = toLocalDateKey(inv.invoiceDate);
    const existing = outstandingAgg.get(inv.customerId);
    if (existing) {
      existing.pendingInvoiceCount += 1;
      existing.totalOutstandingPaise += eff.effectiveBalanceDuePaise;
      if (invDateKey < existing.oldestPendingDate) {
        existing.oldestPendingDate = invDateKey;
        existing.oldestPendingInvoiceNumber = inv.invoiceNumber;
      }
    } else {
      outstandingAgg.set(inv.customerId, {
        customerId: inv.customerId,
        customerCode: inv.customerCode,
        customerName: inv.customerName,
        pendingInvoiceCount: 1,
        totalOutstandingPaise: eff.effectiveBalanceDuePaise,
        oldestPendingInvoiceNumber: inv.invoiceNumber,
        oldestPendingDate: invDateKey,
        lastPaymentDate: lastPaymentByCustomer.get(inv.customerId) ?? null,
      });
    }
  }

  const outstandingRows = Array.from(outstandingAgg.values()).sort(
    (a, b) => b.totalOutstandingPaise - a.totalOutstandingPaise,
  );

  const topCustomersBySales = Array.from(customerSalesAgg.values()).sort(
    (a, b) => b.totalSalesPaise - a.totalSalesPaise,
  );

  const customerAnalytics: CustomerAnalytics = {
    totalActiveCustomers: activeCustomers.length,
    inactiveCustomersCount,
    wholesaleCount,
    retailCount,
    customersWithDuesCount: outstandingRows.length,
    topCustomersBySales,
    outstandingRows,
  };

  return {
    dateRange,
    sales,
    payments: paymentAnalytics,
    inventory,
    customers: customerAnalytics,
  };
};

import type { PaymentMethod } from '../billing/types';
import type { BillingHistoryInvoice } from '../billing-history/types';
import type { PaymentRecord } from '../payments/types';
import type { Product } from '../products/types';

export type DateRangePreset =
  | 'today'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'this_year'
  | 'custom';

export interface ResolvedDateRange {
  preset: DateRangePreset;
  from: string; // YYYY-MM-DD (local date, inclusive)
  to: string; // YYYY-MM-DD (local date, inclusive)
  label: string;
}

export type TrendGranularity = 'day' | 'week' | 'month';

export type ReportTabKey = 'sales' | 'collection' | 'outstanding' | 'product';

export interface SalesTrendBucket {
  key: string;
  label: string;
  wholesalePaise: number;
  retailPaise: number;
  totalSalesPaise: number;
  collectedPaise: number;
  invoiceCount: number;
}

export interface CategorySalesItem {
  category: string;
  revenuePaise: number;
  sharePercent: number;
}

export interface SalesAnalytics {
  totalSalesPaise: number;
  totalInvoices: number;
  cancelledExcludedCount: number;
  averageInvoiceValuePaise: number;
  totalCollectedPaise: number;
  totalOutstandingPaise: number;
  wholesaleSalesPaise: number;
  wholesaleSharePercent: number;
  retailSalesPaise: number;
  retailSharePercent: number;
  granularity: TrendGranularity;
  trendBuckets: SalesTrendBucket[];
  categoryBreakdown: CategorySalesItem[];
  activeInvoicesInRange: BillingHistoryInvoice[];
}

export interface PaymentMethodBreakdownItem {
  method: PaymentMethod;
  amountPaise: number;
  count: number;
  sharePercent: number;
}

export interface PaymentAnalytics {
  totalCollectedPaise: number;
  collectionRatioPercent: number;
  paymentsInRange: PaymentRecord[];
  byMethod: PaymentMethodBreakdownItem[];
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  periodOutstandingPaise: number;
}

export interface ProductSalesRow {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  category: string;
  quantitySold: number;
  revenuePaise: number;
}

export interface InventoryAnalytics {
  totalActiveProducts: number;
  inactiveCount: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  lowStockProducts: Product[];
  outOfStockProducts: Product[];
  productSalesRows: ProductSalesRow[];
}

export interface CustomerSalesContribution {
  customerId: string;
  customerCode: string;
  customerName: string;
  invoiceCount: number;
  totalSalesPaise: number;
}

export interface CustomerOutstandingRow {
  customerId: string;
  customerCode: string;
  customerName: string;
  pendingInvoiceCount: number;
  totalOutstandingPaise: number;
  oldestPendingInvoiceNumber: string;
  oldestPendingDate: string; // YYYY-MM-DD
  lastPaymentDate: string | null; // YYYY-MM-DD
}

export interface CustomerAnalytics {
  totalActiveCustomers: number;
  inactiveCustomersCount: number;
  wholesaleCount: number;
  retailCount: number;
  customersWithDuesCount: number;
  topCustomersBySales: CustomerSalesContribution[];
  outstandingRows: CustomerOutstandingRow[];
}

export interface ReportsSnapshot {
  dateRange: ResolvedDateRange;
  sales: SalesAnalytics;
  payments: PaymentAnalytics;
  inventory: InventoryAnalytics;
  customers: CustomerAnalytics;
}

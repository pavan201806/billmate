import type { PaymentMethod } from '../billing/types';
import type { CustomerType } from '../customers/types';

export type PaymentStatus = 'Paid' | 'Partial' | 'Pending';

export type InvoiceStatus = 'Active' | 'Cancelled';

/**
 * Immutable product line snapshot stored inside a historical invoice.
 * Editing the live product catalog must never mutate historical invoice lines.
 */
export interface InvoiceItemSnapshot {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineTaxPaise: number;
}

/**
 * Canonical Billing History invoice record.
 * Monetary fields are strictly integer paise (₹1 = 100 paise).
 */
export interface BillingHistoryInvoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  customerGstin?: string;
  customerType: CustomerType | 'Walk-in';
  beatId?: string;
  beatCode?: string;
  beatName?: string;
  invoiceDate: string; // ISO timestamp
  items: readonly InvoiceItemSnapshot[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  invoiceStatus: InvoiceStatus;
  createdBy: string;
}

export interface BillingHistorySummary {
  totalCount: number;
  totalSalesPaise: number;
  paidCount: number;
  paidPercent: number;
  partialCount: number;
  partialPercent: number;
  pendingCount: number;
  pendingBalancePaise: number;
}

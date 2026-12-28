export type PurchaseStockStatus =
  'Draft' | 'Pending' | 'Partially Received' | 'Received' | 'Cancelled';

export type PurchasePaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid';

/**
 * Immutable product snapshot stored inside a purchase record.
 * Subsequent edits to the live product catalog must never rewrite purchase history.
 */
export interface PurchaseItemSnapshot {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitPurchasePricePaise: number;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineTaxPaise: number;
}

export interface StockReceiptLine {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantity: number;
}

export interface StockReceiptEntry {
  id: string;
  receivedDate: string; // YYYY-MM-DD
  recordedBy: string;
  notes?: string;
  lines: readonly StockReceiptLine[];
  createdAt: string; // ISO timestamp
}

/**
 * Canonical Purchase / Stock Inward record.
 * Monetary fields are strictly integer paise (₹1 = 100 paise).
 */
export interface PurchaseRecord {
  id: string;
  purchaseReference: string; // Frontend mock ref (e.g., PO-SAMPLE-0001)
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string; // YYYY-MM-DD
  items: readonly PurchaseItemSnapshot[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PurchasePaymentStatus;
  stockStatus: PurchaseStockStatus;
  receiptHistory: readonly StockReceiptEntry[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePurchaseLineInput {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantityOrdered: number;
  unitPurchasePricePaise: number;
  taxRatePercent: number;
}

export interface CreatePurchaseInput {
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string;
  discountPaise: number;
  amountPaidPaise: number;
  initialStatus: 'Draft' | 'Pending';
  notes?: string;
  createdBy: string;
  items: readonly CreatePurchaseLineInput[];
}

export interface ReceiveStockLineInput {
  productId: string;
  quantity: number;
}

export interface PurchaseSummary {
  totalPurchases: number;
  totalPurchaseValuePaise: number;
  pendingCount: number;
  receivedCount: number;
}

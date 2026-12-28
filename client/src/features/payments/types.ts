import type { PaymentMethod } from '../billing/types';

/**
 * Immutable payment record stored separately from invoice snapshots.
 * All monetary amounts are strictly integer paise (₹1 = 100 paise).
 */
export interface PaymentRecord {
  id: string;
  receiptReference: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentDate: string; // YYYY-MM-DD
  transactionReference?: string;
  notes?: string;
  recordedBy: string;
  createdAt: string; // ISO timestamp
}

export interface RecordPaymentInput {
  invoiceId: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference?: string;
  notes?: string;
  recordedBy: string;
}

export interface PaymentCollectionsSummary {
  totalOutstandingPaise: number;
  totalCollectedPaise: number;
  pendingCount: number;
  partialCount: number;
}

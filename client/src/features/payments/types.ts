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
  beatId?: string;
  beatCode?: string;
  beatName?: string;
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

/**
 * Immutable credit-note adjustment created when a sales return is confirmed.
 * Reduces effective collectible/outstanding balance WITHOUT overwriting original invoice snapshots.
 */
export interface InvoiceCreditAdjustment {
  id: string;
  returnId: string;
  returnNumber: string;
  invoiceId: string;
  amountPaise: number; // Confirmed return value (integer paise)
  outstandingReductionPaise: number; // Portion applied to unpaid invoice balance
  refundableExcessPaise: number; // Portion attributable to already-paid goods
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
}

export interface EffectiveInvoiceAccounting {
  returnedCreditPaise: number;
  effectiveCollectiblePaise: number;
  effectiveBalanceDuePaise: number;
  effectivePaymentStatus: 'Paid' | 'Partial' | 'Pending';
}

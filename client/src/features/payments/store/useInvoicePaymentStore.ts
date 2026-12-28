import { create } from 'zustand';
import { MOCK_BILLING_HISTORY } from '../../billing-history/data/mockInvoices';
import type { BillingHistoryInvoice, PaymentStatus } from '../../billing-history/types';
import { INITIAL_PAYMENTS } from '../data/mockPayments';
import type { PaymentCollectionsSummary, PaymentRecord, RecordPaymentInput } from '../types';

interface RecordPaymentResult {
  ok: boolean;
  error?: string;
  payment?: PaymentRecord;
  invoice?: BillingHistoryInvoice;
}

interface InvoicePaymentStoreState {
  invoices: BillingHistoryInvoice[];
  payments: PaymentRecord[];
  recordPayment: (input: RecordPaymentInput) => RecordPaymentResult;
  resetStore: () => void;
}

const cloneInvoices = (): BillingHistoryInvoice[] =>
  MOCK_BILLING_HISTORY.map((inv) => ({
    ...inv,
    items: inv.items.map((item) => ({ ...item })),
  }));

const clonePayments = (): PaymentRecord[] => INITIAL_PAYMENTS.map((p) => ({ ...p }));

const derivePaymentStatus = (amountPaidPaise: number, balanceDuePaise: number): PaymentStatus => {
  if (balanceDuePaise <= 0) return 'Paid';
  if (amountPaidPaise > 0) return 'Partial';
  return 'Pending';
};

export const computeCollectionsSummary = (
  invoices: readonly BillingHistoryInvoice[],
  payments: readonly PaymentRecord[],
): PaymentCollectionsSummary => {
  let totalOutstandingPaise = 0;
  let pendingCount = 0;
  let partialCount = 0;

  for (const inv of invoices) {
    if (inv.invoiceStatus !== 'Active') continue;
    if (inv.balanceDuePaise > 0) {
      totalOutstandingPaise += inv.balanceDuePaise;
      if (inv.paymentStatus === 'Pending') pendingCount += 1;
      else if (inv.paymentStatus === 'Partial') partialCount += 1;
    }
  }

  let totalCollectedPaise = 0;
  for (const pay of payments) {
    totalCollectedPaise += pay.amountPaise;
  }

  return {
    totalOutstandingPaise,
    totalCollectedPaise,
    pendingCount,
    partialCount,
  };
};

let nextReceiptNum = INITIAL_PAYMENTS.length + 1;

export const useInvoicePaymentStore = create<InvoicePaymentStoreState>((set, get) => ({
  invoices: cloneInvoices(),
  payments: clonePayments(),

  recordPayment: (input) => {
    const invoice = get().invoices.find((inv) => inv.id === input.invoiceId);
    if (!invoice) {
      return { ok: false, error: 'Invoice not found.' };
    }

    if (invoice.invoiceStatus === 'Cancelled') {
      return { ok: false, error: 'Payments cannot be recorded against a cancelled invoice.' };
    }

    if (invoice.balanceDuePaise <= 0 || invoice.paymentStatus === 'Paid') {
      return { ok: false, error: 'This invoice is already fully paid.' };
    }

    const amountPaise = Math.round(input.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than ₹0.' };
    }

    if (amountPaise > invoice.balanceDuePaise) {
      return { ok: false, error: 'Payment amount cannot exceed the outstanding balance.' };
    }

    const nextPaidPaise = invoice.amountPaidPaise + amountPaise;
    const nextBalancePaise = Math.max(0, invoice.grandTotalPaise - nextPaidPaise);
    const nextStatus = derivePaymentStatus(nextPaidPaise, nextBalancePaise);

    // Preserve immutable customer & product snapshots; update payment totals only.
    const updatedInvoice: BillingHistoryInvoice = {
      ...invoice,
      amountPaidPaise: nextPaidPaise,
      balanceDuePaise: nextBalancePaise,
      paymentStatus: nextStatus,
    };

    const receiptNumber = `PAY-SAMPLE-${String(nextReceiptNum++).padStart(4, '0')}`;
    const payment: PaymentRecord = {
      id: `pay-local-${Date.now()}-${nextReceiptNum}`,
      receiptReference: receiptNumber,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      amountPaise,
      paymentMethod: input.paymentMethod,
      paymentDate: input.paymentDate,
      transactionReference: input.transactionReference?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      recordedBy: input.recordedBy,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      invoices: state.invoices.map((inv) => (inv.id === invoice.id ? updatedInvoice : inv)),
      payments: [payment, ...state.payments],
    }));

    return { ok: true, payment, invoice: updatedInvoice };
  },

  resetStore: () => {
    nextReceiptNum = INITIAL_PAYMENTS.length + 1;
    set({
      invoices: cloneInvoices(),
      payments: clonePayments(),
    });
  },
}));

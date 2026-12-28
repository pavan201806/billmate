import { create } from 'zustand';
import { MOCK_BILLING_HISTORY } from '../../billing-history/data/mockInvoices';
import type { BillingHistoryInvoice, PaymentStatus } from '../../billing-history/types';
import { INITIAL_PAYMENTS } from '../data/mockPayments';
import type {
  EffectiveInvoiceAccounting,
  InvoiceCreditAdjustment,
  PaymentCollectionsSummary,
  PaymentRecord,
  RecordPaymentInput,
} from '../types';

interface RecordPaymentResult {
  ok: boolean;
  error?: string;
  payment?: PaymentRecord;
  invoice?: BillingHistoryInvoice;
}

interface InvoicePaymentStoreState {
  invoices: BillingHistoryInvoice[];
  payments: PaymentRecord[];
  creditAdjustments: InvoiceCreditAdjustment[];
  recordPayment: (input: RecordPaymentInput) => RecordPaymentResult;
  applyReturnCreditAdjustment: (entry: Omit<InvoiceCreditAdjustment, 'id' | 'createdAt'>) => {
    ok: boolean;
    error?: string;
  };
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

/**
 * Sums unique credit-note adjustments (deduplicated by returnId) for an invoice.
 * Prevents double-counting even if checked multiple times across pages.
 */
export const getInvoiceReturnedCreditPaise = (
  invoiceId: string,
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): number => {
  const seenReturnIds = new Set<string>();
  let total = 0;
  for (const adj of creditAdjustments) {
    if (adj.invoiceId !== invoiceId) continue;
    if (seenReturnIds.has(adj.returnId)) continue;
    seenReturnIds.add(adj.returnId);
    total += adj.amountPaise;
  }
  return total;
};

/**
 * Derives effective collectible, effective unpaid balance, and payment status
 * WITHOUT modifying the original invoice snapshot or grandTotalPaise.
 */
export const getEffectiveInvoiceAccounting = (
  invoice: Pick<BillingHistoryInvoice, 'id' | 'grandTotalPaise' | 'amountPaidPaise'>,
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): EffectiveInvoiceAccounting => {
  const returnedCreditPaise = getInvoiceReturnedCreditPaise(invoice.id, creditAdjustments);
  const effectiveCollectiblePaise = Math.max(0, invoice.grandTotalPaise - returnedCreditPaise);
  const effectiveBalanceDuePaise = Math.max(0, effectiveCollectiblePaise - invoice.amountPaidPaise);
  const effectivePaymentStatus = derivePaymentStatus(
    invoice.amountPaidPaise,
    effectiveBalanceDuePaise,
  );

  return {
    returnedCreditPaise,
    effectiveCollectiblePaise,
    effectiveBalanceDuePaise,
    effectivePaymentStatus,
  };
};

export const applyEffectiveAccounting = (
  invoice: BillingHistoryInvoice,
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): BillingHistoryInvoice => {
  const eff = getEffectiveInvoiceAccounting(invoice, creditAdjustments);
  return {
    ...invoice,
    balanceDuePaise: eff.effectiveBalanceDuePaise,
    paymentStatus: eff.effectivePaymentStatus,
  };
};

export const getCustomerEffectiveInvoiceDuesPaise = (
  customerId: string,
  invoices: readonly BillingHistoryInvoice[],
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): number => {
  let total = 0;
  for (const inv of invoices) {
    if (inv.invoiceStatus !== 'Active' || inv.customerId !== customerId) continue;
    total += getEffectiveInvoiceAccounting(inv, creditAdjustments).effectiveBalanceDuePaise;
  }
  return total;
};

export const computeCollectionsSummary = (
  invoices: readonly BillingHistoryInvoice[],
  payments: readonly PaymentRecord[],
  creditAdjustments: readonly InvoiceCreditAdjustment[] = [],
): PaymentCollectionsSummary => {
  let totalOutstandingPaise = 0;
  let pendingCount = 0;
  let partialCount = 0;

  for (const inv of invoices) {
    if (inv.invoiceStatus !== 'Active') continue;
    const eff = getEffectiveInvoiceAccounting(inv, creditAdjustments);
    if (eff.effectiveBalanceDuePaise > 0) {
      totalOutstandingPaise += eff.effectiveBalanceDuePaise;
      if (eff.effectivePaymentStatus === 'Pending') pendingCount += 1;
      else if (eff.effectivePaymentStatus === 'Partial') partialCount += 1;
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
let nextCreditAdjNum = 1;

export const useInvoicePaymentStore = create<InvoicePaymentStoreState>((set, get) => ({
  invoices: cloneInvoices(),
  payments: clonePayments(),
  creditAdjustments: [],

  applyReturnCreditAdjustment: (entry) => {
    const invoice = get().invoices.find((inv) => inv.id === entry.invoiceId);
    if (!invoice) {
      return { ok: false, error: 'Original invoice not found for credit adjustment.' };
    }
    if (invoice.invoiceStatus === 'Cancelled') {
      return { ok: false, error: 'Cannot apply return credit to a cancelled invoice.' };
    }
    if (get().creditAdjustments.some((adj) => adj.returnId === entry.returnId)) {
      return { ok: false, error: 'Credit adjustment already applied for this return.' };
    }
    const amountPaise = Math.round(entry.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return { ok: false, error: 'Credit adjustment amount must be positive.' };
    }

    const record: InvoiceCreditAdjustment = {
      ...entry,
      id: `cr-local-${Date.now()}-${nextCreditAdjNum++}`,
      amountPaise,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      creditAdjustments: [record, ...state.creditAdjustments],
    }));
    return { ok: true };
  },

  recordPayment: (input) => {
    const invoice = get().invoices.find((inv) => inv.id === input.invoiceId);
    if (!invoice) {
      return { ok: false, error: 'Invoice not found.' };
    }

    if (invoice.invoiceStatus === 'Cancelled') {
      return { ok: false, error: 'Payments cannot be recorded against a cancelled invoice.' };
    }

    const currentEff = getEffectiveInvoiceAccounting(invoice, get().creditAdjustments);
    if (currentEff.effectiveBalanceDuePaise <= 0 || currentEff.effectivePaymentStatus === 'Paid') {
      return { ok: false, error: 'This invoice is already fully settled.' };
    }

    const amountPaise = Math.round(input.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than ₹0.' };
    }

    if (amountPaise > currentEff.effectiveBalanceDuePaise) {
      return { ok: false, error: 'Payment amount cannot exceed the outstanding balance.' };
    }

    const nextPaidPaise = invoice.amountPaidPaise + amountPaise;
    const nextBalancePaise = Math.max(0, currentEff.effectiveCollectiblePaise - nextPaidPaise);
    const nextStatus = derivePaymentStatus(nextPaidPaise, nextBalancePaise);

    // Preserve immutable original invoice snapshot (grandTotalPaise, subtotalPaise, taxPaise, items).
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
    nextCreditAdjNum = 1;
    set({
      invoices: cloneInvoices(),
      payments: clonePayments(),
      creditAdjustments: [],
    });
  },
}));

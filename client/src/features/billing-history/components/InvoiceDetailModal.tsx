import { useEffect, useRef, useState } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { generateIdempotencyKey, invoicesApi } from '../../billing/api/invoicesApi';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { paymentsApi } from '../../payments/api/paymentsApi';
import { RecordPaymentModal } from '../../payments/components/RecordPaymentModal';
import type { RecordPaymentInput } from '../../payments/types';
import type { BillingHistoryInvoice } from '../types';
import { formatInvoiceDateTime } from '../utils/billingHistoryUtils';
import { PrintableInvoiceReceipt } from './PrintableInvoiceReceipt';

interface InvoiceDetailModalProps {
  invoice: BillingHistoryInvoice | null;
  onClose: () => void;
  onPaymentRecorded?: (updated: BillingHistoryInvoice) => void;
}

const PAYMENT_STATUS_CLASSES = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
} as const;

const PAYMENT_STATUS_LABEL = {
  Paid: 'Paid',
  Partial: 'Partial',
  Pending: 'Unpaid',
} as const;

export function InvoiceDetailModal({
  invoice,
  onClose,
  onPaymentRecorded,
}: InvoiceDetailModalProps) {
  const business = useAuthStore((s) => s.business);
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canRecordPayments = hasPermission('payments:record');

  const [displayInvoice, setDisplayInvoice] = useState<BillingHistoryInvoice | null>(invoice);
  const [copied, setCopied] = useState(false);
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setDisplayInvoice(invoice);
    setCopied(false);
    setIsRecordPaymentOpen(false);
    setPaymentFeedback(null);
    idempotencyKeyRef.current = null;
  }, [invoice?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (invoice && displayInvoice && invoice.id === displayInvoice.id) {
      setDisplayInvoice(invoice);
    }
  }, [invoice]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!displayInvoice || isRecordPaymentOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [displayInvoice, isRecordPaymentOpen, onClose]);

  if (!displayInvoice) return null;

  const canShowRecordPayment =
    canRecordPayments &&
    displayInvoice.invoiceStatus === 'Active' &&
    displayInvoice.balanceDuePaise > 0;

  const handleCopyInvoiceNumber = async () => {
    try {
      await navigator.clipboard.writeText(displayInvoice.invoiceNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleOpenRecordPayment = () => {
    idempotencyKeyRef.current = generateIdempotencyKey();
    setPaymentFeedback(null);
    setIsRecordPaymentOpen(true);
  };

  const handleCloseRecordPayment = () => {
    idempotencyKeyRef.current = null;
    setIsRecordPaymentOpen(false);
  };

  const handleRecordPayment = async (
    input: RecordPaymentInput,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    try {
      const result = await paymentsApi.createPayment(
        {
          amountPaise: input.amountPaise,
          paymentMethod: input.paymentMethod,
          paymentDate: input.paymentDate,
          transactionReference: input.transactionReference,
          notes: input.notes,
          allocations: [{ invoiceId: input.invoiceId, amountPaise: input.amountPaise }],
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = null;

      let refreshed: BillingHistoryInvoice;
      try {
        refreshed = await invoicesApi.getInvoice(displayInvoice.id);
      } catch {
        const updatedSummary = result.updatedInvoices[0];
        refreshed = updatedSummary
          ? {
              ...displayInvoice,
              amountPaidPaise: updatedSummary.amountPaidPaise,
              balanceDuePaise: updatedSummary.effectiveBalanceDuePaise,
              paymentStatus:
                updatedSummary.paymentStatus === 'PAID'
                  ? 'Paid'
                  : updatedSummary.paymentStatus === 'PARTIAL'
                    ? 'Partial'
                    : 'Pending',
            }
          : displayInvoice;
      }

      setDisplayInvoice(refreshed);
      setIsRecordPaymentOpen(false);
      setPaymentFeedback(
        `Recorded payment ${result.payment.receiptReference} of ${formatPaiseToINR(result.payment.amountPaise)}. Balance due is now ${formatPaiseToINR(refreshed.balanceDuePaise)}.`,
      );
      onPaymentRecorded?.(refreshed);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err).message };
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50 print:hidden"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="invoice-detail-title"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <h2
                  id="invoice-detail-title"
                  className="font-headline text-headline-md text-light-on-surface font-mono"
                >
                  {displayInvoice.invoiceNumber}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_CLASSES[displayInvoice.paymentStatus]}`}
                >
                  {PAYMENT_STATUS_LABEL[displayInvoice.paymentStatus]}
                </span>
                {displayInvoice.invoiceStatus === 'Cancelled' && (
                  <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-surface-variant font-label text-label-sm">
                    Cancelled
                  </span>
                )}
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {formatInvoiceDateTime(displayInvoice.invoiceDate)} • Created by{' '}
                {displayInvoice.createdBy}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice details"
              className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low print:hidden"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {paymentFeedback && (
            <div className="print:hidden">
              <AlertBanner id="invoice-detail-payment-success" variant="success">
                {paymentFeedback}
              </AlertBanner>
            </div>
          )}

          {/* Snapshot Notice */}
          <div
            role="note"
            className="p-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-start gap-gutter-xs print:hidden"
          >
            <span
              className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
              aria-hidden="true"
            >
              info
            </span>
            <span className="font-body text-body-sm">
              <strong>Immutable invoice snapshot:</strong> Customer details, product names, and unit
              prices are preserved as billed and remain unaffected by later catalog or customer
              edits.
            </span>
          </div>

          {/* Business & Customer Snapshot */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Business
              </span>
              <span className="font-label text-label-md text-light-on-surface">
                {business?.name ?? 'BillMate Sample Store'}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                Code: {business?.code ?? 'PREVIEW'}
              </span>
            </div>

            <div className="flex flex-col gap-0.5 sm:items-end">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Customer
              </span>
              <span className="font-label text-label-md text-light-on-surface">
                {displayInvoice.customerName} ({displayInvoice.customerType})
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {displayInvoice.customerCode} • {displayInvoice.customerPhone}
              </span>
              {displayInvoice.beatName && (
                <span className="font-label text-label-sm text-light-primary">
                  Beat: {displayInvoice.beatName}
                  {displayInvoice.beatCode ? ` (${displayInvoice.beatCode})` : ''}
                </span>
              )}
            </div>
          </div>

          {/* Itemized Table */}
          <div className="overflow-x-auto border border-light-outline-variant rounded">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant">
                    Item Description
                  </th>
                  <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                    Qty
                  </th>
                  <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    Unit Price
                  </th>
                  <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    GST
                  </th>
                  <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {displayInvoice.items.map((item) => (
                  <tr key={item.productId}>
                    <td className="px-gutter-sm py-2.5">
                      <div className="font-label text-label-md text-light-on-surface">
                        {item.productName}
                      </div>
                      <div className="font-mono text-mono-sm text-light-on-surface-variant">
                        {item.sku} • {item.unit}
                      </div>
                    </td>
                    <td className="px-gutter-sm py-2.5 text-center font-label text-label-md tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="px-gutter-sm py-2.5 text-right font-body text-body-sm tabular-nums">
                      {formatPaiseToINR(item.unitPricePaise)}
                    </td>
                    <td className="px-gutter-sm py-2.5 text-right font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {item.taxRatePercent}% ({formatPaiseToINR(item.lineTaxPaise)})
                    </td>
                    <td className="px-gutter-sm py-2.5 text-right font-label text-label-md tabular-nums">
                      {formatPaiseToINR(item.lineSubtotalPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Payment Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-xs border-t border-light-outline-variant">
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Payment Summary
              </span>
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Preferred Method</span>
                <span className="font-label text-label-md text-light-on-surface">
                  {displayInvoice.paymentMethod}
                </span>
              </div>
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Amount Paid</span>
                <span className="font-label text-label-md text-on-success-container tabular-nums">
                  {formatPaiseToINR(displayInvoice.amountPaidPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Balance Due</span>
                <span
                  className={`font-label text-label-md tabular-nums ${
                    displayInvoice.balanceDuePaise > 0
                      ? 'text-on-warning-container'
                      : 'text-on-success-container'
                  }`}
                >
                  {formatPaiseToINR(displayInvoice.balanceDuePaise)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Subtotal</span>
                <span className="tabular-nums">
                  {formatPaiseToINR(displayInvoice.subtotalPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Discount</span>
                <span className="tabular-nums">
                  -{formatPaiseToINR(displayInvoice.discountPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">GST / Tax</span>
                <span className="tabular-nums">{formatPaiseToINR(displayInvoice.taxPaise)}</span>
              </div>
              <div className="flex items-baseline justify-between pt-gutter-xs border-t border-light-outline-variant">
                <span className="font-headline text-headline-sm text-light-on-surface">
                  Grand Total
                </span>
                <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                  {formatPaiseToINR(displayInvoice.grandTotalPaise)}
                </span>
              </div>
            </div>
          </div>

          {/* Supported Safe Actions Only */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant print:hidden">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={handleCopyInvoiceNumber}
                className="inline-flex items-center gap-1 px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {copied ? 'check' : 'content_copy'}
                </span>
                <span>{copied ? 'Copied!' : 'Copy Invoice #'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1 px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  print
                </span>
                <span>Print Invoice</span>
              </button>
              {canShowRecordPayment && (
                <button
                  type="button"
                  onClick={handleOpenRecordPayment}
                  className="inline-flex items-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    payments
                  </span>
                  <span>Record Payment</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      <PrintableInvoiceReceipt invoice={displayInvoice} business={business} />

      <RecordPaymentModal
        invoice={isRecordPaymentOpen ? displayInvoice : null}
        recordedBy={user?.fullName ?? 'Staff Member'}
        onClose={handleCloseRecordPayment}
        onDraftChange={() => {
          idempotencyKeyRef.current = null;
        }}
        onSubmit={handleRecordPayment}
      />
    </>
  );
}

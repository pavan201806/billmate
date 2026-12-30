import { useEffect, useState } from 'react';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { BillingHistoryInvoice } from '../types';
import { formatInvoiceDateTime } from '../utils/billingHistoryUtils';

interface InvoiceDetailModalProps {
  invoice: BillingHistoryInvoice | null;
  onClose: () => void;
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

export function InvoiceDetailModal({ invoice, onClose }: InvoiceDetailModalProps) {
  const business = useAuthStore((s) => s.business);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!invoice) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [invoice, onClose]);

  if (!invoice) return null;

  const handleCopyInvoiceNumber = async () => {
    try {
      await navigator.clipboard.writeText(invoice.invoiceNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50 print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="invoice-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md print:max-h-none print:shadow-none print:border-0"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <h2
                id="invoice-detail-title"
                className="font-headline text-headline-md text-light-on-surface font-mono"
              >
                {invoice.invoiceNumber}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_CLASSES[invoice.paymentStatus]}`}
              >
                {PAYMENT_STATUS_LABEL[invoice.paymentStatus]}
              </span>
              {invoice.invoiceStatus === 'Cancelled' && (
                <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-surface-variant font-label text-label-sm">
                  Cancelled
                </span>
              )}
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {formatInvoiceDateTime(invoice.invoiceDate)} • Created by {invoice.createdBy}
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
            prices are preserved as billed and remain unaffected by later catalog or customer edits.
          </span>
        </div>

        {/* Business & Customer Snapshot */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm text-light-on-surface-variant">Business</span>
            <span className="font-label text-label-md text-light-on-surface">
              {business?.name ?? 'BillMate Sample Store'}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              Code: {business?.code ?? 'PREVIEW'}
            </span>
          </div>

          <div className="flex flex-col gap-0.5 sm:items-end">
            <span className="font-label text-label-sm text-light-on-surface-variant">Customer</span>
            <span className="font-label text-label-md text-light-on-surface">
              {invoice.customerName} ({invoice.customerType})
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              {invoice.customerCode} • {invoice.customerPhone}
            </span>
            {invoice.beatName && (
              <span className="font-label text-label-sm text-light-primary">
                Beat: {invoice.beatName}
                {invoice.beatCode ? ` (${invoice.beatCode})` : ''}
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
              {invoice.items.map((item) => (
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
                {invoice.paymentMethod}
              </span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Amount Paid</span>
              <span className="font-label text-label-md text-on-success-container tabular-nums">
                {formatPaiseToINR(invoice.amountPaidPaise)}
              </span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Balance Due</span>
              <span
                className={`font-label text-label-md tabular-nums ${
                  invoice.balanceDuePaise > 0
                    ? 'text-on-warning-container'
                    : 'text-on-success-container'
                }`}
              >
                {formatPaiseToINR(invoice.balanceDuePaise)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Subtotal</span>
              <span className="tabular-nums">{formatPaiseToINR(invoice.subtotalPaise)}</span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Discount</span>
              <span className="tabular-nums">-{formatPaiseToINR(invoice.discountPaise)}</span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">GST / Tax</span>
              <span className="tabular-nums">{formatPaiseToINR(invoice.taxPaise)}</span>
            </div>
            <div className="flex items-baseline justify-between pt-gutter-xs border-t border-light-outline-variant">
              <span className="font-headline text-headline-sm text-light-on-surface">
                Grand Total
              </span>
              <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                {formatPaiseToINR(invoice.grandTotalPaise)}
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
              className="inline-flex items-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                print
              </span>
              <span>Print Invoice</span>
            </button>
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
  );
}

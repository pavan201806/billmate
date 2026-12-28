import { useEffect } from 'react';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { PaymentRecord } from '../types';

interface PaymentDetailModalProps {
  payment: PaymentRecord | null;
  onClose: () => void;
}

export function PaymentDetailModal({ payment, onClose }: PaymentDetailModalProps) {
  useEffect(() => {
    if (!payment) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [payment, onClose]);

  if (!payment) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2
              id="payment-detail-title"
              className="font-headline text-headline-sm text-light-on-surface font-mono"
            >
              {payment.receiptReference}
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Immutable payment receipt record
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment details"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-gutter-sm">
          <div className="p-gutter-sm rounded bg-success-container border border-light-outline-variant col-span-2 flex items-center justify-between">
            <span className="font-label text-label-sm text-on-success-container">
              Amount Collected
            </span>
            <span className="font-headline text-headline-md text-on-success-container tabular-nums">
              {formatPaiseToINR(payment.amountPaise)}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Invoice #
            </span>
            <span className="font-mono text-mono-sm text-light-primary">
              {payment.invoiceNumber}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Payment Date
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {payment.paymentDate}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant col-span-2">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Customer
            </span>
            <span className="font-label text-label-md text-light-on-surface">
              {payment.customerName}
            </span>
            <span className="block font-mono text-mono-sm text-light-on-surface-variant">
              {payment.customerPhone}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Method
            </span>
            <span className="font-label text-label-md text-light-on-surface">
              {payment.paymentMethod}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Recorded By
            </span>
            <span className="font-body text-body-sm text-light-on-surface">
              {payment.recordedBy}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant col-span-2">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Transaction Reference
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {payment.transactionReference || '—'}
            </span>
          </div>
          {payment.notes && (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant col-span-2">
              <span className="block font-label text-label-sm text-light-on-surface-variant">
                Notes
              </span>
              <span className="font-body text-body-sm text-light-on-surface">{payment.notes}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-gutter-sm border-t border-light-outline-variant">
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

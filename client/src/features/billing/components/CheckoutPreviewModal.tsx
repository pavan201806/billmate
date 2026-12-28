import { useEffect } from 'react';
import type { BillTotals, CartItem, PaymentMethod, PosCustomer } from '../types';
import { formatPaiseToINR } from '../utils/billingCalculations';

interface CheckoutPreviewModalProps {
  isOpen: boolean;
  customer: PosCustomer;
  items: readonly CartItem[];
  totals: BillTotals;
  paymentMethod: PaymentMethod;
  onClose: () => void;
}

export function CheckoutPreviewModal({
  isOpen,
  customer,
  items,
  totals,
  paymentMethod,
  onClose,
}: CheckoutPreviewModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-preview-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2
              id="checkout-preview-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              Bill Review &amp; Checkout Preview
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Draft confirmation — not persisted to backend
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout preview"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Non-Persisted Preview Notice */}
        <div
          role="note"
          className="p-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-start gap-gutter-xs"
        >
          <span
            className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
            aria-hidden="true"
          >
            info
          </span>
          <span className="font-body text-body-sm">
            <strong>Frontend preview only:</strong> No invoice has been saved, no invoice number was
            generated, and product stock was not deducted.
          </span>
        </div>

        {/* Customer & Payment Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">Customer</span>
            <span className="font-label text-label-md text-light-on-surface">{customer.name}</span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              {customer.code} • {customer.phone}
            </span>
          </div>
          <div className="flex flex-col sm:items-end">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Payment Method
            </span>
            <span className="font-label text-label-md text-light-on-surface">{paymentMethod}</span>
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {customer.type} Account
            </span>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto border border-light-outline-variant rounded">
          <table className="w-full text-left border-collapse min-w-[400px]">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant">
                  Product
                </th>
                <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-center">
                  Qty
                </th>
                <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                  Tax
                </th>
                <th className="px-gutter-sm py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {items.map(({ product, quantity }) => {
                const line = totals.lines[product.id];
                return (
                  <tr key={product.id}>
                    <td className="px-gutter-sm py-2">
                      <div className="font-label text-label-md text-light-on-surface">
                        {product.name}
                      </div>
                      <div className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {formatPaiseToINR(product.sellingPricePaise)} / {product.unit}
                      </div>
                    </td>
                    <td className="px-gutter-sm py-2 text-center font-label text-label-md tabular-nums">
                      {quantity}
                    </td>
                    <td className="px-gutter-sm py-2 text-right font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {product.taxRatePercent}%
                    </td>
                    <td className="px-gutter-sm py-2 text-right font-label text-label-md text-light-on-surface tabular-nums">
                      {formatPaiseToINR(line?.lineSubtotalPaise ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex flex-col gap-1.5 border-t border-light-outline-variant pt-gutter-sm">
          <div className="flex items-center justify-between font-body text-body-sm">
            <span className="text-light-on-surface-variant">Subtotal</span>
            <span className="tabular-nums">{formatPaiseToINR(totals.subtotalPaise)}</span>
          </div>
          <div className="flex items-center justify-between font-body text-body-sm">
            <span className="text-light-on-surface-variant">Discount</span>
            <span className="tabular-nums">-{formatPaiseToINR(totals.discountPaise)}</span>
          </div>
          <div className="flex items-center justify-between font-body text-body-sm">
            <span className="text-light-on-surface-variant">Tax (GST)</span>
            <span className="tabular-nums">{formatPaiseToINR(totals.taxPaise)}</span>
          </div>
          <div className="flex items-baseline justify-between pt-gutter-xs border-t border-light-outline-variant">
            <span className="font-headline text-headline-sm text-light-on-surface">
              Grand Total
            </span>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums">
              {formatPaiseToINR(totals.grandTotalPaise)}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            Back to Bill
          </button>
        </div>
      </div>
    </div>
  );
}

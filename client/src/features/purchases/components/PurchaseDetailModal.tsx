import { useEffect } from 'react';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import type { PurchaseRecord } from '../types';
import { getRemainingQuantity } from '../utils/purchaseCalculations';

interface PurchaseDetailModalProps {
  purchase: PurchaseRecord;
  onClose: () => void;
}

const STOCK_BADGE: Record<PurchaseRecord['stockStatus'], string> = {
  Draft: 'bg-light-surface-container text-light-on-surface-variant',
  Pending: 'bg-info-container text-on-info-container',
  'Partially Received': 'bg-warning-container text-on-warning-container',
  Received: 'bg-success-container text-on-success-container',
  Cancelled: 'bg-light-error-container text-light-on-error-container',
};

const PAYMENT_BADGE: Record<PurchaseRecord['paymentStatus'], string> = {
  Unpaid: 'bg-light-error-container text-light-on-error-container',
  'Partially Paid': 'bg-warning-container text-on-warning-container',
  Paid: 'bg-success-container text-on-success-container',
};

export function PurchaseDetailModal({ purchase, onClose }: PurchaseDetailModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-md"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-detail-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-3xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-sm sticky top-0 bg-light-surface z-10">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="purchase-detail-title"
                className="font-headline text-headline-sm text-light-on-surface font-mono"
              >
                {purchase.purchaseReference}
              </h2>
              <span
                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${STOCK_BADGE[purchase.stockStatus]}`}
              >
                {purchase.stockStatus}
              </span>
              <span
                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${PAYMENT_BADGE[purchase.paymentStatus]}`}
              >
                {purchase.paymentStatus}
              </span>
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Purchase snapshot (mock preview record) — edits to live catalog do not alter this
              history.
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close purchase details"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg flex flex-col gap-gutter-lg">
          {/* Supplier & Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Supplier
              </span>
              <span className="font-title text-title-md text-light-on-surface">
                {purchase.supplierName}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {purchase.supplierPhone}
              </span>
              {purchase.supplierEmail && (
                <span className="font-body text-body-sm text-light-on-surface-variant break-all">
                  {purchase.supplierEmail}
                </span>
              )}
            </div>

            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Purchase Date
              </span>
              <span className="font-body text-body-md text-light-on-surface tabular-nums">
                {formatShortDate(purchase.purchaseDate)}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant mt-1">
                Supplier Invoice Ref
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {purchase.supplierInvoiceRef ?? '—'}
              </span>
            </div>

            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Created By
              </span>
              <span className="font-body text-body-md text-light-on-surface">
                {purchase.createdBy}
              </span>
            </div>
          </div>

          {/* Line Item Snapshots */}
          <div className="overflow-x-auto border border-light-outline-variant rounded-md">
            <table
              className="w-full text-left border-collapse"
              aria-label="Purchase item snapshots"
            >
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Product Snapshot
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Ordered
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Received
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Pending
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Unit Cost
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    GST
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Line Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {purchase.items.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-col">
                        <span className="font-label text-label-md text-light-on-surface">
                          {item.productName}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {item.sku} • {item.unit}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm">
                      {item.quantityOrdered}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm text-on-success-container">
                      {item.quantityReceived}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm text-on-warning-container">
                      {getRemainingQuantity(item)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm">
                      {formatPaiseToINR(item.unitPurchasePricePaise)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm">
                      {item.taxRatePercent}% ({formatPaiseToINR(item.lineTaxPaise)})
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-title text-title-md">
                      {formatPaiseToINR(item.lineSubtotalPaise + item.lineTaxPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Supplier Payment Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
              <span className="font-title text-title-md text-light-on-surface mb-1">
                Supplier Payment Summary (Info Only)
              </span>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Purchase Amount</span>
                <span className="tabular-nums font-medium">
                  {formatPaiseToINR(purchase.grandTotalPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Amount Paid</span>
                <span className="tabular-nums text-on-success-container">
                  {formatPaiseToINR(purchase.amountPaidPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm pt-1 border-t border-light-outline-variant">
                <span className="font-label text-label-md text-light-on-surface">
                  Outstanding Supplier Balance
                </span>
                <span className="tabular-nums font-title text-title-md text-on-warning-container">
                  {formatPaiseToINR(purchase.balanceDuePaise)}
                </span>
              </div>
            </div>

            <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
              <span className="font-title text-title-md text-light-on-surface mb-1">
                Cost &amp; GST Breakdown
              </span>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Subtotal</span>
                <span className="tabular-nums">{formatPaiseToINR(purchase.subtotalPaise)}</span>
              </div>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Discount</span>
                <span className="tabular-nums text-on-success-container">
                  −{formatPaiseToINR(purchase.discountPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">GST Tax</span>
                <span className="tabular-nums">{formatPaiseToINR(purchase.taxPaise)}</span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant">
                <span className="font-label text-label-md text-light-on-surface">Grand Total</span>
                <span className="tabular-nums font-headline text-headline-sm text-light-primary">
                  {formatPaiseToINR(purchase.grandTotalPaise)}
                </span>
              </div>
            </div>
          </div>

          {/* Notes */}
          {purchase.notes && (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-label-sm text-light-on-surface-variant block">
                Notes
              </span>
              <p className="font-body text-body-sm text-light-on-surface">{purchase.notes}</p>
            </div>
          )}

          {/* Receiving History */}
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-title text-title-md text-light-on-surface">
              Stock Receiving History ({purchase.receiptHistory.length})
            </span>
            {purchase.receiptHistory.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No stock has been received for this purchase yet.
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {purchase.receiptHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-gutter-sm rounded border border-light-outline-variant bg-success-container/30 flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-md text-on-success-container tabular-nums">
                        Received on {formatShortDate(entry.receivedDate)}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Recorded by {entry.recordedBy}
                      </span>
                    </div>
                    <ul className="font-body text-body-sm text-light-on-surface">
                      {entry.lines.map((l) => (
                        <li key={l.productId}>
                          +{l.quantity} {l.unit}
                          {l.quantity === 1 ? '' : 's'} — {l.productName} ({l.sku})
                        </li>
                      ))}
                    </ul>
                    {entry.notes && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {entry.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

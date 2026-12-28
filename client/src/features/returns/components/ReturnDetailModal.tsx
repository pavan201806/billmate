import { useEffect } from 'react';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import type { RefundRecord, SalesReturnRecord } from '../types';

interface ReturnDetailModalProps {
  salesReturn: SalesReturnRecord;
  refunds: readonly RefundRecord[];
  onClose: () => void;
}

export function ReturnDetailModal({ salesReturn, refunds, onClose }: ReturnDetailModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const relatedRefunds = refunds.filter((r) => r.returnId === salesReturn.id);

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
        aria-labelledby="return-detail-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-3xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="return-detail-title"
                className="font-headline text-headline-sm font-mono text-light-on-surface"
              >
                {salesReturn.returnNumber}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                {salesReturn.returnStatus}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                Refund: {salesReturn.refundStatus}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                {salesReturn.restockStatus}
              </span>
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Immutable snapshot • Original invoice {salesReturn.invoiceNumber} (
              {formatShortDate(toLocalDateKey(salesReturn.invoiceDate))})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close return details"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Customer Snapshot
              </span>
              <span className="font-title text-title-md">{salesReturn.customerName}</span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {salesReturn.customerCode} • {salesReturn.customerPhone}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Return Date &amp; Reason
              </span>
              <span className="font-body text-body-sm tabular-nums">
                {formatShortDate(salesReturn.returnDate)}
              </span>
              <span className="font-label text-label-sm text-light-on-surface">
                {salesReturn.reason}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Recorded By
              </span>
              <span className="font-body text-body-sm">{salesReturn.createdBy}</span>
            </div>
          </div>

          <div className="overflow-x-auto border border-light-outline-variant rounded-md">
            <table
              className="w-full text-left border-collapse"
              aria-label="Returned item snapshots"
            >
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Product Snapshot
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Orig / Prev / Ret
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Condition
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Restock
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Return Value
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {salesReturn.items.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-2 px-3">
                      <span className="font-label text-label-md block">{item.productName}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {item.sku} • {formatPaiseToINR(item.unitSellingPricePaise)}/{item.unit} •
                        GST {item.taxRatePercent}%
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-body text-body-sm">
                      {item.originalQuantity} / {item.previouslyReturnedQuantity} /{' '}
                      <strong>{item.returnQuantity}</strong>
                    </td>
                    <td className="py-2 px-3 font-body text-body-sm">{item.condition}</td>
                    <td className="py-2 px-3 font-label text-label-sm">
                      {item.restockApplied ? 'Restocked' : 'No Restock'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-title text-title-md">
                      {formatPaiseToINR(item.lineTotalPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1">
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Subtotal</span>
                <span className="tabular-nums">{formatPaiseToINR(salesReturn.subtotalPaise)}</span>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Discount Share</span>
                <span className="tabular-nums">−{formatPaiseToINR(salesReturn.discountPaise)}</span>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">GST Share</span>
                <span className="tabular-nums">{formatPaiseToINR(salesReturn.taxPaise)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-light-outline-variant font-title text-title-md">
                <span>Return Total</span>
                <span className="tabular-nums">
                  {formatPaiseToINR(salesReturn.returnTotalPaise)}
                </span>
              </div>
            </div>

            <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1">
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Outstanding Adjustment</span>
                <span className="tabular-nums text-on-success-container">
                  −{formatPaiseToINR(salesReturn.outstandingAdjustmentPaise)}
                </span>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Refund Eligible Amount</span>
                <span className="tabular-nums">
                  {formatPaiseToINR(salesReturn.refundableCapPaise)}
                </span>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Refund Processed</span>
                <span className="tabular-nums text-on-success-container">
                  {formatPaiseToINR(salesReturn.refundedAmountPaise)}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-light-outline-variant font-title text-title-md">
                <span>Remaining Refund</span>
                <span className="tabular-nums text-on-warning-container">
                  {formatPaiseToINR(
                    Math.max(0, salesReturn.refundableCapPaise - salesReturn.refundedAmountPaise),
                  )}
                </span>
              </div>
            </div>
          </div>

          {salesReturn.notes && (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-label-sm text-light-on-surface-variant block">
                Notes
              </span>
              <p className="font-body text-body-sm">{salesReturn.notes}</p>
            </div>
          )}

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-title text-title-md">
              Outgoing Refund Ledger ({relatedRefunds.length})
            </span>
            {relatedRefunds.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No outgoing refunds processed for this return yet.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded-md">
                {relatedRefunds.map((ref) => (
                  <div
                    key={ref.id}
                    className="p-gutter-sm flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex flex-col">
                      <span className="font-mono text-mono-sm text-light-primary">
                        {ref.refundReference} • {ref.refundMethod}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        {formatShortDate(ref.refundDate)} • {ref.processedBy}
                        {ref.transactionReference ? ` • Ref: ${ref.transactionReference}` : ''}
                      </span>
                    </div>
                    <span className="font-title text-title-md tabular-nums">
                      {formatPaiseToINR(ref.amountPaise)}
                    </span>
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
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant font-label text-label-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

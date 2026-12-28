import { useEffect, useRef, useState, type FormEvent } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { generateIdempotencyKey } from '../../billing/api/invoicesApi';
import { useProductStore } from '../../products/store/useProductStore';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { purchasesApi } from '../api/purchasesApi';
import { receiveStockMetaSchema } from '../schemas/purchaseSchemas';
import type { PurchaseRecord } from '../types';
import { getRemainingQuantity } from '../utils/purchaseCalculations';

interface ReceiveStockModalProps {
  purchase: PurchaseRecord;
  recordedBy: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function ReceiveStockModal({ purchase, onClose, onSuccess }: ReceiveStockModalProps) {
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const item of purchase.items) {
      initial[item.productId] = String(getRemainingQuantity(item));
    }
    return initial;
  });
  const [receivedDate, setReceivedDate] = useState(getTodayDateKey());
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleReceiveAllRemaining = () => {
    const next: Record<string, string> = {};
    for (const item of purchase.items) {
      next[item.productId] = String(getRemainingQuantity(item));
    }
    setQtyInputs(next);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const metaParsed = receiveStockMetaSchema.safeParse({ receivedDate, notes });
    if (!metaParsed.success) {
      setErrorMessage(metaParsed.error.issues[0]?.message ?? 'Please check the receiving details.');
      return;
    }

    const lines = [];
    for (const item of purchase.items) {
      const remaining = getRemainingQuantity(item);
      if (remaining <= 0) continue;

      const raw = (qtyInputs[item.productId] ?? '0').trim();
      const num = Number(raw);
      if (!Number.isInteger(num) || num < 0) {
        setErrorMessage(`Enter a valid non-negative whole number for "${item.productName}".`);
        return;
      }
      if (num > remaining) {
        setErrorMessage(
          `Cannot receive ${num} for "${item.productName}" — only ${remaining} remaining.`,
        );
        return;
      }
      if (num > 0) {
        lines.push({ productId: item.productId, quantity: num });
      }
    }

    if (lines.length === 0) {
      setErrorMessage('Enter at least one positive quantity to receive.');
      return;
    }
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    setIsSubmitting(true);
    try {
      const result = await purchasesApi.receivePurchase(
        purchase.id,
        {
          receivedDate: metaParsed.data.receivedDate,
          notes: metaParsed.data.notes,
          lines,
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = null;
      void fetchProducts({
        status: 'ACTIVE',
        page: 1,
        limit: 100,
        sortBy: 'name',
        sortOrder: 'asc',
      });
      onSuccess(
        `Received stock for ${result.purchase.purchaseReference} (${result.purchase.stockStatus}). Canonical inventory & POS stock updated.`,
      );
      onClose();
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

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
        aria-labelledby="receive-stock-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-2xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <h2
              id="receive-stock-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Receive Stock — {purchase.purchaseReference}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {purchase.supplierName} • Enter quantities arriving now to update inventory.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receive stock modal"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-gutter-lg flex flex-col gap-gutter-md"
        >
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface">
              Quantities to Receive
            </span>
            <button
              type="button"
              onClick={handleReceiveAllRemaining}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Receive All Remaining
            </button>
          </div>

          <div className="overflow-x-auto border border-light-outline-variant rounded-md">
            <table className="w-full text-left border-collapse" aria-label="Items to receive">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Product
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Ordered
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Received
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Remaining
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Receive Now
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {purchase.items.map((item) => {
                  const remaining = getRemainingQuantity(item);
                  return (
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
                      <td className="py-2.5 px-3 text-right tabular-nums font-label text-label-md text-on-warning-container">
                        {remaining}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {remaining === 0 ? (
                          <span className="font-label text-label-sm text-on-success-container">
                            Complete
                          </span>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            step={1}
                            aria-label={`Receive quantity for ${item.productName}`}
                            value={qtyInputs[item.productId] ?? '0'}
                            onChange={(e) =>
                              setQtyInputs((prev) => ({
                                ...prev,
                                [item.productId]: e.target.value,
                              }))
                            }
                            className="w-20 px-2 py-1 rounded border border-light-outline-variant font-mono text-mono-sm text-right text-light-on-surface tabular-nums"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="receive-date"
                className="font-label text-label-md text-light-on-surface"
              >
                Receiving Date <span className="text-light-error">*</span>
              </label>
              <input
                id="receive-date"
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="receive-notes"
                className="font-label text-label-md text-light-on-surface"
              >
                Notes <span className="text-light-on-surface-variant font-normal">(optional)</span>
              </label>
              <input
                id="receive-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Vehicle / batch remark..."
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg"
            >
              Confirm Stock Receipt
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

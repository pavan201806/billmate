import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { generateIdempotencyKey, invoicesApi } from '../../billing/api/invoicesApi';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import { useProductStore } from '../../products/store/useProductStore';
import { formatShortDate, getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { returnsApi } from '../api/returnsApi';
import {
  createReturnMetaSchema,
  RETURN_CONDITIONS,
  RETURN_REASONS,
} from '../schemas/returnSchemas';
import type { RefundRecord, ReturnItemCondition, ReturnReason, SalesReturnRecord } from '../types';
import {
  allocateInvoiceLines,
  computeReturnLineAmounts,
  getPreviouslyReturnedQtyMap,
  getPreviouslyReturnedValueMap,
  getRemainingPaidPoolForInvoice,
} from '../utils/returnCalculations';

interface ReturnFormModalProps {
  createdBy: string;
  canApplyRestock: boolean;
  existingReturns: readonly SalesReturnRecord[];
  refundLedger: readonly RefundRecord[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface LineSelectionState {
  selected: boolean;
  quantity: string;
  condition: ReturnItemCondition;
  restock: boolean;
}

export function ReturnFormModal({
  canApplyRestock,
  existingReturns,
  refundLedger,
  onClose,
  onSuccess,
}: ReturnFormModalProps) {
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const returns = existingReturns;
  const [invoices, setInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void invoicesApi
      .listInvoices({ invoiceStatus: 'Active', page: 1, limit: 100 })
      .then((res) => {
        if (active) setInvoices(res.items);
      })
      .catch((err) => {
        if (active) setErrorMessage(extractApiError(err).message);
      });
    return () => {
      active = false;
    };
  }, []);

  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [returnDate, setReturnDate] = useState(getTodayDateKey());
  const [reason, setReason] = useState<ReturnReason>('Quality Issue');
  const [notes, setNotes] = useState('');
  const [lineStates, setLineStates] = useState<Record<string, LineSelectionState>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // Only Active (non-cancelled) invoices are eligible for sales returns
  const eligibleInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (inv.invoiceStatus !== 'Active') return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.includes(q)
      );
    });
  }, [invoices, invoiceSearch]);

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === selectedInvoiceId) ?? null,
    [invoices, selectedInvoiceId],
  );

  const handleSelectInvoice = (invoiceId: string) => {
    setSelectedInvoiceId(invoiceId);
    setErrorMessage(null);
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) {
      setLineStates({});
      return;
    }
    const prevQty = getPreviouslyReturnedQtyMap(inv.id, returns);
    const next: Record<string, LineSelectionState> = {};
    for (const item of inv.items) {
      const remaining = Math.max(0, item.quantity - (prevQty.get(item.productId) ?? 0));
      next[item.productId] = {
        selected: false,
        quantity: remaining > 0 ? '1' : '0',
        condition: 'Good / Sealed',
        restock: canApplyRestock && remaining > 0,
      };
    }
    setLineStates(next);
  };

  const preview = useMemo(() => {
    if (!selectedInvoice) {
      return {
        items: [],
        returnTotalPaise: 0,
        outstandingAdjustmentPaise: 0,
        outstandingAfterPaise: 0,
        availablePaidPoolPaise: 0,
        eligibleRefundCapPaise: 0,
      };
    }

    const allocated = allocateInvoiceLines(selectedInvoice);
    const allocatedMap = new Map(allocated.map((a) => [a.productId, a]));
    const prevQtyMap = getPreviouslyReturnedQtyMap(selectedInvoice.id, returns);
    const prevValMap = getPreviouslyReturnedValueMap(selectedInvoice.id, returns);

    let returnTotalPaise = 0;
    const items = selectedInvoice.items.map((item) => {
      const prevQty = prevQtyMap.get(item.productId) ?? 0;
      const remaining = Math.max(0, item.quantity - prevQty);
      const st = lineStates[item.productId] ?? {
        selected: false,
        quantity: '0',
        condition: 'Good / Sealed' as ReturnItemCondition,
        restock: false,
      };
      const qtyNum = Math.floor(Number(st.quantity));
      const validQty = Number.isInteger(qtyNum) && qtyNum > 0 ? qtyNum : 0;
      const alloc = allocatedMap.get(item.productId)!;
      const prevVals = prevValMap.get(item.productId) ?? {
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
      };
      const amounts =
        st.selected && validQty > 0 && validQty <= remaining
          ? computeReturnLineAmounts(alloc, item.quantity, prevQty, prevVals, validQty)
          : { lineSubtotalPaise: 0, lineDiscountPaise: 0, lineTaxPaise: 0, lineTotalPaise: 0 };

      returnTotalPaise += amounts.lineTotalPaise;
      return { item, prevQty, remaining, st, amounts };
    });

    // Credit-note-first offset: reduce unpaid invoice balance BEFORE computing cash refund eligibility.
    // Backend returns already include effective balanceDuePaise reflecting prior credit adjustments.
    const currentDuePaise = selectedInvoice.balanceDuePaise;
    const outstandingAdjustmentPaise = Math.min(returnTotalPaise, currentDuePaise);
    const outstandingAfterPaise = Math.max(0, currentDuePaise - outstandingAdjustmentPaise);
    const excessAboveUnpaidPaise = Math.max(0, returnTotalPaise - outstandingAdjustmentPaise);

    const paidPool = getRemainingPaidPoolForInvoice(selectedInvoice, refundLedger);
    const reserved = returns
      .filter((r) => r.invoiceId === selectedInvoice.id)
      .reduce((sum, r) => sum + Math.max(0, r.refundableCapPaise - r.refundedAmountPaise), 0);
    const availablePaidPoolPaise = Math.max(0, paidPool - reserved);

    return {
      items,
      returnTotalPaise,
      outstandingAdjustmentPaise,
      outstandingAfterPaise,
      availablePaidPoolPaise,
      eligibleRefundCapPaise: Math.min(excessAboveUnpaidPaise, availablePaidPoolPaise),
    };
  }, [selectedInvoice, returns, refundLedger, lineStates]);

  const updateLine = (productId: string, patch: Partial<LineSelectionState>) => {
    setErrorMessage(null);
    setLineStates((prev) => {
      const current = prev[productId];
      if (!current) return prev;
      const merged: LineSelectionState = { ...current, ...patch };
      if (merged.condition === 'Damaged') {
        merged.restock = false;
      }
      if (!canApplyRestock) {
        merged.restock = false;
      }
      return { ...prev, [productId]: merged };
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    if (!selectedInvoice) {
      setErrorMessage('Select an active invoice to create a sales return.');
      return;
    }

    const metaParsed = createReturnMetaSchema.safeParse({ returnDate, reason, notes });
    if (!metaParsed.success) {
      setErrorMessage(metaParsed.error.issues[0]?.message ?? 'Please check return details.');
      return;
    }

    const selectedLines = [];
    for (const row of preview.items) {
      if (!row.st.selected) continue;
      const qtyNum = Number(row.st.quantity);
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        setErrorMessage(`Enter a positive whole quantity for "${row.item.productName}".`);
        return;
      }
      if (qtyNum > row.remaining) {
        setErrorMessage(
          `Cannot return ${qtyNum} of "${row.item.productName}" — only ${row.remaining} remaining.`,
        );
        return;
      }
      selectedLines.push({
        productId: row.item.productId,
        returnQuantity: qtyNum,
        condition: row.st.condition,
        restock: row.st.restock && row.st.condition !== 'Damaged',
      });
    }

    if (selectedLines.length === 0) {
      setErrorMessage('Select at least one item to return.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    setIsSubmitting(true);
    try {
      const outcome = await returnsApi.createReturn(
        {
          invoiceId: selectedInvoice.id,
          returnDate: metaParsed.data.returnDate,
          reason: metaParsed.data.reason,
          notes: metaParsed.data.notes,
          items: selectedLines,
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = null;
      if (selectedLines.some((l) => l.restock)) {
        void fetchProducts({
          status: 'ACTIVE',
          page: 1,
          limit: 100,
          sortBy: 'name',
          sortOrder: 'asc',
        });
      }
      onSuccess(
        `Confirmed ${outcome.salesReturn.returnNumber} for ${outcome.salesReturn.invoiceNumber} (Refund status: ${outcome.salesReturn.refundStatus}).`,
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
        aria-labelledby="create-return-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm sticky top-0 bg-light-surface z-10">
          <div>
            <h2
              id="create-return-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Create Customer Sales Return
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Select a non-cancelled invoice, choose items to return, and decide restock
              eligibility.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close return modal"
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
          className="p-gutter-lg flex flex-col gap-gutter-lg"
        >
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          {/* Step 1: Select Invoice */}
          <section className="flex flex-col gap-gutter-sm">
            <span className="font-title text-title-md text-light-on-surface">
              1. Select Original Invoice
            </span>
            <input
              type="search"
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              aria-label="Search invoice by number or customer"
              placeholder="Search invoice # or customer name/phone..."
              className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm max-h-40 overflow-y-auto">
              {eligibleInvoices.map((inv) => {
                const active = inv.id === selectedInvoiceId;
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => handleSelectInvoice(inv.id)}
                    className={`text-left p-gutter-sm rounded border transition-colors duration-state-change flex flex-col gap-0.5 ${
                      active
                        ? 'bg-light-primary-tint border-light-primary'
                        : 'bg-light-surface-container-low border-light-outline-variant hover:bg-light-surface'
                    }`}
                  >
                    <span className="font-mono text-mono-sm text-light-primary">
                      {inv.invoiceNumber}
                    </span>
                    <span className="font-label text-label-md text-light-on-surface truncate">
                      {inv.customerName}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(toLocalDateKey(inv.invoiceDate))} • Paid{' '}
                      {formatPaiseToINR(inv.amountPaidPaise)} /{' '}
                      {formatPaiseToINR(inv.grandTotalPaise)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Select Return Items */}
          {selectedInvoice && (
            <>
              <section className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-title text-title-md text-light-on-surface">
                    2. Select Items from {selectedInvoice.invoiceNumber}
                  </span>
                  {!canApplyRestock && (
                    <span className="font-label text-label-sm text-on-warning-container bg-warning-container px-2 py-0.5 rounded-full">
                      Restock disabled (requires inventory:update_stock)
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto border border-light-outline-variant rounded-md">
                  <table
                    className="w-full text-left border-collapse"
                    aria-label="Invoice return items"
                  >
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant">
                          Pick
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant">
                          Product Snapshot
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant text-right">
                          Rem.
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant">
                          Return Qty
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant">
                          Condition
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant text-center">
                          Restock
                        </th>
                        <th className="py-2 px-2 font-label text-label-sm text-light-on-surface-variant text-right">
                          Value
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {preview.items.map(({ item, prevQty, remaining, st, amounts }) => {
                        const exhausted = remaining <= 0;
                        return (
                          <tr key={item.productId} className={exhausted ? 'opacity-50' : ''}>
                            <td className="py-2 px-2">
                              <input
                                type="checkbox"
                                disabled={exhausted}
                                checked={st.selected}
                                aria-label={`Select ${item.productName} for return`}
                                onChange={(e) =>
                                  updateLine(item.productId, { selected: e.target.checked })
                                }
                                className="rounded border-light-outline-variant text-light-primary"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <div className="flex flex-col">
                                <span className="font-label text-label-md">{item.productName}</span>
                                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                  {item.sku} • Orig: {item.quantity} • Returned: {prevQty}
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums font-label text-label-md">
                              {remaining}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={1}
                                max={remaining}
                                step={1}
                                disabled={!st.selected || exhausted}
                                aria-label={`Return quantity for ${item.productName}`}
                                value={st.quantity}
                                onChange={(e) =>
                                  updateLine(item.productId, { quantity: e.target.value })
                                }
                                className="w-16 px-2 py-1 rounded border border-light-outline-variant font-mono text-mono-sm text-right disabled:bg-light-surface-container-low"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                disabled={!st.selected || exhausted}
                                aria-label={`Condition for ${item.productName}`}
                                value={st.condition}
                                onChange={(e) =>
                                  updateLine(item.productId, {
                                    condition: e.target.value as ReturnItemCondition,
                                  })
                                }
                                className="px-2 py-1 rounded border border-light-outline-variant font-body text-body-sm disabled:bg-light-surface-container-low"
                              >
                                {RETURN_CONDITIONS.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="checkbox"
                                disabled={
                                  !st.selected ||
                                  exhausted ||
                                  !canApplyRestock ||
                                  st.condition === 'Damaged'
                                }
                                checked={st.restock && st.condition !== 'Damaged'}
                                aria-label={`Restock ${item.productName}`}
                                onChange={(e) =>
                                  updateLine(item.productId, { restock: e.target.checked })
                                }
                                className="rounded border-light-outline-variant text-light-primary disabled:opacity-40"
                              />
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums font-label text-label-md whitespace-nowrap">
                              {formatPaiseToINR(amounts.lineTotalPaise)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Step 3: Return Meta & Refund Cap Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ret-date"
                      className="font-label text-label-md text-light-on-surface"
                    >
                      Return Date <span className="text-light-error">*</span>
                    </label>
                    <input
                      id="ret-date"
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ret-reason"
                      className="font-label text-label-md text-light-on-surface"
                    >
                      Return Reason <span className="text-light-error">*</span>
                    </label>
                    <select
                      id="ret-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value as ReturnReason)}
                      className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
                    >
                      {RETURN_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label
                      htmlFor="ret-notes"
                      className="font-label text-label-md text-light-on-surface"
                    >
                      Notes{' '}
                      <span className="text-light-on-surface-variant font-normal">(optional)</span>
                    </label>
                    <input
                      id="ret-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Inspection remarks or packaging details..."
                      className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-light-on-surface-variant">Return Value (incl. GST)</span>
                    <span data-testid="ret-preview-total" className="tabular-nums font-medium">
                      {formatPaiseToINR(preview.returnTotalPaise)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-light-on-surface-variant">Outstanding Adjustment</span>
                    <span
                      data-testid="ret-preview-outstanding-adj"
                      className="tabular-nums text-on-success-container"
                    >
                      −{formatPaiseToINR(preview.outstandingAdjustmentPaise)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-light-on-surface-variant">Invoice Outstanding After</span>
                    <span
                      data-testid="ret-preview-outstanding-after"
                      className="tabular-nums font-medium"
                    >
                      {formatPaiseToINR(preview.outstandingAfterPaise)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
                    <span className="font-label text-label-md text-light-on-surface">
                      Refund Eligible Amount
                    </span>
                    <span
                      data-testid="ret-preview-refund-cap"
                      className="font-headline text-headline-sm text-light-primary tabular-nums"
                    >
                      {formatPaiseToINR(preview.eligibleRefundCapPaise)}
                    </span>
                  </div>
                  {preview.eligibleRefundCapPaise < preview.returnTotalPaise && (
                    <span className="font-body text-body-sm text-on-warning-container">
                      Return reduces unpaid invoice balance first before any cash refund is
                      eligible.
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedInvoice}
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg disabled:opacity-50"
            >
              Confirm Sales Return
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

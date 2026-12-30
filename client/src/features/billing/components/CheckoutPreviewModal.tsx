import { useEffect, useMemo, useState } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { PrintableInvoiceReceipt } from '../../billing-history/components/PrintableInvoiceReceipt';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import type { InitialPaymentPayload, InitialPaymentReceiptDTO } from '../api/invoicesApi';
import type { BillTotals, CartItem, PaymentMethod, PosCustomer } from '../types';
import { formatPaiseToINR, parseRupeesToPaise } from '../utils/billingCalculations';

export type CheckoutPaymentMode = 'full' | 'partial' | 'unpaid';

const PAYMENT_METHODS: readonly { value: PaymentMethod; icon: string }[] = [
  { value: 'Cash', icon: 'payments' },
  { value: 'UPI', icon: 'qr_code_2' },
  { value: 'Card', icon: 'credit_card' },
  { value: 'Bank Transfer', icon: 'account_balance' },
];

const PAYMENT_STATUS_LABEL = {
  Paid: 'Paid',
  Partial: 'Partial',
  Pending: 'Unpaid',
} as const;

const PAYMENT_STATUS_BADGE = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
} as const;

const paiseToInputString = (paise: number): string => {
  if (paise % 100 === 0) return String(paise / 100);
  return (paise / 100).toFixed(2);
};

interface CheckoutPreviewModalProps {
  isOpen: boolean;
  customer: PosCustomer;
  items: readonly CartItem[];
  totals: BillTotals;
  paymentMethod: PaymentMethod;
  canRecordPayment?: boolean;
  isSubmitting?: boolean;
  submitError?: string | null;
  createdInvoice?: BillingHistoryInvoice | null;
  initialPaymentReceipt?: InitialPaymentReceiptDTO | null;
  replayed?: boolean;
  onConfirmCheckout?: (initialPayment?: InitialPaymentPayload) => void;
  onPaymentDraftChange?: () => void;
  onNewBill?: () => void;
  onClose: () => void;
}

export function CheckoutPreviewModal({
  isOpen,
  customer,
  items,
  totals,
  paymentMethod,
  canRecordPayment = false,
  isSubmitting = false,
  submitError = null,
  createdInvoice = null,
  initialPaymentReceipt = null,
  replayed = false,
  onConfirmCheckout,
  onPaymentDraftChange,
  onNewBill,
  onClose,
}: CheckoutPreviewModalProps) {
  const business = useAuthStore((s) => s.business);
  const [paymentMode, setPaymentMode] = useState<CheckoutPaymentMode>('unpaid');
  const [receivedMethod, setReceivedMethod] = useState<PaymentMethod>(paymentMethod);
  const [partialAmountInput, setPartialAmountInput] = useState('');
  const [transactionReference, setTransactionReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

  // Reset modal payment draft whenever opened freshly (no createdInvoice yet).
  useEffect(() => {
    if (!isOpen) return;
    setPaymentMode('unpaid');
    setReceivedMethod(paymentMethod);
    setPartialAmountInput('');
    setTransactionReference('');
    setPaymentNotes('');
    setLocalValidationError(null);
  }, [isOpen, paymentMethod]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const parsedPartialPaise = useMemo(
    () => parseRupeesToPaise(partialAmountInput),
    [partialAmountInput],
  );

  if (!isOpen) return null;

  const isPersistedFlow = Boolean(onConfirmCheckout);
  const effectiveMode: CheckoutPaymentMode = canRecordPayment ? paymentMode : 'unpaid';

  const previewAmountReceivedPaise =
    effectiveMode === 'full'
      ? totals.grandTotalPaise
      : effectiveMode === 'partial' && parsedPartialPaise !== null
        ? parsedPartialPaise
        : 0;
  const previewBalanceDuePaise = Math.max(0, totals.grandTotalPaise - previewAmountReceivedPaise);

  const handleModeChange = (next: CheckoutPaymentMode) => {
    setPaymentMode(next);
    setLocalValidationError(null);
    onPaymentDraftChange?.();
    if (next === 'partial' && !partialAmountInput && totals.grandTotalPaise > 0) {
      setPartialAmountInput(paiseToInputString(Math.round(totals.grandTotalPaise / 2)));
    }
  };

  const handleConfirmClick = () => {
    if (!onConfirmCheckout || isSubmitting || createdInvoice) return;
    setLocalValidationError(null);

    if (effectiveMode === 'unpaid' || !canRecordPayment) {
      onConfirmCheckout(undefined);
      return;
    }

    const paymentDate = getTodayDateKey();

    if (effectiveMode === 'full') {
      if (totals.grandTotalPaise <= 0) {
        onConfirmCheckout(undefined);
        return;
      }
      onConfirmCheckout({
        amountPaise: totals.grandTotalPaise,
        paymentMethod: receivedMethod,
        paymentDate,
        ...(transactionReference.trim()
          ? { transactionReference: transactionReference.trim() }
          : {}),
        ...(paymentNotes.trim() ? { notes: paymentNotes.trim() } : {}),
      });
      return;
    }

    // Partial payment validation
    if (parsedPartialPaise === null || parsedPartialPaise <= 0) {
      setLocalValidationError('Enter a valid received amount greater than ₹0.');
      return;
    }
    if (parsedPartialPaise > totals.grandTotalPaise) {
      setLocalValidationError('Received amount cannot exceed the invoice grand total.');
      return;
    }
    if (parsedPartialPaise === totals.grandTotalPaise) {
      setLocalValidationError(
        'Received amount equals the full total. Choose "Paid in Full" or enter a smaller partial amount.',
      );
      return;
    }

    onConfirmCheckout({
      amountPaise: parsedPartialPaise,
      paymentMethod: receivedMethod,
      paymentDate,
      ...(transactionReference.trim() ? { transactionReference: transactionReference.trim() } : {}),
      ...(paymentNotes.trim() ? { notes: paymentNotes.trim() } : {}),
    });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50 print:hidden"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-preview-title"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <h2
                  id="checkout-preview-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  {createdInvoice ? 'Invoice Saved Successfully' : 'Bill Review & Checkout Preview'}
                </h2>
                {createdInvoice && (
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[createdInvoice.paymentStatus]}`}
                  >
                    {PAYMENT_STATUS_LABEL[createdInvoice.paymentStatus]}
                  </span>
                )}
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {createdInvoice
                  ? `Reference ${createdInvoice.invoiceNumber}${replayed ? ' (idempotent replay)' : ''}`
                  : isPersistedFlow
                    ? 'Review bill totals and optionally collect payment atomically'
                    : 'Draft confirmation — not persisted to backend'}
              </span>
            </div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              aria-label="Close checkout preview"
              className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface disabled:opacity-50 print:hidden"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {/* Status Banner */}
          {createdInvoice ? (
            <div
              role="status"
              className="p-gutter-sm rounded bg-success-container border border-light-outline-variant text-on-success-container flex items-start gap-gutter-xs print:hidden"
            >
              <span
                className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
                aria-hidden="true"
              >
                check_circle
              </span>
              <span className="font-body text-body-sm">
                <strong>
                  Invoice <span className="font-mono">{createdInvoice.invoiceNumber}</span> saved:
                </strong>{' '}
                {initialPaymentReceipt ? (
                  <>
                    Stock deducted and payment receipt{' '}
                    <span className="font-mono">{initialPaymentReceipt.receiptReference}</span>{' '}
                    recorded atomically.
                  </>
                ) : (
                  'Stock has been deducted atomically. You can collect payment later in Payment-In or Sale Invoices.'
                )}
              </span>
            </div>
          ) : null}

          {(localValidationError || (submitError && !createdInvoice)) && (
            <AlertBanner id="checkout-submit-error" variant="error">
              {localValidationError ?? submitError}
            </AlertBanner>
          )}

          {/* Customer & Payment Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Customer
              </span>
              <span className="font-label text-label-md text-light-on-surface">
                {createdInvoice ? createdInvoice.customerName : customer.name}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {createdInvoice
                  ? `${createdInvoice.customerCode} • ${createdInvoice.customerPhone}`
                  : `${customer.code} • ${customer.phone}`}
              </span>
            </div>
            <div className="flex flex-col sm:items-end">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {createdInvoice && initialPaymentReceipt ? 'Payment Method' : 'Preferred Method'}
              </span>
              <span className="font-label text-label-md text-light-on-surface">
                {createdInvoice
                  ? (initialPaymentReceipt?.paymentMethod ?? createdInvoice.paymentMethod)
                  : paymentMethod}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {createdInvoice
                  ? `${PAYMENT_STATUS_LABEL[createdInvoice.paymentStatus]} • ${createdInvoice.customerType} Account`
                  : `${customer.type} Account`}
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
                {createdInvoice
                  ? createdInvoice.items.map((item) => (
                      <tr key={item.productId}>
                        <td className="px-gutter-sm py-2">
                          <div className="font-label text-label-md text-light-on-surface">
                            {item.productName}
                          </div>
                          <div className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {formatPaiseToINR(item.unitPricePaise)} / {item.unit}
                          </div>
                        </td>
                        <td className="px-gutter-sm py-2 text-center font-label text-label-md tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-gutter-sm py-2 text-right font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {item.taxRatePercent}%
                        </td>
                        <td className="px-gutter-sm py-2 text-right font-label text-label-md text-light-on-surface tabular-nums">
                          {formatPaiseToINR(item.lineSubtotalPaise)}
                        </td>
                      </tr>
                    ))
                  : items.map(({ product, quantity }) => {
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
              <span className="tabular-nums">
                {formatPaiseToINR(
                  createdInvoice ? createdInvoice.subtotalPaise : totals.subtotalPaise,
                )}
              </span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Discount</span>
              <span className="tabular-nums">
                -
                {formatPaiseToINR(
                  createdInvoice ? createdInvoice.discountPaise : totals.discountPaise,
                )}
              </span>
            </div>
            <div className="flex items-center justify-between font-body text-body-sm">
              <span className="text-light-on-surface-variant">Tax (GST)</span>
              <span className="tabular-nums">
                {formatPaiseToINR(createdInvoice ? createdInvoice.taxPaise : totals.taxPaise)}
              </span>
            </div>
            <div className="flex items-baseline justify-between pt-gutter-xs border-t border-light-outline-variant">
              <span className="font-headline text-headline-sm text-light-on-surface">
                Grand Total
              </span>
              <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                {formatPaiseToINR(
                  createdInvoice ? createdInvoice.grandTotalPaise : totals.grandTotalPaise,
                )}
              </span>
            </div>
          </div>

          {/* Post-checkout Payment Summary */}
          {createdInvoice ? (
            <div
              data-testid="checkout-success-summary"
              className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant"
            >
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Amount Received
                </span>
                <span
                  data-testid="checkout-amount-received"
                  className="font-label text-label-lg text-on-success-container tabular-nums"
                >
                  {formatPaiseToINR(createdInvoice.amountPaidPaise)}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Balance Due
                </span>
                <span
                  data-testid="checkout-balance-due"
                  className={`font-label text-label-lg tabular-nums ${
                    createdInvoice.balanceDuePaise > 0
                      ? 'text-on-warning-container'
                      : 'text-on-success-container'
                  }`}
                >
                  {formatPaiseToINR(createdInvoice.balanceDuePaise)}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Status
                </span>
                <span className="font-label text-label-lg text-light-on-surface">
                  {PAYMENT_STATUS_LABEL[createdInvoice.paymentStatus]}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Receipt #
                </span>
                <span
                  data-testid="checkout-receipt-ref"
                  className="font-mono text-mono-sm text-light-on-surface"
                >
                  {initialPaymentReceipt?.receiptReference ?? '—'}
                </span>
              </div>
            </div>
          ) : isPersistedFlow ? (
            /* Payment Collection Section (Atomic Checkout) */
            <section
              aria-labelledby="checkout-payment-section-heading"
              className="flex flex-col gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low print:hidden"
            >
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="checkout-payment-section-heading"
                  className="font-headline text-title-md text-light-on-surface"
                >
                  Payment Collection
                </h3>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Balance Due: {formatPaiseToINR(previewBalanceDuePaise)}
                </span>
              </div>

              {!canRecordPayment ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Invoice will be saved as <strong>Unpaid</strong>. Collecting payment during
                  checkout requires Payment-In permission.
                </p>
              ) : (
                <>
                  <div
                    role="radiogroup"
                    aria-label="Checkout payment option"
                    className="grid grid-cols-3 gap-gutter-xs"
                  >
                    {(
                      [
                        { value: 'full', label: 'Paid in Full' },
                        { value: 'partial', label: 'Partial Payment' },
                        { value: 'unpaid', label: 'Unpaid' },
                      ] as const
                    ).map((opt) => {
                      const active = effectiveMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleModeChange(opt.value)}
                          className={`px-2 py-2 rounded border font-label text-label-sm transition-colors ${
                            active
                              ? 'bg-light-primary-tint border-light-primary text-light-on-primary-tint font-semibold'
                              : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {effectiveMode !== 'unpaid' && (
                    <div className="flex flex-col gap-gutter-sm pt-gutter-xs">
                      {effectiveMode === 'partial' && (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="checkout-partial-amount"
                              className="font-label text-label-sm text-light-on-surface"
                            >
                              Amount Received (₹) *
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setPartialAmountInput(
                                  paiseToInputString(Math.round(totals.grandTotalPaise / 2)),
                                );
                                setLocalValidationError(null);
                                onPaymentDraftChange?.();
                              }}
                              className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm"
                            >
                              50%
                            </button>
                          </div>
                          <input
                            id="checkout-partial-amount"
                            type="text"
                            inputMode="decimal"
                            value={partialAmountInput}
                            onChange={(e) => {
                              setPartialAmountInput(e.target.value);
                              setLocalValidationError(null);
                              onPaymentDraftChange?.();
                            }}
                            placeholder="0.00"
                            className="w-full px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant font-label text-label-md tabular-nums focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                          />
                        </div>
                      )}

                      {effectiveMode === 'full' && (
                        <div className="flex items-center justify-between px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-md">
                          <span>Amount Received (Full)</span>
                          <span className="tabular-nums">
                            {formatPaiseToINR(totals.grandTotalPaise)}
                          </span>
                        </div>
                      )}

                      <div
                        role="radiogroup"
                        aria-label="Received payment method"
                        className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs"
                      >
                        {PAYMENT_METHODS.map(({ value, icon }) => {
                          const active = receivedMethod === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                setReceivedMethod(value);
                                onPaymentDraftChange?.();
                              }}
                              className={`px-2 py-1.5 rounded border font-label text-label-sm inline-flex items-center justify-center gap-1 ${
                                active
                                  ? 'bg-light-primary-tint border-light-primary text-light-on-primary-tint font-semibold'
                                  : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant'
                              }`}
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                {icon}
                              </span>
                              <span className="truncate">{value}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
                        <input
                          type="text"
                          aria-label="Transaction reference"
                          value={transactionReference}
                          onChange={(e) => {
                            setTransactionReference(e.target.value);
                            onPaymentDraftChange?.();
                          }}
                          placeholder="Ref / UTR No. (optional)"
                          className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm focus:border-light-primary-container focus:outline-none"
                        />
                        <input
                          type="text"
                          aria-label="Payment notes"
                          value={paymentNotes}
                          onChange={(e) => {
                            setPaymentNotes(e.target.value);
                            onPaymentDraftChange?.();
                          }}
                          placeholder="Payment notes (optional)"
                          className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm focus:border-light-primary-container focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          ) : null}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs print:hidden">
            {createdInvoice ? (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-gutter-md py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    print
                  </span>
                  <span>Print Invoice</span>
                </button>
                <div className="flex items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-gutter-md py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
                  >
                    Close
                  </button>
                  {onNewBill && (
                    <button
                      type="button"
                      onClick={onNewBill}
                      className="px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
                    >
                      Start New Sale
                    </button>
                  )}
                </div>
              </>
            ) : isPersistedFlow ? (
              <div className="w-full flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="px-gutter-md py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 font-label text-label-md"
                >
                  Back to Bill
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmClick}
                  className="px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary disabled:opacity-60 font-label text-label-md"
                >
                  {isSubmitting ? 'Saving Invoice...' : 'Confirm & Save Invoice'}
                </button>
              </div>
            ) : (
              <div className="w-full flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
                >
                  Back to Bill
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {createdInvoice && (
        <PrintableInvoiceReceipt
          invoice={createdInvoice}
          business={business}
          receiptReference={initialPaymentReceipt?.receiptReference}
          receiptPaymentMethod={initialPaymentReceipt?.paymentMethod}
        />
      )}
    </>
  );
}

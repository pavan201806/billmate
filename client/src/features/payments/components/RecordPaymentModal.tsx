import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import type { PaymentMethod } from '../../billing/types';
import { formatPaiseToINR, parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { createRecordPaymentFormSchema } from '../schemas/paymentSchemas';
import type { RecordPaymentInput } from '../types';

const PAYMENT_METHODS: readonly { value: PaymentMethod; icon: string }[] = [
  { value: 'Cash', icon: 'payments' },
  { value: 'UPI', icon: 'qr_code_2' },
  { value: 'Card', icon: 'credit_card' },
  { value: 'Bank Transfer', icon: 'account_balance' },
];

const paiseToInputString = (paise: number): string => {
  if (paise % 100 === 0) return String(paise / 100);
  return (paise / 100).toFixed(2);
};

interface RecordPaymentModalProps {
  invoice: BillingHistoryInvoice | null;
  recordedBy: string;
  onClose: () => void;
  onDraftChange?: () => void;
  onSubmit: (
    input: RecordPaymentInput,
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function RecordPaymentModal({
  invoice,
  recordedBy,
  onClose,
  onDraftChange,
  onSubmit,
}: RecordPaymentModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentDate, setPaymentDate] = useState(todayIso);
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setAmount('');
    setPaymentMethod('Cash');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setTransactionReference('');
    setNotes('');
    setErrorMessage(null);
    setFieldErrors({});
  }, [invoice]);

  useEffect(() => {
    if (!invoice) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [invoice, isSubmitting, onClose]);

  const enteredPaise = useMemo(() => parseRupeesToPaise(amount), [amount]);

  if (!invoice) return null;

  const remainingPreviewPaise =
    enteredPaise !== null && enteredPaise <= invoice.balanceDuePaise
      ? invoice.balanceDuePaise - enteredPaise
      : invoice.balanceDuePaise;

  const handleQuickFill = (fraction: 0.5 | 1) => {
    const targetPaise =
      fraction === 1 ? invoice.balanceDuePaise : Math.round(invoice.balanceDuePaise / 2);
    setAmount(paiseToInputString(targetPaise));
    setErrorMessage(null);
    setFieldErrors((prev) => ({ ...prev, amount: '' }));
    onDraftChange?.();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);
    setFieldErrors({});

    const schema = createRecordPaymentFormSchema(invoice.balanceDuePaise);
    const parsed = schema.safeParse({
      amount,
      paymentMethod,
      paymentDate,
      transactionReference,
      notes,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
      return;
    }

    const amountPaise = parseRupeesToPaise(parsed.data.amount)!;
    setIsSubmitting(true);
    try {
      const result = await onSubmit({
        invoiceId: invoice.id,
        amountPaise,
        paymentMethod: parsed.data.paymentMethod,
        paymentDate: parsed.data.paymentDate,
        transactionReference: parsed.data.transactionReference,
        notes: parsed.data.notes,
        recordedBy,
      });

      if (!result.ok) {
        setErrorMessage(result.error ?? 'Could not record payment.');
        return;
      }

      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full px-3 py-2 rounded bg-light-surface border ${
      fieldErrors[field]
        ? 'border-light-error focus:border-light-error focus:ring-light-error'
        : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
    } font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-payment-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2
              id="record-payment-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              Record Payment
            </h2>
            <span className="font-mono text-mono-sm text-light-primary">
              {invoice.invoiceNumber} • {invoice.customerName}
            </span>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close record payment modal"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Invoice Balance Summary */}
        <div className="grid grid-cols-3 gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Invoice Total
            </span>
            <span className="font-label text-label-lg text-light-on-surface tabular-nums">
              {formatPaiseToINR(invoice.grandTotalPaise)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Already Paid
            </span>
            <span className="font-label text-label-lg text-on-success-container tabular-nums">
              {formatPaiseToINR(invoice.amountPaidPaise)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-on-warning-container">Outstanding</span>
            <span className="font-headline text-title-md text-on-warning-container tabular-nums">
              {formatPaiseToINR(invoice.balanceDuePaise)}
            </span>
          </div>
        </div>

        {errorMessage && (
          <AlertBanner id="record-payment-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
          {/* Amount + quick fills */}
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pay-amount"
                className="font-label text-label-md text-light-on-surface"
              >
                Payment Amount (₹) *
              </label>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleQuickFill(0.5)}
                  className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill(1)}
                  className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                >
                  Full Balance
                </button>
              </div>
            </div>
            <input
              id="pay-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                onDraftChange?.();
              }}
              placeholder="0.00"
              className={`${inputClass('amount')} tabular-nums`}
            />
            {fieldErrors.amount && (
              <span className="font-body text-label-sm text-light-error">{fieldErrors.amount}</span>
            )}
          </div>

          {/* Live Remaining Balance Preview */}
          <div className="px-gutter-sm py-2 rounded bg-warning-container/60 border border-light-outline-variant flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-on-warning-container">
              Remaining Balance After Payment
            </span>
            <span
              data-testid="payment-remaining-preview"
              className="font-headline text-title-md text-on-warning-container tabular-nums"
            >
              {formatPaiseToINR(remainingPreviewPaise)}
            </span>
          </div>

          {/* Payment Method */}
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">Payment Method *</span>
            <div
              className="grid grid-cols-2 gap-gutter-xs"
              role="radiogroup"
              aria-label="Payment method"
            >
              {PAYMENT_METHODS.map(({ value, icon }) => {
                const active = paymentMethod === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setPaymentMethod(value);
                      onDraftChange?.();
                    }}
                    className={`px-3 py-2 rounded border font-label text-label-md inline-flex items-center justify-center gap-1.5 transition-colors duration-state-change ${
                      active
                        ? 'bg-light-primary-tint border-light-primary text-light-on-primary-tint font-semibold'
                        : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {icon}
                    </span>
                    <span>{value}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="pay-date" className="font-label text-label-md text-light-on-surface">
                Payment Date *
              </label>
              <input
                id="pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => {
                  setPaymentDate(e.target.value);
                  onDraftChange?.();
                }}
                className={inputClass('paymentDate')}
              />
              {fieldErrors.paymentDate && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.paymentDate}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="pay-ref" className="font-label text-label-md text-light-on-surface">
                Transaction Ref (Optional)
              </label>
              <input
                id="pay-ref"
                type="text"
                value={transactionReference}
                onChange={(e) => {
                  setTransactionReference(e.target.value);
                  onDraftChange?.();
                }}
                placeholder="UTR / Cheque / Ref No."
                className={`${inputClass('transactionReference')} font-mono`}
              />
              {fieldErrors.transactionReference && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.transactionReference}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="pay-notes" className="font-label text-label-md text-light-on-surface">
              Notes (Optional)
            </label>
            <textarea
              id="pay-notes"
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                onDraftChange?.();
              }}
              placeholder="Add remark for this payment record..."
              className={inputClass('notes')}
            />
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1 px-gutter-lg py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary disabled:opacity-60 font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                check_circle
              </span>
              <span>{isSubmitting ? 'Recording...' : 'Confirm Payment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

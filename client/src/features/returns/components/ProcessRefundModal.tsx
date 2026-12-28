import { useEffect, useRef, useState, type FormEvent } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { generateIdempotencyKey } from '../../billing/api/invoicesApi';
import type { PaymentMethod } from '../../billing/types';
import { formatPaiseToINR, parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { returnsApi } from '../api/returnsApi';
import { createProcessRefundSchema } from '../schemas/returnSchemas';
import type { SalesReturnRecord } from '../types';

const METHODS: readonly PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Bank Transfer'] as const;

interface ProcessRefundModalProps {
  salesReturn: SalesReturnRecord;
  processedBy: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function ProcessRefundModal({ salesReturn, onClose, onSuccess }: ProcessRefundModalProps) {
  const maxRefundPaise = Math.max(
    0,
    salesReturn.refundableCapPaise - salesReturn.refundedAmountPaise,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const [amount, setAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('Cash');
  const [refundDate, setRefundDate] = useState(getTodayDateKey());
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleFullEligible = () => {
    setAmount((maxRefundPaise / 100).toFixed(2).replace(/\.00$/, ''));
    setErrorMessage(null);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const schema = createProcessRefundSchema(maxRefundPaise);
    const parsed = schema.safeParse({
      amount,
      refundMethod,
      refundDate,
      transactionReference,
      notes,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check refund fields.');
      return;
    }

    const amountPaise = parseRupeesToPaise(parsed.data.amount);
    if (amountPaise === null || amountPaise <= 0) {
      setErrorMessage('Enter a valid positive refund amount.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    setIsSubmitting(true);
    try {
      const outcome = await returnsApi.processRefund(
        salesReturn.id,
        {
          amountPaise,
          refundMethod: parsed.data.refundMethod,
          refundDate: parsed.data.refundDate,
          transactionReference: parsed.data.transactionReference,
          notes: parsed.data.notes,
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = null;
      onSuccess(
        `Recorded outgoing refund ${outcome.refund.refundReference} (${formatPaiseToINR(outcome.refund.amountPaise)}) via ${outcome.refund.refundMethod}. Stored in the outgoing refund ledger.`,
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
        aria-labelledby="process-refund-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant pb-gutter-sm">
          <div>
            <h2
              id="process-refund-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Process Refund — {salesReturn.returnNumber}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Outgoing refund ledger record only (no external gateway).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close refund modal"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1 text-body-sm">
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant">Customer</span>
              <span className="font-medium">{salesReturn.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant">Eligible Refund Cap</span>
              <span className="tabular-nums">
                {formatPaiseToINR(salesReturn.refundableCapPaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant">Already Refunded</span>
              <span className="tabular-nums">
                {formatPaiseToINR(salesReturn.refundedAmountPaise)}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-light-outline-variant font-label text-label-md">
              <span>Remaining Eligible</span>
              <span className="tabular-nums text-light-primary">
                {formatPaiseToINR(maxRefundPaise)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label htmlFor="ref-amount" className="font-label text-label-md">
                Refund Amount (₹) <span className="text-light-error">*</span>
              </label>
              <button
                type="button"
                onClick={handleFullEligible}
                className="font-label text-label-sm text-light-primary hover:underline"
              >
                Full Eligible
              </button>
            </div>
            <input
              id="ref-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="px-3 py-2 rounded border border-light-outline-variant font-mono text-mono-sm tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="flex flex-col gap-1">
              <label htmlFor="ref-method" className="font-label text-label-md">
                Refund Method
              </label>
              <select
                id="ref-method"
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="ref-date" className="font-label text-label-md">
                Refund Date
              </label>
              <input
                id="ref-date"
                type="date"
                value={refundDate}
                onChange={(e) => setRefundDate(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ref-tx" className="font-label text-label-md">
              Reference #{' '}
              <span className="text-light-on-surface-variant font-normal">(optional)</span>
            </label>
            <input
              id="ref-tx"
              type="text"
              value={transactionReference}
              onChange={(e) => setTransactionReference(e.target.value)}
              placeholder="UTR / Cash voucher / slip #"
              className="px-3 py-2 rounded border border-light-outline-variant font-mono text-mono-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ref-notes" className="font-label text-label-md">
              Notes <span className="text-light-on-surface-variant font-normal">(optional)</span>
            </label>
            <input
              id="ref-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional refund remarks..."
              className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
            />
          </div>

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
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg"
            >
              Confirm Refund
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

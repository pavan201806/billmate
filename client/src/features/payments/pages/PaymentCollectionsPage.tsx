import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { beatsApi } from '../../beats/api/beatsApi';
import type { BeatOption } from '../../beats/types';
import { generateIdempotencyKey, invoicesApi } from '../../billing/api/invoicesApi';
import type { BillingHistoryInvoice, PaymentStatus } from '../../billing-history/types';
import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { paymentsApi, type CollectionsSummaryResponse } from '../api/paymentsApi';
import { PaymentDetailModal } from '../components/PaymentDetailModal';
import { RecordPaymentModal } from '../components/RecordPaymentModal';
import type { PaymentRecord, RecordPaymentInput } from '../types';

const STATUS_BADGE: Record<Exclude<PaymentStatus, 'Paid'>, string> = {
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
};

const PAYMENT_STATUS_LABEL: Record<Exclude<PaymentStatus, 'Paid'>, string> = {
  Partial: 'Partial',
  Pending: 'Unpaid',
};

const EMPTY_SUMMARY: CollectionsSummaryResponse = {
  totalOutstandingPaise: 0,
  totalCollectedPaise: 0,
  pendingCount: 0,
  partialCount: 0,
  outstandingInvoiceCount: 0,
};

export function PaymentCollectionsPage() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canRecordPayments = hasPermission('payments:record');

  const [invoices, setInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<CollectionsSummaryResponse>(EMPTY_SUMMARY);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Partial'>('All');
  const [beatFilter, setBeatFilter] = useState<string>('');
  const [beatOptions, setBeatOptions] = useState<BeatOption[]>([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    let active = true;
    beatsApi
      .listBeatOptions(true)
      .then((list) => {
        if (active) setBeatOptions(list);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const [selectedInvoice, setSelectedInvoice] = useState<BillingHistoryInvoice | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [selectedInvoice?.id]);

  const loadCollections = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [invRes, payRes, sumRes] = await Promise.all([
        invoicesApi.listInvoices({ invoiceStatus: 'Active', page: 1, limit: 100 }),
        paymentsApi.listPayments({ page: 1, limit: 100 }),
        paymentsApi.getCollectionsSummary(),
      ]);
      setInvoices(invRes.items);
      setPayments(payRes.items);
      setSummary(sumRes);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections, reloadToken]);

  const outstandingInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (inv.invoiceStatus !== 'Active' || inv.balanceDuePaise <= 0) return false;
      if (statusFilter !== 'All' && inv.paymentStatus !== statusFilter) return false;
      if (beatFilter === 'UNASSIGNED' && inv.beatId) return false;
      if (beatFilter && beatFilter !== 'UNASSIGNED' && inv.beatId !== beatFilter) return false;

      const dateKey = toLocalDateKey(inv.invoiceDate);
      if (fromDate && dateKey < fromDate) return false;
      if (toDate && dateKey > toDate) return false;

      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q) ||
        (inv.beatName ?? '').toLowerCase().includes(q)
      );
    });
  }, [invoices, searchQuery, statusFilter, beatFilter, fromDate, toDate]);

  const filteredPayments = useMemo(() => {
    if (!beatFilter) return payments;
    if (beatFilter === 'UNASSIGNED') return payments.filter((p) => !p.beatId);
    return payments.filter((p) => p.beatId === beatFilter);
  }, [payments, beatFilter]);

  const hasFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'All' ||
    beatFilter !== '' ||
    fromDate !== '' ||
    toDate !== '';

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setBeatFilter('');
    setFromDate('');
    setToDate('');
  };

  const handleRecordPayment = async (
    input: RecordPaymentInput,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    try {
      const result = await paymentsApi.createPayment(
        {
          amountPaise: input.amountPaise,
          paymentMethod: input.paymentMethod,
          paymentDate: input.paymentDate,
          transactionReference: input.transactionReference,
          notes: input.notes,
          allocations: [{ invoiceId: input.invoiceId, amountPaise: input.amountPaise }],
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = null;
      const updated = result.updatedInvoices[0];
      setFeedbackMessage(
        `Recorded payment ${result.payment.receiptReference} of ${formatPaiseToINR(result.payment.amountPaise)} for ${updated?.invoiceNumber ?? result.payment.invoiceNumber}. Status is now ${updated?.paymentStatus ?? 'updated'}.`,
      );
      await loadCollections();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err).message };
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Payment-In"
        subtitle="Track outstanding customer invoices, record persistent settlements, and review payment receipts"
      />

      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Live collections ledger:</strong> Recorded payments persist atomically with
          receipt numbers, invoice allocations, and updated customer balances.
        </span>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="payments-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading && invoices.length === 0 && payments.length === 0 && (
        <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          Loading Payment-In records...
        </div>
      )}

      {feedbackMessage && (
        <AlertBanner id="payments-feedback" variant="success">
          {feedbackMessage}
        </AlertBanner>
      )}

      {/* 4 Summary KPI Cards */}
      <section
        aria-label="Payment-In summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Receivable
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                account_balance_wallet
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-outstanding"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {formatPaiseToINR(summary.totalOutstandingPaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Across active unpaid invoices
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Amount Collected
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                payments
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-collected"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {formatPaiseToINR(summary.totalCollectedPaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {payments.length} payment record{payments.length === 1 ? '' : 's'}
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Unpaid Invoices
            </span>
            <span className="w-8 h-8 rounded bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                pending_actions
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-pending-count"
            className="font-headline text-headline-lg text-light-on-error-container tabular-nums"
          >
            {summary.pendingCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Zero payment received
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Partially Paid Invoices
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                schedule
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-partial-count"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.partialCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Balance remaining
          </span>
        </article>
      </section>

      {/* Outstanding Invoices */}
      <section
        aria-labelledby="outstanding-invoices-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
      >
        <div className="p-gutter-md lg:p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2
                id="outstanding-invoices-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Outstanding Invoices
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Select any unpaid or partially paid active invoice to record a payment
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              {outstandingInvoices.length} outstanding
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm">
            <div className="sm:col-span-2 lg:col-span-4 relative flex items-center">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer name, phone, or invoice #..."
                aria-label="Search outstanding invoices"
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter outstanding by payment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Pending' | 'Partial')}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="All">All Outstanding</option>
              <option value="Pending">Unpaid Only</option>
              <option value="Partial">Partially Paid Only</option>
            </select>

            <select
              aria-label="Filter collections by beat"
              value={beatFilter}
              onChange={(e) => setBeatFilter(e.target.value)}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="">All Beats</option>
              <option value="UNASSIGNED">Unassigned / Walk-in</option>
              {beatOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.beatCode}){b.status === 'Inactive' ? ' — Inactive' : ''}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Outstanding from date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />

            <input
              type="date"
              aria-label="Outstanding to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  filter_alt_off
                </span>
                <span>Clear Filters</span>
              </button>
            </div>
          )}
        </div>

        {outstandingInvoices.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[30px] text-light-outline"
              aria-hidden="true"
            >
              check_circle
            </span>
            <span className="font-label text-label-lg text-light-on-surface">
              No outstanding invoices match your filters
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {hasFilters
                ? 'Try clearing active search or date filters.'
                : 'All active invoices have been settled.'}
            </span>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table
                aria-label="Outstanding invoices"
                className="w-full text-left border-collapse min-w-[900px]"
              >
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Invoice Number
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Invoice Date
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Customer
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Invoice Total
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Already Paid
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Outstanding
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Status
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right sticky right-0 bg-light-surface-container-low">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {outstandingInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                    >
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                        {toLocalDateKey(inv.invoiceDate)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <div className="flex flex-col">
                          <span className="font-label text-label-md text-light-on-surface">
                            {inv.customerName}
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            {inv.customerPhone}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm tabular-nums text-right whitespace-nowrap">
                        {formatPaiseToINR(inv.grandTotalPaise)}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm text-on-success-container tabular-nums text-right whitespace-nowrap">
                        {formatPaiseToINR(inv.amountPaidPaise)}
                      </td>
                      <td className="px-gutter-md py-3 font-label text-label-md text-on-warning-container tabular-nums text-right whitespace-nowrap">
                        {formatPaiseToINR(inv.balanceDuePaise)}
                      </td>
                      <td className="px-gutter-md py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                            STATUS_BADGE[inv.paymentStatus as Exclude<PaymentStatus, 'Paid'>]
                          }`}
                        >
                          {
                            PAYMENT_STATUS_LABEL[
                              inv.paymentStatus as Exclude<PaymentStatus, 'Paid'>
                            ]
                          }
                        </span>
                      </td>
                      <td className="px-gutter-md py-3 text-right whitespace-nowrap sticky right-0 bg-light-surface">
                        {canRecordPayments && (
                          <button
                            type="button"
                            onClick={() => {
                              setFeedbackMessage(null);
                              setSelectedInvoice(inv);
                            }}
                            aria-label={`Record payment for ${inv.invoiceNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-sm"
                          >
                            Record Payment
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {outstandingInvoices.map((inv) => (
                <article key={inv.id} className="p-gutter-md flex flex-col gap-gutter-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {inv.invoiceNumber}
                      </span>
                      <h3 className="font-label text-label-lg text-light-on-surface">
                        {inv.customerName}
                      </h3>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {inv.customerPhone} • {toLocalDateKey(inv.invoiceDate)}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                        STATUS_BADGE[inv.paymentStatus as Exclude<PaymentStatus, 'Paid'>]
                      }`}
                    >
                      {PAYMENT_STATUS_LABEL[inv.paymentStatus as Exclude<PaymentStatus, 'Paid'>]}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-body-sm">
                    <span className="text-light-on-surface-variant">
                      Total:{' '}
                      <strong className="text-light-on-surface tabular-nums">
                        {formatPaiseToINR(inv.grandTotalPaise)}
                      </strong>
                    </span>
                    <span className="text-light-on-surface-variant">
                      Due:{' '}
                      <strong className="text-on-warning-container tabular-nums">
                        {formatPaiseToINR(inv.balanceDuePaise)}
                      </strong>
                    </span>
                  </div>
                  {canRecordPayments && (
                    <button
                      type="button"
                      onClick={() => {
                        setFeedbackMessage(null);
                        setSelectedInvoice(inv);
                      }}
                      className="self-start px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm"
                    >
                      Record Payment
                    </button>
                  )}
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Payment History (Read-only, immutable entries) */}
      <section
        aria-labelledby="payment-history-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
      >
        <div className="p-gutter-md lg:p-gutter-lg border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <h2
              id="payment-history-heading"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Payment History
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Read-only log of recorded sample settlements
            </p>
          </div>
          <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
            {filteredPayments.length} record{filteredPayments.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table
            aria-label="Payment history"
            className="w-full text-left border-collapse min-w-[880px]"
          >
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Payment Ref
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Invoice #
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Customer
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Payment Date
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                  Amount Collected
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Method
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Transaction Ref
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                  Recorded By
                </th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                  View
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredPayments.map((payment) => (
                <tr
                  key={payment.id}
                  className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                >
                  <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                    {payment.receiptReference}
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                    {payment.invoiceNumber}
                  </td>
                  <td className="px-gutter-md py-3 font-label text-label-md text-light-on-surface whitespace-nowrap">
                    <div className="flex flex-col">
                      <span>{payment.customerName}</span>
                      {payment.beatName && (
                        <span className="font-body text-label-sm text-light-on-surface-variant">
                          {payment.beatName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                    {payment.paymentDate}
                  </td>
                  <td className="px-gutter-md py-3 font-label text-label-md text-on-success-container tabular-nums text-right whitespace-nowrap">
                    {formatPaiseToINR(payment.amountPaise)}
                  </td>
                  <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                    {payment.paymentMethod}
                  </td>
                  <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                    {payment.transactionReference || '—'}
                  </td>
                  <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                    {payment.recordedBy}
                  </td>
                  <td className="px-gutter-md py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedPayment(payment)}
                      aria-label={`Inspect ${payment.receiptReference}`}
                      className="px-2 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-light-outline-variant">
          {filteredPayments.map((payment) => (
            <article key={payment.id} className="p-gutter-md flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-mono-sm text-light-primary">
                    {payment.receiptReference}
                  </span>
                  <h3 className="font-label text-label-md text-light-on-surface">
                    {payment.customerName}
                  </h3>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {payment.invoiceNumber} • {payment.paymentDate}
                    {payment.beatName ? ` • ${payment.beatName}` : ''}
                  </span>
                </div>
                <span className="font-label text-label-lg text-on-success-container tabular-nums">
                  {formatPaiseToINR(payment.amountPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  {payment.paymentMethod} • {payment.recordedBy}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPayment(payment)}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  Details
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <RecordPaymentModal
        invoice={selectedInvoice}
        recordedBy={user?.fullName ?? 'Staff Member'}
        onClose={() => setSelectedInvoice(null)}
        onDraftChange={() => {
          idempotencyKeyRef.current = null;
        }}
        onSubmit={handleRecordPayment}
      />

      <PaymentDetailModal payment={selectedPayment} onClose={() => setSelectedPayment(null)} />
    </PageContainer>
  );
}

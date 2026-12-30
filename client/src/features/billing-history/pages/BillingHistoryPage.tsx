import { useCallback, useEffect, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { beatsApi } from '../../beats/api/beatsApi';
import type { BeatOption } from '../../beats/types';
import { invoicesApi } from '../../billing/api/invoicesApi';
import type { PaymentMethod } from '../../billing/types';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import type {
  BillingHistoryInvoice,
  BillingHistorySummary,
  InvoiceStatus,
  PaymentStatus,
} from '../types';
import { formatInvoiceDateTime } from '../utils/billingHistoryUtils';

const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
};

const PAYMENT_STATUS_DOT: Record<PaymentStatus, string> = {
  Paid: 'bg-success',
  Partial: 'bg-warning',
  Pending: 'bg-light-error',
};

const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  Paid: 'Paid',
  Partial: 'Partial',
  Pending: 'Unpaid',
};

const EMPTY_SUMMARY: BillingHistorySummary = {
  totalCount: 0,
  totalSalesPaise: 0,
  paidCount: 0,
  paidPercent: 0,
  partialCount: 0,
  partialPercent: 0,
  pendingCount: 0,
  pendingBalancePaise: 0,
};

export function BillingHistoryPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'All' | PaymentStatus>('All');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'All' | PaymentMethod>('All');
  const [beatFilter, setBeatFilter] = useState<string>('');
  const [beatOptions, setBeatOptions] = useState<BeatOption[]>([]);
  const [pageSize, setPageSize] = useState(5);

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
  const [currentPage, setCurrentPage] = useState(1);

  const [invoices, setInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [summary, setSummary] = useState<BillingHistorySummary>(EMPTY_SUMMARY);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [selectedInvoice, setSelectedInvoice] = useState<BillingHistoryInvoice | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 150);
    return () => window.clearTimeout(handle);
  }, [searchQuery]);

  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await invoicesApi.listInvoices({
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        paymentStatus: paymentStatusFilter === 'All' ? undefined : paymentStatusFilter,
        invoiceStatus: invoiceStatusFilter === 'All' ? undefined : invoiceStatusFilter,
        paymentMethod: paymentMethodFilter === 'All' ? undefined : paymentMethodFilter,
        beatId: beatFilter || undefined,
        sortBy: 'invoiceDate',
        sortOrder: 'desc',
      });
      setInvoices(response.items);
      setSummary(response.summary);
      setTotalItems(response.pagination.totalItems);
      setTotalPages(response.pagination.totalPages);
      if (currentPage > response.pagination.totalPages) {
        setCurrentPage(response.pagination.totalPages);
      }
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, [
    currentPage,
    pageSize,
    debouncedSearch,
    fromDate,
    toDate,
    paymentStatusFilter,
    invoiceStatusFilter,
    paymentMethodFilter,
    beatFilter,
  ]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices, reloadToken]);

  const safePage = Math.min(currentPage, totalPages);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    fromDate !== '' ||
    toDate !== '' ||
    paymentStatusFilter !== 'All' ||
    invoiceStatusFilter !== 'All' ||
    paymentMethodFilter !== 'All' ||
    beatFilter !== '';

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setFromDate('');
    setToDate('');
    setPaymentStatusFilter('All');
    setInvoiceStatusFilter('All');
    setPaymentMethodFilter('All');
    setBeatFilter('');
    setCurrentPage(1);
  };

  const handleCopyNumber = async (invoice: BillingHistoryInvoice) => {
    try {
      await navigator.clipboard.writeText(invoice.invoiceNumber);
      setCopiedId(invoice.id);
      setTimeout(() => setCopiedId((prev) => (prev === invoice.id ? null : prev)), 1500);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <>
      <div className={selectedInvoice ? 'print:hidden' : undefined}>
        <PageContainer>
          <PageHeader
            title="Sale Invoices"
            subtitle="Review persisted invoice snapshots, payment status, and print-friendly details"
          />

          <div
            role="note"
            className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              info
            </span>
            <span className="font-body text-body-sm">
              <strong>Live database ledger:</strong> Invoices listed below are persisted with
              immutable snapshots. Payment-In receipts and Sales Return / Credit Note entries
              synchronize live.
            </span>
          </div>

          {loadError && (
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex-1 min-w-[200px]">
                <AlertBanner id="billing-history-error" variant="error">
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

          {/* 5 Summary KPI Cards matching Stitch billing_history layout */}
          <section
            aria-label="Sale invoices summary"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-gutter-md"
          >
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Invoices
                </span>
                <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    receipt_long
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-total-invoices"
                className="font-headline text-headline-lg text-light-on-surface tabular-nums"
              >
                {summary.totalCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Active persisted invoices
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Sales Amount
                </span>
                <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    trending_up
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-total-sales"
                className="font-headline text-headline-md text-light-on-surface tabular-nums"
              >
                {formatPaiseToINR(summary.totalSalesPaise)}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Net billed (active)
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Paid Invoices
                </span>
                <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    check_circle
                  </span>
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="kpi-paid-invoices"
                  className="font-headline text-headline-lg text-on-success-container tabular-nums"
                >
                  {summary.paidCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
                  {summary.paidPercent}%
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Zero balance due
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Partial Invoices
                </span>
                <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    schedule
                  </span>
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="kpi-partial-invoices"
                  className="font-headline text-headline-lg text-on-warning-container tabular-nums"
                >
                  {summary.partialCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
                  {summary.partialPercent}%
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Part-payment received
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Unpaid Invoices
                </span>
                <span className="w-8 h-8 rounded bg-light-error-container text-light-on-error-container inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    pending_actions
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span
                  data-testid="kpi-pending-invoices"
                  className="font-headline text-headline-lg text-light-on-error-container tabular-nums"
                >
                  {summary.pendingCount}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm tabular-nums">
                  {formatPaiseToINR(summary.pendingBalancePaise)}
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Total balance due
              </span>
            </article>
          </section>

          {/* Invoice Log Card */}
          <section
            aria-labelledby="invoice-log-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
          >
            {/* Toolbar & Filters */}
            <div className="p-gutter-md lg:p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h2
                    id="invoice-log-heading"
                    className="font-headline text-headline-sm text-light-on-surface"
                  >
                    Transaction &amp; Invoice Log
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Search, filter by date or status, and open any invoice snapshot
                  </p>
                </div>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Showing {invoices.length} of {totalItems} invoices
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
                    id="billing-history-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search invoice #, customer name, or phone..."
                    aria-label="Search by invoice number or customer name"
                    className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  />
                </div>

                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />

                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />

                <select
                  aria-label="Filter by payment status"
                  value={paymentStatusFilter}
                  onChange={(e) => {
                    setPaymentStatusFilter(e.target.value as 'All' | PaymentStatus);
                    setCurrentPage(1);
                  }}
                  className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                >
                  <option value="All">All Payment Status</option>
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                  <option value="Pending">Unpaid</option>
                </select>

                <select
                  aria-label="Filter by invoice status"
                  value={invoiceStatusFilter}
                  onChange={(e) => {
                    setInvoiceStatusFilter(e.target.value as 'All' | InvoiceStatus);
                    setCurrentPage(1);
                  }}
                  className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                >
                  <option value="All">All Invoice Status</option>
                  <option value="Active">Active</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <select
                    aria-label="Filter by payment method"
                    value={paymentMethodFilter}
                    onChange={(e) => {
                      setPaymentMethodFilter(e.target.value as 'All' | PaymentMethod);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  >
                    <option value="All">All Payment Methods</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>

                  <select
                    aria-label="Filter invoices by beat"
                    value={beatFilter}
                    onChange={(e) => {
                      setBeatFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  >
                    <option value="">All Beats</option>
                    <option value="UNASSIGNED">Unassigned / Walk-in</option>
                    {beatOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.beatCode}){b.status === 'Inactive' ? ' — Inactive' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {hasActiveFilters && (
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
                )}
              </div>
            </div>

            {isLoading && invoices.length === 0 ? (
              <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
                Loading invoices...
              </div>
            ) : invoices.length === 0 ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
                <span
                  className="material-symbols-outlined text-[30px] text-light-outline"
                  aria-hidden="true"
                >
                  receipt_long
                </span>
                <span className="font-label text-label-lg text-light-on-surface">
                  No matching invoices
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {hasActiveFilters
                    ? 'Adjust your search query, date range, or status filters.'
                    : 'Invoices saved from + Add Sale will appear here.'}
                </span>
              </div>
            ) : (
              <>
                {/* Desktop / Tablet Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[980px]">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Invoice Number
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Date &amp; Time
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Customer
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                          Total Amount
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                          Amount Paid
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                          Balance Due
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Initial Method
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Payment Status
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                          Invoice Status
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right sticky right-0 bg-light-surface-container-low">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {invoices.map((invoice) => (
                        <tr
                          key={invoice.id}
                          className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                        >
                          <td className="px-gutter-md py-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono text-mono-sm text-light-primary">
                                {invoice.invoiceNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyNumber(invoice)}
                                aria-label={`Copy ${invoice.invoiceNumber}`}
                                className="p-0.5 rounded text-light-outline hover:text-light-primary"
                              >
                                <span
                                  className="material-symbols-outlined text-[15px]"
                                  aria-hidden="true"
                                >
                                  {copiedId === invoice.id ? 'check' : 'content_copy'}
                                </span>
                              </button>
                            </div>
                          </td>
                          <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap tabular-nums">
                            {formatInvoiceDateTime(invoice.invoiceDate)}
                          </td>
                          <td className="px-gutter-md py-3">
                            <div className="flex flex-col">
                              <span className="font-label text-label-md text-light-on-surface whitespace-nowrap">
                                {invoice.customerName}
                              </span>
                              <span className="font-body text-label-sm text-light-on-surface-variant whitespace-nowrap">
                                {invoice.customerType}
                                {invoice.beatName ? ` • ${invoice.beatName}` : ''}
                              </span>
                            </div>
                          </td>
                          <td className="px-gutter-md py-3 font-label text-label-md text-light-on-surface tabular-nums text-right whitespace-nowrap">
                            {formatPaiseToINR(invoice.grandTotalPaise)}
                          </td>
                          <td className="px-gutter-md py-3 font-body text-body-sm text-on-success-container tabular-nums text-right whitespace-nowrap">
                            {formatPaiseToINR(invoice.amountPaidPaise)}
                          </td>
                          <td className="px-gutter-md py-3 font-label text-label-md tabular-nums text-right whitespace-nowrap">
                            <span
                              className={
                                invoice.balanceDuePaise > 0
                                  ? 'text-on-warning-container'
                                  : 'text-light-on-surface-variant'
                              }
                            >
                              {formatPaiseToINR(invoice.balanceDuePaise)}
                            </span>
                          </td>
                          <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                            {invoice.paymentMethod}
                          </td>
                          <td className="px-gutter-md py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[invoice.paymentStatus]}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${PAYMENT_STATUS_DOT[invoice.paymentStatus]}`}
                                aria-hidden="true"
                              />
                              {PAYMENT_STATUS_LABEL[invoice.paymentStatus]}
                            </span>
                          </td>
                          <td className="px-gutter-md py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full font-label text-label-sm ${
                                invoice.invoiceStatus === 'Active'
                                  ? 'bg-info-container text-on-info-container'
                                  : 'bg-light-secondary-container text-light-on-surface-variant'
                              }`}
                            >
                              {invoice.invoiceStatus}
                            </span>
                          </td>
                          <td className="px-gutter-md py-3 text-right whitespace-nowrap sticky right-0 bg-light-surface">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(invoice)}
                              aria-label={`View ${invoice.invoiceNumber}`}
                              className="px-2.5 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card Layout */}
                <div className="md:hidden divide-y divide-light-outline-variant">
                  {invoices.map((invoice) => (
                    <article key={invoice.id} className="p-gutter-md flex flex-col gap-gutter-sm">
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div className="flex flex-col min-w-0">
                          <span className="font-mono text-mono-sm text-light-primary">
                            {invoice.invoiceNumber}
                          </span>
                          <h3 className="font-label text-label-lg text-light-on-surface">
                            {invoice.customerName}
                          </h3>
                          <span className="font-body text-label-sm text-light-on-surface-variant">
                            {formatInvoiceDateTime(invoice.invoiceDate)}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${PAYMENT_STATUS_BADGE[invoice.paymentStatus]}`}
                        >
                          {PAYMENT_STATUS_LABEL[invoice.paymentStatus]}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-gutter-xs text-body-sm">
                        <span className="text-light-on-surface-variant">
                          Total:{' '}
                          <strong className="text-light-on-surface tabular-nums">
                            {formatPaiseToINR(invoice.grandTotalPaise)}
                          </strong>
                        </span>
                        <span className="text-light-on-surface-variant">
                          Due:{' '}
                          <strong className="text-on-warning-container tabular-nums">
                            {formatPaiseToINR(invoice.balanceDuePaise)}
                          </strong>
                        </span>
                        <span className="text-light-on-surface-variant">
                          Initial Method:{' '}
                          <strong className="text-light-on-surface">{invoice.paymentMethod}</strong>
                        </span>
                        <span className="text-light-on-surface-variant">
                          Status:{' '}
                          <strong className="text-light-on-surface">{invoice.invoiceStatus}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-gutter-xs pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(invoice)}
                          className="px-3 py-1.5 rounded bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm"
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyNumber(invoice)}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm"
                        >
                          {copiedId === invoice.id ? 'Copied!' : 'Copy #'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}

            {/* Pagination Footer */}
            <div className="px-gutter-md lg:px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <label
                  htmlFor="billing-history-page-size"
                  className="font-label text-label-sm text-light-on-surface-variant"
                >
                  Rows per page:
                </label>
                <select
                  id="billing-history-page-size"
                  value={String(pageSize)}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm text-light-on-surface"
                >
                  <option value="5">5</option>
                  <option value="10">10</option>
                  <option value="20">20</option>
                </select>
              </div>

              <div className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1 || isLoading}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages || isLoading}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </section>
        </PageContainer>
      </div>

      <InvoiceDetailModal
        invoice={selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        onPaymentRecorded={(updated) => {
          setSelectedInvoice(updated);
          setReloadToken((n) => n + 1);
        }}
      />
    </>
  );
}

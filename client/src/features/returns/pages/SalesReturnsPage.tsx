import { useCallback, useEffect, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import { returnsApi } from '../api/returnsApi';
import { ProcessRefundModal } from '../components/ProcessRefundModal';
import { ReturnDetailModal } from '../components/ReturnDetailModal';
import { ReturnFormModal } from '../components/ReturnFormModal';
import type {
  RefundRecord,
  RefundStatus,
  ReturnStatus,
  SalesReturnRecord,
  SalesReturnsSummary,
} from '../types';

const REFUND_BADGE: Record<RefundStatus, string> = {
  'Not Eligible': 'bg-light-surface-container text-light-on-surface-variant',
  Pending: 'bg-warning-container text-on-warning-container',
  'Partially Refunded': 'bg-info-container text-on-info-container',
  Refunded: 'bg-success-container text-on-success-container',
};

export function SalesReturnsPage() {
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canCreateReturn = hasPermission('billing:cancel_adjust');
  const canApplyRestock = hasPermission('inventory:update_stock');
  const canProcessRefund = hasPermission('billing:cancel_adjust');

  const [returns, setReturns] = useState<SalesReturnRecord[]>([]);
  const [refundLedger, setRefundLedger] = useState<RefundRecord[]>([]);
  const [summary, setSummary] = useState<SalesReturnsSummary>({
    totalReturns: 0,
    totalReturnedQuantity: 0,
    totalRefundedPaise: 0,
    pendingRefundCount: 0,
    pendingRefundAmountPaise: 0,
  });
  const [totalPages, setTotalPages] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [returnStatusFilter, setReturnStatusFilter] = useState<'All' | ReturnStatus>('All');
  const [refundStatusFilter, setRefundStatusFilter] = useState<'All' | RefundStatus>('All');
  const [pageSize, setPageSize] = useState(5);
  const [currentPage, setCurrentPage] = useState(1);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [viewingReturn, setViewingReturn] = useState<SalesReturnRecord | null>(null);
  const [refundingReturn, setRefundingReturn] = useState<SalesReturnRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [retRes, refRes] = await Promise.all([
        returnsApi.listReturns({
          page: currentPage,
          limit: pageSize,
          search: searchQuery.trim() || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          refundStatus: refundStatusFilter === 'All' ? undefined : refundStatusFilter,
        }),
        returnsApi.listRefunds({ page: 1, limit: 100 }),
      ]);
      setReturns(retRes.items);
      setSummary(retRes.summary);
      setTotalPages(retRes.pagination.totalPages);
      setRefundLedger(refRes.items);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  }, [currentPage, pageSize, searchQuery, fromDate, toDate, refundStatusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, reloadToken]);

  const safePage = Math.min(currentPage, totalPages);
  const paginatedReturns = returns;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    fromDate !== '' ||
    toDate !== '' ||
    returnStatusFilter !== 'All' ||
    refundStatusFilter !== 'All';

  const handleClearFilters = () => {
    setSearchQuery('');
    setFromDate('');
    setToDate('');
    setReturnStatusFilter('All');
    setRefundStatusFilter('All');
    setCurrentPage(1);
  };

  const actorName = user?.fullName ?? 'Staff Member';

  return (
    <PageContainer>
      <PageHeader
        title="Sales Return / Credit Note"
        subtitle={`Process customer sales returns, credit notes, optional inventory restock, and outgoing refunds${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          canCreateReturn && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                assignment_return
              </span>
              <span>Create Sales Return</span>
            </button>
          )
        }
      />

      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Live credit-note-first ledger:</strong> Sales returns reduce unpaid invoice
          balances before creating refundable excess. Outgoing refunds persist in a separate ledger
          isolated from incoming Payment-In receipts.
        </span>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="returns-load-error" variant="error">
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

      {feedback && (
        <AlertBanner id="returns-feedback" variant="success">
          {feedback}
        </AlertBanner>
      )}

      {/* KPI Cards */}
      <section
        aria-label="Sales Return / Credit Note summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Returns
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                assignment_return
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-returns"
            className="font-headline text-headline-lg tabular-nums"
          >
            {summary.totalReturns}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Confirmed customer returns
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Returned Item Qty
            </span>
            <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                inventory_2
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-returned-qty"
            className="font-headline text-headline-lg tabular-nums"
          >
            {summary.totalReturnedQuantity}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Total units returned
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Refunded
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                currency_rupee
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-refunded"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {formatPaiseToINR(summary.totalRefundedPaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {refundLedger.length} outgoing refund{refundLedger.length === 1 ? '' : 's'}
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pending Refunds
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                pending_actions
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-pending-refunds"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.pendingRefundCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {formatPaiseToINR(summary.pendingRefundAmountPaise)} eligible remaining
          </span>
        </article>
      </section>

      {/* Returns Table & Filters */}
      <section
        aria-label="Sales return history"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
      >
        <div className="p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
            <div className="md:col-span-4 relative">
              <label htmlFor="returns-search" className="sr-only">
                Search returns by return number, invoice number, or customer
              </label>
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="returns-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Return #, invoice #, or customer..."
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="returns-from"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                From Date
              </label>
              <input
                id="returns-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="returns-to"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                To Date
              </label>
              <input
                id="returns-to"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="returns-status-filter"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                Return Status
              </label>
              <select
                id="returns-status-filter"
                value={returnStatusFilter}
                onChange={(e) => {
                  setReturnStatusFilter(e.target.value as 'All' | ReturnStatus);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              >
                <option value="All">All Returns</option>
                <option value="Confirmed">Confirmed</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="refund-status-filter"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                Refund Status
              </label>
              <select
                id="refund-status-filter"
                value={refundStatusFilter}
                onChange={(e) => {
                  setRefundStatusFilter(e.target.value as 'All' | RefundStatus);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              >
                <option value="All">All Refunds</option>
                <option value="Not Eligible">Not Eligible</option>
                <option value="Pending">Pending</option>
                <option value="Partially Refunded">Partially Refunded</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div>
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-gutter-md py-1.5 rounded bg-light-surface border border-light-outline-variant font-label text-label-md"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {paginatedReturns.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-1">
            <span
              className="material-symbols-outlined text-[28px] text-light-outline"
              aria-hidden="true"
            >
              assignment_return
            </span>
            <p className="font-label text-label-md text-light-on-surface">
              No sales returns recorded yet
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Use &ldquo;Create Sales Return&rdquo; to process a partial or full customer return.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table
                className="w-full text-left border-collapse"
                aria-label="Sales Return / Credit Note"
              >
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Return #
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Invoice #
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Customer
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Date
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                      Return Value
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Restock
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Refund Status
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedReturns.map((ret) => {
                    const eligibleRefundLeft = Math.max(
                      0,
                      ret.refundableCapPaise - ret.refundedAmountPaise,
                    );
                    const showRefundBtn =
                      canProcessRefund &&
                      (ret.refundStatus === 'Pending' ||
                        ret.refundStatus === 'Partially Refunded') &&
                      eligibleRefundLeft > 0;

                    return (
                      <tr key={ret.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {ret.returnNumber}
                        </td>
                        <td className="py-3 px-gutter-md font-mono text-mono-sm whitespace-nowrap">
                          {ret.invoiceNumber}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md">
                          {ret.customerName}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm tabular-nums whitespace-nowrap">
                          {formatShortDate(ret.returnDate)}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(ret.returnTotalPaise)}
                        </td>
                        <td className="py-3 px-gutter-md font-label text-label-sm">
                          {ret.restockStatus}
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${REFUND_BADGE[ret.refundStatus]}`}
                          >
                            {ret.refundStatus}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => setViewingReturn(ret)}
                              aria-label={`View ${ret.returnNumber}`}
                              className="font-label text-label-md text-light-on-surface-variant hover:underline"
                            >
                              View
                            </button>
                            {showRefundBtn && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFeedback(null);
                                  setRefundingReturn(ret);
                                }}
                                aria-label={`Process refund for ${ret.returnNumber}`}
                                className="font-label text-label-md text-light-primary hover:underline"
                              >
                                Refund
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-light-outline-variant">
              {paginatedReturns.map((ret) => {
                const eligibleRefundLeft = Math.max(
                  0,
                  ret.refundableCapPaise - ret.refundedAmountPaise,
                );
                const showRefundBtn =
                  canProcessRefund &&
                  (ret.refundStatus === 'Pending' || ret.refundStatus === 'Partially Refunded') &&
                  eligibleRefundLeft > 0;

                return (
                  <div key={ret.id} className="p-gutter-md flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-mono-sm text-light-primary block">
                          {ret.returnNumber}
                        </span>
                        <span className="font-title text-title-md">{ret.customerName}</span>
                      </div>
                      <span className="font-title text-title-md tabular-nums">
                        {formatPaiseToINR(ret.returnTotalPaise)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${REFUND_BADGE[ret.refundStatus]}`}
                      >
                        {ret.refundStatus}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {ret.invoiceNumber} • {ret.restockStatus}
                      </span>
                    </div>
                    <div className="flex justify-end gap-gutter-md pt-1 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setViewingReturn(ret)}
                        className="font-label text-label-md text-light-on-surface-variant"
                      >
                        View
                      </button>
                      {showRefundBtn && (
                        <button
                          type="button"
                          onClick={() => setRefundingReturn(ret)}
                          className="font-label text-label-md text-light-primary"
                        >
                          Refund
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-2">
                <label htmlFor="returns-page-size" className="font-label text-label-sm">
                  Rows per page:
                </label>
                <select
                  id="returns-page-size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                </select>
              </div>
              <div className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-sm tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Separate Outgoing Refund Ledger Table */}
      <section
        aria-label="Outgoing refund ledger"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
      >
        <div className="p-gutter-lg border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm">Outgoing Refund Ledger</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Tracked separately from incoming Payment-In receipts.
            </p>
          </div>
          <span className="font-label text-label-sm tabular-nums">
            {refundLedger.length} record{refundLedger.length === 1 ? '' : 's'}
          </span>
        </div>

        {refundLedger.length === 0 ? (
          <p className="p-gutter-lg font-body text-body-sm text-light-on-surface-variant text-center">
            No outgoing refunds have been processed yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" aria-label="Outgoing Refund Ledger">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Refund Ref
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Return #
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Customer
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Method
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Date
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {refundLedger.map((ref) => (
                  <tr key={ref.id} className="hover:bg-light-surface-container-low">
                    <td className="py-2.5 px-gutter-md font-mono text-mono-sm text-light-primary">
                      {ref.refundReference}
                    </td>
                    <td className="py-2.5 px-gutter-md font-mono text-mono-sm">
                      {ref.returnNumber}
                    </td>
                    <td className="py-2.5 px-gutter-md font-label text-label-md">
                      {ref.customerName}
                    </td>
                    <td className="py-2.5 px-gutter-md font-body text-body-sm">
                      {ref.refundMethod}
                    </td>
                    <td className="py-2.5 px-gutter-md font-body text-body-sm tabular-nums">
                      {formatShortDate(ref.refundDate)}
                    </td>
                    <td className="py-2.5 px-gutter-md font-title text-title-md text-right tabular-nums">
                      {formatPaiseToINR(ref.amountPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showCreateModal && (
        <ReturnFormModal
          createdBy={actorName}
          canApplyRestock={canApplyRestock}
          existingReturns={returns}
          refundLedger={refundLedger}
          onClose={() => setShowCreateModal(false)}
          onSuccess={(msg) => {
            setFeedback(msg);
            setReloadToken((n) => n + 1);
          }}
        />
      )}

      {viewingReturn && (
        <ReturnDetailModal
          salesReturn={viewingReturn}
          refunds={refundLedger}
          onClose={() => setViewingReturn(null)}
        />
      )}

      {refundingReturn && (
        <ProcessRefundModal
          salesReturn={refundingReturn}
          processedBy={actorName}
          onClose={() => setRefundingReturn(null)}
          onSuccess={(msg) => {
            setFeedback(msg);
            setReloadToken((n) => n + 1);
          }}
        />
      )}
    </PageContainer>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import { purchasesApi } from '../api/purchasesApi';
import { CreatePurchaseModal } from '../components/CreatePurchaseModal';
import { PurchaseDetailModal } from '../components/PurchaseDetailModal';
import { ReceiveStockModal } from '../components/ReceiveStockModal';
import type {
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseStockStatus,
  PurchaseSummary,
} from '../types';
import { canReceivePurchase } from '../utils/purchaseCalculations';

const STOCK_BADGE: Record<PurchaseStockStatus, string> = {
  Draft: 'bg-light-surface-container text-light-on-surface-variant',
  Pending: 'bg-info-container text-on-info-container',
  'Partially Received': 'bg-warning-container text-on-warning-container',
  Received: 'bg-success-container text-on-success-container',
  Cancelled: 'bg-light-error-container text-light-on-error-container',
};

const PAYMENT_BADGE: Record<PurchasePaymentStatus, string> = {
  Unpaid: 'bg-light-error-container text-light-on-error-container',
  'Partially Paid': 'bg-warning-container text-on-warning-container',
  Paid: 'bg-success-container text-on-success-container',
};

export function StockInwardPage() {
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canCreatePurchase =
    hasPermission('inventory:update_stock') || hasPermission('inventory:manage_products');
  const canReceiveStock = hasPermission('inventory:update_stock');

  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [summary, setSummary] = useState<PurchaseSummary>({
    totalPurchases: 0,
    totalPurchaseValuePaise: 0,
    pendingCount: 0,
    receivedCount: 0,
  });
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'All' | PurchasePaymentStatus>('All');
  const [stockFilter, setStockFilter] = useState<'All' | PurchaseStockStatus>('All');
  const [pageSize, setPageSize] = useState(5);
  const [currentPage, setCurrentPage] = useState(1);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [viewingPurchase, setViewingPurchase] = useState<PurchaseRecord | null>(null);
  const [receivingPurchase, setReceivingPurchase] = useState<PurchaseRecord | null>(null);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadPurchases = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await purchasesApi.listPurchases({
        page: currentPage,
        limit: pageSize,
        search: searchQuery.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        paymentStatus: paymentFilter === 'All' ? undefined : paymentFilter,
        stockStatus: stockFilter === 'All' ? undefined : stockFilter,
      });
      setPurchases(res.items);
      setSummary(res.summary);
      setTotalItems(res.pagination.totalItems);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  }, [currentPage, pageSize, searchQuery, fromDate, toDate, paymentFilter, stockFilter]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases, reloadToken]);

  const filteredPurchases = purchases;
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPurchases = purchases;
  void totalItems;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    fromDate !== '' ||
    toDate !== '' ||
    paymentFilter !== 'All' ||
    stockFilter !== 'All';

  const handleClearFilters = () => {
    setSearchQuery('');
    setFromDate('');
    setToDate('');
    setPaymentFilter('All');
    setStockFilter('All');
    setCurrentPage(1);
  };

  const handleCancelPurchase = async (po: PurchaseRecord) => {
    try {
      await purchasesApi.cancelPurchase(po.id);
      setFeedback({
        variant: 'success',
        text: `Cancelled ${po.purchaseReference}. Cancelled orders cannot receive stock.`,
      });
      setReloadToken((n) => n + 1);
    } catch (err) {
      setFeedback({ variant: 'error', text: extractApiError(err).message });
    }
  };

  const actorName = user?.fullName ?? 'Staff Member';

  return (
    <PageContainer>
      <PageHeader
        title="Stock Inward & Purchases"
        subtitle={`Create supplier purchases, track receiving status, and sync received stock to inventory${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          canCreatePurchase && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              <span>New Purchase</span>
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
          <strong>Live procurement ledger:</strong> Purchase orders persist in MongoDB. Receiving
          stock atomically increments inventory and appends <code>PURCHASE_IN</code> ledger
          movements. Supplier payment status is informational only.
        </span>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="purchases-load-error" variant="error">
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
        <AlertBanner id="purchases-feedback" variant={feedback.variant}>
          {feedback.text}
        </AlertBanner>
      )}

      {/* KPI Summary Cards */}
      <section
        aria-label="Purchase summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Purchases
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                local_shipping
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-purchases"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.totalPurchases}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Active purchase orders (excl. cancelled)
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Purchase Value
            </span>
            <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                currency_rupee
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-purchase-value"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {formatPaiseToINR(summary.totalPurchaseValuePaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Including GST after discounts
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pending Purchases
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                pending_actions
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-pending-purchases"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.pendingCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Draft, pending, or partially received
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Stock Received
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                inventory
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-received-purchases"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {summary.receivedCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Fully received into inventory
          </span>
        </article>
      </section>

      {/* Filters & Purchase History Table */}
      <section
        aria-label="Purchase history"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
      >
        <div className="p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Purchase Orders
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Search by reference, supplier, or supplier invoice number.
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              {filteredPurchases.length} record{filteredPurchases.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
            <div className="md:col-span-4 relative">
              <label htmlFor="purchase-search" className="sr-only">
                Search purchases by reference or supplier
              </label>
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="purchase-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Reference, supplier, invoice #..."
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="purchase-from-date"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                From Date
              </label>
              <input
                id="purchase-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="purchase-to-date"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                To Date
              </label>
              <input
                id="purchase-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="purchase-payment-filter"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                Payment Status
              </label>
              <select
                id="purchase-payment-filter"
                value={paymentFilter}
                onChange={(e) => {
                  setPaymentFilter(e.target.value as 'All' | PurchasePaymentStatus);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              >
                <option value="All">All Payments</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Paid">Paid</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="purchase-stock-filter"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                Stock Status
              </label>
              <select
                id="purchase-stock-filter"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(e.target.value as 'All' | PurchaseStockStatus);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface"
              >
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Pending">Pending</option>
                <option value="Partially Received">Partially Received</option>
                <option value="Received">Received</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div>
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-gutter-md py-1.5 rounded bg-light-surface border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {paginatedPurchases.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-1">
            <span
              className="material-symbols-outlined text-[28px] text-light-outline"
              aria-hidden="true"
            >
              local_shipping
            </span>
            <p className="font-label text-label-md text-light-on-surface">
              No purchase orders match your filters
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Adjust filters or create a new purchase order.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse" aria-label="Purchase Orders">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Purchase Ref
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Supplier
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Purchase Date
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-center">
                      Items
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap">
                      Total Amount
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Payment Status
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Stock Status
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedPurchases.map((po) => {
                    const receivable = canReceiveStock && canReceivePurchase(po);
                    const cancellable =
                      canCreatePurchase &&
                      (po.stockStatus === 'Draft' || po.stockStatus === 'Pending');

                    return (
                      <tr key={po.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {po.purchaseReference}
                        </td>
                        <td className="py-3 px-gutter-md">
                          <div className="flex flex-col">
                            <span className="font-title text-title-md text-light-on-surface">
                              {po.supplierName}
                            </span>
                            {po.supplierInvoiceRef && (
                              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                Inv: {po.supplierInvoiceRef}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatShortDate(po.purchaseDate)}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface text-center tabular-nums">
                          {po.items.length}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(po.grandTotalPaise)}
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${PAYMENT_BADGE[po.paymentStatus]}`}
                          >
                            {po.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${STOCK_BADGE[po.stockStatus]}`}
                          >
                            {po.stockStatus}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => setViewingPurchase(po)}
                              aria-label={`View ${po.purchaseReference}`}
                              className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface hover:underline"
                            >
                              View
                            </button>
                            {receivable && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFeedback(null);
                                  setReceivingPurchase(po);
                                }}
                                aria-label={`Receive stock for ${po.purchaseReference}`}
                                className="font-label text-label-md text-light-primary hover:underline"
                              >
                                Receive
                              </button>
                            )}
                            {cancellable && (
                              <button
                                type="button"
                                onClick={() => handleCancelPurchase(po)}
                                aria-label={`Cancel ${po.purchaseReference}`}
                                className="font-label text-label-md text-light-error hover:underline"
                              >
                                Cancel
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {paginatedPurchases.map((po) => {
                const receivable = canReceiveStock && canReceivePurchase(po);
                const cancellable =
                  canCreatePurchase && (po.stockStatus === 'Draft' || po.stockStatus === 'Pending');

                return (
                  <div key={po.id} className="p-gutter-md flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col min-w-0">
                        <span className="font-mono text-mono-sm text-light-primary">
                          {po.purchaseReference}
                        </span>
                        <span className="font-title text-title-md text-light-on-surface truncate">
                          {po.supplierName}
                        </span>
                      </div>
                      <span className="font-title text-title-md text-light-on-surface tabular-nums shrink-0">
                        {formatPaiseToINR(po.grandTotalPaise)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${PAYMENT_BADGE[po.paymentStatus]}`}
                      >
                        {po.paymentStatus}
                      </span>
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${STOCK_BADGE[po.stockStatus]}`}
                      >
                        {po.stockStatus}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                        {formatShortDate(po.purchaseDate)} • {po.items.length} item
                        {po.items.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-gutter-md pt-1 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setViewingPurchase(po)}
                        className="font-label text-label-md text-light-on-surface-variant"
                      >
                        View
                      </button>
                      {receivable && (
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback(null);
                            setReceivingPurchase(po);
                          }}
                          className="font-label text-label-md text-light-primary"
                        >
                          Receive
                        </button>
                      )}
                      {cancellable && (
                        <button
                          type="button"
                          onClick={() => handleCancelPurchase(po)}
                          className="font-label text-label-md text-light-error"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="purchase-page-size"
                  className="font-label text-label-sm text-light-on-surface-variant"
                >
                  Rows per page:
                </label>
                <select
                  id="purchase-page-size"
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
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {showCreateModal && (
        <CreatePurchaseModal
          createdBy={actorName}
          onClose={() => setShowCreateModal(false)}
          onSuccess={(msg) => {
            setFeedback({ variant: 'success', text: msg });
            setReloadToken((n) => n + 1);
          }}
        />
      )}

      {viewingPurchase && (
        <PurchaseDetailModal purchase={viewingPurchase} onClose={() => setViewingPurchase(null)} />
      )}

      {receivingPurchase && (
        <ReceiveStockModal
          purchase={receivingPurchase}
          recordedBy={actorName}
          onClose={() => setReceivingPurchase(null)}
          onSuccess={(msg) => {
            setFeedback({ variant: 'success', text: msg });
            setReloadToken((n) => n + 1);
          }}
        />
      )}
    </PageContainer>
  );
}

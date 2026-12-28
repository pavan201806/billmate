import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { dashboardApi, type DashboardSummaryDTO } from '../api/dashboardApi';

export function DashboardPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreateBill = hasPermission('billing:create');
  const canExportReport = hasPermission('reports:export');

  const [summary, setSummary] = useState<DashboardSummaryDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await dashboardApi.getSummary();
      setSummary(data);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  return (
    <PageContainer>
      <PageHeader
        title="Business Dashboard"
        subtitle={`Live retail counter & inventory overview${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          <>
            {canExportReport && (
              <Link
                to="/reports"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  bar_chart
                </span>
                <span>View Reports</span>
              </Link>
            )}

            {canCreateBill && (
              <Link
                to="/billing/new"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add
                </span>
                <span>New Bill</span>
              </Link>
            )}
          </>
        }
      />

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="dashboard-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading && !summary ? (
        <div className="p-gutter-lg rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          Loading dashboard summary...
        </div>
      ) : (
        <>
          {/* Live Financial KPI Row (strictly gated by backend returning financials !== null) */}
          {summary?.financials && (
            <section
              aria-label="Key business metrics"
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
            >
              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Net Sales
                </span>
                <span
                  data-testid="dash-net-sales"
                  className="font-headline text-headline-lg text-light-on-surface tabular-nums"
                >
                  {formatPaiseToINR(summary.financials.netSalesPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  Gross {formatPaiseToINR(summary.financials.grossSalesPaise)} • Returns{' '}
                  {formatPaiseToINR(summary.financials.returnCreditsPaise)}
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Collected
                </span>
                <span
                  data-testid="dash-collected"
                  className="font-headline text-headline-lg text-on-success-container tabular-nums"
                >
                  {formatPaiseToINR(summary.financials.totalCollectedPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Across posted payment receipts
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Outstanding Dues
                </span>
                <span
                  data-testid="dash-outstanding"
                  className="font-headline text-headline-lg text-on-warning-container tabular-nums"
                >
                  {formatPaiseToINR(summary.financials.totalOutstandingPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {summary.financials.pendingInvoiceCount} unpaid/partial invoice(s)
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Active Customers
                </span>
                <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                  {summary.financials.activeCustomerCount}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {summary.financials.invoiceCount} active invoice(s)
                </span>
              </article>
            </section>
          )}

          {/* Live Inventory KPI Row (visible to all authenticated staff) */}
          <section
            aria-label="Inventory health summary"
            className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md lg:gap-gutter-lg"
          >
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Active Products
              </span>
              <span
                data-testid="dash-total-products"
                className="font-headline text-headline-lg text-light-on-surface tabular-nums"
              >
                {summary?.inventory.totalProducts ?? 0}
              </span>
            </article>
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Low Stock Alerts
              </span>
              <span
                data-testid="dash-low-stock"
                className="font-headline text-headline-lg text-on-warning-container tabular-nums"
              >
                {summary?.inventory.lowStockCount ?? 0}
              </span>
            </article>
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Out of Stock
              </span>
              <span
                data-testid="dash-out-of-stock"
                className="font-headline text-headline-lg text-light-error tabular-nums"
              >
                {summary?.inventory.outOfStockCount ?? 0}
              </span>
            </article>
          </section>
        </>
      )}

      {/* Quick Action Navigation */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {hasPermission('billing:create') && (
          <Link
            to="/billing/new"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              receipt_long
            </span>
            <span className="font-label text-label-lg">New Billing (POS)</span>
          </Link>
        )}
        {hasPermission('payments:record') && (
          <Link
            to="/collections"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              account_balance_wallet
            </span>
            <span className="font-label text-label-lg">Payment Collections</span>
          </Link>
        )}
        {(hasPermission('inventory:update_stock') ||
          hasPermission('inventory:manage_products')) && (
          <Link
            to="/inventory/purchases"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              local_shipping
            </span>
            <span className="font-label text-label-lg">Stock Inward</span>
          </Link>
        )}
        {(hasPermission('reports:export') || hasPermission('inventory:view_reports')) && (
          <Link
            to="/reports"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              bar_chart
            </span>
            <span className="font-label text-label-lg">Reports &amp; Analytics</span>
          </Link>
        )}
      </section>
    </PageContainer>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { dashboardApi, type DashboardSummaryDTO } from '../api/dashboardApi';
import { AccountantDashboardView } from '../components/AccountantDashboardView';
import { AdminAnalyticsSection } from '../components/AdminAnalyticsSection';
import { DailyStockRegisterSection } from '../components/DailyStockRegisterSection';
import { NormalSalesDashboardView } from '../components/NormalSalesDashboardView';
import { useDashboardViewStore } from '../store/useDashboardViewStore';

export function DashboardPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const viewMode = useDashboardViewStore((s) => s.viewMode);
  const canCreateBill = hasPermission('billing:create');
  const canRecordPayments = hasPermission('payments:record');
  const canExportReport = hasPermission('reports:export');
  const canViewDailyRegister =
    hasPermission('inventory:view_reports') ||
    hasPermission('reports:export') ||
    hasPermission('billing:view_history') ||
    hasPermission('billing:create');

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

  const headerCopy =
    viewMode === 'accountant'
      ? {
          title: 'Accounting Dashboard',
          subtitle: `Sales, collections, receivables & trends${business?.name ? ` for ${business.name}` : ''}`,
        }
      : viewMode === 'sales'
        ? {
            title: 'Sales Dashboard',
            subtitle: `Daily billing, customers, beats & collections${business?.name ? ` for ${business.name}` : ''}`,
          }
        : {
            title: 'Business Dashboard',
            subtitle: `Live retail counter & inventory overview${business?.name ? ` for ${business.name}` : ''}`,
          };

  return (
    <PageContainer>
      <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg print:hidden">
        <PageHeader
          title={headerCopy.title}
          subtitle={headerCopy.subtitle}
          actions={
            <>
              {viewMode !== 'sales' && canExportReport && (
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

              {viewMode === 'accountant' && canRecordPayments && (
                <Link
                  to="/collections"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    account_balance_wallet
                  </span>
                  <span>Payment-In</span>
                </Link>
              )}

              {viewMode !== 'accountant' && canCreateBill && (
                <Link
                  to="/billing/new"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add
                  </span>
                  <span>+ Add Sale</span>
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

        {viewMode === 'accountant' ? (
          <AccountantDashboardView summary={summary} isSummaryLoading={isLoading} />
        ) : viewMode === 'sales' ? (
          <NormalSalesDashboardView summary={summary} />
        ) : (
          <>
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
                        Total Receivable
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

            {/* Beat-Wise Performance Summary (strictly inside financials gate) */}
            {summary?.financials?.byBeat && summary.financials.byBeat.length > 0 && (
              <section
                aria-labelledby="dashboard-beats-heading"
                className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden"
              >
                <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
                  <div>
                    <h2
                      id="dashboard-beats-heading"
                      className="font-headline text-headline-sm text-light-on-surface"
                    >
                      Beat-Wise Performance
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Top routes by net sales ({summary.financials.activeBeatCount ?? 0} active
                      beat(s))
                    </p>
                  </div>
                  <Link
                    to="/beats"
                    className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
                  >
                    Manage Beats
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[520px]">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                        <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                          Customers
                        </th>
                        <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                          Net Sales
                        </th>
                        <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                          Total Receivable
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {summary.financials.byBeat.map((b) => (
                        <tr key={b.beatId ?? 'UNASSIGNED'}>
                          <td className="px-gutter-md py-2">
                            {b.beatId ? (
                              <Link
                                to={`/beats/${b.beatId}`}
                                className="font-label text-label-md text-light-primary hover:underline"
                              >
                                {b.beatName}
                              </Link>
                            ) : (
                              <span className="font-label text-label-md text-light-on-surface">
                                {b.beatName}
                              </span>
                            )}
                            <span className="ml-2 font-mono text-mono-sm text-light-on-surface-variant">
                              {b.beatCode}
                            </span>
                          </td>
                          <td className="px-gutter-md py-2 text-right tabular-nums">
                            {b.customerCount}
                          </td>
                          <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                            {formatPaiseToINR(b.netSalesPaise)}
                          </td>
                          <td className="px-gutter-md py-2 text-right tabular-nums text-on-warning-container">
                            {formatPaiseToINR(b.outstandingPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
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
                  <span className="font-label text-label-lg">+ Add Sale</span>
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
                  <span className="font-label text-label-lg">Payment-In</span>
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
                  <span className="font-label text-label-lg">Purchase Bills</span>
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

            <AdminAnalyticsSection />
          </>
        )}
      </div>

      {canViewDailyRegister && (
        <DailyStockRegisterSection
          mode={viewMode === 'accountant' ? 'accountant' : viewMode === 'sales' ? 'sales' : 'full'}
          businessName={business?.name}
          showOpenFullLink={viewMode === 'admin'}
        />
      )}
    </PageContainer>
  );
}

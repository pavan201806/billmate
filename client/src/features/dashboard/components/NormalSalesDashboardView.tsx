import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChartCard } from '../../../components/charts/ChartCard';
import {
  CHART_PALETTE,
  formatCompactINR,
  formatCompactQty,
} from '../../../components/charts/chartFormatters';
import { HorizontalBarChart } from '../../../components/charts/HorizontalBarChart';
import { InteractiveLineChart } from '../../../components/charts/InteractiveLineChart';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import type { BillingHistoryInvoice, BillingHistorySummary } from '../../billing-history/types';
import { invoicesApi } from '../../billing/api/invoicesApi';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { customersApi } from '../../customers/api/customersApi';
import type { Customer, CustomerSummaryCounts } from '../../customers/types';
import { paymentsApi } from '../../payments/api/paymentsApi';
import type { PaymentRecord } from '../../payments/types';
import { DateRangeFilterBar } from '../../reports/components/DateRangeFilterBar';
import type { TrendGranularity } from '../../reports/types';
import {
  buildTimeBuckets,
  getTodayDateKey,
  toDateKeyFromParts,
} from '../../reports/utils/dateRangeUtils';
import type { DashboardSummaryDTO } from '../api/dashboardApi';
import { useDashboardAnalytics } from '../hooks/useDashboardAnalytics';

interface NormalSalesDashboardViewProps {
  summary: DashboardSummaryDTO | null;
}

const formatIsoDate = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

const GRANULARITY_OPTIONS: readonly { key: TrendGranularity; label: string }[] = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export function NormalSalesDashboardView({ summary }: NormalSalesDashboardViewProps) {
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreateBill = hasPermission('billing:create');
  const canViewInvoices = hasPermission('billing:view_history');
  const canRecordPayments = hasPermission('payments:record');
  const canViewCustomers = canCreateBill || canRecordPayments || canViewInvoices;
  const canViewReports = hasPermission('reports:export');

  const [todaySummary, setTodaySummary] = useState<BillingHistorySummary | null>(null);
  const [monthSummary, setMonthSummary] = useState<BillingHistorySummary | null>(null);
  const [recentInvoices, setRecentInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRecord[]>([]);
  const [customerSummary, setCustomerSummary] = useState<CustomerSummaryCounts | null>(null);
  const [dueCustomers, setDueCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const analytics = useDashboardAnalytics({
    defaultPreset: 'last_7_days',
    includeProducts: true,
  });

  const loadSalesData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const now = new Date();
    const todayKey = getTodayDateKey(now);
    const monthStartKey = toDateKeyFromParts(now.getFullYear(), now.getMonth(), 1);

    try {
      const [todayRes, monthRes, recentInvRes, recentPayRes, dueCustRes] = await Promise.all([
        canViewInvoices
          ? invoicesApi.listInvoices({
              fromDate: todayKey,
              toDate: todayKey,
              invoiceStatus: 'Active',
              limit: 1,
            })
          : Promise.resolve(null),
        canViewInvoices
          ? invoicesApi.listInvoices({
              fromDate: monthStartKey,
              toDate: todayKey,
              invoiceStatus: 'Active',
              limit: 1,
            })
          : Promise.resolve(null),
        canViewInvoices
          ? invoicesApi.listInvoices({
              invoiceStatus: 'Active',
              limit: 5,
              sortBy: 'invoiceDate',
              sortOrder: 'desc',
            })
          : Promise.resolve(null),
        canRecordPayments ? paymentsApi.listPayments({ limit: 5 }) : Promise.resolve(null),
        canViewCustomers
          ? customersApi.listCustomers({
              balanceStatus: 'DUE',
              status: 'ACTIVE',
              sortBy: 'name',
              sortOrder: 'asc',
              limit: 5,
            })
          : Promise.resolve(null),
      ]);

      setTodaySummary(todayRes?.summary ?? null);
      setMonthSummary(monthRes?.summary ?? null);
      setRecentInvoices(recentInvRes?.items ?? []);
      setRecentPayments(recentPayRes?.items ?? []);
      setCustomerSummary(dueCustRes?.summary ?? null);
      setDueCustomers(dueCustRes?.items ?? []);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, [canViewInvoices, canRecordPayments, canViewCustomers]);

  useEffect(() => {
    void loadSalesData();
  }, [loadSalesData]);

  const bucketedSeries = useMemo(() => {
    if (!canViewReports) return [];
    const buckets = buildTimeBuckets(
      analytics.resolvedRange.from,
      analytics.resolvedRange.to,
      analytics.granularity,
    );
    const salesMap = new Map((analytics.data.sales?.trend ?? []).map((t) => [t.dateKey, t]));
    const colMap = new Map((analytics.data.collections?.trend ?? []).map((t) => [t.dateKey, t]));

    return buckets.map((b) => {
      let netSalesPaise = 0;
      let collectedPaise = 0;
      for (const dk of b.dateKeys) {
        netSalesPaise += salesMap.get(dk)?.netSalesPaise ?? 0;
        collectedPaise += colMap.get(dk)?.amountPaise ?? 0;
      }
      return { label: b.label, netSalesPaise, collectedPaise };
    });
  }, [
    canViewReports,
    analytics.data.sales,
    analytics.data.collections,
    analytics.resolvedRange.from,
    analytics.resolvedRange.to,
    analytics.granularity,
  ]);

  const topProducts = useMemo(
    () =>
      [...(analytics.data.products ?? [])]
        .filter((p) => p.quantitySold > 0)
        .sort((a, b) => b.quantitySold - a.quantitySold)
        .slice(0, 6),
    [analytics.data.products],
  );

  const recentTransactions = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'Sale' | 'Payment-In';
      reference: string;
      partyName: string;
      dateIso: string;
      amountPaise: number;
      meta: string;
    }> = [
      ...recentInvoices.map((inv) => ({
        id: `inv-${inv.id}`,
        kind: 'Sale' as const,
        reference: inv.invoiceNumber,
        partyName: inv.customerName,
        dateIso: inv.invoiceDate,
        amountPaise: inv.grandTotalPaise,
        meta: inv.paymentStatus === 'Pending' ? 'Unpaid' : inv.paymentStatus,
      })),
      ...recentPayments.map((pay) => ({
        id: `pay-${pay.id}`,
        kind: 'Payment-In' as const,
        reference: pay.receiptReference,
        partyName: pay.customerName,
        dateIso: pay.paymentDate,
        amountPaise: pay.amountPaise,
        meta: pay.paymentMethod,
      })),
    ];
    return items
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime())
      .slice(0, 6);
  }, [recentInvoices, recentPayments]);

  const granularityToggle = (
    <div
      role="group"
      aria-label="Sales chart granularity"
      className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5"
    >
      {GRANULARITY_OPTIONS.map((opt) => {
        const active = analytics.granularity === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={active}
            onClick={() => analytics.setGranularity(opt.key)}
            className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors ${
              active
                ? 'bg-light-surface text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg" data-testid="sales-dashboard">
      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="sales-dash-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadSalesData()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Sales Counter KPI Row */}
      <section
        aria-label="Sales overview metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
      >
        {canViewInvoices && (
          <>
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Today&apos;s Sales
              </span>
              <span
                data-testid="sales-today-total"
                className="font-headline text-headline-lg text-light-on-surface tabular-nums"
              >
                {formatPaiseToINR(todaySummary?.totalSalesPaise ?? 0)}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {todaySummary?.totalCount ?? 0} bill(s) created today
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Monthly Sales
              </span>
              <span
                data-testid="sales-month-total"
                className="font-headline text-headline-lg text-light-on-surface tabular-nums"
              >
                {formatPaiseToINR(monthSummary?.totalSalesPaise ?? 0)}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {monthSummary?.totalCount ?? 0} bill(s) this month
              </span>
            </article>
          </>
        )}

        {canViewCustomers && (
          <>
            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Customer Activity
              </span>
              <span
                data-testid="sales-active-customers"
                className="font-headline text-headline-lg text-light-on-surface tabular-nums"
              >
                {customerSummary?.active ?? summary?.financials?.activeCustomerCount ?? 0}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {customerSummary?.withDues ?? 0} customer(s) with dues
              </span>
            </article>

            <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Outstanding Customer Balances
              </span>
              <span
                data-testid="sales-customer-dues"
                className="font-headline text-headline-lg text-on-warning-container tabular-nums"
              >
                {formatPaiseToINR(customerSummary?.totalOutstandingPaise ?? 0)}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                Active customer receivables
              </span>
            </article>
          </>
        )}
      </section>

      {/* Sales Visual Analytics (strictly gated by existing backend permissions) */}
      {canViewReports && (
        <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
          <DateRangeFilterBar
            preset={analytics.preset}
            customFrom={analytics.customFrom}
            customTo={analytics.customTo}
            resolvedRange={analytics.resolvedRange}
            onPresetChange={analytics.setPreset}
            onCustomFromChange={analytics.setCustomFrom}
            onCustomToChange={analytics.setCustomTo}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
            <ChartCard
              className="xl:col-span-7"
              title="Sales Performance"
              description={`Daily, weekly & monthly billed volume (${analytics.resolvedRange.label})`}
              headingId="sales-perf-line-heading"
              legend={[
                { label: 'Net Sales', color: CHART_PALETTE.primary },
                ...(canRecordPayments
                  ? [{ label: 'Collections', color: CHART_PALETTE.success }]
                  : []),
              ]}
              headerRight={granularityToggle}
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={bucketedSeries.every((b) => b.netSalesPaise === 0 && b.collectedPaise === 0)}
              emptyTitle="No sales recorded in this period"
            >
              <InteractiveLineChart
                ariaLabel="Sales performance line chart"
                labels={bucketedSeries.map((b) => b.label)}
                series={[
                  {
                    key: 'sales',
                    label: 'Net Sales',
                    color: CHART_PALETTE.primary,
                    values: bucketedSeries.map((b) => b.netSalesPaise),
                    fillArea: true,
                  },
                  ...(canRecordPayments
                    ? [
                        {
                          key: 'collected',
                          label: 'Collections',
                          color: CHART_PALETTE.success,
                          values: bucketedSeries.map((b) => b.collectedPaise),
                        },
                      ]
                    : []),
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-5"
              title="Top Selling Products"
              description="Fastest-moving items by quantity sold"
              headingId="sales-top-products-heading"
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={topProducts.length === 0}
              emptyTitle="No product sales in this period"
            >
              <HorizontalBarChart
                ariaLabel="Top selling products by quantity"
                showRank
                defaultColor={CHART_PALETTE.primary}
                items={topProducts.map((p) => ({
                  id: p.productId,
                  label: p.productName,
                  subLabel: `${p.sku} • ${p.category}`,
                  value: p.quantitySold,
                  displayValue: `${formatCompactQty(p.quantitySold)} units`,
                }))}
              />
            </ChartCard>
          </div>
        </div>
      )}

      {/* Beat-Wise Sales Performance (strictly gated by backend returning financials.byBeat) */}
      {summary?.financials?.byBeat && summary.financials.byBeat.length > 0 && (
        <section
          aria-labelledby="sales-beats-heading"
          className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden"
        >
          <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
            <div>
              <h2
                id="sales-beats-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Beat-Wise Sales Performance
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Sales &amp; dues across active beats ({summary.financials.activeBeatCount ?? 0}{' '}
                active)
              </p>
            </div>
            <Link
              to="/beats"
              className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
            >
              Beat Management
            </Link>
          </div>

          <div className="p-gutter-md border-b border-light-outline-variant">
            <HorizontalBarChart
              ariaLabel="Beat-wise sales performance chart"
              defaultColor={CHART_PALETTE.tertiary}
              items={summary.financials.byBeat.map((b) => ({
                id: b.beatId ?? 'UNASSIGNED',
                label: b.beatName,
                subLabel: `${b.beatCode} • ${b.customerCount} customer(s)`,
                value: b.netSalesPaise,
                displayValue: formatPaiseToINR(b.netSalesPaise),
                secondaryValue: `Due ${formatPaiseToINR(b.outstandingPaise)}`,
              }))}
              onItemClick={(item) => {
                if (item.id !== 'UNASSIGNED') navigate(`/beats/${item.id}`);
                else navigate('/beats');
              }}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[480px]">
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
                    Receivable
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
                    <td className="px-gutter-md py-2 text-right tabular-nums">{b.customerCount}</td>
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

      {/* Recent Sales & Outstanding Customer Balances */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
        {canViewInvoices && (
          <section
            aria-labelledby="sales-recent-sales-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="sales-recent-sales-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Recent Sales
              </h2>
              <Link
                to="/billing/history"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                Sale Invoices
              </Link>
            </div>
            {recentInvoices.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoading ? 'Loading recent sales...' : 'No sales recorded yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[400px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Invoice</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {recentInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-mono text-mono-sm text-light-on-surface">
                            {inv.invoiceNumber}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {formatIsoDate(inv.invoiceDate)}
                          </div>
                        </td>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-body text-body-sm text-light-on-surface truncate max-w-[160px]">
                            {inv.customerName}
                          </div>
                          {inv.beatName && (
                            <div className="font-label text-label-sm text-light-on-surface-variant">
                              {inv.beatName}
                            </div>
                          )}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md">
                          {formatPaiseToINR(inv.grandTotalPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {canViewCustomers && (
          <section
            aria-labelledby="sales-due-customers-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="sales-due-customers-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Outstanding Customer Balances
              </h2>
              <Link
                to="/customers"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                Customers
              </Link>
            </div>
            {dueCustomers.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoading ? 'Loading customers...' : 'All active customers are settled.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[380px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {dueCustomers.map((cust) => (
                      <tr key={cust.id}>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-label text-label-md text-light-on-surface truncate max-w-[160px]">
                            {cust.name}
                          </div>
                          <div className="font-mono text-mono-sm text-light-on-surface-variant">
                            {cust.phone}
                          </div>
                        </td>
                        <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface-variant">
                          {cust.beat?.name ?? 'Unassigned'}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md text-on-warning-container">
                          {formatPaiseToINR(cust.outstandingBalancePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Recent Transactions (combined sales + payment-in) */}
      {(canViewInvoices || canRecordPayments) && (
        <section
          aria-labelledby="sales-recent-txns-heading"
          className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden"
        >
          <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
            <h2
              id="sales-recent-txns-heading"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Recent Transactions
            </h2>
            {canRecordPayments && (
              <Link
                to="/collections"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                Payment-In
              </Link>
            )}
          </div>
          {recentTransactions.length === 0 ? (
            <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
              {isLoading ? 'Loading recent transactions...' : 'No recent transactions yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[460px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Type</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Reference</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Date</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-gutter-md py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full font-label text-label-sm ${
                            tx.kind === 'Sale'
                              ? 'bg-light-primary-tint text-light-on-primary-tint'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {tx.kind}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface">
                        {tx.reference}
                      </td>
                      <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface truncate max-w-[180px]">
                        {tx.partyName}
                      </td>
                      <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                        {formatIsoDate(tx.dateIso)}
                      </td>
                      <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(tx.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Sales Quick Actions */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {canCreateBill && (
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
        {canViewCustomers && (
          <Link
            to="/customers"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              groups
            </span>
            <span className="font-label text-label-lg">Customers</span>
          </Link>
        )}
        {canViewCustomers && (
          <Link
            to="/beats"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              route
            </span>
            <span className="font-label text-label-lg">Beat Management</span>
          </Link>
        )}
        {canRecordPayments && (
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
      </section>
    </div>
  );
}

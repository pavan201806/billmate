import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChartCard } from '../../../components/charts/ChartCard';
import {
  CHART_PALETTE,
  formatCompactINR,
  SERIES_COLORS,
} from '../../../components/charts/chartFormatters';
import { HorizontalBarChart } from '../../../components/charts/HorizontalBarChart';
import { InteractiveBarChart } from '../../../components/charts/InteractiveBarChart';
import { InteractiveDonutChart } from '../../../components/charts/InteractiveDonutChart';
import { InteractiveLineChart } from '../../../components/charts/InteractiveLineChart';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import { invoicesApi } from '../../billing/api/invoicesApi';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { paymentsApi } from '../../payments/api/paymentsApi';
import type { PaymentRecord } from '../../payments/types';
import { DateRangeFilterBar } from '../../reports/components/DateRangeFilterBar';
import type { TrendGranularity } from '../../reports/types';
import { buildTimeBuckets } from '../../reports/utils/dateRangeUtils';
import type { DashboardSummaryDTO } from '../api/dashboardApi';
import { useDashboardAnalytics } from '../hooks/useDashboardAnalytics';

interface AccountantDashboardViewProps {
  summary: DashboardSummaryDTO | null;
  isSummaryLoading: boolean;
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

const PAYMENT_STATUS_BADGE: Record<BillingHistoryInvoice['paymentStatus'], string> = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-error',
};

const GRANULARITY_OPTIONS: readonly { key: TrendGranularity; label: string }[] = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export function AccountantDashboardView({
  summary,
  isSummaryLoading,
}: AccountantDashboardViewProps) {
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewInvoices = hasPermission('billing:view_history');
  const canRecordPayments = hasPermission('payments:record');
  const canViewReports = hasPermission('reports:export');

  const [recentInvoices, setRecentInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRecord[]>([]);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const analytics = useDashboardAnalytics({
    defaultPreset: 'last_7_days',
    includeOutstanding: true,
  });

  const loadAccountantTables = useCallback(async () => {
    setIsLoadingDetails(true);
    setDetailsError(null);
    try {
      const [invRes, payRes] = await Promise.all([
        canViewInvoices
          ? invoicesApi.listInvoices({ limit: 5, sortBy: 'invoiceDate', sortOrder: 'desc' })
          : Promise.resolve(null),
        canRecordPayments ? paymentsApi.listPayments({ limit: 5 }) : Promise.resolve(null),
      ]);
      setRecentInvoices(invRes?.items ?? []);
      setRecentPayments(payRes?.items ?? []);
    } catch (err) {
      setDetailsError(extractApiError(err).message);
    } finally {
      setIsLoadingDetails(false);
    }
  }, [canViewInvoices, canRecordPayments]);

  useEffect(() => {
    void loadAccountantTables();
  }, [loadAccountantTables]);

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
      let returnCreditsPaise = 0;
      let collectedPaise = 0;
      for (const dk of b.dateKeys) {
        const s = salesMap.get(dk);
        if (s) {
          netSalesPaise += s.netSalesPaise;
          returnCreditsPaise += s.returnCreditsPaise;
        }
        const c = colMap.get(dk);
        if (c) collectedPaise += c.amountPaise;
      }
      return {
        label: b.label,
        netSalesPaise,
        returnCreditsPaise,
        collectedPaise,
      };
    });
  }, [
    canViewReports,
    analytics.data.sales,
    analytics.data.collections,
    analytics.resolvedRange.from,
    analytics.resolvedRange.to,
    analytics.granularity,
  ]);

  const outstandingByCustomer = useMemo(() => {
    const map = new Map<string, { name: string; amountPaise: number; count: number }>();
    for (const inv of analytics.data.outstanding?.items ?? []) {
      const prev = map.get(inv.customerName);
      if (prev) {
        prev.amountPaise += inv.effectiveBalanceDuePaise;
        prev.count += 1;
      } else {
        map.set(inv.customerName, {
          name: inv.customerName,
          amountPaise: inv.effectiveBalanceDuePaise,
          count: 1,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.amountPaise - a.amountPaise)
      .slice(0, 8);
  }, [analytics.data.outstanding]);

  const methodSlices = useMemo(
    () =>
      (analytics.data.collections?.byMethod ?? [])
        .filter((m) => m.amountPaise > 0)
        .map((m, i) => ({
          id: m.method,
          label: m.method.replace('_', ' '),
          value: m.amountPaise,
          displayValue: formatCompactINR(m.amountPaise),
          color: SERIES_COLORS[i % SERIES_COLORS.length],
        })),
    [analytics.data.collections],
  );

  const granularityToggle = (
    <div
      role="group"
      aria-label="Accountant chart granularity"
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
    <div
      className="flex flex-col gap-gutter-md lg:gap-gutter-lg"
      data-testid="accountant-dashboard"
    >
      {detailsError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="accountant-dash-error" variant="error">
              {detailsError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadAccountantTables()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Financial KPI Row (strictly gated by backend financials !== null) */}
      {isSummaryLoading && !summary ? (
        <div className="p-gutter-lg rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          Loading accounting summary...
        </div>
      ) : summary?.financials ? (
        <section
          aria-label="Accounting financial metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
        >
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Sales
            </span>
            <span
              data-testid="acc-total-sales"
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
              Total Collections
            </span>
            <span
              data-testid="acc-total-collections"
              className="font-headline text-headline-lg text-on-success-container tabular-nums"
            >
              {formatPaiseToINR(summary.financials.totalCollectedPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Posted payment-in receipts
            </span>
          </article>

          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Outstanding Receivables
            </span>
            <span
              data-testid="acc-outstanding"
              className="font-headline text-headline-lg text-on-warning-container tabular-nums"
            >
              {formatPaiseToINR(summary.financials.totalOutstandingPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Net collectible invoice balance
            </span>
          </article>

          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pending Payments
            </span>
            <span
              data-testid="acc-pending-invoices"
              className="font-headline text-headline-lg text-light-error tabular-nums"
            >
              {summary.financials.pendingInvoiceCount}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Unpaid or partial invoice(s)
            </span>
          </article>
        </section>
      ) : (
        <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant">
          Financial summary metrics require reporting permission.
        </div>
      )}

      {/* Visual Financial Analytics (strictly gated by reports:export) */}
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
              title="Financial Trends (Sales vs Collections)"
              description={`Net invoiced sales vs actual receipts (${analytics.resolvedRange.label})`}
              headingId="accountant-trends-heading"
              legend={[
                { label: 'Net Sales', color: CHART_PALETTE.primary },
                { label: 'Collections', color: CHART_PALETTE.success },
              ]}
              headerRight={granularityToggle}
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={bucketedSeries.every((b) => b.netSalesPaise === 0 && b.collectedPaise === 0)}
              emptyTitle="No sales or collections in this period"
            >
              <InteractiveBarChart
                ariaLabel="Sales versus collections grouped bar chart"
                labels={bucketedSeries.map((b) => b.label)}
                series={[
                  {
                    key: 'sales',
                    label: 'Net Sales',
                    color: CHART_PALETTE.primary,
                    values: bucketedSeries.map((b) => b.netSalesPaise),
                  },
                  {
                    key: 'collections',
                    label: 'Collections',
                    color: CHART_PALETTE.success,
                    values: bucketedSeries.map((b) => b.collectedPaise),
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                onBarClick={() => navigate('/collections')}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-5"
              title="Payment Method Distribution"
              description="Collected amount share by payment mode"
              headingId="acc-method-donut-heading"
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={methodSlices.length === 0}
              emptyTitle="No payment receipts in this period"
            >
              <InteractiveDonutChart
                ariaLabel="Payment method distribution donut chart"
                centerLabel="Collected"
                centerValue={formatCompactINR(analytics.data.collections?.totalCollectedPaise ?? 0)}
                slices={methodSlices}
                onSliceClick={() => navigate('/collections')}
              />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
            <ChartCard
              className="xl:col-span-6"
              title="Collection Trend"
              description="Payment-in receipts over time"
              headingId="acc-col-line-heading"
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={bucketedSeries.every((b) => b.collectedPaise === 0)}
              emptyTitle="No collections in this period"
            >
              <InteractiveLineChart
                ariaLabel="Collection trend line chart"
                labels={bucketedSeries.map((b) => b.label)}
                series={[
                  {
                    key: 'collected',
                    label: 'Collected',
                    color: CHART_PALETTE.success,
                    values: bucketedSeries.map((b) => b.collectedPaise),
                    fillArea: true,
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                height={200}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-6"
              title="Sales Returns & Credit Notes"
              description="Credit adjustments applied against invoices"
              headingId="acc-returns-line-heading"
              isLoading={analytics.isLoading}
              error={analytics.error}
              onRetry={analytics.retry}
              isEmpty={bucketedSeries.every((b) => b.returnCreditsPaise === 0)}
              emptyIcon="assignment_return"
              emptyTitle="No sales returns in this period"
            >
              <InteractiveLineChart
                ariaLabel="Sales returns and credit note trend"
                labels={bucketedSeries.map((b) => b.label)}
                series={[
                  {
                    key: 'returns',
                    label: 'Credit Notes',
                    color: CHART_PALETTE.warning,
                    values: bucketedSeries.map((b) => b.returnCreditsPaise),
                    fillArea: true,
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                height={200}
                onPointClick={() => navigate('/returns')}
              />
            </ChartCard>
          </div>

          <ChartCard
            title="Customer-Wise Outstanding Comparison"
            description="Top unpaid or partial balances requiring follow-up"
            headingId="acc-outstanding-cust-heading"
            isLoading={analytics.isLoading}
            error={analytics.error}
            onRetry={analytics.retry}
            isEmpty={outstandingByCustomer.length === 0}
            emptyIcon="check_circle"
            emptyTitle="All customer receivables settled"
          >
            <HorizontalBarChart
              ariaLabel="Customer-wise outstanding receivables"
              showRank
              defaultColor={CHART_PALETTE.warning}
              items={outstandingByCustomer.map((c) => ({
                id: c.name,
                label: c.name,
                subLabel: `${c.count} unpaid invoice(s)`,
                value: c.amountPaise,
                displayValue: formatPaiseToINR(c.amountPaise),
              }))}
              onItemClick={() => navigate('/collections')}
            />
          </ChartCard>
        </div>
      )}

      {/* Recent Invoices & Recent Collections */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
        {canViewInvoices && (
          <section
            aria-labelledby="acc-recent-invoices-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="acc-recent-invoices-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Recent Invoices
              </h2>
              <Link
                to="/billing/history"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View All
              </Link>
            </div>
            {recentInvoices.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoadingDetails ? 'Loading invoices...' : 'No invoices found yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[420px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Invoice</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Amount
                      </th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Status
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
                        <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface truncate max-w-[160px]">
                          {inv.customerName}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md">
                          {formatPaiseToINR(inv.grandTotalPaise)}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[inv.paymentStatus]}`}
                          >
                            {inv.paymentStatus === 'Pending' ? 'Unpaid' : inv.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {canRecordPayments && (
          <section
            aria-labelledby="acc-recent-collections-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="acc-recent-collections-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Recent Collections
              </h2>
              <Link
                to="/collections"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View Payment-In
              </Link>
            </div>
            {recentPayments.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoadingDetails ? 'Loading collections...' : 'No payment receipts yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[420px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Receipt</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Mode</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Collected
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {recentPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-mono text-mono-sm text-light-on-surface">
                            {pay.receiptReference}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {formatIsoDate(pay.paymentDate)}
                          </div>
                        </td>
                        <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface truncate max-w-[160px]">
                          {pay.customerName}
                        </td>
                        <td className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          {pay.paymentMethod}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md text-on-success-container">
                          {formatPaiseToINR(pay.amountPaise)}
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

      {/* Accountant Quick Actions */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {canViewInvoices && (
          <Link
            to="/billing/history"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              history
            </span>
            <span className="font-label text-label-lg">Sale Invoices</span>
          </Link>
        )}
        {(hasPermission('billing:view_history') || hasPermission('billing:cancel_adjust')) && (
          <Link
            to="/returns"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              assignment_return
            </span>
            <span className="font-label text-label-lg">Sales Return / Credit Note</span>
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
        {canViewReports && (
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
    </div>
  );
}

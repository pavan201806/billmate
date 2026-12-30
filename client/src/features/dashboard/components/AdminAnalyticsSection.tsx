import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChartCard } from '../../../components/charts/ChartCard';
import {
  CHART_PALETTE,
  formatCompactINR,
  formatCompactQty,
  SERIES_COLORS,
} from '../../../components/charts/chartFormatters';
import { HorizontalBarChart } from '../../../components/charts/HorizontalBarChart';
import { InteractiveBarChart } from '../../../components/charts/InteractiveBarChart';
import { InteractiveDonutChart } from '../../../components/charts/InteractiveDonutChart';
import { InteractiveLineChart } from '../../../components/charts/InteractiveLineChart';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { DateRangeFilterBar } from '../../reports/components/DateRangeFilterBar';
import type { TrendGranularity } from '../../reports/types';
import { buildTimeBuckets } from '../../reports/utils/dateRangeUtils';
import { useDashboardAnalytics } from '../hooks/useDashboardAnalytics';

const GRANULARITY_OPTIONS: readonly { key: TrendGranularity; label: string }[] = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export function AdminAnalyticsSection() {
  const navigate = useNavigate();
  const [productMetric, setProductMetric] = useState<'qty' | 'value'>('value');

  const analytics = useDashboardAnalytics({
    defaultPreset: 'last_30_days',
    includeProducts: true,
    includeCustomers: true,
    includeOutstanding: true,
    includeInventory: true,
  });

  const { data, resolvedRange, granularity, isLoading, error, retry } = analytics;

  const bucketedSeries = useMemo(() => {
    const buckets = buildTimeBuckets(resolvedRange.from, resolvedRange.to, granularity);
    const salesByDate = new Map((data.sales?.trend ?? []).map((t) => [t.dateKey, t]));
    const colByDate = new Map((data.collections?.trend ?? []).map((t) => [t.dateKey, t]));

    return buckets.map((b) => {
      let netSalesPaise = 0;
      let returnCreditsPaise = 0;
      let collectedPaise = 0;
      for (const dk of b.dateKeys) {
        const s = salesByDate.get(dk);
        if (s) {
          netSalesPaise += s.netSalesPaise;
          returnCreditsPaise += s.returnCreditsPaise;
        }
        const c = colByDate.get(dk);
        if (c) collectedPaise += c.amountPaise;
      }
      return {
        label: b.label,
        netSalesPaise,
        returnCreditsPaise,
        collectedPaise,
      };
    });
  }, [data.sales, data.collections, resolvedRange.from, resolvedRange.to, granularity]);

  const topProducts = useMemo(() => {
    const items = [...(data.products ?? [])];
    items.sort((a, b) =>
      productMetric === 'qty' ? b.quantitySold - a.quantitySold : b.netSalesPaise - a.netSalesPaise,
    );
    return items.slice(0, 10);
  }, [data.products, productMetric]);

  const beatComparison = useMemo(() => {
    const salesMap = new Map((data.sales?.byBeat ?? []).map((b) => [b.beatId ?? 'UNASSIGNED', b]));
    const colMap = new Map(
      (data.collections?.byBeat ?? []).map((b) => [b.beatId ?? 'UNASSIGNED', b]),
    );
    const keys = new Set([...salesMap.keys(), ...colMap.keys()]);
    const rows = Array.from(keys).map((key) => {
      const s = salesMap.get(key);
      const c = colMap.get(key);
      return {
        key,
        beatId: s?.beatId ?? c?.beatId ?? null,
        beatName: s?.beatName ?? c?.beatName ?? 'Unassigned / Walk-in',
        netSalesPaise: s?.netSalesPaise ?? 0,
        collectedPaise: c?.amountPaise ?? 0,
      };
    });
    return rows
      .sort((a, b) => b.netSalesPaise - a.netSalesPaise || b.collectedPaise - a.collectedPaise)
      .slice(0, 8);
  }, [data.sales, data.collections]);

  const topCustomers = useMemo(
    () =>
      [...(data.customers?.items ?? [])]
        .filter((c) => c.grossSalesPaise > 0)
        .sort((a, b) => b.grossSalesPaise - a.grossSalesPaise)
        .slice(0, 8),
    [data.customers],
  );

  const outstandingByCustomer = useMemo(() => {
    const map = new Map<string, { name: string; amountPaise: number; count: number }>();
    for (const inv of data.outstanding?.items ?? []) {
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
  }, [data.outstanding]);

  const customerActivity = useMemo(() => {
    const items = data.customers?.items ?? [];
    const repeatBuyers = items.filter((c) => c.invoiceCount > 1).length;
    const singleBuyers = items.filter((c) => c.invoiceCount === 1).length;
    return { repeatBuyers, singleBuyers, total: repeatBuyers + singleBuyers };
  }, [data.customers]);

  const lowStockItems = useMemo(
    () =>
      [...(data.inventory?.items ?? [])]
        .filter((p) => p.availableStock === 0 || p.availableStock <= p.lowStockThreshold)
        .sort((a, b) => a.availableStock - b.availableStock)
        .slice(0, 8),
    [data.inventory],
  );

  const healthySkuCount = data.inventory
    ? Math.max(
        0,
        data.inventory.totalActiveSkus -
          data.inventory.lowStockCount -
          data.inventory.outOfStockCount,
      )
    : 0;

  if (!analytics.canViewReports && !analytics.canViewInventory) {
    return null;
  }

  const granularityToggle = (
    <div
      role="group"
      aria-label="Chart time granularity"
      className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5"
    >
      {GRANULARITY_OPTIONS.map((opt) => {
        const active = granularity === opt.key;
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
    <section
      aria-label="Business analytics charts"
      data-testid="admin-analytics-section"
      className="flex flex-col gap-gutter-md lg:gap-gutter-lg"
    >
      <DateRangeFilterBar
        preset={analytics.preset}
        customFrom={analytics.customFrom}
        customTo={analytics.customTo}
        resolvedRange={analytics.resolvedRange}
        onPresetChange={analytics.setPreset}
        onCustomFromChange={analytics.setCustomFrom}
        onCustomToChange={analytics.setCustomTo}
      />

      {analytics.canViewReports && (
        <>
          {/* Row 1: Sales Performance (wide) & Sales vs Collections */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
            <ChartCard
              className="xl:col-span-7"
              title="Sales Performance Trend"
              description={`Net sales & credit notes (${resolvedRange.label})`}
              headingId="admin-sales-trend-heading"
              legend={[
                { label: 'Net Sales', color: CHART_PALETTE.primary },
                { label: 'Return Credits', color: CHART_PALETTE.warning },
              ]}
              headerRight={granularityToggle}
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={bucketedSeries.every(
                (b) => b.netSalesPaise === 0 && b.returnCreditsPaise === 0,
              )}
              emptyTitle="No sales recorded in this range"
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    Period Net Sales:{' '}
                    <strong className="text-light-on-surface">
                      {formatPaiseToINR(data.sales?.summary.netSalesPaise ?? 0)}
                    </strong>
                  </span>
                  <span>
                    Avg Invoice:{' '}
                    <strong className="text-light-on-surface">
                      {formatPaiseToINR(data.sales?.summary.averageInvoicePaise ?? 0)}
                    </strong>
                  </span>
                </div>
              }
            >
              <InteractiveLineChart
                ariaLabel="Sales performance trend line chart"
                labels={bucketedSeries.map((b) => b.label)}
                series={[
                  {
                    key: 'sales',
                    label: 'Net Sales',
                    color: CHART_PALETTE.primary,
                    values: bucketedSeries.map((b) => b.netSalesPaise),
                    fillArea: true,
                  },
                  {
                    key: 'returns',
                    label: 'Return Credits',
                    color: CHART_PALETTE.warning,
                    values: bucketedSeries.map((b) => b.returnCreditsPaise),
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                onPointClick={() => navigate('/reports')}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-5"
              title="Sales vs Collections"
              description="Invoiced sales compared against actual payment-in receipts"
              headingId="admin-sales-vs-col-heading"
              legend={[
                { label: 'Net Sales', color: CHART_PALETTE.primary },
                { label: 'Collected', color: CHART_PALETTE.success },
              ]}
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={bucketedSeries.every((b) => b.netSalesPaise === 0 && b.collectedPaise === 0)}
              emptyTitle="No sales or collections in this range"
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm">
                  <span className="text-light-on-surface-variant tabular-nums">
                    Total Receivable:{' '}
                    <strong className="text-on-warning-container">
                      {formatPaiseToINR(data.outstanding?.totalOutstandingPaise ?? 0)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/collections')}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    Open Payment-In
                  </button>
                </div>
              }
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
                    key: 'collected',
                    label: 'Collected',
                    color: CHART_PALETTE.success,
                    values: bucketedSeries.map((b) => b.collectedPaise),
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                onBarClick={() => navigate('/collections')}
              />
            </ChartCard>
          </div>

          {/* Row 2: Beat-wise Performance & Contribution */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
            <ChartCard
              className="xl:col-span-7"
              title="Beat-Wise Sales vs Collections"
              description="Compare top-performing delivery routes in selected period"
              headingId="admin-beat-comp-heading"
              legend={[
                { label: 'Net Sales', color: CHART_PALETTE.primary },
                { label: 'Collected', color: CHART_PALETTE.success },
              ]}
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={beatComparison.length === 0}
              emptyTitle="No beat activity in this range"
            >
              <InteractiveBarChart
                ariaLabel="Beat-wise sales versus collections chart"
                labels={beatComparison.map((b) => b.beatName)}
                series={[
                  {
                    key: 'sales',
                    label: 'Net Sales',
                    color: CHART_PALETTE.primary,
                    values: beatComparison.map((b) => b.netSalesPaise),
                  },
                  {
                    key: 'collected',
                    label: 'Collected',
                    color: CHART_PALETTE.success,
                    values: beatComparison.map((b) => b.collectedPaise),
                  },
                ]}
                valueFormatter={formatPaiseToINR}
                axisFormatter={formatCompactINR}
                onBarClick={(idx) => {
                  const target = beatComparison[idx];
                  if (target?.beatId) navigate(`/beats/${target.beatId}`);
                  else navigate('/beats');
                }}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-5"
              title="Beat Sales Contribution"
              description="Share of net sales across active beats"
              headingId="admin-beat-share-heading"
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={beatComparison.every((b) => b.netSalesPaise === 0)}
              emptyTitle="No beat sales in this range"
            >
              <InteractiveDonutChart
                ariaLabel="Beat sales contribution donut chart"
                centerLabel="Net Sales"
                centerValue={formatCompactINR(
                  beatComparison.reduce((s, b) => s + b.netSalesPaise, 0),
                )}
                slices={beatComparison
                  .filter((b) => b.netSalesPaise > 0)
                  .slice(0, 6)
                  .map((b, i) => ({
                    id: b.key,
                    label: b.beatName,
                    value: b.netSalesPaise,
                    displayValue: formatCompactINR(b.netSalesPaise),
                    color: SERIES_COLORS[i % SERIES_COLORS.length],
                  }))}
                onSliceClick={(slice) => {
                  if (slice.id !== 'UNASSIGNED') navigate(`/beats/${slice.id}`);
                  else navigate('/beats');
                }}
              />
            </ChartCard>
          </div>

          {/* Row 3: Top 10 Products & Top Customers */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
            <ChartCard
              className="xl:col-span-6"
              title="Top 10 Selling Products"
              description={
                productMetric === 'value'
                  ? 'Ranked by net sales value (₹)'
                  : 'Ranked by net units sold'
              }
              headingId="admin-top-products-heading"
              headerRight={
                <div
                  role="group"
                  aria-label="Product ranking metric"
                  className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={productMetric === 'value'}
                    onClick={() => setProductMetric('value')}
                    className={`px-2 py-1 rounded-sm font-label text-label-sm ${
                      productMetric === 'value'
                        ? 'bg-light-surface text-light-primary shadow-sm'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    By Value
                  </button>
                  <button
                    type="button"
                    aria-pressed={productMetric === 'qty'}
                    onClick={() => setProductMetric('qty')}
                    className={`px-2 py-1 rounded-sm font-label text-label-sm ${
                      productMetric === 'qty'
                        ? 'bg-light-surface text-light-primary shadow-sm'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    By Qty
                  </button>
                </div>
              }
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={topProducts.length === 0}
              emptyTitle="No product sales in this range"
            >
              <HorizontalBarChart
                ariaLabel="Top 10 selling products"
                showRank
                defaultColor={CHART_PALETTE.primary}
                items={topProducts.map((p) => ({
                  id: p.productId,
                  label: p.productName,
                  subLabel: `${p.sku} • ${p.category}`,
                  value: productMetric === 'qty' ? p.quantitySold : p.netSalesPaise,
                  displayValue:
                    productMetric === 'qty'
                      ? `${formatCompactQty(p.quantitySold)} units`
                      : formatPaiseToINR(p.netSalesPaise),
                  secondaryValue:
                    productMetric === 'qty'
                      ? formatPaiseToINR(p.netSalesPaise)
                      : `${formatCompactQty(p.quantitySold)} units`,
                }))}
                onItemClick={() => navigate('/reports')}
              />
            </ChartCard>

            <ChartCard
              className="xl:col-span-6"
              title="Top Customers by Sales"
              description="Highest-value buyers in selected period"
              headingId="admin-top-customers-heading"
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={topCustomers.length === 0}
              emptyTitle="No customer sales in this range"
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant">
                  <span>
                    Repeat Buyers:{' '}
                    <strong className="text-light-on-surface tabular-nums">
                      {customerActivity.repeatBuyers}
                    </strong>
                  </span>
                  <span>
                    Single-Invoice Buyers:{' '}
                    <strong className="text-light-on-surface tabular-nums">
                      {customerActivity.singleBuyers}
                    </strong>
                  </span>
                </div>
              }
            >
              <HorizontalBarChart
                ariaLabel="Top customers by sales"
                showRank
                defaultColor={CHART_PALETTE.tertiary}
                items={topCustomers.map((c, idx) => ({
                  id: `${c.customerId ?? 'walkin'}-${c.beatId ?? 'u'}-${idx}`,
                  label: c.customerName,
                  subLabel: c.beatName ?? 'Unassigned / Walk-in',
                  value: c.grossSalesPaise,
                  displayValue: formatPaiseToINR(c.grossSalesPaise),
                  secondaryValue: `${c.invoiceCount} invoice(s)`,
                }))}
                onItemClick={() => navigate('/customers')}
              />
            </ChartCard>
          </div>
        </>
      )}

      {/* Row 4: Customer Receivables & Inventory Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
        {analytics.canViewReports && (
          <ChartCard
            className="xl:col-span-5"
            title="Highest Outstanding Balances"
            description="Customers with unpaid or partial invoices"
            headingId="admin-outstanding-cust-heading"
            isLoading={isLoading}
            error={error}
            onRetry={retry}
            isEmpty={outstandingByCustomer.length === 0}
            emptyIcon="check_circle"
            emptyTitle="No unpaid invoices"
            emptyDescription="All customer balances are settled."
          >
            <HorizontalBarChart
              ariaLabel="Customers with highest outstanding balances"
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
        )}

        {analytics.canViewInventory && (
          <>
            <ChartCard
              className={analytics.canViewReports ? 'xl:col-span-3' : 'xl:col-span-5'}
              title="Inventory Distribution"
              description="Current stock status across active SKUs"
              headingId="admin-inv-donut-heading"
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={(data.inventory?.totalActiveSkus ?? 0) === 0}
              emptyTitle="No active SKUs"
            >
              <InteractiveDonutChart
                ariaLabel="Current stock distribution"
                centerLabel="Active SKUs"
                centerValue={String(data.inventory?.totalActiveSkus ?? 0)}
                slices={[
                  {
                    id: 'ok',
                    label: 'Healthy',
                    value: healthySkuCount,
                    displayValue: String(healthySkuCount),
                    color: CHART_PALETTE.success,
                  },
                  {
                    id: 'low',
                    label: 'Low Stock',
                    value: data.inventory?.lowStockCount ?? 0,
                    displayValue: String(data.inventory?.lowStockCount ?? 0),
                    color: CHART_PALETTE.warning,
                  },
                  {
                    id: 'out',
                    label: 'Zero Stock',
                    value: data.inventory?.outOfStockCount ?? 0,
                    displayValue: String(data.inventory?.outOfStockCount ?? 0),
                    color: CHART_PALETTE.error,
                  },
                ]}
                onSliceClick={() => navigate('/inventory/products')}
              />
            </ChartCard>

            <ChartCard
              className={analytics.canViewReports ? 'xl:col-span-4' : 'xl:col-span-7'}
              title="Low & Zero Stock Items"
              description="Products needing replenishment"
              headingId="admin-low-stock-heading"
              isLoading={isLoading}
              error={error}
              onRetry={retry}
              isEmpty={lowStockItems.length === 0}
              emptyIcon="check_circle"
              emptyTitle="Inventory is healthy"
              emptyDescription="No products at or below low-stock threshold."
            >
              <HorizontalBarChart
                ariaLabel="Low and zero stock products"
                items={lowStockItems.map((p) => ({
                  id: p.productId,
                  label: p.name,
                  subLabel: `Threshold: ${p.lowStockThreshold} ${p.unit}`,
                  value: Math.max(0, p.availableStock),
                  displayValue: `${formatCompactQty(p.availableStock)} ${p.unit}`,
                  color: p.availableStock === 0 ? CHART_PALETTE.error : CHART_PALETTE.warning,
                  badge: p.availableStock === 0 ? 'Zero' : 'Low',
                }))}
                onItemClick={() => navigate('/inventory/purchases')}
              />
            </ChartCard>
          </>
        )}
      </div>
    </section>
  );
}

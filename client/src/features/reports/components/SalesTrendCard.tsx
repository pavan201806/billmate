import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { SalesAnalytics } from '../types';

interface SalesTrendCardProps {
  sales: SalesAnalytics;
  rangeLabel: string;
}

const formatCompactRupees = (paise: number): string => {
  const rupees = Math.round(paise) / 100;
  if (rupees >= 100_000) {
    return `₹${(rupees / 100_000).toFixed(2)}L`;
  }
  if (rupees >= 1_000) {
    return `₹${(rupees / 1_000).toFixed(rupees >= 10_000 ? 0 : 1)}k`;
  }
  return formatPaiseToINR(paise);
};

const GRANULARITY_TITLE: Record<SalesAnalytics['granularity'], string> = {
  day: 'Daily Sales Trend',
  week: 'Weekly Sales Trend',
  month: 'Monthly Sales Trend',
};

export function SalesTrendCard({ sales, rangeLabel }: SalesTrendCardProps) {
  const maxTotalPaise = sales.trendBuckets.reduce(
    (max, b) => (b.totalSalesPaise > max ? b.totalSalesPaise : max),
    0,
  );
  const hasSalesData = maxTotalPaise > 0;

  return (
    <section
      aria-labelledby="sales-trend-card-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col min-w-0">
          <h2
            id="sales-trend-card-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            {GRANULARITY_TITLE[sales.granularity]}
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Wholesale vs Retail billed by invoice date ({rangeLabel})
          </span>
        </div>

        <div className="flex items-center gap-gutter-md shrink-0">
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            <span
              className="w-2.5 h-2.5 rounded-sm bg-light-primary-container"
              aria-hidden="true"
            />
            Wholesale
          </span>
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-sm bg-info/60" aria-hidden="true" />
            Retail / Walk-in
          </span>
        </div>
      </div>

      {!hasSalesData ? (
        <div className="flex-1 min-h-[180px] rounded bg-light-surface-container-low border border-dashed border-light-outline-variant flex flex-col items-center justify-center p-gutter-lg text-center gap-1">
          <span
            className="material-symbols-outlined text-[28px] text-light-outline"
            aria-hidden="true"
          >
            bar_chart
          </span>
          <p className="font-label text-label-md text-light-on-surface">
            No active sales in this period
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Select a broader date range or include dates with active invoices.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div
            role="img"
            aria-label={`${GRANULARITY_TITLE[sales.granularity]} showing ${sales.trendBuckets.length} period buckets totaling ${formatPaiseToINR(sales.totalSalesPaise)}`}
            className="flex items-end gap-2 sm:gap-gutter-sm h-48 pt-6 border-b border-light-outline-variant pb-gutter-sm min-w-[280px]"
          >
            {sales.trendBuckets.map((bucket) => {
              const barHeightPct =
                bucket.totalSalesPaise > 0
                  ? Math.max(8, Math.round((bucket.totalSalesPaise / maxTotalPaise) * 100))
                  : 0;
              const wholesalePct =
                bucket.totalSalesPaise > 0
                  ? Math.round((bucket.wholesalePaise / bucket.totalSalesPaise) * 100)
                  : 0;
              const retailPct = 100 - wholesalePct;
              const isPeak = bucket.totalSalesPaise === maxTotalPaise;

              return (
                <div
                  key={bucket.key}
                  className="flex-1 min-w-[36px] flex flex-col items-center justify-end gap-1 h-full"
                  title={`${bucket.label}: Total ${formatPaiseToINR(bucket.totalSalesPaise)} (${bucket.invoiceCount} invoice${bucket.invoiceCount === 1 ? '' : 's'})`}
                >
                  <span
                    className={`font-label text-label-sm tabular-nums whitespace-nowrap ${
                      isPeak ? 'text-light-primary font-semibold' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {bucket.totalSalesPaise > 0 ? formatCompactRupees(bucket.totalSalesPaise) : '—'}
                  </span>
                  <div
                    className="w-full max-w-[40px] flex flex-col justify-end rounded-t-sm overflow-hidden bg-light-surface-container"
                    style={{ height: `${barHeightPct}%` }}
                  >
                    {retailPct > 0 && (
                      <div className="bg-info/60 w-full" style={{ height: `${retailPct}%` }} />
                    )}
                    {wholesalePct > 0 && (
                      <div
                        className="bg-light-primary-container w-full"
                        style={{ height: `${wholesalePct}%` }}
                      />
                    )}
                  </div>
                  <span
                    className={`font-label text-label-sm tabular-nums truncate max-w-full ${
                      isPeak ? 'text-light-primary font-semibold' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Wholesale Sales
            </span>
            <span className="font-title text-title-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(sales.wholesaleSalesPaise)}
            </span>
          </div>
          <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm tabular-nums">
            {sales.wholesaleSharePercent.toFixed(1)}%
          </span>
        </div>

        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Retail &amp; Walk-in Sales
            </span>
            <span className="font-title text-title-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(sales.retailSalesPaise)}
            </span>
          </div>
          <span className="px-gutter-sm py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm tabular-nums">
            {sales.retailSharePercent.toFixed(1)}%
          </span>
        </div>
      </div>
    </section>
  );
}

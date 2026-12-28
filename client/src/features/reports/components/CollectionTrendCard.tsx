import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { SalesAnalytics } from '../types';

interface CollectionTrendCardProps {
  sales: SalesAnalytics;
}

const GRANULARITY_SUBTITLE: Record<SalesAnalytics['granularity'], string> = {
  day: 'Daily collections grouped by payment date',
  week: 'Weekly collections grouped by payment date',
  month: 'Monthly collections grouped by payment date',
};

export function CollectionTrendCard({ sales }: CollectionTrendCardProps) {
  const maxCollectedPaise = sales.trendBuckets.reduce(
    (max, b) => (b.collectedPaise > max ? b.collectedPaise : max),
    0,
  );
  const hasCollections = maxCollectedPaise > 0;

  return (
    <section
      aria-labelledby="collection-trend-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col">
          <h2
            id="collection-trend-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Collection Trend
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {GRANULARITY_SUBTITLE[sales.granularity]}
          </span>
        </div>

        <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums whitespace-nowrap">
          {formatPaiseToINR(sales.totalCollectedPaise)} collected
        </span>
      </div>

      {!hasCollections ? (
        <div className="flex-1 min-h-[180px] rounded bg-light-surface-container-low border border-dashed border-light-outline-variant flex flex-col items-center justify-center p-gutter-lg text-center gap-1">
          <span
            className="material-symbols-outlined text-[28px] text-light-outline"
            aria-hidden="true"
          >
            payments
          </span>
          <p className="font-label text-label-md text-light-on-surface">
            No payments collected in this period
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Collections recorded in Payment Collections will appear here by payment date.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div
            role="img"
            aria-label={`Collection trend totaling ${formatPaiseToINR(sales.totalCollectedPaise)}`}
            className="flex items-end gap-2 sm:gap-gutter-sm h-48 pt-6 border-b border-light-outline-variant pb-gutter-sm min-w-[280px]"
          >
            {sales.trendBuckets.map((bucket) => {
              const heightPct =
                bucket.collectedPaise > 0
                  ? Math.max(8, Math.round((bucket.collectedPaise / maxCollectedPaise) * 100))
                  : 0;
              const isPeak = bucket.collectedPaise === maxCollectedPaise;

              return (
                <div
                  key={bucket.key}
                  className="flex-1 min-w-[36px] flex flex-col items-center justify-end gap-1 h-full"
                  title={`${bucket.label}: Collected ${formatPaiseToINR(bucket.collectedPaise)}`}
                >
                  <div
                    className={`w-full max-w-[32px] rounded-t-sm transition-all duration-surface-enter ${
                      isPeak ? 'bg-success' : 'bg-success/75'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`font-label text-label-sm tabular-nums truncate max-w-full ${
                      isPeak
                        ? 'text-on-success-container font-semibold'
                        : 'text-light-on-surface-variant'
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Billed in Period
          </span>
          <span className="font-title text-title-md text-light-on-surface tabular-nums">
            {formatPaiseToINR(sales.totalSalesPaise)}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-warning-container/60 border border-light-outline-variant flex items-center justify-between gap-2">
          <span className="font-label text-label-sm text-on-warning-container">
            Unpaid on Period Bills
          </span>
          <span className="font-title text-title-md text-on-warning-container tabular-nums">
            {formatPaiseToINR(sales.totalOutstandingPaise)}
          </span>
        </div>
      </div>
    </section>
  );
}

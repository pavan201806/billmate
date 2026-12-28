import { useState } from 'react';
import { MOCK_SALES_TREND } from '../data/mockDashboardData';

export function SalesTrendChart() {
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const points = MOCK_SALES_TREND[range];

  return (
    <section
      aria-labelledby="sales-trend-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2
            id="sales-trend-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Daily Sales Trend
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Combined retail &amp; wholesale billing volume (₹)
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Sales trend range"
          className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5"
        >
          {(['7d', '30d'] as const).map((key) => {
            const active = range === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRange(key)}
                className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  active
                    ? 'bg-light-surface text-light-on-surface shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {key === '7d' ? '7 Days' : '30 Days'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pure CSS bar chart matching Stitch layout (no external chart library yet) */}
      <div className="flex items-end justify-between gap-2 sm:gap-gutter-md h-52 pt-6 border-b border-light-outline-variant px-1">
        {points.map((point) => (
          <div
            key={point.label}
            className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0"
          >
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums truncate">
              {point.amountLabel}
            </span>
            <div
              className={`w-full max-w-[44px] rounded-t-sm transition-all duration-surface-enter ${
                point.highlight ? 'bg-light-primary-container' : 'bg-light-primary-container/75'
              }`}
              style={{ height: `${point.heightPct}%` }}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        {points.map((point) => (
          <span
            key={point.label}
            className={`flex-1 text-center font-label text-label-sm truncate ${
              point.highlight ? 'text-light-primary font-semibold' : 'text-light-on-surface-variant'
            }`}
          >
            {point.label}
          </span>
        ))}
      </div>
    </section>
  );
}

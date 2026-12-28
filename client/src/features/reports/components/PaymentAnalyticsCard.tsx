import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { PaymentMethod } from '../../billing/types';
import type { PaymentAnalytics } from '../types';

interface PaymentAnalyticsCardProps {
  payments: PaymentAnalytics;
  totalSalesPaise: number;
}

const METHOD_BAR_COLOR: Record<PaymentMethod, string> = {
  UPI: 'bg-info',
  Cash: 'bg-success',
  Card: 'bg-light-primary-container',
  'Bank Transfer': 'bg-light-secondary',
};

export function PaymentAnalyticsCard({ payments, totalSalesPaise }: PaymentAnalyticsCardProps) {
  return (
    <section
      aria-labelledby="payment-analytics-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col">
          <h2
            id="payment-analytics-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Payment Method Breakdown
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Deduplicated collections recorded by payment date
          </span>
        </div>

        <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums whitespace-nowrap">
          {totalSalesPaise > 0
            ? `${payments.collectionRatioPercent.toFixed(1)}% of sales`
            : 'No sales in period'}
        </span>
      </div>

      {/* 4 Payment Method Progress Bars */}
      <div className="flex flex-col gap-gutter-sm">
        {payments.byMethod.map((entry) => (
          <div key={entry.method} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface">
                {entry.method}{' '}
                <span className="text-light-on-surface-variant font-normal">
                  ({entry.count} {entry.count === 1 ? 'receipt' : 'receipts'})
                </span>
              </span>
              <span
                data-testid={`payment-method-${entry.method.toLowerCase().replace(/\s+/g, '-')}`}
                className="font-title text-title-md text-light-on-surface tabular-nums whitespace-nowrap"
              >
                {formatPaiseToINR(entry.amountPaise)}{' '}
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  ({entry.sharePercent.toFixed(1)}%)
                </span>
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-surface-enter ${METHOD_BAR_COLOR[entry.method]}`}
                style={{ width: `${entry.sharePercent}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Invoice Status Counts */}
      <div className="pt-gutter-sm border-t border-light-outline-variant grid grid-cols-3 gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-success-container/60 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-on-success-container">Paid</span>
          <span
            data-testid="status-paid-count"
            className="font-title text-title-md text-on-success-container tabular-nums"
          >
            {payments.paidCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-warning-container/70 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-on-warning-container">Partial</span>
          <span
            data-testid="status-partial-count"
            className="font-title text-title-md text-on-warning-container tabular-nums"
          >
            {payments.partialCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-light-error-container/60 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-light-on-error-container">Pending</span>
          <span
            data-testid="status-pending-count"
            className="font-title text-title-md text-light-on-error-container tabular-nums"
          >
            {payments.pendingCount}
          </span>
        </div>
      </div>

      <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
        <span className="font-label text-label-sm text-light-on-surface-variant">
          Outstanding Balance (Period Invoices)
        </span>
        <span className="font-title text-title-md text-on-warning-container tabular-nums">
          {formatPaiseToINR(payments.periodOutstandingPaise)}
        </span>
      </div>
    </section>
  );
}

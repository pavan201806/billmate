import { Link } from 'react-router-dom';

export function PaymentOverviewCard() {
  return (
    <section
      aria-labelledby="payment-overview-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md min-w-0"
    >
      <div className="flex items-baseline justify-between gap-gutter-sm">
        <h2
          id="payment-overview-heading"
          className="font-headline text-headline-sm text-light-on-surface"
        >
          Payment Overview
        </h2>
        <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
          142 Bills
        </span>
      </div>

      <div className="flex flex-col gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-2 h-2 rounded-full bg-success shrink-0" aria-hidden="true" />
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-md text-light-on-surface">
                Fully Paid Bills
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                114 invoices settled
              </span>
            </div>
          </div>
          <span className="font-label text-label-lg text-light-on-surface tabular-nums shrink-0">
            ₹1,96,450
          </span>
        </div>

        <div className="p-gutter-sm rounded bg-warning-container/60 border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-2 h-2 rounded-full bg-warning shrink-0" aria-hidden="true" />
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-md text-light-on-surface">
                Partially Paid Bills
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                16 invoices • ₹48,200 due
              </span>
            </div>
          </div>
          <span className="font-label text-label-lg text-on-warning-container tabular-nums shrink-0">
            ₹48,200
          </span>
        </div>

        <div className="p-gutter-sm rounded bg-light-error-container/60 border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-2 h-2 rounded-full bg-light-error shrink-0" aria-hidden="true" />
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-md text-light-on-surface">
                Pending Payments
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                12 credit invoices unpaid
              </span>
            </div>
          </div>
          <span className="font-label text-label-lg text-light-on-error-container tabular-nums shrink-0">
            ₹40,000
          </span>
        </div>
      </div>

      <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
        <span className="font-body text-body-sm text-light-on-surface-variant">
          12 follow-ups due today
        </span>
        <Link
          to="/collections"
          className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
        >
          Record Collection
        </Link>
      </div>
    </section>
  );
}

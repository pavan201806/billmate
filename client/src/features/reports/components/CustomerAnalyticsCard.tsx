import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { CustomerAnalytics } from '../types';

interface CustomerAnalyticsCardProps {
  customers: CustomerAnalytics;
}

export function CustomerAnalyticsCard({ customers }: CustomerAnalyticsCardProps) {
  const topBuyers = customers.topCustomersBySales.slice(0, 4);
  const topDues = customers.outstandingRows.slice(0, 4);

  return (
    <section
      aria-labelledby="customer-analytics-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
        <div className="flex flex-col">
          <h2
            id="customer-analytics-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Customer Analytics
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Directory counts live; sales &amp; dues from period invoice snapshots
          </span>
        </div>
        <span
          data-testid="active-customers-total"
          className="font-label text-label-md text-light-on-surface-variant tabular-nums"
        >
          {customers.totalActiveCustomers} Active
          {customers.inactiveCustomersCount > 0
            ? ` (${customers.inactiveCustomersCount} inactive)`
            : ''}
        </span>
      </div>

      {/* Directory Summary Boxes */}
      <div className="grid grid-cols-3 gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-light-on-surface-variant">Wholesale</span>
          <span
            data-testid="customer-wholesale-count"
            className="font-title text-title-md text-light-on-surface tabular-nums"
          >
            {customers.wholesaleCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-light-on-surface-variant">Retail</span>
          <span
            data-testid="customer-retail-count"
            className="font-title text-title-md text-light-on-surface tabular-nums"
          >
            {customers.retailCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-warning-container/60 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-on-warning-container">With Dues</span>
          <span
            data-testid="customer-dues-count"
            className="font-title text-title-md text-on-warning-container tabular-nums"
          >
            {customers.customersWithDuesCount}
          </span>
        </div>
      </div>

      {/* Two-column lists: Top Buyers & Highest Period Dues */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Top Customers by Sales
          </span>
          {topBuyers.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-1">
              No active invoices in this period.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {topBuyers.map((buyer) => (
                <div
                  key={buyer.customerId}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-body text-body-sm text-light-on-surface truncate">
                      {buyer.customerName}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {buyer.invoiceCount} {buyer.invoiceCount === 1 ? 'bill' : 'bills'}
                    </span>
                  </div>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums shrink-0">
                    {formatPaiseToINR(buyer.totalSalesPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Highest Period Dues
          </span>
          {topDues.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-1">
              No unpaid balances in this period.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {topDues.map((due) => (
                <div
                  key={due.customerId}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-body text-body-sm text-light-on-surface truncate">
                      {due.customerName}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {due.pendingInvoiceCount} unpaid
                    </span>
                  </div>
                  <span className="font-title text-title-md text-on-warning-container tabular-nums shrink-0">
                    {formatPaiseToINR(due.totalOutstandingPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

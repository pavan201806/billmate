import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import type { ReportsSnapshot, ReportTabKey } from '../types';
import { formatShortDate } from '../utils/dateRangeUtils';

interface DetailedReportTabsProps {
  snapshot: ReportsSnapshot;
  activeTab: ReportTabKey;
  onTabChange: (tab: ReportTabKey) => void;
}

const REPORT_TABS: readonly { key: ReportTabKey; label: string }[] = [
  { key: 'sales', label: 'Sales Report' },
  { key: 'collection', label: 'Collection Report' },
  { key: 'outstanding', label: 'Outstanding Report' },
  { key: 'product', label: 'Product Sales Report' },
] as const;

const PAYMENT_STATUS_BADGE: Record<string, string> = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
};

export function DetailedReportTabs({ snapshot, activeTab, onTabChange }: DetailedReportTabsProps) {
  const { activeInvoicesInRange } = snapshot.sales;
  const { paymentsInRange } = snapshot.payments;
  const { outstandingRows } = snapshot.customers;
  const { productSalesRows } = snapshot.inventory;

  return (
    <section
      aria-label="Detailed report tables"
      className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col min-w-0"
    >
      <div className="px-gutter-lg pt-gutter-sm border-b border-light-outline-variant overflow-x-auto">
        <div
          className="flex items-center gap-gutter-lg min-w-max"
          role="tablist"
          aria-label="Report categories"
        >
          {REPORT_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`report-panel-${tab.key}`}
                onClick={() => onTabChange(tab.key)}
                className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  active
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Sales Report */}
      {activeTab === 'sales' && (
        <div id="report-panel-sales" role="tabpanel" aria-label="Sales Report">
          {activeInvoicesInRange.length === 0 ? (
            <EmptyTabState message="No active invoices match the selected date range." />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse" aria-label="Sales Report">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Bill Number
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Customer
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Date
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Sales Type
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Status
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                        Total Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {activeInvoicesInRange.map((inv) => (
                      <tr key={inv.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface">
                          {inv.customerName}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatShortDate(toLocalDateKey(inv.invoiceDate))}
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                              inv.customerType === 'Wholesale'
                                ? 'bg-info-container text-on-info-container'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                            }`}
                          >
                            {inv.customerType}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[inv.paymentStatus]}`}
                          >
                            {inv.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(inv.grandTotalPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-light-outline-variant">
                {activeInvoicesInRange.map((inv) => (
                  <div key={inv.id} className="p-gutter-md flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-primary">
                        {inv.invoiceNumber}
                      </span>
                      <span className="font-title text-title-md text-light-on-surface tabular-nums">
                        {formatPaiseToINR(inv.grandTotalPaise)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-body text-body-sm text-light-on-surface truncate">
                        {inv.customerName}
                      </span>
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[inv.paymentStatus]}`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </div>
                    <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(toLocalDateKey(inv.invoiceDate))} • {inv.customerType}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Collection Report */}
      {activeTab === 'collection' && (
        <div id="report-panel-collection" role="tabpanel" aria-label="Collection Report">
          {paymentsInRange.length === 0 ? (
            <EmptyTabState message="No payments were recorded in the selected date range." />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse" aria-label="Collection Report">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Receipt Number
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Invoice
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Customer
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Payment Method
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Payment Date
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                        Amount Collected
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {paymentsInRange.map((pay) => (
                      <tr key={pay.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {pay.receiptReference}
                        </td>
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {pay.invoiceNumber}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface">
                          {pay.customerName}
                        </td>
                        <td className="py-3 px-gutter-md font-label text-label-md text-light-on-surface whitespace-nowrap">
                          {pay.paymentMethod}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatShortDate(pay.paymentDate)}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-on-success-container text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(pay.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-light-outline-variant">
                {paymentsInRange.map((pay) => (
                  <div key={pay.id} className="p-gutter-md flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-primary">
                        {pay.receiptReference}
                      </span>
                      <span className="font-title text-title-md text-on-success-container tabular-nums">
                        {formatPaiseToINR(pay.amountPaise)}
                      </span>
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface truncate">
                      {pay.customerName}
                    </span>
                    <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {pay.invoiceNumber} • {pay.paymentMethod} • {formatShortDate(pay.paymentDate)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Outstanding Report */}
      {activeTab === 'outstanding' && (
        <div id="report-panel-outstanding" role="tabpanel" aria-label="Outstanding Report">
          {outstandingRows.length === 0 ? (
            <EmptyTabState message="No unpaid balances for invoices dated in this range." />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse" aria-label="Outstanding Report">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Customer
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Pending Bills
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Oldest Pending Bill
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Last Payment
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                        Total Outstanding
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {outstandingRows.map((row) => (
                      <tr key={row.customerId} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md">
                          <div className="flex flex-col">
                            <span className="font-title text-title-md text-light-on-surface">
                              {row.customerName}
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              {row.customerCode}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface tabular-nums">
                          {row.pendingInvoiceCount}
                        </td>
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {row.oldestPendingInvoiceNumber} ({formatShortDate(row.oldestPendingDate)}
                          )
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {row.lastPaymentDate ? formatShortDate(row.lastPaymentDate) : '—'}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-on-warning-container text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(row.totalOutstandingPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-light-outline-variant">
                {outstandingRows.map((row) => (
                  <div key={row.customerId} className="p-gutter-md flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {row.customerName}
                      </span>
                      <span className="font-title text-title-md text-on-warning-container tabular-nums">
                        {formatPaiseToINR(row.totalOutstandingPaise)}
                      </span>
                    </div>
                    <div className="font-mono text-mono-sm text-light-on-surface-variant">
                      {row.oldestPendingInvoiceNumber} • {row.pendingInvoiceCount} unpaid
                    </div>
                    <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      Last payment:{' '}
                      {row.lastPaymentDate ? formatShortDate(row.lastPaymentDate) : '—'}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 4: Product Sales Report */}
      {activeTab === 'product' && (
        <div id="report-panel-product" role="tabpanel" aria-label="Product Sales Report">
          {productSalesRows.length === 0 ? (
            <EmptyTabState message="No product sales recorded in the selected date range." />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table
                  className="w-full text-left border-collapse"
                  aria-label="Product Sales Report"
                >
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Product
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        SKU / Item Code
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                        Category
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                        Quantity Sold
                      </th>
                      <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                        Sales Revenue
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {productSalesRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface">
                          {row.productName}
                        </td>
                        <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {row.sku}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant">
                          {row.category}
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-md text-light-on-surface text-right tabular-nums whitespace-nowrap">
                          {row.quantitySold} {row.unit}
                          {row.quantitySold === 1 ? '' : 's'}
                        </td>
                        <td className="py-3 px-gutter-md font-title text-title-md text-light-on-surface text-right tabular-nums whitespace-nowrap">
                          {formatPaiseToINR(row.revenuePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-light-outline-variant">
                {productSalesRows.map((row) => (
                  <div key={row.productId} className="p-gutter-md flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {row.productName}
                      </span>
                      <span className="font-title text-title-md text-light-on-surface tabular-nums">
                        {formatPaiseToINR(row.revenuePaise)}
                      </span>
                    </div>
                    <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {row.sku} • {row.category} • {row.quantitySold} {row.unit}
                      {row.quantitySold === 1 ? '' : 's'}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function EmptyTabState({ message }: { message: string }) {
  return (
    <div className="p-gutter-xl text-center flex flex-col items-center justify-center gap-1">
      <span className="material-symbols-outlined text-[28px] text-light-outline" aria-hidden="true">
        inbox
      </span>
      <p className="font-label text-label-md text-light-on-surface">{message}</p>
      <p className="font-body text-body-sm text-light-on-surface-variant">
        Try choosing another date preset or widening the custom date range.
      </p>
    </div>
  );
}

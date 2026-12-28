import { useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { useCustomerStore } from '../../customers/store/useCustomerStore';
import { useInvoicePaymentStore } from '../../payments/store/useInvoicePaymentStore';
import { useProductStore } from '../../products/store/useProductStore';
import { ChannelAndProductsCard } from '../components/ChannelAndProductsCard';
import { CollectionTrendCard } from '../components/CollectionTrendCard';
import { CustomerAnalyticsCard } from '../components/CustomerAnalyticsCard';
import { DateRangeFilterBar } from '../components/DateRangeFilterBar';
import { DetailedReportTabs } from '../components/DetailedReportTabs';
import { InventoryAnalyticsCard } from '../components/InventoryAnalyticsCard';
import { PaymentAnalyticsCard } from '../components/PaymentAnalyticsCard';
import { SalesTrendCard } from '../components/SalesTrendCard';
import type { DateRangePreset, ReportTabKey } from '../types';
import { getTodayDateKey, resolveDateRange, toDateKeyFromParts } from '../utils/dateRangeUtils';
import { computeReportsSnapshot } from '../utils/reportCalculations';
import { buildReportCsv, downloadCsvFile } from '../utils/reportCsvExport';

export function ReportsAnalyticsPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canExportReports = hasPermission('reports:export');

  const invoices = useInvoicePaymentStore((s) => s.invoices);
  const payments = useInvoicePaymentStore((s) => s.payments);
  const creditAdjustments = useInvoicePaymentStore((s) => s.creditAdjustments);
  const products = useProductStore((s) => s.products);
  const customers = useCustomerStore((s) => s.customers);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const defaultFrom = useMemo(() => {
    const now = new Date();
    return toDateKeyFromParts(now.getFullYear(), now.getMonth(), 1);
  }, []);

  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customFrom, setCustomFrom] = useState<string>(defaultFrom);
  const [customTo, setCustomTo] = useState<string>(todayKey);
  const [activeTab, setActiveTab] = useState<ReportTabKey>('sales');
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const resolvedRange = useMemo(
    () => resolveDateRange(preset, customFrom, customTo, todayKey),
    [preset, customFrom, customTo, todayKey],
  );

  const snapshot = useMemo(
    () =>
      computeReportsSnapshot(
        invoices,
        payments,
        products,
        customers,
        resolvedRange,
        creditAdjustments,
      ),
    [invoices, payments, products, customers, resolvedRange, creditAdjustments],
  );

  const activeTabRowCount = useMemo(() => {
    switch (activeTab) {
      case 'sales':
        return snapshot.sales.activeInvoicesInRange.length;
      case 'collection':
        return snapshot.payments.paymentsInRange.length;
      case 'outstanding':
        return snapshot.customers.outstandingRows.length;
      case 'product':
        return snapshot.inventory.productSalesRows.length;
    }
  }, [activeTab, snapshot]);

  const handlePresetChange = (next: DateRangePreset) => {
    setPreset(next);
    setExportMessage(null);
  };

  const handleExportCsv = () => {
    const { filename, csvContent, rowCount } = buildReportCsv(snapshot, activeTab);
    if (rowCount === 0) {
      setExportMessage('No rows available to export for the selected range.');
      return;
    }
    downloadCsvFile(filename, csvContent);
    setExportMessage(`Exported ${rowCount} row${rowCount === 1 ? '' : 's'} to ${filename}.`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <PageContainer>
      <PageHeader
        title="Reports & Business Analytics"
        subtitle={`Sales performance, collections, customer contributions, and inventory status${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm print:hidden">
            {canExportReports && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={activeTabRowCount === 0}
                title={
                  activeTabRowCount === 0
                    ? 'No rows in the active report tab for this date range'
                    : 'Download active report tab as CSV'
                }
                className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg transition-colors duration-state-change whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  download
                </span>
                <span>Export CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print Report</span>
            </button>
          </div>
        }
      />

      {/* Explicit preview data notice */}
      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center justify-between gap-gutter-sm flex-wrap"
      >
        <div className="flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
            info
          </span>
          <span className="font-body text-body-sm">
            <strong>Preview analytics:</strong> Metrics are computed live from in-memory BillMate
            stores (mock data). Sales use invoice dates, collections use payment dates, and
            cancelled invoices are excluded.
          </span>
        </div>
        {exportMessage && (
          <span
            role="status"
            data-testid="export-status-message"
            className="font-label text-label-sm text-on-success-container bg-success-container px-gutter-sm py-0.5 rounded-full"
          >
            {exportMessage}
          </span>
        )}
      </div>

      {/* Date Range Filter Bar */}
      <DateRangeFilterBar
        preset={preset}
        customFrom={customFrom}
        customTo={customTo}
        resolvedRange={resolvedRange}
        onPresetChange={handlePresetChange}
        onCustomFromChange={(val) => {
          setCustomFrom(val);
          setExportMessage(null);
        }}
        onCustomToChange={(val) => {
          setCustomTo(val);
          setExportMessage(null);
        }}
      />

      {/* 5 Financial Summary KPI Cards */}
      <section
        aria-label="Financial summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-gutter-md items-stretch"
      >
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Sales
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-on-primary-tint inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                trending_up
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-sales"
            className="font-headline text-headline-md text-light-on-surface tabular-nums"
          >
            {formatPaiseToINR(snapshot.sales.totalSalesPaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Active billed (excl. cancelled)
          </span>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Amount Collected
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                payments
              </span>
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              data-testid="kpi-total-collected"
              className="font-headline text-headline-md text-on-success-container tabular-nums"
            >
              {formatPaiseToINR(snapshot.sales.totalCollectedPaise)}
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {snapshot.payments.paymentsInRange.length}{' '}
            {snapshot.payments.paymentsInRange.length === 1 ? 'receipt' : 'receipts'} by payment
            date
          </span>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Outstanding Balance
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                account_balance_wallet
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-outstanding"
            className="font-headline text-headline-md text-on-warning-container tabular-nums"
          >
            {formatPaiseToINR(snapshot.sales.totalOutstandingPaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Unpaid on period invoices ({snapshot.customers.customersWithDuesCount} customer
            {snapshot.customers.customersWithDuesCount === 1 ? '' : 's'})
          </span>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Invoices
            </span>
            <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                receipt_long
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-invoices"
            className="font-headline text-headline-md text-light-on-surface tabular-nums"
          >
            {snapshot.sales.totalInvoices}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {snapshot.payments.paidCount} Paid •{' '}
            {snapshot.payments.partialCount + snapshot.payments.pendingCount} Due
            {snapshot.sales.cancelledExcludedCount > 0
              ? ` (${snapshot.sales.cancelledExcludedCount} cancelled excl.)`
              : ''}
          </span>
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Average Invoice Value
            </span>
            <span className="w-8 h-8 rounded bg-light-surface-container text-light-on-surface-variant inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                analytics
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-avg-invoice"
            className="font-headline text-headline-md text-light-on-surface tabular-nums"
          >
            {formatPaiseToINR(snapshot.sales.averageInvoiceValuePaise)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Across active billed invoices
          </span>
        </div>
      </section>

      {/* Sales Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <div className="lg:col-span-7 min-w-0">
          <SalesTrendCard sales={snapshot.sales} rangeLabel={resolvedRange.label} />
        </div>
        <div className="lg:col-span-5 min-w-0">
          <ChannelAndProductsCard
            sales={snapshot.sales}
            productSalesRows={snapshot.inventory.productSalesRows}
          />
        </div>
      </div>

      {/* Payment Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        <PaymentAnalyticsCard
          payments={snapshot.payments}
          totalSalesPaise={snapshot.sales.totalSalesPaise}
        />
        <CollectionTrendCard sales={snapshot.sales} />
      </div>

      {/* Customer & Inventory Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        <CustomerAnalyticsCard customers={snapshot.customers} />
        <InventoryAnalyticsCard inventory={snapshot.inventory} />
      </div>

      {/* Detailed Report Tables */}
      <DetailedReportTabs
        snapshot={snapshot}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setExportMessage(null);
        }}
      />
    </PageContainer>
  );
}

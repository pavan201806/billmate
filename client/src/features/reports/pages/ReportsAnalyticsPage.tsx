import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { beatsApi } from '../../beats/api/beatsApi';
import type { BeatOption } from '../../beats/types';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import {
  reportsApi,
  type CollectionsReportDTO,
  type CustomerByBeatDTO,
  type CustomerReportItemDTO,
  type InventoryReportItemDTO,
  type OutstandingByBeatDTO,
  type OutstandingReportItemDTO,
  type ReportExportType,
  type SalesReportDTO,
} from '../api/reportsApi';
import { DateRangeFilterBar } from '../components/DateRangeFilterBar';
import type { DateRangePreset } from '../types';
import { getTodayDateKey, resolveDateRange, toDateKeyFromParts } from '../utils/dateRangeUtils';

export function ReportsAnalyticsPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewFinancials = hasPermission('reports:export');

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const defaultFrom = useMemo(() => {
    const now = new Date();
    return toDateKeyFromParts(now.getFullYear(), now.getMonth(), 1);
  }, []);

  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customFrom, setCustomFrom] = useState(defaultFrom);
  const [customTo, setCustomTo] = useState(todayKey);
  const [activeTab, setActiveTab] = useState<ReportExportType>(
    canViewFinancials ? 'sales' : 'inventory',
  );
  const [beatFilter, setBeatFilter] = useState<string>('');
  const [beatOptions, setBeatOptions] = useState<BeatOption[]>([]);

  const [sales, setSales] = useState<SalesReportDTO | null>(null);
  const [collections, setCollections] = useState<CollectionsReportDTO | null>(null);
  const [outstanding, setOutstanding] = useState<{
    totalOutstandingPaise: number;
    items: OutstandingReportItemDTO[];
    byBeat?: OutstandingByBeatDTO[];
  } | null>(null);
  const [purchases, setPurchases] = useState<{
    totalPurchaseValuePaise: number;
    trend: Array<{ dateKey: string; count: number; totalValuePaise: number }>;
  } | null>(null);
  const [customersReport, setCustomersReport] = useState<CustomerReportItemDTO[]>([]);
  const [customersByBeat, setCustomersByBeat] = useState<CustomerByBeatDTO[]>([]);
  const [productsReport, setProductsReport] = useState<
    Array<{
      productId: string;
      sku: string;
      productName: string;
      category: string;
      quantitySold: number;
      quantityReturned: number;
      grossSalesPaise: number;
      returnCreditsPaise: number;
      netSalesPaise: number;
    }>
  >([]);
  const [inventoryReport, setInventoryReport] = useState<{
    totalActiveSkus: number;
    totalUnitsInStock: number;
    lowStockCount: number;
    outOfStockCount: number;
    items: InventoryReportItemDTO[];
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const resolvedRange = useMemo(
    () => resolveDateRange(preset, customFrom, customTo, todayKey),
    [preset, customFrom, customTo, todayKey],
  );

  useEffect(() => {
    let active = true;
    beatsApi
      .listBeatOptions(true)
      .then((list) => {
        if (active) setBeatOptions(list);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const activeBeatParam = beatFilter || undefined;
    try {
      const invRes = await reportsApi.getInventoryReport();
      setInventoryReport(invRes);

      if (canViewFinancials) {
        const [salesRes, colRes, outRes, purRes, prodRes, custRes] = await Promise.all([
          reportsApi.getSalesReport(resolvedRange.from, resolvedRange.to, 'day', activeBeatParam),
          reportsApi.getCollectionsReport(resolvedRange.from, resolvedRange.to, activeBeatParam),
          reportsApi.getOutstandingReport(activeBeatParam),
          reportsApi.getPurchasesReport(resolvedRange.from, resolvedRange.to),
          reportsApi.getProductsReport(resolvedRange.from, resolvedRange.to),
          reportsApi.getCustomersReport(resolvedRange.from, resolvedRange.to, activeBeatParam),
        ]);
        setSales(salesRes);
        setCollections(colRes);
        setOutstanding(outRes);
        setPurchases(purRes);
        setProductsReport(prodRes.items);
        setCustomersReport(custRes.items);
        setCustomersByBeat(custRes.byBeat ?? []);
      } else {
        setSales(null);
        setCollections(null);
        setOutstanding(null);
        setPurchases(null);
        setProductsReport([]);
        setCustomersReport([]);
        setCustomersByBeat([]);
      }
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, [canViewFinancials, resolvedRange.from, resolvedRange.to, beatFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const isBeatFilterRelevant =
    canViewFinancials &&
    (activeTab === 'sales' ||
      activeTab === 'collections' ||
      activeTab === 'outstanding' ||
      activeTab === 'customers');

  const handleExportCsv = async (overrideType?: ReportExportType) => {
    const exportType = overrideType ?? activeTab;
    try {
      const beatParam =
        exportType === 'sales' ||
        exportType === 'collections' ||
        exportType === 'outstanding' ||
        exportType === 'customers'
          ? beatFilter || undefined
          : undefined;
      const blob = await reportsApi.exportCsv(
        exportType,
        resolvedRange.from,
        resolvedRange.to,
        beatParam,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billmate-${exportType}-${resolvedRange.from}-to-${resolvedRange.to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportMessage(
        `Exported ${exportType} CSV (${resolvedRange.from} to ${resolvedRange.to}).`,
      );
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Reports & Business Analytics"
        subtitle={`Live MongoDB aggregations${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm print:hidden">
            {canViewFinancials && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  download
                </span>
                <span>Export CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print Report</span>
            </button>
          </div>
        }
      />

      {exportMessage && (
        <AlertBanner id="report-export-msg" variant="success">
          {exportMessage}
        </AlertBanner>
      )}

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="reports-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      <DateRangeFilterBar
        preset={preset}
        customFrom={customFrom}
        customTo={customTo}
        resolvedRange={resolvedRange}
        onPresetChange={(p) => {
          setPreset(p);
          setExportMessage(null);
        }}
        onCustomFromChange={(v) => {
          setCustomFrom(v);
          setExportMessage(null);
        }}
        onCustomToChange={(v) => {
          setCustomTo(v);
          setExportMessage(null);
        }}
      />

      {canViewFinancials && sales && collections && (
        <section
          aria-label="Sales and collections summary"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
        >
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Gross Sales
            </span>
            <span className="font-headline text-headline-lg tabular-nums">
              {formatPaiseToINR(sales.summary.grossSalesPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {sales.summary.totalInvoices} active invoice(s)
            </span>
          </article>
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Return Credits
            </span>
            <span className="font-headline text-headline-lg text-light-error tabular-nums">
              {formatPaiseToINR(sales.summary.returnCreditsPaise)}
            </span>
          </article>
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Net Sales
            </span>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums">
              {formatPaiseToINR(sales.summary.netSalesPaise)}
            </span>
          </article>
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Collected / Outgoing Refunds
            </span>
            <span className="font-headline text-headline-md text-on-success-container tabular-nums">
              {formatPaiseToINR(collections.totalCollectedPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Refunds (separate): {formatPaiseToINR(collections.outgoingRefundsPaise)}
            </span>
          </article>
        </section>
      )}

      {/* Beat Filter (only shown on customer/territory-relevant report tabs) */}
      {isBeatFilterRelevant && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-2.5 bg-light-surface border border-light-outline-variant rounded-md shadow-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <label
              htmlFor="reports-beat-filter"
              className="font-label text-label-md text-light-on-surface"
            >
              Filter by Beat:
            </label>
            <select
              id="reports-beat-filter"
              aria-label="Filter report by beat"
              value={beatFilter}
              onChange={(e) => setBeatFilter(e.target.value)}
              className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="">All Beats</option>
              <option value="UNASSIGNED">Unassigned / Walk-in</option>
              {beatOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.beatCode}){b.status === 'Inactive' ? ' — Inactive' : ''}
                </option>
              ))}
            </select>
            {beatFilter && (
              <button
                type="button"
                onClick={() => setBeatFilter('')}
                className="font-label text-label-sm text-light-primary hover:underline"
              >
                Show All Beats
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleExportCsv('beats')}
            className="font-label text-label-sm text-light-primary hover:underline print:hidden"
          >
            Export Beat Summary CSV
          </button>
        </div>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Report views"
        className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md shadow-sm flex items-center gap-gutter-lg overflow-x-auto"
      >
        {canViewFinancials && (
          <>
            {(
              [
                ['sales', 'Sales Trend'],
                ['collections', 'Collections'],
                ['outstanding', 'Total Receivable'],
                ['purchases', 'Purchases'],
                ['products', 'Product Sales'],
                ['customers', 'Customers'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap ${
                  activeTab === key
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant'
                }`}
              >
                {label}
              </button>
            ))}
          </>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inventory'}
          onClick={() => setActiveTab('inventory')}
          className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap ${
            activeTab === 'inventory'
              ? 'border-light-primary text-light-primary'
              : 'border-transparent text-light-on-surface-variant'
          }`}
        >
          Inventory Stock
        </button>
      </div>

      {isLoading ? (
        <div className="p-gutter-lg rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          Loading report data...
        </div>
      ) : activeTab === 'sales' && sales ? (
        <div className="flex flex-col gap-gutter-md">
          <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Date</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Invoices
                  </th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">Gross</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">Returns</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Net Sales
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {sales.trend.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No sales records in selected date range.
                    </td>
                  </tr>
                ) : (
                  sales.trend.map((r) => (
                    <tr key={r.dateKey}>
                      <td className="px-gutter-md py-2 font-mono text-mono-sm">{r.dateKey}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {r.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(r.grossSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums text-light-error">
                        {formatPaiseToINR(r.returnCreditsPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(r.netSalesPaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          {sales.byBeat && sales.byBeat.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Beat-Wise Sales Comparison
              </div>
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Invoices
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">Gross</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Returns
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Net Sales
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {sales.byBeat.map((b) => (
                    <tr key={b.beatId ?? 'UNASSIGNED'}>
                      <td className="px-gutter-md py-2">
                        <span className="font-label text-label-md">{b.beatName}</span>{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          ({b.beatCode})
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {b.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(b.grossSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums text-light-error">
                        {formatPaiseToINR(b.returnCreditsPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(b.netSalesPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {beatFilter && sales.byCustomer && sales.byCustomer.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Customer-Wise Sales in Selected Beat
              </div>
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Invoices
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">Gross</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Net Sales
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {sales.byCustomer.map((c, idx) => (
                    <tr key={c.customerId ?? `walkin-${idx}`}>
                      <td className="px-gutter-md py-2 font-label text-label-md">
                        {c.customerName}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {c.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(c.grossSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(c.netSalesPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      ) : activeTab === 'collections' && collections ? (
        <div className="flex flex-col gap-gutter-md">
          <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[480px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Payment Date</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Receipts
                  </th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Collected
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {collections.trend.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No collections in selected date range.
                    </td>
                  </tr>
                ) : (
                  collections.trend.map((r) => (
                    <tr key={r.dateKey}>
                      <td className="px-gutter-md py-2 font-mono text-mono-sm">{r.dateKey}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">{r.count}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(r.amountPaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          {collections.byBeat && collections.byBeat.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Beat-Wise Collections
              </div>
              <table className="w-full text-left border-collapse min-w-[480px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Receipts
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Collected
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {collections.byBeat.map((b) => (
                    <tr key={b.beatId ?? 'UNASSIGNED'}>
                      <td className="px-gutter-md py-2">
                        <span className="font-label text-label-md">{b.beatName}</span>{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          ({b.beatCode})
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">{b.count}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(b.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {beatFilter && collections.byCustomer && collections.byCustomer.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Customer-Wise Collections in Selected Beat
              </div>
              <table className="w-full text-left border-collapse min-w-[480px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Receipts
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Collected
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {collections.byCustomer.map((c, idx) => (
                    <tr key={c.customerId ?? `walkin-${idx}`}>
                      <td className="px-gutter-md py-2 font-label text-label-md">
                        {c.customerName}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">{c.count}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                        {formatPaiseToINR(c.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      ) : activeTab === 'outstanding' && outstanding ? (
        <div className="flex flex-col gap-gutter-md">
          <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface">
                Unpaid &amp; Partial Invoices
              </span>
              <span className="font-label text-label-md text-on-warning-container tabular-nums">
                Total Receivable: {formatPaiseToINR(outstanding.totalOutstandingPaise)}
              </span>
            </div>
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Invoice #</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Date</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">Total</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">Paid</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Balance Due
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {outstanding.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No unpaid or partial invoices.
                    </td>
                  </tr>
                ) : (
                  outstanding.items.map((r) => (
                    <tr key={r.invoiceId}>
                      <td className="px-gutter-md py-2 font-mono text-mono-sm">
                        {r.invoiceNumber}
                      </td>
                      <td className="px-gutter-md py-2 font-body text-body-sm">{r.customerName}</td>
                      <td className="px-gutter-md py-2 font-body text-body-sm text-light-on-surface-variant">
                        {r.beatName ?? 'Unassigned / Walk-in'}
                      </td>
                      <td className="px-gutter-md py-2 font-mono text-mono-sm">{r.dateKey}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(r.grandTotalPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(r.amountPaidPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md text-light-error">
                        {formatPaiseToINR(r.effectiveBalanceDuePaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          {outstanding.byBeat && outstanding.byBeat.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Beat-Wise Receivables Summary
              </div>
              <table className="w-full text-left border-collapse min-w-[480px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Open Invoices
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Total Receivable
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {outstanding.byBeat.map((b) => (
                    <tr key={b.beatId ?? 'UNASSIGNED'}>
                      <td className="px-gutter-md py-2">
                        <span className="font-label text-label-md">{b.beatName}</span>{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          ({b.beatCode})
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {b.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md text-light-error">
                        {formatPaiseToINR(b.outstandingPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      ) : activeTab === 'purchases' && purchases ? (
        <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
          <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface">Purchase Summary</span>
            <span className="font-label text-label-md text-light-primary tabular-nums">
              Total Purchases: {formatPaiseToINR(purchases.totalPurchaseValuePaise)}
            </span>
          </div>
          <table className="w-full text-left border-collapse min-w-[480px]">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2 font-label text-label-sm">Purchase Date</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">PO Count</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {purchases.trend.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No purchases in selected date range.
                  </td>
                </tr>
              ) : (
                purchases.trend.map((r) => (
                  <tr key={r.dateKey}>
                    <td className="px-gutter-md py-2 font-mono text-mono-sm">{r.dateKey}</td>
                    <td className="px-gutter-md py-2 text-right tabular-nums">{r.count}</td>
                    <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                      {formatPaiseToINR(r.totalValuePaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      ) : activeTab === 'customers' ? (
        <div className="flex flex-col gap-gutter-md">
          <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Invoices
                  </th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Gross Sales
                  </th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Total Receivable
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {customersReport.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No customer billing activity in selected date range.
                    </td>
                  </tr>
                ) : (
                  customersReport.map((c, idx) => (
                    <tr key={`${c.customerId ?? 'walkin'}-${c.beatId ?? 'UNASSIGNED'}-${idx}`}>
                      <td className="px-gutter-md py-2 font-label text-label-md">
                        {c.customerName}
                      </td>
                      <td className="px-gutter-md py-2 font-body text-body-sm text-light-on-surface-variant">
                        {c.beatName ?? 'Unassigned / Walk-in'}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {c.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(c.grossSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md text-light-error">
                        {formatPaiseToINR(c.outstandingPaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          {customersByBeat.length > 0 && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
              <div className="px-gutter-md py-2.5 border-b border-light-outline-variant font-label text-label-md">
                Customer Distribution by Beat
              </div>
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2 font-label text-label-sm">Beat</th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Customers
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Invoices
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Gross Sales
                    </th>
                    <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                      Total Receivable
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {customersByBeat.map((b) => (
                    <tr key={b.beatId ?? 'UNASSIGNED'}>
                      <td className="px-gutter-md py-2">
                        <span className="font-label text-label-md">{b.beatName}</span>{' '}
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          ({b.beatCode})
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {b.customerCount} ({b.activeCustomerCount} active)
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {b.invoiceCount}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {formatPaiseToINR(b.grossSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md text-light-error">
                        {formatPaiseToINR(b.outstandingPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      ) : activeTab === 'products' ? (
        <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2 font-label text-label-sm">Product</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Sold</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Returned</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Gross</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Credits</th>
                <th className="px-gutter-md py-2 font-label text-label-sm text-right">Net Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {productsReport.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No product sales in selected date range.
                  </td>
                </tr>
              ) : (
                productsReport.map((p) => (
                  <tr key={p.productId}>
                    <td className="px-gutter-md py-2">
                      <span className="font-label text-label-md block">{p.productName}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {p.sku} • {p.category}
                      </span>
                    </td>
                    <td className="px-gutter-md py-2 text-right tabular-nums">{p.quantitySold}</td>
                    <td className="px-gutter-md py-2 text-right tabular-nums">
                      {p.quantityReturned}
                    </td>
                    <td className="px-gutter-md py-2 text-right tabular-nums">
                      {formatPaiseToINR(p.grossSalesPaise)}
                    </td>
                    <td className="px-gutter-md py-2 text-right tabular-nums text-light-error">
                      {formatPaiseToINR(p.returnCreditsPaise)}
                    </td>
                    <td className="px-gutter-md py-2 text-right tabular-nums font-label text-label-md">
                      {formatPaiseToINR(p.netSalesPaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      ) : (
        inventoryReport && (
          <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Product</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Category</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">Stock</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                    Threshold
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {inventoryReport.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No active inventory products found.
                    </td>
                  </tr>
                ) : (
                  inventoryReport.items.map((item) => (
                    <tr key={item.productId}>
                      <td className="px-gutter-md py-2">
                        <span className="font-label text-label-md block">{item.name}</span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {item.sku}
                        </span>
                      </td>
                      <td className="px-gutter-md py-2 font-body text-body-sm">{item.category}</td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {item.availableStock} {item.unit}
                      </td>
                      <td className="px-gutter-md py-2 text-right tabular-nums">
                        {item.lowStockThreshold}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )
      )}
    </PageContainer>
  );
}

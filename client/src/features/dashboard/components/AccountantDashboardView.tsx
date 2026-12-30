import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import type { BillingHistoryInvoice } from '../../billing-history/types';
import { invoicesApi } from '../../billing/api/invoicesApi';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { paymentsApi } from '../../payments/api/paymentsApi';
import type { PaymentRecord } from '../../payments/types';
import {
  reportsApi,
  type CollectionsReportDTO,
  type SalesReportDTO,
} from '../../reports/api/reportsApi';
import {
  addDaysToDateKey,
  formatDayMonth,
  getTodayDateKey,
} from '../../reports/utils/dateRangeUtils';
import type { DashboardSummaryDTO } from '../api/dashboardApi';

interface AccountantDashboardViewProps {
  summary: DashboardSummaryDTO | null;
  isSummaryLoading: boolean;
}

const formatCompactRupees = (paise: number): string => {
  const rupees = Math.round(paise) / 100;
  if (rupees >= 100_000) return `₹${(rupees / 100_000).toFixed(1)}L`;
  if (rupees >= 1_000) return `₹${(rupees / 1_000).toFixed(rupees >= 10_000 ? 0 : 1)}k`;
  return formatPaiseToINR(paise);
};

const formatIsoDate = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

const PAYMENT_STATUS_BADGE: Record<BillingHistoryInvoice['paymentStatus'], string> = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-error',
};

export function AccountantDashboardView({
  summary,
  isSummaryLoading,
}: AccountantDashboardViewProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewInvoices = hasPermission('billing:view_history');
  const canRecordPayments = hasPermission('payments:record');
  const canViewReports = hasPermission('reports:export');

  const [recentInvoices, setRecentInvoices] = useState<BillingHistoryInvoice[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRecord[]>([]);
  const [salesTrend, setSalesTrend] = useState<SalesReportDTO | null>(null);
  const [collectionsTrend, setCollectionsTrend] = useState<CollectionsReportDTO | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const loadAccountantData = useCallback(async () => {
    setIsLoadingDetails(true);
    setDetailsError(null);
    const todayKey = getTodayDateKey();
    const fromKey = addDaysToDateKey(todayKey, -6);

    try {
      const [invRes, payRes, salesRes, colRes] = await Promise.all([
        canViewInvoices
          ? invoicesApi.listInvoices({ limit: 5, sortBy: 'invoiceDate', sortOrder: 'desc' })
          : Promise.resolve(null),
        canRecordPayments ? paymentsApi.listPayments({ limit: 5 }) : Promise.resolve(null),
        canViewReports
          ? reportsApi.getSalesReport(fromKey, todayKey, 'day')
          : Promise.resolve(null),
        canViewReports ? reportsApi.getCollectionsReport(fromKey, todayKey) : Promise.resolve(null),
      ]);

      setRecentInvoices(invRes?.items ?? []);
      setRecentPayments(payRes?.items ?? []);
      setSalesTrend(salesRes);
      setCollectionsTrend(colRes);
    } catch (err) {
      setDetailsError(extractApiError(err).message);
    } finally {
      setIsLoadingDetails(false);
    }
  }, [canViewInvoices, canRecordPayments, canViewReports]);

  useEffect(() => {
    void loadAccountantData();
  }, [loadAccountantData]);

  const trendPoints = useMemo(() => {
    if (!canViewReports || (!salesTrend && !collectionsTrend)) return [];
    const todayKey = getTodayDateKey();
    const salesMap = new Map((salesTrend?.trend ?? []).map((t) => [t.dateKey, t.netSalesPaise]));
    const colMap = new Map((collectionsTrend?.trend ?? []).map((t) => [t.dateKey, t.amountPaise]));
    const points: Array<{
      dateKey: string;
      label: string;
      salesPaise: number;
      collectedPaise: number;
    }> = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const key = addDaysToDateKey(todayKey, offset);
      points.push({
        dateKey: key,
        label: formatDayMonth(key),
        salesPaise: salesMap.get(key) ?? 0,
        collectedPaise: colMap.get(key) ?? 0,
      });
    }
    return points;
  }, [canViewReports, salesTrend, collectionsTrend]);

  const maxTrendPaise = trendPoints.reduce(
    (max, p) => Math.max(max, p.salesPaise, p.collectedPaise),
    0,
  );

  return (
    <div
      className="flex flex-col gap-gutter-md lg:gap-gutter-lg"
      data-testid="accountant-dashboard"
    >
      {detailsError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="accountant-dash-error" variant="error">
              {detailsError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadAccountantData()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Financial KPI Row (strictly gated by backend financials !== null) */}
      {isSummaryLoading && !summary ? (
        <div className="p-gutter-lg rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          Loading accounting summary...
        </div>
      ) : summary?.financials ? (
        <section
          aria-label="Accounting financial metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
        >
          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Sales
            </span>
            <span
              data-testid="acc-total-sales"
              className="font-headline text-headline-lg text-light-on-surface tabular-nums"
            >
              {formatPaiseToINR(summary.financials.netSalesPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Gross {formatPaiseToINR(summary.financials.grossSalesPaise)} • Returns{' '}
              {formatPaiseToINR(summary.financials.returnCreditsPaise)}
            </span>
          </article>

          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Collections
            </span>
            <span
              data-testid="acc-total-collections"
              className="font-headline text-headline-lg text-on-success-container tabular-nums"
            >
              {formatPaiseToINR(summary.financials.totalCollectedPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Posted payment-in receipts
            </span>
          </article>

          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Outstanding Receivables
            </span>
            <span
              data-testid="acc-outstanding"
              className="font-headline text-headline-lg text-on-warning-container tabular-nums"
            >
              {formatPaiseToINR(summary.financials.totalOutstandingPaise)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Net collectible invoice balance
            </span>
          </article>

          <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pending Payments
            </span>
            <span
              data-testid="acc-pending-invoices"
              className="font-headline text-headline-lg text-light-error tabular-nums"
            >
              {summary.financials.pendingInvoiceCount}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Unpaid or partial invoice(s)
            </span>
          </article>
        </section>
      ) : (
        <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant">
          Financial summary metrics require reporting permission.
        </div>
      )}

      {/* 7-Day Financial Trends (strictly gated by reports:export) */}
      {canViewReports && (
        <section
          aria-labelledby="accountant-trends-heading"
          className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2
                id="accountant-trends-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Financial Trends (Last 7 Days)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Daily net sales vs payment collections
              </p>
            </div>
            <div className="flex items-center gap-gutter-md shrink-0">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                <span
                  className="w-2.5 h-2.5 rounded-sm bg-light-primary-container"
                  aria-hidden="true"
                />
                Net Sales
              </span>
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-sm bg-success" aria-hidden="true" />
                Collections
              </span>
            </div>
          </div>

          {isLoadingDetails && trendPoints.length === 0 ? (
            <div className="h-44 flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              Loading trend data...
            </div>
          ) : maxTrendPaise === 0 ? (
            <div className="min-h-[140px] rounded bg-light-surface-container-low border border-dashed border-light-outline-variant flex flex-col items-center justify-center p-gutter-md text-center gap-1">
              <span
                className="material-symbols-outlined text-[24px] text-light-outline"
                aria-hidden="true"
              >
                trending_up
              </span>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No sales or collections recorded in the last 7 days.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div
                role="img"
                aria-label="Last 7 days comparison of net sales and payment collections"
                className="flex items-end gap-3 h-44 pt-6 border-b border-light-outline-variant pb-2 min-w-[360px]"
              >
                {trendPoints.map((pt) => {
                  const salesPct =
                    pt.salesPaise > 0
                      ? Math.max(6, Math.round((pt.salesPaise / maxTrendPaise) * 100))
                      : 0;
                  const colPct =
                    pt.collectedPaise > 0
                      ? Math.max(6, Math.round((pt.collectedPaise / maxTrendPaise) * 100))
                      : 0;
                  return (
                    <div
                      key={pt.dateKey}
                      className="flex-1 min-w-[44px] flex flex-col items-center justify-end gap-1 h-full"
                      title={`${pt.label}: Sales ${formatPaiseToINR(pt.salesPaise)} • Collected ${formatPaiseToINR(pt.collectedPaise)}`}
                    >
                      <span className="font-label text-[11px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {pt.salesPaise > 0 ? formatCompactRupees(pt.salesPaise) : '—'}
                      </span>
                      <div className="flex items-end justify-center gap-1 w-full flex-1">
                        <div
                          className="w-3 sm:w-4 rounded-t-sm bg-light-primary-container"
                          style={{ height: `${salesPct}%` }}
                        />
                        <div
                          className="w-3 sm:w-4 rounded-t-sm bg-success"
                          style={{ height: `${colPct}%` }}
                        />
                      </div>
                      <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Recent Invoices & Recent Collections */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
        {canViewInvoices && (
          <section
            aria-labelledby="acc-recent-invoices-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="acc-recent-invoices-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Recent Invoices
              </h2>
              <Link
                to="/billing/history"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View All
              </Link>
            </div>
            {recentInvoices.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoadingDetails ? 'Loading invoices...' : 'No invoices found yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[420px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Invoice</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Amount
                      </th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {recentInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-mono text-mono-sm text-light-on-surface">
                            {inv.invoiceNumber}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {formatIsoDate(inv.invoiceDate)}
                          </div>
                        </td>
                        <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface truncate max-w-[160px]">
                          {inv.customerName}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md">
                          {formatPaiseToINR(inv.grandTotalPaise)}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full font-label text-label-sm ${PAYMENT_STATUS_BADGE[inv.paymentStatus]}`}
                          >
                            {inv.paymentStatus === 'Pending' ? 'Unpaid' : inv.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {canRecordPayments && (
          <section
            aria-labelledby="acc-recent-collections-heading"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-gutter-md py-3 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <h2
                id="acc-recent-collections-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Recent Collections
              </h2>
              <Link
                to="/collections"
                className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
              >
                View Payment-In
              </Link>
            </div>
            {recentPayments.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
                {isLoadingDetails ? 'Loading collections...' : 'No payment receipts yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[420px]">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Receipt</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm">Mode</th>
                      <th className="px-gutter-md py-2 font-label text-label-sm text-right">
                        Collected
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {recentPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="px-gutter-md py-2.5">
                          <div className="font-mono text-mono-sm text-light-on-surface">
                            {pay.receiptReference}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {formatIsoDate(pay.paymentDate)}
                          </div>
                        </td>
                        <td className="px-gutter-md py-2.5 font-body text-body-sm text-light-on-surface truncate max-w-[160px]">
                          {pay.customerName}
                        </td>
                        <td className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          {pay.paymentMethod}
                        </td>
                        <td className="px-gutter-md py-2.5 text-right tabular-nums font-label text-label-md text-on-success-container">
                          {formatPaiseToINR(pay.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Accountant Quick Actions */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {canViewInvoices && (
          <Link
            to="/billing/history"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              history
            </span>
            <span className="font-label text-label-lg">Sale Invoices</span>
          </Link>
        )}
        {(hasPermission('billing:view_history') || hasPermission('billing:cancel_adjust')) && (
          <Link
            to="/returns"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              assignment_return
            </span>
            <span className="font-label text-label-lg">Sales Return / Credit Note</span>
          </Link>
        )}
        {canRecordPayments && (
          <Link
            to="/collections"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              account_balance_wallet
            </span>
            <span className="font-label text-label-lg">Payment-In</span>
          </Link>
        )}
        {canViewReports && (
          <Link
            to="/reports"
            className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface hover:border-light-primary flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
              bar_chart
            </span>
            <span className="font-label text-label-lg">Reports &amp; Analytics</span>
          </Link>
        )}
      </section>
    </div>
  );
}

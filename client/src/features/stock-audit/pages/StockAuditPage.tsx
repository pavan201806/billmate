import { useCallback, useEffect, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import { stockAuditsApi } from '../api/stockAuditsApi';
import { AuditDetailModal } from '../components/AuditDetailModal';
import { AuditEditorModal } from '../components/AuditEditorModal';
import { AuditReviewModal } from '../components/AuditReviewModal';
import type {
  AuditDashboardSummary,
  StockAdjustmentRecord,
  StockAuditRecord,
  StockAuditStatus,
} from '../types';
import { summarizeAuditLines } from '../utils/stockAuditCalculations';

const AUDIT_STATUS_BADGE: Record<StockAuditStatus, string> = {
  Draft: 'bg-warning-container text-on-warning-container',
  Completed: 'bg-success-container text-on-success-container',
  Cancelled: 'bg-light-error-container text-light-on-error-container',
};

export function StockAuditPage() {
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canCreateOrEdit = hasPermission('inventory:update_stock');
  const canApplyAdjustments = hasPermission('inventory:approve_writeoff');

  const [audits, setAudits] = useState<StockAuditRecord[]>([]);
  const [adjustmentHistory, setAdjustmentHistory] = useState<StockAdjustmentRecord[]>([]);
  const [summary, setSummary] = useState<AuditDashboardSummary>({
    totalAudits: 0,
    draftCount: 0,
    completedCount: 0,
    totalDiscrepancyProducts: 0,
  });
  const [totalPages, setTotalPages] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | StockAuditStatus>('All');
  const [pageSize, setPageSize] = useState(5);
  const [currentPage, setCurrentPage] = useState(1);

  const [editorState, setEditorState] = useState<{
    mode: 'create' | 'edit';
    audit?: StockAuditRecord;
  } | null>(null);
  const [reviewingAudit, setReviewingAudit] = useState<StockAuditRecord | null>(null);
  const [viewingAudit, setViewingAudit] = useState<StockAuditRecord | null>(null);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [audRes, adjRes] = await Promise.all([
        stockAuditsApi.listAudits({
          page: currentPage,
          limit: pageSize,
          search: searchQuery.trim() || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          status: statusFilter === 'All' ? undefined : statusFilter,
        }),
        stockAuditsApi.listAdjustments({ page: 1, limit: 50 }),
      ]);
      setAudits(audRes.items);
      setSummary(audRes.summary);
      setTotalPages(audRes.pagination.totalPages);
      setAdjustmentHistory(adjRes.items);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  }, [currentPage, pageSize, searchQuery, fromDate, toDate, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, reloadToken]);

  const filteredAudits = audits;
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAudits = audits;

  const hasActiveFilters =
    searchQuery.trim() !== '' || fromDate !== '' || toDate !== '' || statusFilter !== 'All';

  const handleClearFilters = () => {
    setSearchQuery('');
    setFromDate('');
    setToDate('');
    setStatusFilter('All');
    setCurrentPage(1);
  };

  const handleCancelAudit = async (audit: StockAuditRecord) => {
    try {
      await stockAuditsApi.cancelAudit(audit.id);
      setFeedback({
        variant: 'success',
        text: `Cancelled ${audit.auditReference}. Cancelled audits cannot apply stock adjustments.`,
      });
      setReloadToken((n) => n + 1);
    } catch (err) {
      setFeedback({ variant: 'error', text: extractApiError(err).message });
    }
  };

  const actorName = user?.fullName ?? 'Staff Member';

  return (
    <PageContainer>
      <PageHeader
        title="Physical Stock Audit"
        subtitle={`Count physical stock, compare against system inventory, and apply approved adjustments${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          canCreateOrEdit && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setEditorState({ mode: 'create' });
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                fact_check
              </span>
              <span>Start New Audit</span>
            </button>
          )
        }
      />

      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Live inventory reconciliation:</strong> Draft audits never alter stock. Finalized
          adjustments validate live stock snapshots atomically and append{' '}
          <code>AUDIT_ADJUSTMENT</code> movements.
        </span>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="audit-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {feedback && (
        <AlertBanner id="audit-feedback" variant={feedback.variant}>
          {feedback.text}
        </AlertBanner>
      )}

      {/* Summary KPI Cards */}
      <section
        aria-label="Stock audit summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Audits
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                fact_check
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-audits"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.totalAudits}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            All physical stock audits
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Draft Audits
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                edit_note
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-draft-audits"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.draftCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Pending counts or review
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Completed Audits
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                verified
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-completed-audits"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {summary.completedCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Finalized and immutable
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Products with Discrepancies
            </span>
            <span className="w-8 h-8 rounded bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                difference
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-discrepancy-products"
            className="font-headline text-headline-lg text-light-on-error-container tabular-nums"
          >
            {summary.totalDiscrepancyProducts}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Across completed audits
          </span>
        </article>
      </section>

      {/* Audit History Table */}
      <section
        aria-label="Audit history"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
      >
        <div className="p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Audit History
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Search by audit reference or title, filter by date or status.
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              {filteredAudits.length} record{filteredAudits.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
            <div className="md:col-span-5 relative">
              <label htmlFor="audit-search" className="sr-only">
                Search audits by reference or title
              </label>
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="audit-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search audit reference or title..."
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="audit-from-date"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                From Date
              </label>
              <input
                id="audit-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="audit-to-date"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                To Date
              </label>
              <input
                id="audit-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="audit-status-filter"
                className="block font-label text-label-sm text-light-on-surface-variant mb-0.5"
              >
                Audit Status
              </label>
              <select
                id="audit-status-filter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'All' | StockAuditStatus);
                  setCurrentPage(1);
                }}
                className="w-full px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm"
              >
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div>
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-gutter-md py-1.5 rounded bg-light-surface border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {paginatedAudits.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-1">
            <span
              className="material-symbols-outlined text-[28px] text-light-outline"
              aria-hidden="true"
            >
              fact_check
            </span>
            <p className="font-label text-label-md text-light-on-surface">
              No stock audits match your filters
            </p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse" aria-label="Audit History">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Audit Ref
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                      Audit Date
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-center">
                      Counted
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-center">
                      Discrepancies
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                      Shortage
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right">
                      Excess
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant">
                      Status
                    </th>
                    <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedAudits.map((audit) => {
                    const lineSummary = summarizeAuditLines(audit.items);
                    const isDraft = audit.status === 'Draft';
                    return (
                      <tr key={audit.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3 px-gutter-md">
                          <div className="flex flex-col">
                            <span className="font-mono text-mono-sm text-light-primary">
                              {audit.auditReference}
                            </span>
                            {audit.title && (
                              <span className="font-body text-body-sm text-light-on-surface-variant truncate max-w-[200px]">
                                {audit.title}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatShortDate(audit.auditDate)}
                        </td>
                        <td className="py-3 px-gutter-md text-center tabular-nums font-body text-body-sm">
                          {lineSummary.countedCount} / {lineSummary.totalSelected}
                        </td>
                        <td className="py-3 px-gutter-md text-center tabular-nums font-body text-body-sm">
                          {lineSummary.discrepancyCount}
                        </td>
                        <td className="py-3 px-gutter-md text-right tabular-nums font-label text-label-md text-light-error">
                          {lineSummary.totalShortageQty > 0
                            ? `−${lineSummary.totalShortageQty}`
                            : '0'}
                        </td>
                        <td className="py-3 px-gutter-md text-right tabular-nums font-label text-label-md text-on-warning-container">
                          {lineSummary.totalExcessQty > 0 ? `+${lineSummary.totalExcessQty}` : '0'}
                        </td>
                        <td className="py-3 px-gutter-md">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${AUDIT_STATUS_BADGE[audit.status]}`}
                          >
                            {audit.status}
                          </span>
                        </td>
                        <td className="py-3 px-gutter-md text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => setViewingAudit(audit)}
                              aria-label={`View ${audit.auditReference}`}
                              className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface hover:underline"
                            >
                              View
                            </button>
                            {isDraft && canCreateOrEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditorState({ mode: 'edit', audit })}
                                  aria-label={`Edit ${audit.auditReference}`}
                                  className="font-label text-label-md text-light-primary hover:underline"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReviewingAudit(audit)}
                                  aria-label={`Review ${audit.auditReference}`}
                                  className="font-label text-label-md text-on-success-container hover:underline"
                                >
                                  Review
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelAudit(audit)}
                                  aria-label={`Cancel ${audit.auditReference}`}
                                  className="font-label text-label-md text-light-error hover:underline"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {paginatedAudits.map((audit) => {
                const lineSummary = summarizeAuditLines(audit.items);
                const isDraft = audit.status === 'Draft';
                return (
                  <div key={audit.id} className="p-gutter-md flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col min-w-0">
                        <span className="font-mono text-mono-sm text-light-primary">
                          {audit.auditReference}
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface truncate">
                          {audit.title ?? 'Physical Stock Audit'}
                        </span>
                      </div>
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0 ${AUDIT_STATUS_BADGE[audit.status]}`}
                      >
                        {audit.status}
                      </span>
                    </div>
                    <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(audit.auditDate)} • Counted {lineSummary.countedCount}/
                      {lineSummary.totalSelected} • Shortage −{lineSummary.totalShortageQty} •
                      Excess +{lineSummary.totalExcessQty}
                    </div>
                    <div className="flex items-center justify-end gap-gutter-md pt-1 border-t border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setViewingAudit(audit)}
                        className="font-label text-label-md text-light-on-surface-variant"
                      >
                        View
                      </button>
                      {isDraft && canCreateOrEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditorState({ mode: 'edit', audit })}
                            className="font-label text-label-md text-light-primary"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewingAudit(audit)}
                            className="font-label text-label-md text-on-success-container"
                          >
                            Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelAudit(audit)}
                            className="font-label text-label-md text-light-error"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="audit-page-size"
                  className="font-label text-label-sm text-light-on-surface-variant"
                >
                  Rows per page:
                </label>
                <select
                  id="audit-page-size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                </select>
              </div>
              <div className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Immutable Adjustment History */}
      <section
        aria-label="Applied adjustment history"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
      >
        <div className="p-gutter-lg border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Stock Adjustment History
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Immutable snapshot log of approved stock corrections.
            </p>
          </div>
          <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
            {adjustmentHistory.length} adjustment{adjustmentHistory.length === 1 ? '' : 's'}
          </span>
        </div>

        {adjustmentHistory.length === 0 ? (
          <p className="p-gutter-lg font-body text-body-sm text-light-on-surface-variant text-center">
            No stock adjustments have been applied yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" aria-label="Adjustment History">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Audit Ref
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Product Snapshot
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant text-right">
                    Before
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant text-right">
                    Counted
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant text-right">
                    Adjustment
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant text-right">
                    After
                  </th>
                  <th className="py-2.5 px-gutter-md font-label text-label-sm text-light-on-surface-variant">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {adjustmentHistory.map((adj) => (
                  <tr key={adj.id} className="hover:bg-light-surface-container-low">
                    <td className="py-2.5 px-gutter-md font-mono text-mono-sm text-light-primary whitespace-nowrap">
                      {adj.auditReference}
                    </td>
                    <td className="py-2.5 px-gutter-md">
                      <span className="font-label text-label-md block">{adj.productName}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {adj.sku} • {adj.unit}
                      </span>
                    </td>
                    <td className="py-2.5 px-gutter-md text-right tabular-nums">
                      {adj.systemQtyBefore}
                    </td>
                    <td className="py-2.5 px-gutter-md text-right tabular-nums">
                      {adj.physicalQuantity}
                    </td>
                    <td
                      className={`py-2.5 px-gutter-md text-right tabular-nums font-label text-label-md ${
                        adj.difference < 0 ? 'text-light-error' : 'text-on-warning-container'
                      }`}
                    >
                      {adj.difference > 0 ? `+${adj.difference}` : String(adj.difference)}
                    </td>
                    <td className="py-2.5 px-gutter-md text-right tabular-nums font-title text-title-md">
                      {adj.systemQtyAfter}
                    </td>
                    <td className="py-2.5 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {formatShortDate(adj.adjustmentDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editorState && (
        <AuditEditorModal
          mode={editorState.mode}
          audit={editorState.audit}
          actorName={actorName}
          onClose={() => setEditorState(null)}
          onSaved={(savedAudit, message, openReviewAfter) => {
            setEditorState(null);
            setFeedback({ variant: 'success', text: message });
            setReloadToken((n) => n + 1);
            if (openReviewAfter) {
              setReviewingAudit(savedAudit);
            }
          }}
        />
      )}

      {reviewingAudit && (
        <AuditReviewModal
          audit={reviewingAudit}
          appliedBy={actorName}
          canApplyAdjustments={canApplyAdjustments}
          canRefreshDraft={canCreateOrEdit}
          onClose={() => setReviewingAudit(null)}
          onEditDraft={(nextAudit) => {
            const target = nextAudit ?? reviewingAudit;
            setReviewingAudit(null);
            if (nextAudit) {
              setFeedback({
                variant: 'success',
                text: `Refreshed stale snapshot(s) on ${target.auditReference}. Recount affected products — unaffected counts are preserved.`,
              });
              setReloadToken((n) => n + 1);
            }
            setEditorState({ mode: 'edit', audit: target });
          }}
          onApplied={(message) => {
            setFeedback({ variant: 'success', text: message });
            setReloadToken((n) => n + 1);
          }}
        />
      )}

      {viewingAudit && (
        <AuditDetailModal audit={viewingAudit} onClose={() => setViewingAudit(null)} />
      )}
    </PageContainer>
  );
}

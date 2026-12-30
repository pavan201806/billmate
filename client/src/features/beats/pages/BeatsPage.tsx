import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { beatsApi } from '../api/beatsApi';
import { BeatFormModal } from '../components/BeatFormModal';
import { BeatStatusModal } from '../components/BeatStatusModal';
import type { Beat, BeatPaginationMeta, BeatSalespersonOption, BeatSummaryCounts } from '../types';

const PAGE_SIZE = 10;

const EMPTY_SUMMARY: BeatSummaryCounts = {
  total: 0,
  active: 0,
  inactive: 0,
  assignedCustomers: 0,
  unassignedCustomers: 0,
};

const EMPTY_PAGINATION: BeatPaginationMeta = {
  page: 1,
  limit: PAGE_SIZE,
  totalItems: 0,
  totalPages: 1,
};

export function BeatsPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission('billing:create');

  const [beats, setBeats] = useState<Beat[]>([]);
  const [summary, setSummary] = useState<BeatSummaryCounts>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState<BeatPaginationMeta>(EMPTY_PAGINATION);
  const [salespersons, setSalespersons] = useState<BeatSalespersonOption[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [salespersonFilter, setSalespersonFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'warning';
    message: string;
  } | null>(null);

  const [formState, setFormState] = useState<{ mode: 'add' | 'edit'; beat?: Beat } | null>(null);
  const [statusTarget, setStatusTarget] = useState<Beat | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let active = true;
    beatsApi
      .listSalespersonOptions()
      .then((list) => {
        if (active) setSalespersons(list);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const loadBeats = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await beatsApi.listBeats({
        page: currentPage,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        status: statusFilter,
        assignedSalespersonId: salespersonFilter || undefined,
        sortBy: 'name',
        sortOrder: 'asc',
      });
      setBeats(res.items);
      setPagination(res.pagination);
      setSummary(res.summary);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, debouncedSearch, statusFilter, salespersonFilter]);

  useEffect(() => {
    void loadBeats();
  }, [loadBeats]);

  const hasFilters = Boolean(searchQuery || statusFilter !== 'ALL' || salespersonFilter);

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setSalespersonFilter('');
    setCurrentPage(1);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Beat Management"
        subtitle={`Organize customer routes, assigned salespersons, and beat-wise sales${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setFormState({ mode: 'add' });
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              <span>Add Beat</span>
            </button>
          ) : undefined
        }
      />

      {feedback &&
        (feedback.variant === 'warning' ? (
          <div
            role="status"
            id="beats-feedback"
            className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-warning-container border border-warning/30 text-on-warning-container font-body text-body-sm"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              warning
            </span>
            <span>{feedback.message}</span>
          </div>
        ) : (
          <AlertBanner id="beats-feedback" variant="success">
            {feedback.message}
          </AlertBanner>
        ))}

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="beats-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadBeats()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <section
        aria-label="Beat summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Total Beats
          </span>
          <span
            data-testid="kpi-total-beats"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.total}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {summary.active} active • {summary.inactive} inactive
          </span>
        </article>
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Active Beats
          </span>
          <span
            data-testid="kpi-active-beats"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {summary.active}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Available for assignment
          </span>
        </article>
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Assigned Customers
          </span>
          <span
            data-testid="kpi-assigned-customers"
            className="font-headline text-headline-lg text-light-primary tabular-nums"
          >
            {summary.assignedCustomers}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Linked to a route
          </span>
        </article>
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Unassigned Customers
          </span>
          <span
            data-testid="kpi-unassigned-customers"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.unassignedCustomers}
          </span>
          <Link
            to="/customers?beatId=UNASSIGNED"
            className="font-body text-body-sm text-light-primary hover:underline"
          >
            View unassigned customers
          </Link>
        </article>
      </section>

      {/* Search, Filters & Table */}
      <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="p-gutter-md border-b border-light-outline-variant flex flex-col gap-gutter-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm">
            <div className="sm:col-span-2 lg:col-span-6 relative flex items-center">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by beat name, code, or area..."
                aria-label="Search beats by name, code, or area"
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by beat status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
                setCurrentPage(1);
              }}
              className="lg:col-span-3 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>

            <select
              aria-label="Filter by salesperson"
              value={salespersonFilter}
              onChange={(e) => {
                setSalespersonFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="lg:col-span-3 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="">All Salespersons</option>
              <option value="UNASSIGNED">Unassigned</option>
              {salespersons.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.fullName}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  filter_alt_off
                </span>
                <span>Clear Filters</span>
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            Loading beats...
          </div>
        ) : beats.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[30px] text-light-outline"
              aria-hidden="true"
            >
              route
            </span>
            <span className="font-label text-label-lg text-light-on-surface">
              {hasFilters ? 'No matching beats found' : 'No beats created yet'}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {hasFilters
                ? 'Try clearing filters or searching with another term.'
                : 'Create your first beat to organize customers by route or area.'}
            </span>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px]" aria-label="Beats">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Beat Name
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Code
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Area / Location
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Salesperson
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      Customers
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      Total Sales
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Status
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant text-right sticky right-0 bg-light-surface-container-low">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {beats.map((beat) => (
                    <tr key={beat.id} className="hover:bg-light-surface-container-low">
                      <td className="px-gutter-md py-3">
                        <Link
                          to={`/beats/${beat.id}`}
                          className="font-title text-title-md text-light-primary hover:underline"
                        >
                          {beat.name}
                        </Link>
                      </td>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface">
                        {beat.beatCode}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant">
                        {beat.area || '—'}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface">
                        {beat.assignedSalespersonName || 'Unassigned'}
                      </td>
                      <td className="px-gutter-md py-3 text-right font-body text-body-sm tabular-nums">
                        {beat.customerCount}
                      </td>
                      <td className="px-gutter-md py-3 text-right font-body text-body-sm tabular-nums">
                        {formatPaiseToINR(beat.totalSalesPaise)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                            beat.status === 'Active'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-secondary-container text-light-on-surface-variant'
                          }`}
                        >
                          {beat.status}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3 text-right whitespace-nowrap sticky right-0 bg-light-surface">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            to={`/beats/${beat.id}`}
                            className="px-2 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                          >
                            View
                          </Link>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => setFormState({ mode: 'edit', beat })}
                                className="px-2 py-1 rounded text-light-on-surface hover:bg-light-surface-container-low font-label text-label-sm"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setStatusTarget(beat)}
                                className={`px-2 py-1 rounded font-label text-label-sm ${
                                  beat.status === 'Active'
                                    ? 'text-light-error hover:bg-light-error-container'
                                    : 'text-on-success-container hover:bg-success-container'
                                }`}
                              >
                                {beat.status === 'Active' ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {beats.map((beat) => (
                <article key={beat.id} className="p-gutter-md flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/beats/${beat.id}`}
                        className="font-title text-title-md text-light-primary hover:underline block truncate"
                      >
                        {beat.name}
                      </Link>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {beat.beatCode}
                        {beat.area ? ` • ${beat.area}` : ''}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                        beat.status === 'Active'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-secondary-container text-light-on-surface-variant'
                      }`}
                    >
                      {beat.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-body text-body-sm text-light-on-surface-variant">
                    <span>Salesperson: {beat.assignedSalespersonName || 'Unassigned'}</span>
                    <span className="text-right tabular-nums">{beat.customerCount} customers</span>
                    <span>Sales: {formatPaiseToINR(beat.totalSalesPaise)}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      to={`/beats/${beat.id}`}
                      className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary"
                    >
                      View Details
                    </Link>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => setFormState({ mode: 'edit', beat })}
                          className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatusTarget(beat)}
                          className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-error"
                        >
                          {beat.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div className="px-gutter-md py-3 border-t border-light-outline-variant flex items-center justify-between gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} beats)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= pagination.totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {formState && (
        <BeatFormModal
          mode={formState.mode}
          initialBeat={formState.beat}
          onClose={() => setFormState(null)}
          onSaved={(saved) => {
            setFeedback({
              variant: 'success',
              message:
                formState.mode === 'add'
                  ? `Created beat "${saved.name}" (${saved.beatCode}).`
                  : `Updated beat "${saved.name}" (${saved.beatCode}).`,
            });
            void loadBeats();
          }}
        />
      )}

      <BeatStatusModal
        beat={statusTarget}
        onClose={() => setStatusTarget(null)}
        onUpdated={(updated, warning) => {
          setFeedback({
            variant: warning ? 'warning' : 'success',
            message: warning ?? `Beat "${updated.name}" is now ${updated.status.toLowerCase()}.`,
          });
          void loadBeats();
        }}
      />
    </PageContainer>
  );
}

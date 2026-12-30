import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import { beatsApi } from '../api/beatsApi';
import { BeatFormModal } from '../components/BeatFormModal';
import { BeatStatusModal } from '../components/BeatStatusModal';
import type { BeatDetail } from '../types';

export function BeatDetailPage() {
  const { beatId } = useParams<{ beatId: string }>();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission('billing:create');

  const [detail, setDetail] = useState<BeatDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'warning';
    message: string;
  } | null>(null);

  const [showEdit, setShowEdit] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!beatId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await beatsApi.getBeatDetail(beatId);
      setDetail(data);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, [beatId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  return (
    <PageContainer>
      <div className="flex items-center gap-2 font-label text-label-sm text-light-on-surface-variant">
        <Link
          to="/beats"
          className="text-light-primary hover:underline inline-flex items-center gap-1"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Beat Management</span>
        </Link>
      </div>

      {feedback &&
        (feedback.variant === 'warning' ? (
          <div
            role="status"
            id="beat-detail-feedback"
            className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-warning-container border border-warning/30 text-on-warning-container font-body text-body-sm"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              warning
            </span>
            <span>{feedback.message}</span>
          </div>
        ) : (
          <AlertBanner id="beat-detail-feedback" variant="success">
            {feedback.message}
          </AlertBanner>
        ))}

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="beat-detail-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading && !detail ? (
        <div className="p-gutter-xl rounded border border-light-outline-variant bg-light-surface text-center font-body text-body-sm text-light-on-surface-variant">
          Loading beat details...
        </div>
      ) : (
        detail && (
          <>
            <PageHeader
              title={detail.name}
              subtitle={`${detail.beatCode}${detail.area ? ` • ${detail.area}` : ''}${detail.assignedSalespersonName ? ` • Salesperson: ${detail.assignedSalespersonName}` : ' • Salesperson: Unassigned'}`}
              actions={
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm ${
                      detail.status === 'Active'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-secondary-container text-light-on-surface-variant'
                    }`}
                  >
                    {detail.status}
                  </span>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowEdit(true)}
                        className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
                      >
                        Edit Beat
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowStatusModal(true)}
                        className={`px-gutter-md py-2 rounded font-label text-label-md ${
                          detail.status === 'Active'
                            ? 'border border-light-error text-light-error hover:bg-light-error-container'
                            : 'bg-light-primary-container text-light-on-primary-container hover:bg-light-primary'
                        }`}
                      >
                        {detail.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
                  )}
                </div>
              }
            />

            {detail.description && (
              <div className="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface">
                {detail.description}
              </div>
            )}

            {/* KPI Cards */}
            <section
              aria-label="Beat performance summary"
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
            >
              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Customers
                </span>
                <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                  {detail.customerCount}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {detail.activeCustomerCount} active
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Sales (Beat History)
                </span>
                <span className="font-headline text-headline-lg text-light-primary tabular-nums">
                  {formatPaiseToINR(detail.totalSalesPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Transaction-time attribution
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Collected
                </span>
                <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
                  {formatPaiseToINR(detail.totalCollectedPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Posted Payment-In receipts
                </span>
              </article>

              <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Receivable
                </span>
                <span className="font-headline text-headline-lg text-on-warning-container tabular-nums">
                  {formatPaiseToINR(detail.totalOutstandingPaise)}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Includes opening balances
                </span>
              </article>
            </section>

            {/* Associated Customers */}
            <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden">
              <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Associated Customers
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Customers currently assigned to {detail.name}
                  </p>
                </div>
                <Link
                  to={`/customers?beatId=${detail.id}`}
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  Open in Customers
                </Link>
              </div>

              {detail.customers.length === 0 ? (
                <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
                  No customers are currently assigned to this beat.
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[720px]">
                      <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <tr>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Customer
                          </th>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Phone
                          </th>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Type
                          </th>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                            Total Sales
                          </th>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                            Total Receivable
                          </th>
                          <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {detail.customers.map((c) => (
                          <tr key={c.id} className="hover:bg-light-surface-container-low">
                            <td className="px-gutter-md py-3">
                              <div className="flex flex-col">
                                <span className="font-title text-title-md text-light-on-surface">
                                  {c.name}
                                </span>
                                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                  {c.customerCode}
                                </span>
                              </div>
                            </td>
                            <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface">
                              {c.phone}
                            </td>
                            <td className="px-gutter-md py-3 font-body text-body-sm">
                              {c.customerType}
                            </td>
                            <td className="px-gutter-md py-3 text-right font-body text-body-sm tabular-nums">
                              {formatPaiseToINR(c.totalSalesPaise)}
                            </td>
                            <td className="px-gutter-md py-3 text-right font-label text-label-md text-on-warning-container tabular-nums">
                              {formatPaiseToINR(c.outstandingBalancePaise)}
                            </td>
                            <td className="px-gutter-md py-3">
                              <span
                                className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                                  c.status === 'Active'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-secondary-container text-light-on-surface-variant'
                                }`}
                              >
                                {c.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden divide-y divide-light-outline-variant">
                    {detail.customers.map((c) => (
                      <div key={c.id} className="p-gutter-md flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-title text-title-md truncate">{c.name}</span>
                          <span className="font-label text-label-sm text-on-warning-container tabular-nums">
                            {formatPaiseToINR(c.outstandingBalancePaise)}
                          </span>
                        </div>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {c.customerCode} • {c.phone}
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          {c.customerType} • Sales: {formatPaiseToINR(c.totalSalesPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </>
        )
      )}

      {showEdit && detail && (
        <BeatFormModal
          mode="edit"
          initialBeat={detail}
          onClose={() => setShowEdit(false)}
          onSaved={(updated) => {
            setFeedback({
              variant: 'success',
              message: `Updated beat "${updated.name}" (${updated.beatCode}).`,
            });
            void loadDetail();
          }}
        />
      )}

      <BeatStatusModal
        beat={showStatusModal ? detail : null}
        onClose={() => setShowStatusModal(false)}
        onUpdated={(updated, warning) => {
          setFeedback({
            variant: warning ? 'warning' : 'success',
            message: warning ?? `Beat "${updated.name}" is now ${updated.status.toLowerCase()}.`,
          });
          void loadDetail();
        }}
      />
    </PageContainer>
  );
}

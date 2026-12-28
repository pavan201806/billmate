import { useEffect, useMemo, useState } from 'react';
import { useProductStore } from '../../products/store/useProductStore';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { detectStaleAuditItems, useStockAuditStore } from '../store/useStockAuditStore';
import type { StockAuditRecord } from '../types';
import {
  calculateLineDifference,
  getAuditLineStatus,
  summarizeAuditLines,
} from '../utils/stockAuditCalculations';

interface AuditReviewModalProps {
  audit: StockAuditRecord;
  appliedBy: string;
  canApplyAdjustments: boolean;
  canRefreshDraft: boolean;
  onClose: () => void;
  onEditDraft: (nextAudit?: StockAuditRecord) => void;
  onApplied: (message: string) => void;
}

export function AuditReviewModal({
  audit,
  appliedBy,
  canApplyAdjustments,
  canRefreshDraft,
  onClose,
  onEditDraft,
  onApplied,
}: AuditReviewModalProps) {
  const products = useProductStore((s) => s.products);
  const finalizeAudit = useStockAuditStore((s) => s.finalizeAudit);
  const refreshStaleItems = useStockAuditStore((s) => s.refreshStaleItems);
  const [adjustmentDate, setAdjustmentDate] = useState(getTodayDateKey());
  const [reason, setReason] = useState(audit.notes ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const summary = summarizeAuditLines(audit.items);
  const staleItems = useMemo(
    () => (audit.status === 'Draft' ? detectStaleAuditItems(audit, products) : []),
    [audit, products],
  );
  const hasStaleStock = staleItems.length > 0;
  const canFinalize =
    audit.status === 'Draft' &&
    summary.uncountedCount === 0 &&
    !hasStaleStock &&
    canApplyAdjustments;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleApply = () => {
    setErrorMessage(null);
    const result = finalizeAudit(audit.id, appliedBy, adjustmentDate, reason);
    if (!result.ok || !result.audit) {
      setErrorMessage(result.error ?? 'Failed to apply stock adjustments.');
      return;
    }
    const adjCount = result.audit.adjustments.length;
    onApplied(
      adjCount > 0
        ? `Completed ${result.audit.auditReference} and applied ${adjCount} stock adjustment${adjCount === 1 ? '' : 's'} to canonical inventory & POS.`
        : `Completed ${result.audit.auditReference}. All items matched — zero stock adjustments needed.`,
    );
    onClose();
  };

  const handleRefreshAffected = () => {
    setErrorMessage(null);
    const ids = staleItems.map((s) => s.productId);
    const result = refreshStaleItems(audit.id, ids);
    if (!result.ok || !result.audit) {
      setErrorMessage(result.error ?? 'Failed to refresh stale snapshots.');
      return;
    }
    onEditDraft(result.audit);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-md"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-review-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-3xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <h2
              id="audit-review-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Review Audit — {audit.auditReference}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Confirm discrepancies before permanently applying stock adjustments.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit review"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg flex flex-col gap-gutter-md">
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          {hasStaleStock && (
            <div
              role="alert"
              data-testid="stale-stock-alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm flex flex-col gap-gutter-xs"
            >
              <strong className="font-label text-label-md">
                Inventory changed after this audit snapshot was created
              </strong>
              <span>
                Finalization is blocked to prevent incorrect stock levels. Refresh the affected
                product(s) below and recount them — unaffected counts will be preserved.
              </span>
              <ul className="list-disc list-inside font-mono text-mono-sm">
                {staleItems.map((item) => (
                  <li key={item.productId}>
                    {item.productName} ({item.sku}): snapshot {item.snapshotQty} {item.unit} →
                    current {item.currentQty} {item.unit}
                  </li>
                ))}
              </ul>
              {canRefreshDraft && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleRefreshAffected}
                    className="px-gutter-md py-1.5 rounded bg-light-surface border border-light-error text-light-error hover:bg-light-error hover:text-light-on-error font-label text-label-sm"
                  >
                    Refresh Affected &amp; Recount
                  </button>
                </div>
              )}
            </div>
          )}

          {summary.uncountedCount > 0 && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-warning-container border border-light-outline-variant text-on-warning-container font-body text-body-sm"
            >
              {summary.uncountedCount} selected product{summary.uncountedCount === 1 ? '' : 's'}{' '}
              still need physical counts before this audit can be finalized.
            </div>
          )}

          {!canApplyAdjustments && (
            <div className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container font-body text-body-sm">
              Your role lacks the <code>inventory:approve_writeoff</code> permission required to
              apply stock adjustments.
            </div>
          )}

          {/* Review Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-label-sm text-light-on-surface-variant block">
                Selected / Counted
              </span>
              <span className="font-title text-title-md tabular-nums">
                {summary.totalSelected} / {summary.countedCount}
              </span>
            </div>
            <div className="p-gutter-sm rounded bg-success-container/60 border border-light-outline-variant">
              <span className="font-label text-label-sm text-on-success-container block">
                Matched
              </span>
              <span className="font-title text-title-md text-on-success-container tabular-nums">
                {summary.matchedCount}
              </span>
            </div>
            <div className="p-gutter-sm rounded bg-light-error-container/60 border border-light-outline-variant">
              <span className="font-label text-label-sm text-light-on-error-container block">
                Shortage ({summary.shortageCount})
              </span>
              <span className="font-title text-title-md text-light-on-error-container tabular-nums">
                −{summary.totalShortageQty}
              </span>
            </div>
            <div className="p-gutter-sm rounded bg-warning-container/70 border border-light-outline-variant">
              <span className="font-label text-label-sm text-on-warning-container block">
                Excess ({summary.excessCount})
              </span>
              <span className="font-title text-title-md text-on-warning-container tabular-nums">
                +{summary.totalExcessQty}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto border border-light-outline-variant rounded-md">
            <table className="w-full text-left border-collapse" aria-label="Audit review summary">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Product
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    System
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Physical
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Diff
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {audit.items.map((item) => {
                  const diff = calculateLineDifference(item);
                  const st = getAuditLineStatus(item);
                  return (
                    <tr key={item.productId}>
                      <td className="py-2 px-3">
                        <span className="font-label text-label-md block">{item.productName}</span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {item.sku} • {item.unit}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">{item.systemQuantity}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {item.physicalQuantity ?? '—'}
                      </td>
                      <td
                        className={`py-2 px-3 text-right tabular-nums font-label text-label-md ${
                          diff === null
                            ? 'text-light-outline'
                            : diff < 0
                              ? 'text-light-error'
                              : diff > 0
                                ? 'text-on-warning-container'
                                : 'text-on-success-container'
                        }`}
                      >
                        {diff === null ? '—' : diff > 0 ? `+${diff}` : String(diff)}
                      </td>
                      <td className="py-2 px-3 font-label text-label-sm">{st}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <label htmlFor="adj-date" className="font-label text-label-md text-light-on-surface">
                Adjustment Date
              </label>
              <input
                id="adj-date"
                type="date"
                value={adjustmentDate}
                onChange={(e) => setAdjustmentDate(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="adj-reason"
                className="font-label text-label-md text-light-on-surface"
              >
                Adjustment Reason / Notes
              </label>
              <input
                id="adj-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for approved adjustment..."
                className="px-3 py-2 rounded border border-light-outline-variant font-body text-body-sm"
              />
            </div>
          </div>
        </div>

        <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex flex-wrap items-center justify-end gap-gutter-sm">
          <button
            type="button"
            onClick={() => onEditDraft()}
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
          >
            Back to Edit Counts
          </button>
          <button
            type="button"
            disabled={!canFinalize}
            onClick={handleApply}
            className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Apply Stock Adjustments
          </button>
        </div>
      </div>
    </div>
  );
}

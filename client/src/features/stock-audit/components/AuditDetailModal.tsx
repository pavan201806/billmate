import { useEffect } from 'react';
import { formatShortDate } from '../../reports/utils/dateRangeUtils';
import type { StockAuditRecord } from '../types';
import { calculateLineDifference, getAuditLineStatus } from '../utils/stockAuditCalculations';

interface AuditDetailModalProps {
  audit: StockAuditRecord;
  onClose: () => void;
}

const AUDIT_STATUS_BADGE: Record<StockAuditRecord['status'], string> = {
  Draft: 'bg-warning-container text-on-warning-container',
  Completed: 'bg-success-container text-on-success-container',
  Cancelled: 'bg-light-error-container text-light-on-error-container',
};

export function AuditDetailModal({ audit, onClose }: AuditDetailModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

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
        aria-labelledby="audit-detail-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-3xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="audit-detail-title"
                className="font-headline text-headline-sm text-light-on-surface font-mono"
              >
                {audit.auditReference}
              </h2>
              <span
                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${AUDIT_STATUS_BADGE[audit.status]}`}
              >
                {audit.status}
              </span>
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {audit.title ?? 'Physical Stock Audit'} • {formatShortDate(audit.auditDate)} •
              Historical snapshot
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit details"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg flex flex-col gap-gutter-md">
          {audit.notes && (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-label-sm text-light-on-surface-variant block">
                Notes
              </span>
              <p className="font-body text-body-sm text-light-on-surface">{audit.notes}</p>
            </div>
          )}

          <div className="overflow-x-auto border border-light-outline-variant rounded-md">
            <table className="w-full text-left border-collapse" aria-label="Audit snapshot items">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                    Product Snapshot
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    System Qty
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Physical Qty
                  </th>
                  <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Difference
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
                      <td className="py-2 px-3 text-right tabular-nums font-label text-label-md">
                        {diff === null ? '—' : diff > 0 ? `+${diff}` : String(diff)}
                      </td>
                      <td className="py-2 px-3 font-label text-label-sm">{st}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-title text-title-md text-light-on-surface">
              Applied Stock Adjustments ({audit.adjustments.length})
            </span>
            {audit.adjustments.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {audit.status === 'Completed'
                  ? 'All counted products matched system stock — no adjustments applied.'
                  : 'No adjustments have been applied.'}
              </p>
            ) : (
              <div className="overflow-x-auto border border-light-outline-variant rounded-md">
                <table
                  className="w-full text-left border-collapse"
                  aria-label="Applied adjustments"
                >
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        Product Snapshot
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        Before
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        Physical
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        Diff
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        After
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {audit.adjustments.map((adj) => (
                      <tr key={adj.id}>
                        <td className="py-2 px-3">
                          <span className="font-label text-label-md block">{adj.productName}</span>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            {adj.sku} • {formatShortDate(adj.adjustmentDate)} • {adj.appliedBy}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">{adj.systemQtyBefore}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {adj.physicalQuantity}
                        </td>
                        <td
                          className={`py-2 px-3 text-right tabular-nums font-label text-label-md ${
                            adj.difference < 0 ? 'text-light-error' : 'text-on-warning-container'
                          }`}
                        >
                          {adj.difference > 0 ? `+${adj.difference}` : String(adj.difference)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-title text-title-md">
                          {adj.systemQtyAfter}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { useProductStore } from '../../products/store/useProductStore';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { stockAuditsApi } from '../api/stockAuditsApi';
import { auditMetaSchema, parsePhysicalCountInput } from '../schemas/stockAuditSchemas';
import type { AuditLineStatus, StockAuditRecord } from '../types';
import { calculateLineDifference, getAuditLineStatus } from '../utils/stockAuditCalculations';

interface AuditEditorModalProps {
  mode: 'create' | 'edit';
  audit?: StockAuditRecord;
  actorName: string;
  onClose: () => void;
  onSaved: (audit: StockAuditRecord, message: string, openReviewAfter: boolean) => void;
}

const LINE_STATUS_BADGE: Record<AuditLineStatus, string> = {
  'Not Counted': 'bg-light-surface-container text-light-on-surface-variant',
  Matched: 'bg-success-container text-on-success-container',
  Shortage: 'bg-light-error-container text-light-on-error-container',
  Excess: 'bg-warning-container text-on-warning-container',
};

export function AuditEditorModal({ mode, audit, onClose, onSaved }: AuditEditorModalProps) {
  const products = useProductStore((s) => s.products);
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (mode === 'create') {
      void fetchProducts({
        status: 'ACTIVE',
        page: 1,
        limit: 100,
        sortBy: 'name',
        sortOrder: 'asc',
      });
    }
  }, [mode, fetchProducts]);

  const activeProducts = useMemo(() => products.filter((p) => p.status === 'Active'), [products]);

  const [auditDate, setAuditDate] = useState(audit?.auditDate ?? getTodayDateKey());
  const [title, setTitle] = useState(audit?.title ?? '');
  const [notes, setNotes] = useState(audit?.notes ?? '');
  const [productSearch, setProductSearch] = useState('');

  // Track selected product IDs (in create mode, user selects; in edit mode, fixed to draft items)
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    audit ? audit.items.map((i) => i.productId) : [],
  );

  // Track string inputs for physical counts keyed by productId
  const [countInputs, setCountInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (audit) {
      for (const item of audit.items) {
        map[item.productId] = item.physicalQuantity === null ? '' : String(item.physicalQuantity);
      }
    }
    return map;
  });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const filteredActiveProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode?.toLowerCase().includes(q) ?? false),
    );
  }, [activeProducts, productSearch]);

  const displayLines = useMemo(() => {
    if (mode === 'edit' && audit) {
      return audit.items.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
        systemQuantity: item.systemQuantity,
      }));
    }
    return selectedIds
      .map((id) => activeProducts.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        unit: p.unit,
        systemQuantity: p.availableStock,
      }));
  }, [mode, audit, selectedIds, activeProducts]);

  const allActiveSelected =
    activeProducts.length > 0 && activeProducts.every((p) => selectedIds.includes(p.id));

  const toggleProduct = (id: string) => {
    setErrorMessage(null);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllActive = () => {
    setErrorMessage(null);
    if (allActiveSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(activeProducts.map((p) => p.id));
    }
  };

  const persist = async (openReviewAfter: boolean) => {
    if (isSubmitting) return;
    setErrorMessage(null);
    const metaParsed = auditMetaSchema.safeParse({ auditDate, title, notes });
    if (!metaParsed.success) {
      setErrorMessage(metaParsed.error.issues[0]?.message ?? 'Please check the audit details.');
      return;
    }

    if (displayLines.length === 0) {
      setErrorMessage('Select at least one active product to audit.');
      return;
    }

    const parsedCounts: Record<string, number | null> = {};
    for (const line of displayLines) {
      const parsed = parsePhysicalCountInput(countInputs[line.productId] ?? '');
      if (parsed === 'invalid') {
        setErrorMessage(
          `Physical count for "${line.productName}" must be a non-negative whole number.`,
        );
        return;
      }
      parsedCounts[line.productId] = parsed;
    }

    if (openReviewAfter) {
      const uncounted = displayLines.filter((l) => parsedCounts[l.productId] === null).length;
      if (uncounted > 0) {
        setErrorMessage(
          `Enter physical counts for all selected products before reviewing to finalize (${uncounted} remaining).`,
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (mode === 'create') {
        const created = await stockAuditsApi.createAudit({
          auditDate: metaParsed.data.auditDate,
          title: metaParsed.data.title,
          notes: metaParsed.data.notes,
          items: displayLines.map((l) => ({
            productId: l.productId,
            physicalQuantity: parsedCounts[l.productId],
          })),
        });
        onSaved(
          created,
          `Saved draft audit ${created.auditReference}. No stock has been changed yet.`,
          openReviewAfter,
        );
        return;
      }

      if (!audit) return;

      const updated = await stockAuditsApi.updateDraftAudit(audit.id, {
        auditDate: metaParsed.data.auditDate,
        title: metaParsed.data.title,
        notes: metaParsed.data.notes,
        counts: parsedCounts,
      });
      onSaved(
        updated,
        `Updated counts for ${updated.auditReference}. No stock has been changed yet.`,
        openReviewAfter,
      );
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void persist(false);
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
        aria-labelledby="audit-editor-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm sticky top-0 bg-light-surface z-10">
          <div>
            <h2
              id="audit-editor-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              {mode === 'create'
                ? 'Start Physical Stock Audit'
                : `Edit Draft Audit — ${audit?.auditReference}`}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Product stock is NOT changed while creating or counting a draft audit.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit editor"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-gutter-lg flex flex-col gap-gutter-lg"
        >
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          {/* Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="audit-date"
                className="font-label text-label-md text-light-on-surface"
              >
                Audit Date <span className="text-light-error">*</span>
              </label>
              <input
                id="audit-date"
                type="date"
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <label
                htmlFor="audit-title"
                className="font-label text-label-md text-light-on-surface"
              >
                Title / Reference{' '}
                <span className="text-light-on-surface-variant font-normal">(optional)</span>
              </label>
              <input
                id="audit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly Dry Goods Count"
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm"
              />
            </div>

            <div className="flex flex-col gap-1 sm:col-span-3">
              <label
                htmlFor="audit-notes"
                className="font-label text-label-md text-light-on-surface"
              >
                Notes <span className="text-light-on-surface-variant font-normal">(optional)</span>
              </label>
              <input
                id="audit-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Location, counter notes, or variance context..."
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm"
              />
            </div>
          </div>

          {/* Product Picker (create mode only; active products only) */}
          {mode === 'create' && (
            <section className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-title text-title-md text-light-on-surface">
                  Select Active Products to Count ({selectedIds.length} selected)
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAllActive}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  {allActiveSelected ? 'Clear Selection' : 'Select All Active'}
                </button>
              </div>

              <div className="relative">
                <span
                  className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  aria-label="Search active items by name, SKU / Item Code, or barcode"
                  placeholder="Search by item name, SKU / Item Code, or barcode..."
                  className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm max-h-48 overflow-y-auto p-1">
                {filteredActiveProducts.map((p) => {
                  const checked = selectedIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-start gap-2 p-gutter-sm rounded border cursor-pointer transition-colors duration-state-change ${
                        checked
                          ? 'bg-light-primary-tint/50 border-light-primary/40'
                          : 'bg-light-surface-container-low border-light-outline-variant hover:bg-light-surface'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProduct(p.id)}
                        className="mt-0.5 rounded border-light-outline-variant text-light-primary focus:ring-light-primary-container"
                      />
                      <span className="flex flex-col min-w-0">
                        <span className="font-label text-label-md text-light-on-surface truncate">
                          {p.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {p.sku} • Sys: {p.availableStock} {p.unit}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          {/* Counting Table */}
          <section className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <span className="font-title text-title-md text-light-on-surface">
              Physical Count Entry ({displayLines.length})
            </span>

            {displayLines.length === 0 ? (
              <div className="p-gutter-lg rounded border border-dashed border-light-outline-variant text-center font-body text-body-sm text-light-on-surface-variant">
                Select one or more active products above to begin counting.
              </div>
            ) : (
              <div className="overflow-x-auto border border-light-outline-variant rounded-md">
                <table
                  className="w-full text-left border-collapse"
                  aria-label="Audit count entries"
                >
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        Product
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
                    {displayLines.map((line) => {
                      const raw = countInputs[line.productId] ?? '';
                      const parsed = parsePhysicalCountInput(raw);
                      const physicalQty = parsed === 'invalid' ? null : parsed;
                      const diff = calculateLineDifference({
                        systemQuantity: line.systemQuantity,
                        physicalQuantity: physicalQty,
                      });
                      const lineStatus = getAuditLineStatus({
                        systemQuantity: line.systemQuantity,
                        physicalQuantity: physicalQty,
                      });

                      return (
                        <tr key={line.productId}>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-col">
                              <span className="font-label text-label-md text-light-on-surface">
                                {line.productName}
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                {line.sku} • {line.unit}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-body text-body-sm">
                            {line.systemQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              aria-label={`Physical count for ${line.productName}`}
                              value={raw}
                              onChange={(e) => {
                                setErrorMessage(null);
                                setCountInputs((prev) => ({
                                  ...prev,
                                  [line.productId]: e.target.value,
                                }));
                              }}
                              placeholder="—"
                              className="w-24 px-2 py-1 rounded border border-light-outline-variant font-mono text-mono-sm text-right text-light-on-surface tabular-nums"
                            />
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right tabular-nums font-label text-label-md ${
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
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${LINE_STATUS_BADGE[lineStatus]}`}
                            >
                              {parsed === 'invalid' ? 'Invalid' : lineStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-primary text-light-primary hover:bg-light-primary-tint font-label text-label-lg"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => persist(true)}
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg"
            >
              Save &amp; Review
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

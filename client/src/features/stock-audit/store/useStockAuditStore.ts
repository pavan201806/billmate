import { create } from 'zustand';
import { useProductStore } from '../../products/store/useProductStore';
import type { Product } from '../../products/types';
import { INITIAL_AUDITS } from '../data/mockAudits';
import type {
  CreateStockAuditInput,
  StaleStockItem,
  StockAdjustmentRecord,
  StockAuditItemSnapshot,
  StockAuditRecord,
} from '../types';

export const detectStaleAuditItems = (
  audit: Pick<StockAuditRecord, 'items'>,
  products: readonly Product[],
): StaleStockItem[] => {
  const stale: StaleStockItem[] = [];
  for (const item of audit.items) {
    const live = products.find((p) => p.id === item.productId);
    if (!live) continue;
    if (live.availableStock !== item.systemQuantity) {
      stale.push({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
        snapshotQty: item.systemQuantity,
        currentQty: live.availableStock,
      });
    }
  }
  return stale;
};

interface AuditMutationResult {
  ok: boolean;
  error?: string;
  audit?: StockAuditRecord;
  staleItems?: StaleStockItem[];
}

interface StockAuditStoreState {
  audits: StockAuditRecord[];
  adjustmentHistory: StockAdjustmentRecord[];
  createAudit: (input: CreateStockAuditInput) => AuditMutationResult;
  updateDraftCounts: (
    auditId: string,
    meta: { auditDate: string; title?: string; notes?: string },
    counts: Record<string, number | null>,
  ) => AuditMutationResult;
  refreshStaleItems: (auditId: string, productIds?: readonly string[]) => AuditMutationResult;
  finalizeAudit: (
    auditId: string,
    appliedBy: string,
    adjustmentDate: string,
    reason?: string,
  ) => AuditMutationResult;
  cancelAudit: (auditId: string) => AuditMutationResult;
  resetAudits: () => void;
}

const cloneAudits = (): StockAuditRecord[] =>
  INITIAL_AUDITS.map((a) => ({
    ...a,
    items: a.items.map((i) => ({ ...i })),
    adjustments: a.adjustments.map((adj) => ({ ...adj })),
  }));

const cloneInitialAdjustments = (): StockAdjustmentRecord[] =>
  INITIAL_AUDITS.flatMap((a) => a.adjustments.map((adj) => ({ ...adj })));

let nextAuditSeq = INITIAL_AUDITS.length + 1;
let nextAdjSeq = 10;

export const useStockAuditStore = create<StockAuditStoreState>((set, get) => ({
  audits: cloneAudits(),
  adjustmentHistory: cloneInitialAdjustments(),

  createAudit: (input) => {
    if (input.items.length === 0) {
      return { ok: false, error: 'Select at least one active product to start an audit.' };
    }

    const dedup = new Map<string, StockAuditItemSnapshot>();
    for (const item of input.items) {
      if (item.physicalQuantity !== null) {
        if (!Number.isSafeInteger(item.physicalQuantity) || item.physicalQuantity < 0) {
          return {
            ok: false,
            error: `Physical count for "${item.productName}" must be a non-negative whole number.`,
          };
        }
      }
      dedup.set(item.productId, {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
        systemQuantity: Math.max(0, Math.floor(item.systemQuantity)),
        physicalQuantity: item.physicalQuantity,
      });
    }

    const nowIso = new Date().toISOString();
    const auditReference = `AUD-SAMPLE-${String(nextAuditSeq++).padStart(4, '0')}`;
    const record: StockAuditRecord = {
      id: `aud-local-${Date.now()}-${nextAuditSeq}`,
      auditReference,
      title: input.title?.trim() || undefined,
      auditDate: input.auditDate,
      status: 'Draft',
      notes: input.notes?.trim() || undefined,
      items: Array.from(dedup.values()),
      adjustments: [],
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    set((state) => ({ audits: [record, ...state.audits] }));
    return { ok: true, audit: record };
  },

  updateDraftCounts: (auditId, meta, counts) => {
    const audit = get().audits.find((a) => a.id === auditId);
    if (!audit) {
      return { ok: false, error: 'Audit record not found.' };
    }
    if (audit.status !== 'Draft') {
      return {
        ok: false,
        error: `Cannot edit counts because this audit is already ${audit.status}.`,
      };
    }

    const updatedItems: StockAuditItemSnapshot[] = [];
    for (const item of audit.items) {
      const nextCount = Object.prototype.hasOwnProperty.call(counts, item.productId)
        ? counts[item.productId]
        : item.physicalQuantity;

      if (nextCount !== null && (!Number.isSafeInteger(nextCount) || nextCount < 0)) {
        return {
          ok: false,
          error: `Physical count for "${item.productName}" must be a non-negative whole number.`,
        };
      }
      updatedItems.push({ ...item, physicalQuantity: nextCount });
    }

    const updated: StockAuditRecord = {
      ...audit,
      auditDate: meta.auditDate,
      title: meta.title?.trim() || undefined,
      notes: meta.notes?.trim() || undefined,
      items: updatedItems,
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      audits: state.audits.map((a) => (a.id === auditId ? updated : a)),
    }));
    return { ok: true, audit: updated };
  },

  refreshStaleItems: (auditId, productIds) => {
    const audit = get().audits.find((a) => a.id === auditId);
    if (!audit) {
      return { ok: false, error: 'Audit record not found.' };
    }
    if (audit.status !== 'Draft') {
      return {
        ok: false,
        error: `Cannot refresh snapshots because this audit is already ${audit.status}.`,
      };
    }

    const liveProducts = useProductStore.getState().products;
    const targetIds = productIds ? new Set(productIds) : null;
    let refreshedCount = 0;

    const updatedItems: StockAuditItemSnapshot[] = audit.items.map((item) => {
      const live = liveProducts.find((p) => p.id === item.productId);
      if (!live) return item;
      const isStale = live.availableStock !== item.systemQuantity;
      const shouldRefresh = targetIds ? targetIds.has(item.productId) && isStale : isStale;
      if (!shouldRefresh) return item;

      refreshedCount += 1;
      // Refresh snapshot to latest stock and clear previous count so user must recount it.
      return {
        ...item,
        systemQuantity: live.availableStock,
        physicalQuantity: null,
      };
    });

    if (refreshedCount === 0) {
      return { ok: true, audit };
    }

    const updated: StockAuditRecord = {
      ...audit,
      items: updatedItems,
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      audits: state.audits.map((a) => (a.id === auditId ? updated : a)),
    }));
    return { ok: true, audit: updated };
  },

  finalizeAudit: (auditId, appliedBy, adjustmentDate, reason) => {
    const audit = get().audits.find((a) => a.id === auditId);
    if (!audit) {
      return { ok: false, error: 'Audit record not found.' };
    }

    if (audit.status === 'Completed') {
      return {
        ok: false,
        error: 'This audit is already completed. Stock adjustments cannot be applied twice.',
      };
    }

    if (audit.status === 'Cancelled') {
      return { ok: false, error: 'Cancelled audits cannot be finalized or applied.' };
    }

    // Require every selected product to have a valid physical count before finalizing
    const uncounted = audit.items.filter((item) => item.physicalQuantity === null);
    if (uncounted.length > 0) {
      return {
        ok: false,
        error: `Enter physical counts for all selected products (${uncounted.length} remaining).`,
      };
    }

    // Revalidate ALL selected products against live inventory right before applying adjustments
    const liveProducts = useProductStore.getState().products;
    for (const item of audit.items) {
      const live = liveProducts.find((p) => p.id === item.productId);
      if (!live) {
        return {
          ok: false,
          error: `Product "${item.productName}" (${item.sku}) was not found in the catalog.`,
        };
      }
      if (live.status !== 'Active') {
        return {
          ok: false,
          error: `Archived product "${item.productName}" (${item.sku}) cannot be adjusted via stock audit.`,
        };
      }
    }

    const staleItems = detectStaleAuditItems(audit, liveProducts);
    if (staleItems.length > 0) {
      const summaryNames = staleItems
        .map((s) => `${s.productName} (snapshot ${s.snapshotQty} → current ${s.currentQty})`)
        .join(', ');
      return {
        ok: false,
        staleItems,
        error: `Inventory changed after the audit snapshot was created for: ${summaryNames}. Refresh affected products and recount before finalizing.`,
      };
    }

    // Build delta batch ONLY for mismatched (non-zero diff) products, carrying expectedSystemQty
    const deltasToApply: { productId: string; delta: number; expectedSystemQty: number }[] = [];
    for (const item of audit.items) {
      const diff = (item.physicalQuantity as number) - item.systemQuantity;
      if (diff !== 0) {
        deltasToApply.push({
          productId: item.productId,
          delta: diff,
          expectedSystemQty: item.systemQuantity,
        });
      }
    }

    const nowIso = new Date().toISOString();
    const newAdjustments: StockAdjustmentRecord[] = [];

    if (deltasToApply.length > 0) {
      const adjustResult = useProductStore.getState().applyStockAdjustments(deltasToApply);
      if (!adjustResult.ok || !adjustResult.applied) {
        return {
          ok: false,
          error: adjustResult.error ?? 'Failed to apply stock adjustments.',
        };
      }

      const appliedById = new Map(adjustResult.applied.map((a) => [a.productId, a]));

      for (const item of audit.items) {
        const applied = appliedById.get(item.productId);
        if (!applied) continue;
        newAdjustments.push({
          id: `adj-local-${Date.now()}-${nextAdjSeq++}`,
          auditId: audit.id,
          auditReference: audit.auditReference,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          unit: item.unit,
          systemQtyBefore: applied.beforeStock,
          physicalQuantity: item.physicalQuantity as number,
          difference: applied.delta,
          systemQtyAfter: applied.afterStock,
          adjustmentDate,
          reason: reason?.trim() || audit.notes,
          appliedBy,
          createdAt: nowIso,
        });
      }
    }

    const completedAudit: StockAuditRecord = {
      ...audit,
      status: 'Completed',
      adjustments: newAdjustments,
      completedBy: appliedBy,
      completedAt: nowIso,
      updatedAt: nowIso,
    };

    set((state) => ({
      audits: state.audits.map((a) => (a.id === auditId ? completedAudit : a)),
      adjustmentHistory: [...newAdjustments, ...state.adjustmentHistory],
    }));

    return { ok: true, audit: completedAudit };
  },

  cancelAudit: (auditId) => {
    const audit = get().audits.find((a) => a.id === auditId);
    if (!audit) {
      return { ok: false, error: 'Audit record not found.' };
    }
    if (audit.status === 'Completed') {
      return { ok: false, error: 'Completed audits cannot be cancelled.' };
    }
    if (audit.status === 'Cancelled') {
      return { ok: false, error: 'This audit is already cancelled.' };
    }

    const updated: StockAuditRecord = {
      ...audit,
      status: 'Cancelled',
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      audits: state.audits.map((a) => (a.id === auditId ? updated : a)),
    }));
    return { ok: true, audit: updated };
  },

  resetAudits: () => {
    nextAuditSeq = INITIAL_AUDITS.length + 1;
    nextAdjSeq = 10;
    set({
      audits: cloneAudits(),
      adjustmentHistory: cloneInitialAdjustments(),
    });
  },
}));

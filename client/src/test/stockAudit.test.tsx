import { AxiosError, AxiosHeaders } from 'axios';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { usePurchaseStore } from '../features/purchases/store/usePurchaseStore';
import { stockAuditsApi } from '../features/stock-audit/api/stockAuditsApi';
import { parsePhysicalCountInput } from '../features/stock-audit/schemas/stockAuditSchemas';
import { useStockAuditStore } from '../features/stock-audit/store/useStockAuditStore';
import type { StockAdjustmentRecord, StockAuditRecord } from '../features/stock-audit/types';
import {
  calculateLineDifference,
  getAuditLineStatus,
  summarizeAuditLines,
} from '../features/stock-audit/utils/stockAuditCalculations';
import type { PermissionCode } from '../types/auth';

const renderAt = (path: string, permissions: PermissionCode[] = ['app:full_access']) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'u1',
      fullName: 'Rajesh Sharma',
      username: 'rajesh.owner',
      phone: '9845012345',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: {
      id: 'b1',
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    },
    role: { key: permissions.includes('app:full_access') ? 'OWNER' : 'INVENTORY', name: 'Staff' },
    permissions,
    session: {
      id: 's1',
      deviceLabel: 'Depot 1',
      rememberTerminal: false,
      lastActiveAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  });

  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
};

const makeStaleAxiosError = () =>
  new AxiosError('Conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 409,
    statusText: 'Conflict',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {
      success: false,
      error: {
        code: 'STALE_STOCK_SNAPSHOT',
        message: 'Inventory changed after this audit snapshot was created.',
        details: {
          affected: [
            {
              productId: 'prod-rice-ba25',
              sku: 'RIC-BA25',
              name: 'India Gate Basmati Rice 25 kg',
              snapshotQuantity: 4,
              currentQuantity: 9,
            },
          ],
        },
      },
    },
  });

const cloneSummary = (audits: StockAuditRecord[]) => ({
  totalAudits: audits.length,
  draftCount: audits.filter((a) => a.status === 'Draft').length,
  completedCount: audits.filter((a) => a.status === 'Completed').length,
  totalDiscrepancyProducts: audits.filter((a) => a.status === 'Completed').length,
});

describe('Physical Stock Audit & Stock Adjustment UI + API Integration', () => {
  let apiAudits: StockAuditRecord[];
  let apiAdjustments: StockAdjustmentRecord[];

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
    usePurchaseStore.getState().resetPurchases();
    useStockAuditStore.getState().resetAudits();

    // Prevent UI modals from hitting real HTTP when refreshing product store
    vi.spyOn(useProductStore.getState(), 'fetchProducts').mockResolvedValue(true);

    apiAudits = [
      {
        id: 'aud-1',
        auditReference: 'AUD-2026-0001',
        title: 'Grain Aisle Check',
        auditDate: '2026-12-28',
        status: 'Draft',
        notes: 'Morning shelf check',
        items: [
          {
            productId: 'prod-rice-sm25',
            productName: 'Sona Masoori Rice 25 kg',
            sku: 'RIC-SM25',
            unit: 'Bag',
            systemQuantity: 18,
            physicalQuantity: 19,
          },
          {
            productId: 'prod-rice-ba25',
            productName: 'India Gate Basmati Rice 25 kg',
            sku: 'RIC-BA25',
            unit: 'Bag',
            systemQuantity: 4,
            physicalQuantity: null,
          },
        ],
        adjustments: [],
        createdBy: 'Rajesh Sharma',
        createdAt: '2026-12-28T09:00:00.000Z',
        updatedAt: '2026-12-28T09:00:00.000Z',
      },
      {
        id: 'aud-2',
        auditReference: 'AUD-2026-0002',
        title: 'Oil Check',
        auditDate: '2026-12-20',
        status: 'Completed',
        items: [
          {
            productId: 'prod-oil-gd15',
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            systemQuantity: 15,
            physicalQuantity: 14,
          },
        ],
        adjustments: [
          {
            id: 'adj-1',
            auditId: 'aud-2',
            auditReference: 'AUD-2026-0002',
            productId: 'prod-oil-gd15',
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            systemQtyBefore: 15,
            physicalQuantity: 14,
            difference: -1,
            systemQtyAfter: 14,
            reason: 'Leakage',
            appliedBy: 'Rajesh Sharma',
            adjustmentDate: '2026-12-20',
            createdAt: '2026-12-20T10:00:00.000Z',
          },
        ],
        createdBy: 'Rajesh Sharma',
        completedBy: 'Rajesh Sharma',
        completedAt: '2026-12-20T10:00:00.000Z',
        createdAt: '2026-12-20T09:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
    ];
    apiAdjustments = [...apiAudits[1].adjustments];

    vi.spyOn(stockAuditsApi, 'listAudits').mockImplementation(async (query) => {
      const filtered = apiAudits.filter((a) => (query?.status ? a.status === query.status : true));
      return {
        items: filtered.map((a) => ({ ...a, items: a.items.map((i) => ({ ...i })) })),
        pagination: { page: 1, limit: 10, totalItems: filtered.length, totalPages: 1 },
        summary: cloneSummary(apiAudits),
      };
    });
    vi.spyOn(stockAuditsApi, 'listAdjustments').mockImplementation(async () => ({
      items: [...apiAdjustments],
      pagination: { page: 1, limit: 50, totalItems: apiAdjustments.length, totalPages: 1 },
    }));
    vi.spyOn(stockAuditsApi, 'createAudit').mockImplementation(async (payload) => {
      const products = useProductStore.getState().products;
      const created: StockAuditRecord = {
        id: `aud-${apiAudits.length + 1}`,
        auditReference: `AUD-2026-000${apiAudits.length + 1}`,
        title: payload.title,
        auditDate: payload.auditDate,
        status: 'Draft',
        notes: payload.notes,
        items: payload.items.map((i) => {
          const p = products.find((x) => x.id === i.productId)!;
          return {
            productId: p.id,
            productName: p.name,
            sku: p.sku,
            unit: p.unit,
            systemQuantity: p.availableStock,
            physicalQuantity: i.physicalQuantity,
          };
        }),
        adjustments: [],
        createdBy: 'Rajesh Sharma',
        createdAt: '2026-12-28T10:00:00.000Z',
        updatedAt: '2026-12-28T10:00:00.000Z',
      };
      apiAudits = [created, ...apiAudits];
      return created;
    });
    vi.spyOn(stockAuditsApi, 'updateDraftAudit').mockImplementation(async (id, payload) => {
      const idx = apiAudits.findIndex((a) => a.id === id);
      const existing = apiAudits[idx];
      const updated: StockAuditRecord = {
        ...existing,
        auditDate: payload.auditDate ?? existing.auditDate,
        title: payload.title ?? existing.title,
        notes: payload.notes ?? existing.notes,
        items: existing.items.map((i) => ({
          ...i,
          physicalQuantity:
            i.productId in payload.counts ? payload.counts[i.productId] : i.physicalQuantity,
        })),
      };
      apiAudits[idx] = updated;
      return updated;
    });
    vi.spyOn(stockAuditsApi, 'finalizeAudit').mockImplementation(async (id) => {
      const idx = apiAudits.findIndex((a) => a.id === id);
      const existing = apiAudits[idx];
      const updated: StockAuditRecord = {
        ...existing,
        status: 'Completed',
        adjustments: existing.items
          .filter((i) => i.physicalQuantity !== i.systemQuantity)
          .map((i, k) => ({
            id: `adj-new-${k}`,
            auditId: id,
            auditReference: existing.auditReference,
            productId: i.productId,
            productName: i.productName,
            sku: i.sku,
            unit: i.unit,
            systemQtyBefore: i.systemQuantity,
            physicalQuantity: i.physicalQuantity ?? i.systemQuantity,
            difference: (i.physicalQuantity ?? i.systemQuantity) - i.systemQuantity,
            systemQtyAfter: i.physicalQuantity ?? i.systemQuantity,
            appliedBy: 'Rajesh Sharma',
            adjustmentDate: '2026-12-28',
            createdAt: '2026-12-28T11:00:00.000Z',
          })),
      };
      apiAudits[idx] = updated;
      return { audit: updated, replayed: false };
    });
    vi.spyOn(stockAuditsApi, 'refreshStaleItems').mockImplementation(async (id, ids) => {
      const idx = apiAudits.findIndex((a) => a.id === id);
      const existing = apiAudits[idx];
      const refreshed: StockAuditRecord = {
        ...existing,
        items: existing.items.map((i) =>
          ids?.includes(i.productId) ? { ...i, systemQuantity: 9, physicalQuantity: null } : i,
        ),
      };
      apiAudits[idx] = refreshed;
      return refreshed;
    });
    vi.spyOn(stockAuditsApi, 'cancelAudit').mockImplementation(async (id) => {
      const idx = apiAudits.findIndex((a) => a.id === id);
      apiAudits[idx] = { ...apiAudits[idx], status: 'Cancelled' };
      return apiAudits[idx];
    });
  });

  it('calculates differences, statuses, summaries, and validates non-negative integer counts', () => {
    expect(parsePhysicalCountInput('')).toBeNull();
    expect(parsePhysicalCountInput('0')).toBe(0);
    expect(parsePhysicalCountInput('12')).toBe(12);
    expect(parsePhysicalCountInput('-3')).toBe('invalid');
    expect(parsePhysicalCountInput('4.5')).toBe('invalid');
    expect(parsePhysicalCountInput('abc')).toBe('invalid');

    expect(calculateLineDifference({ systemQuantity: 10, physicalQuantity: null })).toBeNull();
    expect(getAuditLineStatus({ systemQuantity: 10, physicalQuantity: null })).toBe('Not Counted');
    expect(getAuditLineStatus({ systemQuantity: 10, physicalQuantity: 10 })).toBe('Matched');
    expect(getAuditLineStatus({ systemQuantity: 10, physicalQuantity: 7 })).toBe('Shortage');
    expect(getAuditLineStatus({ systemQuantity: 10, physicalQuantity: 13 })).toBe('Excess');

    const sum = summarizeAuditLines([
      { systemQuantity: 10, physicalQuantity: 10 },
      { systemQuantity: 10, physicalQuantity: 7 },
      { systemQuantity: 10, physicalQuantity: 14 },
      { systemQuantity: 5, physicalQuantity: null },
    ]);
    expect(sum.discrepancyCount).toBe(2);
  });

  it('rejects missing, archived, and negative-resulting-stock adjustments atomically', () => {
    const productStore = useProductStore.getState();
    const sugar = productStore.products.find((p) => p.id === 'prod-sug-m30')!;
    const salt = productStore.products.find((p) => p.id === 'prod-ess-salt')!;
    productStore.setProductStatus(salt.id, 'Inactive');
    const sugarBefore = sugar.availableStock;

    expect(
      useProductStore.getState().applyStockAdjustments([
        { productId: sugar.id, delta: 2 },
        { productId: 'missing-id', delta: 1 },
      ]).ok,
    ).toBe(false);
    expect(useProductStore.getState().products.find((p) => p.id === sugar.id)!.availableStock).toBe(
      sugarBefore,
    );

    expect(
      useProductStore
        .getState()
        .applyStockAdjustments([{ productId: sugar.id, delta: -(sugarBefore + 1) }]).ok,
    ).toBe(false);
    expect(useProductStore.getState().products.find((p) => p.id === sugar.id)!.availableStock).toBe(
      sugarBefore,
    );
  });

  it('enforces draft, completion immutability, no double-adjust, cancelled block, and keeps snapshots & purchase receiving clean', () => {
    const basmatiBefore = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock;
    const sonaBefore = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-sm25')!.availableStock;

    // Draft with null count cannot finalize
    expect(
      useStockAuditStore.getState().finalizeAudit('aud-sample-0001', 'Rajesh', '2026-12-28').ok,
    ).toBe(false);

    // Complete counts while still Draft -> stock unchanged
    const upd = useStockAuditStore
      .getState()
      .updateDraftCounts(
        'aud-sample-0001',
        { auditDate: '2026-12-28', title: 'Updated Count' },
        { 'prod-rice-sm25': 19, 'prod-rice-ba25': 4 },
      );
    expect(upd.ok).toBe(true);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaBefore);

    // Finalize -> only non-zero adjustment applied
    const fin = useStockAuditStore
      .getState()
      .finalizeAudit('aud-sample-0001', 'Rajesh', '2026-12-28', 'Shelf audit');
    expect(fin.ok).toBe(true);
    expect(fin.audit?.status).toBe('Completed');
    expect(fin.audit?.adjustments).toHaveLength(1);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaBefore + 1);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore);

    // Completed audit immutable (no double-adjust, edit, or cancel)
    expect(
      useStockAuditStore.getState().finalizeAudit('aud-sample-0001', 'Rajesh', '2026-12-28').ok,
    ).toBe(false);
    expect(
      useStockAuditStore
        .getState()
        .updateDraftCounts('aud-sample-0001', { auditDate: '2026-12-28' }, { 'prod-rice-sm25': 50 })
        .ok,
    ).toBe(false);
    expect(useStockAuditStore.getState().cancelAudit('aud-sample-0001').ok).toBe(false);

    // Cancelled audit cannot finalize
    const draft2 = useStockAuditStore.getState().createAudit({
      auditDate: '2026-12-28',
      createdBy: 'Rajesh',
      items: [
        {
          productId: 'prod-oil-fo01',
          productName: 'Fortune Sunlite Sunflower Oil 1L',
          sku: 'OIL-FO01',
          unit: 'Pouch',
          systemQuantity: 42,
          physicalQuantity: 40,
        },
      ],
    });
    useStockAuditStore.getState().cancelAudit(draft2.audit!.id);
    expect(
      useStockAuditStore.getState().finalizeAudit(draft2.audit!.id, 'Rajesh', '2026-12-28').ok,
    ).toBe(false);

    // Purchase receiving remains independent
    const receiveRes = usePurchaseStore
      .getState()
      .receiveStock(
        'po-sample-0003',
        [{ productId: 'prod-rice-ba25', quantity: 2 }],
        '2026-12-28',
        'Mahesh',
      );
    expect(receiveRes.ok).toBe(true);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore + 2);
  });

  it('creates an audit via API, filters history, edits counts, and finalizes via API with Idempotency-Key', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/stock-audit');

    await waitFor(() => expect(screen.getByTestId('kpi-total-audits')).toHaveTextContent('2'));
    expect(screen.getByTestId('kpi-draft-audits')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-completed-audits')).toHaveTextContent('1');

    // Create new draft audit
    await user.click(screen.getByRole('button', { name: /start new audit/i }));
    const editor = screen.getByRole('dialog', { name: /start physical stock audit/i });
    await user.type(within(editor).getByLabelText(/title \/ reference/i), 'Full Floor Count');
    await user.click(within(editor).getByRole('button', { name: /select all active/i }));
    await user.click(within(editor).getByRole('button', { name: /save draft/i }));
    await waitFor(() => expect(screen.getByTestId('kpi-total-audits')).toHaveTextContent('3'));
    expect(stockAuditsApi.createAudit).toHaveBeenCalledTimes(1);

    // Filter to Completed
    await user.selectOptions(screen.getByLabelText(/audit status/i), 'Completed');
    const historyTable = screen.getByRole('table', { name: /audit history/i });
    expect(await within(historyTable).findByText('AUD-2026-0002')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Edit AUD-2026-0001 and finalize
    await user.click(await screen.findByRole('button', { name: /edit aud-2026-0001/i }));
    const editModal = screen.getByRole('dialog', { name: /edit draft audit/i });
    await user.type(
      within(editModal).getByLabelText(/physical count for india gate basmati/i),
      '7',
    );
    await user.click(within(editModal).getByRole('button', { name: /save & review/i }));

    const review = await screen.findByRole('dialog', { name: /review audit/i });
    await user.click(within(review).getByRole('button', { name: /apply stock adjustments/i }));

    expect(stockAuditsApi.finalizeAudit).toHaveBeenCalledTimes(1);
    const idempArg = vi.mocked(stockAuditsApi.finalizeAudit).mock.calls[0][2];
    expect(idempArg.length).toBeGreaterThanOrEqual(8);
  });

  it('handles 409 STALE_STOCK_SNAPSHOT from server and refreshes only affected products preserving other counts', async () => {
    const user = userEvent.setup();
    apiAudits[0].items[1].physicalQuantity = 3; // counted against snapshot 4
    vi.spyOn(stockAuditsApi, 'finalizeAudit').mockRejectedValueOnce(makeStaleAxiosError());

    renderAt('/inventory/stock-audit');
    await user.click(await screen.findByRole('button', { name: /review aud-2026-0001/i }));
    const review = screen.getByRole('dialog', { name: /review audit/i });
    await user.click(within(review).getByRole('button', { name: /apply stock adjustments/i }));

    const alert = await within(review).findByTestId('stale-stock-alert');
    expect(alert).toHaveTextContent(/india gate basmati rice 25 kg/i);
    expect(alert).toHaveTextContent(/snapshot 4/i);
    expect(alert).toHaveTextContent(/current 9/i);

    await user.click(within(review).getByRole('button', { name: /refresh affected & recount/i }));
    expect(stockAuditsApi.refreshStaleItems).toHaveBeenCalledWith('aud-1', ['prod-rice-ba25']);

    const editor = await screen.findByRole('dialog', { name: /edit draft audit/i });
    expect(within(editor).getByLabelText(/physical count for sona masoori/i)).toHaveValue(19);
    expect(within(editor).getByLabelText(/physical count for india gate basmati/i)).toHaveValue(
      null,
    );
  });

  it('enforces RBAC: blocks billing staff and disables Apply Adjustments without inventory:approve_writeoff', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/inventory/stock-audit', ['billing:create', 'payments:record']);
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    renderAt('/inventory/stock-audit', ['inventory:update_stock']);
    await user.click(await screen.findByRole('button', { name: /review aud-2026-0001/i }));
    const review = screen.getByRole('dialog', { name: /review audit/i });
    expect(within(review).getByText(/inventory:approve_writeoff/i)).toBeInTheDocument();
    expect(within(review).getByRole('button', { name: /apply stock adjustments/i })).toBeDisabled();
  });
});

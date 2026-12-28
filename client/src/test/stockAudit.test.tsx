import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { usePurchaseStore } from '../features/purchases/store/usePurchaseStore';
import { parsePhysicalCountInput } from '../features/stock-audit/schemas/stockAuditSchemas';
import { useStockAuditStore } from '../features/stock-audit/store/useStockAuditStore';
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

describe('Physical Stock Audit & Stock Adjustment UI + POS Sync', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
    usePurchaseStore.getState().resetPurchases();
    useStockAuditStore.getState().resetAudits();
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
    expect(sum).toEqual({
      totalSelected: 4,
      countedCount: 3,
      uncountedCount: 1,
      matchedCount: 1,
      shortageCount: 1,
      excessCount: 1,
      discrepancyCount: 2,
      totalShortageQty: 3,
      totalExcessQty: 4,
    });
  });

  it('rejects missing, archived, and negative-resulting-stock adjustments atomically without partial mutation', () => {
    const productStore = useProductStore.getState();
    const sugar = productStore.products.find((p) => p.id === 'prod-sug-m30')!;
    const salt = productStore.products.find((p) => p.id === 'prod-ess-salt')!;
    productStore.setProductStatus(salt.id, 'Inactive');

    const sugarBefore = sugar.availableStock;

    // Missing product in batch -> sugar must NOT mutate
    expect(
      useProductStore.getState().applyStockAdjustments([
        { productId: sugar.id, delta: 2 },
        { productId: 'missing-id', delta: 1 },
      ]).ok,
    ).toBe(false);
    expect(useProductStore.getState().products.find((p) => p.id === sugar.id)!.availableStock).toBe(
      sugarBefore,
    );

    // Archived product in batch -> sugar must NOT mutate
    expect(
      useProductStore.getState().applyStockAdjustments([
        { productId: sugar.id, delta: 2 },
        { productId: salt.id, delta: 1 },
      ]).ok,
    ).toBe(false);
    expect(useProductStore.getState().products.find((p) => p.id === sugar.id)!.availableStock).toBe(
      sugarBefore,
    );

    // Negative resulting stock -> sugar must NOT mutate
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
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock; // 4
    const sonaBefore = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-sm25')!.availableStock; // 18

    // Draft AUD-SAMPLE-0001 has basmati uncounted (null) -> cannot finalize
    expect(
      useStockAuditStore.getState().finalizeAudit('aud-sample-0001', 'Rajesh', '2026-12-28').ok,
    ).toBe(false);

    // Complete counts: Sona = 19 (+1 excess), Basmati = 4 (matched -> no adjustment)
    const upd = useStockAuditStore
      .getState()
      .updateDraftCounts(
        'aud-sample-0001',
        { auditDate: '2026-12-28', title: 'Updated Count' },
        { 'prod-rice-sm25': 19, 'prod-rice-ba25': 4 },
      );
    expect(upd.ok).toBe(true);
    // Stock NOT changed while still Draft
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaBefore);

    // Finalize audit -> Sona becomes 19, Basmati stays 4, 1 adjustment recorded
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

    // Repeated finalization & edit/cancel on Completed audit MUST fail (no double-adjust)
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
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaBefore + 1);

    // Cancelled audit cannot be finalized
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

    // Historical snapshot preserved after live product rename
    const gd = useProductStore.getState().products.find((p) => p.id === 'prod-oil-gd15')!;
    useProductStore.getState().updateProduct(gd.id, {
      name: 'Gold Drop Renamed Oil',
      sku: gd.sku,
      category: gd.category,
      purchasePricePaise: gd.purchasePricePaise,
      sellingPricePaise: gd.sellingPricePaise,
      taxRatePercent: gd.taxRatePercent,
      unit: gd.unit,
      lowStockThreshold: gd.lowStockThreshold,
    });
    const histAdj = useStockAuditStore
      .getState()
      .adjustmentHistory.find((a) => a.auditReference === 'AUD-SAMPLE-0002')!;
    expect(histAdj.productName).toBe('Gold Drop Refined Oil 15 kg');

    // Purchase receiving remains unaffected & adds on top cleanly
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

  it('creates an audit with Select All Active, saves/reviews/applies adjustments, filters history, and syncs POS', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/stock-audit');

    expect(screen.getByTestId('kpi-total-audits')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-draft-audits')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-completed-audits')).toHaveTextContent('1');

    // Create new audit using search + Select All Active
    await user.click(screen.getByRole('button', { name: /start new audit/i }));
    const editor = screen.getByRole('dialog', { name: /start physical stock audit/i });
    await user.type(within(editor).getByLabelText(/title \/ reference/i), 'Full Floor Count');
    await user.click(within(editor).getByRole('button', { name: /select all active/i }));

    // Save draft with uncounted items allowed; Save & Review blocked when uncounted
    await user.click(within(editor).getByRole('button', { name: /save & review/i }));
    expect(within(editor).getByRole('alert')).toHaveTextContent(/remaining/i);

    await user.click(within(editor).getByRole('button', { name: /save draft/i }));
    expect(screen.getByTestId('kpi-total-audits')).toHaveTextContent('3');

    // Filter to Completed -> only AUD-SAMPLE-0002 visible
    await user.selectOptions(screen.getByLabelText(/audit status/i), 'Completed');
    expect(
      within(screen.getByRole('table', { name: /audit history/i })).getByText('AUD-SAMPLE-0002'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: /audit history/i })).queryByText('AUD-SAMPLE-0001'),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Edit AUD-SAMPLE-0001, enter Basmati count = 7 (+3 excess over 4), save & review, apply!
    await user.click(screen.getByRole('button', { name: /edit aud-sample-0001/i }));
    const editModal = screen.getByRole('dialog', { name: /edit draft audit/i });
    await user.type(
      within(editModal).getByLabelText(/physical count for india gate basmati/i),
      '7',
    );
    await user.click(within(editModal).getByRole('button', { name: /save & review/i }));

    const review = screen.getByRole('dialog', { name: /review audit/i });
    await user.click(within(review).getByRole('button', { name: /apply stock adjustments/i }));

    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(7);

    // Navigate to POS -> India Gate Basmati Rice now shows 7 Bags!
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /new billing/i }));
    expect(screen.getByText(/\(7 bags\)/i)).toBeInTheDocument();
  });

  it('enforces RBAC: blocks billing staff and disables Apply Adjustments without inventory:approve_writeoff', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/inventory/stock-audit', ['billing:create', 'payments:record']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    // Inventory staff with update_stock only cannot click Apply Stock Adjustments
    renderAt('/inventory/stock-audit', ['inventory:update_stock']);
    await user.click(screen.getByRole('button', { name: /review aud-sample-0001/i }));
    const review = screen.getByRole('dialog', { name: /review audit/i });
    expect(within(review).getByText(/inventory:approve_writeoff/i)).toBeInTheDocument();
    expect(within(review).getByRole('button', { name: /apply stock adjustments/i })).toBeDisabled();
  });

  it('rejects finalization when any product stock changed after snapshot, preserves unaffected counts on refresh, and succeeds after recount', async () => {
    const user = userEvent.setup();
    const sonaStart = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-sm25')!.availableStock; // 18
    const basmatiStart = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock; // 4

    // Complete counts on Draft AUD-SAMPLE-0001 (Sona: 19 [+1], Basmati: 3 [-1])
    useStockAuditStore
      .getState()
      .updateDraftCounts(
        'aud-sample-0001',
        { auditDate: '2026-12-28' },
        { 'prod-rice-sm25': 19, 'prod-rice-ba25': 3 },
      );

    // Simulate concurrent purchase receiving increasing ONLY Basmati stock from 4 -> 9
    const receiveRes = usePurchaseStore
      .getState()
      .receiveStock(
        'po-sample-0003',
        [{ productId: 'prod-rice-ba25', quantity: 5 }],
        '2026-12-28',
        'Mahesh',
      );
    expect(receiveRes.ok).toBe(true);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 5); // 9

    // Direct store finalization MUST reject, modify NO product, keep audit Draft, and list Basmati
    const rejectRes = useStockAuditStore
      .getState()
      .finalizeAudit('aud-sample-0001', 'Rajesh', '2026-12-28');
    expect(rejectRes.ok).toBe(false);
    expect(rejectRes.staleItems).toHaveLength(1);
    expect(rejectRes.staleItems?.[0]).toMatchObject({
      productId: 'prod-rice-ba25',
      snapshotQty: 4,
      currentQty: 9,
    });
    expect(
      useStockAuditStore.getState().audits.find((a) => a.id === 'aud-sample-0001')!.status,
    ).toBe('Draft');
    // Sona MUST NOT have been adjusted either (atomic rejection)
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaStart);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 5);

    // Product-store atomic expectedSystemQty check also blocks partial mutation directly
    expect(
      useProductStore.getState().applyStockAdjustments([
        { productId: 'prod-rice-sm25', delta: 1, expectedSystemQty: sonaStart },
        { productId: 'prod-rice-ba25', delta: -1, expectedSystemQty: basmatiStart },
      ]).ok,
    ).toBe(false);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(sonaStart);

    // UI flow: Review modal displays stale alert, disables Apply, refreshes ONLY affected product
    renderAt('/inventory/stock-audit');
    await user.click(screen.getByRole('button', { name: /review aud-sample-0001/i }));
    const review = screen.getByRole('dialog', { name: /review audit/i });
    const alert = within(review).getByTestId('stale-stock-alert');
    expect(alert).toHaveTextContent(/india gate basmati rice 25 kg/i);
    expect(alert).toHaveTextContent(/snapshot 4/i);
    expect(alert).toHaveTextContent(/current 9/i);
    expect(within(review).getByRole('button', { name: /apply stock adjustments/i })).toBeDisabled();

    await user.click(within(review).getByRole('button', { name: /refresh affected & recount/i }));

    // Editor opens with Sona preserved (19) and Basmati cleared ('') for recounting!
    const editor = screen.getByRole('dialog', { name: /edit draft audit/i });
    const sonaInput = within(editor).getByLabelText(/physical count for sona masoori/i);
    const basmatiInput = within(editor).getByLabelText(/physical count for india gate basmati/i);
    expect(sonaInput).toHaveValue(19);
    expect(basmatiInput).toHaveValue(null);

    // Recount Basmati = 8 (-1 from refreshed system qty 9), then Save & Review -> Apply
    await user.type(basmatiInput, '8');
    await user.click(within(editor).getByRole('button', { name: /save & review/i }));

    const review2 = screen.getByRole('dialog', { name: /review audit/i });
    expect(within(review2).queryByTestId('stale-stock-alert')).not.toBeInTheDocument();
    await user.click(within(review2).getByRole('button', { name: /apply stock adjustments/i }));

    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-sm25')!.availableStock,
    ).toBe(19);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(8);
    expect(
      useStockAuditStore.getState().audits.find((a) => a.id === 'aud-sample-0001')!.status,
    ).toBe('Completed');
  });
});

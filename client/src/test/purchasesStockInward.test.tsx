import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { usePurchaseStore } from '../features/purchases/store/usePurchaseStore';
import {
  calculatePurchaseTotals,
  computePurchaseSummary,
} from '../features/purchases/utils/purchaseCalculations';
import type { PermissionCode } from '../types/auth';

vi.mock('../features/products/api/productsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/products/api/productsApi')>();
  return {
    ...actual,
    productsApi: {
      ...actual.productsApi,
      listCategories: vi.fn(async () => []),
      listProducts: vi.fn(async () => {
        const products = useProductStore.getState().products;
        return {
          items: products,
          pagination: { page: 1, limit: 100, totalItems: products.length, totalPages: 1 },
          summary: {
            total: products.length,
            inStock: products.filter((p) => p.availableStock > p.lowStockThreshold).length,
            lowStock: products.filter(
              (p) => p.availableStock > 0 && p.availableStock <= p.lowStockThreshold,
            ).length,
            outOfStock: products.filter((p) => p.availableStock === 0).length,
            inactiveCount: 0,
          },
        };
      }),
    },
  };
});

vi.mock('../features/purchases/api/purchasesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/purchases/api/purchasesApi')>();
  return {
    ...actual,
    purchasesApi: {
      ...actual.purchasesApi,
      listPurchases: vi.fn(async (query) => {
        const all = usePurchaseStore.getState().purchases;
        const q = query?.search?.trim().toLowerCase() ?? '';
        const filtered = all.filter((po) => {
          if (query?.paymentStatus && po.paymentStatus !== query.paymentStatus) return false;
          if (query?.stockStatus && po.stockStatus !== query.stockStatus) return false;
          if (query?.fromDate && po.purchaseDate < query.fromDate) return false;
          if (query?.toDate && po.purchaseDate > query.toDate) return false;
          if (!q) return true;
          return (
            po.purchaseReference.toLowerCase().includes(q) ||
            po.supplierName.toLowerCase().includes(q) ||
            (po.supplierInvoiceRef?.toLowerCase().includes(q) ?? false)
          );
        });
        const page = query?.page ?? 1;
        const limit = query?.limit ?? 5;
        const start = (page - 1) * limit;
        return {
          items: filtered.slice(start, start + limit),
          pagination: {
            page,
            limit,
            totalItems: filtered.length,
            totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
          },
          summary: computePurchaseSummary(all),
        };
      }),
      createPurchase: vi.fn(async (payload) => {
        const products = useProductStore.getState().products;
        const res = usePurchaseStore.getState().createPurchase({
          ...payload,
          createdBy: 'Mahesh Gowda',
          items: payload.items.map(
            (line: {
              productId: string;
              quantityOrdered: number;
              unitPurchasePricePaise: number;
            }) => {
              const p = products.find((x) => x.id === line.productId)!;
              return {
                productId: line.productId,
                productName: p.name,
                sku: p.sku,
                unit: p.unit,
                quantityOrdered: line.quantityOrdered,
                unitPurchasePricePaise: line.unitPurchasePricePaise,
                taxRatePercent: p.taxRatePercent,
              };
            },
          ),
        });
        if (!res.ok || !res.purchase) throw new Error(res.error ?? 'Failed');
        return res.purchase;
      }),
      receivePurchase: vi.fn(async (id, payload) => {
        const res = usePurchaseStore
          .getState()
          .receiveStock(id, payload.lines, payload.receivedDate, 'Mahesh Gowda', payload.notes);
        if (!res.ok || !res.purchase) throw new Error(res.error ?? 'Failed');
        return {
          purchase: res.purchase,
          movementsCreated: payload.lines.length,
          replayed: false,
        };
      }),
      cancelPurchase: vi.fn(async (id) => {
        const res = usePurchaseStore.getState().cancelPurchase(id);
        if (!res.ok || !res.purchase) throw new Error(res.error ?? 'Failed');
        return res.purchase;
      }),
    },
  };
});

const renderAt = (path: string, permissions: PermissionCode[] = ['app:full_access']) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'u1',
      fullName: 'Mahesh Gowda',
      username: 'mahesh.inv',
      phone: '9741556677',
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
      deviceLabel: 'Warehouse 1',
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

describe('Stock Inward & Purchase Management UI + POS Sync', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
    usePurchaseStore.getState().resetPurchases();
  });

  it('calculates subtotal, proportional discount, GST, and grand total strictly in integer paise', () => {
    const totals = calculatePurchaseTotals(
      [
        { quantityOrdered: 10, unitPurchasePricePaise: 200000, taxRatePercent: 5 }, // ₹20,000
        { quantityOrdered: 5, unitPurchasePricePaise: 100000, taxRatePercent: 12 }, // ₹5,000
      ],
      100000, // ₹1,000 discount
    );

    expect(totals.subtotalPaise).toBe(2500000);
    expect(totals.discountPaise).toBe(100000);
    expect(totals.taxableAmountPaise).toBe(2400000);
    // Line 1: ₹20k - ₹800 = ₹19,200 @ 5% = ₹960 (96000)
    // Line 2: ₹5k - ₹200 = ₹4,800 @ 12% = ₹576 (57600)
    expect(totals.taxPaise).toBe(153600);
    expect(totals.grandTotalPaise).toBe(2553600);
    expect(Number.isInteger(totals.grandTotalPaise)).toBe(true);
  });

  it('enforces store guards: no stock added on create, duplicate merge, no over-receive, no double-receive, no receive on cancelled', () => {
    const basmatiBefore = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock;

    // Create purchase with duplicate lines -> merged cleanly, stock untouched
    const created = usePurchaseStore.getState().createPurchase({
      supplierName: 'Metro Wholesale',
      supplierPhone: '9876543210',
      purchaseDate: '2026-12-28',
      discountPaise: 0,
      amountPaidPaise: 0,
      initialStatus: 'Pending',
      createdBy: 'Mahesh Gowda',
      items: [
        {
          productId: 'prod-rice-ba25',
          productName: 'India Gate Basmati Rice 25 kg',
          sku: 'RICE-BA25',
          unit: 'Bag',
          quantityOrdered: 3,
          unitPurchasePricePaise: 248000,
          taxRatePercent: 5,
        },
        {
          productId: 'prod-rice-ba25',
          productName: 'India Gate Basmati Rice 25 kg',
          sku: 'RICE-BA25',
          unit: 'Bag',
          quantityOrdered: 2,
          unitPurchasePricePaise: 248000,
          taxRatePercent: 5,
        },
      ],
    });

    expect(created.ok).toBe(true);
    expect(created.purchase?.items).toHaveLength(1);
    expect(created.purchase?.items[0].quantityOrdered).toBe(5);
    expect(created.purchase?.paymentStatus).toBe('Unpaid');
    expect(created.purchase?.stockStatus).toBe('Pending');
    // Stock MUST NOT increase on creation!
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore);

    const poId = created.purchase!.id;

    // Over-receiving blocked
    expect(
      usePurchaseStore
        .getState()
        .receiveStock(poId, [{ productId: 'prod-rice-ba25', quantity: 6 }], '2026-12-28', 'Mahesh')
        .ok,
    ).toBe(false);

    // Partial receive 2 bags -> stock +2, paymentStatus still Unpaid!
    const partRes = usePurchaseStore
      .getState()
      .receiveStock(poId, [{ productId: 'prod-rice-ba25', quantity: 2 }], '2026-12-28', 'Mahesh');
    expect(partRes.ok).toBe(true);
    expect(partRes.purchase?.stockStatus).toBe('Partially Received');
    expect(partRes.purchase?.paymentStatus).toBe('Unpaid');
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore + 2);

    // Receive remaining 3 bags -> Received, stock +5 total
    const finalRes = usePurchaseStore
      .getState()
      .receiveStock(poId, [{ productId: 'prod-rice-ba25', quantity: 3 }], '2026-12-28', 'Mahesh');
    expect(finalRes.ok).toBe(true);
    expect(finalRes.purchase?.stockStatus).toBe('Received');
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore + 5);

    // Repeated receive MUST fail and NOT double-increase stock
    const dupRes = usePurchaseStore
      .getState()
      .receiveStock(poId, [{ productId: 'prod-rice-ba25', quantity: 1 }], '2026-12-28', 'Mahesh');
    expect(dupRes.ok).toBe(false);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiBefore + 5);

    // Cancelled purchase cannot receive stock
    expect(
      usePurchaseStore
        .getState()
        .receiveStock(
          'po-sample-0001',
          [{ productId: 'prod-atta-10', quantity: 1 }],
          '2026-12-28',
          'Mahesh',
        ).ok,
    ).toBe(false);
  });

  it('renders KPIs, supports search and filters, preserves detail snapshots after product edit', async () => {
    const user = userEvent.setup();

    // Edit Gold Drop product name AFTER initial purchase snapshot exists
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

    renderAt('/inventory/purchases');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-purchases')).toHaveTextContent('3');
    });
    expect(screen.getByTestId('kpi-pending-purchases')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-received-purchases')).toHaveTextContent('1');

    // View PO-SAMPLE-0004 detail modal -> snapshot preserves original name
    await user.click(screen.getByRole('button', { name: /view po-sample-0004/i }));
    const detail = screen.getByRole('dialog', { name: /po-sample-0004/i });
    expect(within(detail).getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(within(detail).queryByText('Gold Drop Renamed Oil')).not.toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: /^close$/i }));

    // Search and filters
    await user.selectOptions(screen.getByLabelText(/stock status/i), 'Cancelled');
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('PO-SAMPLE-0001')).toBeInTheDocument();
      expect(
        within(screen.getByRole('table')).queryByText('PO-SAMPLE-0002'),
      ).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.type(screen.getByLabelText(/search purchases/i), 'Cauvery');
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('PO-SAMPLE-0003')).toBeInTheDocument();
      expect(
        within(screen.getByRole('table')).queryByText('PO-SAMPLE-0004'),
      ).not.toBeInTheDocument();
    });
  });

  it('creates a purchase via modal, receives stock into canonical store, and updates POS stock live', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/purchases');

    // Toor Dal (prod-dal-td01) starts Out of Stock (0) on PO-SAMPLE-0002 (20 ordered, 0 received)
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-dal-td01')!.availableStock,
    ).toBe(0);

    // Create a new purchase via UI modal (validates required fields first)
    await user.click(screen.getByRole('button', { name: /new purchase/i }));
    const createModal = screen.getByRole('dialog', { name: /create purchase/i });
    await user.click(within(createModal).getByRole('button', { name: /save purchase order/i }));
    expect(within(createModal).getByRole('alert')).toHaveTextContent(/at least 2 characters/i);

    await user.type(within(createModal).getByLabelText(/supplier name/i), 'Kaveri Oils');
    await user.type(within(createModal).getByLabelText(/supplier phone/i), '9876543210');
    await user.click(within(createModal).getByRole('button', { name: /toor dal 1 kg pack/i }));
    await user.click(within(createModal).getByRole('button', { name: /save purchase order/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-purchases')).toHaveTextContent('4');
    });

    // Receive stock for PO-SAMPLE-0002 (20 Toor Dal packs + 8 Sugar bags)
    await user.click(screen.getByRole('button', { name: /receive stock for po-sample-0002/i }));
    const receiveModal = screen.getByRole('dialog', { name: /receive stock/i });

    // Over-receive validation
    const dalInput = within(receiveModal).getByLabelText(/receive quantity for toor dal/i);
    await user.clear(dalInput);
    await user.type(dalInput, '99');
    await user.click(within(receiveModal).getByRole('button', { name: /confirm stock receipt/i }));
    expect(within(receiveModal).getByRole('alert')).toHaveTextContent(/only 20 remaining/i);

    await user.click(within(receiveModal).getByRole('button', { name: /receive all remaining/i }));
    await user.click(within(receiveModal).getByRole('button', { name: /confirm stock receipt/i }));

    await waitFor(() => {
      expect(
        useProductStore.getState().products.find((p) => p.id === 'prod-dal-td01')!.availableStock,
      ).toBe(20);
    });

    // Navigate to New Billing POS -> Toor Dal is now In Stock (20 Packs) and Addable!
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /new billing/i }));
    await waitFor(() => {
      expect(screen.getByText(/in stock \(20 packs\)/i)).toBeInTheDocument();
    });
  });

  it('enforces RBAC: blocks billing-only staff and hides Receive for manage-products-only staff', () => {
    const { unmount } = renderAt('/inventory/purchases', ['billing:create', 'payments:record']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    renderAt('/inventory/purchases', ['inventory:manage_products']);
    expect(screen.getByRole('heading', { name: /stock inward & purchases/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /receive stock for po-sample-0002/i }),
    ).not.toBeInTheDocument();
  });
});

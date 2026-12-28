import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { INITIAL_PRODUCTS } from '../features/products/data/mockProducts';
import { useProductStore } from '../features/products/store/useProductStore';
import type {
  CreateProductInput,
  Product,
  ProductCategoryRecord,
  ProductListQuery,
  UpdateProductInput,
} from '../features/products/types';

// Stateful in-memory fake mirroring the Phase 3 Task 2 backend contract.
let fakeCategories: ProductCategoryRecord[] = [];
let fakeProducts: Product[] = [];
let shouldFailNextList = false;

const seedFakeBackend = () => {
  const names = ['Edible Oils', 'Rice & Grains', 'Sugar & Pulses', 'Dairy & Essentials'];
  fakeCategories = names.map((name, idx) => ({
    id: `cat-${idx + 1}`,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    isActive: true,
    productCount: 0,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  }));
  const catByName = new Map(fakeCategories.map((c) => [c.name, c.id]));
  fakeProducts = INITIAL_PRODUCTS.map((p) => ({
    ...p,
    categoryId: catByName.get(p.category) ?? 'cat-1',
  }));
  shouldFailNextList = false;
};

const apiError = (status: number, code: string, message: string) => ({
  isAxiosError: true,
  response: { status, data: { success: false, error: { code, message } } },
  message,
});

vi.mock('../features/products/api/productsApi', () => ({
  productsApi: {
    listCategories: vi.fn(async () => {
      const counts = new Map<string, number>();
      for (const p of fakeProducts) {
        if (p.categoryId) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
      }
      return fakeCategories.map((c) => ({ ...c, productCount: counts.get(c.id) ?? 0 }));
    }),
    createCategory: vi.fn(async ({ name }: { name: string }) => {
      const trimmed = name.trim();
      if (fakeCategories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
        throw apiError(409, 'DUPLICATE_CATEGORY', `A category named "${trimmed}" already exists.`);
      }
      const created: ProductCategoryRecord = {
        id: `cat-${fakeCategories.length + 1}`,
        name: trimmed,
        slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        isActive: true,
        productCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      fakeCategories.push(created);
      return created;
    }),
    updateCategory: vi.fn(async (id: string, { name }: { name: string }) => {
      const idx = fakeCategories.findIndex((c) => c.id === id);
      if (idx === -1) throw apiError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      const next = { ...fakeCategories[idx], name: name.trim() };
      fakeCategories[idx] = next;
      fakeProducts = fakeProducts.map((p) =>
        p.categoryId === id ? { ...p, category: next.name } : p,
      );
      return next;
    }),
    setCategoryStatus: vi.fn(async (id: string, isActive: boolean) => {
      const idx = fakeCategories.findIndex((c) => c.id === id);
      if (idx === -1) throw apiError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      const next = { ...fakeCategories[idx], isActive };
      fakeCategories[idx] = next;
      return next;
    }),
    deleteCategory: vi.fn(async (id: string) => {
      const count = fakeProducts.filter((p) => p.categoryId === id).length;
      if (count > 0) {
        throw apiError(
          409,
          'CATEGORY_IN_USE',
          `Cannot delete category because ${count} product(s) are assigned to it.`,
        );
      }
      fakeCategories = fakeCategories.filter((c) => c.id !== id);
    }),
    listProducts: vi.fn(async (query?: ProductListQuery) => {
      if (shouldFailNextList) {
        shouldFailNextList = false;
        throw apiError(500, 'SERVER_ERROR', 'Unable to load products from server.');
      }

      const summary = { total: 0, inStock: 0, lowStock: 0, outOfStock: 0, inactiveCount: 0 };
      for (const p of fakeProducts) {
        if (p.status !== 'Active') {
          summary.inactiveCount += 1;
          continue;
        }
        summary.total += 1;
        if (p.availableStock <= 0) summary.outOfStock += 1;
        else if (p.availableStock <= p.lowStockThreshold) summary.lowStock += 1;
        else summary.inStock += 1;
      }

      const q = query?.search?.trim().toLowerCase() ?? '';
      const filtered = fakeProducts
        .filter((p) => {
          if (!query?.status || query.status === 'ACTIVE') return p.status === 'Active';
          if (query.status === 'INACTIVE') return p.status === 'Inactive';
          return true;
        })
        .filter((p) => (query?.categoryId ? p.categoryId === query.categoryId : true))
        .filter((p) => {
          if (query?.stockStatus === 'OUT_OF_STOCK') return p.availableStock === 0;
          if (query?.stockStatus === 'LOW_STOCK') {
            return p.availableStock > 0 && p.availableStock <= p.lowStockThreshold;
          }
          if (query?.stockStatus === 'IN_STOCK') return p.availableStock > p.lowStockThreshold;
          return true;
        })
        .filter((p) =>
          q
            ? p.name.toLowerCase().includes(q) ||
              p.sku.toLowerCase().includes(q) ||
              (p.barcode?.toLowerCase().includes(q) ?? false)
            : true,
        )
        .sort((a, b) => {
          const dir = query?.sortOrder === 'desc' ? -1 : 1;
          if (query?.sortBy === 'price') return (a.sellingPricePaise - b.sellingPricePaise) * dir;
          if (query?.sortBy === 'stock') return (a.availableStock - b.availableStock) * dir;
          return a.name.localeCompare(b.name) * dir;
        });

      const page = query?.page ?? 1;
      const limit = query?.limit ?? 10;
      const start = (page - 1) * limit;
      return {
        items: filtered.slice(start, start + limit),
        pagination: {
          page,
          limit,
          totalItems: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
        summary,
      };
    }),
    createProduct: vi.fn(async (input: CreateProductInput) => {
      const sku = input.sku.trim().toUpperCase();
      if (fakeProducts.some((p) => p.sku.toUpperCase() === sku)) {
        throw apiError(409, 'DUPLICATE_SKU', `A product with SKU "${sku}" already exists.`);
      }
      const cat = fakeCategories.find((c) => c.id === input.categoryId);
      const created: Product = {
        id: `prod-api-${fakeProducts.length + 1}`,
        name: input.name,
        sku,
        barcode: input.barcode,
        categoryId: input.categoryId,
        category: cat?.name ?? input.category,
        description: input.description,
        purchasePricePaise: input.purchasePricePaise,
        sellingPricePaise: input.sellingPricePaise,
        taxRatePercent: input.taxRatePercent,
        unit: input.unit,
        availableStock: input.openingStock,
        lowStockThreshold: input.lowStockThreshold,
        status: 'Active',
        createdAt: '2026-12-28',
      };
      fakeProducts = [created, ...fakeProducts];
      return created;
    }),
    updateProduct: vi.fn(async (id: string, input: UpdateProductInput) => {
      const idx = fakeProducts.findIndex((p) => p.id === id);
      if (idx === -1) throw apiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      const cur = fakeProducts[idx];
      const cat = fakeCategories.find((c) => c.id === input.categoryId);
      const updated: Product = {
        ...cur,
        name: input.name,
        sku: input.sku.toUpperCase(),
        barcode: input.barcode,
        categoryId: input.categoryId ?? cur.categoryId,
        category: cat?.name ?? input.category,
        description: input.description,
        purchasePricePaise: input.purchasePricePaise,
        sellingPricePaise: input.sellingPricePaise,
        taxRatePercent: input.taxRatePercent,
        unit: input.unit,
        lowStockThreshold: input.lowStockThreshold,
      };
      fakeProducts[idx] = updated;
      return updated;
    }),
    setProductStatus: vi.fn(async (id: string, status: 'Active' | 'Inactive') => {
      const idx = fakeProducts.findIndex((p) => p.id === id);
      if (idx === -1) throw apiError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      const updated: Product = { ...fakeProducts[idx], status };
      fakeProducts[idx] = updated;
      return updated;
    }),
  },
}));

const renderAt = (path: string) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'u1',
      fullName: 'Rajesh Sharma',
      username: 'rajesh.owner',
      phone: '9876543210',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: {
      id: 'b1',
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    },
    role: { key: 'OWNER', name: 'Owner / Administrator' },
    permissions: ['app:full_access'],
    session: {
      id: 's1',
      deviceLabel: 'Counter 1',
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

describe('Products & Inventory Management UI (API-backed) + POS Sync', () => {
  beforeEach(() => {
    seedFakeBackend();
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
  });

  it('shows error banner on API failure and recovers cleanly via Retry', async () => {
    shouldFailNextList = true;
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to load products/i);
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('9');
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lists products with live KPI counts and supports server search by name, SKU, and barcode', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('9');
    });
    expect(screen.getByTestId('kpi-in-stock')).toHaveTextContent('6');
    expect(screen.getByTestId('kpi-low-stock')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-out-of-stock')).toHaveTextContent('1');

    const search = screen.getByLabelText(/search products by name, sku, or barcode/i);

    await user.type(search, '8901234560011');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
      expect(within(table).queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();
    });

    await user.clear(search);
    await user.type(search, 'RICE-BA25');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();
      expect(within(table).queryByText('Gold Drop Refined Oil 15 kg')).not.toBeInTheDocument();
    });
  });

  it('filters by category and stock status, sorts, clears filters, and paginates', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(screen.getByRole('table')).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText(/rows per page/i), '5');
    await waitFor(() => {
      expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => {
      expect(screen.getByText(/page 2 of 2/i)).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText(/filter by category/i), 'cat-3');
    await user.selectOptions(screen.getByLabelText(/filter by stock status/i), 'Out of Stock');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Toor Dal 1 kg Pack')).toBeInTheDocument();
      expect(within(table).queryByText('Sugar 50 kg (M-30 Grade)')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.selectOptions(screen.getByLabelText(/sort products/i), 'price-desc');
    await waitFor(() => {
      const firstRow = within(screen.getByRole('table')).getAllByRole('row')[1];
      expect(within(firstRow).getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();
    });
  });

  it('manages categories (create, block delete when in use, delete empty)', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /manage categories/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /manage categories/i }));
    const dialog = screen.getByRole('dialog', { name: /manage categories/i });

    // Deleting a category with products shows backend conflict error
    await user.click(within(dialog).getByRole('button', { name: /delete edible oils/i }));
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/assigned to it/i);
    });

    // Add new empty category & delete it cleanly
    await user.type(within(dialog).getByLabelText(/new category name/i), 'Beverages');
    await user.click(within(dialog).getByRole('button', { name: /add category/i }));
    await waitFor(() => {
      expect(within(dialog).getByText('Beverages')).toBeInTheDocument();
    });

    await user.click(within(dialog).getByRole('button', { name: /delete beverages/i }));
    await waitFor(() => {
      expect(within(dialog).queryByText('Beverages')).not.toBeInTheDocument();
    });
  });

  it('validates add product form, rejects selling < purchase and duplicate SKU, then adds product', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^add product$/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^add product$/i }));
    const dialog = screen.getByRole('dialog', { name: /add new product/i });

    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/product name/i), 'Groundnut Oil 5L');
    await user.type(within(dialog).getByLabelText(/^sku/i), 'OIL-GD15');
    await user.type(within(dialog).getByLabelText(/purchase price/i), '900');
    await user.type(within(dialog).getByLabelText(/selling price/i), '850');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /cannot be less than purchase price/i,
    );

    const sellInput = within(dialog).getByLabelText(/selling price/i);
    await user.clear(sellInput);
    await user.type(sellInput, '980');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/already exists/i);
    });

    const skuInput = within(dialog).getByLabelText(/^sku/i);
    await user.clear(skuInput);
    await user.type(skuInput, 'OIL-GN05');
    const stockInput = within(dialog).getByLabelText(/opening stock/i);
    await user.clear(stockInput);
    await user.type(stockInput, '12');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('10');
      expect(within(screen.getByRole('table')).getByText('Groundnut Oil 5L')).toBeInTheDocument();
    });
  });

  it('views and edits a product while keeping available stock read-only and preserving ID', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /view gold drop refined oil 15 kg/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /view gold drop refined oil 15 kg/i }));
    const viewDialog = screen.getByRole('dialog', { name: /gold drop refined oil 15 kg/i });
    expect(within(viewDialog).getByText('8901234560011')).toBeInTheDocument();

    await user.click(within(viewDialog).getByRole('button', { name: /edit product/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit product/i });
    expect(within(editDialog).getByLabelText(/available stock \(read-only\)/i)).toBeDisabled();

    const nameInput = within(editDialog).getByLabelText(/product name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Gold Drop Oil 15 kg Premium');
    await user.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const updated = fakeProducts.find((p) => p.sku === 'OIL-GD15');
      expect(updated?.name).toBe('Gold Drop Oil 15 kg Premium');
      expect(updated?.availableStock).toBe(24);
    });
  });

  it('archives a product cleanly and syncs catalogue changes immediately with New Billing POS', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /archive tata iodized salt 1 kg/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /archive tata iodized salt 1 kg/i }));
    const archiveDialog = screen.getByRole('dialog', { name: /archive tata iodized salt 1 kg/i });
    await user.click(within(archiveDialog).getByRole('button', { name: /archive product/i }));

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('8');
      expect(screen.queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText(/filter by product status/i), 'Inactive');
    await waitFor(() => {
      expect(
        within(screen.getByRole('table')).getByText('Tata Iodized Salt 1 kg'),
      ).toBeInTheDocument();
    });

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /new billing/i }));
    await waitFor(() => {
      expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    });
    expect(screen.queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();
  });
});

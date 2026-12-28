import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useProductStore } from '../features/products/store/useProductStore';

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

describe('Products & Inventory Management UI + POS Sync', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
  });

  it('lists products with live KPI counts and supports search by name, SKU, and barcode', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('9');
    expect(screen.getByTestId('kpi-in-stock')).toHaveTextContent('6');
    expect(screen.getByTestId('kpi-low-stock')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-out-of-stock')).toHaveTextContent('1');

    const search = screen.getByLabelText(/search products by name, sku, or barcode/i);

    await user.type(search, '8901234560011');
    const table = screen.getByRole('table');
    expect(within(table).getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(within(table).queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'RICE-BA25');
    expect(within(table).getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();
    expect(within(table).queryByText('Gold Drop Refined Oil 15 kg')).not.toBeInTheDocument();
  });

  it('filters by category and stock status, sorts, clears filters, and paginates', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    // Pagination check (9 items, 5 per page => 2 pages)
    await user.selectOptions(screen.getByLabelText(/rows per page/i), '5');
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/page 2 of 2/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/filter by category/i), 'Sugar & Pulses');
    await user.selectOptions(screen.getByLabelText(/filter by stock status/i), 'Out of Stock');
    const table = screen.getByRole('table');
    expect(within(table).getByText('Toor Dal 1 kg Pack')).toBeInTheDocument();
    expect(within(table).queryByText('Sugar 50 kg (M-30 Grade)')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.selectOptions(screen.getByLabelText(/sort products/i), 'price-desc');
    const firstRow = within(screen.getByRole('table')).getAllByRole('row')[1];
    expect(within(firstRow).getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();
  });

  it('validates add product form, rejects selling < purchase and duplicate SKU, then adds product', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    await user.click(screen.getByRole('button', { name: /^add product$/i }));
    const dialog = screen.getByRole('dialog', { name: /add new product/i });

    // Submit empty
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();

    // Selling < Purchase rejected
    await user.type(within(dialog).getByLabelText(/product name/i), 'Groundnut Oil 5L');
    await user.type(within(dialog).getByLabelText(/^sku/i), 'OIL-GD15');
    await user.type(within(dialog).getByLabelText(/purchase price/i), '900');
    await user.type(within(dialog).getByLabelText(/selling price/i), '850');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /cannot be less than purchase price/i,
    );

    // Fix price -> triggers duplicate SKU
    const sellInput = within(dialog).getByLabelText(/selling price/i);
    await user.clear(sellInput);
    await user.type(sellInput, '980');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/already exists/i);

    // Unique SKU succeeds
    const skuInput = within(dialog).getByLabelText(/^sku/i);
    await user.clear(skuInput);
    await user.type(skuInput, 'OIL-GN05');
    const stockInput = within(dialog).getByLabelText(/opening stock/i);
    await user.clear(stockInput);
    await user.type(stockInput, '12');
    await user.click(within(dialog).getByRole('button', { name: /^add product$/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('10');
    expect(within(screen.getByRole('table')).getByText('Groundnut Oil 5L')).toBeInTheDocument();
  });

  it('views and edits a product while keeping available stock read-only and preserving ID', async () => {
    const user = userEvent.setup();
    const originalId = useProductStore.getState().products.find((p) => p.sku === 'OIL-GD15')!.id;

    renderAt('/inventory/products');

    // View details
    await user.click(screen.getByRole('button', { name: /view gold drop refined oil 15 kg/i }));
    const viewDialog = screen.getByRole('dialog', { name: /gold drop refined oil 15 kg/i });
    expect(within(viewDialog).getByText('8901234560011')).toBeInTheDocument();

    // Jump to Edit from View modal
    await user.click(within(viewDialog).getByRole('button', { name: /edit product/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit product/i });
    expect(within(editDialog).getByLabelText(/available stock \(read-only\)/i)).toBeDisabled();

    const nameInput = within(editDialog).getByLabelText(/product name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Gold Drop Oil 15 kg Premium');
    await user.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    const updated = useProductStore.getState().products.find((p) => p.id === originalId);
    expect(updated?.name).toBe('Gold Drop Oil 15 kg Premium');
    expect(updated?.availableStock).toBe(24);
  });

  it('archives a product cleanly and syncs catalogue changes immediately with New Billing POS', async () => {
    const user = userEvent.setup();
    renderAt('/inventory/products');

    // Archive Tata Iodized Salt 1 kg
    await user.click(screen.getByRole('button', { name: /archive tata iodized salt 1 kg/i }));
    const archiveDialog = screen.getByRole('dialog', { name: /archive tata iodized salt 1 kg/i });
    await user.click(within(archiveDialog).getByRole('button', { name: /archive product/i }));

    expect(screen.getByTestId('kpi-total-products')).toHaveTextContent('8');
    expect(screen.queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();

    // Confirm record preserved under Archived Only
    await user.selectOptions(screen.getByLabelText(/filter by product status/i), 'Inactive');
    expect(
      within(screen.getByRole('table')).getByText('Tata Iodized Salt 1 kg'),
    ).toBeInTheDocument();

    // Navigate to New Billing POS — archived item MUST be hidden!
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /new billing/i }));
    expect(screen.queryByText('Tata Iodized Salt 1 kg')).not.toBeInTheDocument();
    expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
  });
});

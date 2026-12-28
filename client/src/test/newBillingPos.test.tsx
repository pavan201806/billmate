import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { INITIAL_CUSTOMERS } from '../features/customers/data/mockCustomers';
import { INITIAL_PRODUCTS } from '../features/products/data/mockProducts';
import { useProductStore } from '../features/products/store/useProductStore';

vi.mock('../features/customers/api/customersApi', () => ({
  customersApi: {
    listCustomers: vi.fn(async () => ({
      items: INITIAL_CUSTOMERS.map((c) => ({ ...c })),
      pagination: { page: 1, limit: 100, totalItems: INITIAL_CUSTOMERS.length, totalPages: 1 },
      summary: {
        total: INITIAL_CUSTOMERS.length,
        active: INITIAL_CUSTOMERS.length,
        inactiveCount: 0,
        wholesale: 3,
        retail: 1,
        withDues: 3,
        totalOutstandingPaise: 1440000,
      },
    })),
  },
}));

vi.mock('../features/products/api/productsApi', () => ({
  productsApi: {
    listCategories: vi.fn(async () =>
      ['Edible Oils', 'Rice & Grains', 'Sugar & Pulses', 'Dairy & Essentials'].map((name, idx) => ({
        id: `cat-${idx + 1}`,
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        isActive: true,
        productCount: 2,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })),
    ),
    listProducts: vi.fn(async () => ({
      items: INITIAL_PRODUCTS.map((p) => ({ ...p })),
      pagination: { page: 1, limit: 100, totalItems: INITIAL_PRODUCTS.length, totalPages: 1 },
      summary: {
        total: INITIAL_PRODUCTS.length,
        inStock: 6,
        lowStock: 2,
        outOfStock: 1,
        inactiveCount: 0,
      },
    })),
  },
}));

const renderPos = () => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'u1',
      fullName: 'Suresh Kumar',
      username: 'suresh.pos1',
      phone: '9880112233',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: {
      id: 'b1',
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    },
    role: { key: 'BILLING', name: 'Billing Staff' },
    permissions: ['billing:create', 'billing:view_history', 'payments:record'],
    session: {
      id: 's1',
      deviceLabel: 'Counter 1',
      rememberTerminal: false,
      lastActiveAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  });

  return render(
    <MemoryRouter initialEntries={['/billing/new']}>
      <AppRoutes />
    </MemoryRouter>,
  );
};

describe('New Billing (POS) Screen', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    useProductStore.getState().resetProducts();
  });

  it('searches products by name/SKU, filters by category, and disables out-of-stock products', async () => {
    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/search product by name or sku/i);
    await user.type(searchInput, 'OIL-GD15');
    expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(screen.queryByText('Sona Masoori Rice 25 kg')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.click(screen.getByRole('tab', { name: 'Sugar & Pulses' }));
    expect(screen.getByText('Sugar 50 kg (M-30 Grade)')).toBeInTheDocument();
    expect(screen.getByText('Toor Dal 1 kg Pack')).toBeInTheDocument();
    expect(screen.queryByText('Gold Drop Refined Oil 15 kg')).not.toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: /toor dal 1 kg pack is out of stock/i }),
    ).toBeDisabled();
  });

  it('adds items, updates quantity with stock cap, removes items, and clears cart', async () => {
    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add india gate basmati rice 25 kg to cart/i }),
      ).toBeInTheDocument();
    });

    const addBasmati = screen.getByRole('button', {
      name: /add india gate basmati rice 25 kg to cart/i,
    });
    await user.click(addBasmati);

    const increaseBtn = screen.getByRole('button', {
      name: /increase quantity for india gate basmati rice 25 kg/i,
    });
    await user.click(increaseBtn);
    await user.click(increaseBtn);
    await user.click(increaseBtn);

    expect(increaseBtn).toBeDisabled();
    expect(screen.getByText(/max available stock reached \(4\)/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /decrease quantity for india gate basmati rice 25 kg/i }),
    );
    expect(
      screen.getByLabelText(/^quantity for india gate basmati rice 25 kg$/i),
    ).toHaveTextContent('3');

    await user.click(screen.getByRole('button', { name: /add tata iodized salt 1 kg to cart/i }));
    await user.click(screen.getByRole('button', { name: /remove india gate basmati rice 25 kg/i }));
    expect(screen.queryByText(/max available stock/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear cart/i }));
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('selects customer by search, applies discount/tax, validates checkout, and shows review modal', async () => {
    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/add at least one product/i);

    await user.click(screen.getByRole('button', { name: /change customer/i }));
    await user.type(
      screen.getByLabelText(/search customer by name, phone, or code/i),
      '9876543210',
    );
    await user.click(screen.getByRole('button', { name: /ravi stores/i }));
    expect(screen.getByText('Previous Outstanding')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );

    const discountInput = screen.getByLabelText(/discount/i);
    await user.type(discountInput, '5000');
    expect(screen.getByRole('alert')).toHaveTextContent(/discount cannot exceed/i);

    await user.clear(discountInput);
    await user.type(discountInput, '400');
    expect(screen.getByTestId('pos-grand-total')).toHaveTextContent('₹2,100');

    await user.click(screen.getByRole('radio', { name: /upi/i }));

    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    const dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    expect(within(dialog).getByText(/frontend preview only/i)).toBeInTheDocument();
    expect(within(dialog).getByText('Ravi Stores')).toBeInTheDocument();
    expect(within(dialog).getByText('UPI')).toBeInTheDocument();
    expect(within(dialog).getByText('₹2,100')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /back to bill/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

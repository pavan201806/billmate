import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { INITIAL_CUSTOMERS } from '../features/customers/data/mockCustomers';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { INITIAL_PRODUCTS } from '../features/products/data/mockProducts';
import { useProductStore } from '../features/products/store/useProductStore';
import type {
  CreateCustomerInput,
  Customer,
  CustomerListQuery,
  UpdateCustomerInput,
} from '../features/customers/types';
import type { PermissionCode } from '../types/auth';

let fakeCustomers: Customer[] = [];
let shouldFailNextList = false;
let nextAutoCode = 2000;

const seedFakeCustomers = () => {
  fakeCustomers = INITIAL_CUSTOMERS.map((c) => ({
    ...c,
    openingBalancePaise: c.outstandingBalancePaise,
  }));
  shouldFailNextList = false;
  nextAutoCode = 2000;
};

const apiError = (status: number, code: string, message: string) => ({
  isAxiosError: true,
  response: { status, data: { success: false, error: { code, message } } },
  message,
});

vi.mock('../features/products/api/productsApi', () => ({
  productsApi: {
    listCategories: vi.fn(async () => []),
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

vi.mock('../features/customers/api/customersApi', () => ({
  customersApi: {
    listCustomers: vi.fn(async (query?: CustomerListQuery) => {
      if (shouldFailNextList) {
        shouldFailNextList = false;
        throw apiError(500, 'SERVER_ERROR', 'Unable to load customers from server.');
      }

      const summary = {
        total: 0,
        active: 0,
        inactiveCount: 0,
        wholesale: 0,
        retail: 0,
        withDues: 0,
        totalOutstandingPaise: 0,
      };
      for (const c of fakeCustomers) {
        if (c.status !== 'Active') {
          summary.inactiveCount += 1;
          continue;
        }
        summary.total += 1;
        summary.active += 1;
        if (c.customerType === 'Wholesale') summary.wholesale += 1;
        else summary.retail += 1;
        if (c.outstandingBalancePaise > 0) {
          summary.withDues += 1;
          summary.totalOutstandingPaise += c.outstandingBalancePaise;
        }
      }

      const q = query?.search?.trim().toLowerCase() ?? '';
      const filtered = fakeCustomers
        .filter((c) => {
          if (!query?.status || query.status === 'ACTIVE') return c.status === 'Active';
          if (query.status === 'INACTIVE') return c.status === 'Inactive';
          return true;
        })
        .filter((c) => {
          if (query?.customerType === 'WHOLESALE') return c.customerType === 'Wholesale';
          if (query?.customerType === 'RETAIL') return c.customerType === 'Retail';
          return true;
        })
        .filter((c) => {
          if (query?.balanceStatus === 'DUE') return c.outstandingBalancePaise > 0;
          if (query?.balanceStatus === 'SETTLED') return c.outstandingBalancePaise === 0;
          return true;
        })
        .filter((c) =>
          q
            ? c.name.toLowerCase().includes(q) ||
              c.phone.toLowerCase().includes(q) ||
              c.customerCode.toLowerCase().includes(q)
            : true,
        )
        .sort((a, b) => a.name.localeCompare(b.name));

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
    createCustomer: vi.fn(async (input: CreateCustomerInput) => {
      const code = input.customerCode?.trim().toUpperCase() || `CUST-${nextAutoCode++}`;
      if (fakeCustomers.some((c) => c.customerCode.toUpperCase() === code)) {
        throw apiError(
          409,
          'DUPLICATE_CUSTOMER_CODE',
          `A customer with code "${code}" already exists.`,
        );
      }
      if (fakeCustomers.some((c) => c.phone === input.phone)) {
        throw apiError(
          409,
          'DUPLICATE_PHONE',
          `A customer with phone "${input.phone}" already exists.`,
        );
      }
      const opening = input.openingBalancePaise ?? 0;
      const created: Customer = {
        id: `cust-api-${fakeCustomers.length + 1}`,
        customerCode: code,
        name: input.name,
        phone: input.phone,
        email: input.email,
        customerType: input.customerType,
        address: input.address,
        gstin: input.gstin,
        creditLimitPaise: input.creditLimitPaise,
        openingBalancePaise: opening,
        outstandingBalancePaise: opening,
        status: 'Active',
        createdAt: '2026-12-28',
        updatedAt: '2026-12-28',
      };
      fakeCustomers = [created, ...fakeCustomers];
      return created;
    }),
    updateCustomer: vi.fn(async (id: string, input: UpdateCustomerInput) => {
      const idx = fakeCustomers.findIndex((c) => c.id === id);
      if (idx === -1) throw apiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
      const updated: Customer = {
        ...fakeCustomers[idx],
        ...input,
        customerCode: input.customerCode.toUpperCase(),
        updatedAt: '2026-12-28',
      };
      fakeCustomers[idx] = updated;
      return updated;
    }),
    setCustomerStatus: vi.fn(async (id: string, status: 'Active' | 'Inactive') => {
      const idx = fakeCustomers.findIndex((c) => c.id === id);
      if (idx === -1) throw apiError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
      const updated: Customer = { ...fakeCustomers[idx], status, updatedAt: '2026-12-28' };
      fakeCustomers[idx] = updated;
      return updated;
    }),
  },
}));

const renderAt = (path: string, permissions: PermissionCode[] = ['app:full_access']) => {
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
    role: { key: permissions.includes('app:full_access') ? 'OWNER' : 'BILLING', name: 'Staff' },
    permissions,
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

describe('Customer Management UI (API-backed), Store & POS Integration', () => {
  beforeEach(() => {
    seedFakeCustomers();
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    useProductStore.getState().resetProducts();
  });

  it('enforces store compatibility invariants: unique code/phone, integer paise, ID/createdAt/balance preservation', () => {
    const store = useCustomerStore.getState();

    expect(
      store.addCustomer({
        customerCode: 'cust-1001',
        name: 'Duplicate Code',
        phone: '9123456789',
        customerType: 'Retail',
      }).ok,
    ).toBe(false);

    expect(
      store.addCustomer({
        customerCode: 'CUST-9999',
        name: 'Duplicate Phone',
        phone: '+91 98765 43210',
        customerType: 'Retail',
      }).ok,
    ).toBe(false);

    const created = store.addCustomer({
      customerCode: 'cust-2001',
      name: 'Meenakshi Mart',
      phone: '9000112233',
      customerType: 'Wholesale',
      creditLimitPaise: 7500050,
    });
    expect(created.ok).toBe(true);
    expect(Number.isInteger(created.customer!.creditLimitPaise)).toBe(true);
    expect(created.customer!.outstandingBalancePaise).toBe(0);

    const ravi = useCustomerStore.getState().customers.find((c) => c.customerCode === 'CUST-1001')!;
    const updated = useCustomerStore.getState().updateCustomer(ravi.id, {
      customerCode: ravi.customerCode,
      name: 'Ravi Stores Updated',
      phone: ravi.phone,
      customerType: 'Wholesale',
      creditLimitPaise: 15000000,
    });
    expect(updated.ok).toBe(true);
    expect(updated.customer!.id).toBe(ravi.id);
    expect(updated.customer!.createdAt).toBe(ravi.createdAt);
    expect(updated.customer!.outstandingBalancePaise).toBe(500000);
  });

  it('shows error banner on API failure and recovers cleanly via Retry', async () => {
    shouldFailNextList = true;
    const user = userEvent.setup();
    renderAt('/customers');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to load customers/i);
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('4');
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('displays KPI summary cards and supports server search by name, phone, code, and filters', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('4');
    });
    expect(screen.getByTestId('kpi-wholesale-customers')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-retail-customers')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-customers-with-dues')).toHaveTextContent('3');

    const search = screen.getByLabelText(/search customers by name, phone, or code/i);

    await user.type(search, 'CUST-1002');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Sri Lakshmi Supermart')).toBeInTheDocument();
      expect(within(table).queryByText('Ravi Stores')).not.toBeInTheDocument();
    });

    await user.clear(search);
    await user.type(search, '9876543212');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Ramesh Nair')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.selectOptions(screen.getByLabelText(/filter by balance status/i), 'Settled');
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(within(table).getByText('Sri Lakshmi Supermart')).toBeInTheDocument();
      expect(within(table).queryByText('Ravi Stores')).not.toBeInTheDocument();
    });
  });

  it('validates add customer form (phone, email, GSTIN, credit limit, opening balance, duplicates) and adds customer', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^add customer$/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^add customer$/i }));
    const dialog = screen.getByRole('dialog', { name: /add new customer/i });

    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/customer name/i), 'Annapurna Kirana');
    await user.type(within(dialog).getByLabelText(/customer code/i), 'CUST-1001');
    await user.type(within(dialog).getByLabelText(/phone number/i), '9011223344');
    await user.type(within(dialog).getByLabelText(/email/i), 'invalid-email');
    await user.type(within(dialog).getByLabelText(/gstin/i), 'BADGST');
    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));
    expect(within(dialog).getAllByText(/valid email address/i).length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText(/valid 15-character gstin/i)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(/email/i));
    await user.type(within(dialog).getByLabelText(/email/i), 'annapurna@example.com');
    await user.clear(within(dialog).getByLabelText(/gstin/i));
    await user.type(within(dialog).getByLabelText(/gstin/i), '29AABCA1234K1Z8');
    await user.type(within(dialog).getByLabelText(/credit limit/i), '25000.50');
    const openingInput = within(dialog).getByLabelText(/opening balance/i);
    await user.clear(openingInput);
    await user.type(openingInput, '1200');
    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/already exists/i);
    });

    await user.clear(within(dialog).getByLabelText(/customer code/i));
    await user.type(within(dialog).getByLabelText(/customer code/i), 'CUST-1050');
    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('5');
      expect(within(screen.getByRole('table')).getByText('Annapurna Kirana')).toBeInTheDocument();
    });
    const added = fakeCustomers.find((c) => c.customerCode === 'CUST-1050')!;
    expect(added.creditLimitPaise).toBe(2500050);
    expect(added.openingBalancePaise).toBe(120000);
  });

  it('keeps outstanding balance read-only during edit and syncs deactivate/reactivate with POS', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /view ravi stores/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /view ravi stores/i }));
    const viewDialog = screen.getByRole('dialog', { name: /ravi stores/i });
    await user.click(within(viewDialog).getByRole('button', { name: /edit customer/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit customer/i });
    expect(within(editDialog).getByLabelText(/outstanding balance \(read-only\)/i)).toBeDisabled();
    await user.click(within(editDialog).getByRole('button', { name: /cancel/i }));

    await user.click(screen.getByRole('button', { name: /deactivate ravi stores/i }));
    const confirmDialog = screen.getByRole('dialog', { name: /deactivate ravi stores/i });
    await user.click(within(confirmDialog).getByRole('button', { name: /deactivate customer/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('3');
    });

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /\+ add sale/i }));
    await user.click(await screen.findByRole('button', { name: /change customer/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /kumar general store/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /ravi stores/i })).not.toBeInTheDocument();
    });

    await user.click(within(sidebar).getByRole('link', { name: /customers/i }));
    await user.selectOptions(screen.getByLabelText(/filter by customer status/i), 'Inactive');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /reactivate ravi stores/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /reactivate ravi stores/i }));
    const reactivateDialog = screen.getByRole('dialog', { name: /reactivate ravi stores/i });
    await user.click(
      within(reactivateDialog).getByRole('button', { name: /reactivate customer/i }),
    );
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('4');
    });
  });

  it('hides customer mutation actions when user lacks billing:create permission', async () => {
    renderAt('/customers', ['billing:view_history']);
    expect(screen.getByRole('heading', { name: /customer management/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^add customer$/i })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /view ravi stores/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /edit ravi stores/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /deactivate ravi stores/i }),
    ).not.toBeInTheDocument();
  });
});

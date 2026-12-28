import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { useProductStore } from '../features/products/store/useProductStore';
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

describe('Customer Management UI, Store & POS Integration', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    useProductStore.getState().resetProducts();
  });

  it('enforces store invariants: unique code/phone, integer paise, ID/createdAt/balance preservation', () => {
    const store = useCustomerStore.getState();

    // Duplicate code rejected
    expect(
      store.addCustomer({
        customerCode: 'cust-1001',
        name: 'Duplicate Code',
        phone: '9123456789',
        customerType: 'Retail',
      }).ok,
    ).toBe(false);

    // Duplicate phone rejected
    expect(
      store.addCustomer({
        customerCode: 'CUST-9999',
        name: 'Duplicate Phone',
        phone: '+91 98765 43210',
        customerType: 'Retail',
      }).ok,
    ).toBe(false);

    // Valid add stores integer paise & defaults outstanding to 0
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

    // Edit preserves ID, createdAt, and existing outstanding balance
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

  it('displays KPI summary cards and supports search by name, phone, code, and filters', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

    expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-wholesale-customers')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-retail-customers')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-customers-with-dues')).toHaveTextContent('3');

    const table = screen.getByRole('table');
    const search = screen.getByLabelText(/search customers by name, phone, or code/i);

    await user.type(search, 'CUST-1002');
    expect(within(table).getByText('Sri Lakshmi Supermart')).toBeInTheDocument();
    expect(within(table).queryByText('Ravi Stores')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, '9876543212');
    expect(within(table).getByText('Ramesh Nair')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.selectOptions(screen.getByLabelText(/filter by balance status/i), 'Settled');
    expect(within(table).getByText('Sri Lakshmi Supermart')).toBeInTheDocument();
    expect(within(table).queryByText('Ravi Stores')).not.toBeInTheDocument();
  });

  it('validates add customer form (phone, email, GSTIN, credit limit, duplicates) and adds customer', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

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
    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));

    // Duplicate customer code caught by store
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/already exists/i);

    await user.clear(within(dialog).getByLabelText(/customer code/i));
    await user.type(within(dialog).getByLabelText(/customer code/i), 'CUST-1050');
    await user.click(within(dialog).getByRole('button', { name: /^add customer$/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('5');
    expect(within(screen.getByRole('table')).getByText('Annapurna Kirana')).toBeInTheDocument();
    const added = useCustomerStore
      .getState()
      .customers.find((c) => c.customerCode === 'CUST-1050')!;
    expect(added.creditLimitPaise).toBe(2500050);
  });

  it('keeps outstanding balance read-only during edit and syncs deactivate/reactivate with POS', async () => {
    const user = userEvent.setup();
    renderAt('/customers');

    // View & Edit Ravi Stores
    await user.click(screen.getByRole('button', { name: /view ravi stores/i }));
    const viewDialog = screen.getByRole('dialog', { name: /ravi stores/i });
    await user.click(within(viewDialog).getByRole('button', { name: /edit customer/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit customer/i });
    expect(within(editDialog).getByLabelText(/outstanding balance \(read-only\)/i)).toBeDisabled();
    await user.click(within(editDialog).getByRole('button', { name: /cancel/i }));

    // Deactivate Ravi Stores
    await user.click(screen.getByRole('button', { name: /deactivate ravi stores/i }));
    const confirmDialog = screen.getByRole('dialog', { name: /deactivate ravi stores/i });
    await user.click(within(confirmDialog).getByRole('button', { name: /deactivate customer/i }));
    expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('3');

    // Switch to POS — Ravi Stores MUST NOT appear in active customer selector!
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /new billing/i }));
    await user.click(screen.getByRole('button', { name: /change customer/i }));
    expect(screen.queryByRole('button', { name: /ravi stores/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /kumar general store/i })).toBeInTheDocument();

    // Reactivate via Customers -> Inactive Only
    await user.click(within(sidebar).getByRole('link', { name: /customers/i }));
    await user.selectOptions(screen.getByLabelText(/filter by customer status/i), 'Inactive');
    await user.click(screen.getByRole('button', { name: /reactivate ravi stores/i }));
    const reactivateDialog = screen.getByRole('dialog', { name: /reactivate ravi stores/i });
    await user.click(
      within(reactivateDialog).getByRole('button', { name: /reactivate customer/i }),
    );
    expect(screen.getByTestId('kpi-total-customers')).toHaveTextContent('4');
  });

  it('hides customer mutation actions when user lacks billing:create permission', () => {
    renderAt('/customers', ['billing:view_history']);
    expect(screen.getByRole('heading', { name: /customer management/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^add customer$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view ravi stores/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit ravi stores/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /deactivate ravi stores/i }),
    ).not.toBeInTheDocument();
  });
});

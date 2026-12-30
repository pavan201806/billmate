import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { authApi } from '../features/auth/api/authApi';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { dashboardApi, type DashboardSummaryDTO } from '../features/dashboard/api/dashboardApi';
import { resetDashboardViewStoreForTests } from '../features/dashboard/store/useDashboardViewStore';
import { staffApi } from '../features/staff/api/staffApi';
import type { PermissionCode, RoleKey } from '../types/auth';

const OWNER_SUMMARY: DashboardSummaryDTO = {
  inventory: { totalProducts: 42, lowStockCount: 3, outOfStockCount: 1 },
  financials: {
    invoiceCount: 18,
    grossSalesPaise: 2500000,
    returnCreditsPaise: 150000,
    netSalesPaise: 2350000,
    totalCollectedPaise: 1900000,
    totalOutstandingPaise: 450000,
    pendingInvoiceCount: 4,
    activeCustomerCount: 12,
  },
};

const INVENTORY_SUMMARY: DashboardSummaryDTO = {
  inventory: { totalProducts: 42, lowStockCount: 3, outOfStockCount: 1 },
  financials: null,
};

const renderAt = (initialEntry: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AppRoutes />
    </MemoryRouter>,
  );

const seedAuth = (roleKey: RoleKey, roleName: string, permissions: PermissionCode[]) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-access-token',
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
    role: { key: roleKey, name: roleName },
    permissions,
    session: {
      id: 's1',
      deviceLabel: 'Counter 1 — Chrome (Windows)',
      rememberTerminal: false,
      lastActiveAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  });
};

describe('Authenticated Application Shell & Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    resetDashboardViewStoreForTests();
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue(OWNER_SUMMARY);
    vi.spyOn(staffApi, 'listStaff').mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 1 },
    });
    vi.spyOn(staffApi, 'getBusinessSettings').mockRejectedValue(new Error('Not mocked'));
  });

  it('redirects unauthenticated access to shell routes back to /login', async () => {
    useAuthStore.setState({ isInitialized: true, isAuthenticated: false });
    renderAt('/billing/new');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('renders AppShell, all 9 nav items for OWNER, and live Dashboard KPIs', async () => {
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    expect(await screen.findByRole('heading', { name: /business dashboard/i })).toBeInTheDocument();
    expect(await screen.findByTestId('dash-net-sales')).toHaveTextContent('₹23,500');
    expect(screen.getByTestId('dash-collected')).toHaveTextContent('₹19,000');
    expect(screen.getByTestId('dash-outstanding')).toHaveTextContent('₹4,500');
    expect(screen.getByTestId('dash-total-products')).toHaveTextContent('42');
    expect(screen.getByTestId('dash-low-stock')).toHaveTextContent('3');
    expect(screen.getByTestId('dash-out-of-stock')).toHaveTextContent('1');

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    for (const label of [
      'Dashboard',
      '+ Add Sale',
      'Sale Invoices',
      'Items & Inventory',
      'Customers',
      'Payment-In',
      'Reports & Analytics',
      'Staff Management',
      'Settings',
    ]) {
      expect(
        within(sidebar).getByRole('link', {
          name: label === '+ Add Sale' ? /\+ add sale/i : new RegExp(label, 'i'),
        }),
      ).toBeInTheDocument();
    }
  });

  it('navigates between sidebar module pages', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    const sidebar = await screen.findByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /staff management/i }));

    expect(
      await screen.findByRole('heading', { name: /staff management & roles/i }),
    ).toBeInTheDocument();

    await user.click(within(sidebar).getByRole('link', { name: /^settings$/i }));
    expect(await screen.findByRole('heading', { name: /^settings$/i })).toBeInTheDocument();
  });

  it('filters sidebar links by role permissions and guards direct route access', async () => {
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue(INVENTORY_SUMMARY);
    seedAuth('BILLING', 'Billing Staff', [
      'billing:create',
      'payments:record',
      'billing:view_history',
    ]);
    const { unmount } = renderAt('/dashboard');

    const sidebar = await screen.findByRole('complementary', { name: /primary navigation/i });
    expect(within(sidebar).getByRole('link', { name: /\+ add sale/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /payment-in/i })).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /staff management/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /settings/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /reports & analytics/i }),
    ).not.toBeInTheDocument();
    expect(await screen.findByTestId('dash-total-products')).toHaveTextContent('42');
    expect(screen.queryByTestId('dash-net-sales')).not.toBeInTheDocument();
    unmount();

    // Direct URL access to restricted admin route shows Access Restricted
    renderAt('/staff');
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
  });

  it('hides New Bill CTA, financial KPIs, and billing links for INVENTORY role', async () => {
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue(INVENTORY_SUMMARY);
    seedAuth('INVENTORY', 'Inventory Staff', [
      'inventory:manage_products',
      'inventory:update_stock',
      'inventory:view_reports',
    ]);
    renderAt('/dashboard');

    const sidebar = await screen.findByRole('complementary', { name: /primary navigation/i });
    expect(within(sidebar).getByRole('link', { name: /items & inventory/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /reports & analytics/i })).toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /\+ add sale/i })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /payment-in/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^\+ add sale$/i })).not.toBeInTheDocument();
    expect(await screen.findByTestId('dash-total-products')).toHaveTextContent('42');
    expect(screen.queryByTestId('dash-net-sales')).not.toBeInTheDocument();
  });

  it('shows error banner and retries when dashboard summary request fails', async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(dashboardApi, 'getSummary')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(OWNER_SUMMARY);
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByTestId('dash-net-sales')).toHaveTextContent('₹23,500');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('opens account dropdown, navigates to Change Password, and logs out cleanly', async () => {
    const user = userEvent.setup();
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    await user.click(
      await screen.findByRole('button', { name: /account menu for rajesh sharma/i }),
    );
    expect(screen.getByRole('menuitem', { name: /change password/i })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /sign out/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('toggles mobile drawer open/close and desktop sidebar collapse', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    const sidebar = await screen.findByRole('complementary', { name: /primary navigation/i });
    expect(sidebar.className).toContain('-translate-x-full');

    await user.click(screen.getByRole('button', { name: /open navigation menu/i }));
    expect(sidebar.className).toContain('translate-x-0');

    await user.click(screen.getByRole('button', { name: /close navigation menu/i }));
    expect(sidebar.className).toContain('-translate-x-full');

    // Desktop collapse toggle
    const collapseBtn = screen.getByRole('button', { name: /collapse sidebar/i });
    await user.click(collapseBtn);
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
  });
});

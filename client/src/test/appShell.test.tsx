import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { authApi } from '../features/auth/api/authApi';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import type { PermissionCode, RoleKey } from '../types/auth';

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
  });

  it('redirects unauthenticated access to shell routes back to /login', () => {
    useAuthStore.setState({ isInitialized: true, isAuthenticated: false });
    renderAt('/billing/new');
    expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('renders AppShell, all 9 nav items for OWNER, and Dashboard widgets with preview notice', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    expect(screen.getByRole('heading', { name: /business dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/preview data/i);
    expect(screen.getByText("Today's Total Sales")).toBeInTheDocument();
    expect(screen.getByText(/recent transactions/i)).toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    for (const label of [
      'Dashboard',
      'New Billing',
      'Billing History',
      'Products & Inventory',
      'Customers',
      'Payment Collections',
      'Reports & Analytics',
      'Staff Management',
      'Settings',
    ]) {
      expect(
        within(sidebar).getByRole('link', { name: new RegExp(label, 'i') }),
      ).toBeInTheDocument();
    }

    // Switch Sales Trend chart range tab
    await user.click(screen.getByRole('tab', { name: /30 days/i }));
    expect(screen.getByText('W1')).toBeInTheDocument();
  });

  it('navigates between sidebar module pages', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /staff management/i }));

    expect(screen.getByRole('heading', { name: /staff management & roles/i })).toBeInTheDocument();

    await user.click(within(sidebar).getByRole('link', { name: /^settings$/i }));
    expect(screen.getByRole('heading', { name: /^settings$/i })).toBeInTheDocument();
  });

  it('filters sidebar links by role permissions and guards direct route access', () => {
    seedAuth('BILLING', 'Billing Staff', [
      'billing:create',
      'payments:record',
      'billing:view_history',
    ]);
    const { unmount } = renderAt('/dashboard');

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    expect(within(sidebar).getByRole('link', { name: /new billing/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /payment collections/i })).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /staff management/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /settings/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /reports & analytics/i }),
    ).not.toBeInTheDocument();
    unmount();

    // Direct URL access to restricted admin route shows Access Restricted
    renderAt('/staff');
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
  });

  it('hides New Bill CTA and billing links for INVENTORY role', () => {
    seedAuth('INVENTORY', 'Inventory Staff', [
      'inventory:manage_products',
      'inventory:update_stock',
      'inventory:view_reports',
    ]);
    renderAt('/dashboard');

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    expect(
      within(sidebar).getByRole('link', { name: /products & inventory/i }),
    ).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /reports & analytics/i })).toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /new billing/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /payment collections/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^new bill$/i })).not.toBeInTheDocument();
  });

  it('opens account dropdown, navigates to Change Password, and logs out cleanly', async () => {
    const user = userEvent.setup();
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderAt('/dashboard');

    await user.click(screen.getByRole('button', { name: /account menu for rajesh sharma/i }));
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

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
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

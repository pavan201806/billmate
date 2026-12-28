import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useStaffStore } from '../features/staff/store/useStaffStore';
import type { PermissionCode, RoleKey } from '../types/auth';

const renderAt = (
  path: string,
  permissions: PermissionCode[] = ['app:full_access'],
  username = 'rajesh.owner',
  roleKey: RoleKey = 'OWNER',
) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'auth-u1',
      fullName: 'Rajesh Sharma',
      username,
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
    role: { key: roleKey, name: roleKey === 'OWNER' ? 'Owner / Administrator' : 'Staff' },
    permissions,
    session: {
      id: 's1',
      deviceLabel: 'Counter 1 — Chrome',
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

describe('Staff Management & Settings UI', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useStaffStore.getState().resetStaff();
  });

  it('enforces store-level safety guards against self-deactivation, last OWNER removal, and duplicate usernames', () => {
    const store = useStaffStore.getState();
    const owner = store.staff.find((m) => m.username === 'rajesh.owner')!;
    const suresh = store.staff.find((m) => m.username === 'suresh.pos1')!;

    // Duplicate username rejected (case-insensitive)
    const dupRes = store.addStaff(
      { name: 'Duplicate', username: 'SURESH.POS1', role: 'BILLING' },
      { username: 'rajesh.owner' },
    );
    expect(dupRes.ok).toBe(false);
    expect(dupRes.field).toBe('username');

    // Self-deactivation blocked
    expect(store.setStaffStatus(owner.id, 'Inactive', { username: 'rajesh.owner' }).ok).toBe(false);

    // Last active OWNER deactivation blocked even when triggered by another actor
    expect(store.setStaffStatus(owner.id, 'Inactive', { username: 'other.admin' }).ok).toBe(false);

    // Last active OWNER demotion blocked
    expect(
      store.updateStaff(
        owner.id,
        {
          name: owner.name,
          username: owner.username,
          role: 'BILLING',
          status: 'Active',
        },
        { username: 'other.admin' },
      ).ok,
    ).toBe(false);

    // Non-owner deactivate & reactivate succeed without deleting record
    expect(store.setStaffStatus(suresh.id, 'Inactive', { username: 'rajesh.owner' }).ok).toBe(true);
    expect(useStaffStore.getState().staff.find((m) => m.id === suresh.id)?.status).toBe('Inactive');
    expect(store.setStaffStatus(suresh.id, 'Active', { username: 'rajesh.owner' }).ok).toBe(true);
    expect(useStaffStore.getState().staff.find((m) => m.id === suresh.id)?.status).toBe('Active');

    // Verify no sensitive fields exist in mock staff records
    for (const member of useStaffStore.getState().staff) {
      expect(member).not.toHaveProperty('passwordHash');
      expect(member).not.toHaveProperty('password');
      expect(member).not.toHaveProperty('refreshToken');
      expect(member).not.toHaveProperty('accessToken');
    }
  });

  it('renders KPIs, searches and filters directory, and displays read-only role-permission matrix', async () => {
    const user = userEvent.setup();
    renderAt('/staff');

    expect(screen.getByRole('note')).toHaveTextContent(/preview mock directory/i);
    expect(screen.getByTestId('kpi-staff-total')).toHaveTextContent('5');
    expect(screen.getByTestId('kpi-staff-active')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-staff-inactive')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-staff-owners')).toHaveTextContent('1');

    // Role matrix visible and read-only
    expect(
      screen.getByRole('heading', { name: /role-based access & canonical permissions/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('app:full_access')).toBeInTheDocument();
    expect(screen.getByText('billing:create')).toBeInTheDocument();
    expect(screen.getByText('inventory:manage_products')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: /staff directory/i });
    expect(within(table).getByText('Rajesh Sharma')).toBeInTheDocument();
    expect(within(table).getByText('You')).toBeInTheDocument();

    // Filter by role
    await user.selectOptions(screen.getByLabelText(/filter staff by role/i), 'INVENTORY');
    expect(within(table).getByText('Mahesh Gowda')).toBeInTheDocument();
    expect(within(table).queryByText('Suresh Kumar')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Filter by status
    await user.selectOptions(screen.getByLabelText(/filter staff by status/i), 'Inactive');
    expect(within(table).getByText('Karthik Rao')).toBeInTheDocument();
    expect(within(table).queryByText('Rajesh Sharma')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Search by phone
    await user.type(screen.getByLabelText(/search staff by name/i), '9900223344');
    expect(within(table).getByText('Anitha Menon')).toBeInTheDocument();
    expect(within(table).queryByText('Suresh Kumar')).not.toBeInTheDocument();
  });

  it('validates and adds new staff (no password field), edits role, views details, and toggles status', async () => {
    const user = userEvent.setup();
    renderAt('/staff');

    // Open Add New Staff modal
    await user.click(screen.getByRole('button', { name: /add new staff/i }));
    const addDialog = screen.getByRole('dialog', { name: /add new staff member/i });
    expect(within(addDialog).queryByLabelText(/password/i)).not.toBeInTheDocument();

    // Empty validation
    await user.click(within(addDialog).getByRole('button', { name: /create staff/i }));
    expect(within(addDialog).getByRole('alert')).toHaveTextContent(/at least 2 characters/i);

    // Duplicate username blocked
    await user.type(within(addDialog).getByLabelText(/full name/i), 'Kiran Patel');
    await user.type(within(addDialog).getByLabelText(/username/i), 'suresh.pos1');
    await user.click(within(addDialog).getByRole('button', { name: /create staff/i }));
    expect(within(addDialog).getByRole('alert')).toHaveTextContent(/already in use/i);

    // Valid creation
    const usernameInput = within(addDialog).getByLabelText(/username/i);
    await user.clear(usernameInput);
    await user.type(usernameInput, 'kiran.pos4');
    await user.type(within(addDialog).getByLabelText(/email/i), 'kiran@example.com');
    await user.type(within(addDialog).getByLabelText(/phone/i), '9876501234');
    await user.selectOptions(within(addDialog).getByLabelText(/^role/i), 'INVENTORY');
    await user.click(within(addDialog).getByRole('button', { name: /create staff/i }));

    expect(screen.getByTestId('kpi-staff-total')).toHaveTextContent('6');
    expect(screen.getByTestId('kpi-staff-active')).toHaveTextContent('5');

    // Self & last OWNER deactivate button is disabled
    expect(screen.getByRole('button', { name: /deactivate rajesh sharma/i })).toBeDisabled();

    // Edit Kiran Patel role to BILLING
    await user.click(screen.getByRole('button', { name: /edit kiran patel/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit staff — kiran patel/i });
    await user.selectOptions(within(editDialog).getByLabelText(/^role/i), 'BILLING');
    await user.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    // View details modal confirms updated role capabilities
    await user.click(screen.getByRole('button', { name: /view kiran patel/i }));
    const detailDialog = screen.getByRole('dialog', { name: /kiran patel/i });
    expect(within(detailDialog).getByText('billing:create')).toBeInTheDocument();
    await user.click(within(detailDialog).getByRole('button', { name: /^close$/i }));

    // Deactivate Kiran Patel via confirmation modal
    await user.click(screen.getByRole('button', { name: /deactivate kiran patel/i }));
    const statusDialog = screen.getByRole('dialog', { name: /deactivate staff account/i });
    await user.click(within(statusDialog).getByRole('button', { name: /confirm deactivate/i }));

    expect(screen.getByTestId('kpi-staff-active')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-staff-inactive')).toHaveTextContent('2');
  });

  it('reuses existing /account/change-password route from Account & Security and Settings', async () => {
    const user = userEvent.setup();
    renderAt('/settings');

    const profileSection = screen.getByRole('region', { name: /business profile/i });
    expect(within(profileSection).getByText('Sri Balaji Mart')).toBeInTheDocument();
    expect(within(profileSection).getByText('SBM01')).toBeInTheDocument();

    // Switch to Printer & Preferences -> honest deferred notice
    await user.click(screen.getByRole('tab', { name: /printer & preferences/i }));
    expect(screen.getByRole('heading', { name: /thermal printer/i })).toBeInTheDocument();

    // Switch to Account & Security and follow link to existing Change Password page
    await user.click(screen.getByRole('tab', { name: /account & security/i }));
    await user.click(screen.getByRole('link', { name: /change password/i }));

    expect(screen.getByRole('heading', { name: /change password/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^current password/i)).toBeInTheDocument();
  });

  it('blocks BILLING and INVENTORY staff from accessing /staff and /settings', () => {
    const { unmount } = renderAt(
      '/staff',
      ['billing:create', 'payments:record', 'billing:view_history'],
      'suresh.pos1',
      'BILLING',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(
      screen.queryByRole('heading', { name: /staff management & roles/i }),
    ).not.toBeInTheDocument();
    unmount();

    renderAt(
      '/settings',
      ['inventory:manage_products', 'inventory:update_stock', 'inventory:view_reports'],
      'mahesh.inv',
      'INVENTORY',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(screen.queryByRole('heading', { name: /^settings$/i })).not.toBeInTheDocument();
  });
});

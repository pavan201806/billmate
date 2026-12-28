import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import {
  staffApi,
  type AuditLogDTO,
  type BackendStaffDTO,
  type BusinessSettingsDTO,
} from '../features/staff/api/staffApi';
import { useStaffStore } from '../features/staff/store/useStaffStore';
import type { PermissionCode, RoleKey } from '../types/auth';

const INITIAL_BACKEND_STAFF: BackendStaffDTO[] = [
  {
    id: 'st-owner',
    fullName: 'Rajesh Sharma',
    username: 'rajesh.owner',
    email: 'rajesh@balajimart.in',
    phone: '9845012345',
    role: 'OWNER',
    roleName: 'Owner / Administrator',
    status: 'ACTIVE',
    lastLoginAt: '2026-12-28T09:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-12-28T09:00:00.000Z',
  },
  {
    id: 'st-bill-1',
    fullName: 'Suresh Kumar',
    username: 'suresh.pos1',
    phone: '9900112233',
    role: 'BILLING',
    roleName: 'Billing Staff',
    status: 'ACTIVE',
    lastLoginAt: '2026-12-27T11:30:00.000Z',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-12-27T11:30:00.000Z',
  },
  {
    id: 'st-bill-2',
    fullName: 'Anitha Menon',
    username: 'anitha.pos2',
    phone: '9900223344',
    role: 'BILLING',
    roleName: 'Billing Staff',
    status: 'ACTIVE',
    lastLoginAt: null,
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
  },
  {
    id: 'st-inv-1',
    fullName: 'Mahesh Gowda',
    username: 'mahesh.inv',
    phone: '9880112233',
    role: 'INVENTORY',
    roleName: 'Inventory Staff',
    status: 'ACTIVE',
    lastLoginAt: null,
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
  },
  {
    id: 'st-inactive',
    fullName: 'Karthik Rao',
    username: 'karthik.old',
    phone: '9880445566',
    role: 'BILLING',
    roleName: 'Billing Staff',
    status: 'INACTIVE',
    lastLoginAt: null,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  },
];

const INITIAL_SETTINGS: BusinessSettingsDTO = {
  id: 'b1',
  name: 'Sri Balaji Mart',
  code: 'SBM01',
  email: 'info@balajimart.in',
  phone: '9845012345',
  status: 'ACTIVE',
  settings: {
    idleTimeoutMinutes: 30,
    rememberTerminalHours: 12,
    legalName: 'Sri Balaji Mart Pvt Ltd',
    gstin: '29ABCDE1234F1Z5',
    address: 'MG Road, Bengaluru',
    stateCode: '29',
    invoicePrefix: 'INV',
    purchasePrefix: 'PUR',
    returnPrefix: 'RET',
    refundPrefix: 'REF',
    auditPrefix: 'AUD',
    currency: 'INR',
    printerPaperWidth: '80mm',
    autoPrintReceipt: false,
    notifications: { lowStockEnabled: true, paymentDueEnabled: true },
    allowBillingStockNegative: false,
  },
  updatedAt: '2026-12-28T09:00:00.000Z',
};

const INITIAL_AUDIT_LOGS: AuditLogDTO[] = [
  {
    id: 'log-1',
    staffUserId: 'st-owner',
    category: 'STAFF',
    action: 'STAFF_CREATED',
    entityType: 'StaffUser',
    entityId: 'st-inv-1',
    details: 'Created staff account mahesh.inv (INVENTORY).',
    metadata: { username: 'mahesh.inv', role: 'INVENTORY' },
    ipAddress: '127.0.0.1',
    createdAt: '2026-12-28T09:05:00.000Z',
  },
];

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
      id: 'st-owner',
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
  let staffRecords: BackendStaffDTO[];

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useStaffStore.getState().resetStaff();
    staffRecords = INITIAL_BACKEND_STAFF.map((s) => ({ ...s }));

    vi.spyOn(staffApi, 'listStaff').mockImplementation(async () => ({
      items: staffRecords.map((s) => ({ ...s })),
      pagination: { page: 1, limit: 100, totalItems: staffRecords.length, totalPages: 1 },
    }));
    vi.spyOn(staffApi, 'createStaff').mockImplementation(async (payload) => {
      if (staffRecords.some((s) => s.username === payload.username.toLowerCase())) {
        throw new Error('Username already exists in this business.');
      }
      const created: BackendStaffDTO = {
        id: `st-new-${staffRecords.length + 1}`,
        fullName: payload.fullName,
        username: payload.username.toLowerCase(),
        email: payload.email,
        phone: payload.phone,
        role: payload.role,
        roleName: payload.role,
        status: 'ACTIVE',
        lastLoginAt: null,
        createdAt: '2026-12-28T10:00:00.000Z',
        updatedAt: '2026-12-28T10:00:00.000Z',
      };
      staffRecords = [created, ...staffRecords];
      return created;
    });
    vi.spyOn(staffApi, 'updateStaff').mockImplementation(async (id, payload) => {
      const idx = staffRecords.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Staff not found');
      const next = {
        ...staffRecords[idx],
        ...(payload.fullName !== undefined ? { fullName: payload.fullName } : {}),
        ...(payload.email !== undefined ? { email: payload.email } : {}),
        ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
        ...(payload.role !== undefined ? { role: payload.role, roleName: payload.role } : {}),
      };
      staffRecords[idx] = next;
      return next;
    });
    vi.spyOn(staffApi, 'setStaffStatus').mockImplementation(async (id, status) => {
      const idx = staffRecords.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Staff not found');
      staffRecords[idx] = { ...staffRecords[idx], status };
      return staffRecords[idx];
    });
    vi.spyOn(staffApi, 'getBusinessSettings').mockResolvedValue(INITIAL_SETTINGS);
    vi.spyOn(staffApi, 'updateBusinessSettings').mockImplementation(async (payload) => ({
      ...INITIAL_SETTINGS,
      name: typeof payload.name === 'string' ? payload.name : INITIAL_SETTINGS.name,
      settings: {
        ...INITIAL_SETTINGS.settings,
        ...(typeof payload.settings === 'object' && payload.settings ? payload.settings : {}),
      },
    }));
    vi.spyOn(staffApi, 'listAuditLogs').mockResolvedValue({
      items: INITIAL_AUDIT_LOGS,
      pagination: { page: 1, limit: 25, totalItems: 1, totalPages: 1 },
    });
  });

  it('enforces store-level safety guards against self-deactivation, last OWNER removal, and duplicate usernames', () => {
    const store = useStaffStore.getState();
    const owner = store.staff.find((m) => m.username === 'rajesh.owner')!;
    const suresh = store.staff.find((m) => m.username === 'suresh.pos1')!;

    expect(
      store.addStaff(
        { name: 'Duplicate', username: 'SURESH.POS1', role: 'BILLING' },
        { username: 'rajesh.owner' },
      ).ok,
    ).toBe(false);
    expect(store.setStaffStatus(owner.id, 'Inactive', { username: 'rajesh.owner' }).ok).toBe(false);
    expect(store.setStaffStatus(owner.id, 'Inactive', { username: 'other.admin' }).ok).toBe(false);
    expect(
      store.updateStaff(
        owner.id,
        { name: owner.name, username: owner.username, role: 'BILLING', status: 'Active' },
        { username: 'other.admin' },
      ).ok,
    ).toBe(false);
    expect(store.setStaffStatus(suresh.id, 'Inactive', { username: 'rajesh.owner' }).ok).toBe(true);
    expect(store.setStaffStatus(suresh.id, 'Active', { username: 'rajesh.owner' }).ok).toBe(true);
  });

  it('renders live KPIs, searches and filters directory, and displays read-only role-permission matrix', async () => {
    const user = userEvent.setup();
    renderAt('/staff');

    expect(await screen.findByRole('note')).toHaveTextContent(/live staff directory/i);
    expect(await screen.findByTestId('kpi-staff-total')).toHaveTextContent('5');
    expect(screen.getByTestId('kpi-staff-active')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-staff-inactive')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-staff-owners')).toHaveTextContent('1');

    const table = screen.getByRole('table', { name: /staff directory/i });
    expect(within(table).getByText('Rajesh Sharma')).toBeInTheDocument();
    expect(within(table).getByText('You')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/filter staff by role/i), 'INVENTORY');
    expect(within(table).getByText('Mahesh Gowda')).toBeInTheDocument();
    expect(within(table).queryByText('Suresh Kumar')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    await user.selectOptions(screen.getByLabelText(/filter staff by status/i), 'Inactive');
    expect(within(table).getByText('Karthik Rao')).toBeInTheDocument();
    expect(within(table).queryByText('Rajesh Sharma')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    await user.type(screen.getByLabelText(/search staff by name/i), '9900223344');
    expect(within(table).getByText('Anitha Menon')).toBeInTheDocument();
    expect(within(table).queryByText('Suresh Kumar')).not.toBeInTheDocument();
  });

  it('validates and adds new staff via API, edits role, views details, and toggles status', async () => {
    const user = userEvent.setup();
    renderAt('/staff');
    await screen.findByTestId('kpi-staff-total');

    await user.click(screen.getByRole('button', { name: /add new staff/i }));
    const addDialog = screen.getByRole('dialog', { name: /add new staff member/i });
    expect(within(addDialog).queryByLabelText(/password/i)).not.toBeInTheDocument();

    await user.click(within(addDialog).getByRole('button', { name: /create staff/i }));
    expect(within(addDialog).getByRole('alert')).toHaveTextContent(/at least 2 characters/i);

    await user.type(within(addDialog).getByLabelText(/full name/i), 'Kiran Patel');
    await user.type(within(addDialog).getByLabelText(/username/i), 'kiran.pos4');
    await user.type(within(addDialog).getByLabelText(/email/i), 'kiran@example.com');
    await user.type(within(addDialog).getByLabelText(/phone/i), '9876501234');
    await user.selectOptions(within(addDialog).getByLabelText(/^role/i), 'INVENTORY');
    await user.click(within(addDialog).getByRole('button', { name: /create staff/i }));

    expect(await screen.findByTestId('kpi-staff-total')).toHaveTextContent('6');
    expect(screen.getByTestId('kpi-staff-active')).toHaveTextContent('5');
    expect(staffApi.createStaff).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('button', { name: /deactivate rajesh sharma/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /edit kiran patel/i }));
    const editDialog = screen.getByRole('dialog', { name: /edit staff — kiran patel/i });
    await user.selectOptions(within(editDialog).getByLabelText(/^role/i), 'BILLING');
    await user.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    await user.click(await screen.findByRole('button', { name: /view kiran patel/i }));
    const detailDialog = screen.getByRole('dialog', { name: /kiran patel/i });
    expect(within(detailDialog).getByText('billing:create')).toBeInTheDocument();
    await user.click(within(detailDialog).getByRole('button', { name: /^close$/i }));

    await user.click(screen.getByRole('button', { name: /deactivate kiran patel/i }));
    const statusDialog = screen.getByRole('dialog', { name: /deactivate staff account/i });
    await user.click(within(statusDialog).getByRole('button', { name: /confirm deactivate/i }));

    expect(await screen.findByTestId('kpi-staff-active')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-staff-inactive')).toHaveTextContent('2');
  });

  it('loads and saves business settings, views audit logs, and links to Change Password', async () => {
    const user = userEvent.setup();
    renderAt('/settings');

    expect(await screen.findByDisplayValue('Sri Balaji Mart')).toBeInTheDocument();
    expect(screen.getAllByText(/SBM01/).length).toBeGreaterThanOrEqual(1);

    const nameInput = screen.getByLabelText(/display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Sri Balaji Super Mart');
    await user.click(screen.getByRole('button', { name: /save settings/i }));
    expect(await screen.findByText(/saved to the database/i)).toBeInTheDocument();
    expect(staffApi.updateBusinessSettings).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('tab', { name: /audit logs/i }));
    expect(await screen.findByText('STAFF_CREATED')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /printer & preferences/i }));
    expect(screen.getByRole('heading', { name: /thermal printer/i })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /account & security/i }));
    await user.click(screen.getByRole('link', { name: /change password/i }));
    expect(await screen.findByRole('heading', { name: /change password/i })).toBeInTheDocument();
  });

  it('blocks BILLING and INVENTORY staff from accessing /staff and /settings', async () => {
    const { unmount } = renderAt(
      '/staff',
      ['billing:create', 'payments:record', 'billing:view_history'],
      'suresh.pos1',
      'BILLING',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    renderAt(
      '/settings',
      ['inventory:manage_products', 'inventory:update_stock', 'inventory:view_reports'],
      'mahesh.inv',
      'INVENTORY',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
  });
});

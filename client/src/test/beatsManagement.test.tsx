import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { beatsApi } from '../features/beats/api/beatsApi';
import type { Beat } from '../features/beats/types';
import { customersApi } from '../features/customers/api/customersApi';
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

describe('Beat Management UI & Customer Integration', () => {
  let fakeBeats: Beat[];

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    fakeBeats = [
      {
        id: 'beat-1',
        beatCode: 'BEAT-0001',
        name: 'Old Town Route',
        area: 'Main Bazaar',
        assignedSalespersonId: 'u1',
        assignedSalespersonName: 'Rajesh Sharma',
        status: 'Active',
        customerCount: 2,
        activeCustomerCount: 2,
        totalSalesPaise: 450000,
        totalOutstandingPaise: 120000,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];

    vi.spyOn(beatsApi, 'listSalespersonOptions').mockResolvedValue([
      { id: 'u1', fullName: 'Rajesh Sharma', username: 'rajesh.owner' },
    ]);
    vi.spyOn(beatsApi, 'listBeatOptions').mockImplementation(async () =>
      fakeBeats.map((b) => ({
        id: b.id,
        beatCode: b.beatCode,
        name: b.name,
        area: b.area,
        assignedSalespersonName: b.assignedSalespersonName,
        status: b.status,
      })),
    );
    vi.spyOn(beatsApi, 'listBeats').mockImplementation(async () => ({
      items: [...fakeBeats],
      pagination: { page: 1, limit: 10, totalItems: fakeBeats.length, totalPages: 1 },
      summary: {
        total: fakeBeats.length,
        active: fakeBeats.filter((b) => b.status === 'Active').length,
        inactive: fakeBeats.filter((b) => b.status === 'Inactive').length,
        assignedCustomers: 2,
        unassignedCustomers: 1,
      },
    }));
    vi.spyOn(beatsApi, 'createBeat').mockImplementation(async (input) => {
      const created: Beat = {
        id: `beat-${fakeBeats.length + 1}`,
        beatCode: input.beatCode || `BEAT-000${fakeBeats.length + 1}`,
        name: input.name,
        area: input.area,
        assignedSalespersonId: input.assignedSalespersonId ?? null,
        assignedSalespersonName: input.assignedSalespersonId ? 'Rajesh Sharma' : undefined,
        status: 'Active',
        customerCount: 0,
        activeCustomerCount: 0,
        totalSalesPaise: 0,
        totalOutstandingPaise: 0,
        createdAt: '2026-12-30',
        updatedAt: '2026-12-30',
      };
      fakeBeats.push(created);
      return created;
    });
    vi.spyOn(beatsApi, 'getBeatDetail').mockResolvedValue({
      ...fakeBeats[0],
      totalCollectedPaise: 330000,
      customers: [
        {
          id: 'cust-1',
          customerCode: 'CUST-1001',
          name: 'Ravi Stores',
          phone: '9876543210',
          customerType: 'Wholesale',
          status: 'Active',
          openingBalancePaise: 0,
          outstandingBalancePaise: 120000,
          totalSalesPaise: 450000,
        },
      ],
    });
  });

  it('lists beats, creates a new beat with auto-generated code, and opens beat details', async () => {
    const user = userEvent.setup();
    renderAt('/beats');

    const beatsTable = await screen.findByRole('table', { name: /^beats$/i });
    expect(within(beatsTable).getByText('Old Town Route')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-total-beats')).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: /add beat/i }));
    const dialog = screen.getByRole('dialog', { name: /add new beat/i });
    await user.type(within(dialog).getByLabelText(/beat name/i), 'Station Road');
    await user.type(within(dialog).getByLabelText(/area \/ location/i), 'Railway Colony');
    await user.click(within(dialog).getByRole('button', { name: /create beat/i }));

    await waitFor(() => {
      const updatedTable = screen.getByRole('table', { name: /^beats$/i });
      expect(within(updatedTable).getByText('Station Road')).toBeInTheDocument();
      expect(within(updatedTable).getByText('BEAT-0002')).toBeInTheDocument();
    });

    const latestTable = screen.getByRole('table', { name: /^beats$/i });
    await user.click(within(latestTable).getByRole('link', { name: /old town route/i }));
    expect(await screen.findByText('Associated Customers')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Ravi Stores')).toBeInTheDocument();
  });

  it('allows creating a new beat inline inside Add Customer without losing entered customer values', async () => {
    const user = userEvent.setup();
    vi.spyOn(customersApi, 'listCustomers').mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 10, totalItems: 0, totalPages: 1 },
      summary: {
        total: 0,
        active: 0,
        inactiveCount: 0,
        wholesale: 0,
        retail: 0,
        withDues: 0,
        totalOutstandingPaise: 0,
      },
    });
    const createCustSpy = vi
      .spyOn(customersApi, 'createCustomer')
      .mockImplementation(async (inp) => ({
        id: 'cust-new',
        customerCode: 'CUST-1009',
        name: inp.name,
        phone: inp.phone,
        customerType: inp.customerType,
        openingBalancePaise: 0,
        outstandingBalancePaise: 0,
        beatId: inp.beatId ?? null,
        beat: inp.beatId
          ? { id: inp.beatId, beatCode: 'BEAT-0002', name: 'Market Route', status: 'Active' }
          : undefined,
        status: 'Active',
        createdAt: '2026-12-30',
        updatedAt: '2026-12-30',
      }));

    renderAt('/customers');
    await user.click(await screen.findByRole('button', { name: /add customer/i }));
    const custDialog = screen.getByRole('dialog', { name: /add new customer/i });
    await user.type(within(custDialog).getByLabelText(/customer name/i), 'Laxmi Traders');
    await user.type(within(custDialog).getByLabelText(/phone number/i), '9876501234');

    // Open inline Beat modal
    await user.click(within(custDialog).getByRole('button', { name: /\+ new beat/i }));
    const beatDialog = screen.getByRole('dialog', { name: /add new beat/i });
    await user.type(within(beatDialog).getByLabelText(/beat name/i), 'Market Route');
    await user.click(within(beatDialog).getByRole('button', { name: /create beat/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /add new beat/i })).not.toBeInTheDocument();
    });

    // Customer inputs preserved & new beat auto-selected
    expect(within(custDialog).getByLabelText(/customer name/i)).toHaveValue('Laxmi Traders');
    expect(within(custDialog).getByLabelText(/phone number/i)).toHaveValue('9876501234');
    expect(within(custDialog).getByLabelText(/beat \(optional\)/i)).toHaveValue('beat-2');

    await user.click(within(custDialog).getByRole('button', { name: /^add customer$/i }));
    await waitFor(() => expect(createCustSpy).toHaveBeenCalledTimes(1));
    expect(createCustSpy.mock.calls[0][0].beatId).toBe('beat-2');
  });
});

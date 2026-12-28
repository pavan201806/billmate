import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { invoicesApi } from '../features/billing/api/invoicesApi';
import { MOCK_BILLING_HISTORY } from '../features/billing-history/data/mockInvoices';
import {
  computeBillingHistorySummary,
  toLocalDateKey,
} from '../features/billing-history/utils/billingHistoryUtils';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import type { PermissionCode } from '../types/auth';

vi.mock('../features/billing/api/invoicesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/billing/api/invoicesApi')>();
  return {
    ...actual,
    invoicesApi: {
      ...actual.invoicesApi,
      listInvoices: vi.fn(),
    },
  };
});

const renderAt = (path: string, permissions: PermissionCode[] = ['billing:view_history']) => {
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

const setupDefaultListMock = () => {
  const listMock = vi.mocked(invoicesApi.listInvoices);
  listMock.mockImplementation(async (query) => {
    const page = query?.page ?? 1;
    const limit = query?.limit ?? 5;
    const q = query?.search?.trim().toLowerCase() ?? '';
    const filtered = MOCK_BILLING_HISTORY.filter((inv) => {
      if (query?.paymentStatus && inv.paymentStatus !== query.paymentStatus) return false;
      if (query?.invoiceStatus && inv.invoiceStatus !== query.invoiceStatus) return false;
      if (query?.paymentMethod && inv.paymentMethod !== query.paymentMethod) return false;
      const dateKey = toLocalDateKey(inv.invoiceDate);
      if (query?.fromDate && dateKey < query.fromDate) return false;
      if (query?.toDate && dateKey > query.toDate) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q)
      );
    });
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      pagination: {
        page,
        limit,
        totalItems: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      },
      summary: computeBillingHistorySummary(MOCK_BILLING_HISTORY),
    };
  });
  return listMock;
};

describe('Billing History UI & Invoice Snapshots', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    setupDefaultListMock();
  });

  it('computes summary KPIs strictly in integer paise and excludes cancelled invoices', () => {
    const summary = computeBillingHistorySummary(MOCK_BILLING_HISTORY);
    expect(summary.totalCount).toBe(5);
    expect(summary.paidCount).toBe(2);
    expect(summary.partialCount).toBe(2);
    expect(summary.pendingCount).toBe(1);
    expect(Number.isInteger(summary.totalSalesPaise)).toBe(true);
    expect(Number.isInteger(summary.pendingBalancePaise)).toBe(true);
  });

  it('renders KPIs, supports search, date range, status/method filters, empty state, and pagination', async () => {
    const user = userEvent.setup();
    renderAt('/billing/history');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-invoices')).toHaveTextContent('5');
    });
    expect(screen.getByRole('note')).toHaveTextContent(/live database ledger/i);
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();

    // Go to page 2
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => {
      expect(screen.getByText(/page 2 of 2/i)).toBeInTheDocument();
    });
    expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1080')).toBeInTheDocument();

    // Search by invoice number (debounced)
    const search = screen.getByLabelText(/search by invoice number or customer name/i);
    await user.type(search, 'INV-SAMPLE-1084');
    await waitFor(() => {
      expect(
        within(screen.getByRole('table')).getByText('Sri Lakshmi Supermart'),
      ).toBeInTheDocument();
      expect(within(screen.getByRole('table')).queryByText('Ravi Stores')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Filter by Cancelled status
    await user.selectOptions(screen.getByLabelText(/filter by invoice status/i), 'Cancelled');
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1080')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Filter by date range + payment method
    await user.type(screen.getByLabelText(/from date/i), '2026-12-28');
    await user.selectOptions(screen.getByLabelText(/filter by payment method/i), 'UPI');
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1085')).toBeInTheDocument();
      expect(
        within(screen.getByRole('table')).queryByText('INV-SAMPLE-1084'),
      ).not.toBeInTheDocument();
    });

    // Empty state
    await user.type(screen.getByLabelText(/to date/i), '2026-12-20');
    await waitFor(() => {
      expect(screen.getByText(/no matching invoices/i)).toBeInTheDocument();
    });
  });

  it('opens invoice detail modal, supports print & copy, and preserves snapshot after customer edit', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    // Mutate Ravi Stores in live customer store BEFORE viewing historical invoice
    const ravi = useCustomerStore.getState().customers.find((c) => c.customerCode === 'CUST-1001')!;
    useCustomerStore.getState().updateCustomer(ravi.id, {
      customerCode: ravi.customerCode,
      name: 'Renamed Ravi Enterprises',
      phone: ravi.phone,
      customerType: 'Wholesale',
    });

    renderAt('/billing/history');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /view inv-sample-1085/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /view inv-sample-1085/i }));

    const dialog = screen.getByRole('dialog', { name: /inv-sample-1085/i });
    expect(within(dialog).getByText(/immutable invoice snapshot/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/ravi stores/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/renamed ravi enterprises/i)).not.toBeInTheDocument();
    expect(within(dialog).getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(within(dialog).getByText('Sri Balaji Mart')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /copy invoice #/i }));
    expect(writeTextSpy).toHaveBeenCalledWith('INV-SAMPLE-1085');

    await user.click(within(dialog).getByRole('button', { name: /print invoice/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole('button', { name: /^close$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows error banner and allows retrying when invoice API fails', async () => {
    const listMock = vi.mocked(invoicesApi.listInvoices);
    listMock.mockRejectedValueOnce(new Error('Network unavailable'));

    const user = userEvent.setup();
    renderAt('/billing/history');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/network unavailable/i);
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-invoices')).toHaveTextContent('5');
    });
  });

  it('blocks unauthorized users from accessing /billing/history directly', () => {
    renderAt('/billing/history', ['inventory:manage_products']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(screen.queryByRole('heading', { name: /billing history/i })).not.toBeInTheDocument();
  });
});

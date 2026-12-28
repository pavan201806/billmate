import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { MOCK_BILLING_HISTORY } from '../features/billing-history/data/mockInvoices';
import { computeBillingHistorySummary } from '../features/billing-history/utils/billingHistoryUtils';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { useInvoicePaymentStore } from '../features/payments/store/useInvoicePaymentStore';
import type { PermissionCode } from '../types/auth';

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

describe('Billing History UI & Invoice Snapshots', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    useInvoicePaymentStore.getState().resetStore();
  });

  it('computes summary KPIs strictly in integer paise and excludes cancelled invoices', () => {
    const summary = computeBillingHistorySummary(MOCK_BILLING_HISTORY);
    expect(summary.totalCount).toBe(5); // 6 total minus 1 cancelled
    expect(summary.paidCount).toBe(2);
    expect(summary.partialCount).toBe(2);
    expect(summary.pendingCount).toBe(1);
    expect(Number.isInteger(summary.totalSalesPaise)).toBe(true);
    expect(Number.isInteger(summary.pendingBalancePaise)).toBe(true);
  });

  it('renders KPIs, supports search, date range, status/method filters, empty state, and pagination', async () => {
    const user = userEvent.setup();
    renderAt('/billing/history');

    expect(screen.getByRole('note')).toHaveTextContent(/preview mock data/i);
    expect(screen.getByTestId('kpi-total-invoices')).toHaveTextContent('5');
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();

    // Go to page 2
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/page 2 of 2/i)).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1080')).toBeInTheDocument();

    // Search by invoice number
    const search = screen.getByLabelText(/search by invoice number or customer name/i);
    await user.type(search, 'INV-SAMPLE-1084');
    expect(
      within(screen.getByRole('table')).getByText('Sri Lakshmi Supermart'),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('table')).queryByText('Ravi Stores')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Filter by Cancelled status
    await user.selectOptions(screen.getByLabelText(/filter by invoice status/i), 'Cancelled');
    expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1080')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Filter by date range + payment method
    await user.type(screen.getByLabelText(/from date/i), '2026-12-28');
    await user.selectOptions(screen.getByLabelText(/filter by payment method/i), 'UPI');
    expect(within(screen.getByRole('table')).getByText('INV-SAMPLE-1085')).toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).queryByText('INV-SAMPLE-1084'),
    ).not.toBeInTheDocument();

    // Empty state
    await user.type(screen.getByLabelText(/to date/i), '2026-12-20');
    expect(screen.getByText(/no matching invoices/i)).toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: /view inv-sample-1085/i }));

    const dialog = screen.getByRole('dialog', { name: /inv-sample-1085/i });
    expect(within(dialog).getByText(/preview mock invoice/i)).toBeInTheDocument();
    // Snapshot preserved! Still shows "Ravi Stores", NOT "Renamed Ravi Enterprises"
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

  it('blocks unauthorized users from accessing /billing/history directly', () => {
    renderAt('/billing/history', ['inventory:manage_products']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(screen.queryByRole('heading', { name: /billing history/i })).not.toBeInTheDocument();
  });
});

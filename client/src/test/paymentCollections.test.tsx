import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { computeBillingHistorySummary } from '../features/billing-history/utils/billingHistoryUtils';
import {
  applyEffectiveAccounting,
  useInvoicePaymentStore,
} from '../features/payments/store/useInvoicePaymentStore';
import type { PermissionCode } from '../types/auth';

// PaymentCollectionsPage stays mock-backed until Phase 3 Task 5; stub invoicesApi so
// navigating to the live API-backed BillingHistoryPage reflects store updates in this test.
vi.mock('../features/billing/api/invoicesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/billing/api/invoicesApi')>();
  return {
    ...actual,
    invoicesApi: {
      ...actual.invoicesApi,
      listInvoices: vi.fn(async (query) => {
        const { invoices, creditAdjustments } = useInvoicePaymentStore.getState();
        const effective = invoices.map((inv) => applyEffectiveAccounting(inv, creditAdjustments));
        const page = query?.page ?? 1;
        const limit = query?.limit ?? 5;
        const start = (page - 1) * limit;
        return {
          items: effective.slice(start, start + limit),
          pagination: {
            page,
            limit,
            totalItems: effective.length,
            totalPages: Math.max(1, Math.ceil(effective.length / limit)),
          },
          summary: computeBillingHistorySummary(invoices, creditAdjustments),
        };
      }),
    },
  };
});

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
    role: { key: permissions.includes('app:full_access') ? 'OWNER' : 'INVENTORY', name: 'Staff' },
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

describe('Payment Collections UI, Store & Billing History Sync', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useInvoicePaymentStore.getState().resetStore();
  });

  it('prevents overpayment, zero/negative payment, and payments on cancelled or paid invoices at store level', () => {
    const store = useInvoicePaymentStore.getState();

    // Cancelled invoice (INV-SAMPLE-1080)
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1080',
        amountPaise: 10000,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh Sharma',
      }).ok,
    ).toBe(false);

    // Already paid invoice (INV-SAMPLE-1084)
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1084',
        amountPaise: 10000,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh Sharma',
      }).ok,
    ).toBe(false);

    // Overpayment on pending invoice (INV-SAMPLE-1082)
    const inv1082 = store.invoices.find((i) => i.id === 'inv-sample-1082')!;
    expect(
      store.recordPayment({
        invoiceId: inv1082.id,
        amountPaise: inv1082.balanceDuePaise + 1,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh Sharma',
      }).ok,
    ).toBe(false);

    // Zero payment rejected
    expect(
      store.recordPayment({
        invoiceId: inv1082.id,
        amountPaise: 0,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh Sharma',
      }).ok,
    ).toBe(false);
  });

  it('renders KPIs, filters outstanding invoices by search/status/date, and excludes paid & cancelled', async () => {
    const user = userEvent.setup();
    renderAt('/collections');

    expect(screen.getByRole('note')).toHaveTextContent(/client-side prototype/i);
    expect(screen.getByTestId('kpi-pending-count')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-partial-count')).toHaveTextContent('2');

    const table = screen.getByRole('table', { name: /outstanding invoices/i });
    expect(within(table).getByText('INV-SAMPLE-1085')).toBeInTheDocument();
    expect(within(table).getByText('INV-SAMPLE-1082')).toBeInTheDocument();
    expect(within(table).queryByText('INV-SAMPLE-1084')).not.toBeInTheDocument(); // Paid
    expect(within(table).queryByText('INV-SAMPLE-1080')).not.toBeInTheDocument(); // Cancelled

    await user.selectOptions(
      screen.getByLabelText(/filter outstanding by payment status/i),
      'Pending',
    );
    expect(within(table).getByText('INV-SAMPLE-1082')).toBeInTheDocument();
    expect(within(table).queryByText('INV-SAMPLE-1085')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.type(screen.getByLabelText(/search outstanding invoices/i), '9876543212');
    expect(within(table).getByText('INV-SAMPLE-1081')).toBeInTheDocument();
    expect(within(table).queryByText('INV-SAMPLE-1085')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/outstanding from date/i), '2026-12-28');
    expect(screen.getByText(/no outstanding invoices match your filters/i)).toBeInTheDocument();
  });

  it('validates amount, records partial & full payments, logs payment history, and syncs Billing History', async () => {
    const user = userEvent.setup();
    renderAt('/collections');

    // Open Record Payment for pending invoice INV-SAMPLE-1082
    await user.click(screen.getByRole('button', { name: /record payment for inv-sample-1082/i }));
    const modal = screen.getByRole('dialog', { name: /record payment/i });

    // Empty validation
    await user.click(within(modal).getByRole('button', { name: /confirm mock payment/i }));
    expect(within(modal).getByRole('alert')).toHaveTextContent(/amount is required/i);

    // Overpayment blocked
    const amountInput = within(modal).getByLabelText(/payment amount/i);
    await user.type(amountInput, '999999');
    await user.click(within(modal).getByRole('button', { name: /confirm mock payment/i }));
    expect(within(modal).getByRole('alert')).toHaveTextContent(/cannot exceed/i);

    // Partial payment ₹4,000 via UPI
    await user.clear(amountInput);
    await user.type(amountInput, '4000');
    await user.click(within(modal).getByRole('radio', { name: /upi/i }));
    await user.type(within(modal).getByLabelText(/transaction ref/i), 'UTR-TEST-4000');
    await user.click(within(modal).getByRole('button', { name: /confirm mock payment/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('kpi-pending-count')).toHaveTextContent('0');
    expect(screen.getByTestId('kpi-partial-count')).toHaveTextContent('3');

    // Payment history shows new immutable entry & Details modal opens read-only
    const historyTable = screen.getByRole('table', { name: /payment history/i });
    expect(within(historyTable).getByText('UTR-TEST-4000')).toBeInTheDocument();
    await user.click(
      within(historyTable).getByRole('button', { name: /inspect pay-sample-0005/i }),
    );
    const detailDialog = screen.getByRole('dialog', { name: /pay-sample-0005/i });
    expect(within(detailDialog).getByText(/read-only mock payment record/i)).toBeInTheDocument();
    await user.click(within(detailDialog).getByRole('button', { name: /^close$/i }));

    // Record remaining Full Balance -> transitions to Paid!
    await user.click(screen.getByRole('button', { name: /record payment for inv-sample-1082/i }));
    const modal2 = screen.getByRole('dialog', { name: /record payment/i });
    await user.click(within(modal2).getByRole('button', { name: /full balance/i }));
    expect(within(modal2).getByTestId('payment-remaining-preview')).toHaveTextContent('₹0');
    await user.click(within(modal2).getByRole('button', { name: /confirm mock payment/i }));

    // INV-SAMPLE-1082 disappears from Outstanding list
    const outstandingTable = screen.getByRole('table', { name: /outstanding invoices/i });
    expect(within(outstandingTable).queryByText('INV-SAMPLE-1082')).not.toBeInTheDocument();

    // Navigate to Billing History -> INV-SAMPLE-1082 is NOW "Paid" and snapshot preserved!
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    await user.click(within(sidebar).getByRole('link', { name: /billing history/i }));
    await waitFor(() => {
      expect(screen.getByTestId('kpi-paid-invoices')).toHaveTextContent('3');
    });
    const historyRow = within(screen.getByRole('table'))
      .getByText('INV-SAMPLE-1082')
      .closest('tr')!;
    expect(within(historyRow).getByText('Paid')).toBeInTheDocument();
    expect(within(historyRow).getByText('Kumar General Store')).toBeInTheDocument();
  });

  it('blocks unauthorized users lacking payments:record from /collections', () => {
    renderAt('/collections', ['inventory:manage_products']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(screen.queryByRole('heading', { name: /payment collections/i })).not.toBeInTheDocument();
  });
});

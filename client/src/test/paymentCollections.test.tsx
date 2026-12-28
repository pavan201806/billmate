import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { computeBillingHistorySummary } from '../features/billing-history/utils/billingHistoryUtils';
import {
  applyEffectiveAccounting,
  computeCollectionsSummary,
  useInvoicePaymentStore,
} from '../features/payments/store/useInvoicePaymentStore';
import type { PermissionCode } from '../types/auth';

vi.mock('../features/billing/api/invoicesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/billing/api/invoicesApi')>();
  return {
    ...actual,
    invoicesApi: {
      ...actual.invoicesApi,
      listInvoices: vi.fn(async (query) => {
        const { invoices, creditAdjustments } = useInvoicePaymentStore.getState();
        const effective = invoices.map((inv) => applyEffectiveAccounting(inv, creditAdjustments));
        const filtered = query?.invoiceStatus
          ? effective.filter((inv) => inv.invoiceStatus === query.invoiceStatus)
          : effective;
        const page = query?.page ?? 1;
        const limit = query?.limit ?? 100;
        const start = (page - 1) * limit;
        return {
          items: filtered.slice(start, start + limit),
          pagination: {
            page,
            limit,
            totalItems: filtered.length,
            totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
          },
          summary: computeBillingHistorySummary(invoices, creditAdjustments),
        };
      }),
    },
  };
});

vi.mock('../features/payments/api/paymentsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/payments/api/paymentsApi')>();
  return {
    ...actual,
    paymentsApi: {
      ...actual.paymentsApi,
      listPayments: vi.fn(async () => {
        const { payments } = useInvoicePaymentStore.getState();
        return {
          items: payments,
          pagination: { page: 1, limit: 100, totalItems: payments.length, totalPages: 1 },
        };
      }),
      getCollectionsSummary: vi.fn(async () => {
        const { invoices, payments, creditAdjustments } = useInvoicePaymentStore.getState();
        const summary = computeCollectionsSummary(invoices, payments, creditAdjustments);
        return {
          ...summary,
          outstandingInvoiceCount: summary.pendingCount + summary.partialCount,
        };
      }),
      createPayment: vi.fn(async (payload) => {
        const alloc = payload.allocations[0];
        const res = useInvoicePaymentStore.getState().recordPayment({
          invoiceId: alloc.invoiceId,
          amountPaise: payload.amountPaise,
          paymentMethod: payload.paymentMethod,
          paymentDate: payload.paymentDate,
          transactionReference: payload.transactionReference,
          notes: payload.notes,
          recordedBy: 'Rajesh Sharma',
        });
        if (!res.ok || !res.payment || !res.invoice) {
          throw new Error(res.error ?? 'Failed to record payment');
        }
        return {
          payment: res.payment,
          replayed: false,
          updatedInvoices: [
            {
              id: res.invoice.id,
              invoiceNumber: res.invoice.invoiceNumber,
              amountPaidPaise: res.invoice.amountPaidPaise,
              effectiveBalanceDuePaise: res.invoice.balanceDuePaise,
              paymentStatus:
                res.invoice.paymentStatus === 'Paid'
                  ? 'PAID'
                  : res.invoice.paymentStatus === 'Partial'
                    ? 'PARTIAL'
                    : 'PENDING',
            },
          ],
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

describe('Payment Collections UI (API-backed) & Billing History Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStoreForTests();
    useInvoicePaymentStore.getState().resetStore();
  });

  it('prevents overpayment, zero/negative payment, and payments on cancelled or paid invoices at store level', () => {
    const store = useInvoicePaymentStore.getState();
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1080',
        amountPaise: 1000,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh',
      }).ok,
    ).toBe(false);
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1084',
        amountPaise: 1000,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh',
      }).ok,
    ).toBe(false);
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1082',
        amountPaise: 99999999,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh',
      }).ok,
    ).toBe(false);
    expect(
      store.recordPayment({
        invoiceId: 'inv-sample-1082',
        amountPaise: 0,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh',
      }).ok,
    ).toBe(false);
  });

  it('renders live KPIs, filters outstanding invoices by search/status/date, and excludes paid & cancelled', async () => {
    const user = userEvent.setup();
    renderAt('/collections');

    await waitFor(() => {
      expect(screen.getByTestId('kpi-pending-count')).toHaveTextContent('1');
    });
    expect(screen.getByTestId('kpi-partial-count')).toHaveTextContent('2');
    expect(screen.getByRole('note')).toHaveTextContent(/live collections ledger/i);

    const outstandingTable = screen.getByRole('table', { name: /outstanding invoices/i });
    expect(within(outstandingTable).queryByText('INV-SAMPLE-1084')).not.toBeInTheDocument();
    expect(within(outstandingTable).queryByText('INV-SAMPLE-1080')).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/filter outstanding by payment status/i),
      'Pending',
    );
    expect(within(outstandingTable).getByText('INV-SAMPLE-1082')).toBeInTheDocument();
    expect(within(outstandingTable).queryByText('INV-SAMPLE-1085')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    await user.type(screen.getByLabelText(/search outstanding invoices/i), 'Ravi');
    expect(within(outstandingTable).getByText('INV-SAMPLE-1085')).toBeInTheDocument();
    expect(within(outstandingTable).queryByText('INV-SAMPLE-1082')).not.toBeInTheDocument();
  });

  it('validates amount, records partial & full payments, logs receipts, and syncs Billing History', async () => {
    const user = userEvent.setup();
    renderAt('/collections');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /record payment for inv-sample-1082/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /record payment for inv-sample-1082/i }));
    const modal = screen.getByRole('dialog', { name: /record payment/i });

    await user.click(within(modal).getByRole('button', { name: /^confirm payment$/i }));
    expect(within(modal).getByRole('alert')).toHaveTextContent(/amount is required/i);

    const amountInput = within(modal).getByLabelText(/payment amount/i);
    await user.type(amountInput, '999999');
    await user.click(within(modal).getByRole('button', { name: /^confirm payment$/i }));
    expect(within(modal).getByRole('alert')).toHaveTextContent(/cannot exceed/i);

    await user.clear(amountInput);
    await user.type(amountInput, '4000');
    await user.click(within(modal).getByRole('radio', { name: /upi/i }));
    await user.type(within(modal).getByLabelText(/transaction ref/i), 'UTR-TEST-4000');
    await user.click(within(modal).getByRole('button', { name: /^confirm payment$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('kpi-pending-count')).toHaveTextContent('0');
      expect(screen.getByTestId('kpi-partial-count')).toHaveTextContent('3');
    });

    const historyTable = screen.getByRole('table', { name: /payment history/i });
    expect(within(historyTable).getByText('UTR-TEST-4000')).toBeInTheDocument();
    await user.click(
      within(historyTable).getByRole('button', { name: /inspect pay-sample-0005/i }),
    );
    const detailDialog = screen.getByRole('dialog', { name: /pay-sample-0005/i });
    expect(within(detailDialog).getByText(/immutable payment receipt record/i)).toBeInTheDocument();
    await user.click(within(detailDialog).getByRole('button', { name: /^close$/i }));

    await user.click(screen.getByRole('button', { name: /record payment for inv-sample-1082/i }));
    const modal2 = screen.getByRole('dialog', { name: /record payment/i });
    await user.click(within(modal2).getByRole('button', { name: /full balance/i }));
    expect(within(modal2).getByTestId('payment-remaining-preview')).toHaveTextContent('₹0');
    await user.click(within(modal2).getByRole('button', { name: /^confirm payment$/i }));

    await waitFor(() => {
      const outstandingTable = screen.getByRole('table', { name: /outstanding invoices/i });
      expect(within(outstandingTable).queryByText('INV-SAMPLE-1082')).not.toBeInTheDocument();
    });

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

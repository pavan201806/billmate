import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { invoicesApi } from '../features/billing/api/invoicesApi';
import { customersApi } from '../features/customers/api/customersApi';
import { dashboardApi, type DashboardSummaryDTO } from '../features/dashboard/api/dashboardApi';
import {
  DASHBOARD_VIEW_STORAGE_KEY,
  resetDashboardViewStoreForTests,
  useDashboardViewStore,
} from '../features/dashboard/store/useDashboardViewStore';
import { paymentsApi } from '../features/payments/api/paymentsApi';
import { reportsApi } from '../features/reports/api/reportsApi';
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
    activeBeatCount: 2,
    byBeat: [
      {
        beatId: 'b1',
        beatCode: 'BT-001',
        beatName: 'Market Route',
        customerCount: 7,
        netSalesPaise: 1500000,
        outstandingPaise: 300000,
      },
    ],
  },
};

const INVENTORY_ONLY_SUMMARY: DashboardSummaryDTO = {
  inventory: { totalProducts: 42, lowStockCount: 3, outOfStockCount: 1 },
  financials: null,
};

const seedAuth = (roleKey: RoleKey, roleName: string, permissions: PermissionCode[]) => {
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
    business: { id: 'b1', name: 'Sri Balaji Mart', code: 'SBM01', status: 'ACTIVE' },
    role: { key: roleKey, name: roleName },
    permissions,
    session: {
      id: 's1',
      deviceLabel: 'Counter 1',
      rememberTerminal: false,
      lastActiveAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  });
};

const renderDashboard = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AppRoutes />
    </MemoryRouter>,
  );

describe('Simple Dashboard Role Switcher', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    resetDashboardViewStoreForTests();
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue(OWNER_SUMMARY);
    vi.spyOn(paymentsApi, 'getCollectionsSummary').mockResolvedValue({
      totalOutstandingPaise: 450000,
      outstandingInvoiceCount: 4,
      totalCollectedPaise: 1900000,
      partialCount: 1,
      pendingCount: 3,
    });
    vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
      items: [
        {
          id: 'inv1',
          invoiceNumber: 'INV-2026-0001',
          customerId: 'c1',
          customerCode: 'CUST-0001',
          customerName: 'Lakshmi Traders',
          customerPhone: '9876500001',
          customerType: 'Wholesale',
          beatId: 'b1',
          beatCode: 'BT-001',
          beatName: 'Market Route',
          invoiceDate: new Date().toISOString(),
          items: [],
          subtotalPaise: 500000,
          discountPaise: 0,
          taxPaise: 0,
          grandTotalPaise: 500000,
          amountPaidPaise: 200000,
          balanceDuePaise: 300000,
          paymentMethod: 'Cash',
          paymentStatus: 'Partial',
          invoiceStatus: 'Active',
          createdBy: 'Rajesh Sharma',
        },
      ],
      pagination: { page: 1, limit: 5, totalItems: 1, totalPages: 1 },
      summary: {
        totalCount: 1,
        totalSalesPaise: 500000,
        paidCount: 0,
        paidPercent: 0,
        partialCount: 1,
        partialPercent: 100,
        pendingCount: 0,
        pendingBalancePaise: 300000,
      },
    });
    vi.spyOn(paymentsApi, 'listPayments').mockResolvedValue({
      items: [
        {
          id: 'pay1',
          receiptReference: 'RCP-0001',
          invoiceId: 'inv1',
          invoiceNumber: 'INV-2026-0001',
          customerId: 'c1',
          customerName: 'Lakshmi Traders',
          customerPhone: '9876500001',
          amountPaise: 200000,
          paymentMethod: 'UPI',
          paymentDate: new Date().toISOString(),
          recordedBy: 'Rajesh Sharma',
          createdAt: new Date().toISOString(),
        },
      ],
      pagination: { page: 1, limit: 5, totalItems: 1, totalPages: 1 },
    });
    vi.spyOn(customersApi, 'listCustomers').mockResolvedValue({
      items: [
        {
          id: 'c1',
          customerCode: 'CUST-0001',
          name: 'Lakshmi Traders',
          phone: '9876500001',
          customerType: 'Wholesale',
          openingBalancePaise: 0,
          outstandingBalancePaise: 300000,
          beatId: 'b1',
          beat: { id: 'b1', beatCode: 'BT-001', name: 'Market Route', status: 'Active' },
          status: 'Active',
          createdAt: '2026-12-01',
          updatedAt: '2026-12-01',
        },
      ],
      pagination: { page: 1, limit: 5, totalItems: 1, totalPages: 1 },
      summary: {
        total: 12,
        active: 12,
        inactiveCount: 0,
        wholesale: 5,
        retail: 7,
        withDues: 4,
        totalOutstandingPaise: 450000,
      },
    });
    vi.spyOn(reportsApi, 'getSalesReport').mockResolvedValue({
      range: { from: '2026-12-24', to: '2026-12-30' },
      summary: {
        totalInvoices: 1,
        grossSalesPaise: 500000,
        returnCreditsPaise: 0,
        netSalesPaise: 500000,
        averageInvoicePaise: 500000,
      },
      trend: [
        {
          dateKey: '2026-12-30',
          invoiceCount: 1,
          grossSalesPaise: 500000,
          returnCreditsPaise: 0,
          netSalesPaise: 500000,
          taxPaise: 0,
        },
      ],
    });
    vi.spyOn(reportsApi, 'getCollectionsReport').mockResolvedValue({
      range: { from: '2026-12-24', to: '2026-12-30' },
      totalCollectedPaise: 200000,
      outgoingRefundsPaise: 0,
      outgoingRefundCount: 0,
      byMethod: [{ method: 'UPI', count: 1, amountPaise: 200000 }],
      trend: [{ dateKey: '2026-12-30', count: 1, amountPaise: 200000 }],
    });
  });

  it('defaults to Admin without writing to localStorage and displays all 13 modules', async () => {
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderDashboard();

    expect(await screen.findByRole('heading', { name: /business dashboard/i })).toBeInTheDocument();
    expect(useDashboardViewStore.getState().viewMode).toBe('admin');
    expect(localStorage.getItem(DASHBOARD_VIEW_STORAGE_KEY)).toBeNull();

    const switcher = screen.getByRole('button', { name: /dashboard view: admin/i });
    expect(switcher).toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    for (const label of [
      /^dashboard$/i,
      /\+ add sale/i,
      /^sale invoices$/i,
      /sales return \/ credit note/i,
      /items & inventory/i,
      /purchase bills/i,
      /stock audit/i,
      /^customers$/i,
      /beat management/i,
      /payment-in/i,
      /reports & analytics/i,
      /staff management/i,
      /^settings$/i,
    ]) {
      expect(within(sidebar).getByRole('link', { name: label })).toBeInTheDocument();
    }
  });

  it('switches to Accountant view, filters sidebar, updates dashboard, and closes dropdown', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderDashboard();

    await screen.findByRole('heading', { name: /business dashboard/i });
    await user.click(screen.getByRole('button', { name: /dashboard view: admin/i }));

    const menu = screen.getByRole('menu', { name: /switch dashboard view/i });
    expect(within(menu).getByRole('menuitemradio', { name: /^admin/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(menu).getByRole('menuitemradio', { name: /^accountant/i }));

    // Dropdown closes after selection & auth state stays intact
    expect(screen.queryByRole('menu', { name: /switch dashboard view/i })).not.toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(localStorage.getItem(DASHBOARD_VIEW_STORAGE_KEY)).toBe('accountant');

    // Sidebar displays only Accountant modules
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    expect(within(sidebar).getByRole('link', { name: /^dashboard$/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /^sale invoices$/i })).toBeInTheDocument();
    expect(
      within(sidebar).getByRole('link', { name: /sales return \/ credit note/i }),
    ).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /^customers$/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /payment-in/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /reports & analytics/i })).toBeInTheDocument();

    expect(within(sidebar).queryByRole('link', { name: /\+ add sale/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /items & inventory/i }),
    ).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /purchase bills/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /stock audit/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /staff management/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /^settings$/i })).not.toBeInTheDocument();

    // Accountant dashboard content
    expect(
      await screen.findByRole('heading', { name: /accounting dashboard/i }),
    ).toBeInTheDocument();
    expect(await screen.findByTestId('acc-total-sales')).toHaveTextContent('₹23,500');
    expect(screen.getByTestId('acc-total-collections')).toHaveTextContent('₹19,000');
    expect(screen.getByTestId('acc-outstanding')).toHaveTextContent('₹4,500');
    expect(screen.getByTestId('acc-pending-invoices')).toHaveTextContent('4');
    expect(
      await screen.findByRole('heading', { name: /financial trends \(last 7 days\)/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /recent invoices/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /recent collections/i })).toBeInTheDocument();
    expect(screen.queryByTestId('dash-total-products')).not.toBeInTheDocument();
  });

  it('switches to Normal Sales view with sales KPIs, beat performance, and restricted sidebar', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    renderDashboard();

    await screen.findByRole('heading', { name: /business dashboard/i });
    await user.click(screen.getByRole('button', { name: /dashboard view: admin/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /normal sales/i }));

    expect(localStorage.getItem(DASHBOARD_VIEW_STORAGE_KEY)).toBe('sales');
    const sidebar = screen.getByRole('complementary', { name: /primary navigation/i });
    expect(within(sidebar).getByRole('link', { name: /^dashboard$/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /\+ add sale/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /^sale invoices$/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /^customers$/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /beat management/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /payment-in/i })).toBeInTheDocument();

    expect(
      within(sidebar).queryByRole('link', { name: /staff management/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /^settings$/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /purchase bills/i }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: /stock audit/i })).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /reports & analytics/i }),
    ).not.toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: /items & inventory/i }),
    ).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: /sales dashboard/i })).toBeInTheDocument();
    expect(await screen.findByTestId('sales-today-total')).toHaveTextContent('₹5,000');
    expect(screen.getByTestId('sales-month-total')).toHaveTextContent('₹5,000');
    expect(screen.getByTestId('sales-active-customers')).toHaveTextContent('12');
    expect(screen.getByTestId('sales-customer-dues')).toHaveTextContent('₹4,500');
    expect(
      screen.getByRole('heading', { name: /beat-wise sales performance/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /recent transactions/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /financial trends/i })).not.toBeInTheDocument();
  });

  it('persists selected view mode across simulated refresh and safely defaults invalid values', async () => {
    localStorage.setItem(DASHBOARD_VIEW_STORAGE_KEY, 'accountant');
    useDashboardViewStore.getState().hydrateViewMode();
    seedAuth('OWNER', 'Owner / Administrator', ['app:full_access']);
    const { unmount } = renderDashboard();

    expect(
      await screen.findByRole('heading', { name: /accounting dashboard/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dashboard view: accountant/i })).toBeInTheDocument();
    unmount();

    localStorage.setItem(DASHBOARD_VIEW_STORAGE_KEY, 'unknown-mode');
    useDashboardViewStore.getState().hydrateViewMode();
    expect(useDashboardViewStore.getState().viewMode).toBe('admin');
  });

  it('does not expose financial KPIs or call report endpoints when user lacks reports:export', async () => {
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue(INVENTORY_ONLY_SUMMARY);
    const salesReportSpy = vi.spyOn(reportsApi, 'getSalesReport');
    const colReportSpy = vi.spyOn(reportsApi, 'getCollectionsReport');

    localStorage.setItem(DASHBOARD_VIEW_STORAGE_KEY, 'accountant');
    useDashboardViewStore.getState().hydrateViewMode();
    seedAuth('BILLING', 'Billing Staff', [
      'billing:create',
      'billing:view_history',
      'payments:record',
    ]);
    renderDashboard();

    expect(
      await screen.findByRole('heading', { name: /accounting dashboard/i }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('acc-total-sales')).not.toBeInTheDocument();
    expect(
      screen.getByText(/financial summary metrics require reporting permission/i),
    ).toBeInTheDocument();
    expect(salesReportSpy).not.toHaveBeenCalled();
    expect(colReportSpy).not.toHaveBeenCalled();
  });
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { invoicesApi } from '../features/billing/api/invoicesApi';
import { customersApi } from '../features/customers/api/customersApi';
import { dashboardApi } from '../features/dashboard/api/dashboardApi';
import { resetDashboardViewStoreForTests } from '../features/dashboard/store/useDashboardViewStore';
import { paymentsApi } from '../features/payments/api/paymentsApi';
import { dailyStockRegisterApi } from '../features/reports/api/dailyStockRegisterApi';
import { reportsApi } from '../features/reports/api/reportsApi';
import type { PermissionCode, RoleKey } from '../types/auth';

const seedAuth = (roleKey: RoleKey, permissions: PermissionCode[]) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'tok',
    user: {
      id: 'u1',
      fullName: 'Rajesh Sharma',
      username: 'rajesh.owner',
      phone: '9876543210',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: { id: 'b1', name: 'Sri Balaji Mart', code: 'SBM01', status: 'ACTIVE' },
    role: { key: roleKey, name: roleKey },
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

const mockAllApis = () => {
  vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue({
    inventory: { totalProducts: 10, lowStockCount: 2, outOfStockCount: 1 },
    financials: {
      invoiceCount: 12,
      grossSalesPaise: 5000000,
      returnCreditsPaise: 200000,
      netSalesPaise: 4800000,
      totalCollectedPaise: 3500000,
      totalOutstandingPaise: 1300000,
      pendingInvoiceCount: 3,
      activeCustomerCount: 8,
      activeBeatCount: 2,
      byBeat: [
        {
          beatId: 'b1',
          beatCode: 'BT-001',
          beatName: 'Central Market',
          customerCount: 5,
          netSalesPaise: 3200000,
          outstandingPaise: 800000,
        },
        {
          beatId: 'b2',
          beatCode: 'BT-002',
          beatName: 'Station Road',
          customerCount: 3,
          netSalesPaise: 1600000,
          outstandingPaise: 500000,
        },
      ],
    },
  });
  vi.spyOn(reportsApi, 'getSalesReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-30' },
    summary: {
      totalInvoices: 12,
      grossSalesPaise: 5000000,
      returnCreditsPaise: 200000,
      netSalesPaise: 4800000,
      averageInvoicePaise: 400000,
    },
    trend: [
      {
        dateKey: '2026-12-28',
        invoiceCount: 4,
        grossSalesPaise: 2000000,
        returnCreditsPaise: 100000,
        netSalesPaise: 1900000,
        taxPaise: 300000,
      },
      {
        dateKey: '2026-12-30',
        invoiceCount: 8,
        grossSalesPaise: 3000000,
        returnCreditsPaise: 100000,
        netSalesPaise: 2900000,
        taxPaise: 450000,
      },
    ],
    byBeat: [
      {
        beatId: 'b1',
        beatCode: 'BT-001',
        beatName: 'Central Market',
        invoiceCount: 7,
        grossSalesPaise: 3300000,
        returnCreditsPaise: 100000,
        netSalesPaise: 3200000,
      },
      {
        beatId: 'b2',
        beatCode: 'BT-002',
        beatName: 'Station Road',
        invoiceCount: 5,
        grossSalesPaise: 1700000,
        returnCreditsPaise: 100000,
        netSalesPaise: 1600000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getCollectionsReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-30' },
    totalCollectedPaise: 3500000,
    outgoingRefundsPaise: 100000,
    outgoingRefundCount: 1,
    byMethod: [
      { method: 'UPI', count: 5, amountPaise: 2000000 },
      { method: 'CASH', count: 4, amountPaise: 1500000 },
    ],
    trend: [
      { dateKey: '2026-12-28', count: 3, amountPaise: 1500000 },
      { dateKey: '2026-12-30', count: 6, amountPaise: 2000000 },
    ],
    byBeat: [
      {
        beatId: 'b1',
        beatCode: 'BT-001',
        beatName: 'Central Market',
        count: 6,
        amountPaise: 2500000,
      },
      {
        beatId: 'b2',
        beatCode: 'BT-002',
        beatName: 'Station Road',
        count: 3,
        amountPaise: 1000000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getProductsReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-30' },
    items: [
      {
        productId: 'p1',
        sku: 'SS-4L',
        productName: 'SS 4LTR',
        category: 'Oils',
        quantitySold: 25,
        quantityReturned: 1,
        grossSalesPaise: 3000000,
        returnCreditsPaise: 100000,
        netSalesPaise: 2900000,
      },
      {
        productId: 'p2',
        sku: 'FD-15KG',
        productName: 'FD 15KG',
        category: 'Ghee',
        quantitySold: 40,
        quantityReturned: 0,
        grossSalesPaise: 2000000,
        returnCreditsPaise: 0,
        netSalesPaise: 2000000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getCustomersReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-30' },
    items: [
      {
        customerId: 'c1',
        customerName: 'Lakshmi Traders',
        beatId: 'b1',
        beatCode: 'BT-001',
        beatName: 'Central Market',
        invoiceCount: 5,
        grossSalesPaise: 3200000,
        outstandingPaise: 800000,
      },
      {
        customerId: 'c2',
        customerName: 'Balaji Foods',
        beatId: 'b2',
        beatCode: 'BT-002',
        beatName: 'Station Road',
        invoiceCount: 1,
        grossSalesPaise: 1600000,
        outstandingPaise: 500000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getOutstandingReport').mockResolvedValue({
    totalOutstandingPaise: 1300000,
    items: [
      {
        invoiceId: 'i1',
        invoiceNumber: 'INV-001',
        customerName: 'Lakshmi Traders',
        dateKey: '2026-12-28',
        grandTotalPaise: 1000000,
        amountPaidPaise: 200000,
        returnedCreditPaise: 0,
        effectiveBalanceDuePaise: 800000,
        paymentStatus: 'PARTIAL',
      },
    ],
  });
  vi.spyOn(reportsApi, 'getInventoryReport').mockResolvedValue({
    totalActiveSkus: 10,
    totalUnitsInStock: 120,
    lowStockCount: 2,
    outOfStockCount: 1,
    items: [
      {
        productId: 'p2',
        name: 'FK PM 15KG',
        sku: 'FK-15KG',
        category: 'Oils',
        unit: '15KG',
        availableStock: 0,
        lowStockThreshold: 5,
      },
    ],
  });
  vi.spyOn(dailyStockRegisterApi, 'getRegister').mockResolvedValue({
    date: '2026-12-30',
    todayDate: '2026-12-30',
    isToday: true,
    timezone: 'Asia/Kolkata',
    summary: {
      totalProducts: 2,
      totalPreviousClosingQty: 21,
      totalStockReceivedQty: 45,
      totalSaleQty: 41,
      totalAuditAdjustmentQty: 0,
      totalClosingStockQty: 25,
      totalCurrentStockQty: 25,
      zeroStockCount: 1,
      lowStockCount: 0,
      unreconciledCount: 0,
    },
    rows: [
      {
        serialNo: 1,
        productId: 'p1',
        productName: 'SS 4LTR',
        sku: 'SS-4L',
        category: 'Oils',
        unit: '4LTR',
        status: 'ACTIVE',
        lowStockThreshold: 5,
        previousClosingQty: 21,
        stockReceivedQty: 10,
        purchaseInQty: 10,
        returnRestockInQty: 0,
        openingEntryQty: 0,
        saleQty: 6,
        grossSaleOutQty: 6,
        saleCancelInQty: 0,
        auditAdjustmentQty: 0,
        closingStockQty: 25,
        liveStockQty: 25,
        reconciled: true,
        stockHealth: 'OK',
        movementCount: 2,
        sources: ['Purchase Bill', 'Sale Invoice'],
      },
      {
        serialNo: 2,
        productId: 'p2',
        productName: 'FK PM 15KG',
        sku: 'FK-15KG',
        category: 'Oils',
        unit: '15KG',
        status: 'ACTIVE',
        lowStockThreshold: 5,
        previousClosingQty: 0,
        stockReceivedQty: 35,
        purchaseInQty: 35,
        returnRestockInQty: 0,
        openingEntryQty: 0,
        saleQty: 35,
        grossSaleOutQty: 35,
        saleCancelInQty: 0,
        auditAdjustmentQty: 0,
        closingStockQty: 0,
        liveStockQty: 0,
        reconciled: true,
        stockHealth: 'OUT',
        movementCount: 2,
        sources: ['Purchase Bill', 'Sale Invoice'],
      },
    ],
  });
  vi.spyOn(paymentsApi, 'getCollectionsSummary').mockResolvedValue({
    totalOutstandingPaise: 1300000,
    outstandingInvoiceCount: 3,
    totalCollectedPaise: 3500000,
    partialCount: 1,
    pendingCount: 2,
  });
  vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
    items: [],
    pagination: { page: 1, limit: 5, totalItems: 0, totalPages: 1 },
    summary: {
      totalCount: 0,
      totalSalesPaise: 0,
      paidCount: 0,
      paidPercent: 0,
      partialCount: 0,
      partialPercent: 0,
      pendingCount: 0,
      pendingBalancePaise: 0,
    },
  });
  vi.spyOn(paymentsApi, 'listPayments').mockResolvedValue({
    items: [],
    pagination: { page: 1, limit: 5, totalItems: 0, totalPages: 1 },
  });
  vi.spyOn(customersApi, 'listCustomers').mockResolvedValue({
    items: [],
    pagination: { page: 1, limit: 5, totalItems: 0, totalPages: 1 },
    summary: {
      total: 8,
      active: 8,
      inactiveCount: 0,
      wholesale: 4,
      retail: 4,
      withDues: 2,
      totalOutstandingPaise: 1300000,
    },
  });
};

describe('Visual Dashboard & Business Analytics Enhancement', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    resetDashboardViewStoreForTests();
    mockAllApis();
  });

  it('renders full Admin visual analytics, supports product metric toggle, This Year preset, granularity caching, and Register charts', async () => {
    const user = userEvent.setup();
    const salesSpy = vi.spyOn(reportsApi, 'getSalesReport');
    seedAuth('OWNER', ['app:full_access']);

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('admin-analytics-section')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /sales performance trend/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^sales vs collections$/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /beat-wise sales vs collections/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /beat sales contribution/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /top 10 selling products/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /top customers by sales/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /highest outstanding balances/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /inventory distribution/i })).toBeInTheDocument();
    expect(screen.getByTestId('register-visual-analytics')).toBeInTheDocument();

    // Product toggle switches ranking order from value (SS 4LTR first) to qty (FD 15KG first)
    const prodList = screen.getByRole('list', { name: /top 10 selling products/i });
    expect(within(prodList).getAllByRole('listitem')[0]).toHaveTextContent('SS 4LTR');
    await user.click(screen.getByRole('button', { name: /^by qty$/i }));
    expect(within(prodList).getAllByRole('listitem')[0]).toHaveTextContent('FD 15KG');

    // Granularity toggle does NOT re-fetch cached sales report
    const callsBeforeGran = salesSpy.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /^monthly$/i }));
    expect(salesSpy.mock.calls.length).toBe(callsBeforeGran);

    // Selecting "This Year" triggers a fetch for Jan 1..today, switching back reuses cache
    await user.click(screen.getByRole('button', { name: /^this year$/i }));
    const callsAfterYear = salesSpy.mock.calls.length;
    expect(callsAfterYear).toBeGreaterThan(callsBeforeGran);
    await user.click(screen.getByRole('button', { name: /^last 30 days$/i }));
    expect(salesSpy.mock.calls.length).toBe(callsAfterYear);
  });

  it('renders Accountant and Normal Sales visual analytics cleanly and enforces RBAC gating', async () => {
    const user = userEvent.setup();
    seedAuth('OWNER', ['app:full_access']);
    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    await screen.findByTestId('admin-analytics-section');

    // Accountant view charts
    await user.click(screen.getByRole('button', { name: /dashboard view: admin/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /^accountant/i }));
    expect(
      await screen.findByRole('heading', { name: /payment method distribution/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /collection trend/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /sales returns & credit notes/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /customer-wise outstanding comparison/i }),
    ).toBeInTheDocument();

    // Normal Sales view charts
    await user.click(screen.getByRole('button', { name: /dashboard view: accountant/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /normal sales/i }));
    expect(
      await screen.findByRole('heading', { name: /^sales performance$/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^top selling products$/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /payment method distribution/i }),
    ).not.toBeInTheDocument();
    unmount();

    // Billing-only user without reports:export never fetches financial report APIs
    const salesSpy = vi.spyOn(reportsApi, 'getSalesReport');
    salesSpy.mockClear();
    resetDashboardViewStoreForTests();
    seedAuth('BILLING', ['billing:create', 'billing:view_history', 'payments:record']);
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue({
      inventory: { totalProducts: 10, lowStockCount: 2, outOfStockCount: 1 },
      financials: null,
    });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: /business dashboard/i });
    expect(screen.queryByTestId('admin-analytics-section')).not.toBeInTheDocument();
    expect(salesSpy).not.toHaveBeenCalled();
  });

  it('shows API error state and recovers on Retry when report fetch fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(reportsApi, 'getSalesReport')
      .mockRejectedValueOnce(new Error('Analytics unavailable'))
      .mockResolvedValueOnce({
        range: { from: '2026-12-01', to: '2026-12-30' },
        summary: {
          totalInvoices: 1,
          grossSalesPaise: 100000,
          returnCreditsPaise: 0,
          netSalesPaise: 100000,
          averageInvoicePaise: 100000,
        },
        trend: [
          {
            dateKey: '2026-12-30',
            invoiceCount: 1,
            grossSalesPaise: 100000,
            returnCreditsPaise: 0,
            netSalesPaise: 100000,
            taxPaise: 0,
          },
        ],
      });

    seedAuth('OWNER', ['app:full_access']);
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    const retryButtons = await screen.findAllByRole('button', { name: /retry/i });
    expect(retryButtons.length).toBeGreaterThan(0);
    await user.click(retryButtons[0]);
    expect(
      await screen.findByRole('img', { name: /sales performance trend line chart/i }),
    ).toBeInTheDocument();
  });
});

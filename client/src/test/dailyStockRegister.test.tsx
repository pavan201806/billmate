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
import {
  dailyStockRegisterApi,
  type DailyStockRegisterDTO,
} from '../features/reports/api/dailyStockRegisterApi';
import { reportsApi } from '../features/reports/api/reportsApi';

const REGISTER_DATA: DailyStockRegisterDTO = {
  date: '2026-12-30',
  todayDate: '2026-12-30',
  isToday: true,
  timezone: 'Asia/Kolkata',
  summary: {
    totalProducts: 3,
    totalPreviousClosingQty: 58,
    totalStockReceivedQty: 45,
    totalSaleQty: 41,
    totalAuditAdjustmentQty: 0,
    totalClosingStockQty: 62,
    totalCurrentStockQty: 62,
    zeroStockCount: 1,
    lowStockCount: 1,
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
    {
      serialNo: 3,
      productId: 'p3',
      productName: 'FK PALM 15LTR',
      sku: 'FKP-15L',
      category: 'Oils',
      unit: '15LTR',
      status: 'ACTIVE',
      lowStockThreshold: 40,
      previousClosingQty: 37,
      stockReceivedQty: 0,
      purchaseInQty: 0,
      returnRestockInQty: 0,
      openingEntryQty: 0,
      saleQty: 0,
      grossSaleOutQty: 0,
      saleCancelInQty: 0,
      auditAdjustmentQty: 0,
      closingStockQty: 37,
      liveStockQty: 37,
      reconciled: true,
      stockHealth: 'LOW',
      movementCount: 0,
      sources: [],
    },
  ],
};

const seedOwner = () => {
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
    role: { key: 'OWNER', name: 'Owner' },
    permissions: ['app:full_access'],
    session: {
      id: 's1',
      deviceLabel: 'Counter 1',
      rememberTerminal: false,
      lastActiveAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  });
};

describe('Daily Stock & Sales Register UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    resetDashboardViewStoreForTests();
    vi.spyOn(dashboardApi, 'getSummary').mockResolvedValue({
      inventory: { totalProducts: 3, lowStockCount: 1, outOfStockCount: 1 },
      financials: {
        invoiceCount: 2,
        grossSalesPaise: 500000,
        returnCreditsPaise: 0,
        netSalesPaise: 500000,
        totalCollectedPaise: 400000,
        totalOutstandingPaise: 100000,
        pendingInvoiceCount: 1,
        activeCustomerCount: 2,
      },
    });
    vi.spyOn(dailyStockRegisterApi, 'getRegister').mockResolvedValue(REGISTER_DATA);
    vi.spyOn(dailyStockRegisterApi, 'getProductMovements').mockResolvedValue({
      productId: 'p1',
      range: { from: '2026-12-01', to: '2026-12-30' },
      items: [
        {
          id: 'm1',
          productId: 'p1',
          productName: 'SS 4LTR',
          sku: 'SS-4L',
          unit: '4LTR',
          movementType: 'PURCHASE_IN',
          quantityDelta: 10,
          resultingQuantity: 31,
          sourceType: 'Purchase',
          sourceId: 'po1',
          actorStaffId: 'u1',
          actorName: 'Rajesh Sharma',
          reference: 'PO-001',
          reason: null,
          occurredAt: '2026-12-30T09:00:00.000Z',
        },
      ],
    });
    vi.spyOn(paymentsApi, 'getCollectionsSummary').mockResolvedValue({
      totalOutstandingPaise: 100000,
      outstandingInvoiceCount: 1,
      totalCollectedPaise: 400000,
      partialCount: 0,
      pendingCount: 1,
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
        total: 0,
        active: 0,
        inactiveCount: 0,
        wholesale: 0,
        retail: 0,
        withDues: 0,
        totalOutstandingPaise: 0,
      },
    });
    vi.spyOn(reportsApi, 'getSalesReport').mockResolvedValue({
      range: { from: '2026-12-24', to: '2026-12-30' },
      summary: {
        totalInvoices: 0,
        grossSalesPaise: 0,
        returnCreditsPaise: 0,
        netSalesPaise: 0,
        averageInvoicePaise: 0,
      },
      trend: [],
    });
    vi.spyOn(reportsApi, 'getCollectionsReport').mockResolvedValue({
      range: { from: '2026-12-24', to: '2026-12-30' },
      totalCollectedPaise: 0,
      outgoingRefundsPaise: 0,
      outgoingRefundCount: 0,
      byMethod: [],
      trend: [],
    });
  });

  it('renders full register with KPIs, zero-movement rows, highlights, date nav, history modal & print', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const regSpy = vi.spyOn(dailyStockRegisterApi, 'getRegister');

    seedOwner();
    render(
      <MemoryRouter initialEntries={['/inventory/daily-register']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: /daily stock & sales register/i }),
    ).toBeInTheDocument();
    expect(await screen.findByTestId('reg-total-products')).toHaveTextContent('3');
    expect(screen.getByTestId('reg-total-received')).toHaveTextContent('45');
    expect(screen.getByTestId('reg-total-sold')).toHaveTextContent('41');
    expect(screen.getByTestId('reg-total-closing')).toHaveTextContent('62');
    expect(screen.getByTestId('reg-zero-stock')).toHaveTextContent('1');
    expect(screen.getByTestId('reg-low-stock')).toHaveTextContent('1');

    const table = screen.getByRole('table', { name: /daily stock and sales register/i });
    expect(within(table).getByText('SS 4LTR')).toBeInTheDocument();
    expect(within(table).getByText('FK PM 15KG')).toBeInTheDocument();
    expect(within(table).getByText('FK PALM 15LTR')).toBeInTheDocument();

    // Filter to Zero Stock only
    await user.click(screen.getByRole('button', { name: /^zero stock$/i }));
    expect(within(table).getByText('FK PM 15KG')).toBeInTheDocument();
    expect(within(table).queryByText('SS 4LTR')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^all$/i }));

    // Open movement history modal
    await user.click(within(table).getAllByRole('button', { name: /^history$/i })[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(await screen.findByText('PO-001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close movement history/i }));

    // Previous day triggers re-fetch
    const callsBefore = regSpy.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /previous day/i }));
    expect(regSpy.mock.calls.length).toBeGreaterThan(callsBefore);

    // Print button invokes window.print
    await user.click(screen.getByRole('button', { name: /print register/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('adapts register columns across Admin, Accountant, and Normal Sales dashboard views', async () => {
    const user = userEvent.setup();
    seedOwner();
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    // Admin view: full register including Stock Adjustment link & Closing/Stock/Sale/Adj.
    expect(
      await screen.findByRole('heading', { level: 2, name: /daily stock & sales register/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /stock adjustment/i })).toBeInTheDocument();

    // Switch to Accountant: sales-related summary without stock adjustment controls
    await user.click(screen.getByRole('button', { name: /dashboard view: admin/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /^accountant/i }));
    expect(
      await screen.findByRole('heading', { name: /daily product sales summary/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /stock adjustment/i })).not.toBeInTheDocument();

    // Switch to Normal Sales: pure sales view without Export CSV or stock adjustment
    await user.click(screen.getByRole('button', { name: /dashboard view: accountant/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /normal sales/i }));
    expect(
      await screen.findByRole('heading', { name: /^daily product sales$/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /stock adjustment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export csv/i })).not.toBeInTheDocument();
  });
});

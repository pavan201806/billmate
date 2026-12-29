import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { useInvoicePaymentStore } from '../features/payments/store/useInvoicePaymentStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { reportsApi } from '../features/reports/api/reportsApi';
import { determineGranularity, resolveDateRange } from '../features/reports/utils/dateRangeUtils';
import { computeReportsSnapshot } from '../features/reports/utils/reportCalculations';
import { buildReportCsv, escapeCsvField } from '../features/reports/utils/reportCsvExport';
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

const mockReportsEndpoints = () => {
  vi.spyOn(reportsApi, 'getInventoryReport').mockResolvedValue({
    totalActiveSkus: 2,
    totalUnitsInStock: 22,
    lowStockCount: 1,
    outOfStockCount: 0,
    items: [
      {
        productId: 'p1',
        name: 'Gold Drop Refined Oil 15 kg',
        sku: 'OIL-GD15',
        category: 'Oils',
        unit: 'Tin',
        availableStock: 18,
        lowStockThreshold: 5,
      },
      {
        productId: 'p2',
        name: 'India Gate Basmati Rice 25 kg',
        sku: 'RIC-BA25',
        category: 'Grains',
        unit: 'Bag',
        availableStock: 4,
        lowStockThreshold: 5,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getSalesReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-28' },
    summary: {
      totalInvoices: 5,
      grossSalesPaise: 5200000,
      returnCreditsPaise: 200000,
      netSalesPaise: 5000000,
      averageInvoicePaise: 1040000,
    },
    trend: [
      {
        dateKey: '2026-12-27',
        invoiceCount: 5,
        grossSalesPaise: 5200000,
        returnCreditsPaise: 200000,
        netSalesPaise: 5000000,
        taxPaise: 250000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getCollectionsReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-28' },
    totalCollectedPaise: 4057500,
    outgoingRefundsPaise: 100000,
    outgoingRefundCount: 1,
    byMethod: [{ method: 'UPI', count: 2, amountPaise: 4057500 }],
    trend: [{ dateKey: '2026-12-27', count: 2, amountPaise: 4057500 }],
  });
  vi.spyOn(reportsApi, 'getOutstandingReport').mockResolvedValue({
    totalOutstandingPaise: 942500,
    items: [
      {
        invoiceId: 'inv-1',
        invoiceNumber: 'INV-2026-0001',
        customerName: 'Ravi Stores',
        dateKey: '2026-12-26',
        grandTotalPaise: 1500000,
        amountPaidPaise: 557500,
        returnedCreditPaise: 0,
        effectiveBalanceDuePaise: 942500,
        paymentStatus: 'PARTIAL',
      },
    ],
  });
  vi.spyOn(reportsApi, 'getPurchasesReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-28' },
    totalPurchaseValuePaise: 3000000,
    trend: [{ dateKey: '2026-12-20', count: 2, totalValuePaise: 3000000 }],
  });
  vi.spyOn(reportsApi, 'getProductsReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-28' },
    items: [
      {
        productId: 'p1',
        sku: 'OIL-GD15',
        productName: 'Gold Drop Refined Oil 15 kg',
        category: 'Oils',
        quantitySold: 10,
        quantityReturned: 1,
        grossSalesPaise: 2500000,
        returnCreditsPaise: 200000,
        netSalesPaise: 2300000,
      },
    ],
  });
  vi.spyOn(reportsApi, 'getCustomersReport').mockResolvedValue({
    range: { from: '2026-12-01', to: '2026-12-28' },
    items: [
      {
        customerId: 'c1',
        customerName: 'Ravi Stores',
        invoiceCount: 3,
        grossSalesPaise: 3500000,
        outstandingPaise: 942500,
      },
    ],
  });
  vi.spyOn(reportsApi, 'exportCsv').mockResolvedValue(
    new Blob(['Date,Invoices\n2026-12-27,5\n'], { type: 'text/csv' }),
  );
};

describe('Reports & Analytics calculations, CSV export, and UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useInvoicePaymentStore.getState().resetStore();
    useProductStore.getState().resetProducts();
    useCustomerStore.getState().resetCustomers();
    mockReportsEndpoints();
  });

  it('resolves date range presets and chooses appropriate trend granularity', () => {
    const ref = '2026-12-28';
    expect(resolveDateRange('today', undefined, undefined, ref)).toMatchObject({
      from: '2026-12-28',
      to: '2026-12-28',
    });
    expect(resolveDateRange('last_7_days', undefined, undefined, ref)).toMatchObject({
      from: '2026-12-22',
      to: '2026-12-28',
    });
    expect(resolveDateRange('last_30_days', undefined, undefined, ref)).toMatchObject({
      from: '2026-11-29',
      to: '2026-12-28',
    });
    expect(resolveDateRange('this_month', undefined, undefined, ref)).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-28',
    });
    expect(resolveDateRange('previous_month', undefined, undefined, ref)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(determineGranularity('2026-12-22', '2026-12-28')).toBe('day');
    expect(determineGranularity('2026-12-01', '2026-12-28')).toBe('week');
    expect(determineGranularity('2026-09-01', '2026-12-28')).toBe('month');
  });

  it('excludes cancelled invoices, deduplicates payments, reconciles product revenue, and preserves customer snapshots', () => {
    const { invoices, payments } = useInvoicePaymentStore.getState();
    const products = useProductStore.getState().products;

    const ravi = useCustomerStore.getState().customers.find((c) => c.customerCode === 'CUST-1001')!;
    useCustomerStore.getState().updateCustomer(ravi.id, {
      customerCode: ravi.customerCode,
      name: 'Renamed Ravi Group',
      phone: ravi.phone,
      customerType: 'Wholesale',
    });
    const customers = useCustomerStore.getState().customers;

    const duplicatedPayments = [...payments, payments[0]];
    const range = resolveDateRange('this_month', undefined, undefined, '2026-12-28');
    const snap = computeReportsSnapshot(invoices, duplicatedPayments, products, customers, range);

    expect(snap.sales.totalInvoices).toBe(5);
    expect(snap.sales.cancelledExcludedCount).toBe(1);
    expect(snap.payments.paymentsInRange).toHaveLength(4);
    expect(snap.sales.totalCollectedPaise).toBe(4057500);
    expect(snap.inventory.productSalesRows.reduce((sum, row) => sum + row.revenuePaise, 0)).toBe(
      snap.sales.totalSalesPaise,
    );
    const raviSales = snap.customers.topCustomersBySales.find((c) => c.customerId === 'cust-001');
    expect(raviSales?.customerName).toBe('Ravi Stores');
  });

  it('builds safe RFC-4180 CSV exports with formula neutralization', () => {
    expect(escapeCsvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsvField('Ravi, "Stores"')).toBe('"Ravi, ""Stores"""');

    const { invoices, payments } = useInvoicePaymentStore.getState();
    const { products } = useProductStore.getState();
    const { customers } = useCustomerStore.getState();
    const range = resolveDateRange('this_month', undefined, undefined, '2026-12-28');
    const snap = computeReportsSnapshot(invoices, payments, products, customers, range);

    const salesCsv = buildReportCsv(snap, 'sales');
    expect(salesCsv.rowCount).toBe(5);
    expect(salesCsv.csvContent).toContain('INV-SAMPLE-1085');
    expect(salesCsv.csvContent).not.toContain('INV-SAMPLE-1080');
  });

  it('renders live Reports page, switches all 7 tabs, exports CSV from server, and prints', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-csv');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderAt('/reports');

    expect(
      await screen.findByRole('heading', { name: /reports & business analytics/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('5 active invoice(s)')).toBeInTheDocument();
    expect(screen.getByText(/Refunds \(separate\):/i)).toBeInTheDocument();

    // Export CSV via backend API
    await user.click(screen.getByRole('button', { name: /export csv/i }));
    await waitFor(() => expect(reportsApi.exportCsv).toHaveBeenCalledTimes(1));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/exported sales csv/i)).toBeInTheDocument();

    // Switch through all tabs
    await user.click(screen.getByRole('tab', { name: /^collections$/i }));
    expect(screen.getByText('2026-12-27')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^total receivable$/i }));
    expect(screen.getByText('INV-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('Ravi Stores')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^purchases$/i }));
    expect(screen.getByText('2026-12-20')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /product sales/i }));
    expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^customers$/i }));
    expect(screen.getByText('Ravi Stores')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /inventory stock/i }));
    expect(screen.getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();

    // Print report triggers window.print
    await user.click(screen.getByRole('button', { name: /print report/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces RBAC: allows inventory-only reports without financial calls or CSV export, blocks unauthorized users', async () => {
    const { unmount } = renderAt('/reports', ['inventory:view_reports']);
    expect(
      await screen.findByRole('heading', { name: /reports & business analytics/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export csv/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /sales trend/i })).not.toBeInTheDocument();
    expect(reportsApi.getSalesReport).not.toHaveBeenCalled();
    expect(reportsApi.getCollectionsReport).not.toHaveBeenCalled();
    expect(reportsApi.getOutstandingReport).not.toHaveBeenCalled();
    unmount();

    renderAt('/reports', ['billing:create']);
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(
      screen.queryByRole('heading', { name: /reports & business analytics/i }),
    ).not.toBeInTheDocument();
  });
});

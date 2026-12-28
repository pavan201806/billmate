import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { useInvoicePaymentStore } from '../features/payments/store/useInvoicePaymentStore';
import { useProductStore } from '../features/products/store/useProductStore';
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

describe('Reports & Analytics calculations, CSV export, and UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useInvoicePaymentStore.getState().resetStore();
    useProductStore.getState().resetProducts();
    useCustomerStore.getState().resetCustomers();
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

    // Rename live customer to verify historical sales attribution stays anchored to snapshots
    const ravi = useCustomerStore.getState().customers.find((c) => c.customerCode === 'CUST-1001')!;
    useCustomerStore.getState().updateCustomer(ravi.id, {
      customerCode: ravi.customerCode,
      name: 'Renamed Ravi Group',
      phone: ravi.phone,
      customerType: 'Wholesale',
    });
    const customers = useCustomerStore.getState().customers;

    // Duplicate a payment entry to verify deduplication guard
    const duplicatedPayments = [...payments, payments[0]];
    const range = resolveDateRange('this_month', undefined, undefined, '2026-12-28');
    const snap = computeReportsSnapshot(invoices, duplicatedPayments, products, customers, range);

    // 6 invoices total in Dec 2026, 1 cancelled (INV-SAMPLE-1080) -> 5 active
    expect(snap.sales.totalInvoices).toBe(5);
    expect(snap.sales.cancelledExcludedCount).toBe(1);
    expect(
      snap.sales.activeInvoicesInRange.some((i) => i.invoiceNumber === 'INV-SAMPLE-1080'),
    ).toBe(false);

    // Payments deduplicated: 4 unique receipts totaling ₹40,575
    expect(snap.payments.paymentsInRange).toHaveLength(4);
    expect(snap.sales.totalCollectedPaise).toBe(4057500);

    // All 4 payment methods represented
    const methodMap = new Map(snap.payments.byMethod.map((m) => [m.method, m.amountPaise]));
    expect(methodMap.get('UPI')).toBe(1000000);
    expect(methodMap.get('Bank Transfer')).toBe(2887500);
    expect(methodMap.get('Cash')).toBe(70000);
    expect(methodMap.get('Card')).toBe(100000);

    // Distinct totals: revenue, collected, and outstanding
    expect(snap.sales.averageInvoiceValuePaise).toBe(
      Math.round(snap.sales.totalSalesPaise / snap.sales.totalInvoices),
    );
    expect(snap.sales.totalOutstandingPaise).toBeGreaterThan(0);
    expect(snap.sales.totalSalesPaise).not.toBe(snap.sales.totalCollectedPaise);

    // Product revenue reconciles EXACTLY with totalSalesPaise
    const sumProductRevenue = snap.inventory.productSalesRows.reduce(
      (sum, row) => sum + row.revenuePaise,
      0,
    );
    expect(sumProductRevenue).toBe(snap.sales.totalSalesPaise);

    // Live inventory status counts from useProductStore (6 in-stock, 2 low-stock, 1 out-of-stock)
    expect(snap.inventory.totalActiveProducts).toBe(9);
    expect(snap.inventory.inStockCount).toBe(6);
    expect(snap.inventory.lowStockCount).toBe(2);
    expect(snap.inventory.outOfStockCount).toBe(1);

    // Customer analytics uses live counts & historical invoice snapshot names
    expect(snap.customers.totalActiveCustomers).toBe(4);
    expect(snap.customers.wholesaleCount).toBe(3);
    expect(snap.customers.retailCount).toBe(1);
    const raviSales = snap.customers.topCustomersBySales.find((c) => c.customerId === 'cust-001');
    expect(raviSales?.customerName).toBe('Ravi Stores');
    expect(raviSales?.invoiceCount).toBe(1); // Cancelled invoice excluded
  });

  it('builds safe RFC-4180 CSV exports for all tabs and handles empty ranges', () => {
    expect(escapeCsvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsvField('Ravi, "Stores"')).toBe('"Ravi, ""Stores"""');

    const { invoices, payments } = useInvoicePaymentStore.getState();
    const { products } = useProductStore.getState();
    const { customers } = useCustomerStore.getState();

    const range = resolveDateRange('this_month', undefined, undefined, '2026-12-28');
    const snap = computeReportsSnapshot(invoices, payments, products, customers, range);

    const salesCsv = buildReportCsv(snap, 'sales');
    expect(salesCsv.rowCount).toBe(5);
    expect(salesCsv.filename).toBe('billmate-sales-report-2026-12-01-to-2026-12-28.csv');
    expect(salesCsv.csvContent).toContain('Grand Total (INR)');
    expect(salesCsv.csvContent).toContain('INV-SAMPLE-1085');
    expect(salesCsv.csvContent).not.toContain('INV-SAMPLE-1080'); // Cancelled excluded

    const colCsv = buildReportCsv(snap, 'collection');
    expect(colCsv.rowCount).toBe(4);
    expect(colCsv.csvContent).toContain('Amount Collected (INR)');

    const outCsv = buildReportCsv(snap, 'outstanding');
    expect(outCsv.rowCount).toBe(3);
    expect(outCsv.csvContent).toContain('Outstanding Balance (INR)');

    const prodCsv = buildReportCsv(snap, 'product');
    expect(prodCsv.rowCount).toBeGreaterThan(0);
    expect(prodCsv.csvContent).toContain('Sales Revenue (INR)');

    // Empty date range (Previous Month = Nov 2026)
    const emptyRange = resolveDateRange('previous_month', undefined, undefined, '2026-12-28');
    const emptySnap = computeReportsSnapshot(invoices, payments, products, customers, emptyRange);
    expect(emptySnap.sales.totalInvoices).toBe(0);
    expect(emptySnap.sales.totalSalesPaise).toBe(0);
    expect(buildReportCsv(emptySnap, 'sales').rowCount).toBe(0);
  });

  it('renders Reports page, switches presets/tabs, handles empty range, exports CSV, and prints', async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-csv');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderAt('/reports');

    expect(
      screen.getByRole('heading', { name: /reports & business analytics/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/preview analytics/i);
    expect(screen.getByTestId('kpi-total-invoices')).toHaveTextContent('5');
    expect(screen.getByTestId('status-paid-count')).toHaveTextContent('2');
    expect(screen.getByTestId('status-partial-count')).toHaveTextContent('2');
    expect(screen.getByTestId('status-pending-count')).toHaveTextContent('1');
    expect(screen.getByTestId('inventory-lowstock-count')).toHaveTextContent('2');
    expect(screen.getByTestId('inventory-outofstock-count')).toHaveTextContent('1');
    expect(screen.getByTestId('customer-wholesale-count')).toHaveTextContent('3');
    expect(screen.getByTestId('customer-retail-count')).toHaveTextContent('1');

    // Export CSV for active Sales Report tab
    await user.click(screen.getByRole('button', { name: /export csv/i }));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('export-status-message')).toHaveTextContent(/exported 5 rows/i);

    // Switch through detailed report tabs
    await user.click(screen.getByRole('tab', { name: /collection report/i }));
    expect(
      within(screen.getByRole('table', { name: /collection report/i })).getByText(
        'PAY-SAMPLE-0001',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /outstanding report/i }));
    expect(
      within(screen.getByRole('table', { name: /outstanding report/i })).getByText('Ravi Stores'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /product sales report/i }));
    expect(
      within(screen.getByRole('table', { name: /product sales report/i })).getByText(
        'Gold Drop Refined Oil 15 kg',
      ),
    ).toBeInTheDocument();

    // Switch to Previous Month -> graceful empty state & disabled Export CSV
    await user.click(screen.getByRole('button', { name: /previous month/i }));
    expect(screen.getByTestId('kpi-total-invoices')).toHaveTextContent('0');
    expect(screen.getByText(/no active sales in this period/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled();

    // Switch to Custom Range -> validate invalid start > end dates
    await user.click(screen.getByRole('button', { name: /custom range/i }));
    const fromInput = screen.getByLabelText(/from date/i);
    const toInput = screen.getByLabelText(/to date/i);
    await user.clear(fromInput);
    await user.type(fromInput, '2026-12-28');
    await user.clear(toInput);
    await user.type(toInput, '2026-12-20');
    expect(screen.getByRole('alert')).toHaveTextContent(/start date cannot be after end date/i);

    // Print report triggers window.print
    await user.click(screen.getByRole('button', { name: /print report/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces RBAC: allows inventory:view_reports without Export CSV, blocks unauthorized users', () => {
    const { unmount } = renderAt('/reports', ['inventory:view_reports']);
    expect(
      screen.getByRole('heading', { name: /reports & business analytics/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export csv/i })).not.toBeInTheDocument();
    unmount();

    renderAt('/reports', ['billing:create']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    expect(
      screen.queryByRole('heading', { name: /reports & business analytics/i }),
    ).not.toBeInTheDocument();
  });
});

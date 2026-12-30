import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { invoicesApi } from '../features/billing/api/invoicesApi';
import type { PermissionCode } from '../types/auth';
import { INITIAL_CUSTOMERS } from '../features/customers/data/mockCustomers';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import { productsApi } from '../features/products/api/productsApi';
import { INITIAL_PRODUCTS } from '../features/products/data/mockProducts';
import { useProductStore } from '../features/products/store/useProductStore';

vi.mock('../features/billing/api/invoicesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/billing/api/invoicesApi')>();
  return {
    ...actual,
    invoicesApi: {
      ...actual.invoicesApi,
      createInvoice: vi.fn(),
    },
  };
});

vi.mock('../features/customers/api/customersApi', () => ({
  customersApi: {
    listCustomers: vi.fn(async () => ({
      items: INITIAL_CUSTOMERS.map((c) => ({ ...c })),
      pagination: { page: 1, limit: 100, totalItems: INITIAL_CUSTOMERS.length, totalPages: 1 },
      summary: {
        total: INITIAL_CUSTOMERS.length,
        active: INITIAL_CUSTOMERS.length,
        inactiveCount: 0,
        wholesale: 3,
        retail: 1,
        withDues: 3,
        totalOutstandingPaise: 1440000,
      },
    })),
  },
}));

vi.mock('../features/products/api/productsApi', () => ({
  productsApi: {
    listCategories: vi.fn(async () =>
      ['Edible Oils', 'Rice & Grains', 'Sugar & Pulses', 'Dairy & Essentials'].map((name, idx) => ({
        id: `cat-${idx + 1}`,
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        isActive: true,
        productCount: 2,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      })),
    ),
    listProducts: vi.fn(async () => ({
      items: INITIAL_PRODUCTS.map((p) => ({ ...p })),
      pagination: { page: 1, limit: 100, totalItems: INITIAL_PRODUCTS.length, totalPages: 1 },
      summary: {
        total: INITIAL_PRODUCTS.length,
        inStock: 6,
        lowStock: 2,
        outOfStock: 1,
        inactiveCount: 0,
      },
    })),
  },
}));

const renderPos = (
  permissions: PermissionCode[] = ['billing:create', 'billing:view_history', 'payments:record'],
) => {
  useAuthStore.setState({
    isInitialized: true,
    isAuthenticated: true,
    accessToken: 'test-token',
    user: {
      id: 'u1',
      fullName: 'Suresh Kumar',
      username: 'suresh.pos1',
      phone: '9880112233',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: {
      id: 'b1',
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    },
    role: { key: 'BILLING', name: 'Billing Staff' },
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
    <MemoryRouter initialEntries={['/billing/new']}>
      <AppRoutes />
    </MemoryRouter>,
  );
};

describe('New Billing (POS) Screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(invoicesApi.createInvoice).mockReset();
    resetAuthStoreForTests();
    useCustomerStore.getState().resetCustomers();
    useProductStore.getState().resetProducts();
  });

  it('searches products by name/SKU, filters by category, and disables out-of-stock products', async () => {
    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/search item by name or sku \/ item code/i);
    await user.type(searchInput, 'OIL-GD15');
    expect(screen.getByText('Gold Drop Refined Oil 15 kg')).toBeInTheDocument();
    expect(screen.queryByText('Sona Masoori Rice 25 kg')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.click(screen.getByRole('tab', { name: 'Sugar & Pulses' }));
    expect(screen.getByText('Sugar 50 kg (M-30 Grade)')).toBeInTheDocument();
    expect(screen.getByText('Toor Dal 1 kg Pack')).toBeInTheDocument();
    expect(screen.queryByText('Gold Drop Refined Oil 15 kg')).not.toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: /toor dal 1 kg pack is out of stock/i }),
    ).toBeDisabled();
  });

  it('adds items, updates quantity with stock cap, removes items, and clears cart', async () => {
    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add india gate basmati rice 25 kg to cart/i }),
      ).toBeInTheDocument();
    });

    const addBasmati = screen.getByRole('button', {
      name: /add india gate basmati rice 25 kg to cart/i,
    });
    await user.click(addBasmati);

    const increaseBtn = screen.getByRole('button', {
      name: /increase quantity for india gate basmati rice 25 kg/i,
    });
    await user.click(increaseBtn);
    await user.click(increaseBtn);
    await user.click(increaseBtn);

    expect(increaseBtn).toBeDisabled();
    expect(screen.getByText(/max available stock reached \(4\)/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /decrease quantity for india gate basmati rice 25 kg/i }),
    );
    expect(
      screen.getByLabelText(/^quantity for india gate basmati rice 25 kg$/i),
    ).toHaveTextContent('3');

    await user.click(screen.getByRole('button', { name: /add tata iodized salt 1 kg to cart/i }));
    await user.click(screen.getByRole('button', { name: /remove india gate basmati rice 25 kg/i }));
    expect(screen.queryByText(/max available stock/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear cart/i }));
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('selects customer, retries with same Idempotency-Key on error, persists invoice, refreshes stock, and starts new bill', async () => {
    const createMock = vi.mocked(invoicesApi.createInvoice);
    const listProductsMock = vi.mocked(productsApi.listProducts);

    const conflictErr = new AxiosError('Conflict', '409', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        success: false,
        error: {
          code: 'INSUFFICIENT_STOCK',
          message: 'Insufficient stock for Gold Drop Refined Oil 15 kg.',
        },
      },
    });

    createMock.mockRejectedValueOnce(conflictErr).mockResolvedValueOnce({
      replayed: false,
      invoice: {
        id: 'inv-live-1',
        invoiceNumber: 'INV-2627-0001',
        customerId: 'cust-1',
        customerCode: 'CUST-1001',
        customerName: 'Ravi Stores',
        customerPhone: '9876543210',
        customerType: 'Wholesale',
        invoiceDate: '2026-12-28T10:30:00.000Z',
        items: [
          {
            productId: INITIAL_PRODUCTS[0].id,
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 1,
            unitPricePaise: 240000,
            taxRatePercent: 5,
            lineSubtotalPaise: 240000,
            lineTaxPaise: 10000,
          },
        ],
        subtotalPaise: 240000,
        discountPaise: 40000,
        taxPaise: 10000,
        grandTotalPaise: 210000,
        amountPaidPaise: 0,
        balanceDuePaise: 210000,
        paymentMethod: 'UPI',
        paymentStatus: 'Pending',
        invoiceStatus: 'Active',
        createdBy: 'Suresh Kumar',
      },
    });

    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/add at least one product/i);

    await user.click(screen.getByRole('button', { name: /change customer/i }));
    await user.type(
      screen.getByLabelText(/search customer by name, phone, or code/i),
      '9876543210',
    );
    await user.click(screen.getByRole('button', { name: /ravi stores/i }));
    expect(screen.getByText('Previous Outstanding')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );

    const discountInput = screen.getByLabelText(/discount/i);
    await user.type(discountInput, '5000');
    expect(screen.getByRole('alert')).toHaveTextContent(/discount cannot exceed/i);

    await user.clear(discountInput);
    await user.type(discountInput, '400');
    expect(screen.getByTestId('pos-grand-total')).toHaveTextContent('₹2,100');

    await user.click(screen.getByRole('radio', { name: /upi/i }));

    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    const dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    expect(within(dialog).getByText('Ravi Stores')).toBeInTheDocument();
    expect(within(dialog).getByText('UPI')).toBeInTheDocument();
    expect(within(dialog).getByText('₹2,100')).toBeInTheDocument();

    const callsBeforeSubmit = listProductsMock.mock.calls.length;

    // First attempt fails with INSUFFICIENT_STOCK
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/insufficient stock/i);
    });
    const firstKey = createMock.mock.calls[0][1];
    expect(firstKey.length).toBeGreaterThanOrEqual(8);

    // Retry must reuse the exact same Idempotency-Key
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    await waitFor(() => {
      expect(within(dialog).getByText(/invoice saved successfully/i)).toBeInTheDocument();
    });
    expect(createMock.mock.calls[1][1]).toBe(firstKey);
    expect(within(dialog).getByRole('status')).toHaveTextContent('INV-2627-0001');

    await waitFor(() => {
      expect(listProductsMock.mock.calls.length).toBeGreaterThan(callsBeforeSubmit);
    });

    await user.click(within(dialog).getByRole('button', { name: /start new sale/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('supports atomic Paid in Full checkout and displays receipt number and print button', async () => {
    const createMock = vi.mocked(invoicesApi.createInvoice);
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    createMock.mockResolvedValueOnce({
      replayed: false,
      invoice: {
        id: 'inv-paid-1',
        invoiceNumber: 'INV-2627-0010',
        customerId: 'WALK-IN',
        customerCode: 'WALK-IN',
        customerName: 'Walk-in Customer',
        customerPhone: '—',
        customerType: 'Walk-in',
        invoiceDate: '2026-12-28T11:00:00.000Z',
        items: [
          {
            productId: INITIAL_PRODUCTS[0].id,
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 1,
            unitPricePaise: 240000,
            taxRatePercent: 5,
            lineSubtotalPaise: 240000,
            lineTaxPaise: 12000,
          },
        ],
        subtotalPaise: 240000,
        discountPaise: 0,
        taxPaise: 12000,
        grandTotalPaise: 252000,
        amountPaidPaise: 252000,
        balanceDuePaise: 0,
        paymentMethod: 'UPI',
        paymentStatus: 'Paid',
        invoiceStatus: 'Active',
        createdBy: 'Suresh Kumar',
      },
      initialPaymentReceipt: {
        id: 'pay-1',
        receiptReference: 'REC-2627-0010',
        amountPaise: 252000,
        paymentMethod: 'UPI',
        paymentDate: '2026-12-28',
        transactionReference: 'UTR-123456',
      },
    });

    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));

    const dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    await user.click(within(dialog).getByRole('radio', { name: /paid in full/i }));
    await user.click(within(dialog).getByRole('radio', { name: /upi/i }));
    await user.type(within(dialog).getByLabelText(/transaction reference/i), 'UTR-123456');

    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));

    await waitFor(() => {
      expect(within(dialog).getByText(/invoice saved successfully/i)).toBeInTheDocument();
    });
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0].initialPayment).toMatchObject({
      amountPaise: 252000,
      paymentMethod: 'UPI',
      transactionReference: 'UTR-123456',
    });
    expect(within(dialog).getByTestId('checkout-receipt-ref')).toHaveTextContent('REC-2627-0010');
    expect(within(dialog).getByTestId('checkout-balance-due')).toHaveTextContent('₹0');
    expect(within(dialog).getAllByText('Paid').length).toBeGreaterThanOrEqual(1);

    await user.click(within(dialog).getByRole('button', { name: /print invoice/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });

  it('validates Partial Payment amount and sends exact initialPayment paise', async () => {
    const createMock = vi.mocked(invoicesApi.createInvoice);
    createMock.mockResolvedValueOnce({
      replayed: false,
      invoice: {
        id: 'inv-part-1',
        invoiceNumber: 'INV-2627-0011',
        customerId: 'WALK-IN',
        customerCode: 'WALK-IN',
        customerName: 'Walk-in Customer',
        customerPhone: '—',
        customerType: 'Walk-in',
        invoiceDate: '2026-12-28T11:00:00.000Z',
        items: [
          {
            productId: INITIAL_PRODUCTS[0].id,
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 1,
            unitPricePaise: 240000,
            taxRatePercent: 5,
            lineSubtotalPaise: 240000,
            lineTaxPaise: 12000,
          },
        ],
        subtotalPaise: 240000,
        discountPaise: 0,
        taxPaise: 12000,
        grandTotalPaise: 252000,
        amountPaidPaise: 100000,
        balanceDuePaise: 152000,
        paymentMethod: 'Cash',
        paymentStatus: 'Partial',
        invoiceStatus: 'Active',
        createdBy: 'Suresh Kumar',
      },
      initialPaymentReceipt: {
        id: 'pay-2',
        receiptReference: 'REC-2627-0011',
        amountPaise: 100000,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
      },
    });

    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));

    const dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    await user.click(within(dialog).getByRole('radio', { name: /partial payment/i }));

    // Empty amount rejected (clear the 50% auto-fill first)
    const amountInput = within(dialog).getByLabelText(/amount received/i);
    await user.clear(amountInput);
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/enter a valid received amount/i);
    expect(createMock).not.toHaveBeenCalled();

    // Amount exceeding grand total rejected
    await user.type(amountInput, '3000');
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/cannot exceed/i);
    expect(createMock).not.toHaveBeenCalled();

    // Valid partial payment
    await user.clear(amountInput);
    await user.type(amountInput, '1000');
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));

    await waitFor(() => {
      expect(within(dialog).getByText(/invoice saved successfully/i)).toBeInTheDocument();
    });
    expect(createMock.mock.calls[0][0].initialPayment?.amountPaise).toBe(100000);
    expect(within(dialog).getByTestId('checkout-receipt-ref')).toHaveTextContent('REC-2627-0011');
    expect(within(dialog).getAllByText('Partial').length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByTestId('checkout-balance-due')).toHaveTextContent('₹1,520');
  });

  it('locks checkout to Unpaid when staff lacks payments:record permission', async () => {
    const createMock = vi.mocked(invoicesApi.createInvoice);
    createMock.mockResolvedValueOnce({
      replayed: false,
      invoice: {
        id: 'inv-nopay-1',
        invoiceNumber: 'INV-2627-0012',
        customerId: 'WALK-IN',
        customerCode: 'WALK-IN',
        customerName: 'Walk-in Customer',
        customerPhone: '—',
        customerType: 'Walk-in',
        invoiceDate: '2026-12-28T11:00:00.000Z',
        items: [
          {
            productId: INITIAL_PRODUCTS[0].id,
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 1,
            unitPricePaise: 240000,
            taxRatePercent: 5,
            lineSubtotalPaise: 240000,
            lineTaxPaise: 12000,
          },
        ],
        subtotalPaise: 240000,
        discountPaise: 0,
        taxPaise: 12000,
        grandTotalPaise: 252000,
        amountPaidPaise: 0,
        balanceDuePaise: 252000,
        paymentMethod: 'Cash',
        paymentStatus: 'Pending',
        invoiceStatus: 'Active',
        createdBy: 'Suresh Kumar',
      },
    });

    const user = userEvent.setup();
    renderPos(['billing:create', 'billing:view_history']);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));

    const dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    expect(within(dialog).queryByRole('radio', { name: /paid in full/i })).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('radio', { name: /partial payment/i }),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText(/payment-in permission/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    await waitFor(() => {
      expect(within(dialog).getByText(/invoice saved successfully/i)).toBeInTheDocument();
    });
    expect(createMock.mock.calls[0][0].initialPayment).toBeUndefined();
  });

  it('generates a new Idempotency-Key when checkout draft is edited after an error', async () => {
    const createMock = vi.mocked(invoicesApi.createInvoice);
    const conflictErr = new AxiosError('Conflict', '409', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        success: false,
        error: {
          code: 'INSUFFICIENT_STOCK',
          message: 'Insufficient stock for Gold Drop Refined Oil 15 kg.',
        },
      },
    });
    createMock.mockRejectedValueOnce(conflictErr).mockResolvedValueOnce({
      replayed: false,
      invoice: {
        id: 'inv-live-2',
        invoiceNumber: 'INV-2627-0002',
        customerId: 'WALK-IN',
        customerCode: 'WALK-IN',
        customerName: 'Walk-in Customer',
        customerPhone: '—',
        customerType: 'Walk-in',
        invoiceDate: '2026-12-28T11:00:00.000Z',
        items: [
          {
            productId: INITIAL_PRODUCTS[0].id,
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 1,
            unitPricePaise: 240000,
            taxRatePercent: 5,
            lineSubtotalPaise: 240000,
            lineTaxPaise: 12000,
          },
        ],
        subtotalPaise: 240000,
        discountPaise: 10000,
        taxPaise: 11500,
        grandTotalPaise: 241500,
        amountPaidPaise: 0,
        balanceDuePaise: 241500,
        paymentMethod: 'Cash',
        paymentStatus: 'Pending',
        invoiceStatus: 'Active',
        createdBy: 'Suresh Kumar',
      },
    });

    const user = userEvent.setup();
    renderPos();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /add gold drop refined oil 15 kg to cart/i }),
    );
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    let dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(/insufficient stock/i);
    });
    const firstKey = createMock.mock.calls[0][1];

    // Go back and edit discount => must generate a fresh Idempotency-Key on next submit
    await user.click(within(dialog).getByRole('button', { name: /back to bill/i }));
    await user.type(screen.getByLabelText(/discount/i), '100');
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    dialog = screen.getByRole('dialog', { name: /bill review & checkout preview/i });
    await user.click(within(dialog).getByRole('button', { name: /confirm & save invoice/i }));
    await waitFor(() => {
      expect(within(dialog).getByText(/invoice saved successfully/i)).toBeInTheDocument();
    });
    const secondKey = createMock.mock.calls[1][1];
    expect(secondKey).not.toBe(firstKey);
  });
});

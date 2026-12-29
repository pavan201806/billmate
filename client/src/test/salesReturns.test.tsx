import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { invoicesApi } from '../features/billing/api/invoicesApi';
import type { BillingHistoryInvoice } from '../features/billing-history/types';
import {
  getCustomerEffectiveInvoiceDuesPaise,
  getEffectiveInvoiceAccounting,
  useInvoicePaymentStore,
} from '../features/payments/store/useInvoicePaymentStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { returnsApi } from '../features/returns/api/returnsApi';
import { useSalesReturnStore } from '../features/returns/store/useSalesReturnStore';
import type { RefundRecord, SalesReturnRecord } from '../features/returns/types';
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
      phone: '9845012345',
      status: 'ACTIVE',
      lastLoginAt: null,
    },
    business: {
      id: 'b1',
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    },
    role: { key: permissions.includes('app:full_access') ? 'OWNER' : 'BILLING', name: 'Staff' },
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

const LIVE_INVOICE: BillingHistoryInvoice = {
  id: 'inv-live-1',
  invoiceNumber: 'INV-2026-1084',
  customerId: 'cust-1',
  customerCode: 'CUST-1001',
  customerName: 'Ravi Stores',
  customerPhone: '9845012345',
  customerType: 'Wholesale',
  invoiceDate: '2026-12-27T10:00:00.000Z',
  items: [
    {
      productId: 'prod-rice-ba25',
      productName: 'India Gate Basmati Rice 25 kg',
      sku: 'RIC-BA25',
      unit: 'Bag',
      quantity: 10,
      unitPricePaise: 275000,
      taxRatePercent: 5,
      lineSubtotalPaise: 2750000,
      lineTaxPaise: 137500,
    },
  ],
  subtotalPaise: 2750000,
  discountPaise: 0,
  taxPaise: 137500,
  grandTotalPaise: 2887500,
  amountPaidPaise: 2887500,
  balanceDuePaise: 0,
  paymentMethod: 'Bank Transfer',
  paymentStatus: 'Paid',
  invoiceStatus: 'Active',
  createdBy: 'Rajesh Sharma',
};

describe('Sales Returns & Refund Management UI + Accounting Consistency', () => {
  let apiReturns: SalesReturnRecord[];
  let apiRefunds: RefundRecord[];

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
    useInvoicePaymentStore.getState().resetStore();
    useSalesReturnStore.getState().resetReturns();
    vi.spyOn(useProductStore.getState(), 'fetchProducts').mockResolvedValue(true);

    apiReturns = [];
    apiRefunds = [];

    vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
      items: [LIVE_INVOICE],
      pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
      summary: {
        totalCount: 1,
        totalSalesPaise: 2887500,
        paidCount: 1,
        paidPercent: 100,
        partialCount: 0,
        partialPercent: 0,
        pendingCount: 0,
        pendingBalancePaise: 0,
      },
    });
    vi.spyOn(returnsApi, 'listReturns').mockImplementation(async () => ({
      items: apiReturns.map((r) => ({ ...r })),
      pagination: { page: 1, limit: 10, totalItems: apiReturns.length, totalPages: 1 },
      summary: {
        totalReturns: apiReturns.length,
        totalReturnedQuantity: apiReturns.reduce((s, r) => s + r.totalReturnQuantity, 0),
        totalRefundedPaise: apiRefunds.reduce((s, r) => s + r.amountPaise, 0),
        pendingRefundCount: apiReturns.filter(
          (r) => r.refundStatus === 'Pending' || r.refundStatus === 'Partially Refunded',
        ).length,
        pendingRefundAmountPaise: apiReturns.reduce(
          (s, r) => s + Math.max(0, r.refundableCapPaise - r.refundedAmountPaise),
          0,
        ),
      },
    }));
    vi.spyOn(returnsApi, 'listRefunds').mockImplementation(async () => ({
      items: [...apiRefunds],
      pagination: { page: 1, limit: 100, totalItems: apiRefunds.length, totalPages: 1 },
    }));
    vi.spyOn(returnsApi, 'createReturn').mockImplementation(async (payload) => {
      const created: SalesReturnRecord = {
        id: 'ret-1',
        returnNumber: 'RET-2026-0001',
        invoiceId: payload.invoiceId,
        invoiceNumber: 'INV-2026-1084',
        invoiceDate: LIVE_INVOICE.invoiceDate,
        customerId: 'cust-1',
        customerCode: 'CUST-1001',
        customerName: 'Ravi Stores',
        customerPhone: '9845012345',
        returnDate: payload.returnDate,
        reason: payload.reason,
        items: [
          {
            productId: 'prod-rice-ba25',
            productName: 'India Gate Basmati Rice 25 kg',
            sku: 'RIC-BA25',
            unit: 'Bag',
            originalQuantity: 10,
            previouslyReturnedQuantity: 0,
            returnQuantity: payload.items[0].returnQuantity,
            unitSellingPricePaise: 275000,
            taxRatePercent: 5,
            lineSubtotalPaise: 275000,
            lineDiscountPaise: 0,
            lineTaxPaise: 13750,
            lineTotalPaise: 288750,
            condition: payload.items[0].condition,
            restock: payload.items[0].restock,
            restockApplied: payload.items[0].condition !== 'Damaged' && payload.items[0].restock,
          },
        ],
        totalReturnQuantity: payload.items[0].returnQuantity,
        subtotalPaise: 275000,
        discountPaise: 0,
        taxPaise: 13750,
        returnTotalPaise: 288750,
        outstandingAdjustmentPaise: 0,
        refundableCapPaise: 288750,
        refundedAmountPaise: 0,
        returnStatus: 'Confirmed',
        refundStatus: 'Pending',
        restockStatus: payload.items[0].condition !== 'Damaged' ? 'Restocked' : 'No Restock',
        restockBatchApplied: payload.items[0].condition !== 'Damaged',
        createdBy: 'Rajesh Sharma',
        createdAt: '2026-12-28T10:00:00.000Z',
      };
      apiReturns = [created, ...apiReturns];
      return { salesReturn: created, replayed: false };
    });
    vi.spyOn(returnsApi, 'processRefund').mockImplementation(async (returnId, payload) => {
      const target = apiReturns.find((r) => r.id === returnId)!;
      const refund: RefundRecord = {
        id: 'ref-1',
        refundReference: 'REF-2026-0001',
        returnId,
        returnNumber: target.returnNumber,
        invoiceId: target.invoiceId,
        invoiceNumber: target.invoiceNumber,
        customerId: target.customerId,
        customerName: target.customerName,
        amountPaise: payload.amountPaise,
        refundMethod: payload.refundMethod,
        refundDate: payload.refundDate,
        processedBy: 'Rajesh Sharma',
        createdAt: '2026-12-28T11:00:00.000Z',
      };
      apiRefunds = [refund, ...apiRefunds];
      target.refundedAmountPaise = payload.amountPaise;
      target.refundStatus = 'Refunded';
      return { refund, salesReturn: { ...target }, replayed: false };
    });
  });

  it('creates a return via live API with Idempotency-Key and processes outgoing refund', async () => {
    const user = userEvent.setup();
    renderAt('/returns');

    expect(await screen.findByTestId('kpi-total-returns')).toHaveTextContent('0');

    await user.click(screen.getByRole('button', { name: /create sales return/i }));
    const modal = screen.getByRole('dialog', { name: /create customer sales return/i });
    await user.click(await within(modal).findByRole('button', { name: /inv-2026-1084/i }));
    await user.click(
      within(modal).getByLabelText(/select india gate basmati rice 25 kg for return/i),
    );
    await user.click(within(modal).getByRole('button', { name: /confirm sales return/i }));

    expect(await screen.findByTestId('kpi-total-returns')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-pending-refunds')).toHaveTextContent('1');
    expect(returnsApi.createReturn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(returnsApi.createReturn).mock.calls[0][1].length).toBeGreaterThanOrEqual(8);

    // Process full eligible refund via modal
    await user.click(screen.getByRole('button', { name: /process refund for ret-2026-0001/i }));
    const refModal = screen.getByRole('dialog', { name: /process refund/i });
    await user.click(within(refModal).getByRole('button', { name: /full eligible/i }));
    await user.click(within(refModal).getByRole('button', { name: /confirm refund/i }));

    expect(await screen.findByTestId('kpi-pending-refunds')).toHaveTextContent('0');
    expect(
      within(screen.getByRole('table', { name: /outgoing refund ledger/i })).getByText(
        'REF-2026-0001',
      ),
    ).toBeInTheDocument();
  });

  it('enforces RBAC: blocks inventory-only, hides Create for view-only, disables restock without inventory:update_stock', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/returns', ['inventory:manage_products']);
    expect(await screen.findByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    const { unmount: unmountView } = renderAt('/returns', ['billing:view_history']);
    expect(
      await screen.findByRole('heading', { name: /sales return \/ credit note/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create sales return/i })).not.toBeInTheDocument();
    unmountView();

    renderAt('/returns', ['billing:view_history', 'billing:cancel_adjust']);
    await user.click(await screen.findByRole('button', { name: /create sales return/i }));
    const modal = screen.getByRole('dialog', { name: /create customer sales return/i });
    await user.click(await within(modal).findByRole('button', { name: /inv-2026-1084/i }));
    await user.click(
      within(modal).getByLabelText(/select india gate basmati rice 25 kg for return/i),
    );
    expect(within(modal).getByLabelText(/restock india gate basmati/i)).toBeDisabled();
  });

  it('enforces credit-note-first accounting and damaged non-restock in store logic', () => {
    const orig1085 = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1085')!;
    const origBalanceBefore = orig1085.balanceDuePaise;

    const smallRet = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1085',
      returnDate: '2026-12-28',
      reason: 'Quality Issue',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        {
          productId: 'prod-oil-gd15',
          returnQuantity: 1,
          condition: 'Damaged',
          restock: true,
        },
      ],
    });
    expect(smallRet.ok).toBe(true);
    expect(smallRet.salesReturn!.restockStatus).toBe('No Restock');
    expect(smallRet.salesReturn!.refundableCapPaise).toBe(0);
    expect(smallRet.salesReturn!.outstandingAdjustmentPaise).toBe(
      smallRet.salesReturn!.returnTotalPaise,
    );

    const eff = getEffectiveInvoiceAccounting(
      useInvoicePaymentStore.getState().invoices.find((i) => i.id === 'inv-sample-1085')!,
      useInvoicePaymentStore.getState().creditAdjustments,
    );
    expect(eff.effectiveBalanceDuePaise).toBe(
      origBalanceBefore - smallRet.salesReturn!.returnTotalPaise,
    );
    expect(
      getCustomerEffectiveInvoiceDuesPaise(
        'cust-001',
        useInvoicePaymentStore.getState().invoices,
        useInvoicePaymentStore.getState().creditAdjustments,
      ),
    ).toBeGreaterThanOrEqual(0);
  });

  it('handles partial and full returns with exact integer-paise totals and blocks over-returns & cancelled invoices', () => {
    const basmatiStart = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock;
    const inv1084 = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1084')!;

    // Cancelled invoice & nonexistent invoice rejected
    expect(
      useSalesReturnStore.getState().createReturn({
        invoiceId: 'inv-sample-1080',
        returnDate: '2026-12-28',
        reason: 'Other',
        createdBy: 'Rajesh',
        canApplyRestock: true,
        items: [
          {
            productId: 'prod-oil-gd15',
            returnQuantity: 1,
            condition: 'Good / Sealed',
            restock: true,
          },
        ],
      }).ok,
    ).toBe(false);

    // Partial return of 4 bags (restocked)
    const part1 = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1084',
      returnDate: '2026-12-28',
      reason: 'Customer Changed Mind',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        {
          productId: 'prod-rice-ba25',
          returnQuantity: 4,
          condition: 'Good / Sealed',
          restock: true,
        },
      ],
    });
    expect(part1.ok).toBe(true);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 4);

    // Over-return across duplicate lines summing > 6 rejected
    expect(
      useSalesReturnStore.getState().createReturn({
        invoiceId: 'inv-sample-1084',
        returnDate: '2026-12-28',
        reason: 'Other',
        createdBy: 'Rajesh',
        canApplyRestock: true,
        items: [
          {
            productId: 'prod-rice-ba25',
            returnQuantity: 4,
            condition: 'Good / Sealed',
            restock: true,
          },
          {
            productId: 'prod-rice-ba25',
            returnQuantity: 3,
            condition: 'Good / Sealed',
            restock: true,
          },
        ],
      }).ok,
    ).toBe(false);

    // Final return of remaining 6 bags (Damaged -> NEVER restocked)
    const part2 = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1084',
      returnDate: '2026-12-28',
      reason: 'Defective / Damaged',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        {
          productId: 'prod-rice-ba25',
          returnQuantity: 6,
          condition: 'Damaged',
          restock: true,
        },
      ],
    });
    expect(part2.ok).toBe(true);
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 4);
    expect(part1.salesReturn!.returnTotalPaise + part2.salesReturn!.returnTotalPaise).toBe(
      inv1084.grandTotalPaise,
    );
  });

  it('prevents unpaid-balance refunds, caps refunds across multiple returns, and rejects archived-product restock atomically', () => {
    const incomingPaymentsCount = useInvoicePaymentStore.getState().payments.length;

    const unpaidRet = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1082',
      returnDate: '2026-12-28',
      reason: 'Quality Issue',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        {
          productId: 'prod-rice-sm25',
          returnQuantity: 2,
          condition: 'Good / Sealed',
          restock: true,
        },
      ],
    });
    expect(unpaidRet.ok).toBe(true);
    expect(unpaidRet.salesReturn?.refundStatus).toBe('Not Eligible');
    expect(
      useSalesReturnStore.getState().processRefund({
        returnId: unpaidRet.salesReturn!.id,
        amountPaise: 10000,
        refundMethod: 'Cash',
        refundDate: '2026-12-28',
        processedBy: 'Rajesh',
      }).ok,
    ).toBe(false);

    const r1 = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1085',
      returnDate: '2026-12-28',
      reason: 'Quality Issue',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        { productId: 'prod-oil-gd15', returnQuantity: 3, condition: 'Opened', restock: false },
      ],
    });
    const r2 = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1085',
      returnDate: '2026-12-28',
      reason: 'Wrong Item Delivered',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        { productId: 'prod-oil-gd15', returnQuantity: 2, condition: 'Opened', restock: false },
        { productId: 'prod-sug-m30', returnQuantity: 2, condition: 'Opened', restock: false },
      ],
    });
    expect(r1.ok && r2.ok).toBe(true);
    expect(r1.salesReturn!.refundableCapPaise + r2.salesReturn!.refundableCapPaise).toBe(1000000);
    expect(useInvoicePaymentStore.getState().payments).toHaveLength(incomingPaymentsCount);

    // Atomic restock failure when one product in batch is archived
    const ghee = useProductStore.getState().products.find((p) => p.id === 'prod-dairy-ghee')!;
    const fortune = useProductStore.getState().products.find((p) => p.id === 'prod-oil-fo01')!;
    const gheeBefore = ghee.availableStock;
    const fortuneBefore = fortune.availableStock;
    useProductStore.getState().setProductStatus(fortune.id, 'Inactive');

    const failBatch = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1083',
      returnDate: '2026-12-28',
      reason: 'Other',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        { productId: ghee.id, returnQuantity: 1, condition: 'Good / Sealed', restock: true },
        { productId: fortune.id, returnQuantity: 1, condition: 'Good / Sealed', restock: true },
      ],
    });
    expect(failBatch.ok).toBe(false);
    expect(useProductStore.getState().products.find((p) => p.id === ghee.id)!.availableStock).toBe(
      gheeBefore,
    );
    expect(
      useProductStore.getState().products.find((p) => p.id === fortune.id)!.availableStock,
    ).toBe(fortuneBefore);
  });
});

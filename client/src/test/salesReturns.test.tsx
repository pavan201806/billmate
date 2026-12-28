import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../app/router';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';
import { computeBillingHistorySummary } from '../features/billing-history/utils/billingHistoryUtils';
import { useCustomerStore } from '../features/customers/store/useCustomerStore';
import {
  computeCollectionsSummary,
  getCustomerEffectiveInvoiceDuesPaise,
  getEffectiveInvoiceAccounting,
  getInvoiceReturnedCreditPaise,
  useInvoicePaymentStore,
} from '../features/payments/store/useInvoicePaymentStore';
import { useProductStore } from '../features/products/store/useProductStore';
import { resolveDateRange } from '../features/reports/utils/dateRangeUtils';
import { computeReportsSnapshot } from '../features/reports/utils/reportCalculations';
import { useSalesReturnStore } from '../features/returns/store/useSalesReturnStore';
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

describe('Sales Returns & Refund Management UI + Inventory & Ledger Isolation', () => {
  beforeEach(() => {
    resetAuthStoreForTests();
    useProductStore.getState().resetProducts();
    useInvoicePaymentStore.getState().resetStore();
    useSalesReturnStore.getState().resetReturns();
  });

  it('handles partial and full returns with exact integer-paise totals and blocks over-returns & cancelled invoices', () => {
    const basmatiStart = useProductStore
      .getState()
      .products.find((p) => p.id === 'prod-rice-ba25')!.availableStock; // 4
    const inv1084 = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1084')!; // 10 Basmati bags, fully paid ₹28,875

    // Cancelled invoice rejected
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

    // Nonexistent invoice rejected
    expect(
      useSalesReturnStore.getState().createReturn({
        invoiceId: 'missing-inv',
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

    // Partial return of 4 bags (Good / Sealed, restocked)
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
    expect(part1.salesReturn?.restockStatus).toBe('Restocked');
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 4);

    // Over-return exceeding remaining (6) rejected (including duplicate lines summing > 6)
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

    // Final return of remaining 6 bags (Damaged -> MUST NOT restock!)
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
          restock: true, // Store forces false for Damaged items!
        },
      ],
    });
    expect(part2.ok).toBe(true);
    expect(part2.salesReturn?.restockStatus).toBe('No Restock');
    // Stock MUST stay basmatiStart + 4 (Damaged 6 bags not restocked!)
    expect(
      useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!.availableStock,
    ).toBe(basmatiStart + 4);

    // Cumulative full return matches original invoice grandTotalPaise to the exact paise
    expect(part1.salesReturn!.returnTotalPaise + part2.salesReturn!.returnTotalPaise).toBe(
      inv1084.grandTotalPaise,
    );
  });

  it('prevents unpaid-balance refunds, caps refunds across multiple returns, and rejects archived-product restock atomically', () => {
    const incomingPaymentsCount = useInvoicePaymentStore.getState().payments.length;

    // 1. Completely unpaid invoice (INV-SAMPLE-1082, amountPaid = 0) -> Not Eligible for refund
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
    expect(unpaidRet.salesReturn?.refundableCapPaise).toBe(0);
    expect(
      useSalesReturnStore.getState().processRefund({
        returnId: unpaidRet.salesReturn!.id,
        amountPaise: 10000,
        refundMethod: 'Cash',
        refundDate: '2026-12-28',
        processedBy: 'Rajesh',
      }).ok,
    ).toBe(false);

    // 2. Partially paid invoice (INV-SAMPLE-1085: paid ₹10,000, 5 Gold Drop tins + 2 Sugar bags)
    // Return 3 Gold Drop tins (worth > ₹7,000) and then 2 Gold Drop tins + 2 Sugar bags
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
    // Sum of refundable caps across both returns MUST NOT exceed ₹10,000 paid!
    expect(r1.salesReturn!.refundableCapPaise + r2.salesReturn!.refundableCapPaise).toBe(1000000);

    // Partial + full refund transitions on r2 (where unpaid balance is already ₹0) and incoming payments untouched
    const refPart = useSalesReturnStore.getState().processRefund({
      returnId: r2.salesReturn!.id,
      amountPaise: 200000,
      refundMethod: 'UPI',
      refundDate: '2026-12-28',
      processedBy: 'Rajesh',
    });
    expect(refPart.ok).toBe(true);
    expect(refPart.salesReturn?.refundStatus).toBe('Partially Refunded');

    // Over-refund blocked
    expect(
      useSalesReturnStore.getState().processRefund({
        returnId: r2.salesReturn!.id,
        amountPaise: r2.salesReturn!.refundableCapPaise,
        refundMethod: 'Cash',
        refundDate: '2026-12-28',
        processedBy: 'Rajesh',
      }).ok,
    ).toBe(false);

    // Complete remaining refund -> Refunded
    const remaining = r2.salesReturn!.refundableCapPaise - 200000;
    const refFinal = useSalesReturnStore.getState().processRefund({
      returnId: r2.salesReturn!.id,
      amountPaise: remaining,
      refundMethod: 'Cash',
      refundDate: '2026-12-28',
      processedBy: 'Rajesh',
    });
    expect(refFinal.ok).toBe(true);
    expect(refFinal.salesReturn?.refundStatus).toBe('Refunded');
    expect(useInvoicePaymentStore.getState().payments).toHaveLength(incomingPaymentsCount);

    // 3. Atomic restock failure when one product in batch is archived (no partial stock change!)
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

  it('creates a return via UI modal, restocks, preserves snapshots after edit, and processes refund', async () => {
    const user = userEvent.setup();
    renderAt('/returns');

    expect(screen.getByTestId('kpi-total-returns')).toHaveTextContent('0');

    await user.click(screen.getByRole('button', { name: /create sales return/i }));
    const modal = screen.getByRole('dialog', { name: /create customer sales return/i });
    await user.click(within(modal).getByRole('button', { name: /inv-sample-1084/i }));
    await user.click(
      within(modal).getByLabelText(/select india gate basmati rice 25 kg for return/i),
    );
    await user.click(within(modal).getByRole('button', { name: /confirm sales return/i }));

    expect(screen.getByTestId('kpi-total-returns')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-pending-refunds')).toHaveTextContent('1');

    // Rename live product and confirm historical snapshot preserved in Detail modal
    const basmati = useProductStore.getState().products.find((p) => p.id === 'prod-rice-ba25')!;
    useProductStore.getState().updateProduct(basmati.id, {
      name: 'Renamed Basmati',
      sku: basmati.sku,
      category: basmati.category,
      purchasePricePaise: basmati.purchasePricePaise,
      sellingPricePaise: basmati.sellingPricePaise,
      taxRatePercent: basmati.taxRatePercent,
      unit: basmati.unit,
      lowStockThreshold: basmati.lowStockThreshold,
    });

    await user.click(screen.getByRole('button', { name: /view ret-sample-0001/i }));
    const detail = screen.getByRole('dialog', { name: /ret-sample-0001/i });
    expect(within(detail).getByText('India Gate Basmati Rice 25 kg')).toBeInTheDocument();
    expect(within(detail).queryByText('Renamed Basmati')).not.toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: /^close$/i }));

    // Process full eligible refund via modal
    await user.click(screen.getByRole('button', { name: /process refund for ret-sample-0001/i }));
    const refModal = screen.getByRole('dialog', { name: /process refund/i });
    await user.click(within(refModal).getByRole('button', { name: /full eligible/i }));
    await user.click(within(refModal).getByRole('button', { name: /confirm refund/i }));

    expect(screen.getByTestId('kpi-pending-refunds')).toHaveTextContent('0');
    expect(
      within(screen.getByRole('table', { name: /outgoing refund ledger/i })).getByText(
        'REF-SAMPLE-0001',
      ),
    ).toBeInTheDocument();
  });

  it('enforces RBAC: blocks inventory-only staff, hides Create/Refund for view-only, and disables restock without inventory:update_stock', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/returns', ['inventory:manage_products']);
    expect(screen.getByRole('alert')).toHaveTextContent(/access restricted/i);
    unmount();

    const { unmount: unmountView } = renderAt('/returns', ['billing:view_history']);
    expect(screen.getByRole('heading', { name: /sales returns & refunds/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create sales return/i })).not.toBeInTheDocument();
    unmountView();

    renderAt('/returns', ['billing:view_history', 'billing:cancel_adjust']);
    await user.click(screen.getByRole('button', { name: /create sales return/i }));
    const modal = screen.getByRole('dialog', { name: /create customer sales return/i });
    await user.click(within(modal).getByRole('button', { name: /inv-sample-1084/i }));
    await user.click(
      within(modal).getByLabelText(/select india gate basmati rice 25 kg for return/i),
    );
    expect(within(modal).getByLabelText(/restock india gate basmati/i)).toBeDisabled();
  });

  it('applies credit-note-first accounting across unpaid, partial, full, sequential returns, payments, customers, and reports without mutating snapshots', () => {
    // Verify Example 1 & 2 semantics on partially paid INV-SAMPLE-1085:
    // Original invoice = 5 Gold Drop tins + 2 Sugar bags - ₹200 discount + 5% GST
    // Amount paid = ₹10,000; balanceDue > ₹6,000.
    const orig1085 = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1085')!;
    const origGrandTotal = orig1085.grandTotalPaise;
    const origBalanceBefore = orig1085.balanceDuePaise;
    const origItemCount = orig1085.items.length;

    // Step A: Return 1 Gold Drop tin (~₹2,491) -> SMALLER than unpaid balance!
    // Expect: reduces outstanding balance by full return value, refund eligible = ₹0!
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
          condition: 'Good / Sealed',
          restock: true,
        },
      ],
    });
    expect(smallRet.ok).toBe(true);
    expect(smallRet.salesReturn!.outstandingAdjustmentPaise).toBe(
      smallRet.salesReturn!.returnTotalPaise,
    );
    expect(smallRet.salesReturn!.refundableCapPaise).toBe(0);
    expect(smallRet.salesReturn!.refundStatus).toBe('Not Eligible');
    expect(useSalesReturnStore.getState().refundLedger).toHaveLength(0); // No auto refund!

    const effAfter1 = getEffectiveInvoiceAccounting(
      useInvoicePaymentStore.getState().invoices.find((i) => i.id === 'inv-sample-1085')!,
      useInvoicePaymentStore.getState().creditAdjustments,
    );
    expect(effAfter1.effectiveBalanceDuePaise).toBe(
      origBalanceBefore - smallRet.salesReturn!.returnTotalPaise,
    );

    // Original invoice snapshot MUST remain 100% immutable!
    const inv1085Now = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1085')!;
    expect(inv1085Now.grandTotalPaise).toBe(origGrandTotal);
    expect(inv1085Now.items).toHaveLength(origItemCount);

    // Payment exceeding REDUCED effective balance MUST be rejected!
    expect(
      useInvoicePaymentStore.getState().recordPayment({
        invoiceId: 'inv-sample-1085',
        amountPaise: origBalanceBefore,
        paymentMethod: 'Cash',
        paymentDate: '2026-12-28',
        recordedBy: 'Rajesh',
      }).ok,
    ).toBe(false);

    // Step B: Return remaining 4 Gold Drop tins + 2 Sugar bags -> EXCEEDS remaining unpaid balance!
    // Expect: remaining unpaid balance drops to ₹0, refund eligible = FULL ₹10,000 paid!
    const restRet = useSalesReturnStore.getState().createReturn({
      invoiceId: 'inv-sample-1085',
      returnDate: '2026-12-28',
      reason: 'Customer Changed Mind',
      createdBy: 'Rajesh',
      canApplyRestock: true,
      items: [
        {
          productId: 'prod-oil-gd15',
          returnQuantity: 4,
          condition: 'Good / Sealed',
          restock: true,
        },
        {
          productId: 'prod-sug-m30',
          returnQuantity: 2,
          condition: 'Good / Sealed',
          restock: true,
        },
      ],
    });
    expect(restRet.ok).toBe(true);
    expect(restRet.salesReturn!.outstandingAdjustmentPaise).toBe(
      effAfter1.effectiveBalanceDuePaise,
    );
    expect(restRet.salesReturn!.refundableCapPaise).toBe(1000000); // ₹10,000 paid excess!
    expect(restRet.salesReturn!.refundStatus).toBe('Pending');

    // Total credit adjustments equal EXACT original grand total (no drift, no double-counting)
    const totalCredited = getInvoiceReturnedCreditPaise(
      'inv-sample-1085',
      useInvoicePaymentStore.getState().creditAdjustments,
    );
    expect(totalCredited).toBe(origGrandTotal);

    // Duplicate credit adjustment for same returnId rejected!
    expect(
      useInvoicePaymentStore.getState().applyReturnCreditAdjustment({
        returnId: restRet.salesReturn!.id,
        returnNumber: restRet.salesReturn!.returnNumber,
        invoiceId: 'inv-sample-1085',
        amountPaise: 5000,
        outstandingReductionPaise: 0,
        refundableExcessPaise: 5000,
        date: '2026-12-28',
      }).ok,
    ).toBe(false);

    // Step C: Unpaid invoice (INV-SAMPLE-1082) partial return reduces outstanding, ₹0 refundable
    const unpaidInvBefore = useInvoicePaymentStore
      .getState()
      .invoices.find((i) => i.id === 'inv-sample-1082')!;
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
    expect(unpaidRet.salesReturn!.outstandingAdjustmentPaise).toBe(
      unpaidRet.salesReturn!.returnTotalPaise,
    );
    expect(unpaidRet.salesReturn!.refundableCapPaise).toBe(0);
    expect(unpaidRet.salesReturn!.refundStatus).toBe('Not Eligible');

    // Process outgoing refund of ₹10,000 on INV-SAMPLE-1085
    const refundRes = useSalesReturnStore.getState().processRefund({
      returnId: restRet.salesReturn!.id,
      amountPaise: 1000000,
      refundMethod: 'Bank Transfer',
      refundDate: '2026-12-28',
      processedBy: 'Rajesh',
    });
    expect(refundRes.ok).toBe(true);
    expect(refundRes.salesReturn!.refundStatus).toBe('Refunded');

    // Step D: Cross-page consistency verification!
    const { invoices, payments, creditAdjustments } = useInvoicePaymentStore.getState();
    const billingSummary = computeBillingHistorySummary(invoices, creditAdjustments);
    const collectionsSummary = computeCollectionsSummary(invoices, payments, creditAdjustments);
    const reportRange = resolveDateRange('this_month', undefined, undefined, '2026-12-28');
    const reportSnap = computeReportsSnapshot(
      invoices,
      payments,
      useProductStore.getState().products,
      useCustomerStore.getState().customers,
      reportRange,
      creditAdjustments,
    );

    // Billing History, Payment Collections, and Reports agree on effective outstanding to the exact paise!
    expect(billingSummary.pendingBalancePaise).toBe(collectionsSummary.totalOutstandingPaise);
    expect(reportSnap.sales.totalOutstandingPaise).toBe(collectionsSummary.totalOutstandingPaise);

    // Billing History & Reports agree on effective sales net of returns!
    expect(reportSnap.sales.totalSalesPaise).toBe(billingSummary.totalSalesPaise);

    // Outgoing refund of ₹10,000 MUST NOT reduce or inflate incoming collections (still ₹40,575)!
    expect(collectionsSummary.totalCollectedPaise).toBe(4057500);
    expect(reportSnap.sales.totalCollectedPaise).toBe(4057500);

    // Customer effective invoice dues reflect INV-SAMPLE-1085 = ₹0 and INV-SAMPLE-1082 reduced accurately!
    expect(getCustomerEffectiveInvoiceDuesPaise('cust-001', invoices, creditAdjustments)).toBe(0);
    expect(getCustomerEffectiveInvoiceDuesPaise('cust-003', invoices, creditAdjustments)).toBe(
      unpaidInvBefore.balanceDuePaise - unpaidRet.salesReturn!.returnTotalPaise,
    );
  });
});

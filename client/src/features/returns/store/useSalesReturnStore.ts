import { create } from 'zustand';
import {
  getEffectiveInvoiceAccounting,
  useInvoicePaymentStore,
} from '../../payments/store/useInvoicePaymentStore';
import { useProductStore } from '../../products/store/useProductStore';
import { INITIAL_REFUND_LEDGER, INITIAL_SALES_RETURNS } from '../data/mockReturns';
import type {
  CreateSalesReturnInput,
  ProcessRefundInput,
  RefundRecord,
  SalesReturnItemSnapshot,
  SalesReturnRecord,
} from '../types';
import {
  allocateInvoiceLines,
  computeReturnLineAmounts,
  deriveRefundStatus,
  deriveRestockStatus,
  getPreviouslyReturnedQtyMap,
  getPreviouslyReturnedValueMap,
  getRemainingPaidPoolForInvoice,
} from '../utils/returnCalculations';

interface ReturnMutationResult {
  ok: boolean;
  error?: string;
  salesReturn?: SalesReturnRecord;
}

interface RefundMutationResult {
  ok: boolean;
  error?: string;
  refund?: RefundRecord;
  salesReturn?: SalesReturnRecord;
}

interface SalesReturnStoreState {
  returns: SalesReturnRecord[];
  refundLedger: RefundRecord[];
  createReturn: (input: CreateSalesReturnInput) => ReturnMutationResult;
  processRefund: (input: ProcessRefundInput) => RefundMutationResult;
  resetReturns: () => void;
}

const cloneReturns = (): SalesReturnRecord[] =>
  INITIAL_SALES_RETURNS.map((r) => ({ ...r, items: r.items.map((i) => ({ ...i })) }));

const cloneRefunds = (): RefundRecord[] => INITIAL_REFUND_LEDGER.map((r) => ({ ...r }));

let nextReturnSeq = 1;
let nextRefundSeq = 1;

export const useSalesReturnStore = create<SalesReturnStoreState>((set, get) => ({
  returns: cloneReturns(),
  refundLedger: cloneRefunds(),

  createReturn: (input) => {
    const invoice = useInvoicePaymentStore
      .getState()
      .invoices.find((inv) => inv.id === input.invoiceId);
    if (!invoice) {
      return { ok: false, error: 'Selected invoice was not found.' };
    }

    if (invoice.invoiceStatus === 'Cancelled') {
      return { ok: false, error: 'Cancelled invoices cannot be returned.' };
    }

    // Aggregate incoming lines by productId to block duplicate-line over-return
    const lineInputMap = new Map<
      string,
      {
        returnQuantity: number;
        condition: CreateSalesReturnInput['items'][number]['condition'];
        restock: boolean;
      }
    >();

    for (const raw of input.items) {
      const qty = Math.floor(raw.returnQuantity);
      if (!Number.isSafeInteger(qty) || qty <= 0) {
        return { ok: false, error: 'Return quantity must be a positive whole number.' };
      }
      const existing = lineInputMap.get(raw.productId);
      if (existing) {
        existing.returnQuantity += qty;
        // If any merged duplicate line is Damaged, treat line as Damaged / non-restockable
        if (raw.condition === 'Damaged') {
          existing.condition = 'Damaged';
          existing.restock = false;
        } else {
          existing.restock = existing.restock && raw.restock;
        }
      } else {
        lineInputMap.set(raw.productId, {
          returnQuantity: qty,
          condition: raw.condition,
          // Damaged items are NEVER restockable
          restock: raw.condition === 'Damaged' ? false : raw.restock,
        });
      }
    }

    if (lineInputMap.size === 0) {
      return {
        ok: false,
        error: 'Select at least one invoice item with a positive return quantity.',
      };
    }

    const allocated = allocateInvoiceLines(invoice);
    const allocatedMap = new Map(allocated.map((a) => [a.productId, a]));
    const prevQtyMap = getPreviouslyReturnedQtyMap(invoice.id, get().returns);
    const prevValMap = getPreviouslyReturnedValueMap(invoice.id, get().returns);

    const snapshotItems: SalesReturnItemSnapshot[] = [];
    const restockBatch: { productId: string; quantity: number }[] = [];

    let totalReturnQuantity = 0;
    let subtotalPaise = 0;
    let discountPaise = 0;
    let taxPaise = 0;
    let returnTotalPaise = 0;

    for (const [productId, lineReq] of lineInputMap.entries()) {
      const invItem = invoice.items.find((i) => i.productId === productId);
      const alloc = allocatedMap.get(productId);
      if (!invItem || !alloc) {
        return { ok: false, error: 'One or more return items do not belong to this invoice.' };
      }

      const prevQty = prevQtyMap.get(productId) ?? 0;
      const remainingReturnable = Math.max(0, invItem.quantity - prevQty);
      if (lineReq.returnQuantity > remainingReturnable) {
        return {
          ok: false,
          error: `Cannot return ${lineReq.returnQuantity} ${invItem.unit}(s) of "${invItem.productName}" — only ${remainingReturnable} remaining returnable.`,
        };
      }

      const shouldRestock = lineReq.restock && lineReq.condition !== 'Damaged';
      if (shouldRestock && !input.canApplyRestock) {
        return {
          ok: false,
          error:
            'Your role lacks inventory:update_stock permission required to restock returned items.',
        };
      }

      const prevVals = prevValMap.get(productId) ?? {
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
      };
      const amounts = computeReturnLineAmounts(
        alloc,
        invItem.quantity,
        prevQty,
        prevVals,
        lineReq.returnQuantity,
      );

      totalReturnQuantity += lineReq.returnQuantity;
      subtotalPaise += amounts.lineSubtotalPaise;
      discountPaise += amounts.lineDiscountPaise;
      taxPaise += amounts.lineTaxPaise;
      returnTotalPaise += amounts.lineTotalPaise;

      if (shouldRestock) {
        restockBatch.push({ productId, quantity: lineReq.returnQuantity });
      }

      snapshotItems.push({
        productId: invItem.productId,
        productName: invItem.productName,
        sku: invItem.sku,
        unit: invItem.unit,
        originalQuantity: invItem.quantity,
        previouslyReturnedQuantity: prevQty,
        returnQuantity: lineReq.returnQuantity,
        unitSellingPricePaise: invItem.unitPricePaise,
        taxRatePercent: invItem.taxRatePercent,
        lineSubtotalPaise: amounts.lineSubtotalPaise,
        lineDiscountPaise: amounts.lineDiscountPaise,
        lineTaxPaise: amounts.lineTaxPaise,
        lineTotalPaise: amounts.lineTotalPaise,
        condition: lineReq.condition,
        restock: shouldRestock,
        restockApplied: shouldRestock,
      });
    }

    if (returnTotalPaise <= 0) {
      return { ok: false, error: 'Return total must be greater than ₹0.' };
    }

    // Atomic inventory restock BEFORE persisting the confirmed return record
    if (restockBatch.length > 0) {
      const restockResult = useProductStore.getState().restockReturnedBatch(restockBatch);
      if (!restockResult.ok) {
        return {
          ok: false,
          error: restockResult.error ?? 'Failed to restock returned items.',
        };
      }
    }

    // Credit-note-first accounting:
    // 1. Reduce unpaid invoice outstanding balance FIRST.
    // 2. Only the excess return value above unpaid balance is eligible for cash refund.
    const paymentState = useInvoicePaymentStore.getState();
    const effBefore = getEffectiveInvoiceAccounting(invoice, paymentState.creditAdjustments);
    const outstandingAdjustmentPaise = Math.min(
      returnTotalPaise,
      effBefore.effectiveBalanceDuePaise,
    );
    const excessAboveUnpaidPaise = Math.max(0, returnTotalPaise - outstandingAdjustmentPaise);

    const remainingPaidPool = getRemainingPaidPoolForInvoice(invoice, get().refundLedger);
    const pendingRefundCapsOnInvoice = get()
      .returns.filter((r) => r.invoiceId === invoice.id)
      .reduce((sum, r) => sum + Math.max(0, r.refundableCapPaise - r.refundedAmountPaise), 0);
    const availableUnreservedPaidPool = Math.max(0, remainingPaidPool - pendingRefundCapsOnInvoice);
    const refundableCapPaise = Math.min(excessAboveUnpaidPaise, availableUnreservedPaidPool);

    const nowIso = new Date().toISOString();
    const returnNumber = `RET-SAMPLE-${String(nextReturnSeq++).padStart(4, '0')}`;
    const returnId = `ret-local-${Date.now()}-${nextReturnSeq}`;

    // Record immutable credit-note adjustment on invoice ledger (never overwrites invoice snapshot!)
    const creditRes = paymentState.applyReturnCreditAdjustment({
      returnId,
      returnNumber,
      invoiceId: invoice.id,
      amountPaise: returnTotalPaise,
      outstandingReductionPaise: outstandingAdjustmentPaise,
      refundableExcessPaise: refundableCapPaise,
      date: input.returnDate,
    });
    if (!creditRes.ok) {
      return { ok: false, error: creditRes.error ?? 'Failed to record invoice credit adjustment.' };
    }

    const record: SalesReturnRecord = {
      id: returnId,
      returnNumber,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate,
      customerId: invoice.customerId,
      customerCode: invoice.customerCode,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      returnDate: input.returnDate,
      reason: input.reason,
      notes: input.notes?.trim() || undefined,
      items: snapshotItems,
      totalReturnQuantity,
      subtotalPaise,
      discountPaise,
      taxPaise,
      returnTotalPaise,
      outstandingAdjustmentPaise,
      refundableCapPaise,
      refundedAmountPaise: 0,
      returnStatus: 'Confirmed',
      refundStatus: deriveRefundStatus(refundableCapPaise, 0),
      restockStatus: deriveRestockStatus(snapshotItems),
      restockBatchApplied: restockBatch.length > 0,
      createdBy: input.createdBy,
      createdAt: nowIso,
    };

    set((state) => ({ returns: [record, ...state.returns] }));
    return { ok: true, salesReturn: record };
  },

  processRefund: (input) => {
    const ret = get().returns.find((r) => r.id === input.returnId);
    if (!ret) {
      return { ok: false, error: 'Sales return record not found.' };
    }

    if (ret.refundStatus === 'Not Eligible' || ret.refundableCapPaise <= 0) {
      return {
        ok: false,
        error:
          'This return is not eligible for a refund (no paid balance available on the invoice).',
      };
    }

    if (ret.refundStatus === 'Refunded') {
      return { ok: false, error: 'This return has already been fully refunded.' };
    }

    const amountPaise = Math.round(input.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return { ok: false, error: 'Refund amount must be greater than ₹0.' };
    }

    const remainingOnReturn = Math.max(0, ret.refundableCapPaise - ret.refundedAmountPaise);
    if (amountPaise > remainingOnReturn) {
      return {
        ok: false,
        error: 'Refund amount cannot exceed the remaining eligible refund for this return.',
      };
    }

    const invoice = useInvoicePaymentStore
      .getState()
      .invoices.find((inv) => inv.id === ret.invoiceId);
    if (!invoice) {
      return { ok: false, error: 'Original invoice was not found.' };
    }

    const liveRemainingPaidPool = getRemainingPaidPoolForInvoice(invoice, get().refundLedger);
    if (amountPaise > liveRemainingPaidPool) {
      return {
        ok: false,
        error: 'Refund amount exceeds the remaining paid amount on the original invoice.',
      };
    }

    const nowIso = new Date().toISOString();
    const refundReference = `REF-SAMPLE-${String(nextRefundSeq++).padStart(4, '0')}`;

    const refund: RefundRecord = {
      id: `ref-local-${Date.now()}-${nextRefundSeq}`,
      refundReference,
      returnId: ret.id,
      returnNumber: ret.returnNumber,
      invoiceId: ret.invoiceId,
      invoiceNumber: ret.invoiceNumber,
      customerId: ret.customerId,
      customerName: ret.customerName,
      amountPaise,
      refundMethod: input.refundMethod,
      refundDate: input.refundDate,
      transactionReference: input.transactionReference?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      processedBy: input.processedBy,
      createdAt: nowIso,
    };

    const nextRefunded = ret.refundedAmountPaise + amountPaise;
    const updatedReturn: SalesReturnRecord = {
      ...ret,
      refundedAmountPaise: nextRefunded,
      refundStatus: deriveRefundStatus(ret.refundableCapPaise, nextRefunded),
    };

    set((state) => ({
      returns: state.returns.map((r) => (r.id === ret.id ? updatedReturn : r)),
      refundLedger: [refund, ...state.refundLedger],
    }));

    return { ok: true, refund, salesReturn: updatedReturn };
  },

  resetReturns: () => {
    nextReturnSeq = 1;
    nextRefundSeq = 1;
    set({
      returns: cloneReturns(),
      refundLedger: cloneRefunds(),
    });
  },
}));

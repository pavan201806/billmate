import { create } from 'zustand';
import { useProductStore } from '../../products/store/useProductStore';
import { INITIAL_PURCHASES } from '../data/mockPurchases';
import type {
  CreatePurchaseInput,
  CreatePurchaseLineInput,
  PurchaseItemSnapshot,
  PurchaseRecord,
  ReceiveStockLineInput,
  StockReceiptEntry,
  StockReceiptLine,
} from '../types';
import {
  calculatePurchaseTotals,
  derivePurchasePaymentStatus,
  derivePurchaseStockStatus,
  getRemainingQuantity,
} from '../utils/purchaseCalculations';

interface PurchaseMutationResult {
  ok: boolean;
  error?: string;
  purchase?: PurchaseRecord;
}

interface PurchaseStoreState {
  purchases: PurchaseRecord[];
  createPurchase: (input: CreatePurchaseInput) => PurchaseMutationResult;
  receiveStock: (
    purchaseId: string,
    lines: readonly ReceiveStockLineInput[],
    receivedDate: string,
    recordedBy: string,
    notes?: string,
  ) => PurchaseMutationResult;
  cancelPurchase: (purchaseId: string) => PurchaseMutationResult;
  resetPurchases: () => void;
}

const clonePurchases = (): PurchaseRecord[] =>
  INITIAL_PURCHASES.map((po) => ({
    ...po,
    items: po.items.map((item) => ({ ...item })),
    receiptHistory: po.receiptHistory.map((r) => ({
      ...r,
      lines: r.lines.map((l) => ({ ...l })),
    })),
  }));

let nextPoNumber = INITIAL_PURCHASES.length + 1;
let nextReceiptSeq = 10;

export const usePurchaseStore = create<PurchaseStoreState>((set, get) => ({
  purchases: clonePurchases(),

  createPurchase: (input) => {
    if (input.items.length === 0) {
      return { ok: false, error: 'Add at least one product line item to create a purchase.' };
    }

    // Merge duplicate product lines safely and validate quantities & prices
    const mergedMap = new Map<string, CreatePurchaseLineInput>();
    for (const line of input.items) {
      const qty = Math.floor(line.quantityOrdered);
      if (!Number.isSafeInteger(qty) || qty <= 0) {
        return {
          ok: false,
          error: `Quantity for "${line.productName}" must be greater than zero.`,
        };
      }
      if (!Number.isSafeInteger(line.unitPurchasePricePaise) || line.unitPurchasePricePaise < 0) {
        return {
          ok: false,
          error: `Purchase price for "${line.productName}" cannot be negative.`,
        };
      }

      const existing = mergedMap.get(line.productId);
      if (existing) {
        existing.quantityOrdered += qty;
        existing.unitPurchasePricePaise = line.unitPurchasePricePaise;
      } else {
        mergedMap.set(line.productId, { ...line, quantityOrdered: qty });
      }
    }

    const mergedLines = Array.from(mergedMap.values());
    const totals = calculatePurchaseTotals(mergedLines, input.discountPaise);

    if (input.amountPaidPaise < 0) {
      return { ok: false, error: 'Amount paid cannot be negative.' };
    }
    if (input.amountPaidPaise > totals.grandTotalPaise) {
      return { ok: false, error: 'Amount paid cannot exceed the purchase grand total.' };
    }

    const items: PurchaseItemSnapshot[] = mergedLines.map((line, idx) => ({
      productId: line.productId,
      productName: line.productName,
      sku: line.sku,
      unit: line.unit,
      quantityOrdered: line.quantityOrdered,
      quantityReceived: 0, // Stock is ONLY increased when received explicitly!
      unitPurchasePricePaise: line.unitPurchasePricePaise,
      taxRatePercent: line.taxRatePercent,
      lineSubtotalPaise: totals.lineSubtotalsPaise[idx],
      lineTaxPaise: totals.lineTaxesPaise[idx],
    }));

    const nowIso = new Date().toISOString();
    const refNumber = `PO-SAMPLE-${String(nextPoNumber++).padStart(4, '0')}`;
    const balanceDuePaise = Math.max(0, totals.grandTotalPaise - input.amountPaidPaise);

    const record: PurchaseRecord = {
      id: `po-local-${Date.now()}-${nextPoNumber}`,
      purchaseReference: refNumber,
      supplierName: input.supplierName.trim(),
      supplierPhone: input.supplierPhone.trim(),
      supplierEmail: input.supplierEmail?.trim() || undefined,
      supplierInvoiceRef: input.supplierInvoiceRef?.trim() || undefined,
      purchaseDate: input.purchaseDate,
      items,
      subtotalPaise: totals.subtotalPaise,
      discountPaise: totals.discountPaise,
      taxPaise: totals.taxPaise,
      grandTotalPaise: totals.grandTotalPaise,
      amountPaidPaise: Math.round(input.amountPaidPaise),
      balanceDuePaise,
      paymentStatus: derivePurchasePaymentStatus(input.amountPaidPaise, totals.grandTotalPaise),
      stockStatus: input.initialStatus,
      receiptHistory: [],
      notes: input.notes?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    set((state) => ({ purchases: [record, ...state.purchases] }));
    return { ok: true, purchase: record };
  },

  receiveStock: (purchaseId, lines, receivedDate, recordedBy, notes) => {
    const purchase = get().purchases.find((p) => p.id === purchaseId);
    if (!purchase) {
      return { ok: false, error: 'Purchase record not found.' };
    }

    if (purchase.stockStatus === 'Cancelled') {
      return { ok: false, error: 'Cancelled purchases cannot receive stock.' };
    }

    if (purchase.stockStatus === 'Received') {
      return { ok: false, error: 'All stock for this purchase has already been received.' };
    }

    // Aggregate incoming lines and guard strictly against negative/zero/over-receiving
    const qtyByProductId = new Map<string, number>();
    for (const entry of lines) {
      const qty = Math.floor(entry.quantity);
      if (!Number.isSafeInteger(qty) || qty < 0) {
        return { ok: false, error: 'Received quantity cannot be negative.' };
      }
      if (qty === 0) continue;
      qtyByProductId.set(entry.productId, (qtyByProductId.get(entry.productId) ?? 0) + qty);
    }

    if (qtyByProductId.size === 0) {
      return { ok: false, error: 'Enter a quantity greater than 0 for at least one item.' };
    }

    const batchForProductStore: { productId: string; quantity: number }[] = [];
    const receiptLines: StockReceiptLine[] = [];

    for (const [productId, incomingQty] of qtyByProductId.entries()) {
      const item = purchase.items.find((i) => i.productId === productId);
      if (!item) {
        return { ok: false, error: 'Product line does not belong to this purchase.' };
      }
      const remaining = getRemainingQuantity(item);
      if (incomingQty > remaining) {
        return {
          ok: false,
          error: `Cannot receive ${incomingQty} ${item.unit}(s) of "${item.productName}" — only ${remaining} remaining.`,
        };
      }
      batchForProductStore.push({ productId, quantity: incomingQty });
      receiptLines.push({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
        quantity: incomingQty,
      });
    }

    // Atomically increment canonical product store stock BEFORE marking purchase received
    const stockResult = useProductStore.getState().receiveStockBatch(batchForProductStore);
    if (!stockResult.ok) {
      return { ok: false, error: stockResult.error ?? 'Failed to update product stock.' };
    }

    const updatedItems: PurchaseItemSnapshot[] = purchase.items.map((item) => {
      const addQty = qtyByProductId.get(item.productId) ?? 0;
      if (addQty === 0) return item;
      return { ...item, quantityReceived: item.quantityReceived + addQty };
    });

    const nextStockStatus = derivePurchaseStockStatus(updatedItems, purchase.stockStatus);
    const nowIso = new Date().toISOString();
    const receiptEntry: StockReceiptEntry = {
      id: `rcpt-local-${Date.now()}-${nextReceiptSeq++}`,
      receivedDate,
      recordedBy,
      notes: notes?.trim() || undefined,
      lines: receiptLines,
      createdAt: nowIso,
    };

    const updatedPurchase: PurchaseRecord = {
      ...purchase,
      items: updatedItems,
      stockStatus: nextStockStatus,
      receiptHistory: [receiptEntry, ...purchase.receiptHistory],
      updatedAt: nowIso,
    };

    set((state) => ({
      purchases: state.purchases.map((p) => (p.id === purchaseId ? updatedPurchase : p)),
    }));

    return { ok: true, purchase: updatedPurchase };
  },

  cancelPurchase: (purchaseId) => {
    const purchase = get().purchases.find((p) => p.id === purchaseId);
    if (!purchase) {
      return { ok: false, error: 'Purchase record not found.' };
    }
    if (purchase.stockStatus === 'Cancelled') {
      return { ok: false, error: 'Purchase is already cancelled.' };
    }
    if (purchase.stockStatus === 'Partially Received' || purchase.stockStatus === 'Received') {
      return {
        ok: false,
        error: 'Purchases with received stock cannot be cancelled.',
      };
    }

    const updated: PurchaseRecord = {
      ...purchase,
      stockStatus: 'Cancelled',
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      purchases: state.purchases.map((p) => (p.id === purchaseId ? updated : p)),
    }));

    return { ok: true, purchase: updated };
  },

  resetPurchases: () => {
    nextPoNumber = INITIAL_PURCHASES.length + 1;
    nextReceiptSeq = 10;
    set({ purchases: clonePurchases() });
  },
}));

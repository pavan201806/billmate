import {
  calculatePurchaseTotals,
  derivePurchasePaymentStatus,
} from '../utils/purchaseCalculations';
import type { CreatePurchaseLineInput, PurchaseItemSnapshot, PurchaseRecord } from '../types';

const buildSamplePurchase = (base: {
  id: string;
  purchaseReference: string;
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string;
  discountPaise: number;
  amountPaidPaise: number;
  stockStatus: PurchaseRecord['stockStatus'];
  notes?: string;
  createdBy: string;
  items: (CreatePurchaseLineInput & { quantityReceived: number })[];
  receiptHistory?: PurchaseRecord['receiptHistory'];
}): PurchaseRecord => {
  const totals = calculatePurchaseTotals(base.items, base.discountPaise);
  const items: PurchaseItemSnapshot[] = base.items.map((item, idx) => ({
    productId: item.productId,
    productName: item.productName,
    sku: item.sku,
    unit: item.unit,
    quantityOrdered: item.quantityOrdered,
    quantityReceived: item.quantityReceived,
    unitPurchasePricePaise: item.unitPurchasePricePaise,
    taxRatePercent: item.taxRatePercent,
    lineSubtotalPaise: totals.lineSubtotalsPaise[idx],
    lineTaxPaise: totals.lineTaxesPaise[idx],
  }));

  const balanceDuePaise = Math.max(0, totals.grandTotalPaise - base.amountPaidPaise);

  return {
    id: base.id,
    purchaseReference: base.purchaseReference,
    supplierName: base.supplierName,
    supplierPhone: base.supplierPhone,
    supplierEmail: base.supplierEmail,
    supplierInvoiceRef: base.supplierInvoiceRef,
    purchaseDate: base.purchaseDate,
    items,
    subtotalPaise: totals.subtotalPaise,
    discountPaise: totals.discountPaise,
    taxPaise: totals.taxPaise,
    grandTotalPaise: totals.grandTotalPaise,
    amountPaidPaise: base.amountPaidPaise,
    balanceDuePaise,
    paymentStatus: derivePurchasePaymentStatus(base.amountPaidPaise, totals.grandTotalPaise),
    stockStatus: base.stockStatus,
    receiptHistory: base.receiptHistory ?? [],
    notes: base.notes,
    createdBy: base.createdBy,
    createdAt: `${base.purchaseDate}T10:00:00.000+05:30`,
    updatedAt: `${base.purchaseDate}T10:00:00.000+05:30`,
  };
};

/**
 * Frontend-only mock purchase records.
 * Pre-received quantities reflect historical opening stock and are NOT re-applied on mount.
 */
export const INITIAL_PURCHASES: readonly PurchaseRecord[] = [
  buildSamplePurchase({
    id: 'po-sample-0004',
    purchaseReference: 'PO-SAMPLE-0004',
    supplierName: 'Sri Venkateshwara Oil Mills',
    supplierPhone: '9845099881',
    supplierEmail: 'dispatch@svoilmills.example.com',
    supplierInvoiceRef: 'SVOM/26-27/412',
    purchaseDate: '2026-12-26',
    discountPaise: 50000, // ₹500
    amountPaidPaise: 2236500, // Full paid
    stockStatus: 'Received',
    notes: 'Delivered in good condition to Main Depot.',
    createdBy: 'Rajesh Sharma',
    items: [
      {
        productId: 'prod-oil-gd15',
        productName: 'Gold Drop Refined Oil 15 kg',
        sku: 'OIL-GD15',
        unit: 'Tin',
        quantityOrdered: 10,
        quantityReceived: 10,
        unitPurchasePricePaise: 218000,
        taxRatePercent: 5,
      },
    ],
    receiptHistory: [
      {
        id: 'rcpt-sample-001',
        receivedDate: '2026-12-26',
        recordedBy: 'Mahesh Gowda',
        notes: 'All 10 tins verified at warehouse gate.',
        lines: [
          {
            productId: 'prod-oil-gd15',
            productName: 'Gold Drop Refined Oil 15 kg',
            sku: 'OIL-GD15',
            unit: 'Tin',
            quantity: 10,
          },
        ],
        createdAt: '2026-12-26T15:20:00.000+05:30',
      },
    ],
  }),
  buildSamplePurchase({
    id: 'po-sample-0003',
    purchaseReference: 'PO-SAMPLE-0003',
    supplierName: 'Cauvery Rice Traders',
    supplierPhone: '9880123456',
    supplierInvoiceRef: 'CRT-8891',
    purchaseDate: '2026-12-27',
    discountPaise: 0,
    amountPaidPaise: 1500000, // ₹15,000 partial
    stockStatus: 'Partially Received',
    notes: 'Second truck expected tomorrow morning.',
    createdBy: 'Mahesh Gowda',
    items: [
      {
        productId: 'prod-rice-ba25',
        productName: 'India Gate Basmati Rice 25 kg',
        sku: 'RICE-BA25',
        unit: 'Bag',
        quantityOrdered: 10,
        quantityReceived: 4,
        unitPurchasePricePaise: 248000,
        taxRatePercent: 5,
      },
      {
        productId: 'prod-rice-sm25',
        productName: 'Sona Masoori Rice 25 kg',
        sku: 'RICE-SM25',
        unit: 'Bag',
        quantityOrdered: 5,
        quantityReceived: 5,
        unitPurchasePricePaise: 132000,
        taxRatePercent: 5,
      },
    ],
    receiptHistory: [
      {
        id: 'rcpt-sample-002',
        receivedDate: '2026-12-27',
        recordedBy: 'Mahesh Gowda',
        notes: 'Partial consignment received; 6 basmati bags pending.',
        lines: [
          {
            productId: 'prod-rice-ba25',
            productName: 'India Gate Basmati Rice 25 kg',
            sku: 'RICE-BA25',
            unit: 'Bag',
            quantity: 4,
          },
          {
            productId: 'prod-rice-sm25',
            productName: 'Sona Masoori Rice 25 kg',
            sku: 'RICE-SM25',
            unit: 'Bag',
            quantity: 5,
          },
        ],
        createdAt: '2026-12-27T14:10:00.000+05:30',
      },
    ],
  }),
  buildSamplePurchase({
    id: 'po-sample-0002',
    purchaseReference: 'PO-SAMPLE-0002',
    supplierName: 'Deccan Wholesale Sugar Co.',
    supplierPhone: '9741002233',
    supplierInvoiceRef: 'DWSC-1044',
    purchaseDate: '2026-12-28',
    discountPaise: 0,
    amountPaidPaise: 0,
    stockStatus: 'Pending',
    notes: 'Awaiting delivery van unloading.',
    createdBy: 'Rajesh Sharma',
    items: [
      {
        productId: 'prod-sug-m30',
        productName: 'Sugar 50 kg (M-30 Grade)',
        sku: 'SUG-M30',
        unit: 'Bag',
        quantityOrdered: 8,
        quantityReceived: 0,
        unitPurchasePricePaise: 194000,
        taxRatePercent: 5,
      },
      {
        productId: 'prod-dal-td01',
        productName: 'Toor Dal 1 kg Pack',
        sku: 'DAL-TD01',
        unit: 'Pack',
        quantityOrdered: 20,
        quantityReceived: 0,
        unitPurchasePricePaise: 13800,
        taxRatePercent: 0,
      },
    ],
  }),
  buildSamplePurchase({
    id: 'po-sample-0001',
    purchaseReference: 'PO-SAMPLE-0001',
    supplierName: 'Karnataka Agro Depot',
    supplierPhone: '9900445566',
    purchaseDate: '2026-12-19',
    discountPaise: 0,
    amountPaidPaise: 0,
    stockStatus: 'Cancelled',
    notes: 'Cancelled due to supplier rate revision.',
    createdBy: 'Rajesh Sharma',
    items: [
      {
        productId: 'prod-atta-10',
        productName: 'Aashirvaad Chakki Atta 10 kg',
        sku: 'GRN-AA10',
        unit: 'Bag',
        quantityOrdered: 12,
        quantityReceived: 0,
        unitPurchasePricePaise: 41200,
        taxRatePercent: 5,
      },
    ],
  }),
];

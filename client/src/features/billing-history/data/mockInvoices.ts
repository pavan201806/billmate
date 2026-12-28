import { calculateBillTotals } from '../../billing/utils/billingCalculations';
import type { BillingHistoryInvoice, InvoiceItemSnapshot } from '../types';
import type { Product } from '../../products/types';

const makeLineItem = (
  productId: string,
  productName: string,
  sku: string,
  unit: string,
  quantity: number,
  unitPricePaise: number,
  taxRatePercent: number,
): InvoiceItemSnapshot => {
  const subtotal = unitPricePaise * quantity;
  return {
    productId,
    productName,
    sku,
    unit,
    quantity,
    unitPricePaise,
    taxRatePercent,
    lineSubtotalPaise: subtotal,
    lineTaxPaise: 0,
  };
};

/**
 * Helper builds internally consistent integer-paise totals using the shared billing calculator.
 */
const buildSampleInvoice = (
  base: Omit<
    BillingHistoryInvoice,
    'subtotalPaise' | 'taxPaise' | 'grandTotalPaise' | 'balanceDuePaise' | 'paymentStatus'
  > & { items: InvoiceItemSnapshot[] },
): BillingHistoryInvoice => {
  const cartItems = base.items.map((item) => ({
    quantity: item.quantity,
    product: {
      id: item.productId,
      name: item.productName,
      sku: item.sku,
      category: 'Edible Oils' as Product['category'],
      purchasePricePaise: 0,
      sellingPricePaise: item.unitPricePaise,
      taxRatePercent: item.taxRatePercent,
      unit: item.unit,
      availableStock: 999,
      lowStockThreshold: 0,
      status: 'Active' as const,
      createdAt: '2026-10-01',
    },
  }));

  const totals = calculateBillTotals(cartItems, base.discountPaise);
  const itemsWithTax: InvoiceItemSnapshot[] = base.items.map((item) => ({
    ...item,
    lineSubtotalPaise: totals.lines[item.productId]?.lineSubtotalPaise ?? item.lineSubtotalPaise,
    lineTaxPaise: totals.lines[item.productId]?.lineTaxPaise ?? 0,
  }));

  const balanceDuePaise = Math.max(0, totals.grandTotalPaise - base.amountPaidPaise);
  const paymentStatus =
    base.amountPaidPaise >= totals.grandTotalPaise
      ? 'Paid'
      : base.amountPaidPaise > 0
        ? 'Partial'
        : 'Pending';

  return {
    ...base,
    items: itemsWithTax,
    subtotalPaise: totals.subtotalPaise,
    taxPaise: totals.taxPaise,
    grandTotalPaise: totals.grandTotalPaise,
    balanceDuePaise,
    paymentStatus,
  };
};

/**
 * Clearly marked static mock invoice snapshots for frontend UI preview only.
 * Not persisted in a database and intentionally isolated from live POS checkout preview.
 */
export const MOCK_BILLING_HISTORY: readonly BillingHistoryInvoice[] = [
  buildSampleInvoice({
    id: 'inv-sample-1085',
    invoiceNumber: 'INV-SAMPLE-1085',
    customerId: 'cust-001',
    customerCode: 'CUST-1001',
    customerName: 'Ravi Stores',
    customerPhone: '9876543210',
    customerType: 'Wholesale',
    invoiceDate: '2026-12-28T11:05:00.000+05:30',
    discountPaise: 20000, // ₹200
    amountPaidPaise: 1000000, // ₹10,000
    paymentMethod: 'UPI',
    invoiceStatus: 'Active',
    createdBy: 'Rajesh Sharma',
    items: [
      makeLineItem('prod-oil-gd15', 'Gold Drop Refined Oil 15 kg', 'OIL-GD15', 'Tin', 5, 240000, 5),
      makeLineItem('prod-sug-m30', 'Sugar 50 kg (M-30 Grade)', 'SUG-M30', 'Bag', 2, 210000, 5),
    ],
  }),
  buildSampleInvoice({
    id: 'inv-sample-1084',
    invoiceNumber: 'INV-SAMPLE-1084',
    customerId: 'cust-002',
    customerCode: 'CUST-1002',
    customerName: 'Sri Lakshmi Supermart',
    customerPhone: '9845011223',
    customerType: 'Wholesale',
    invoiceDate: '2026-12-28T10:30:00.000+05:30',
    discountPaise: 0,
    amountPaidPaise: 2887500, // Full paid
    paymentMethod: 'Bank Transfer',
    invoiceStatus: 'Active',
    createdBy: 'Rajesh Sharma',
    items: [
      makeLineItem(
        'prod-rice-ba25',
        'India Gate Basmati Rice 25 kg',
        'RICE-BA25',
        'Bag',
        10,
        275000,
        5,
      ),
    ],
  }),
  buildSampleInvoice({
    id: 'inv-sample-1083',
    invoiceNumber: 'INV-SAMPLE-1083',
    customerId: 'cust-walkin',
    customerCode: 'WALK-IN',
    customerName: 'Walk-in Customer',
    customerPhone: '—',
    customerType: 'Walk-in',
    invoiceDate: '2026-12-27T17:42:00.000+05:30',
    discountPaise: 0,
    amountPaidPaise: 70000, // Full paid (rounded up > total clamps balance to 0)
    paymentMethod: 'Cash',
    invoiceStatus: 'Active',
    createdBy: 'Suresh Kumar',
    items: [
      makeLineItem(
        'prod-dairy-ghee',
        'Nandini Pure Cow Ghee 500 ml',
        'DRY-NG500',
        'Jar',
        1,
        32500,
        12,
      ),
      makeLineItem(
        'prod-oil-fo01',
        'Fortune Sunlite Sunflower Oil 1L',
        'OIL-FO01',
        'Pouch',
        2,
        14500,
        5,
      ),
    ],
  }),
  buildSampleInvoice({
    id: 'inv-sample-1082',
    invoiceNumber: 'INV-SAMPLE-1082',
    customerId: 'cust-003',
    customerCode: 'CUST-1003',
    customerName: 'Kumar General Store',
    customerPhone: '9876543211',
    customerType: 'Wholesale',
    invoiceDate: '2026-12-26T15:18:00.000+05:30',
    discountPaise: 0,
    amountPaidPaise: 0,
    paymentMethod: 'Bank Transfer',
    invoiceStatus: 'Active',
    createdBy: 'Suresh Kumar',
    items: [
      makeLineItem('prod-rice-sm25', 'Sona Masoori Rice 25 kg', 'RICE-SM25', 'Bag', 6, 148000, 5),
    ],
  }),
  buildSampleInvoice({
    id: 'inv-sample-1081',
    invoiceNumber: 'INV-SAMPLE-1081',
    customerId: 'cust-004',
    customerCode: 'CUST-1004',
    customerName: 'Ramesh Nair',
    customerPhone: '9876543212',
    customerType: 'Retail',
    invoiceDate: '2026-12-24T12:15:00.000+05:30',
    discountPaise: 5000, // ₹50
    amountPaidPaise: 100000, // ₹1,000
    paymentMethod: 'Card',
    invoiceStatus: 'Active',
    createdBy: 'Anitha Menon',
    items: [
      makeLineItem('prod-atta-10', 'Aashirvaad Chakki Atta 10 kg', 'GRN-AA10', 'Bag', 3, 46550, 5),
      makeLineItem('prod-ess-salt', 'Tata Iodized Salt 1 kg', 'ESS-TS01', 'Pack', 4, 2800, 0),
    ],
  }),
  buildSampleInvoice({
    id: 'inv-sample-1080',
    invoiceNumber: 'INV-SAMPLE-1080',
    customerId: 'cust-001',
    customerCode: 'CUST-1001',
    customerName: 'Ravi Stores',
    customerPhone: '9876543210',
    customerType: 'Wholesale',
    invoiceDate: '2026-12-20T09:50:00.000+05:30',
    discountPaise: 0,
    amountPaidPaise: 0,
    paymentMethod: 'UPI',
    invoiceStatus: 'Cancelled',
    createdBy: 'Rajesh Sharma',
    items: [
      makeLineItem('prod-oil-gd15', 'Gold Drop Refined Oil 15 kg', 'OIL-GD15', 'Tin', 2, 240000, 5),
    ],
  }),
];

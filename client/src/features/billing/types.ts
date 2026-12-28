export type ProductCategory =
  'Edible Oils' | 'Rice & Grains' | 'Sugar & Pulses' | 'Dairy & Essentials';

export interface PosProduct {
  id: string;
  name: string;
  sku: string;
  category: ProductCategory;
  /** Selling price stored in integer paise (₹1 = 100 paise) to avoid floating-point drift. */
  sellingPricePaise: number;
  /** Tax rate percentage (e.g., 5 for 5% GST). */
  taxRatePercent: number;
  availableStock: number;
  lowStockThreshold: number;
  unit: string;
  imageUrl?: string;
}

export type CustomerType = 'Wholesale' | 'Retail' | 'Walk-in';

export interface PosCustomer {
  id: string;
  code: string;
  name: string;
  phone: string;
  type: CustomerType;
  address?: string;
  /** Informational account balance in paise (excluded from current bill total). */
  previousOutstandingPaise: number;
}

export interface CartItem {
  product: PosProduct;
  quantity: number;
}

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';

export interface CartLineCalculation {
  productId: string;
  lineSubtotalPaise: number;
  lineTaxPaise: number;
}

export interface BillTotals {
  itemCount: number;
  totalQuantity: number;
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  lines: Record<string, CartLineCalculation>;
}

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

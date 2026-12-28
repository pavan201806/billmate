import type { Product, ProductCategory, StockStatus } from '../products/types';

export type { ProductCategory, StockStatus };

/**
 * Re-exported alias pointing directly to the canonical Product model.
 * Keeps billing imports clean without duplicating product definitions.
 */
export type PosProduct = Product;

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

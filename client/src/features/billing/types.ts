import type { PosCustomerView } from '../customers/types';
import type { Product, ProductCategory, StockStatus } from '../products/types';

export type { ProductCategory, StockStatus };

/**
 * Re-exported aliases pointing directly to canonical Product and Customer models.
 * Keeps billing imports clean without duplicating definitions.
 */
export type PosProduct = Product;
export type PosCustomer = PosCustomerView;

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

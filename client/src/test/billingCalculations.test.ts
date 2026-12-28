import { describe, expect, it } from 'vitest';
import type { CartItem, PosProduct } from '../features/billing/types';
import {
  calculateBillTotals,
  formatPaiseToINR,
  getStockStatus,
  parseRupeesToPaise,
  validateCheckout,
} from '../features/billing/utils/billingCalculations';

const prodA: PosProduct = {
  id: 'a',
  name: 'Item A',
  sku: 'SKU-A',
  category: 'Edible Oils',
  purchasePricePaise: 8000,
  sellingPricePaise: 10000, // ₹100
  taxRatePercent: 5,
  availableStock: 10,
  lowStockThreshold: 3,
  unit: 'Tin',
  status: 'Active',
  createdAt: '2026-12-01',
};

const prodB: PosProduct = {
  id: 'b',
  name: 'Item B',
  sku: 'SKU-B',
  category: 'Dairy & Essentials',
  purchasePricePaise: 8500,
  sellingPricePaise: 10010, // ₹100.10
  taxRatePercent: 12,
  availableStock: 5,
  lowStockThreshold: 5,
  unit: 'Jar',
  status: 'Active',
  createdAt: '2026-12-01',
};

describe('billingCalculations (integer paise)', () => {
  it('formats paise into Indian numbering INR strings accurately', () => {
    expect(formatPaiseToINR(28465000)).toBe('₹2,84,650');
    expect(formatPaiseToINR(46550)).toBe('₹465.50');
    expect(formatPaiseToINR(0)).toBe('₹0');
  });

  it('parses valid rupee strings safely into integer paise', () => {
    expect(parseRupeesToPaise('')).toBe(0);
    expect(parseRupeesToPaise('125')).toBe(12500);
    expect(parseRupeesToPaise('125.5')).toBe(12550);
    expect(parseRupeesToPaise('0.10')).toBe(10);
    expect(parseRupeesToPaise('-5')).toBeNull();
    expect(parseRupeesToPaise('12.345')).toBeNull();
    expect(parseRupeesToPaise('abc')).toBeNull();
  });

  it('classifies stock status accurately', () => {
    expect(getStockStatus({ availableStock: 0, lowStockThreshold: 5 })).toBe('Out of Stock');
    expect(getStockStatus({ availableStock: 5, lowStockThreshold: 5 })).toBe('Low Stock');
    expect(getStockStatus({ availableStock: 6, lowStockThreshold: 5 })).toBe('In Stock');
  });

  it('calculates subtotal, discount, post-discount GST tax, and grand total without float drift', () => {
    const items: CartItem[] = [
      { product: prodA, quantity: 2 }, // ₹200.00 (5% GST)
      { product: prodB, quantity: 1 }, // ₹100.10 (12% GST)
    ];

    const noDiscount = calculateBillTotals(items, 0);
    expect(noDiscount.subtotalPaise).toBe(30010);
    expect(noDiscount.taxPaise).toBe(1000 + 1201); // 5% of 20000 = 1000; 12% of 10010 = 1201.2 -> 1201
    expect(noDiscount.grandTotalPaise).toBe(30010 + 2201);

    const withDiscount = calculateBillTotals(items, 5000); // ₹50 discount
    expect(withDiscount.discountPaise).toBe(5000);
    expect(withDiscount.taxableAmountPaise).toBe(25010);
    expect(withDiscount.grandTotalPaise).toBe(
      withDiscount.taxableAmountPaise + withDiscount.taxPaise,
    );
    expect(withDiscount.grandTotalPaise).toBeLessThan(noDiscount.grandTotalPaise);

    // Discount larger than subtotal clamps safely
    const overDiscount = calculateBillTotals(items, 999999);
    expect(overDiscount.discountPaise).toBe(30010);
    expect(overDiscount.grandTotalPaise).toBe(0);
  });

  it('validates checkout rules properly', () => {
    expect(validateCheckout([], 'Cash', 0, 0)).toMatch(/at least one product/i);
    expect(validateCheckout([{ product: prodA, quantity: 11 }], 'Cash', 0, 110000)).toMatch(
      /exceeds available stock/i,
    );
    expect(validateCheckout([{ product: prodA, quantity: 1 }], null, 0, 10000)).toMatch(
      /select a payment method/i,
    );
    expect(validateCheckout([{ product: prodA, quantity: 1 }], 'UPI', 20000, 10000)).toMatch(
      /cannot exceed/i,
    );
    expect(validateCheckout([{ product: prodA, quantity: 2 }], 'UPI', 1000, 20000)).toBeNull();
  });
});

export type ProductCategory =
  'Edible Oils' | 'Rice & Grains' | 'Sugar & Pulses' | 'Dairy & Essentials';

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

export type ProductStatus = 'Active' | 'Inactive';

/**
 * Canonical typed Product model shared by Products & Inventory and New Billing (POS).
 * All prices are stored in integer paise (₹1 = 100 paise) to avoid floating-point drift.
 */
export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  category: ProductCategory;
  description?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  /** GST percentage (e.g., 0, 5, 12, 18, 28). */
  taxRatePercent: number;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  createdAt: string;
  imageUrl?: string;
}

export interface CreateProductInput {
  name: string;
  sku: string;
  barcode?: string;
  category: ProductCategory;
  description?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  openingStock: number;
  lowStockThreshold: number;
}

export interface UpdateProductInput {
  name: string;
  sku: string;
  barcode?: string;
  category: ProductCategory;
  description?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  lowStockThreshold: number;
}

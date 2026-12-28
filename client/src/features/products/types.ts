export type ProductCategory = string;

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

export type ProductStatus = 'Active' | 'Inactive';

export type BackendProductStatus = 'ACTIVE' | 'INACTIVE';

export type ProductStockStatusFilter = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export type ProductSortField = 'name' | 'stock' | 'price' | 'createdAt';

export interface ProductCategoryRecord {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Canonical typed Product model shared by Products & Inventory and New Billing (POS).
 * All prices are stored in integer paise (₹1 = 100 paise) to avoid floating-point drift.
 */
export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  categoryId?: string;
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
  updatedAt?: string;
  imageUrl?: string;
}

export interface CreateProductInput {
  name: string;
  sku: string;
  barcode?: string;
  categoryId?: string;
  category: ProductCategory;
  description?: string;
  imageUrl?: string;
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
  categoryId?: string;
  category: ProductCategory;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  lowStockThreshold: number;
}

export interface ProductListQuery {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  category?: string;
  stockStatus?: ProductStockStatusFilter;
  status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
  sortBy?: ProductSortField;
  sortOrder?: 'asc' | 'desc';
}

export interface ProductPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ProductSummaryCounts {
  total: number;
  inStock: number;
  lowStock: number;
  outOfStock: number;
  inactiveCount: number;
}

export interface ProductListResponse {
  items: Product[];
  pagination: ProductPaginationMeta;
  summary: ProductSummaryCounts;
}

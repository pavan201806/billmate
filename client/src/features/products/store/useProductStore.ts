import { create } from 'zustand';
import { extractApiError } from '../../../lib/apiClient';
import { productsApi } from '../api/productsApi';
import { INITIAL_PRODUCTS } from '../data/mockProducts';
import type {
  CreateProductInput,
  Product,
  ProductCategoryRecord,
  ProductListQuery,
  ProductPaginationMeta,
  ProductStatus,
  ProductSummaryCounts,
  UpdateProductInput,
} from '../types';

interface MutationResult {
  ok: boolean;
  error?: string;
  code?: string;
  product?: Product;
}

interface CategoryMutationResult {
  ok: boolean;
  error?: string;
  code?: string;
  category?: ProductCategoryRecord;
}

interface StockBatchItem {
  productId: string;
  quantity: number;
}

interface StockAdjustmentBatchItem {
  productId: string;
  delta: number;
  /** Optional optimistic-lock snapshot check revalidated atomically before any mutation. */
  expectedSystemQty?: number;
}

export interface AppliedStockAdjustment {
  productId: string;
  beforeStock: number;
  afterStock: number;
  delta: number;
}

const DEFAULT_PAGINATION: ProductPaginationMeta = {
  page: 1,
  limit: 10,
  totalItems: 0,
  totalPages: 1,
};

const computeLocalSummary = (list: readonly Product[]): ProductSummaryCounts => {
  let total = 0;
  let inStock = 0;
  let lowStock = 0;
  let outOfStock = 0;
  let inactiveCount = 0;

  for (const p of list) {
    if (p.status !== 'Active') {
      inactiveCount += 1;
      continue;
    }
    total += 1;
    if (p.availableStock <= 0) outOfStock += 1;
    else if (p.availableStock <= p.lowStockThreshold) lowStock += 1;
    else inStock += 1;
  }
  return { total, inStock, lowStock, outOfStock, inactiveCount };
};

interface ProductStoreState {
  products: Product[];
  categories: ProductCategoryRecord[];
  pagination: ProductPaginationMeta;
  summary: ProductSummaryCounts;
  lastQuery: ProductListQuery | null;
  hasLoadedFromApi: boolean;
  isLoading: boolean;
  isCategoriesLoading: boolean;
  isMutating: boolean;
  error: string | null;
  categoriesError: string | null;

  // API-backed actions (Products & Inventory + New Billing POS)
  fetchCategories: (status?: 'ACTIVE' | 'INACTIVE' | 'ALL') => Promise<boolean>;
  createCategory: (name: string) => Promise<CategoryMutationResult>;
  updateCategory: (id: string, name: string) => Promise<CategoryMutationResult>;
  setCategoryStatus: (id: string, isActive: boolean) => Promise<CategoryMutationResult>;
  deleteCategory: (id: string) => Promise<{ ok: boolean; error?: string; code?: string }>;

  fetchProducts: (query?: ProductListQuery) => Promise<boolean>;
  createProductApi: (input: CreateProductInput) => Promise<MutationResult>;
  updateProductApi: (id: string, input: UpdateProductInput) => Promise<MutationResult>;
  setProductStatusApi: (id: string, status: ProductStatus) => Promise<MutationResult>;
  clearError: () => void;

  // Legacy client-side compatibility helpers retained for not-yet-migrated mock modules
  // (Purchases, Stock Audit, Sales Returns, Reports) until Phase 3 Tasks 4–10.
  addProduct: (input: CreateProductInput) => MutationResult;
  updateProduct: (id: string, input: UpdateProductInput) => MutationResult;
  setProductStatus: (id: string, status: ProductStatus) => MutationResult;
  receiveStockBatch: (items: readonly StockBatchItem[]) => { ok: boolean; error?: string };
  applyStockAdjustments: (items: readonly StockAdjustmentBatchItem[]) => {
    ok: boolean;
    error?: string;
    applied?: AppliedStockAdjustment[];
  };
  restockReturnedBatch: (items: readonly StockBatchItem[]) => { ok: boolean; error?: string };
  resetProducts: () => void;
}

const cloneInitialProducts = (): Product[] => INITIAL_PRODUCTS.map((p) => ({ ...p }));

const normalizeSku = (sku: string): string => sku.trim().toUpperCase();

let nextGeneratedSeq = 1;
let latestFetchRequestId = 0;

export const useProductStore = create<ProductStoreState>((set, get) => ({
  products: cloneInitialProducts(),
  categories: [],
  pagination: { ...DEFAULT_PAGINATION },
  summary: computeLocalSummary(INITIAL_PRODUCTS),
  lastQuery: null,
  hasLoadedFromApi: false,
  isLoading: false,
  isCategoriesLoading: false,
  isMutating: false,
  error: null,
  categoriesError: null,

  fetchCategories: async (status = 'ALL') => {
    set({ isCategoriesLoading: true, categoriesError: null });
    try {
      const categories = await productsApi.listCategories({ status });
      set({ categories, isCategoriesLoading: false });
      return true;
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isCategoriesLoading: false, categoriesError: parsed.message });
      return false;
    }
  },

  createCategory: async (name) => {
    set({ isMutating: true, categoriesError: null });
    try {
      const category = await productsApi.createCategory({ name });
      set((state) => ({
        categories: [...state.categories, category].sort((a, b) => a.name.localeCompare(b.name)),
        isMutating: false,
      }));
      return { ok: true, category };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false, categoriesError: parsed.message });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  updateCategory: async (id, name) => {
    set({ isMutating: true, categoriesError: null });
    try {
      const category = await productsApi.updateCategory(id, { name });
      set((state) => ({
        categories: state.categories
          .map((c) => (c.id === id ? category : c))
          .sort((a, b) => a.name.localeCompare(b.name)),
        products: state.products.map((p) =>
          p.categoryId === id ? { ...p, category: category.name } : p,
        ),
        isMutating: false,
      }));
      return { ok: true, category };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false, categoriesError: parsed.message });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  setCategoryStatus: async (id, isActive) => {
    set({ isMutating: true, categoriesError: null });
    try {
      const category = await productsApi.setCategoryStatus(id, isActive);
      set((state) => ({
        categories: state.categories.map((c) => (c.id === id ? category : c)),
        isMutating: false,
      }));
      return { ok: true, category };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false, categoriesError: parsed.message });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  deleteCategory: async (id) => {
    set({ isMutating: true, categoriesError: null });
    try {
      await productsApi.deleteCategory(id);
      set((state) => ({
        categories: state.categories.filter((c) => c.id !== id),
        isMutating: false,
      }));
      return { ok: true };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false, categoriesError: parsed.message });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  fetchProducts: async (query) => {
    const requestId = ++latestFetchRequestId;
    const effectiveQuery = query ?? get().lastQuery ?? { page: 1, limit: 10, status: 'ACTIVE' };
    set({ isLoading: true, error: null, lastQuery: effectiveQuery });
    try {
      const res = await productsApi.listProducts(effectiveQuery);
      // Discard stale out-of-order responses.
      if (requestId !== latestFetchRequestId) return false;
      set({
        products: res.items,
        pagination: res.pagination,
        summary: res.summary,
        hasLoadedFromApi: true,
        isLoading: false,
        error: null,
      });
      return true;
    } catch (err) {
      if (requestId !== latestFetchRequestId) return false;
      const parsed = extractApiError(err);
      set({ isLoading: false, error: parsed.message });
      return false;
    }
  },

  createProductApi: async (input) => {
    set({ isMutating: true, error: null });
    try {
      const product = await productsApi.createProduct(input);
      set({ isMutating: false });
      return { ok: true, product };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  updateProductApi: async (id, input) => {
    set({ isMutating: true, error: null });
    try {
      const product = await productsApi.updateProduct(id, input);
      set((state) => ({
        products: state.products.map((p) => (p.id === id ? product : p)),
        isMutating: false,
      }));
      return { ok: true, product };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  setProductStatusApi: async (id, status) => {
    set({ isMutating: true, error: null });
    try {
      const product = await productsApi.setProductStatus(id, status);
      set({ isMutating: false });
      return { ok: true, product };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return { ok: false, error: parsed.message, code: parsed.code };
    }
  },

  clearError: () => set({ error: null, categoriesError: null }),

  // --- Client-side compatibility helpers for mock-only modules ---

  addProduct: (input) => {
    const normalizedSku = normalizeSku(input.sku);
    const exists = get().products.some((p) => normalizeSku(p.sku) === normalizedSku);
    if (exists) {
      return {
        ok: false,
        error: `A product with SKU "${normalizedSku}" already exists.`,
      };
    }

    const newProduct: Product = {
      id: `prod-local-${Date.now()}-${nextGeneratedSeq++}`,
      name: input.name.trim(),
      sku: normalizedSku,
      barcode: input.barcode?.trim() || undefined,
      categoryId: input.categoryId,
      category: input.category,
      description: input.description?.trim() || undefined,
      purchasePricePaise: input.purchasePricePaise,
      sellingPricePaise: input.sellingPricePaise,
      taxRatePercent: input.taxRatePercent,
      unit: input.unit.trim(),
      availableStock: Math.max(0, Math.floor(input.openingStock)),
      lowStockThreshold: Math.max(0, Math.floor(input.lowStockThreshold)),
      status: 'Active',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    set((state) => {
      const products = [newProduct, ...state.products];
      return { products, summary: computeLocalSummary(products) };
    });
    return { ok: true, product: newProduct };
  },

  updateProduct: (id, input) => {
    const current = get().products.find((p) => p.id === id);
    if (!current) {
      return { ok: false, error: 'Product not found.' };
    }

    const normalizedSku = normalizeSku(input.sku);
    const duplicate = get().products.some(
      (p) => p.id !== id && normalizeSku(p.sku) === normalizedSku,
    );
    if (duplicate) {
      return {
        ok: false,
        error: `Another product already uses SKU "${normalizedSku}".`,
      };
    }

    // Preserve ID, availableStock (adjusted via separate inventory flow), and createdAt.
    const updated: Product = {
      ...current,
      name: input.name.trim(),
      sku: normalizedSku,
      barcode: input.barcode?.trim() || undefined,
      categoryId: input.categoryId ?? current.categoryId,
      category: input.category,
      description: input.description?.trim() || undefined,
      purchasePricePaise: input.purchasePricePaise,
      sellingPricePaise: input.sellingPricePaise,
      taxRatePercent: input.taxRatePercent,
      unit: input.unit.trim(),
      lowStockThreshold: Math.max(0, Math.floor(input.lowStockThreshold)),
    };

    set((state) => {
      const products = state.products.map((p) => (p.id === id ? updated : p));
      return { products, summary: computeLocalSummary(products) };
    });
    return { ok: true, product: updated };
  },

  setProductStatus: (id, status) => {
    const current = get().products.find((p) => p.id === id);
    if (!current) {
      return { ok: false, error: 'Product not found.' };
    }

    const updated: Product = { ...current, status };
    set((state) => {
      const products = state.products.map((p) => (p.id === id ? updated : p));
      return { products, summary: computeLocalSummary(products) };
    });
    return { ok: true, product: updated };
  },

  receiveStockBatch: (items) => {
    if (items.length === 0) {
      return { ok: false, error: 'No stock quantities provided.' };
    }

    const deltas = new Map<string, number>();
    const currentProducts = get().products;
    for (const entry of items) {
      const qty = Math.floor(entry.quantity);
      if (!Number.isSafeInteger(qty) || qty <= 0) {
        return { ok: false, error: 'Received quantity must be a positive whole number.' };
      }
      if (!currentProducts.some((p) => p.id === entry.productId)) {
        return { ok: false, error: 'One or more referenced products do not exist.' };
      }
      deltas.set(entry.productId, (deltas.get(entry.productId) ?? 0) + qty);
    }

    set((state) => {
      const products = state.products.map((p) => {
        const addQty = deltas.get(p.id);
        if (!addQty) return p;
        return { ...p, availableStock: p.availableStock + addQty };
      });
      return { products, summary: computeLocalSummary(products) };
    });

    return { ok: true };
  },

  applyStockAdjustments: (items) => {
    const deltas = new Map<string, number>();
    const expectedByProductId = new Map<string, number>();
    for (const entry of items) {
      if (!Number.isSafeInteger(entry.delta)) {
        return { ok: false, error: 'Stock adjustment delta must be a whole integer.' };
      }
      if (entry.expectedSystemQty !== undefined) {
        if (
          expectedByProductId.has(entry.productId) &&
          expectedByProductId.get(entry.productId) !== entry.expectedSystemQty
        ) {
          return {
            ok: false,
            error: `Conflicting expected stock snapshots supplied for product "${entry.productId}".`,
          };
        }
        expectedByProductId.set(entry.productId, entry.expectedSystemQty);
      }
      if (entry.delta === 0) continue;
      deltas.set(entry.productId, (deltas.get(entry.productId) ?? 0) + entry.delta);
    }

    if (deltas.size === 0) {
      return { ok: false, error: 'No non-zero stock adjustments provided.' };
    }

    const currentProducts = get().products;
    const applied: AppliedStockAdjustment[] = [];

    for (const [productId, delta] of deltas.entries()) {
      const product = currentProducts.find((p) => p.id === productId);
      if (!product) {
        return {
          ok: false,
          error: `Product "${productId}" was not found in the catalog.`,
        };
      }
      if (product.status !== 'Active') {
        return {
          ok: false,
          error: `Archived product "${product.name}" cannot be adjusted via stock audit.`,
        };
      }
      const expectedQty = expectedByProductId.get(productId);
      if (expectedQty !== undefined && product.availableStock !== expectedQty) {
        return {
          ok: false,
          error: `Stock for "${product.name}" changed after the audit snapshot was created (snapshot: ${expectedQty}, current: ${product.availableStock}). Refresh and recount before finalizing.`,
        };
      }
      const nextStock = product.availableStock + delta;
      if (nextStock < 0) {
        return {
          ok: false,
          error: `Adjustment for "${product.name}" would result in negative stock (${nextStock}).`,
        };
      }
      applied.push({
        productId,
        beforeStock: product.availableStock,
        afterStock: nextStock,
        delta,
      });
    }

    const afterMap = new Map(applied.map((a) => [a.productId, a.afterStock]));
    set((state) => {
      const products = state.products.map((p) => {
        const nextStock = afterMap.get(p.id);
        if (nextStock === undefined) return p;
        return { ...p, availableStock: nextStock };
      });
      return { products, summary: computeLocalSummary(products) };
    });

    return { ok: true, applied };
  },

  restockReturnedBatch: (items) => {
    if (items.length === 0) {
      return { ok: false, error: 'No restockable quantities provided.' };
    }

    const deltas = new Map<string, number>();
    for (const entry of items) {
      const qty = Math.floor(entry.quantity);
      if (!Number.isSafeInteger(qty) || qty <= 0) {
        return { ok: false, error: 'Restock quantity must be a positive whole number.' };
      }
      deltas.set(entry.productId, (deltas.get(entry.productId) ?? 0) + qty);
    }

    const currentProducts = get().products;
    for (const productId of deltas.keys()) {
      const product = currentProducts.find((p) => p.id === productId);
      if (!product) {
        return {
          ok: false,
          error: `Product "${productId}" was not found in the catalog.`,
        };
      }
      if (product.status !== 'Active') {
        return {
          ok: false,
          error: `Archived product "${product.name}" cannot be automatically restocked.`,
        };
      }
    }

    set((state) => {
      const products = state.products.map((p) => {
        const addQty = deltas.get(p.id);
        if (!addQty) return p;
        return { ...p, availableStock: p.availableStock + addQty };
      });
      return { products, summary: computeLocalSummary(products) };
    });

    return { ok: true };
  },

  resetProducts: () => {
    const initial = cloneInitialProducts();
    latestFetchRequestId += 1;
    set({
      products: initial,
      categories: [],
      pagination: { ...DEFAULT_PAGINATION },
      summary: computeLocalSummary(initial),
      lastQuery: null,
      hasLoadedFromApi: false,
      isLoading: false,
      isCategoriesLoading: false,
      isMutating: false,
      error: null,
      categoriesError: null,
    });
  },
}));

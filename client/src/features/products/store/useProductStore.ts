import { create } from 'zustand';
import { INITIAL_PRODUCTS } from '../data/mockProducts';
import type { CreateProductInput, Product, ProductStatus, UpdateProductInput } from '../types';

interface MutationResult {
  ok: boolean;
  error?: string;
  product?: Product;
}

interface StockBatchItem {
  productId: string;
  quantity: number;
}

interface ProductStoreState {
  products: Product[];
  addProduct: (input: CreateProductInput) => MutationResult;
  updateProduct: (id: string, input: UpdateProductInput) => MutationResult;
  setProductStatus: (id: string, status: ProductStatus) => MutationResult;
  receiveStockBatch: (items: readonly StockBatchItem[]) => { ok: boolean; error?: string };
  resetProducts: () => void;
}

const cloneInitialProducts = (): Product[] => INITIAL_PRODUCTS.map((p) => ({ ...p }));

const normalizeSku = (sku: string): string => sku.trim().toUpperCase();

let nextGeneratedSeq = 1;

export const useProductStore = create<ProductStoreState>((set, get) => ({
  products: cloneInitialProducts(),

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

    set((state) => ({ products: [newProduct, ...state.products] }));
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
      category: input.category,
      description: input.description?.trim() || undefined,
      purchasePricePaise: input.purchasePricePaise,
      sellingPricePaise: input.sellingPricePaise,
      taxRatePercent: input.taxRatePercent,
      unit: input.unit.trim(),
      lowStockThreshold: Math.max(0, Math.floor(input.lowStockThreshold)),
    };

    set((state) => ({
      products: state.products.map((p) => (p.id === id ? updated : p)),
    }));
    return { ok: true, product: updated };
  },

  setProductStatus: (id, status) => {
    const current = get().products.find((p) => p.id === id);
    if (!current) {
      return { ok: false, error: 'Product not found.' };
    }

    const updated: Product = { ...current, status };
    set((state) => ({
      products: state.products.map((p) => (p.id === id ? updated : p)),
    }));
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

    set((state) => ({
      products: state.products.map((p) => {
        const addQty = deltas.get(p.id);
        if (!addQty) return p;
        return { ...p, availableStock: p.availableStock + addQty };
      }),
    }));

    return { ok: true };
  },

  resetProducts: () => {
    set({ products: cloneInitialProducts() });
  },
}));

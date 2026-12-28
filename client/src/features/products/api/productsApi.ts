import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  BackendProductStatus,
  CreateProductInput,
  Product,
  ProductCategoryRecord,
  ProductListQuery,
  ProductListResponse,
  ProductPaginationMeta,
  ProductStatus,
  ProductSummaryCounts,
  UpdateProductInput,
} from '../types';

interface BackendProductDTO {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  category: string;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  status: BackendProductStatus;
  createdAt: string;
  updatedAt: string;
}

interface BackendProductListDTO {
  items: BackendProductDTO[];
  pagination: ProductPaginationMeta;
  summary: ProductSummaryCounts;
}

export const toUiProductStatus = (status: BackendProductStatus): ProductStatus =>
  status === 'ACTIVE' ? 'Active' : 'Inactive';

export const toBackendProductStatus = (status: ProductStatus): BackendProductStatus =>
  status === 'Active' ? 'ACTIVE' : 'INACTIVE';

export const mapBackendProductToUi = (dto: BackendProductDTO): Product => ({
  id: dto.id,
  name: dto.name,
  sku: dto.sku,
  ...(dto.barcode ? { barcode: dto.barcode } : {}),
  categoryId: dto.categoryId,
  category: dto.category,
  ...(dto.description ? { description: dto.description } : {}),
  ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
  purchasePricePaise: dto.purchasePricePaise,
  sellingPricePaise: dto.sellingPricePaise,
  taxRatePercent: dto.taxRatePercent,
  unit: dto.unit,
  availableStock: dto.availableStock,
  lowStockThreshold: dto.lowStockThreshold,
  status: toUiProductStatus(dto.status),
  createdAt: dto.createdAt.slice(0, 10),
  updatedAt: dto.updatedAt,
});

export const productsApi = {
  // Categories
  async listCategories(params?: {
    status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
    search?: string;
  }): Promise<ProductCategoryRecord[]> {
    const res = await apiClient.get<ApiSuccess<ProductCategoryRecord[]>>('/categories', {
      params,
    });
    return res.data.data;
  },

  async createCategory(input: { name: string }): Promise<ProductCategoryRecord> {
    const res = await apiClient.post<ApiSuccess<ProductCategoryRecord>>('/categories', {
      name: input.name,
    });
    return res.data.data;
  },

  async updateCategory(id: string, input: { name: string }): Promise<ProductCategoryRecord> {
    const res = await apiClient.patch<ApiSuccess<ProductCategoryRecord>>(`/categories/${id}`, {
      name: input.name,
    });
    return res.data.data;
  },

  async setCategoryStatus(id: string, isActive: boolean): Promise<ProductCategoryRecord> {
    const res = await apiClient.patch<ApiSuccess<ProductCategoryRecord>>(
      `/categories/${id}/status`,
      { isActive },
    );
    return res.data.data;
  },

  async deleteCategory(id: string): Promise<void> {
    await apiClient.delete(`/categories/${id}`);
  },

  // Products
  async listProducts(query?: ProductListQuery): Promise<ProductListResponse> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.categoryId) params.categoryId = query.categoryId;
    if (query?.category) params.category = query.category;
    if (query?.stockStatus) params.stockStatus = query.stockStatus;
    if (query?.status) params.status = query.status;
    if (query?.sortBy) params.sortBy = query.sortBy;
    if (query?.sortOrder) params.sortOrder = query.sortOrder;

    const res = await apiClient.get<ApiSuccess<BackendProductListDTO>>('/products', { params });
    return {
      items: res.data.data.items.map(mapBackendProductToUi),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async getProduct(id: string): Promise<Product> {
    const res = await apiClient.get<ApiSuccess<BackendProductDTO>>(`/products/${id}`);
    return mapBackendProductToUi(res.data.data);
  },

  async createProduct(input: CreateProductInput): Promise<Product> {
    const res = await apiClient.post<ApiSuccess<BackendProductDTO>>('/products', {
      name: input.name,
      sku: input.sku,
      barcode: input.barcode || undefined,
      categoryId: input.categoryId,
      description: input.description || undefined,
      imageUrl: input.imageUrl || undefined,
      purchasePricePaise: input.purchasePricePaise,
      sellingPricePaise: input.sellingPricePaise,
      taxRatePercent: input.taxRatePercent,
      unit: input.unit,
      openingStock: input.openingStock,
      lowStockThreshold: input.lowStockThreshold,
    });
    return mapBackendProductToUi(res.data.data);
  },

  async updateProduct(id: string, input: UpdateProductInput): Promise<Product> {
    // Never include availableStock or openingStock in normal product edits.
    const res = await apiClient.patch<ApiSuccess<BackendProductDTO>>(`/products/${id}`, {
      name: input.name,
      sku: input.sku,
      barcode: input.barcode || undefined,
      categoryId: input.categoryId,
      description: input.description || undefined,
      imageUrl: input.imageUrl || undefined,
      purchasePricePaise: input.purchasePricePaise,
      sellingPricePaise: input.sellingPricePaise,
      taxRatePercent: input.taxRatePercent,
      unit: input.unit,
      lowStockThreshold: input.lowStockThreshold,
    });
    return mapBackendProductToUi(res.data.data);
  },

  async setProductStatus(id: string, status: ProductStatus): Promise<Product> {
    const res = await apiClient.patch<ApiSuccess<BackendProductDTO>>(`/products/${id}/status`, {
      status: toBackendProductStatus(status),
    });
    return mapBackendProductToUi(res.data.data);
  },
};

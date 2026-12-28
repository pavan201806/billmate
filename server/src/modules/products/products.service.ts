import type { ClientSession } from 'mongoose';
import { runInTransaction, type RunInTransactionOptions } from '../../database/transaction';
import type { ProductStatus } from '../../models/Product';
import type { AuthContext } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { normalizeLookupName, slugifyCategoryName } from '../../utils/query';
import {
  mongooseProductsRepository,
  type CategoryRecord,
  type ProductCategoryDTO,
  type ProductDTO,
  type ProductRecord,
  type ProductSummaryCounts,
  type ProductsRepository,
} from './products.repository';
import type {
  CreateCategoryInput,
  CreateProductBody,
  ListCategoriesQuery,
  ListProductsQuery,
  UpdateCategoryInput,
} from './products.schemas';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ListProductsResponse {
  items: ProductDTO[];
  pagination: PaginationMeta;
  summary: ProductSummaryCounts;
}

export interface ProductsServiceDeps {
  repo?: ProductsRepository;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const toCategoryDTO = (record: CategoryRecord): ProductCategoryDTO => ({
  id: record.id,
  name: record.name,
  slug: record.slug,
  isActive: record.isActive,
  productCount: record.productCount,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const toProductDTO = (record: ProductRecord): ProductDTO => ({
  id: record.id,
  name: record.name,
  sku: record.sku,
  ...(record.barcode ? { barcode: record.barcode } : {}),
  categoryId: record.categoryId,
  category: record.category,
  ...(record.description ? { description: record.description } : {}),
  ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}),
  purchasePricePaise: record.purchasePricePaise,
  sellingPricePaise: record.sellingPricePaise,
  taxRatePercent: record.taxRatePercent,
  unit: record.unit,
  availableStock: record.availableStock,
  lowStockThreshold: record.lowStockThreshold,
  status: record.status,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const isDuplicateKeyError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err !== null &&
  'code' in err &&
  (err as { code?: number }).code === 11000;

export const createProductsService = (deps: ProductsServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseProductsRepository;
  const runTx = deps.transactionRunner ?? runInTransaction;

  const ensureUniqueSkuAndBarcode = async (
    businessId: string,
    sku: string,
    barcode: string | undefined,
    excludeProductId?: string,
    session?: ClientSession,
  ): Promise<void> => {
    const existingSku = await repo.findProductBySku(businessId, sku, excludeProductId, session);
    if (existingSku) {
      throw AppError.conflict('DUPLICATE_SKU', `A product with SKU "${sku}" already exists.`);
    }

    if (barcode) {
      const existingBarcode = await repo.findProductByBarcode(
        businessId,
        barcode,
        excludeProductId,
        session,
      );
      if (existingBarcode) {
        throw AppError.conflict(
          'DUPLICATE_BARCODE',
          `A product with barcode "${barcode}" already exists.`,
        );
      }
    }
  };

  return {
    // --- Categories ---

    async listCategories(
      auth: AuthContext,
      query: ListCategoriesQuery,
    ): Promise<ProductCategoryDTO[]> {
      const rows = await repo.listCategories(auth.businessId, query);
      return rows.map(toCategoryDTO);
    },

    async createCategory(
      auth: AuthContext,
      input: CreateCategoryInput,
      ipAddress: string,
    ): Promise<ProductCategoryDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);
      const slug = slugifyCategoryName(name);

      const existing = await repo.findCategoryByNormalizedNameOrSlug(
        auth.businessId,
        normalizedName,
        slug,
      );
      if (existing) {
        throw AppError.conflict(
          'DUPLICATE_CATEGORY',
          `A category named "${existing.name}" already exists.`,
        );
      }

      try {
        const created = await repo.createCategory(auth.businessId, {
          name,
          normalizedName,
          slug,
          actorStaffId: auth.userId,
        });
        await repo.createAuditLog({
          businessId: auth.businessId,
          staffUserId: auth.userId,
          category: 'INVENTORY',
          action: 'CATEGORY_CREATED',
          entityType: 'ProductCategory',
          entityId: created.id,
          details: `Created product category "${created.name}".`,
          metadata: { slug: created.slug },
          ipAddress,
        });
        return toCategoryDTO(created);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_CATEGORY',
            `A category named "${name}" already exists.`,
          );
        }
        throw err;
      }
    },

    async updateCategory(
      auth: AuthContext,
      categoryId: string,
      input: UpdateCategoryInput,
      ipAddress: string,
    ): Promise<ProductCategoryDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);
      const slug = slugifyCategoryName(name);

      try {
        const updated = await runTx(async (session) => {
          const current = await repo.findCategoryById(auth.businessId, categoryId, session);
          if (!current) {
            throw AppError.notFound('CATEGORY_NOT_FOUND', 'Product category not found.');
          }

          const conflict = await repo.findCategoryByNormalizedNameOrSlug(
            auth.businessId,
            normalizedName,
            slug,
            categoryId,
            session,
          );
          if (conflict) {
            throw AppError.conflict(
              'DUPLICATE_CATEGORY',
              `Another category named "${conflict.name}" already exists.`,
            );
          }

          const saved = await repo.updateCategory(
            auth.businessId,
            categoryId,
            { name, normalizedName, slug, actorStaffId: auth.userId },
            session,
          );
          if (!saved) {
            throw AppError.notFound('CATEGORY_NOT_FOUND', 'Product category not found.');
          }

          if (current.name !== saved.name) {
            await repo.syncProductCategoryName(auth.businessId, categoryId, saved.name, session);
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'INVENTORY',
              action: 'CATEGORY_UPDATED',
              entityType: 'ProductCategory',
              entityId: saved.id,
              details: `Renamed category "${current.name}" to "${saved.name}".`,
              metadata: { previousName: current.name, name: saved.name },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toCategoryDTO(updated);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_CATEGORY',
            `Another category named "${name}" already exists.`,
          );
        }
        throw err;
      }
    },

    async setCategoryStatus(
      auth: AuthContext,
      categoryId: string,
      isActive: boolean,
      ipAddress: string,
    ): Promise<ProductCategoryDTO> {
      const updated = await repo.setCategoryActive(
        auth.businessId,
        categoryId,
        isActive,
        auth.userId,
      );
      if (!updated) {
        throw AppError.notFound('CATEGORY_NOT_FOUND', 'Product category not found.');
      }

      await repo.createAuditLog({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        category: 'INVENTORY',
        action: isActive ? 'CATEGORY_ACTIVATED' : 'CATEGORY_DEACTIVATED',
        entityType: 'ProductCategory',
        entityId: updated.id,
        details: `${isActive ? 'Activated' : 'Deactivated'} category "${updated.name}".`,
        ipAddress,
      });

      return toCategoryDTO(updated);
    },

    async deleteCategory(auth: AuthContext, categoryId: string, ipAddress: string): Promise<void> {
      await runTx(async (session) => {
        const current = await repo.findCategoryById(auth.businessId, categoryId, session);
        if (!current) {
          throw AppError.notFound('CATEGORY_NOT_FOUND', 'Product category not found.');
        }

        const assignedCount = await repo.countProductsInCategory(
          auth.businessId,
          categoryId,
          session,
        );
        if (assignedCount > 0) {
          throw AppError.conflict(
            'CATEGORY_IN_USE',
            `Cannot delete "${current.name}" because ${assignedCount} product${assignedCount === 1 ? ' is' : 's are'} assigned to it. Reassign or deactivate the category instead.`,
          );
        }

        const deleted = await repo.deleteCategory(auth.businessId, categoryId, session);
        if (!deleted) {
          throw AppError.notFound('CATEGORY_NOT_FOUND', 'Product category not found.');
        }

        await repo.createAuditLog(
          {
            businessId: auth.businessId,
            staffUserId: auth.userId,
            category: 'INVENTORY',
            action: 'CATEGORY_DELETED',
            entityType: 'ProductCategory',
            entityId: current.id,
            details: `Deleted empty product category "${current.name}".`,
            ipAddress,
          },
          session,
        );
      });
    },

    // --- Products ---

    async listProducts(auth: AuthContext, query: ListProductsQuery): Promise<ListProductsResponse> {
      const result = await repo.listProducts(auth.businessId, query);
      const totalPages = Math.max(1, Math.ceil(result.totalItems / query.limit));
      return {
        items: result.items.map(toProductDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: result.totalItems,
          totalPages,
        },
        summary: result.summary,
      };
    },

    async getProductById(auth: AuthContext, productId: string): Promise<ProductDTO> {
      const product = await repo.findProductById(auth.businessId, productId);
      if (!product) {
        throw AppError.notFound('PRODUCT_NOT_FOUND', 'Product not found.');
      }
      return toProductDTO(product);
    },

    async createProduct(
      auth: AuthContext,
      input: CreateProductBody,
      ipAddress: string,
    ): Promise<ProductDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);
      const sku = input.sku.trim().toUpperCase();
      const barcode = input.barcode?.trim() || undefined;

      try {
        const created = await runTx(async (session) => {
          const category = await repo.findCategoryById(auth.businessId, input.categoryId, session);
          if (!category) {
            throw AppError.notFound(
              'CATEGORY_NOT_FOUND',
              'Selected product category was not found.',
            );
          }
          if (!category.isActive) {
            throw AppError.badRequest(
              'CATEGORY_INACTIVE',
              `Category "${category.name}" is inactive. Choose an active category.`,
            );
          }

          await ensureUniqueSkuAndBarcode(auth.businessId, sku, barcode, undefined, session);

          const product = await repo.createProduct(
            auth.businessId,
            {
              name,
              normalizedName,
              sku,
              barcode,
              categoryId: category.id,
              category: category.name,
              description: input.description,
              imageUrl: input.imageUrl,
              purchasePricePaise: input.purchasePricePaise,
              sellingPricePaise: input.sellingPricePaise,
              taxRatePercent: input.taxRatePercent,
              unit: input.unit.trim(),
              openingStock: input.openingStock,
              lowStockThreshold: input.lowStockThreshold,
              actorStaffId: auth.userId,
            },
            session,
          );

          // Record an auditable OPENING_STOCK movement only when initial stock > 0
          // (StockMovement forbids zero-delta entries).
          if (input.openingStock > 0) {
            await repo.createOpeningStockMovement(
              auth.businessId,
              {
                productId: product.id,
                quantity: input.openingStock,
                actorStaffId: auth.userId,
                reference: product.sku,
                reason: 'Opening stock recorded on product creation',
              },
              session,
            );
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'INVENTORY',
              action: 'PRODUCT_CREATED',
              entityType: 'Product',
              entityId: product.id,
              details: `Created product "${product.name}" (${product.sku}) with opening stock ${product.availableStock}.`,
              metadata: {
                sku: product.sku,
                categoryId: product.categoryId,
                openingStock: product.availableStock,
              },
              ipAddress,
            },
            session,
          );

          return product;
        });

        return toProductDTO(created);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_PRODUCT_KEY',
            'A product with the same SKU or barcode already exists.',
          );
        }
        throw err;
      }
    },

    async updateProduct(
      auth: AuthContext,
      productId: string,
      input: Omit<CreateProductBody, 'openingStock'>,
      ipAddress: string,
    ): Promise<ProductDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);
      const sku = input.sku.trim().toUpperCase();
      const barcode = input.barcode?.trim() || undefined;

      try {
        const updated = await runTx(async (session) => {
          const current = await repo.findProductById(auth.businessId, productId, session);
          if (!current) {
            throw AppError.notFound('PRODUCT_NOT_FOUND', 'Product not found.');
          }

          const category = await repo.findCategoryById(auth.businessId, input.categoryId, session);
          if (!category) {
            throw AppError.notFound(
              'CATEGORY_NOT_FOUND',
              'Selected product category was not found.',
            );
          }
          if (!category.isActive && category.id !== current.categoryId) {
            throw AppError.badRequest(
              'CATEGORY_INACTIVE',
              `Category "${category.name}" is inactive. Choose an active category.`,
            );
          }

          await ensureUniqueSkuAndBarcode(auth.businessId, sku, barcode, productId, session);

          const saved = await repo.updateProduct(
            auth.businessId,
            productId,
            {
              name,
              normalizedName,
              sku,
              barcode,
              categoryId: category.id,
              category: category.name,
              description: input.description,
              imageUrl: input.imageUrl,
              purchasePricePaise: input.purchasePricePaise,
              sellingPricePaise: input.sellingPricePaise,
              taxRatePercent: input.taxRatePercent,
              unit: input.unit.trim(),
              lowStockThreshold: input.lowStockThreshold,
              actorStaffId: auth.userId,
            },
            session,
          );
          if (!saved) {
            throw AppError.notFound('PRODUCT_NOT_FOUND', 'Product not found.');
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'INVENTORY',
              action: 'PRODUCT_UPDATED',
              entityType: 'Product',
              entityId: saved.id,
              details: `Updated product "${saved.name}" (${saved.sku}). Stock unchanged.`,
              metadata: {
                sku: saved.sku,
                categoryId: saved.categoryId,
                sellingPricePaise: saved.sellingPricePaise,
                purchasePricePaise: saved.purchasePricePaise,
              },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toProductDTO(updated);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_PRODUCT_KEY',
            'Another product already uses the same SKU or barcode.',
          );
        }
        throw err;
      }
    },

    async setProductStatus(
      auth: AuthContext,
      productId: string,
      status: ProductStatus,
      ipAddress: string,
    ): Promise<ProductDTO> {
      const updated = await repo.setProductStatus(auth.businessId, productId, status, auth.userId);
      if (!updated) {
        throw AppError.notFound('PRODUCT_NOT_FOUND', 'Product not found.');
      }

      await repo.createAuditLog({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        category: 'INVENTORY',
        action: status === 'INACTIVE' ? 'PRODUCT_ARCHIVED' : 'PRODUCT_RESTORED',
        entityType: 'Product',
        entityId: updated.id,
        details: `${status === 'INACTIVE' ? 'Archived' : 'Restored'} product "${updated.name}" (${updated.sku}).`,
        ipAddress,
      });

      return toProductDTO(updated);
    },
  };
};

export type ProductsService = ReturnType<typeof createProductsService>;

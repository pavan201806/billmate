import { z } from 'zod';
import { PRODUCT_STATUSES } from '../../models/Product';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined));

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .refine((val) => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Image URL must be a valid http:// or https:// URL.');

const safeNonNegativeInt = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number.` })
    .int(`${label} must be a whole integer.`)
    .min(0, `${label} cannot be negative.`)
    .refine((val) => Number.isSafeInteger(val), `${label} must be a safe integer.`);

const taxRateSchema = z
  .number({ invalid_type_error: 'GST percentage must be a number.' })
  .finite('GST percentage must be finite.')
  .min(0, 'GST percentage cannot be negative.')
  .max(28, 'GST percentage cannot exceed 28.')
  .refine(
    (val) => /^\d+(\.\d{1,2})?$/.test(String(val)),
    'GST percentage may have at most 2 decimal places.',
  );

// --- Category Schemas ---

export const categoryIdParamSchema = z.object({
  categoryId: objectIdSchema,
});

export const listCategoriesQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).default('ALL'),
  search: z.string().trim().max(60).optional(),
});

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Category name must be at least 2 characters.')
    .max(60, 'Category name cannot exceed 60 characters.'),
});

export const updateCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Category name must be at least 2 characters.')
    .max(60, 'Category name cannot exceed 60 characters.'),
});

export const updateCategoryStatusSchema = z.object({
  isActive: z.boolean({ invalid_type_error: 'isActive must be a boolean.' }),
});

// --- Product Schemas ---

export const productIdParamSchema = z.object({
  productId: objectIdSchema,
});

export const STOCK_STATUS_FILTERS = ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as const;
export type StockStatusFilter = (typeof STOCK_STATUS_FILTERS)[number];

export const PRODUCT_SORT_FIELDS = ['name', 'stock', 'price', 'createdAt'] as const;
export type ProductSortField = (typeof PRODUCT_SORT_FIELDS)[number];

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  categoryId: objectIdSchema.optional(),
  category: z.string().trim().max(60).optional(),
  stockStatus: z.enum(STOCK_STATUS_FILTERS).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).default('ACTIVE'),
  sortBy: z.enum(PRODUCT_SORT_FIELDS).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

const baseProductBodyFields = {
  name: z
    .string()
    .trim()
    .min(2, 'Product name must be at least 2 characters.')
    .max(120, 'Product name cannot exceed 120 characters.'),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'SKU must be at least 2 characters.')
    .max(32, 'SKU must not exceed 32 characters.')
    .regex(/^[A-Z0-9._-]+$/, 'SKU can contain letters, numbers, dots, underscores, or hyphens.'),
  barcode: optionalTrimmedString(40),
  categoryId: objectIdSchema,
  description: optionalTrimmedString(300),
  imageUrl: optionalHttpUrlSchema,
  purchasePricePaise: safeNonNegativeInt('Purchase price'),
  sellingPricePaise: safeNonNegativeInt('Selling price'),
  taxRatePercent: taxRateSchema,
  unit: z.string().trim().min(1, 'Unit is required.').max(24, 'Unit cannot exceed 24 characters.'),
  lowStockThreshold: safeNonNegativeInt('Minimum stock threshold'),
};

const refineSellingVsPurchase = <
  T extends { purchasePricePaise: number; sellingPricePaise: number },
>(
  data: T,
  ctx: z.RefinementCtx,
) => {
  if (data.sellingPricePaise < data.purchasePricePaise) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sellingPricePaise'],
      message: 'Selling price cannot be less than purchase price.',
    });
  }
};

export const createProductSchema = z
  .object({
    ...baseProductBodyFields,
    openingStock: safeNonNegativeInt('Opening stock').default(0),
  })
  .superRefine(refineSellingVsPurchase);

export const updateProductSchema = z
  .object({
    ...baseProductBodyFields,
  })
  .superRefine(refineSellingVsPurchase);

export const updateProductStatusSchema = z.object({
  status: z.enum(PRODUCT_STATUSES),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type UpdateCategoryStatusInput = z.infer<typeof updateCategoryStatusSchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export type CreateProductBody = z.infer<typeof createProductSchema>;
export type UpdateProductBody = z.infer<typeof updateProductSchema>;
export type UpdateProductStatusBody = z.infer<typeof updateProductStatusSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

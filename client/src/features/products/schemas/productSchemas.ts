import { z } from 'zod';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';

const nonNegativeRupeeSchema = z
  .string()
  .trim()
  .min(1, 'This field is required.')
  .refine((val) => parseRupeesToPaise(val) !== null, {
    message: 'Enter a valid non-negative amount (max 2 decimal places).',
  });

const nonNegativeIntSchema = z
  .string()
  .trim()
  .min(1, 'This field is required.')
  .refine((val) => /^\d+$/.test(val), {
    message: 'Enter a valid non-negative whole number.',
  });

const baseProductFields = {
  name: z.string().trim().min(2, 'Product name must be at least 2 characters.').max(120),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'SKU must be at least 2 characters.')
    .max(32, 'SKU must not exceed 32 characters.')
    .regex(/^[A-Z0-9._-]+$/, 'SKU can contain letters, numbers, dots, underscores, or hyphens.'),
  barcode: z.string().trim().max(40, 'Barcode is too long.').optional(),
  category: z.string().trim().min(1, 'Select a valid category.').max(60),
  categoryId: z.string().trim().optional(),
  description: z.string().trim().max(300, 'Description cannot exceed 300 characters.').optional(),
  purchasePrice: nonNegativeRupeeSchema,
  sellingPrice: nonNegativeRupeeSchema,
  taxRatePercent: z
    .string()
    .trim()
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0 && Number(val) <= 28, {
      message: 'GST percentage must be between 0 and 28.',
    }),
  unit: z.string().trim().min(1, 'Unit is required.').max(24),
  lowStockThreshold: nonNegativeIntSchema,
};

const refineSellingVsPurchase = <T extends { purchasePrice: string; sellingPrice: string }>(
  data: T,
  ctx: z.RefinementCtx,
) => {
  const purchase = parseRupeesToPaise(data.purchasePrice);
  const selling = parseRupeesToPaise(data.sellingPrice);
  if (purchase !== null && selling !== null && selling < purchase) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sellingPrice'],
      message: 'Selling price cannot be less than purchase price.',
    });
  }
};

export const addProductFormSchema = z
  .object({
    ...baseProductFields,
    openingStock: nonNegativeIntSchema,
  })
  .superRefine(refineSellingVsPurchase);

export const editProductFormSchema = z
  .object({
    ...baseProductFields,
  })
  .superRefine(refineSellingVsPurchase);

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Category name must be at least 2 characters.')
    .max(60, 'Category name cannot exceed 60 characters.'),
});

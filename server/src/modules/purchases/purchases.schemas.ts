import { z } from 'zod';
import { PURCHASE_PAYMENT_STATUSES, PURCHASE_STOCK_STATUSES } from '../../models/Purchase';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');

const dateKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const safeNonNegativeInt = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number.` })
    .int(`${label} must be a whole integer.`)
    .min(0, `${label} cannot be negative.`)
    .refine((val) => Number.isSafeInteger(val), `${label} must be a safe integer.`);

const safePositiveInt = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number.` })
    .int(`${label} must be a whole integer.`)
    .min(1, `${label} must be at least 1.`)
    .refine((val) => Number.isSafeInteger(val), `${label} must be a safe integer.`);

export const purchaseIdParamSchema = z.object({
  purchaseId: objectIdSchema,
});

export const listPurchasesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  fromDate: dateKeySchema.optional(),
  toDate: dateKeySchema.optional(),
  paymentStatus: z.enum(PURCHASE_PAYMENT_STATUSES).optional(),
  stockStatus: z.enum(PURCHASE_STOCK_STATUSES).optional(),
});

export const createPurchaseLineSchema = z.object({
  productId: objectIdSchema,
  quantityOrdered: safePositiveInt('Quantity ordered'),
  unitPurchasePricePaise: safeNonNegativeInt('Unit purchase price'),
});

export const createPurchaseSchema = z.object({
  supplierName: z.string().trim().min(2, 'Supplier name is required.').max(120),
  supplierPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s\-()]/g, '').replace(/^\+91/, ''))
    .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number.'),
  supplierEmail: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email address.'),
  supplierInvoiceRef: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v ? v : undefined)),
  purchaseDate: dateKeySchema,
  discountPaise: safeNonNegativeInt('Discount').default(0),
  amountPaidPaise: safeNonNegativeInt('Amount paid').default(0),
  initialStatus: z.enum(['DRAFT', 'PENDING']).default('PENDING'),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined)),
  items: z
    .array(createPurchaseLineSchema)
    .min(1, 'Purchase must include at least one product line.')
    .max(200),
});

export const receivePurchaseSchema = z.object({
  receivedDate: dateKeySchema,
  notes: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : undefined)),
  lines: z
    .array(
      z.object({
        productId: objectIdSchema,
        quantity: safePositiveInt('Received quantity'),
      }),
    )
    .min(1, 'Enter at least one product quantity to receive.')
    .max(200),
});

export type ListPurchasesQuery = z.infer<typeof listPurchasesQuerySchema>;
export type CreatePurchaseBody = z.infer<typeof createPurchaseSchema>;
export type ReceivePurchaseBody = z.infer<typeof receivePurchaseSchema>;

import { z } from 'zod';
import {
  INVOICE_PAYMENT_METHODS,
  INVOICE_PAYMENT_STATUSES,
  INVOICE_STATUSES,
} from '../../models/Invoice';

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

export const invoiceIdParamSchema = z.object({
  invoiceId: objectIdSchema,
});

export const INVOICE_SORT_FIELDS = ['invoiceDate', 'grandTotal', 'invoiceNumber'] as const;
export type InvoiceSortField = (typeof INVOICE_SORT_FIELDS)[number];

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  fromDate: dateKeySchema.optional(),
  toDate: dateKeySchema.optional(),
  paymentStatus: z.enum(INVOICE_PAYMENT_STATUSES).optional(),
  invoiceStatus: z.enum(INVOICE_STATUSES).optional(),
  paymentMethod: z.enum(INVOICE_PAYMENT_METHODS).optional(),
  customerId: objectIdSchema.optional(),
  beatId: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || val === 'UNASSIGNED' || /^[a-fA-F0-9]{24}$/.test(val),
      'Invalid beat filter.',
    ),
  sortBy: z.enum(INVOICE_SORT_FIELDS).default('invoiceDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const createInvoiceItemSchema = z.object({
  productId: objectIdSchema,
  quantity: safePositiveInt('Quantity'),
  overrideUnitPricePaise: safeNonNegativeInt('Override unit price').optional(),
});

export const initialPaymentSchema = z.object({
  amountPaise: safePositiveInt('Initial payment amount'),
  paymentMethod: z.enum(INVOICE_PAYMENT_METHODS),
  paymentDate: dateKeySchema,
  transactionReference: z
    .string()
    .trim()
    .max(80, 'Transaction reference cannot exceed 80 characters.')
    .optional(),
  notes: z.string().trim().max(300, 'Notes cannot exceed 300 characters.').optional(),
});

export const createInvoiceSchema = z.object({
  // null represents Walk-in Customer (no persistent customers row required).
  customerId: objectIdSchema.nullable().default(null),
  items: z
    .array(createInvoiceItemSchema)
    .min(1, 'Invoice must include at least one product.')
    .max(200, 'Invoice cannot exceed 200 line items.'),
  discountPaise: safeNonNegativeInt('Discount').default(0),
  paymentMethod: z.enum(INVOICE_PAYMENT_METHODS),
  initialPayment: initialPaymentSchema.optional(),
});

export const cancelInvoiceSchema = z.object({
  reason: z.string().trim().max(300, 'Cancel reason cannot exceed 300 characters.').optional(),
});

export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type InitialPaymentInput = z.infer<typeof initialPaymentSchema>;
export type CreateInvoiceBody = z.infer<typeof createInvoiceSchema>;
export type CancelInvoiceBody = z.infer<typeof cancelInvoiceSchema>;

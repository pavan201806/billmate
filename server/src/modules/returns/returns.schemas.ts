import { z } from 'zod';
import { INVOICE_PAYMENT_METHODS } from '../../models/Invoice';
import { REFUND_STATUSES, RETURN_CONDITIONS, RETURN_REASONS } from '../../models/SalesReturn';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');
const dateKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');
const safePositiveInt = (label: string) =>
  z
    .number()
    .int(`${label} must be a whole integer.`)
    .min(1, `${label} must be greater than zero.`)
    .refine((v) => Number.isSafeInteger(v), `${label} must be a safe integer.`);

export const returnIdParamSchema = z.object({ returnId: objectIdSchema });

export const listReturnsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  fromDate: dateKeySchema.optional(),
  toDate: dateKeySchema.optional(),
  refundStatus: z.enum(REFUND_STATUSES).optional(),
  invoiceId: objectIdSchema.optional(),
});

export const listRefundsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  invoiceId: objectIdSchema.optional(),
  returnId: objectIdSchema.optional(),
});

export const createReturnSchema = z.object({
  invoiceId: objectIdSchema,
  returnDate: dateKeySchema,
  reason: z.enum(RETURN_REASONS),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined)),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        returnQuantity: safePositiveInt('Return quantity'),
        condition: z.enum(RETURN_CONDITIONS),
        restock: z.boolean(),
      }),
    )
    .min(1, 'Select at least one item to return.')
    .max(200),
});

export const processRefundSchema = z.object({
  amountPaise: safePositiveInt('Refund amount'),
  refundMethod: z.enum(INVOICE_PAYMENT_METHODS),
  refundDate: dateKeySchema,
  transactionReference: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v ? v : undefined)),
  notes: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export type ListReturnsQuery = z.infer<typeof listReturnsQuerySchema>;
export type ListRefundsQuery = z.infer<typeof listRefundsQuerySchema>;
export type CreateReturnBody = z.infer<typeof createReturnSchema>;
export type ProcessRefundBody = z.infer<typeof processRefundSchema>;

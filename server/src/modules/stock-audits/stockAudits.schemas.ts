import { z } from 'zod';
import { STOCK_AUDIT_STATUSES } from '../../models/StockAudit';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');
const dateKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');
const nonNegIntOrNull = z
  .number()
  .int('Count must be a whole integer.')
  .min(0, 'Count cannot be negative.')
  .refine((v) => Number.isSafeInteger(v), 'Count must be a safe integer.')
  .nullable();

export const auditIdParamSchema = z.object({ auditId: objectIdSchema });

export const listAuditsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  fromDate: dateKeySchema.optional(),
  toDate: dateKeySchema.optional(),
  status: z.enum(STOCK_AUDIT_STATUSES).optional(),
});

export const listAdjustmentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  productId: objectIdSchema.optional(),
  auditId: objectIdSchema.optional(),
});

export const createAuditSchema = z.object({
  auditDate: dateKeySchema,
  title: z
    .string()
    .trim()
    .max(140)
    .optional()
    .transform((v) => (v ? v : undefined)),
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
        physicalQuantity: nonNegIntOrNull.default(null),
      }),
    )
    .min(1, 'Select at least one product for the audit.')
    .max(500),
});

export const updateAuditSchema = z.object({
  auditDate: dateKeySchema.optional(),
  title: z
    .string()
    .trim()
    .max(140)
    .optional()
    .transform((v) => (v ? v : undefined)),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined)),
  counts: z.record(objectIdSchema, nonNegIntOrNull).default({}),
});

export const refreshStaleSchema = z.object({
  productIds: z.array(objectIdSchema).optional(),
});

export const finalizeAuditSchema = z.object({
  adjustmentDate: dateKeySchema,
  reason: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export type ListAuditsQuery = z.infer<typeof listAuditsQuerySchema>;
export type ListAdjustmentsQuery = z.infer<typeof listAdjustmentsQuerySchema>;
export type CreateAuditBody = z.infer<typeof createAuditSchema>;
export type UpdateAuditBody = z.infer<typeof updateAuditSchema>;
export type RefreshStaleBody = z.infer<typeof refreshStaleSchema>;
export type FinalizeAuditBody = z.infer<typeof finalizeAuditSchema>;

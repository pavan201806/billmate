import { z } from 'zod';
import { INVOICE_PAYMENT_METHODS } from '../../models/Invoice';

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
    .number({ invalid_type_error: `${label} must be a number.` })
    .int(`${label} must be a whole integer.`)
    .min(1, `${label} must be greater than zero.`)
    .refine((val) => Number.isSafeInteger(val), `${label} must be a safe integer.`);

export const paymentIdParamSchema = z.object({
  paymentId: objectIdSchema,
});

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(80).optional(),
  fromDate: dateKeySchema.optional(),
  toDate: dateKeySchema.optional(),
  paymentMethod: z.enum(INVOICE_PAYMENT_METHODS).optional(),
  customerId: objectIdSchema.optional(),
  invoiceId: objectIdSchema.optional(),
  beatId: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || val === 'UNASSIGNED' || /^[a-fA-F0-9]{24}$/.test(val),
      'Invalid beat filter.',
    ),
});

export const paymentAllocationItemSchema = z.object({
  invoiceId: objectIdSchema,
  amountPaise: safePositiveInt('Allocation amount'),
});

export const createPaymentSchema = z
  .object({
    amountPaise: safePositiveInt('Payment amount'),
    paymentMethod: z.enum(INVOICE_PAYMENT_METHODS),
    paymentDate: dateKeySchema,
    transactionReference: z
      .string()
      .trim()
      .max(80, 'Transaction reference cannot exceed 80 characters.')
      .optional(),
    notes: z.string().trim().max(300, 'Notes cannot exceed 300 characters.').optional(),
    allocations: z
      .array(paymentAllocationItemSchema)
      .min(1, 'At least one invoice allocation is required.')
      .max(50, 'Cannot allocate to more than 50 invoices in one payment.'),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    let sum = 0;
    for (const alloc of data.allocations) {
      if (seen.has(alloc.invoiceId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['allocations'],
          message: 'Duplicate invoice IDs are not allowed in payment allocations.',
        });
        return;
      }
      seen.add(alloc.invoiceId);
      sum += alloc.amountPaise;
    }
    if (sum !== data.amountPaise) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allocations'],
        message: 'Sum of invoice allocations must equal the payment amount.',
      });
    }
  });

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type CreatePaymentBody = z.infer<typeof createPaymentSchema>;

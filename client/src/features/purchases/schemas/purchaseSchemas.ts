import { z } from 'zod';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const normalizeSupplierPhone = (phone: string): string => {
  const digits = phone.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91') && digits.length === 13) return digits.slice(3);
  if (digits.startsWith('91') && digits.length === 12) return digits.slice(2);
  return digits;
};

export const createPurchaseFormSchema = z.object({
  supplierName: z
    .string()
    .trim()
    .min(2, 'Supplier name must be at least 2 characters.')
    .max(100, 'Supplier name cannot exceed 100 characters.'),
  supplierPhone: z
    .string()
    .trim()
    .transform(normalizeSupplierPhone)
    .refine((val) => INDIAN_MOBILE_REGEX.test(val), 'Enter a valid 10-digit Indian mobile number.'),
  supplierEmail: z
    .string()
    .trim()
    .optional()
    .transform((val) => val || undefined)
    .refine((val) => !val || z.email().safeParse(val).success, 'Enter a valid email address.'),
  supplierInvoiceRef: z
    .string()
    .trim()
    .max(60, 'Supplier invoice reference cannot exceed 60 characters.')
    .optional()
    .transform((val) => val || undefined),
  purchaseDate: z
    .string()
    .trim()
    .regex(DATE_REGEX, 'Enter a valid purchase date.')
    .refine((val) => !Number.isNaN(new Date(`${val}T00:00:00`).getTime()), {
      message: 'Enter a valid calendar date.',
    }),
  discount: z
    .string()
    .trim()
    .refine((val) => {
      const paise = parseRupeesToPaise(val);
      return paise !== null && paise >= 0;
    }, 'Enter a valid non-negative discount (max 2 decimals).'),
  amountPaid: z
    .string()
    .trim()
    .refine((val) => {
      const paise = parseRupeesToPaise(val);
      return paise !== null && paise >= 0;
    }, 'Enter a valid non-negative amount paid (max 2 decimals).'),
  initialStatus: z.enum(['Draft', 'Pending']),
  notes: z
    .string()
    .trim()
    .max(300, 'Notes cannot exceed 300 characters.')
    .optional()
    .transform((val) => val || undefined),
});

export const receiveStockMetaSchema = z.object({
  receivedDate: z
    .string()
    .trim()
    .regex(DATE_REGEX, 'Enter a valid receiving date.')
    .refine((val) => !Number.isNaN(new Date(`${val}T00:00:00`).getTime()), {
      message: 'Enter a valid calendar date.',
    }),
  notes: z
    .string()
    .trim()
    .max(250, 'Notes cannot exceed 250 characters.')
    .optional()
    .transform((val) => val || undefined),
});

import { z } from 'zod';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';

const CUSTOMER_CODE_REGEX = /^[A-Z0-9_-]{3,24}$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const normalizeCustomerPhone = (raw: string): string =>
  raw.trim().replace(/[\s-]/g, '').replace(/^\+91/, '');

const baseCustomerFields = {
  name: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters.')
    .max(120, 'Customer name is too long.'),
  phone: z
    .string()
    .trim()
    .transform(normalizeCustomerPhone)
    .refine((val) => INDIAN_PHONE_REGEX.test(val), 'Enter a valid 10-digit Indian mobile number.'),
  email: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? val.toLowerCase() : undefined))
    .refine(
      (val) => !val || z.string().email().safeParse(val).success,
      'Enter a valid email address.',
    ),
  customerType: z.enum(['Wholesale', 'Retail'], {
    message: 'Select a valid customer type.',
  }),
  address: z
    .string()
    .trim()
    .max(250, 'Address cannot exceed 250 characters.')
    .optional()
    .transform((val) => val || undefined),
  gstin: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? val.toUpperCase() : undefined))
    .refine(
      (val) => !val || GSTIN_REGEX.test(val),
      'Enter a valid 15-character GSTIN (e.g., 29AABCR1234F1Z5).',
    ),
  creditLimit: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || parseRupeesToPaise(val) !== null,
      'Credit limit must be a non-negative amount (max 2 decimal places).',
    ),
};

export const customerFormSchema = z.object({
  customerCode: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? val.toUpperCase() : undefined))
    .refine(
      (val) => !val || CUSTOMER_CODE_REGEX.test(val),
      'Customer code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  ...baseCustomerFields,
  openingBalance: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || parseRupeesToPaise(val) !== null,
      'Opening balance must be a non-negative amount (max 2 decimal places).',
    ),
});

export const editCustomerFormSchema = z.object({
  customerCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      CUSTOMER_CODE_REGEX,
      'Customer code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  ...baseCustomerFields,
});

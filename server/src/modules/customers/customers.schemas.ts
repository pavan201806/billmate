import { z } from 'zod';
import { CUSTOMER_STATUSES, CUSTOMER_TYPES } from '../../models/Customer';

const CUSTOMER_CODE_REGEX = /^[A-Z0-9_-]{3,24}$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');

export const normalizeCustomerPhone = (raw: string): string =>
  raw.trim().replace(/[\s-]/g, '').replace(/^\+91/, '');

const safeNonNegativeInt = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number.` })
    .int(`${label} must be a whole integer.`)
    .min(0, `${label} cannot be negative.`)
    .refine((val) => Number.isSafeInteger(val), `${label} must be a safe integer.`);

const optionalEmailSchema = z
  .string()
  .trim()
  .max(160)
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toLowerCase() : undefined))
  .refine(
    (val) => !val || z.string().email().safeParse(val).success,
    'Enter a valid email address.',
  );

const optionalAddressSchema = z
  .string()
  .trim()
  .max(250, 'Address cannot exceed 250 characters.')
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const optionalGstinSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toUpperCase() : undefined))
  .refine(
    (val) => !val || GSTIN_REGEX.test(val),
    'Enter a valid 15-character GSTIN (e.g., 29AABCR1234F1Z5).',
  );

const optionalCustomerCodeSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toUpperCase() : undefined))
  .refine(
    (val) => !val || CUSTOMER_CODE_REGEX.test(val),
    'Customer code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
  );

export const customerIdParamSchema = z.object({
  customerId: objectIdSchema,
});

export const CUSTOMER_SORT_FIELDS = ['name', 'createdAt', 'creditLimit', 'openingBalance'] as const;
export type CustomerSortField = (typeof CUSTOMER_SORT_FIELDS)[number];

export const listCustomersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  customerType: z.enum(CUSTOMER_TYPES).optional(),
  beatId: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || val === 'UNASSIGNED' || /^[a-fA-F0-9]{24}$/.test(val),
      'Invalid beat filter.',
    ),
  balanceStatus: z.enum(['DUE', 'SETTLED']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).default('ACTIVE'),
  sortBy: z.enum(CUSTOMER_SORT_FIELDS).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

const optionalBeatIdSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  })
  .refine((val) => val === undefined || val === null || /^[a-fA-F0-9]{24}$/.test(val), {
    message: 'Invalid beat identifier.',
  });

const commonCustomerFields = {
  name: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters.')
    .max(120, 'Customer name cannot exceed 120 characters.'),
  phone: z
    .string()
    .trim()
    .transform(normalizeCustomerPhone)
    .refine((val) => INDIAN_PHONE_REGEX.test(val), 'Enter a valid 10-digit Indian mobile number.'),
  email: optionalEmailSchema,
  customerType: z.enum(CUSTOMER_TYPES),
  address: optionalAddressSchema,
  gstin: optionalGstinSchema,
  creditLimitPaise: safeNonNegativeInt('Credit limit').optional(),
  beatId: optionalBeatIdSchema,
};

export const createCustomerSchema = z.object({
  // Optional: when omitted, server allocates the next business-scoped CUST-XXXX code via Counter.
  customerCode: optionalCustomerCodeSchema,
  ...commonCustomerFields,
  openingBalancePaise: safeNonNegativeInt('Opening balance').default(0),
});

export const updateCustomerSchema = z.object({
  customerCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      CUSTOMER_CODE_REGEX,
      'Customer code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  ...commonCustomerFields,
});

export const updateCustomerStatusSchema = z.object({
  status: z.enum(CUSTOMER_STATUSES),
});

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
export type CreateCustomerBody = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerBody = z.infer<typeof updateCustomerSchema>;
export type UpdateCustomerStatusBody = z.infer<typeof updateCustomerStatusSchema>;

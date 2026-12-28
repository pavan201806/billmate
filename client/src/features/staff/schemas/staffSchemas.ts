import { z } from 'zod';

const USERNAME_REGEX = /^[a-z0-9._-]+$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const normalizeStaffUsername = (username: string): string => username.trim().toLowerCase();

export const normalizeStaffPhone = (phone: string): string => {
  const digits = phone.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91') && digits.length === 13) return digits.slice(3);
  if (digits.startsWith('91') && digits.length === 12) return digits.slice(2);
  return digits;
};

/**
 * Zod schema for mock Add / Edit Staff forms.
 * Intentionally excludes passwords — credential provisioning belongs to backend APIs.
 */
export const staffFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(80, 'Full name cannot exceed 80 characters.'),
  username: z
    .string()
    .trim()
    .transform(normalizeStaffUsername)
    .refine((val) => val.length >= 3, 'Username must be at least 3 characters.')
    .refine((val) => val.length <= 40, 'Username cannot exceed 40 characters.')
    .refine(
      (val) => USERNAME_REGEX.test(val),
      'Username may only contain lowercase letters, numbers, dots, underscores, and hyphens.',
    ),
  email: z
    .string()
    .trim()
    .optional()
    .transform((val) => val || undefined)
    .refine((val) => !val || z.email().safeParse(val).success, 'Enter a valid email address.'),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? normalizeStaffPhone(val) : undefined))
    .refine(
      (val) => !val || INDIAN_MOBILE_REGEX.test(val),
      'Enter a valid 10-digit Indian mobile number.',
    ),
  role: z.enum(['OWNER', 'BILLING', 'INVENTORY'], {
    message: 'Please select a valid staff role.',
  }),
  status: z
    .enum(['Active', 'Inactive'], {
      message: 'Please select a valid account status.',
    })
    .default('Active'),
});

export type StaffFormValues = z.infer<typeof staffFormSchema>;

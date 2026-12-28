import { z } from 'zod';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;
const BUSINESS_CODE_REGEX = /^[A-Z0-9_-]{3,20}$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

export const objectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, 'Invalid identifier format.');

export const normalizedUsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    USERNAME_REGEX,
    'Username must be 3-32 characters and contain only letters, numbers, dots, underscores, or hyphens.',
  );

export const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address.')
  .max(120, 'Email address is too long.');

export const businessCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    BUSINESS_CODE_REGEX,
    'Business code must be 3-20 uppercase alphanumeric characters, underscores, or hyphens.',
  );

export const phoneSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/[\s-]/g, '').replace(/^\+91/, ''))
  .refine((val) => INDIAN_PHONE_REGEX.test(val), 'Enter a valid 10-digit Indian mobile number.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[A-Za-z]/.test(val), 'Password must contain at least one letter.')
  .refine((val) => /\d/.test(val), 'Password must contain at least one number.');

export const resetTokenSchema = z
  .string()
  .trim()
  .min(32, 'Invalid or incomplete reset token.')
  .max(256, 'Invalid reset token.');

export const seedProvisionSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required.').max(120),
  businessCode: businessCodeSchema,
  ownerName: z.string().trim().min(2, 'Owner full name is required.').max(100),
  ownerUsername: normalizedUsernameSchema,
  ownerEmail: normalizedEmailSchema.optional(),
  ownerPhone: phoneSchema,
  ownerPassword: passwordSchema,
});

export type SeedProvisionInput = z.infer<typeof seedProvisionSchema>;

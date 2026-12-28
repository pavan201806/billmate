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

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
  businessCode: businessCodeSchema.optional(),
  rememberTerminal: z.boolean().optional().default(false),
  counterLabel: z.string().trim().max(40).optional(),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required.').max(120),
  businessCode: businessCodeSchema.optional(),
});

export const resetPasswordSchema = z
  .object({
    token: resetTokenSchema,
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current password.',
  });

export const sessionIdParamSchema = z.object({
  sessionId: objectIdSchema,
});

export const seedProvisionSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required.').max(120),
  businessCode: businessCodeSchema,
  ownerName: z.string().trim().min(2, 'Owner full name is required.').max(100),
  ownerUsername: normalizedUsernameSchema,
  ownerEmail: normalizedEmailSchema.optional(),
  ownerPhone: phoneSchema,
  ownerPassword: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type SeedProvisionInput = z.infer<typeof seedProvisionSchema>;

import { z } from 'zod';

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[A-Za-z]/.test(val), 'Password must contain at least one letter.')
  .refine((val) => /\d/.test(val), 'Password must contain at least one number.');

export const loginFormSchema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your username or email.').max(120),
  password: z.string().min(1, 'Please enter your password.').max(128),
  businessCode: z.string().trim().max(20).optional(),
  rememberTerminal: z.boolean().default(false),
});

export const forgotPasswordFormSchema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your staff username or email.').max(120),
  businessCode: z.string().trim().max(20).optional(),
});

export const resetPasswordFormSchema = z
  .object({
    token: z.string().trim().min(32, 'Reset token is missing or invalid.').max(256),
    newPassword: passwordPolicy,
    confirmPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match. Please re-enter both fields.',
  });

export const changePasswordFormSchema = z
  .object({
    currentPassword: z.string().min(1, 'Please enter your current password.').max(128),
    newPassword: passwordPolicy,
    confirmPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match. Please re-enter both fields.',
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'New password must be different from your current password.',
  });

import { z } from 'zod';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const REFERENCE_REGEX = /^[A-Za-z0-9._/\-\s]{2,64}$/;

export const RETURN_REASONS = [
  'Defective / Damaged',
  'Wrong Item Delivered',
  'Quality Issue',
  'Customer Changed Mind',
  'Expired / Near Expiry',
  'Other',
] as const;

export const RETURN_CONDITIONS = ['Good / Sealed', 'Opened', 'Damaged'] as const;

export const createReturnMetaSchema = z.object({
  returnDate: z
    .string()
    .trim()
    .regex(DATE_REGEX, 'Enter a valid return date.')
    .refine((val) => !Number.isNaN(new Date(`${val}T00:00:00`).getTime()), {
      message: 'Enter a valid calendar date.',
    }),
  reason: z.enum(RETURN_REASONS, { message: 'Select a valid return reason.' }),
  notes: z
    .string()
    .trim()
    .max(300, 'Notes cannot exceed 300 characters.')
    .optional()
    .transform((val) => val || undefined),
});

export const createProcessRefundSchema = (maxRefundPaise: number) =>
  z.object({
    amount: z
      .string()
      .trim()
      .min(1, 'Refund amount is required.')
      .refine((val) => {
        const paise = parseRupeesToPaise(val);
        return paise !== null && paise > 0;
      }, 'Enter a valid refund amount greater than ₹0 (max 2 decimals).')
      .refine((val) => {
        const paise = parseRupeesToPaise(val);
        return paise !== null && paise <= maxRefundPaise;
      }, 'Refund amount cannot exceed the eligible refundable balance.'),
    refundMethod: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer'], {
      message: 'Select a refund method.',
    }),
    refundDate: z
      .string()
      .trim()
      .regex(DATE_REGEX, 'Enter a valid refund date.')
      .refine((val) => !Number.isNaN(new Date(`${val}T00:00:00`).getTime()), {
        message: 'Enter a valid calendar date.',
      }),
    transactionReference: z
      .string()
      .trim()
      .optional()
      .transform((val) => val || undefined)
      .refine(
        (val) => !val || REFERENCE_REGEX.test(val),
        'Reference must be 2–64 valid characters.',
      ),
    notes: z
      .string()
      .trim()
      .max(250, 'Notes cannot exceed 250 characters.')
      .optional()
      .transform((val) => val || undefined),
  });

import { z } from 'zod';
import { parseRupeesToPaise } from '../../billing/utils/billingCalculations';

const REFERENCE_REGEX = /^[A-Za-z0-9._/\-\s]{2,64}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const createRecordPaymentFormSchema = (maxOutstandingPaise: number) =>
  z.object({
    amount: z
      .string()
      .trim()
      .min(1, 'Payment amount is required.')
      .refine((val) => {
        const paise = parseRupeesToPaise(val);
        return paise !== null && paise > 0;
      }, 'Enter a valid payment amount greater than ₹0 (max 2 decimal places).')
      .refine((val) => {
        const paise = parseRupeesToPaise(val);
        return paise !== null && paise <= maxOutstandingPaise;
      }, 'Payment amount cannot exceed the current outstanding balance.'),
    paymentMethod: z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer'], {
      message: 'Please select a payment method.',
    }),
    paymentDate: z
      .string()
      .trim()
      .regex(DATE_REGEX, 'Enter a valid payment date.')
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
        'Reference number must be 2–64 valid characters.',
      ),
    notes: z
      .string()
      .trim()
      .max(250, 'Notes cannot exceed 250 characters.')
      .optional()
      .transform((val) => val || undefined),
  });

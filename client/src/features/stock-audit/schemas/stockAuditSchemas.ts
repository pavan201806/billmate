import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const auditMetaSchema = z.object({
  auditDate: z
    .string()
    .trim()
    .regex(DATE_REGEX, 'Enter a valid audit date.')
    .refine((val) => !Number.isNaN(new Date(`${val}T00:00:00`).getTime()), {
      message: 'Enter a valid calendar date.',
    }),
  title: z
    .string()
    .trim()
    .max(80, 'Title cannot exceed 80 characters.')
    .optional()
    .transform((val) => val || undefined),
  notes: z
    .string()
    .trim()
    .max(300, 'Notes cannot exceed 300 characters.')
    .optional()
    .transform((val) => val || undefined),
});

export const parsePhysicalCountInput = (raw: string): number | null | 'invalid' => {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < 0) return 'invalid';
  return num;
};

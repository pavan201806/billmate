import { z } from 'zod';

const BEAT_CODE_REGEX = /^[A-Z0-9_-]{3,24}$/;

const baseBeatFields = {
  name: z
    .string()
    .trim()
    .min(2, 'Beat name must be at least 2 characters.')
    .max(120, 'Beat name cannot exceed 120 characters.'),
  area: z
    .string()
    .trim()
    .max(160, 'Area / Location cannot exceed 160 characters.')
    .optional()
    .transform((val) => val || undefined),
  description: z
    .string()
    .trim()
    .max(300, 'Description cannot exceed 300 characters.')
    .optional()
    .transform((val) => val || undefined),
  assignedSalespersonId: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
};

export const createBeatFormSchema = z.object({
  beatCode: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? val.toUpperCase() : undefined))
    .refine(
      (val) => !val || BEAT_CODE_REGEX.test(val),
      'Beat code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  ...baseBeatFields,
});

export const editBeatFormSchema = z.object({
  beatCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      BEAT_CODE_REGEX,
      'Beat code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  ...baseBeatFields,
});

import { z } from 'zod';
import { BEAT_STATUSES } from '../../models/Beat';

const BEAT_CODE_REGEX = /^[A-Z0-9_-]{3,24}$/;

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');

const optionalBeatCodeSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toUpperCase() : undefined))
  .refine(
    (val) => !val || BEAT_CODE_REGEX.test(val),
    'Beat code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
  );

const optionalAreaSchema = z
  .string()
  .trim()
  .max(160, 'Area / Location cannot exceed 160 characters.')
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const optionalDescriptionSchema = z
  .string()
  .trim()
  .max(300, 'Description cannot exceed 300 characters.')
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const optionalSalespersonIdSchema = z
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
    message: 'Invalid salesperson identifier.',
  });

export const beatIdParamSchema = z.object({
  beatId: objectIdSchema,
});

export const BEAT_SORT_FIELDS = ['name', 'beatCode', 'createdAt', 'customerCount'] as const;
export type BeatSortField = (typeof BEAT_SORT_FIELDS)[number];

export const listBeatsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(80).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).default('ALL'),
  assignedSalespersonId: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || val === 'UNASSIGNED' || /^[a-fA-F0-9]{24}$/.test(val),
      'Invalid salesperson filter.',
    ),
  sortBy: z.enum(BEAT_SORT_FIELDS).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const beatOptionsQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createBeatSchema = z.object({
  // Optional: when omitted, server allocates the next business-scoped BEAT-XXXX code via Counter.
  beatCode: optionalBeatCodeSchema,
  name: z
    .string()
    .trim()
    .min(2, 'Beat name must be at least 2 characters.')
    .max(120, 'Beat name cannot exceed 120 characters.'),
  area: optionalAreaSchema,
  description: optionalDescriptionSchema,
  assignedSalespersonId: optionalSalespersonIdSchema,
  status: z.enum(BEAT_STATUSES).default('ACTIVE'),
});

export const updateBeatSchema = z.object({
  beatCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      BEAT_CODE_REGEX,
      'Beat code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
    ),
  name: z
    .string()
    .trim()
    .min(2, 'Beat name must be at least 2 characters.')
    .max(120, 'Beat name cannot exceed 120 characters.'),
  area: optionalAreaSchema,
  description: optionalDescriptionSchema,
  assignedSalespersonId: optionalSalespersonIdSchema,
});

export const updateBeatStatusSchema = z.object({
  status: z.enum(BEAT_STATUSES),
});

export type ListBeatsQuery = z.infer<typeof listBeatsQuerySchema>;
export type BeatOptionsQuery = z.infer<typeof beatOptionsQuerySchema>;
export type CreateBeatBody = z.infer<typeof createBeatSchema>;
export type UpdateBeatBody = z.infer<typeof updateBeatSchema>;
export type UpdateBeatStatusBody = z.infer<typeof updateBeatStatusSchema>;

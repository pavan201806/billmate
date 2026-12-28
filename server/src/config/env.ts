import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const mongoUriSchema = z
  .string()
  .trim()
  .refine(
    (val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
    'MONGODB_URI must start with mongodb:// or mongodb+srv://',
  );

const booleanEnvSchema = z.enum(['true', 'false']).transform((val) => val === 'true');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
    ALLOWED_ORIGINS: z.string().min(1).optional(),
    MONGODB_URI: mongoUriSchema.optional(),
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
      .optional(),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
    JWT_ISSUER: z.string().min(1).default('billmate-api'),
    JWT_AUDIENCE: z.string().min(1).default('billmate-client'),
    SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    REMEMBER_TERMINAL_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    SESSION_ABSOLUTE_MAX_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    RESET_TOKEN_EXPIRY_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
    REFRESH_COOKIE_NAME: z.string().min(1).default('bm_rt'),
    CSRF_COOKIE_NAME: z.string().min(1).default('bm_csrf'),
    COOKIE_SECURE: booleanEnvSchema.optional(),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_DOMAIN: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.MONGODB_URI) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI is required in production',
        });
      }
      if (!data.JWT_ACCESS_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET is required in production',
        });
      }
    }
    if (data.COOKIE_SAME_SITE === 'none' && data.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none"',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env: EnvConfig = parsed.data;

export const getAllowedOrigins = (): string[] => {
  const raw = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',') : [env.CLIENT_ORIGIN];
  const normalized = raw
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter((origin) => origin.length > 0);
  return Array.from(new Set(normalized));
};

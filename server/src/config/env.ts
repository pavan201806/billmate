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

const SAFE_TRUST_PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);

const isValidTrustProxyValue = (val: string): boolean => {
  if (val === 'false') return true;
  if (val === 'true') return false;
  if (/^\d+$/.test(val)) {
    const hops = Number(val);
    return Number.isInteger(hops) && hops >= 0 && hops <= 5;
  }
  const parts = val
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  return parts.length > 0 && parts.every((p) => SAFE_TRUST_PROXY_KEYWORDS.has(p));
};

const trustProxySchema = z
  .string()
  .trim()
  .default('false')
  .refine(
    isValidTrustProxyValue,
    'TRUST_PROXY must be false, an explicit hop count (0-5), or comma-separated loopback/linklocal/uniquelocal. "true" is forbidden to prevent X-Forwarded-For IP spoofing.',
  );

export const parseTrustProxySetting = (raw: string): false | number | string => {
  const normalized = raw.trim();
  if (!isValidTrustProxyValue(normalized)) {
    throw new Error(
      'Invalid TRUST_PROXY setting. Use false, an explicit hop count (0-5), or comma-separated loopback/linklocal/uniquelocal. "true" is forbidden.',
    );
  }
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) {
    const hops = Number(normalized);
    return hops === 0 ? false : hops;
  }
  return normalized
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .join(',');
};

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
    TRUST_PROXY: trustProxySchema,
    IDEMPOTENCY_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    MAIL_PROVIDER: z.enum(['console', 'resend']).optional(),
    RESEND_API_KEY: z.string().trim().min(1).optional(),
    MAIL_FROM: z.string().trim().min(3).optional(),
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

/**
 * Normalizes an HTTP origin (or Referer URL) to lowercase `scheme://host[:port]`.
 * Returns `null` for missing, `"null"`, or malformed values.
 */
export const normalizeOrigin = (value: string | undefined | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
};

export const getAllowedOrigins = (): string[] => {
  const raw = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',') : [env.CLIENT_ORIGIN];
  const normalized = raw
    .map((origin) => normalizeOrigin(origin))
    .filter((origin): origin is string => origin !== null);
  return Array.from(new Set(normalized));
};

import mongoose, { type ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { COUNTER_KEYS, Counter, type CounterKey } from '../models/Counter';
import { AppError } from '../utils/AppError';

const PERIOD_REGEX = /^(GLOBAL|\d{4}|\d{6})$/;
const PREFIX_REGEX = /^[A-Z0-9]{2,8}$/;

export const counterKeySchema = z.enum(COUNTER_KEYS);
export const counterPeriodSchema = z.string().trim().regex(PERIOD_REGEX, 'Invalid counter period.');

export interface NextSequenceOptions {
  period?: string;
  session?: ClientSession;
}

export interface SequenceResult {
  key: CounterKey;
  period: string;
  seq: number;
}

export interface CounterStore {
  incrementAtomic(
    businessId: string,
    key: CounterKey,
    period: string,
    session?: ClientSession,
  ): Promise<number>;
}

const assertValidBusinessId = (businessId: string): Types.ObjectId => {
  if (!mongoose.isValidObjectId(businessId)) {
    throw AppError.badRequest('INVALID_BUSINESS_ID', 'Invalid business identifier.');
  }
  return new Types.ObjectId(businessId);
};

export const mongooseCounterStore: CounterStore = {
  async incrementAtomic(businessId, key, period, session) {
    const bid = assertValidBusinessId(businessId);
    const doc = await Counter.findOneAndUpdate(
      { businessId: bid, key, period },
      { $inc: { seq: 1 } },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
        ...(session ? { session } : {}),
      },
    );

    if (!doc || !Number.isSafeInteger(doc.seq) || doc.seq <= 0) {
      throw AppError.internal('Failed to allocate next sequence number.');
    }

    return doc.seq;
  },
};

export const formatDocumentReference = (
  prefix: string,
  period: string,
  seq: number,
  padWidth = 4,
): string => {
  const normalizedPrefix = prefix.trim().toUpperCase();
  if (!PREFIX_REGEX.test(normalizedPrefix)) {
    throw AppError.badRequest('INVALID_REF_PREFIX', 'Invalid document reference prefix.');
  }
  if (!PERIOD_REGEX.test(period)) {
    throw AppError.badRequest('INVALID_REF_PERIOD', 'Invalid document reference period.');
  }
  if (!Number.isSafeInteger(seq) || seq <= 0) {
    throw AppError.badRequest('INVALID_SEQUENCE', 'Sequence number must be a positive integer.');
  }
  const padded = String(seq).padStart(Math.max(1, Math.min(padWidth, 12)), '0');
  return period === 'GLOBAL'
    ? `${normalizedPrefix}-${padded}`
    : `${normalizedPrefix}-${period}-${padded}`;
};

const DEFAULT_MAX_DUPLICATE_KEY_RETRIES = 5;

const isBareDuplicateKeyError = (err: unknown): boolean => {
  if (typeof err !== 'object' || err === null) return false;
  const candidate = err as {
    code?: unknown;
    errorLabels?: unknown;
    hasErrorLabel?: (label: string) => boolean;
  };
  if (candidate.code !== 11000) return false;
  // Never swallow transaction-level retryable errors — those must be retried by session.withTransaction.
  if (typeof candidate.hasErrorLabel === 'function') {
    if (
      candidate.hasErrorLabel('TransientTransactionError') ||
      candidate.hasErrorLabel('UnknownTransactionCommitResult')
    ) {
      return false;
    }
  }
  if (Array.isArray(candidate.errorLabels)) {
    if (
      candidate.errorLabels.includes('TransientTransactionError') ||
      candidate.errorLabels.includes('UnknownTransactionCommitResult')
    ) {
      return false;
    }
  }
  return true;
};

export interface CounterServiceOptions {
  /**
   * Maximum retries on first-time upsert duplicate-key (E11000) races.
   * Defaults to 5 (total attempts = 1 + maxDuplicateKeyRetries).
   */
  maxDuplicateKeyRetries?: number;
}

export interface CounterService {
  nextSequence(
    businessId: string,
    key: CounterKey,
    options?: NextSequenceOptions,
  ): Promise<SequenceResult>;
}

export const createCounterService = (
  store: CounterStore = mongooseCounterStore,
  serviceOptions: CounterServiceOptions = {},
): CounterService => {
  const maxRetries = Math.max(
    0,
    Math.min(serviceOptions.maxDuplicateKeyRetries ?? DEFAULT_MAX_DUPLICATE_KEY_RETRIES, 10),
  );

  return {
    async nextSequence(businessId, key, options = {}) {
      assertValidBusinessId(businessId);

      // Reject unsafe or arbitrary client-controlled counter names.
      const parsedKey = counterKeySchema.safeParse(key);
      if (!parsedKey.success) {
        throw AppError.badRequest('INVALID_COUNTER_KEY', 'Unsupported counter key.');
      }

      const rawPeriod = options.period ?? 'GLOBAL';
      const parsedPeriod = counterPeriodSchema.safeParse(rawPeriod);
      if (!parsedPeriod.success) {
        throw AppError.badRequest(
          'INVALID_COUNTER_PERIOD',
          'Counter period must be GLOBAL, YYYY/FY (4 digits), or YYYYMM (6 digits).',
        );
      }

      // Inside a transaction session, NEVER retry a single operation locally after an error:
      // MongoDB may have aborted the transaction server-side. Propagate directly so the outer
      // transaction boundary (`runInTransaction` / `session.withTransaction`) can abort or retry
      // the complete transaction safely.
      if (options.session) {
        const seq = await store.incrementAtomic(
          businessId,
          parsedKey.data,
          parsedPeriod.data,
          options.session,
        );
        return {
          key: parsedKey.data,
          period: parsedPeriod.data,
          seq,
        };
      }

      // Non-transactional single-document upsert: safely retry bare E11000 races caused by
      // simultaneous first-time increments for the same { businessId, key, period }.
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          const seq = await store.incrementAtomic(businessId, parsedKey.data, parsedPeriod.data);

          return {
            key: parsedKey.data,
            period: parsedPeriod.data,
            seq,
          };
        } catch (err) {
          if (!isBareDuplicateKeyError(err)) {
            throw err;
          }
          if (attempt === maxRetries) {
            throw AppError.conflict(
              'COUNTER_ALLOCATION_CONFLICT',
              'Could not allocate a unique sequence number due to concurrent updates. Please retry.',
            );
          }
        }
      }

      throw AppError.internal('Counter allocation exited unexpectedly.');
    },
  };
};

export const counterService = createCounterService();

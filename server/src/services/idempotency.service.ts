import crypto from 'node:crypto';
import mongoose, { type ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import { runInTransaction, type RunInTransactionOptions } from '../database/transaction';
import { IdempotencyKey, type IdempotencyStatus } from '../models/IdempotencyKey';
import { AppError } from '../utils/AppError';
import { safeCompareHashes } from '../utils/token';

export const IDEMPOTENCY_HEADER_NAME = 'idempotency-key';

const KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;
const SENSITIVE_KEY_REGEX =
  /password|passwd|token|secret|cookie|authorization|api[-_]?key|private[-_]?key|credential|hash|cvv|pin|otp|ssn|csrf/i;
const DEFAULT_PROCESSING_LEASE_MS = 120_000;

const generateLockToken = (): string => crypto.randomBytes(16).toString('hex');

export const idempotencyKeyValueSchema = z
  .string()
  .trim()
  .regex(
    KEY_REGEX,
    'Idempotency-Key must be 8–128 characters using letters, numbers, dots, underscores, colons, or hyphens.',
  );

export const operationNameSchema = z.string().trim().min(1).max(80);

export interface IdempotencyRecord {
  id: string;
  businessId: string;
  staffUserId: string;
  key: string;
  operation: string;
  requestHash: string;
  status: IdempotencyStatus;
  responseStatusCode: number | null;
  responseBody: Record<string, unknown> | null;
  lockToken: string | null;
  lockedAt: Date;
  expiresAt: Date;
}

export interface IdempotencyReclaimCondition {
  expectedStatus: IdempotencyStatus;
  expectedLockToken: string | null;
  expectedExpiresAtOrBefore?: Date;
  expectedLockedAtOrBefore?: Date;
}

export interface IdempotencyRepository {
  findByBusinessAndKey(
    businessId: string,
    key: string,
    session?: ClientSession,
  ): Promise<IdempotencyRecord | null>;
  insertProcessing(
    data: {
      businessId: string;
      staffUserId: string;
      key: string;
      operation: string;
      requestHash: string;
      lockToken: string;
      lockedAt: Date;
      expiresAt: Date;
    },
    session?: ClientSession,
  ): Promise<{ created: boolean; record?: IdempotencyRecord }>;
  reclaimRecord(
    businessId: string,
    key: string,
    condition: IdempotencyReclaimCondition,
    data: {
      staffUserId: string;
      operation: string;
      requestHash: string;
      lockToken: string;
      lockedAt: Date;
      expiresAt: Date;
    },
    session?: ClientSession,
  ): Promise<IdempotencyRecord | null>;
  markCompleted(
    businessId: string,
    key: string,
    responseStatusCode: number,
    responseBody: Record<string, unknown> | null,
    lockToken?: string,
    session?: ClientSession,
  ): Promise<boolean>;
  markFailed(
    businessId: string,
    key: string,
    lockToken?: string,
    session?: ClientSession,
  ): Promise<boolean>;
  /**
   * Atomically verifies active PROCESSING ownership by `lockToken` and refreshes `lockedAt`.
   * When called with a MongoDB transaction `session`, this acquires a write lock on the
   * idempotency document for the lifetime of the transaction so concurrent reclaimers hit
   * a write conflict instead of stealing ownership during commit.
   */
  verifyAndExtendLock(
    businessId: string,
    key: string,
    lockToken: string,
    now: Date,
    session?: ClientSession,
  ): Promise<boolean>;
}

/**
 * Recursively strips sensitive keys so secrets never land in idempotency records.
 * Handles Dates, ObjectIds, and guards against circular references.
 */
export const sanitizeIdempotencyValue = (
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown => {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (typeof value !== 'object') return value;

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeIdempotencyValue(item, seen));
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(k)) {
        continue;
      }
      clean[k] = sanitizeIdempotencyValue(v, seen);
    }
    return clean;
  } finally {
    seen.delete(value);
  }
};

const canonicalize = (value: unknown, seen: WeakSet<object> = new WeakSet()): unknown => {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Types.ObjectId) return value.toHexString();

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  try {
    if (Array.isArray(value)) return value.map((item) => canonicalize(item, seen));

    const sorted: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [k, v] of entries) {
      if (v === undefined) continue;
      sorted[k] = canonicalize(v, seen);
    }
    return sorted;
  } finally {
    seen.delete(value);
  }
};

/**
 * Computes a deterministic SHA-256 fingerprint for an operation and payload.
 * Never persists raw payloads in MongoDB; authentication endpoints carrying credentials
 * must not use idempotency keys.
 */
export const computeRequestFingerprint = (operation: string, payload: unknown): string => {
  const canonical = JSON.stringify({
    operation: operation.trim(),
    payload: canonicalize(payload ?? null),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
};

const isDuplicateKeyError = (err: unknown): boolean => {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  );
};

const mapRecord = (doc: {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  staffUserId: Types.ObjectId;
  key: string;
  operation: string;
  requestHash: string;
  status: IdempotencyStatus;
  responseStatusCode: number | null;
  responseBody: Record<string, unknown> | null;
  lockToken?: string | null;
  lockedAt: Date;
  expiresAt: Date;
}): IdempotencyRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  staffUserId: doc.staffUserId.toString(),
  key: doc.key,
  operation: doc.operation,
  requestHash: doc.requestHash,
  status: doc.status,
  responseStatusCode: doc.responseStatusCode,
  responseBody: doc.responseBody,
  lockToken: doc.lockToken ?? null,
  lockedAt: doc.lockedAt,
  expiresAt: doc.expiresAt,
});

export const mongooseIdempotencyRepository: IdempotencyRepository = {
  async findByBusinessAndKey(businessId, key, session) {
    if (!mongoose.isValidObjectId(businessId)) return null;
    const query = IdempotencyKey.findOne({ businessId: new Types.ObjectId(businessId), key });
    if (session) query.session(session);
    const doc = await query;
    return doc ? mapRecord(doc) : null;
  },

  async insertProcessing(data, session) {
    try {
      const [doc] = await IdempotencyKey.create(
        [
          {
            businessId: new Types.ObjectId(data.businessId),
            staffUserId: new Types.ObjectId(data.staffUserId),
            key: data.key,
            operation: data.operation,
            requestHash: data.requestHash,
            status: 'PROCESSING',
            lockToken: data.lockToken,
            lockedAt: data.lockedAt,
            expiresAt: data.expiresAt,
          },
        ],
        session ? { session } : undefined,
      );
      return { created: true, record: mapRecord(doc) };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return { created: false };
      }
      throw err;
    }
  },

  async reclaimRecord(businessId, key, condition, data, session) {
    const filter: Record<string, unknown> = {
      businessId: new Types.ObjectId(businessId),
      key,
      status: condition.expectedStatus,
      lockToken: condition.expectedLockToken,
    };
    if (condition.expectedExpiresAtOrBefore) {
      filter.expiresAt = { $lte: condition.expectedExpiresAtOrBefore };
    }
    if (condition.expectedLockedAtOrBefore) {
      filter.lockedAt = { $lte: condition.expectedLockedAtOrBefore };
    }

    const doc = await IdempotencyKey.findOneAndUpdate(
      filter,
      {
        $set: {
          staffUserId: new Types.ObjectId(data.staffUserId),
          operation: data.operation,
          requestHash: data.requestHash,
          status: 'PROCESSING',
          responseStatusCode: null,
          responseBody: null,
          lockToken: data.lockToken,
          lockedAt: data.lockedAt,
          expiresAt: data.expiresAt,
        },
      },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapRecord(doc) : null;
  },

  async markCompleted(businessId, key, responseStatusCode, responseBody, lockToken, session) {
    const filter: Record<string, unknown> = {
      businessId: new Types.ObjectId(businessId),
      key,
      status: 'PROCESSING',
    };
    if (lockToken !== undefined) {
      filter.lockToken = lockToken;
    }
    const result = await IdempotencyKey.updateOne(
      filter,
      {
        $set: {
          status: 'COMPLETED',
          responseStatusCode,
          responseBody,
          lockToken: null,
        },
      },
      session ? { session } : undefined,
    );
    return result.matchedCount > 0;
  },

  async markFailed(businessId, key, lockToken, session) {
    const filter: Record<string, unknown> = {
      businessId: new Types.ObjectId(businessId),
      key,
      status: 'PROCESSING',
    };
    if (lockToken !== undefined) {
      filter.lockToken = lockToken;
    }
    const result = await IdempotencyKey.updateOne(
      filter,
      {
        $set: {
          status: 'FAILED',
          lockToken: null,
        },
      },
      session ? { session } : undefined,
    );
    return result.matchedCount > 0;
  },

  async verifyAndExtendLock(businessId, key, lockToken, now, session) {
    const doc = await IdempotencyKey.findOneAndUpdate(
      {
        businessId: new Types.ObjectId(businessId),
        key,
        status: 'PROCESSING',
        lockToken,
      },
      { $set: { lockedAt: now } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc !== null;
  },
};

export interface IdempotencyBeginInput {
  businessId: string;
  staffUserId: string;
  key: string;
  operation: string;
  payload: unknown;
  session?: ClientSession;
}

export type IdempotencyBeginResult =
  | { state: 'ACQUIRED'; requestHash: string; lockToken: string; key: string }
  | {
      state: 'REPLAY';
      statusCode: number;
      body: Record<string, unknown> | null;
    };

export interface IdempotencyServiceOptions {
  ttlHours?: number;
  /**
   * Lease duration for an active PROCESSING record before it is considered stale (crashed worker)
   * and eligible for safe atomic reclamation. Defaults to 120,000 ms (2 minutes).
   */
  processingLeaseMs?: number;
  now?: () => Date;
  /**
   * Injectable transaction runner used by `executeInTransaction`. Defaults to `runInTransaction`.
   */
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

export interface IdempotencyService {
  begin(input: IdempotencyBeginInput): Promise<IdempotencyBeginResult>;
  assertLockOwnership(
    businessId: string,
    key: string,
    lockToken: string,
    session?: ClientSession,
  ): Promise<void>;
  complete(
    businessId: string,
    key: string,
    statusCode: number,
    body: Record<string, unknown> | null,
    session?: ClientSession,
    lockToken?: string,
  ): Promise<boolean>;
  fail(
    businessId: string,
    key: string,
    session?: ClientSession,
    lockToken?: string,
  ): Promise<boolean>;
  /**
   * Non-transactional convenience wrapper.
   *
   * LIMITATION: A fencing token on `complete()`/`fail()` alone cannot roll back un-transacted
   * business writes or external side effects performed by a stalled worker whose lease expired.
   * Mutating business APIs (invoices, payments, purchases, audits, returns) MUST use
   * `executeInTransaction()` instead.
   */
  execute<T extends Record<string, unknown>>(params: {
    businessId: string;
    staffUserId: string;
    key: string;
    operation: string;
    payload: unknown;
    session?: ClientSession;
    handler: () => Promise<{ statusCode: number; body: T }>;
  }): Promise<{ replayed: boolean; statusCode: number; body: Record<string, unknown> | null }>;
  /**
   * Safe transaction-coupled idempotent execution pattern for mutating business endpoints.
   *
   * Guarantees that a stalled worker whose lease was reclaimed by another worker CANNOT commit
   * business changes:
   * 1. Acquires (or replays) the idempotency record outside the transaction via `begin()`.
   * 2. Inside a single MongoDB transaction boundary:
   *    a. Verifies and extends `lockToken` ownership (`assertLockOwnership`) — acquiring a write
   *       lock on the idempotency document for the entire transaction lifetime.
   *    b. Runs `handler(session)` so all business writes use `session`.
   *    c. Atomically marks `COMPLETED` with the same `lockToken` inside `session`. If ownership
   *       was lost at any point, throws `409 IDEMPOTENCY_LOCK_LOST` to ABORT and roll back all
   *       business writes in `session`.
   * 3. If the transaction throws/aborts for any error other than `IDEMPOTENCY_LOCK_LOST`, safely
   *    marks `FAILED` scoped to the original `lockToken`.
   */
  executeInTransaction<T extends Record<string, unknown>>(params: {
    businessId: string;
    staffUserId: string;
    key: string;
    operation: string;
    payload: unknown;
    transactionOptions?: RunInTransactionOptions['transactionOptions'];
    handler: (session: ClientSession) => Promise<{ statusCode: number; body: T }>;
  }): Promise<{ replayed: boolean; statusCode: number; body: Record<string, unknown> | null }>;
}

const assertObjectId = (value: string, label: string): void => {
  if (!mongoose.isValidObjectId(value)) {
    throw AppError.badRequest('INVALID_IDENTIFIER', `Invalid ${label}.`);
  }
};

export const createIdempotencyService = (
  repo: IdempotencyRepository = mongooseIdempotencyRepository,
  options: IdempotencyServiceOptions = {},
): IdempotencyService => {
  const ttlMs = (options.ttlHours ?? env.IDEMPOTENCY_TTL_HOURS) * 60 * 60 * 1000;
  const processingLeaseMs = Math.max(
    1000,
    options.processingLeaseMs ?? DEFAULT_PROCESSING_LEASE_MS,
  );
  const nowFn = options.now ?? (() => new Date());
  const runTx = options.transactionRunner ?? runInTransaction;

  const validateKey = (key: string): string => {
    const parsedKey = idempotencyKeyValueSchema.safeParse(key);
    if (!parsedKey.success) {
      throw AppError.badRequest(
        'INVALID_IDEMPOTENCY_KEY',
        parsedKey.error.issues[0]?.message ?? 'Invalid Idempotency-Key.',
      );
    }
    return parsedKey.data;
  };

  const validateKeyAndOp = (key: string, operation: string): { key: string; operation: string } => {
    const validKey = validateKey(key);
    const parsedOp = operationNameSchema.safeParse(operation);
    if (!parsedOp.success) {
      throw AppError.badRequest('INVALID_OPERATION', 'Invalid idempotency operation name.');
    }
    return { key: validKey, operation: parsedOp.data };
  };

  const service: IdempotencyService = {
    async begin(input) {
      assertObjectId(input.businessId, 'businessId');
      assertObjectId(input.staffUserId, 'staffUserId');
      const { key, operation } = validateKeyAndOp(input.key, input.operation);
      const requestHash = computeRequestFingerprint(operation, input.payload);
      const now = nowFn();
      const expiresAt = new Date(now.getTime() + ttlMs);
      const staleBefore = new Date(now.getTime() - processingLeaseMs);
      const lockToken = generateLockToken();

      const inserted = await repo.insertProcessing(
        {
          businessId: input.businessId,
          staffUserId: input.staffUserId,
          key,
          operation,
          requestHash,
          lockToken,
          lockedAt: now,
          expiresAt,
        },
        input.session,
      );

      if (inserted.created) {
        return { state: 'ACQUIRED', requestHash, lockToken, key };
      }

      const existing = await repo.findByBusinessAndKey(input.businessId, key, input.session);
      if (!existing) {
        throw AppError.conflict(
          'IDEMPOTENCY_CONFLICT',
          'Request could not acquire idempotency lock. Please retry.',
        );
      }

      // Never reclaim a PROCESSING record whose lease is still active (even if TTL is near/past expiry).
      const isActiveLease =
        existing.status === 'PROCESSING' && existing.lockedAt.getTime() > staleBefore.getTime();
      if (isActiveLease) {
        if (
          existing.operation !== operation ||
          !safeCompareHashes(existing.requestHash, requestHash)
        ) {
          throw AppError.conflict(
            'IDEMPOTENCY_KEY_REUSED',
            'This Idempotency-Key was already used with a different request payload or operation.',
          );
        }
        throw AppError.conflict(
          'IDEMPOTENCY_IN_PROGRESS',
          'A request with this Idempotency-Key is currently processing.',
        );
      }

      // Never rely on MongoDB background TTL deletion for immediate expiration correctness.
      if (existing.expiresAt.getTime() <= now.getTime()) {
        const reclaimed = await repo.reclaimRecord(
          input.businessId,
          key,
          {
            expectedStatus: existing.status,
            expectedLockToken: existing.lockToken,
            expectedExpiresAtOrBefore: now,
          },
          {
            staffUserId: input.staffUserId,
            operation,
            requestHash,
            lockToken,
            lockedAt: now,
            expiresAt,
          },
          input.session,
        );
        if (!reclaimed) {
          throw AppError.conflict(
            'IDEMPOTENCY_IN_PROGRESS',
            'A matching request is already being processed.',
          );
        }
        return { state: 'ACQUIRED', requestHash, lockToken, key };
      }

      // Reject reuse of an active key with a different operation or request fingerprint.
      if (
        existing.operation !== operation ||
        !safeCompareHashes(existing.requestHash, requestHash)
      ) {
        throw AppError.conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used with a different request payload or operation.',
        );
      }

      if (existing.status === 'COMPLETED') {
        return {
          state: 'REPLAY',
          statusCode: existing.responseStatusCode ?? 200,
          body: existing.responseBody,
        };
      }

      // Stale PROCESSING record (lockedAt <= now - processingLeaseMs): reclaim atomically with fencing token.
      if (existing.status === 'PROCESSING') {
        const reclaimedStale = await repo.reclaimRecord(
          input.businessId,
          key,
          {
            expectedStatus: 'PROCESSING',
            expectedLockToken: existing.lockToken,
            expectedLockedAtOrBefore: staleBefore,
          },
          {
            staffUserId: input.staffUserId,
            operation,
            requestHash,
            lockToken,
            lockedAt: now,
            expiresAt,
          },
          input.session,
        );
        if (!reclaimedStale) {
          throw AppError.conflict(
            'IDEMPOTENCY_IN_PROGRESS',
            'A matching request is already being processed.',
          );
        }
        return { state: 'ACQUIRED', requestHash, lockToken, key };
      }

      // FAILED state: safely allow retry by atomically transitioning FAILED -> PROCESSING.
      const retried = await repo.reclaimRecord(
        input.businessId,
        key,
        {
          expectedStatus: 'FAILED',
          expectedLockToken: existing.lockToken,
        },
        {
          staffUserId: input.staffUserId,
          operation,
          requestHash,
          lockToken,
          lockedAt: now,
          expiresAt,
        },
        input.session,
      );
      if (!retried) {
        throw AppError.conflict(
          'IDEMPOTENCY_IN_PROGRESS',
          'A retry with this Idempotency-Key is already in progress.',
        );
      }

      return { state: 'ACQUIRED', requestHash, lockToken, key };
    },

    async assertLockOwnership(businessId, key, lockToken, session) {
      assertObjectId(businessId, 'businessId');
      const validKey = validateKey(key);
      const stillOwned = await repo.verifyAndExtendLock(
        businessId,
        validKey,
        lockToken,
        nowFn(),
        session,
      );
      if (!stillOwned) {
        throw AppError.conflict(
          'IDEMPOTENCY_LOCK_LOST',
          'Idempotency lock expired or was reclaimed before execution.',
        );
      }
    },

    async complete(businessId, key, statusCode, body, session, lockToken) {
      assertObjectId(businessId, 'businessId');
      const validKey = validateKey(key);
      const sanitized = body ? (sanitizeIdempotencyValue(body) as Record<string, unknown>) : null;
      return repo.markCompleted(businessId, validKey, statusCode, sanitized, lockToken, session);
    },

    async fail(businessId, key, session, lockToken) {
      assertObjectId(businessId, 'businessId');
      const validKey = validateKey(key);
      return repo.markFailed(businessId, validKey, lockToken, session);
    },

    async execute(params) {
      const begun = await service.begin({
        businessId: params.businessId,
        staffUserId: params.staffUserId,
        key: params.key,
        operation: params.operation,
        payload: params.payload,
        session: params.session,
      });

      if (begun.state === 'REPLAY') {
        return {
          replayed: true,
          statusCode: begun.statusCode,
          body: begun.body,
        };
      }

      try {
        const result = await params.handler();
        const sanitized = sanitizeIdempotencyValue(result.body) as Record<string, unknown>;
        const completed = await service.complete(
          params.businessId,
          begun.key,
          result.statusCode,
          sanitized,
          params.session,
          begun.lockToken,
        );
        if (!completed) {
          throw AppError.conflict(
            'IDEMPOTENCY_LOCK_LOST',
            'Idempotency lock expired or was reclaimed before completion.',
          );
        }
        return {
          replayed: false,
          statusCode: result.statusCode,
          body: sanitized,
        };
      } catch (err) {
        if (!(err instanceof AppError && err.code === 'IDEMPOTENCY_LOCK_LOST')) {
          try {
            await service.fail(params.businessId, begun.key, params.session, begun.lockToken);
          } catch (failErr) {
            const failName = failErr instanceof Error ? failErr.name : 'UnknownError';
            console.warn(`[Idempotency] Failed to mark key as FAILED (${failName}).`);
          }
        }
        throw err;
      }
    },

    async executeInTransaction(params) {
      const begun = await service.begin({
        businessId: params.businessId,
        staffUserId: params.staffUserId,
        key: params.key,
        operation: params.operation,
        payload: params.payload,
      });

      if (begun.state === 'REPLAY') {
        return {
          replayed: true,
          statusCode: begun.statusCode,
          body: begun.body,
        };
      }

      try {
        const outcome = await runTx(
          async (session) => {
            // Acquire write lock & verify lockToken ownership INSIDE the transaction before any write.
            await service.assertLockOwnership(
              params.businessId,
              begun.key,
              begun.lockToken,
              session,
            );
            const result = await params.handler(session);
            const sanitized = sanitizeIdempotencyValue(result.body) as Record<string, unknown>;
            // Verify lockToken ownership again & atomically transition to COMPLETED in the same tx.
            const completed = await service.complete(
              params.businessId,
              begun.key,
              result.statusCode,
              sanitized,
              session,
              begun.lockToken,
            );
            if (!completed) {
              throw AppError.conflict(
                'IDEMPOTENCY_LOCK_LOST',
                'Idempotency lock expired or was reclaimed before transaction commit.',
              );
            }
            return {
              replayed: false,
              statusCode: result.statusCode,
              body: sanitized,
            };
          },
          { transactionOptions: params.transactionOptions },
        );
        return outcome;
      } catch (err) {
        if (!(err instanceof AppError && err.code === 'IDEMPOTENCY_LOCK_LOST')) {
          try {
            await service.fail(params.businessId, begun.key, undefined, begun.lockToken);
          } catch (failErr) {
            const failName = failErr instanceof Error ? failErr.name : 'UnknownError';
            console.warn(`[Idempotency] Failed to mark key as FAILED (${failName}).`);
          }
        }
        throw err;
      }
    },
  };

  return service;
};

export const idempotencyService = createIdempotencyService();

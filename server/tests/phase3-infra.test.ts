import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import mongoose, { type ClientSession, Types } from 'mongoose';
import { createApp } from '../src/app';
import { envSchema, parseTrustProxySetting } from '../src/config/env';
import {
  applyMissingIndexes,
  compareModelIndexes,
  type DeclaredIndex,
} from '../src/database/indexManager';
import { runInTransaction, type MongoTransactionOptions } from '../src/database/transaction';
import { Counter, IdempotencyKey, StockMovement } from '../src/models';
import {
  createCounterService,
  formatDocumentReference,
  type CounterStore,
} from '../src/services/counter.service';
import {
  computeRequestFingerprint,
  createIdempotencyService,
  sanitizeIdempotencyValue,
  type IdempotencyRecord,
  type IdempotencyRepository,
} from '../src/services/idempotency.service';
import { AppError } from '../src/utils/AppError';

interface MockSessionState {
  active: boolean;
  committed: boolean;
  aborted: boolean;
  ended: boolean;
  attempts: number;
  options?: MongoTransactionOptions;
}

interface MockSessionBehavior {
  endError?: Error;
  abortError?: Error;
  simulateTransientRetry?: boolean;
}

const makeMockSession = (
  state: MockSessionState,
  behavior: MockSessionBehavior = {},
): ClientSession => {
  const session = {
    startTransaction(opts?: MongoTransactionOptions) {
      state.active = true;
      state.options = opts;
    },
    inTransaction() {
      return state.active;
    },
    async commitTransaction() {
      state.committed = true;
      state.active = false;
    },
    async abortTransaction() {
      state.aborted = true;
      state.active = false;
      if (behavior.abortError) {
        throw behavior.abortError;
      }
    },
    async withTransaction<T>(fn: () => Promise<T>, opts?: MongoTransactionOptions): Promise<T> {
      const maxAttempts = behavior.simulateTransientRetry ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        state.attempts += 1;
        session.startTransaction(opts);
        try {
          const out = await fn();
          if (behavior.simulateTransientRetry && attempt === 1) {
            await session.abortTransaction();
            continue;
          }
          await session.commitTransaction();
          return out;
        } catch (err) {
          if (session.inTransaction()) {
            await session.abortTransaction();
          }
          throw err;
        }
      }
      throw new Error('Mock withTransaction exhausted attempts');
    },
    async endSession() {
      state.ended = true;
      if (behavior.endError) {
        throw behavior.endError;
      }
    },
  };
  return session as unknown as ClientSession;
};

const createInMemoryIdempotencyRepo = (): IdempotencyRepository & {
  peek(businessId: string, key: string): IdempotencyRecord | undefined;
} => {
  const rows = new Map<string, IdempotencyRecord>();
  const keyOf = (bid: string, key: string) => `${bid}:${key}`;

  return {
    peek(businessId, key) {
      const rec = rows.get(keyOf(businessId, key));
      return rec ? { ...rec } : undefined;
    },
    async findByBusinessAndKey(businessId, key) {
      const rec = rows.get(keyOf(businessId, key));
      return rec ? { ...rec } : null;
    },
    async insertProcessing(data) {
      const k = keyOf(data.businessId, data.key);
      if (rows.has(k)) return { created: false };
      const rec: IdempotencyRecord = {
        id: new Types.ObjectId().toString(),
        ...data,
        status: 'PROCESSING',
        responseStatusCode: null,
        responseBody: null,
      };
      rows.set(k, rec);
      return { created: true, record: { ...rec } };
    },
    async reclaimRecord(businessId, key, condition, data) {
      const k = keyOf(businessId, key);
      const existing = rows.get(k);
      if (!existing) return null;
      if (existing.status !== condition.expectedStatus) return null;
      if (existing.lockToken !== condition.expectedLockToken) return null;
      if (
        condition.expectedExpiresAtOrBefore &&
        existing.expiresAt.getTime() > condition.expectedExpiresAtOrBefore.getTime()
      ) {
        return null;
      }
      if (
        condition.expectedLockedAtOrBefore &&
        existing.lockedAt.getTime() > condition.expectedLockedAtOrBefore.getTime()
      ) {
        return null;
      }
      const next: IdempotencyRecord = {
        ...existing,
        ...data,
        status: 'PROCESSING',
        responseStatusCode: null,
        responseBody: null,
      };
      rows.set(k, next);
      return { ...next };
    },
    async markCompleted(businessId, key, code, body, lockToken) {
      const k = keyOf(businessId, key);
      const existing = rows.get(k);
      if (!existing || existing.status !== 'PROCESSING') return false;
      if (lockToken !== undefined && existing.lockToken !== lockToken) return false;
      rows.set(k, {
        ...existing,
        status: 'COMPLETED',
        responseStatusCode: code,
        responseBody: body,
        lockToken: null,
      });
      return true;
    },
    async markFailed(businessId, key, lockToken) {
      const k = keyOf(businessId, key);
      const existing = rows.get(k);
      if (!existing || existing.status !== 'PROCESSING') return false;
      if (lockToken !== undefined && existing.lockToken !== lockToken) return false;
      rows.set(k, { ...existing, status: 'FAILED', lockToken: null });
      return true;
    },
    async verifyAndExtendLock(businessId, key, lockToken, now) {
      const k = keyOf(businessId, key);
      const existing = rows.get(k);
      if (!existing || existing.status !== 'PROCESSING' || existing.lockToken !== lockToken) {
        return false;
      }
      rows.set(k, { ...existing, lockedAt: now });
      return true;
    },
  };
};

describe('Transaction helper (unit — mocked Mongoose ClientSession)', () => {
  it('commits via driver withTransaction, passes options, and always ends the session', async () => {
    const state: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    const result = await runInTransaction(async () => 'ok-result', {
      transactionOptions: { maxCommitTimeMS: 5000 },
      startSession: async () => makeMockSession(state),
    });

    assert.equal(result, 'ok-result');
    assert.equal(state.attempts, 1);
    assert.equal(state.committed, true);
    assert.equal(state.aborted, false);
    assert.equal(state.ended, true);
    assert.deepEqual(state.options, { maxCommitTimeMS: 5000 });
  });

  it('delegates transient retries to session.withTransaction and returns final attempt result', async () => {
    const state: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    let calls = 0;
    const result = await runInTransaction(
      async () => {
        calls += 1;
        return `attempt-${calls}`;
      },
      { startSession: async () => makeMockSession(state, { simulateTransientRetry: true }) },
    );

    assert.equal(result, 'attempt-2');
    assert.equal(state.attempts, 2);
    assert.equal(state.committed, true);
    assert.equal(state.ended, true);
  });

  it('aborts on error, rethrows original error, and prevents cleanup errors from swallowing it', async () => {
    const state: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    const boom = new Error('Simulated business error');

    await assert.rejects(
      () =>
        runInTransaction(
          async () => {
            throw boom;
          },
          {
            startSession: async () =>
              makeMockSession(state, { endError: new Error('endSession cleanup boom') }),
          },
        ),
      (err: unknown) => err === boom,
    );

    assert.equal(state.committed, false);
    assert.equal(state.aborted, true);
    assert.equal(state.ended, true);

    // endSession failure after successful commit must not falsely fail the committed result.
    const commitState: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    const committed = await runInTransaction(async () => 'committed-ok', {
      startSession: async () =>
        makeMockSession(commitState, { endError: new Error('late endSession failure') }),
    });
    assert.equal(committed, 'committed-ok');
    assert.equal(commitState.committed, true);
    assert.equal(commitState.ended, true);
  });

  it('blocks accidental nested transactions including inside existingSession and supports explicit reuse', async () => {
    const state: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    const session = makeMockSession(state);

    await assert.rejects(
      () =>
        runInTransaction(
          async () => {
            return runInTransaction(async () => 'nested', {
              startSession: async () =>
                makeMockSession({
                  active: false,
                  committed: false,
                  aborted: false,
                  ended: false,
                  attempts: 0,
                }),
            });
          },
          { startSession: async () => session },
        ),
      (err: unknown) => err instanceof AppError && err.code === 'NESTED_TRANSACTION_NOT_ALLOWED',
    );
    assert.equal(state.aborted, true);
    assert.equal(state.ended, true);

    // Explicit existingSession sets AsyncLocalStorage context so nested call without it is blocked.
    const externalActive = makeMockSession({
      active: true,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    });
    await assert.rejects(
      () =>
        runInTransaction(
          async () => {
            return runInTransaction(async () => 'illegal-nested');
          },
          { existingSession: externalActive },
        ),
      (err: unknown) => err instanceof AppError && err.code === 'NESTED_TRANSACTION_NOT_ALLOWED',
    );

    // Explicit existingSession reuse succeeds without ending parent session.
    const parentState: MockSessionState = {
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    };
    const parentSession = makeMockSession(parentState);
    const val = await runInTransaction(
      async (active) => {
        return runInTransaction(async () => 'composed', { existingSession: active });
      },
      { startSession: async () => parentSession },
    );
    assert.equal(val, 'composed');
    assert.equal(parentState.committed, true);
    assert.equal(parentState.ended, true);

    // Inactive existingSession rejected.
    const inactive = makeMockSession({
      active: false,
      committed: false,
      aborted: false,
      ended: false,
      attempts: 0,
    });
    await assert.rejects(
      () => runInTransaction(async () => 'x', { existingSession: inactive }),
      (err: unknown) => err instanceof AppError && err.code === 'TRANSACTION_SESSION_INACTIVE',
    );
  });
});

describe('Counter model & service (business-scoped atomic sequences)', () => {
  it('enforces unique compound index { businessId, key, period } on Counter', () => {
    const hasUnique = Counter.schema
      .indexes()
      .some(
        ([fields, options]) =>
          fields.businessId === 1 &&
          fields.key === 1 &&
          fields.period === 1 &&
          options?.unique === true,
      );
    assert.equal(hasUnique, true);
  });

  it('isolates sequences per business and period, increments atomically, and rejects unsafe keys', async () => {
    const map = new Map<string, number>();
    const store: CounterStore = {
      async incrementAtomic(businessId, key, period) {
        const k = `${businessId}:${key}:${period}`;
        const next = (map.get(k) ?? 0) + 1;
        map.set(k, next);
        return next;
      },
    };
    const svc = createCounterService(store);
    const bizA = new Types.ObjectId().toString();
    const bizB = new Types.ObjectId().toString();

    const a1 = await svc.nextSequence(bizA, 'INVOICE', { period: '2627' });
    const a2 = await svc.nextSequence(bizA, 'INVOICE', { period: '2627' });
    const b1 = await svc.nextSequence(bizB, 'INVOICE', { period: '2627' });
    const aNextPeriod = await svc.nextSequence(bizA, 'INVOICE', { period: '2728' });

    assert.equal(a1.seq, 1);
    assert.equal(a2.seq, 2);
    assert.equal(b1.seq, 1);
    assert.equal(aNextPeriod.seq, 1);
    assert.equal(formatDocumentReference('INV', '2627', a2.seq), 'INV-2627-0002');
    assert.equal(formatDocumentReference('CUST', 'GLOBAL', 7), 'CUST-0007');

    await assert.rejects(
      () => svc.nextSequence(bizA, 'DROP_TABLE' as never),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_COUNTER_KEY',
    );
    await assert.rejects(
      () => svc.nextSequence(bizA, 'INVOICE', { period: '../bad' }),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_COUNTER_PERIOD',
    );
  });

  it('session-free path retries bounded first-time upsert E11000 races; labeled errors never retry', async () => {
    const bid = new Types.ObjectId().toString();
    let attempts = 0;

    const racyStore: CounterStore = {
      async incrementAtomic(_businessId, _key, _period, session) {
        assert.equal(session, undefined);
        attempts += 1;
        if (attempts <= 2) {
          throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
        }
        return 1;
      },
    };
    const svc = createCounterService(racyStore, { maxDuplicateKeyRetries: 3 });
    const res = await svc.nextSequence(bid, 'INVOICE', { period: '2627' });
    assert.equal(res.seq, 1);
    assert.equal(attempts, 3);

    // Exhausted retries -> 409 COUNTER_ALLOCATION_CONFLICT
    const alwaysConflictStore: CounterStore = {
      async incrementAtomic() {
        throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      },
    };
    const conflictSvc = createCounterService(alwaysConflictStore, { maxDuplicateKeyRetries: 2 });
    await assert.rejects(
      () => conflictSvc.nextSequence(bid, 'PURCHASE', { period: '2627' }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === 'COUNTER_ALLOCATION_CONFLICT',
    );

    // Non-11000 errors bubble immediately without retry
    let nonDupCalls = 0;
    const otherErrSvc = createCounterService({
      async incrementAtomic() {
        nonDupCalls += 1;
        throw new Error('Network timeout');
      },
    });
    await assert.rejects(() => otherErrSvc.nextSequence(bid, 'INVOICE'), /Network timeout/);
    assert.equal(nonDupCalls, 1);
  });

  it('transaction-session path NEVER retries E11000 locally and propagates to the transaction boundary', async () => {
    const bid = new Types.ObjectId().toString();
    const fakeSession = { inTransaction: () => true } as unknown as ClientSession;

    // Bare E11000 inside a session: must run ONCE and propagate
    let bareCalls = 0;
    const bareDup = Object.assign(new Error('E11000 inside tx'), { code: 11000 });
    const bareSvc = createCounterService(
      {
        async incrementAtomic(_bid, _k, _p, session) {
          assert.equal(session, fakeSession);
          bareCalls += 1;
          throw bareDup;
        },
      },
      { maxDuplicateKeyRetries: 5 },
    );
    await assert.rejects(
      () => bareSvc.nextSequence(bid, 'INVOICE', { period: '2627', session: fakeSession }),
      (err: unknown) => err === bareDup,
    );
    assert.equal(bareCalls, 1);

    // TransientTransactionError-labeled E11000 inside a session: must run ONCE and propagate
    let transientCalls = 0;
    const transientDup = Object.assign(new Error('Transient E11000'), {
      code: 11000,
      errorLabels: ['TransientTransactionError'],
    });
    const transientSvc = createCounterService(
      {
        async incrementAtomic() {
          transientCalls += 1;
          throw transientDup;
        },
      },
      { maxDuplicateKeyRetries: 5 },
    );
    await assert.rejects(
      () => transientSvc.nextSequence(bid, 'INVOICE', { period: '2627', session: fakeSession }),
      (err: unknown) => err === transientDup,
    );
    assert.equal(transientCalls, 1);
  });
});

describe('Idempotency model & service', () => {
  it('configures business-scoped unique key, TTL index, and strips sensitive fields in toJSON', () => {
    const indexes = IdempotencyKey.schema.indexes();
    assert.equal(
      indexes.some(([f, o]) => f.businessId === 1 && f.key === 1 && o?.unique === true),
      true,
    );
    assert.equal(
      indexes.some(([f, o]) => f.expiresAt === 1 && o?.expireAfterSeconds === 0),
      true,
    );

    const doc = new IdempotencyKey({
      businessId: new Types.ObjectId(),
      staffUserId: new Types.ObjectId(),
      key: 'idem-json-check',
      operation: 'POST:/api/v1/invoices',
      requestHash: 'a'.repeat(64),
      lockToken: 'b'.repeat(32),
      lockedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    const json = doc.toJSON() as Record<string, unknown>;
    assert.equal('lockToken' in json, false);
    assert.equal('requestHash' in json, false);
  });

  it('handles replay, payload mismatch, simultaneous calls, FAILED retry, stale lease, fencing token, expiry, isolation, and secret stripping', async () => {
    let now = new Date('2026-12-28T10:00:00.000Z');
    const repo = createInMemoryIdempotencyRepo();
    const svc = createIdempotencyService(repo, {
      ttlHours: 24,
      processingLeaseMs: 60_000,
      now: () => now,
    });
    const bid = new Types.ObjectId().toString();
    const otherBid = new Types.ObjectId().toString();
    const uid = new Types.ObjectId().toString();

    // Canonical fingerprint handles key order, ObjectIds, and circular references safely
    const oid = new Types.ObjectId();
    assert.equal(
      computeRequestFingerprint('POST:/invoices', { a: 1, id: oid, b: 2 }),
      computeRequestFingerprint('POST:/invoices', { b: 2, a: 1, id: new Types.ObjectId(oid) }),
    );
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    assert.equal(typeof computeRequestFingerprint('POST:/x', circular), 'string');

    // Sensitive keys recursively stripped
    const cleaned = sanitizeIdempotencyValue({
      invoiceNumber: 'INV-1',
      password: 'secret',
      apiKey: 'ak',
      cvv: '123',
      otp: '999999',
      passwd: 'pw',
      csrfToken: 'ct',
      nested: { refreshToken: 'rt', customerId: oid, amount: 100 },
    }) as Record<string, unknown>;
    for (const forbidden of ['password', 'apiKey', 'cvv', 'otp', 'passwd', 'csrfToken']) {
      assert.equal(forbidden in cleaned, false);
    }
    const nested = cleaned.nested as Record<string, unknown>;
    assert.equal('refreshToken' in nested, false);
    assert.equal(nested.customerId, oid.toHexString());

    // 1. Two simultaneous requests with the same key: only one acquires & executes
    const settled = await Promise.allSettled([
      svc.execute({
        businessId: bid,
        staffUserId: uid,
        key: '  idem-simul-0001  ',
        operation: 'POST:/api/v1/invoices',
        payload: { qty: 2 },
        handler: async () => ({
          statusCode: 201,
          body: { id: 'inv-1', accessToken: 'must-strip' },
        }),
      }),
      svc.execute({
        businessId: bid,
        staffUserId: uid,
        key: 'idem-simul-0001',
        operation: 'POST:/api/v1/invoices',
        payload: { qty: 2 },
        handler: async () => ({
          statusCode: 201,
          body: { id: 'inv-dup' },
        }),
      }),
    ]);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled');
    const rejected = settled.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(
      rejected[0].reason instanceof AppError &&
        rejected[0].reason.code === 'IDEMPOTENCY_IN_PROGRESS',
      true,
    );
    assert.equal('accessToken' in (fulfilled[0].value.body ?? {}), false);

    // 2. Same key in another business is completely isolated
    const otherBizExec = await svc.execute({
      businessId: otherBid,
      staffUserId: uid,
      key: 'idem-simul-0001',
      operation: 'POST:/api/v1/invoices',
      payload: { qty: 2 },
      handler: async () => ({ statusCode: 201, body: { id: 'inv-other-biz' } }),
    });
    assert.equal(otherBizExec.replayed, false);
    assert.deepEqual(otherBizExec.body, { id: 'inv-other-biz' });

    // 3. Replay returns cached response without executing handler
    let handlerCalled = false;
    const replay = await svc.execute({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-simul-0001',
      operation: 'POST:/api/v1/invoices',
      payload: { qty: 2 },
      handler: async () => {
        handlerCalled = true;
        return { statusCode: 201, body: { id: 'inv-2' } };
      },
    });
    assert.equal(replay.replayed, true);
    assert.equal(handlerCalled, false);
    assert.deepEqual(replay.body, { id: 'inv-1' });

    // 4. Same key with different payload or operation rejected with 409
    await assert.rejects(
      () =>
        svc.begin({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-simul-0001',
          operation: 'POST:/api/v1/invoices',
          payload: { qty: 99 },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_KEY_REUSED',
    );
    await assert.rejects(
      () =>
        svc.begin({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-simul-0001',
          operation: 'POST:/api/v1/payments',
          payload: { qty: 2 },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_KEY_REUSED',
    );

    // 5. FAILED record rejects different payload, allows single concurrent retry with same payload
    const failRun = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-fail-0001',
      operation: 'POST:/api/v1/payments',
      payload: { amountPaise: 50000 },
    });
    assert.equal(failRun.state, 'ACQUIRED');
    await svc.fail(bid, 'idem-fail-0001', undefined, failRun.lockToken);

    await assert.rejects(
      () =>
        svc.begin({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-fail-0001',
          operation: 'POST:/api/v1/payments',
          payload: { amountPaise: 99999 },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_KEY_REUSED',
    );
    const retryPair = await Promise.allSettled([
      svc.begin({
        businessId: bid,
        staffUserId: uid,
        key: 'idem-fail-0001',
        operation: 'POST:/api/v1/payments',
        payload: { amountPaise: 50000 },
      }),
      svc.begin({
        businessId: bid,
        staffUserId: uid,
        key: 'idem-fail-0001',
        operation: 'POST:/api/v1/payments',
        payload: { amountPaise: 50000 },
      }),
    ]);
    assert.equal(retryPair.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(retryPair.filter((r) => r.status === 'rejected').length, 1);

    // 6. Stale PROCESSING lease can be reclaimed by only one caller; old lockToken is fenced out
    const firstLease = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-lease-0001',
      operation: 'POST:/api/v1/payments',
      payload: { amountPaise: 1000 },
    });
    assert.equal(firstLease.state, 'ACQUIRED');

    // Before lease expires -> cannot reclaim
    now = new Date(now.getTime() + 30_000);
    await assert.rejects(
      () =>
        svc.begin({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-lease-0001',
          operation: 'POST:/api/v1/payments',
          payload: { amountPaise: 1000 },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_IN_PROGRESS',
    );

    // After lease expires -> exactly one reclaim wins with a NEW lockToken
    now = new Date(now.getTime() + 60_000);
    const reclaimed = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-lease-0001',
      operation: 'POST:/api/v1/payments',
      payload: { amountPaise: 1000 },
    });
    assert.equal(reclaimed.state, 'ACQUIRED');
    assert.notEqual(reclaimed.lockToken, firstLease.lockToken);

    // Stalled original worker cannot complete or fail the new owner's record!
    assert.equal(
      await svc.complete(
        bid,
        'idem-lease-0001',
        201,
        { stale: true },
        undefined,
        firstLease.lockToken,
      ),
      false,
    );
    assert.equal(await svc.fail(bid, 'idem-lease-0001', undefined, firstLease.lockToken), false);
    assert.equal(repo.peek(bid, 'idem-lease-0001')?.status, 'PROCESSING');

    // New owner completes cleanly
    assert.equal(
      await svc.complete(
        bid,
        'idem-lease-0001',
        201,
        { fresh: true },
        undefined,
        reclaimed.lockToken,
      ),
      true,
    );
    assert.equal(repo.peek(bid, 'idem-lease-0001')?.status, 'COMPLETED');

    // 7. Active PROCESSING lease is NOT reclaimed even if TTL expiresAt is in the past
    const shortTtlSvc = createIdempotencyService(repo, {
      ttlHours: 0.0001, // ~0.36s TTL
      processingLeaseMs: 60_000,
      now: () => now,
    });
    const tightLease = await shortTtlSvc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-active-ttl',
      operation: 'POST:/api/v1/payments',
      payload: { amountPaise: 200 },
    });
    assert.equal(tightLease.state, 'ACQUIRED');
    now = new Date(now.getTime() + 5_000); // Past TTL, still within 60s lease!
    await assert.rejects(
      () =>
        shortTtlSvc.begin({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-active-ttl',
          operation: 'POST:/api/v1/payments',
          payload: { amountPaise: 200 },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_IN_PROGRESS',
    );

    // 8. Expired COMPLETED key reclaimed explicitly even before TTL background cleanup
    now = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    const afterExpiry = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-simul-0001',
      operation: 'POST:/api/v1/invoices',
      payload: { qty: 999 },
    });
    assert.equal(afterExpiry.state, 'ACQUIRED');
  });

  it('executeInTransaction aborts and rolls back stalled worker business writes after lease reclamation', async () => {
    let now = new Date('2026-12-28T12:00:00.000Z');
    const repo = createInMemoryIdempotencyRepo();
    const committedInvoices: string[] = [];

    // Mock transaction runner that buffers staged business writes and only commits them if fn resolves.
    let stagedWrites: string[] = [];
    const mockTxRunner = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
      stagedWrites = [];
      const txSession = { inTransaction: () => true } as unknown as ClientSession;
      try {
        const out = await fn(txSession);
        committedInvoices.push(...stagedWrites);
        return out;
      } catch (err) {
        stagedWrites = []; // Roll back staged business writes on abort
        throw err;
      }
    };

    const svc = createIdempotencyService(repo, {
      ttlHours: 24,
      processingLeaseMs: 60_000,
      now: () => now,
      transactionRunner: mockTxRunner,
    });
    const bid = new Types.ObjectId().toString();
    const uid = new Types.ObjectId().toString();

    // Case A: Worker A loses lease BEFORE entering commit transaction -> handler never runs!
    const workerABegin = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-tx-fence-A',
      operation: 'POST:/api/v1/invoices',
      payload: { total: 500 },
    });
    assert.equal(workerABegin.state, 'ACQUIRED');

    // Time advances past lease; Worker B reclaims the record.
    now = new Date(now.getTime() + 90_000);
    const workerBBegin = await svc.begin({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-tx-fence-A',
      operation: 'POST:/api/v1/invoices',
      payload: { total: 500 },
    });
    assert.equal(workerBBegin.state, 'ACQUIRED');
    assert.notEqual(workerBBegin.lockToken, workerABegin.lockToken);

    let workerAHandlerRan = false;
    await assert.rejects(
      () =>
        mockTxRunner(async (session) => {
          await svc.assertLockOwnership(bid, 'idem-tx-fence-A', workerABegin.lockToken, session);
          workerAHandlerRan = true;
          stagedWrites.push('inv-stale-A');
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_LOCK_LOST',
    );
    assert.equal(workerAHandlerRan, false);
    assert.deepEqual(committedInvoices, []);
    assert.equal(repo.peek(bid, 'idem-tx-fence-A')?.lockToken, workerBBegin.lockToken);

    // Case B: Ownership lost MID-transaction (after handler stages write, before commit) -> rollback!
    let workerBReclaimedMidTx = false;
    await assert.rejects(
      () =>
        svc.executeInTransaction({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-tx-fence-B',
          operation: 'POST:/api/v1/invoices',
          payload: { total: 700 },
          handler: async () => {
            stagedWrites.push('inv-stale-B');
            // Simulate lease expiry & Worker B reclaiming ownership before commit completes
            now = new Date(now.getTime() + 90_000);
            const reclaimB = await svc.begin({
              businessId: bid,
              staffUserId: uid,
              key: 'idem-tx-fence-B',
              operation: 'POST:/api/v1/invoices',
              payload: { total: 700 },
            });
            workerBReclaimedMidTx = reclaimB.state === 'ACQUIRED';
            return { statusCode: 201, body: { id: 'inv-stale-B' } };
          },
        }),
      (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_LOCK_LOST',
    );
    assert.equal(workerBReclaimedMidTx, true);
    assert.deepEqual(committedInvoices, []); // Staged write was rolled back!
    assert.equal(repo.peek(bid, 'idem-tx-fence-B')?.status, 'PROCESSING'); // Worker B still owns it!

    // Case C: Normal executeInTransaction commits writes & replays cleanly
    const ok = await svc.executeInTransaction({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-tx-fence-C',
      operation: 'POST:/api/v1/invoices',
      payload: { total: 900 },
      handler: async () => {
        stagedWrites.push('inv-ok-C');
        return { statusCode: 201, body: { id: 'inv-ok-C' } };
      },
    });
    assert.equal(ok.replayed, false);
    assert.deepEqual(committedInvoices, ['inv-ok-C']);

    const replay = await svc.executeInTransaction({
      businessId: bid,
      staffUserId: uid,
      key: 'idem-tx-fence-C',
      operation: 'POST:/api/v1/invoices',
      payload: { total: 900 },
      handler: async () => {
        stagedWrites.push('inv-should-not-run');
        return { statusCode: 201, body: { id: 'inv-dup' } };
      },
    });
    assert.equal(replay.replayed, true);
    assert.deepEqual(committedInvoices, ['inv-ok-C']);

    // Case D: Business error inside executeInTransaction rolls back writes & marks FAILED for retry
    await assert.rejects(
      () =>
        svc.executeInTransaction({
          businessId: bid,
          staffUserId: uid,
          key: 'idem-tx-fence-D',
          operation: 'POST:/api/v1/invoices',
          payload: { total: 1000 },
          handler: async () => {
            stagedWrites.push('inv-rolled-back-D');
            throw new Error('Insufficient stock');
          },
        }),
      /Insufficient stock/,
    );
    assert.deepEqual(committedInvoices, ['inv-ok-C']);
    assert.equal(repo.peek(bid, 'idem-tx-fence-D')?.status, 'FAILED');
  });
});

describe('StockMovement ledger model', () => {
  it('validates movement types, rejects zero/fractional deltas, blocks query mutations, and indexes history/source', async () => {
    const valid = new StockMovement({
      businessId: new Types.ObjectId(),
      productId: new Types.ObjectId(),
      movementType: 'PURCHASE_IN',
      quantityDelta: 10,
      resultingQuantity: 34,
      sourceType: 'Purchase',
      sourceId: new Types.ObjectId(),
      actorStaffId: new Types.ObjectId(),
      reference: 'PO-2627-0001',
    });
    await valid.validate();

    const zeroDoc = new StockMovement({
      ...valid.toObject(),
      _id: new Types.ObjectId(),
      quantityDelta: 0,
    });
    await assert.rejects(() => zeroDoc.validate(), mongoose.Error.ValidationError);

    const fracDoc = new StockMovement({
      ...valid.toObject(),
      _id: new Types.ObjectId(),
      quantityDelta: 1.5,
    });
    await assert.rejects(() => fracDoc.validate(), mongoose.Error.ValidationError);

    // Append-only guarantees at model layer
    assert.deepEqual(StockMovement.schema.get('timestamps'), { createdAt: true, updatedAt: false });
    assert.equal(StockMovement.schema.get('versionKey'), false);
    assert.equal(StockMovement.schema.path('quantityDelta').options.immutable, true);
    assert.equal(StockMovement.schema.path('businessId').options.immutable, true);

    await assert.rejects(
      () => StockMovement.updateOne({ _id: valid._id }, { $set: { quantityDelta: 99 } }).exec(),
      /append-only/i,
    );
    await assert.rejects(() => StockMovement.deleteOne({ _id: valid._id }).exec(), /append-only/i);
    await assert.rejects(
      () => StockMovement.findOneAndUpdate({ _id: valid._id }, { $set: { reason: 'x' } }).exec(),
      /append-only/i,
    );
    await assert.rejects(
      () =>
        StockMovement.findOneAndReplace({ _id: valid._id }, {
          ...valid.toObject(),
          reason: 'x',
        } as never).exec(),
      /append-only/i,
    );

    // Document-level save() / deleteOne() / updateOne() on an existing document
    valid.isNew = false;
    await assert.rejects(() => valid.save(), /append-only/i);
    await assert.rejects(() => valid.deleteOne(), /append-only/i);
    await assert.rejects(() => valid.updateOne({ $set: { reason: 'tampered' } }), /append-only/i);

    // bulkWrite blocks mutating operations (updateOne, deleteOne, replaceOne)
    await assert.rejects(
      () =>
        StockMovement.bulkWrite([
          { updateOne: { filter: { _id: valid._id }, update: { $set: { reason: 'tampered' } } } },
        ]),
      /append-only/i,
    );
    await assert.rejects(
      () => StockMovement.bulkWrite([{ deleteOne: { filter: { _id: valid._id } } }]),
      /append-only/i,
    );

    const indexes = StockMovement.schema.indexes();
    assert.equal(
      indexes.some(([f]) => f.businessId === 1 && f.productId === 1 && f.occurredAt === -1),
      true,
    );
    assert.equal(
      indexes.some(([f]) => f.businessId === 1 && f.sourceType === 1 && f.sourceId === 1),
      true,
    );
  });
});

describe('Index manager diffing (safe non-destructive checks)', () => {
  it('detects conflicts on options, key order, TTL, sparse, collation; canonicalizes partialFilterExpression; refuses apply on conflict', async () => {
    const declared: DeclaredIndex[] = [
      { name: 'biz_sku_unique', key: { businessId: 1, sku: 1 }, options: { unique: true } },
      { name: 'biz_status', key: { businessId: 1, status: 1 }, options: {} },
      { name: 'biz_conflict', key: { businessId: 1, code: 1 }, options: { unique: true } },
      { name: 'biz_order', key: { businessId: 1, name: 1 }, options: {} },
      { name: 'biz_ttl', key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
      { name: 'biz_sparse', key: { businessId: 1, barcode: 1 }, options: { sparse: true } },
      {
        name: 'biz_partial',
        key: { businessId: 1, email: 1 },
        options: {
          unique: true,
          partialFilterExpression: { status: 'ACTIVE', email: { $type: 'string' } },
        },
      },
      {
        name: 'biz_collation',
        key: { businessId: 1, username: 1 },
        options: { unique: true, collation: { locale: 'en', strength: 2 } },
      },
    ];
    const existing = [
      { name: '_id_', key: { _id: 1 }, v: 2 },
      { name: 'biz_sku_unique', key: { businessId: 1, sku: 1 }, unique: true, v: 2 },
      { name: 'biz_conflict', key: { businessId: 1, code: 1 }, unique: false, v: 2 },
      { name: 'biz_order', key: { name: 1, businessId: 1 }, v: 2 },
      { name: 'biz_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 3600, v: 2 },
      { name: 'biz_sparse', key: { businessId: 1, barcode: 1 }, sparse: false, v: 2 },
      {
        name: 'biz_partial',
        key: { businessId: 1, email: 1 },
        unique: true,
        partialFilterExpression: { email: { $type: 'string' }, status: 'ACTIVE' },
        v: 2,
      },
      {
        name: 'biz_collation',
        key: { businessId: 1, username: 1 },
        unique: true,
        collation: { locale: 'en', strength: 3 },
        v: 2,
      },
      { name: 'legacy_custom_idx', key: { legacy: 1 }, v: 2 },
    ];

    const diff = compareModelIndexes('products', declared, existing);
    assert.deepEqual(diff.unchanged.map((i) => i.name).sort(), ['biz_partial', 'biz_sku_unique']);
    assert.deepEqual(
      diff.missing.map((i) => i.name),
      ['biz_status'],
    );
    assert.deepEqual(diff.conflicts.map((i) => i.name).sort(), [
      'biz_collation',
      'biz_conflict',
      'biz_order',
      'biz_sparse',
      'biz_ttl',
    ]);
    assert.deepEqual(
      diff.extra.map((i) => i.name),
      ['legacy_custom_idx'],
    );

    // applyMissingIndexes must refuse while conflicts exist
    await assert.rejects(
      () => applyMissingIndexes({} as mongoose.Model<unknown>, diff),
      /conflict/i,
    );
  });
});

describe('Server hardening: readiness, liveness & TRUST_PROXY validation', () => {
  it('rejects TRUST_PROXY=true and validates/normalizes explicit proxy settings', () => {
    assert.equal(parseTrustProxySetting('false'), false);
    assert.equal(parseTrustProxySetting('0'), false);
    assert.equal(parseTrustProxySetting('1'), 1);
    assert.equal(parseTrustProxySetting('loopback'), 'loopback');
    assert.equal(parseTrustProxySetting('loopback, uniquelocal'), 'loopback,uniquelocal');

    assert.throws(() => parseTrustProxySetting('true'), /TRUST_PROXY/);
    assert.throws(() => parseTrustProxySetting('0.0.0.0/0'), /TRUST_PROXY/);
    assert.equal(envSchema.safeParse({ TRUST_PROXY: 'true' }).success, false);
    assert.equal(envSchema.safeParse({ TRUST_PROXY: '1' }).success, true);
    assert.equal(envSchema.safeParse({ TRUST_PROXY: 'loopback,uniquelocal' }).success, true);
    assert.equal(envSchema.safeParse({ TRUST_PROXY: '0.0.0.0/0' }).success, false);
    assert.equal(envSchema.safeParse({ TRUST_PROXY: '99' }).success, false);
    assert.throws(() => createApp({ trustProxy: 'true' }), /TRUST_PROXY/);
  });

  it('ignores spoofed X-Forwarded-For when TRUST_PROXY is false', async () => {
    const app = createApp({
      trustProxy: 'false',
      registerExtraRoutes: (expressApp) => {
        expressApp.get('/__test_ip', (req, res) => {
          res.json({ ip: req.ip });
        });
      },
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/__test_ip`, {
        headers: { 'X-Forwarded-For': '203.0.113.99' },
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { ip: string };
      assert.equal(body.ip.includes('203.0.113.99'), false);
      assert.equal(body.ip, '127.0.0.1');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps /api/health as 200 liveness and returns 200 / 503 on /api/ready based on DB connectivity', async () => {
    let status: 'connected' | 'disconnected' = 'disconnected';
    const app = createApp({ databaseStatusProvider: () => status });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthBody = (await healthRes.json()) as { status: string; database: string };
      assert.equal(healthBody.status, 'ok');
      assert.equal(healthBody.database, 'disconnected');

      const notReadyRes = await fetch(`http://127.0.0.1:${port}/api/ready`);
      assert.equal(notReadyRes.status, 503);
      const notReadyBody = (await notReadyRes.json()) as { status: string; database: string };
      assert.equal(notReadyBody.status, 'not_ready');
      assert.equal(notReadyBody.database, 'disconnected');

      status = 'connected';
      const readyRes = await fetch(`http://127.0.0.1:${port}/api/ready`);
      assert.equal(readyRes.status, 200);
      const readyBody = (await readyRes.json()) as { status: string; database: string };
      assert.equal(readyBody.status, 'ready');
      assert.equal(readyBody.database, 'connected');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

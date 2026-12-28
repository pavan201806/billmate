import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose, { type ClientSession } from 'mongoose';
import { AppError } from '../utils/AppError';

export type MongoTransactionOptions = Parameters<ClientSession['startTransaction']>[0];

export interface RunInTransactionOptions {
  /**
   * Optional Mongoose transaction options (readConcern, writeConcern, readPreference, maxCommitTimeMS).
   */
  transactionOptions?: MongoTransactionOptions;
  /**
   * Explicitly pass an already-active session to participate in its existing transaction boundary
   * instead of creating a nested transaction.
   */
  existingSession?: ClientSession;
  /**
   * Injectable session factory for isolated unit testing without a live MongoDB server.
   */
  startSession?: () => Promise<ClientSession>;
}

const txContext = new AsyncLocalStorage<{ session: ClientSession }>();

/**
 * Returns the active ClientSession from the current AsyncLocalStorage transaction context, if any.
 */
export const getActiveTransactionSession = (): ClientSession | undefined => {
  return txContext.getStore()?.session;
};

/**
 * Executes a callback inside a single MongoDB replica-set or sharded-cluster transaction boundary.
 *
 * Delegates execution to the MongoDB driver's official `session.withTransaction()`, which implements
 * spec-compliant retries for `TransientTransactionError` and `UnknownTransactionCommitResult`
 * without rolling an unsafe manual retry loop.
 *
 * Transaction boundary rules:
 * - Real multi-document transactions require a MongoDB replica set (Atlas or `--replSet`) or sharded cluster.
 * - Always pass the provided `session` to every Mongoose read/write inside `fn`.
 * - Keep `fn` strictly limited to idempotent MongoDB operations — NEVER perform emails, HTTP calls,
 *   or mutate external JS state inside `fn`, because the driver may retry `fn` on transient errors.
 * - Do NOT start a nested transaction implicitly; pass `existingSession` explicitly to compose services.
 * - Cleanup (`endSession`) errors are logged safely and never swallow the primary operation error
 *   or falsely turn a committed transaction into a failure.
 */
export const runInTransaction = async <T>(
  fn: (session: ClientSession) => Promise<T>,
  options: RunInTransactionOptions = {},
): Promise<T> => {
  if (options.existingSession) {
    if (!options.existingSession.inTransaction()) {
      throw new AppError(
        500,
        'TRANSACTION_SESSION_INACTIVE',
        'Provided existingSession is not currently inside an active transaction.',
        undefined,
        false,
      );
    }
    return txContext.run({ session: options.existingSession }, () => fn(options.existingSession!));
  }

  // Guard against accidental nested transactions inside the same async execution tree.
  const activeStore = txContext.getStore();
  if (activeStore) {
    throw new AppError(
      500,
      'NESTED_TRANSACTION_NOT_ALLOWED',
      'Nested transactions are not allowed. Pass the active session explicitly via existingSession.',
      undefined,
      false,
    );
  }

  const sessionFactory = options.startSession ?? (() => mongoose.startSession());
  const session = await sessionFactory();

  let result!: T;
  let hasResult = false;
  let primaryError: unknown;
  let failed = false;

  try {
    await session.withTransaction(async () => {
      result = await txContext.run({ session }, () => fn(session));
      hasResult = true;
    }, options.transactionOptions);
  } catch (err) {
    failed = true;
    primaryError = err;
    if (session.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (abortErr) {
        const abortName = abortErr instanceof Error ? abortErr.name : 'UnknownError';
        console.warn(`[Transaction] Failed to abort transaction after error (${abortName}).`);
      }
    }
  } finally {
    try {
      await session.endSession();
    } catch (endErr) {
      const endName = endErr instanceof Error ? endErr.name : 'UnknownError';
      console.warn(`[Transaction] Failed to end MongoDB session (${endName}).`);
    }
  }

  if (failed) {
    throw primaryError;
  }

  if (!hasResult) {
    throw AppError.internal('Transaction completed without returning a callback result.');
  }

  return result;
};

export const withTransaction = runInTransaction;

# Phase 3 — Task 1: Shared Backend Infrastructure

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`  
**Scope:** Infrastructure only. No business APIs (`products`, `customers`, `invoices`, `payments`, `purchases`, `stock-audits`, `returns`) were implemented; no frontend, Stitch source, or auth contract changes were made.

---

## 1. Files Created and Modified

**Created:**

- `server/src/database/transaction.ts` — `runInTransaction` / `withTransaction` helper delegating to MongoDB driver's official `session.withTransaction()`, with `AsyncLocalStorage` nested-transaction guard and non-swallowing cleanup.
- `server/src/models/Counter.ts` — Business-scoped `Counter` model (`counters` collection) with allowlisted `COUNTER_KEYS` and unique `{ businessId, key, period }` index.
- `server/src/services/counter.service.ts` — `createCounterService`, `counterService`, `formatDocumentReference` with strict Zod validation and bounded first-time upsert `E11000` race retry.
- `server/src/models/IdempotencyKey.ts` — Business-scoped `IdempotencyKey` model (`idempotency_keys` collection) with unique `{ businessId, key }`, TTL `{ expiresAt }` (`expireAfterSeconds: 0`), `lockToken` fencing field, and `toJSON` secret stripping.
- `server/src/services/idempotency.service.ts` — `createIdempotencyService`, `idempotencyService`, `computeRequestFingerprint`, `sanitizeIdempotencyValue`.
- `server/src/models/StockMovement.ts` — Append-only `StockMovement` ledger model (`stock_movements` collection) with query-level mutation/delete blocking.
- `server/src/database/indexManager.ts` — Safe non-destructive index diff & missing-index creation helper (compares key order, `unique`, `sparse`, `expireAfterSeconds`, canonicalized `partialFilterExpression`, and canonicalized `collation`).
- `server/src/scripts/syncIndexes.ts` — Explicit CLI index inspection/creation script (`--check` / `--dry-run` / `--apply`) forcing `autoIndex: false` on connect.
- `server/tests/phase3-infra.test.ts` — Unit & mocked-session tests for all Task 1 components.

**Modified:**

- `server/src/models/index.ts` — Exported `Counter`, `IdempotencyKey`, and `StockMovement`.
- `server/src/database/mongoose.ts` — Added optional `ConnectDatabaseOptions` (`autoIndex` override) while keeping production default `autoIndex: false`.
- `server/src/config/env.ts` — Added strictly validated `TRUST_PROXY` (`parseTrustProxySetting`, rejects `'true'`) and `IDEMPOTENCY_TTL_HOURS` (default `24`).
- `server/src/app.ts` — Configured explicit `trust proxy` (plus optional validated `trustProxy` option on `createApp`), preserved `GET /api/health`, added `GET /api/ready` with injectable `databaseStatusProvider`.
- `server/package.json` — Added `db:indexes:check` and `db:indexes:sync` npm scripts.
- `server/.env.example` — Documented `TRUST_PROXY` and `IDEMPOTENCY_TTL_HOURS`.

---

## 2. Transaction Helper Usage (`server/src/database/transaction.ts`)

```ts
import { runInTransaction } from '../database/transaction';

const result = await runInTransaction(async (session) => {
  const { seq } = await counterService.nextSequence(businessId, 'INVOICE', {
    period: '2627',
    session,
  });
  // Pass `session` to every Mongoose read/write inside this boundary.
  return { seq };
});
```

- **Driver retry delegation:** Delegates to MongoDB driver's official `session.withTransaction()`, which implements spec-compliant retries for `TransientTransactionError` and `UnknownTransactionCommitResult` without rolling a custom manual retry loop.
- **Transaction boundary rules:**
  - Real multi-document transactions require a MongoDB **replica set** (MongoDB Atlas or local `mongod --replSet rs0`) or **sharded cluster**.
  - Always pass `session` to every Mongoose query inside the callback.
  - Keep callbacks strictly limited to idempotent MongoDB operations — never send emails, call external HTTP services, or mutate outer JS state inside `fn`, because the driver may retry `fn` on transient errors.
  - Do not implicitly nest transactions (`AsyncLocalStorage` rejects nested calls with `NESTED_TRANSACTION_NOT_ALLOWED`, including when entered via `existingSession`). To compose service methods, pass `{ existingSession: session }` explicitly.
  - `endSession()` failures are logged safely and never swallow the primary operation error or falsely mark a committed transaction as failed.

---

## 3. Counter Service Usage (`server/src/services/counter.service.ts`)

- Allowed keys (`COUNTER_KEYS`): `'INVOICE' | 'PAYMENT' | 'PURCHASE' | 'AUDIT' | 'RETURN' | 'REFUND' | 'CUSTOMER'`. Arbitrary/client-controlled names are rejected with `400 INVALID_COUNTER_KEY`.
- Allowed periods: `'GLOBAL'`, 4-digit year/FY (`'2627'`), or 6-digit month (`'202612'`).
- Uses atomic `Counter.findOneAndUpdate({ businessId, key, period }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true, session })`.
- **Upsert duplicate-key race handling (tx vs non-tx separated):**
  - **Without a transaction session (`!options.session`):** Safely retries bare `E11000` (code `11000`) duplicate-key races caused by simultaneous first-time increments up to `maxDuplicateKeyRetries` (default `5`), throwing `409 COUNTER_ALLOCATION_CONFLICT` if exhausted. Non-`11000` errors propagate immediately.
  - **With a transaction session (`Boolean(options.session)`):** Executes **exactly once** and NEVER retries locally inside the same session, because MongoDB may have aborted the transaction server-side. All errors (bare `E11000` and `TransientTransactionError`-labeled errors) propagate directly to the outer transaction boundary (`runInTransaction` / `session.withTransaction()`), which cleanly aborts or retries the complete transaction.
- Helper: `formatDocumentReference('INV', '2627', 1)` → `'INV-2627-0001'`; `formatDocumentReference('CUST', 'GLOBAL', 7)` → `'CUST-0007'`.

---

## 4. Idempotency Service Usage (`server/src/services/idempotency.service.ts`)

- **Business-wide uniqueness scope (intentional):** `{ businessId: 1, key: 1 }` is intentionally scoped per business (not per staff user or per endpoint) so retries or duplicate submissions across POS terminals/staff inside the same business cannot execute the same client-generated key twice, while different businesses remain completely isolated.
- **Request fingerprint:** Canonical sorted-key JSON serialized and hashed via SHA-256 (`computeRequestFingerprint`), handling `Date`, `Types.ObjectId`, and circular references safely. Raw payloads are never persisted; authentication endpoints carrying credentials must not use idempotency keys.
- **State machine & concurrency protection:**
  - New key → atomic insert as `PROCESSING` with a CSPRNG `lockToken` (`ACQUIRED`). Concurrent callers hit unique index `E11000`.
  - Active `PROCESSING` lease (`lockedAt > now - processingLeaseMs`, default `120_000` ms) → throws `409 IDEMPOTENCY_IN_PROGRESS` (or `409 IDEMPOTENCY_KEY_REUSED` if operation/payload differs). Never reclaimed while lease is active, even if `expiresAt <= now`.
  - Matching `COMPLETED` key → returns cached `{ replayed: true, statusCode, body }`.
  - Different operation or payload hash on an active key (including `FAILED`) → throws `409 IDEMPOTENCY_KEY_REUSED`.
  - `FAILED` key with matching payload → atomically reclaimed for retry (`expectedStatus: 'FAILED'`, `expectedLockToken`).
  - Stale `PROCESSING` key (`lockedAt <= now - processingLeaseMs`) → atomically reclaimed with a brand-new `lockToken` so crashed workers do not permanently lock keys.
  - Expired non-active-lease key (`expiresAt <= now`) → explicitly reclaimed immediately without relying on MongoDB's background TTL thread.
- **Fencing token (`lockToken`) & stale-worker transaction safety:**
  - `complete()` and `fail()` filter on `{ businessId, key, status: 'PROCESSING', lockToken }` so a stalled previous worker cannot overwrite or fail a record reclaimed by another worker.
  - **Critical limitation of non-transactional `execute()`:** A fencing token checked only before or after `handler()` **cannot** prevent a stalled worker from completing un-transacted DB writes or external HTTP side effects after its lease expires.
  - **Required pattern for mutating business APIs — `executeInTransaction()`:**
    1. Calls `begin()` to acquire `{ status: 'PROCESSING', lockToken }` (or return `REPLAY` immediately).
    2. Opens a single MongoDB transaction via `runInTransaction()`:
       - Calls `assertLockOwnership(businessId, key, lockToken, session)` (`findOneAndUpdate` matching `lockToken` and refreshing `lockedAt`) **inside `session` before any business write**, acquiring a MongoDB write lock on the idempotency doc for the lifetime of the transaction so concurrent reclaimers hit a write conflict instead of stealing ownership mid-commit.
       - Runs `handler(session)` with every DB write bound to `session`.
       - Calls `complete(..., session, lockToken)` **inside the same transaction**. If ownership was lost at any point, throws `409 IDEMPOTENCY_LOCK_LOST`, **aborting and rolling back all business writes** in `session`.
    3. On any non-`IDEMPOTENCY_LOCK_LOST` failure, safely transitions the record to `FAILED` (scoped to the original `lockToken`) so retry succeeds cleanly.
    - Note: Handlers must still avoid non-idempotent external side effects (emails/webhooks/third-party charges) inside `handler(session)` because MongoDB's `session.withTransaction()` can retry on transient conflicts; publish external side effects after commit via an outbox or post-commit step.
- **Secret protection:** `sanitizeIdempotencyValue` recursively strips sensitive keys (`password`, `passwd`, `token`, `secret`, `cookie`, `authorization`, `apiKey`, `privateKey`, `credential`, `hash`, `cvv`, `pin`, `otp`, `ssn`, `csrf`), handles `Date`/`ObjectId`/circular references safely, and `IdempotencyKey`'s `toJSON` transform strips `lockToken` and `requestHash`.
- **Expiration:** Controlled by `IDEMPOTENCY_TTL_HOURS` (default `24`).

---

## 5. `StockMovement` Schema (`server/src/models/StockMovement.ts`)

- Collection: `stock_movements` (append-only: `timestamps: { createdAt: true, updatedAt: false }`, `versionKey: false`, every field `immutable: true`).
- **Model-layer append-only enforcement:**
  - `pre('save')` rejects re-saving any existing document (`!this.isNew`).
  - `pre()` hooks block `updateOne` and `deleteOne` on **both** document and query middleware (`{ document: true, query: true }`), plus `updateMany`, `findOneAndUpdate`, `findOneAndReplace`, `replaceOne`, `deleteMany`, and `findOneAndDelete`.
  - `StockMovement.bulkWrite()` is wrapped to permit append-only `insertOne` operations only and reject `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, and `deleteMany`.
  - `insertMany()` remains permitted for batched append-only ledger inserts (validated by schema; duplicate `_id` rejected by MongoDB).
  - **Remaining limitation:** Direct native driver calls bypassing Mongoose (`StockMovement.collection.*`, Atlas UI, `mongosh`) cannot be blocked by application hooks. Enforce MongoDB RBAC (`insert` + `find` only on `stock_movements`) for the production application DB user.
- Movement types:
  - `OPENING_STOCK` — records initial stock when a product is created with opening stock > 0 so `sum(quantityDelta) === availableStock` holds from creation.
  - `SALE_OUT` — deducts sold quantity (`sourceType: 'Invoice'`).
  - `SALE_CANCEL_IN` — restores quantity when a finalized invoice is cancelled (`sourceType: 'Invoice'`), keeping cancellations distinct from customer returns (`RETURN_RESTOCK_IN` / `SalesReturn`).
  - `PURCHASE_IN` — adds received supplier purchase quantity (`sourceType: 'Purchase'`).
  - `AUDIT_ADJUSTMENT` — applies signed reconciliation deltas from physical stock audits (`sourceType: 'StockAudit'`).
  - `RETURN_RESTOCK_IN` — adds restockable returned quantity (`sourceType: 'SalesReturn'`).
- Source types: `Product`, `Invoice`, `Purchase`, `StockAudit`, `SalesReturn`.
- Required validated fields: `businessId`, `productId`, `movementType`, `quantityDelta` (non-zero safe integer), `resultingQuantity` (non-negative safe integer), `sourceType`, `sourceId`, `actorStaffId`, `occurredAt`. Optional: `reference`, `reason`, `metadata`.
- Indexes:
  - `{ businessId: 1, productId: 1, occurredAt: -1, createdAt: -1 }`
  - `{ businessId: 1, sourceType: 1, sourceId: 1 }`
  - `{ businessId: 1, movementType: 1, occurredAt: -1 }`

---

## 6. Safe Index Synchronization (`server/src/scripts/syncIndexes.ts`)

- Automatic index creation remains **disabled in production** (`autoIndex: env.NODE_ENV !== 'production'` in `server/src/database/mongoose.ts`).
- `syncIndexes.ts` explicitly passes `{ autoIndex: false }` to `connectDatabase()` so `--check` and `--dry-run` are **strictly read-only even in development mode**.
- Commands:
  - Inspect only (read-only): `npm run db:indexes:check --prefix server`
  - Create missing indexes only: `npm run db:indexes:sync --prefix server`
- **Safety guarantees:**
  - No code path calls `dropIndex`, `dropIndexes`, or Mongoose `syncIndexes()`. Extra indexes are logged as `[EXTRA]` and preserved.
  - Compares key specification & key order plus `unique`, `sparse`, `expireAfterSeconds`, canonicalized `partialFilterExpression`, and canonicalized `collation`.
  - On conflicts, prints `[CONFLICT]`, skips creating missing indexes on the conflicting collection (`applyMissingIndexes` also throws if `diff.conflicts.length > 0`), and exits with code `1`.
  - Handles collections that do not exist yet (`NamespaceNotFound` code `26`).

---

## 7. Health, Readiness & Trust Proxy

- **`TRUST_PROXY` (`server/src/config/env.ts`):** Defaults to `false`. Accepts only `'false'`, an explicit integer hop count (`0–5`; `0` normalizes to `false`), or comma-separated `loopback` / `linklocal` / `uniquelocal` (normalized lowercase, whitespace stripped).
- **`TRUST_PROXY=true` is rejected:** Unbounded proxy trust lets untrusted direct clients spoof `X-Forwarded-For`, falsifying `req.ip` and bypassing IP-based rate limiters (`express-rate-limit`).
- **`GET /api/health` (liveness):** Unchanged contract — always `200 { status: 'ok', service, database, timestamp }`.
- **`GET /api/ready` (readiness):** Returns `200 { status: 'ready', service, database: 'connected', timestamp }` when MongoDB is connected, or `503 { status: 'not_ready', service, database, timestamp }` when unavailable. Never exposes credentials or internal errors.

---

## 8. Environment Variables Added

- `TRUST_PROXY` (optional, default `false`; `'true'` rejected)
- `IDEMPOTENCY_TTL_HOURS` (optional, default `24`, range `1–168`)

---

## 9. Test Coverage & Verification Limitations

- **Unit & mocked-session tests (`server/tests/phase3-infra.test.ts`):** Cover `runInTransaction` (commit, transient retry delegation, abort, `endSession` cleanup error safety, nesting guard, `existingSession`), `Counter` (index, isolation, validation, bounded `E11000` retry, session forwarding, labeled transient pass-through), `IdempotencyKey` (index, `toJSON`, simultaneous `Promise.all` claim, replay, mismatch rejection, `FAILED` retry, stale `PROCESSING` lease reclaim, active lease protection, fencing token lockout, explicit expiry, cross-business isolation, circular/ObjectId canonicalization, secret stripping), `StockMovement` (validation, immutability, query mutation blocking, indexes), `compareModelIndexes` / `applyMissingIndexes`, `TRUST_PROXY` validation + HTTP spoofed `X-Forwarded-For` test, and `/api/health` + `/api/ready`.
- **Not verified in this workspace (external requirement):** Live MongoDB **replica-set** integration verification (real multi-document transaction commit/rollback, real `TransientTransactionError` / `UnknownTransactionCommitResult` behavior, concurrent multi-process `Counter` upserts, concurrent multi-process `IdempotencyKey` races, TTL background deletion, and live `syncIndexes.ts` execution against Atlas or local `mongod --replSet`). No local `mongod` or `server/.env` is provisioned here.

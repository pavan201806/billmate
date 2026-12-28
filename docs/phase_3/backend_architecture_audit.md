# Phase 3 — Backend Architecture Audit

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop` (HEAD: `f667f82`)  
**Scope:** Read-only audit of `server/` as of Phase 2 completion. Distinguishes **implemented** components from **gaps/missing pieces** required for Phase 3.

---

## 1. Runtime & Bootstrap (`server/package.json`, `server/src/`)

| Component            | File                   | Implemented Status | Notes for Phase 3                                                                                                                                                                                                                                                                    |
| -------------------- | ---------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Entry point          | `server/src/server.ts` | Implemented        | Calls `connectDatabase()`, logs warning if `JWT_ACCESS_SECRET` unset, binds `app.listen(env.PORT)`, handles `SIGINT`/`SIGTERM` graceful shutdown via `disconnectDatabase()`. In non-production, startup continues even if MongoDB fails to connect.                                  |
| Express app factory  | `server/src/app.ts`    | Implemented        | `createApp(options)` accepts `{ auth, registerExtraRoutes }`. Mounts `helmet()`, `cors({ credentials: true })`, `cookieParser()`, `express.json({ limit: '1mb' })`, `GET /api/health`, `app.use('/api/v1/auth', createAuthRouter(options.auth))`, `notFoundHandler`, `errorHandler`. |
| Reverse-proxy trust  | `server/src/app.ts`    | **Missing**        | `trust proxy` is not configured. Required in production behind Nginx/Render/Railway/ALB so `req.ip` and `express-rate-limit` identify real client IPs instead of the proxy.                                                                                                          |
| Health check         | `server/src/app.ts`    | Implemented        | `GET /api/health` returns `{ status: 'ok', service, database, timestamp }`. Does not return `503` when DB is disconnected — consider adding a `/api/ready` readiness check before production.                                                                                        |
| TypeScript & tooling | `server/package.json`  | Implemented        | Node `>=20`, Express `^4.21.2`, Mongoose `^8.12.1`, Zod `^3.24.2`, Argon2 `^0.45.3`, `jsonwebtoken` `^9.0.3`, `helmet` `^9.0.0`, `express-rate-limit` `^8.7.6`. Scripts: `dev`, `build`, `start`, `typecheck`, `lint`, `test` (`node --import tsx --test tests/*.test.ts`), `seed`.  |

> **Important Dependency Discrepancy:** `server/package.json` pins **Zod v3** (`^3.24.2`), while `client/package.json` pins **Zod v4** (`^4.6.7`). Shared validation rules (e.g., `z.email()` in Zod v4 vs `z.string().email()` in Zod v3, `z.enum(..., { message })` vs `errorMap`) cannot be blindly copy-pasted between client and server without adapting syntax or aligning versions.

---

## 2. Environment Configuration (`server/src/config/env.ts`)

All env variables are validated at module load time with Zod (`envSchema.safeParse(process.env)`), exiting with code `1` on invalid config:

- **App / CORS:** `NODE_ENV`, `PORT` (`5000`), `CLIENT_ORIGIN` (`http://localhost:5173`), `ALLOWED_ORIGINS` (comma-separated allowlist).
- **Database:** `MONGODB_URI` (optional in dev/test; required in `production`; must start with `mongodb://` or `mongodb+srv://`).
- **JWT:** `JWT_ACCESS_SECRET` (min 32 chars; required in `production`), `JWT_ACCESS_EXPIRES_IN` (`15m`), `JWT_ISSUER` (`billmate-api`), `JWT_AUDIENCE` (`billmate-client`).
- **Session / Reset:** `SESSION_IDLE_TIMEOUT_MINUTES` (`30`), `REMEMBER_TERMINAL_HOURS` (`12`), `SESSION_ABSOLUTE_MAX_HOURS` (`24`), `RESET_TOKEN_EXPIRY_MINUTES` (`30`).
- **Cookies:** `REFRESH_COOKIE_NAME` (`bm_rt`), `CSRF_COOKIE_NAME` (`bm_csrf`), `COOKIE_SAME_SITE` (`lax`), `COOKIE_SECURE`, `COOKIE_DOMAIN` (rejects `SameSite=none` with `COOKIE_SECURE=false`).
- **Local state:** Only `server/.env.example` exists in repo; live `server/.env` and MongoDB Atlas credentials are not provisioned in this workspace.

---

## 3. Database Connection (`server/src/database/mongoose.ts`)

- Configures `mongoose.set('strictQuery', true)`, `serverSelectionTimeoutMS: 10000`, and `autoIndex: env.NODE_ENV !== 'production'`.
- Exports `connectDatabase`, `disconnectDatabase`, `getDatabaseStatus`.
- **Gap for Phase 3:** No reusable **transaction helper** (e.g., `withTransaction(fn)` wrapping `mongoose.startSession()` + `session.withTransaction(...)`) exists yet. Also, because `autoIndex` is disabled in production, Phase 3 needs an explicit index-sync script (`syncIndexes()`) run during deployment.
- **Standalone vs Replica Set:** MongoDB multi-document transactions require a replica set (MongoDB Atlas provides this by default; local `mongod` must run with `--replSet rs0`).

---

## 4. Existing Mongoose Models (`server/src/models/`)

Exported from `server/src/models/index.ts`. **Do not duplicate any of these in Phase 3.**

| Model                | Collection              | Tenant Field             | Key Indexes & Security Rules                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Business`           | `businesses`            | `_id` (is the tenant)    | Unique `code` (uppercase). `status: 'ACTIVE' \| 'SUSPENDED'`. Already contains embedded `settings: { idleTimeoutMinutes, rememberTerminalHours }`.                                                                                                                                                                                                |
| `Role`               | `roles`                 | `businessId` (immutable) | Unique `{ businessId: 1, key: 1 }`. `key` in `['OWNER', 'BILLING', 'INVENTORY']`. Stores `defaultPermissions: PermissionCode[]`.                                                                                                                                                                                                                  |
| `StaffUser`          | `staff_users`           | `businessId` (immutable) | Unique `{ businessId: 1, username: 1 }`; global unique partial index on `email` when string; `{ businessId: 1, status: 1 }`. `passwordHash` uses `select: false` and is stripped in `toJSON`/`toObject`. Holds `grantedPermissions` / `revokedPermissions` overrides, lockout fields (`failedLoginAttempts`, `lockedUntil`), `passwordChangedAt`. |
| `Session`            | `sessions`              | `businessId` (immutable) | Unique `refreshTokenHash` (`select: false`); `previousTokenHash` (`select: false`) + `previousTokenGraceUntil`; `{ businessId: 1, staffUserId: 1, revokedAt: 1 }`; TTL index `{ expiresAt: 1 }` with `expireAfterSeconds: 604800` (7 days retention).                                                                                             |
| `PasswordResetToken` | `password_reset_tokens` | `businessId` (immutable) | Unique `tokenHash` (`select: false`); `{ staffUserId: 1, usedAt: 1 }`; TTL `{ expiresAt: 1 }` with `expireAfterSeconds: 86400` (24h).                                                                                                                                                                                                             |
| `AuditLog`           | `audit_logs`            | `businessId` (immutable) | Every field marked `immutable: true`, `updatedAt: false`, `versionKey: false`. Categories: `'AUTH' \| 'STAFF' \| 'BILLING' \| 'PAYMENT' \| 'INVENTORY' \| 'SETTINGS'`. Indexes: `{ businessId: 1, createdAt: -1 }`, `{ businessId: 1, category: 1, createdAt: -1 }`.                                                                              |

---

## 5. Authentication Module (`server/src/modules/auth/`)

Clean layered architecture — **ideal template to replicate for all Phase 3 modules**:

- `auth.constants.ts` — Defines `ROLE_KEYS` (`OWNER`, `BILLING`, `INVENTORY`), `ROLE_LABELS`, all 12 `ALL_PERMISSIONS`, `ROLE_DEFAULT_PERMISSIONS`, `resolveEffectivePermissions()`, `hasPermission()`.
- `auth.schemas.ts` — Zod validation schemas for login, forgot/reset/change password, session ID param, and seed provisioning.
- `auth.repository.ts` — Interface `AuthRepository` + `mongooseAuthRepository` implementation. Every tenant query scopes strictly by `businessId` and validates `mongoose.isValidObjectId`.
- `auth.service.ts` — Business rules: 5-attempt lockout (15 min), 10s refresh rotation grace window, refresh-token reuse attack revocation, single-use reset tokens, generic forgot-password message, password-change session revocation.
- `auth.controller.ts` — Thin HTTP handlers setting/clearing `bm_rt` (HttpOnly, path `/api/v1/auth`) and `bm_csrf` (readable double-submit cookie, path `/`).
- `auth.routes.ts` — Mounts 10 endpoints under `/api/v1/auth`:
  - `GET /csrf`
  - `POST /login` (rate-limited, `originCheck`, `csrfProtection`, validated)
  - `POST /refresh` (rate-limited, `originCheck`, `csrfProtection`)
  - `POST /logout` (`originCheck`, `csrfProtection`)
  - `POST /forgot-password` (rate-limited, `originCheck`, validated)
  - `POST /reset-password` (rate-limited, `originCheck`, validated)
  - `GET /me` (`requireAuth`)
  - `POST /change-password` (`requireAuth`, rate-limited, `originCheck`, validated)
  - `GET /sessions` (`requireAuth`)
  - `DELETE /sessions/:sessionId` (`requireAuth`, `originCheck`, validated)

**Reusable pattern:** Keeping `Repository` interface + Mongoose impl + `inMemoryRepo` test double + `Service` + `Controller` + `Routes` makes Phase 3 modules fast to test and cleanly decoupled.

---

## 6. Reusable Middleware & Utilities (`server/src/`)

- `middleware/requireAuth.ts` — Verifies Bearer HS256 JWT (`iss`, `aud`, `exp`), loads live `Session`, `Business`, `StaffUser`, `Role`, enforces idle timeout (`rememberTerminal` aware), rejects suspended business / inactive user / pre-password-change tokens, resolves effective permissions, attaches `req.auth: AuthContext`.
- `middleware/requirePermission.ts` — `requirePermission(code)` and `requireAnyPermission(codes[])`, honoring `app:full_access`.
- `middleware/csrf.ts` — Timing-safe double-submit cookie check (`bm_csrf` cookie vs `x-csrf-token` header). Currently applied to cookie-authenticated `/login`, `/refresh`, `/logout`.
- `middleware/originCheck.ts` — Rejects `Sec-Fetch-Site: cross-site`, `Origin: null`, and origins outside `getAllowedOrigins()`.
- `middleware/rateLimiters.ts` — `createAuthRateLimiters` using `express-rate-limit` (in-memory store; **note:** needs Redis/shared store if running multiple server instances in production).
- `middleware/validate.ts` — `validateRequest({ body, query, params })` returning `400 VALIDATION_ERROR` with field-path map.
- `middleware/errorHandler.ts` — Handles `AppError`, `ZodError`, Mongo duplicate key (`11000` → `409 DUPLICATE_RESOURCE`), malformed JSON (`400 INVALID_JSON`), and hides stack traces in production.
- `services/audit.service.ts` — `sanitizeAuditMetadata()` strips keys matching `/password|token|secret|cookie|authorization|hash/i`. **Note:** Phase 3 should add a reusable `writeAuditLog()` helper usable by all services (currently only lives inside `auth.repository.ts`).
- `config/mailer.ts` — `Mailer` interface + `ConsoleMailerAdapter` (throws in `production`; real SMTP/provider adapter is not yet implemented).
- `utils/AppError.ts`, `utils/jwt.ts`, `utils/password.ts` (Argon2id), `utils/token.ts` (CSPRNG + SHA-256 + timing-safe compare), `utils/device.ts`.

---

## 7. Seed Script & Existing Test Coverage

- **Seed script (`server/src/scripts/seed.ts`):** Idempotently creates `Business`, 3 `Role` documents (`OWNER`, `BILLING`, `INVENTORY`), initial `OWNER` `StaffUser`, and `OWNER_PROVISIONED` `AuditLog` from `SEED_*` env vars. Supports `--dry-run`. Does not yet run inside a MongoDB transaction and does not seed sample business catalog/customer data (intentionally).
- **Existing tests (`server/tests/` — 38 tests across 7 suites, all passing):**
  - `auth-api.test.ts` (12 tests using `inMemoryAuthRepo` — NOT live MongoDB!)
  - `auth-constants.test.ts` (3 tests)
  - `jwt.test.ts` (3 tests)
  - `mongoose-models.test.ts` (4 schema/index inspection tests — no live DB)
  - `password.test.ts` (4 Argon2id tests)
  - `token.test.ts` (3 tests)
  - `validation.test.ts` (9 Zod tests)
- **Testing gap:** **Zero live MongoDB or replica-set transaction tests exist today.** All integration tests run against `inMemoryAuthRepo`. Phase 3 requires real MongoDB replica-set tests (e.g., local replica-set `mongod` or `mongodb-memory-server` with `MongoMemoryReplSet` — not yet installed) to verify atomic transactions, unique indexes, and concurrency.

---

## 8. Summary of What Already Exists vs. What Phase 3 Must Add

**Already Implemented & Ready to Reuse:**

- Auth APIs, JWT/Refresh/CSRF/Origin security, Argon2id hashing, `requireAuth`, `requirePermission` / `requireAnyPermission`.
- 6 core models: `Business`, `Role`, `StaffUser`, `Session`, `PasswordResetToken`, `AuditLog`.
- `AppError`, `validateRequest`, `errorHandler`, `sanitizeAuditMetadata`, repository-injection architecture.

**Missing / Must Be Added in Phase 3:**

- `withTransaction` helper & replica-set test harness.
- Explicit production index-sync script (`syncIndexes`).
- `trust proxy` configuration & optional readiness endpoint (`/api/ready`).
- Reusable counter/sequence generator for atomic invoice/purchase/return/audit/refund numbers (`INV-YYYY-XXXX`, `PO-...`, `RET-...`, `REF-...`, `AUD-...`).
- Idempotency-key middleware/collection for financial & inventory write endpoints.
- All business domain models, repositories, services, controllers, and routes (none exist yet).
- Global business API rate limiter (in addition to auth limiters).
- Production email adapter (replacing `ConsoleMailerAdapter`).

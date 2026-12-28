# Phase 3 — Testing, Deployment Readiness & Acceptance Criteria

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Status:** Planning baseline (not yet executed).

---

## 1. Existing Test Coverage vs. Phase 3 Requirements

| Layer                  | Currently Exists                                                                         | Phase 3 Gaps to Close                                                                                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server unit tests      | 26 tests (`auth-constants`, `jwt`, `mongoose-models`, `password`, `token`, `validation`) | Add tests for `money`/`gst` integer-paise math, `pagination`/regex escaping, `idempotency`, `reconcile` helpers.                                                                                                         |
| Server API integration | 12 tests in `auth-api.test.ts` (uses `inMemoryAuthRepo`)                                 | **Zero live MongoDB tests exist.** Add real replica-set integration tests for every business module + transactions + concurrency.                                                                                        |
| Client unit / UI tests | 77 tests across 15 Vitest files (all passing)                                            | Update/add MSW or mocked-API tests for loading, empty, error (`409` stale stock, `409` insufficient stock, `429`), retry, and live server sync.                                                                          |
| Cross-tenant security  | Auth-only isolation test in `auth-api.test.ts`                                           | Add systematic cross-business IDOR suite covering **every** new collection (`products`, `customers`, `invoices`, `payments`, `purchases`, `stock_audits`, `sales_returns`, `refunds`, `staff`, `reports`, `audit_logs`). |
| Concurrency / Race     | Refresh rotation grace window only                                                       | Add `Promise.all` parallel replica-set tests for: last-unit POS sale, double-payment on same invoice, double-receive PO, double-finalize audit, concurrent sales return qty cap, last-OWNER deactivation.                |

---

## 2. Required Test Harness & Strategy

- **Unit tests:** Keep running fast via `node --import tsx --test`.
- **Replica-set integration tests:** Provision either `mongodb-memory-server` (`MongoMemoryReplSet`, single-node replica set for CI) **or** a dedicated `MONGODB_TEST_URI` pointing to a staging replica set/Atlas free cluster. Never point tests at production DB.
- **Database hygiene:** Drop/reset collections between test suites; verify all unique indexes are actually built (`await Model.syncIndexes()`) before running duplicate/idempotency tests.

---

## 3. Environment Variables (Phase 3 Additions)

Existing `server/.env.example` vars remain unchanged (`PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `ALLOWED_ORIGINS`, `MONGODB_URI`, `JWT_*`, `SESSION_*`, `RESET_TOKEN_EXPIRY_MINUTES`, `REFRESH_COOKIE_NAME`, `CSRF_COOKIE_NAME`, `COOKIE_*`, `SEED_*`).

**Recommended Phase 3 additions:**

- `TRUST_PROXY` (e.g., `1` behind Nginx/ALB/Render; `false` in local dev)
- `BUSINESS_DEFAULT_TIMEZONE` (default `Asia/Kolkata` for `businessDateKey` consistency)
- `IDEMPOTENCY_TTL_HOURS` (default `24`)
- `API_RATE_LIMIT_PER_MINUTE` (default `180`)
- `MAIL_PROVIDER` (`console` | `smtp` | `resend` | `ses`) + provider credentials (required in `production` since `ConsoleMailerAdapter` throws when `NODE_ENV=production`)
- Optional `REDIS_URL` if horizontally scaling `express-rate-limit` across multiple Node instances.
- Optional `MONGODB_TEST_URI` for CI replica-set integration suite.

---

## 4. Migration, Seeding & Backup Strategy

- **Initial provisioning:** Keep `server/src/scripts/seed.ts` strictly for creating `Business`, 3 `Role` docs, and initial `OWNER` `StaffUser`. Wrap in `withTransaction` in Task 11.
- **Optional demo seed (dev/staging only):** Separate `server/src/scripts/seedDemo.ts` (refuses to run when `NODE_ENV === 'production'`) to load realistic catalog, customers, and opening invoices so staging mirrors Phase 2 screens cleanly.
- **Index deployment:** Because `server/src/database/mongoose.ts` sets `autoIndex: env.NODE_ENV !== 'production'`, run `npm run db:sync-indexes --prefix server` during every deployment **before** switching traffic.
- **Backup & Recovery (MongoDB Atlas):**
  - Enable automated continuous/scheduled snapshots (minimum daily backups + point-in-time recovery on M10+ clusters).
  - Document and test a restore drill into a fresh staging database prior to production launch.
  - Because `invoices`, `payments`, `credit_adjustments`, `refunds`, `stock_movements`, `stock_adjustments`, and `audit_logs` are append-only, point-in-time recovery + `reconcile.ts` guarantees financial auditability.
- **Production deployment checklist:**
  - Verify `server/` `npm audit` findings (previously noted: 3 vulnerabilities — 1 high, 2 critical) before going live.
  - Enforce HTTPS-only, `COOKIE_SECURE=true`, explicit `ALLOWED_ORIGINS`, real `Mailer` provider, `TRUST_PROXY=1`.
  - Add `/api/ready` checking MongoDB `readyState === 1`.
  - Add structured request logging (request ID, method, route, status, duration, `businessId`, `userId` — **never** bodies with passwords/tokens).
  - Enable frontend route-level `React.lazy()` code splitting to eliminate Vite's >500 kB bundle warning.

---

## 5. Unresolved Decisions (Confirm Before Coding Task 1)

1. **Zod version alignment:** Upgrade `server/` from Zod v3 to v4 (to match `client/`) or keep v3 and write server schemas in v3 syntax?
2. **Replica-set test runner:** Install `mongodb-memory-server` as a dev dependency, require Docker (`mongo:7 --replSet rs0`), or use a dedicated Atlas test URI?
3. **Business settings storage:** Extend embedded `Business.settings` (recommended) vs. separate `business_settings` collection?
4. **Customer opening balances:** Keep `openingBalancePaise` on `customers` vs. seed opening balances as historical invoices?
5. **Return/refund permissions:** Reuse `billing:cancel_adjust` (no RBAC schema migration) vs. introduce dedicated `returns:create` and `refunds:process` permissions?
6. **Production email provider:** Choose SMTP, Resend, SES, or another provider to replace `ConsoleMailerAdapter`.
7. **Invoice price override & wholesale pricing:** Confirm whether `Product` needs a distinct `wholesalePricePaise` field alongside `sellingPricePaise`.
8. **Staff onboarding flow:** Admin-assigned temporary password (forced change on first login) vs. email invite link flow.
9. **Audit log categories:** Extend `AUDIT_CATEGORIES` with `'PURCHASE'` and `'RETURN'` vs. map under `'INVENTORY'` / `'BILLING'`.

---

## 6. Phase 3 Exit / Acceptance Criteria

Phase 3 is complete and ready for staging/production sign-off **only when all criteria pass**:

1. **Zero mock business datasets in runtime code:** All 11 Phase 2 modules read and write live MongoDB APIs. No `mock*.ts` files are imported by production pages (kept only inside test fixtures if needed).
2. **Auth contract preserved:** All 10 existing `/api/v1/auth/*` endpoints and frontend auth flows remain 100% functional without weakening CSRF, origin checks, JWT claims, refresh rotation, or Argon2id hashing.
3. **Multi-tenant isolation proven:** Automated IDOR tests confirm Tenant A cannot read, update, cancel, receive, finalize, return, refund, or export Tenant B records (returns `404`/`403` cleanly) across every endpoint.
4. **Server-side RBAC enforced:** Every protected endpoint enforces canonical permissions; unauthorized calls return `403 PERMISSION_DENIED` regardless of frontend UI state.
5. **Financial & inventory invariants verified on replica set:**
   - All money stored/computed in integer paise.
   - Invoice snapshots immutable; server recomputes totals.
   - Credit-note-first return & refund accounting matches Phase 2 Task 11 examples exactly.
   - Outgoing refunds isolated from incoming `payments`.
   - `reconcile.ts` reports **0 drift** across `products.availableStock`, `stock_movements`, `invoices`, `payment_allocations`, `credit_adjustments`, and `refunds`.
6. **Concurrency & idempotency verified:** Parallel tests confirm zero negative stock, zero invoice overpayment, zero double-received POs, zero double-finalized audits, stale-snapshot `409` rejection, and safe `Idempotency-Key` replay.
7. **Quality gates green:**
   - `npm run format:check` — 0 issues
   - `npm run typecheck` — 0 errors
   - `npm run lint` — 0 errors, 0 warnings
   - `npm run build` — clean client & server builds
   - `npm test --prefix client` & `npm test --prefix server` — 100% passing (including live replica-set suite)
   - Production `npm run db:sync-indexes --prefix server` tested cleanly against fresh DB.
8. **Operational readiness:** Production `Mailer` configured, `TRUST_PROXY` set, backups/PITR verified, `npm audit` reviewed, and browser E2E smoke test completed against live server + MongoDB.

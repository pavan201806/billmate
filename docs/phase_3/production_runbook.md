# BillMate — Production Deployment & Hardening Runbook

**Phase 3 — Task 11**

## 1. Required Production Environment Variables (`server/.env`)

- `NODE_ENV=production`
- `MONGODB_URI=<Atlas replica-set SRV connection string>`
- `JWT_ACCESS_SECRET=<min 32-char CSPRNG secret>`
- `ALLOWED_ORIGINS=https://app.your-domain.com` (explicit allowlist, no wildcards)
- `COOKIE_SECURE=true` (requires HTTPS termination)
- `TRUST_PROXY=<exact hop count or CIDR subnet — never 'true'>`
- `MAIL_PROVIDER=<configured production SMTP/provider adapter>`

## 2. Database User Permissions (MongoDB Atlas)

Configure an application DB user with least privilege:

- Mutable collections: `readWrite`
- Append-only/immutable ledgers (`stock_movements`, `payment_allocations`, `credit_adjustments`, `refunds`, `stock_adjustments`, `audit_logs`): restrict to `insert` + `find` only (no `update`/`remove`).

## 3. Index Synchronization

Run on a clean replica-set DB and staging Atlas cluster before deploying:

```bash
npm run db:indexes:check --prefix server
npm run db:indexes:sync --prefix server
```

Confirm `0 conflict(s)` across all registered models (`businesses`, `roles`, `staff_users`, `sessions`, `password_reset_tokens`, `audit_logs`, `counters`, `idempotency_keys`, `product_categories`, `products`, `customers`, `invoices`, `payments`, `payment_allocations`, `purchases`, `stock_audits`, `stock_adjustments`, `sales_returns`, `credit_adjustments`, `refunds`, `stock_movements`).

## 4. Financial & Inventory Reconciliation

Schedule read-only drift verification:

```bash
npx tsx server/src/scripts/reconcile.ts
```

Must report `PASS — 0 drift findings` across:

- `products.availableStock` vs `sum(stock_movements.quantityDelta)`
- `invoices.amountPaidPaise` vs `sum(payment_allocations.allocatedAmountPaise)`
- `invoices.returnedCreditPaise` vs `sum(credit_adjustments.amountPaise)`
- `sales_returns.refundedAmountPaise` vs `sum(refunds.amountPaise)`

## 5. Multi-Instance Rate Limiting

Auth endpoints, `/api/v1/reports/*`, `/api/v1/dashboard/*`, and global `/api/*` (`600 req/min`, excluding `/api/health` and `/api/ready`) use named `{ rateLimit }` from `express-rate-limit` (zero deprecation warnings). For horizontal multi-instance deployments, attach a shared Redis store (`REDIS_URL`).

## 6. Dependency Security Advisories (`npm audit`)

- `client/`: **0 vulnerabilities** (audited 2026-12-28).
- `server/`: **3 advisories** (`2 critical`, `1 high` — **all semver-major**; intentionally not auto-forced without migration + live MongoDB verification):
  1. `mongodb` (transitive via `mongoose`) — `GHSA-qmhq-mh7j-xr7c` (critical, SRV validation `<7.8.0`), `GHSA-77w5-j825-v4qm` (high, timeout reply exposure `<6.22.0`), `GHSA-c5cf-gf4q-92vj` (moderate, OIDC `ENVIRONMENT` confusion `<7.9.0`). **Upgrade path:** Schedule a dedicated `mongoose` 8 → 9.13.7 migration branch, audit hook/type changes, and verify against staging MongoDB Atlas replica set.
  2. `zod` (direct) — `GHSA-mrhx-c7xc-m3w5` (high, memory exhaustion on oversized constrained collections `<4.6.6`). **Mitigation in place:** Express `express.json({ limit: '1mb' })`. **Upgrade path:** Schedule a dedicated `zod` 3 → 4.6.7 migration updating `.errors`/`.flatten()`/`superRefine` usages and re-running full server tests.

## 7. Production Security Review Summary

- **Env validation (`server/src/config/env.ts`):** Requires `MONGODB_URI` and `JWT_ACCESS_SECRET` (`>=32` chars) when `NODE_ENV=production`; rejects `COOKIE_SAME_SITE=none` without `COOKIE_SECURE=true`; strictly forbids `TRUST_PROXY=true` (only `false`, integer hop count `0–5`, or `loopback`/`linklocal`/`uniquelocal`).
- **Health vs Readiness:** `/api/health` reports liveness (`200`); `/api/ready` returns `503` when MongoDB is disconnected.
- **Security Headers / CORS / CSRF:** `helmet()` enabled; CORS allows only explicit origins with `credentials: true`; cookie-authenticated and mutating routes enforce origin checks and CSRF tokens.
- **Frontend bundle:** Route-level `React.lazy()` + `Suspense` code splitting in `client/src/app/router.tsx` splits all page modules into lazy chunks alongside `vendor-react` and `vendor-data`.

## 8. External Verification Checklist (Requires Live Infrastructure)

The following items could **not** be executed in the local workspace (no local `mongod`, `server/.env`, or SMTP credentials) and must be executed against staging Atlas before go-live:

1. Live MongoDB replica-set `Promise.all` concurrency tests:
   - Concurrent first-time `Counter` upserts
   - Concurrent `IdempotencyKey` claims, stale lease reclamation, and mid-transaction rollback
   - Concurrent last-unit POS checkout (`POST /api/v1/invoices`)
   - Concurrent double-payment (`POST /api/v1/payments`)
   - Concurrent double-receive (`POST /api/v1/purchases/:id/receive`)
   - Concurrent double-finalize & stale snapshot (`POST /api/v1/stock-audits/:id/finalize`)
   - Concurrent sales returns exceeding original quantity (`POST /api/v1/returns`)
   - Concurrent last-`OWNER` deactivation (`PATCH /api/v1/staff/:id/status`)
2. Atlas `mongodump` / `mongorestore` backup & restore drill into a clean staging database.
3. Production SMTP password-reset delivery verification.
4. Full browser E2E smoke test suite against live frontend + backend + replica set.

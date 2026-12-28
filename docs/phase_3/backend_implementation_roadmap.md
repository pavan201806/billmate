# Phase 3 — Incremental Backend Implementation Roadmap

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Principle:** Small, independently testable, vertically integrated slices (backend model/repo/service/routes/tests → frontend API swap → regression verification). Do **not** implement all modules in one PR.

---

## Recommended Sequence Overview

```text
Task 1: Shared DB Infrastructure (withTransaction, counters, idempotency, indexes, trust proxy)
Task 2: Products & Categories APIs + Frontend Integration
Task 3: Customers APIs + Frontend Integration
Task 4: Invoices & New Billing POS APIs + Stock Movements Ledger + Frontend Integration
Task 5: Payments & Allocations APIs + Billing History & Payment Collections Integration
Task 6: Purchases / Stock Inward APIs + Frontend Integration
Task 7: Physical Stock Audit & Adjustment APIs + Frontend Integration
Task 8: Sales Returns, Credit Adjustments & Outgoing Refunds APIs + Frontend Integration
Task 9: Staff Management, Business Settings & Audit Logs APIs + Frontend Integration
Task 10: Dashboard Summary & Reports / CSV Export Aggregation APIs + Frontend Integration
Task 11: Production Hardening, Live Replica-Set Tests, Seed/Index Tooling & Cutover
```

---

### Task 1 — Shared Phase 3 Backend Infrastructure

- **Scope:** Reusable MongoDB transaction helper (`withTransaction`), `Counter` model & `nextSequence()`, `IdempotencyKey` model & middleware, `StockMovement` model & append helper, `trust proxy` env config, index-sync script (`server/src/scripts/syncIndexes.ts`), global query pagination/regex-escape helpers, `AuditLog` category extension (`PURCHASE`, `RETURN`), global API rate limiter.
- **Required backend files:** `server/src/database/transaction.ts`, `server/src/models/{Counter,IdempotencyKey,StockMovement}.ts`, `server/src/middleware/{idempotency,apiRateLimiters}.ts`, `server/src/utils/{pagination,money,gst}.ts`, `server/src/scripts/syncIndexes.ts`.
- **Frontend impact:** None.
- **Dependencies:** Existing Phase 1 auth/DB setup. Consider aligning `server/` Zod version or explicitly documenting v3 syntax rules.
- **Risks:** `withTransaction` requires MongoDB replica set (Atlas or local `--replSet`). Decide test harness (`mongodb-memory-server` `MongoMemoryReplSet` vs dedicated test Atlas URI).
- **Tests required:** Unit tests for `money.ts` / `gst.ts` (parity with `billingCalculations.ts`), `pagination.ts` regex escaping, `idempotency` middleware replay vs hash-mismatch `409`, replica-set transaction rollback test.
- **Acceptance:** `withTransaction` commits/aborts atomically on replica set; `nextSequence` produces gap-free per-tenant sequences under concurrency.

### Task 2 — Products & Product Categories Module

- **Scope:** `Product` & `ProductCategory` models, CRUD + archive/restore endpoints under `/api/v1/products` and `/api/v1/categories`. Opening stock writes an `OPENING_STOCK` `StockMovement`. Ordinary `PATCH /products/:id` strictly rejects `availableStock`.
- **Backend files:** `server/src/models/{Product,ProductCategory}.ts`, `server/src/modules/products/*`.
- **Frontend impact:** Replace mock initialization in `useProductStore` with API calls (`fetchProducts`, `createProduct`, `updateProduct`, `setProductStatus`). Update `ProductsInventoryPage` loading/error states. Remove `billing/data/mockProducts.ts` shim once unused.
- **Dependencies:** Task 1.
- **Risks:** Barcode partial unique index behavior on empty string vs `undefined` — normalize `""` → `undefined` before persisting.
- **Tests:** CRUD, duplicate SKU/barcode `409`, `availableStock` mass-assignment ignored, archive hides from POS filter, cross-tenant `404`, RBAC (`inventory:manage_products` vs read-only vs billing).
- **Acceptance:** Products persist across reloads; POS & Inventory read live MongoDB catalog.

### Task 3 — Customers Module

- **Scope:** `Customer` model (with `openingBalancePaise`), CRUD + activate/deactivate endpoints under `/api/v1/customers`. Server computes `outstandingBalancePaise = openingBalancePaise + active invoice effectiveBalanceDue` (once Task 5 exists).
- **Backend files:** `server/src/models/Customer.ts`, `server/src/modules/customers/*`.
- **Frontend impact:** Replace `useCustomerStore` mock array with API-backed store; handle loading/error states in `CustomersPage` and `NewBillingPage`. Preserve `WALK_IN_CUSTOMER` sentinel on client only (`customerId: null` in API).
- **Dependencies:** Task 1.
- **Risks:** Clarify opening balance migration for existing stores (`openingBalancePaise` vs seeding historical invoices).
- **Tests:** CRUD, duplicate `customerCode`/`phone` `409`, Indian mobile & GSTIN validation, deactivate hides from POS, cross-tenant isolation, RBAC.
- **Acceptance:** Customers persist across reloads; inactive customers rejected on `POST /invoices`.

### Task 4 — Invoices & New Billing POS Integration

- **Scope:** `Invoice` model (immutable snapshots), `POST /invoices` (transactional: recompute totals, enforce `pos:edit_wholesale_rate` for price overrides, conditional `$inc: -qty` stock deduction, `SALE_OUT` `stock_movements`, optional immediate payment record if paid at counter — coordinated cleanly with Task 5, `Idempotency-Key` support), `GET /invoices`, `GET /invoices/:id`, `POST /invoices/:id/cancel` (reversal stock movement).
- **Backend files:** `server/src/models/Invoice.ts`, `server/src/modules/invoices/*`.
- **Frontend impact:** Wire `NewBillingPage` checkout confirmation to `POST /invoices` (with `Idempotency-Key` generated per checkout attempt); update `BillingHistoryPage` to read paginated `GET /invoices`. Remove `CheckoutPreviewModal` "Not Saved" disclaimer once live.
- **Dependencies:** Tasks 1, 2, 3.
- **Risks:** Concurrent last-unit sales; price manipulation from client; decimal/discount rounding mismatch vs frontend preview.
- **Tests:** Server recomputes totals ignoring client values; GST & discount parity; insufficient stock aborts entire transaction; idempotent retry returns identical invoice without double-deducting stock; concurrent checkout on last unit lets exactly 1 succeed; cancel restores stock; `pos:edit_wholesale_rate` gating.
- **Acceptance:** Creating a bill persists an immutable invoice and decrements MongoDB stock atomically.

### Task 5 — Payments & Payment Allocations Module

- **Scope:** `Payment` & `PaymentAllocation` models, `POST /payments`, `GET /payments`, `GET /payments/:id`, `GET /collections/summary`. Replace static sidebar badge `'12'` with live pending invoice count.
- **Backend files:** `server/src/models/{Payment,PaymentAllocation}.ts`, `server/src/modules/payments/*`.
- **Frontend impact:** Refactor `useInvoicePaymentStore` to API-backed invoices/payments + live `GET /collections/summary`. Wire `RecordPaymentModal` with `Idempotency-Key`.
- **Dependencies:** Task 4.
- **Risks:** Concurrent partial/full payments overpaying the same invoice; keeping `effectiveBalanceDuePaise` synchronized with Task 8 credit adjustments.
- **Tests:** Partial/full payment, overpayment `409`/`400`, cancelled invoice rejected, concurrent double-pay blocked, idempotent retry, cross-tenant `404`, `payments:record` RBAC.
- **Acceptance:** Payments update invoice `amountPaidPaise`/`effectiveBalanceDuePaise`/`paymentStatus` atomically and sync immediately with Billing History.

### Task 6 — Purchases / Stock Inward Module

- **Scope:** `Purchase` model, `GET/POST /purchases`, `GET /purchases/:id`, `POST /purchases/:id/receive` (partial & full receiving, `PURCHASE_IN` `stock_movements`, transactional stock increment), `POST /purchases/:id/cancel` (only `DRAFT`/`PENDING`).
- **Backend files:** `server/src/models/Purchase.ts`, `server/src/modules/purchases/*`.
- **Frontend impact:** Wire `usePurchaseStore` to APIs; refresh `useProductStore` on successful receipt.
- **Dependencies:** Tasks 1, 2.
- **Risks:** Duplicate receive click; receiving archived product; confusing supplier payment info with customer `payments`.
- **Tests:** Create never adds stock; partial receive + final receive; over-receive rejected; double-receive rejected; cancelled PO cannot receive; idempotency; product rename preserves PO snapshot; RBAC (`inventory:update_stock` required to receive).
- **Acceptance:** Receiving stock atomically updates `products.availableStock` and writes `PURCHASE_IN` `stock_movements`.

### Task 7 — Physical Stock Audit & Adjustments Module

- **Scope:** `StockAudit` & `StockAdjustment` models, `GET/POST /stock-audits`, `PATCH /stock-audits/:id` (Draft only), `POST /stock-audits/:id/refresh-stale`, `POST /stock-audits/:id/finalize` (stale-snapshot validation + atomic `AUDIT_ADJUSTMENT` `stock_movements`), `POST /stock-audits/:id/cancel`, `GET /stock-adjustments`.
- **Backend files:** `server/src/models/{StockAudit,StockAdjustment}.ts`, `server/src/modules/stock-audits/*`.
- **Frontend impact:** Wire `useStockAuditStore` to APIs; map `409 STALE_STOCK_SNAPSHOT` response directly into `AuditReviewModal` stale alert & `Refresh Affected & Recount` action.
- **Dependencies:** Tasks 1, 2.
- **Risks:** Race between POS sale/purchase receipt and audit finalization — solved by transactional snapshot check (`availableStock === systemQuantity`) + unique `{ businessId, auditId, productId }` on `stock_adjustments`.
- **Tests:** Draft never alters stock; incomplete audit blocked; stale snapshot aborts with zero mutation & keeps `DRAFT`; refresh clears only stale items; finalize updates mismatched only; double-finalize rejected; archived/negative stock rejected; `inventory:approve_writeoff` gating.
- **Acceptance:** Finalized audits produce immutable `stock_adjustments` and exact `stock_movements`.

### Task 8 — Sales Returns, Credit Adjustments & Outgoing Refunds Module

- **Scope:** `SalesReturn`, `CreditAdjustment`, `Refund` models; `GET/POST /returns`, `GET /returns/:id`, `POST /returns/:id/refunds`, `GET /refunds`. Credit-note-first accounting + atomic `RETURN_RESTOCK_IN` `stock_movements`.
- **Backend files:** `server/src/models/{SalesReturn,CreditAdjustment,Refund}.ts`, `server/src/modules/returns/*`.
- **Frontend impact:** Wire `useSalesReturnStore` to APIs; refresh invoices/collections/products after return or refund confirmation.
- **Dependencies:** Tasks 1, 2, 4, 5.
- **Risks:** Concurrent returns on same invoice exceeding quantity or over-reserving paid pool; outgoing refunds leaking into `payments`.
- **Tests:** Partial/full return exact remainder paise; unpaid invoice (`refundEligible = 0`); partial `return <= unpaid` (`refundEligible = 0`); partial `return > unpaid` (`refundEligible = excess`); sequential returns; damaged item never restocked; archived product fails atomically; payment after return capped at effective balance; duplicate credit adjustment blocked; outgoing refund isolated from `payments`; RBAC (`billing:cancel_adjust` + `inventory:update_stock` for restock).
- **Acceptance:** Cross-page totals match between Billing History, Payment Collections, Customers, Returns, and Reports to the exact paise.

### Task 9 — Staff Management, Business Settings & Audit Logs Module

- **Scope:** Extend `Business.settings` schema; add `GET/POST/PATCH /staff`, `PATCH /staff/:id/status` (auto-revoke active sessions on deactivate), `GET/PATCH /settings/business`, `GET /audit-logs`, `GET /admin/sessions`, `DELETE /admin/sessions/:sessionId` (OWNER-scoped).
- **Backend files:** Extend `server/src/models/Business.ts`; add `server/src/modules/staff/*`, `server/src/modules/settings/*`.
- **Frontend impact:** Align `staffSchemas.ts` (32-char username, required phone) and wire `useStaffStore`, `SettingsPage`, and audit-log viewer. Keep `/account/change-password` on existing auth API.
- **Dependencies:** Phase 1 auth + Task 1.
- **Risks:** Last-OWNER lockout under concurrent requests (serialize inside transaction); temporary password / invite onboarding (require real `Mailer` adapter or admin-set initial password + force change on first login).
- **Tests:** Self-deactivation blocked; last active `OWNER` demote/deactivate blocked (even concurrently); deactivated user's existing JWT/session immediately rejected; `admin:staff_settings` RBAC; cross-tenant isolation; `passwordHash` never returned.
- **Acceptance:** Full staff lifecycle works against MongoDB without breaking any Phase 1 auth contract.

### Task 10 — Dashboard Summary & Reports / Analytics APIs

- **Scope:** MongoDB aggregation pipelines for `GET /api/v1/dashboard/summary`, `GET /api/v1/reports/sales`, `/collections`, `/outstanding`, `/products`, `/customers`, `/inventory`, and streaming/RFC-4180 CSV export endpoints (`GET /api/v1/reports/:type/export`). Explicitly report **Gross Sales**, **Return Credits**, and **Net Sales** on product/category tables!
- **Backend files:** `server/src/modules/reports/*`, `server/src/modules/dashboard/*`.
- **Frontend impact:** Replace `mockDashboardData.ts` in `DashboardPage` and client-side store scans in `ReportsAnalyticsPage` with server queries. Remove mock-data preview banners across all modules.
- **Dependencies:** Tasks 2–8.
- **Risks:** Timezone boundaries (`Asia/Kolkata` vs UTC — solve using stored `businessDateKey` `'YYYY-MM-DD'`); slow aggregations (ensure indexed `$match` on `businessId` + `businessDateKey` first); formula injection in CSV exports.
- **Tests:** Cancelled invoice exclusion, date-range boundary checks, outgoing refunds excluded from collections, net sales matches Billing History & Collections, inventory-only role cannot access financial sales reports, CSV escaping.
- **Acceptance:** Dashboard and Reports display live MongoDB figures with zero client-side mock datasets left.

### Task 11 — Production Hardening, Migration Tooling & Cutover

- **Scope:** Live MongoDB Atlas replica-set integration suite, production email adapter (`Mailer` implementation — e.g., Resend/SES/SMTP), `reconcile.ts` ledger sanity script, `syncIndexes.ts` runbook, backup/restore drill, `server/` `npm audit` remediation review, frontend code-splitting (resolve Vite >500 kB chunk warning), Playwright/browser visual verification of all screens.
- **Acceptance:** All Phase 3 acceptance criteria green on staging with live MongoDB Atlas replica set.

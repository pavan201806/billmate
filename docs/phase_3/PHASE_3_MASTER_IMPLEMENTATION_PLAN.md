# BillMate — Phase 3 Master Implementation Plan

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`  
**HEAD Commit:** `e2334ed feat(phase-3): add shared database infrastructure`  
**Document Purpose:** Single authoritative roadmap and technical specification for Phase 3 (Backend APIs, MongoDB Persistence & Frontend Integration).  
**Important:** This document is a **planning reference only**. Tasks must be executed **sequentially, one task at a time**, stopping for review and verification after each task. Do **not** implement all 11 tasks in a single execution.

---

## 1. Status Overview (Based on Actual Git & Verification Evidence)

| Task        | Title                                            | Status                                        | Evidence / Notes                                                                                                                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Task 1**  | Shared Database Infrastructure                   | **Completed & Committed**                     | Commit `e2334ed`. Hardened twice (`TRUST_PROXY` rejects `'true'`, `executeInTransaction` fencing, Counter tx vs non-tx `E11000` separation, `StockMovement` append-only guards, `syncIndexes.ts` `autoIndex: false`). Unit/mocked tests green; live replica-set verification pending Task 11.                    |
| **Task 2**  | Products & Product Categories                    | **Implemented in Working Tree (Uncommitted)** | Files modified/created across `server/` and `client/` (`docs/phase_3/task_2_products_categories.md`). Verified: `format:check`, `typecheck`, `lint`, `build`, `server` tests (`57/57`), `client` tests (`79/79` with `--maxWorkers=2`). Live MongoDB replica-set tests not yet run; awaiting user review/commit. |
| **Task 3**  | Customers                                        | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 4**  | Invoices & New Billing POS                       | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 5**  | Payments & Payment Allocations                   | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 6**  | Purchases & Stock Inward                         | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 7**  | Physical Stock Audit & Adjustments               | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 8**  | Sales Returns, Credit Adjustments & Refunds      | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 9**  | Staff Management, Business Settings & Audit Logs | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 10** | Dashboard Summary & Reports                      | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |
| **Task 11** | Production Hardening                             | **Pending**                                   | Not started.                                                                                                                                                                                                                                                                                                     |

---

## 2. Global Architecture Rules (Apply to Every Task)

1. **Integer paise only:** Every monetary value (price, subtotal, discount, tax, total, paid, credit adjustment, refund, opening balance, due) is stored and computed as a safe integer in paise (`₹1 = 100 paise`). Never use floating-point arithmetic for currency.
2. **Mandatory tenant scoping:** Every business-owned document stores an immutable `businessId: ObjectId` referencing `businesses._id`. Every repository method accepts `businessId` as its first required parameter; every query, update, delete, and aggregation (`$match` first stage) filters by `businessId`. Cross-tenant and invalid IDs return `404 NOT_FOUND`.
3. **Zero trust for client `businessId`:** Always derive tenant identity from `req.auth.businessId` (verified Bearer JWT + live `Session` + `Business` + `StaffUser`). Strip client-supplied `businessId` in Zod schemas.
4. **Reuse authentication & RBAC:** Reuse `createRequireAuth`, `requirePermission`, `requireAnyPermission`, `createOriginCheck`, `validateRequest`, and existing `Role` / `PermissionCode` definitions. Never weaken Phase 1 `/api/v1/auth` contracts, CSRF, origin checks, or Argon2id hashing.
5. **Reuse Task 1 shared infrastructure:** Reuse `runInTransaction` / `withTransaction`, `counterService`, `idempotencyService` (`executeInTransaction` for mutating business endpoints), `StockMovement`, and `syncIndexes.ts`. Do not duplicate models or create competing stock ledgers.
6. **Transactions for atomic financial/inventory writes:** Multi-document financial and stock changes execute inside `runInTransaction()` (requires MongoDB replica set / Atlas or sharded cluster). Keep transaction callbacks pure/idempotent MongoDB operations — no emails, external HTTP calls, or mutable outer JS state inside callbacks.
7. **Immutable financial snapshots:** Never overwrite `Invoice.items[]`, `Invoice.grandTotalPaise`, `Purchase.items[]`, or `SalesReturn.items[]` after confirmation. Denormalized display names on catalog items may sync on category rename; historical transaction snapshots never change.
8. **Credit-note-first returns accounting:** Sales returns offset unpaid invoice balance first via immutable `credit_adjustments`; only excess above unpaid balance (capped by unreserved paid pool) becomes eligible for outgoing `refunds`. Outgoing refunds are never stored in `payments` or counted as revenue/collections.
9. **Append-only stock movement ledger:** Every stock change writes an immutable `StockMovement` record (`quantityDelta` non-zero safe integer, `resultingQuantity` non-negative safe integer) in the same transaction.
10. **No stock overwrites on product edits:** `PATCH /api/v1/products/:productId` explicitly rejects `availableStock`, `openingStock`, and `stock` (`400 STOCK_EDIT_NOT_ALLOWED`).
11. **Preserve Stitch UI source of truth:** Never modify `stitch_enterprise_billing_inventory_suite/` HTML, PNG, or design-system files. Do not redesign existing screens; add only loading, empty, error, retry, and required modal states matching existing tokens.
12. **Server & client conventions:** Respect `server/` Zod v3 vs `client/` Zod v4 syntax, existing `AppError` envelope `{ success, data }` / `{ success: false, error: { code, message, details? } }`, and explicit DTO mappers (never return raw Mongoose docs).
13. **Defer unresolved dependencies:** Document unresolved dependencies clearly rather than implementing premature workarounds.

---

## 3. Execution Strategy & Dependency Graph

This document is the single reference for all of Phase 3. **Implementation MUST proceed sequentially, one task per review cycle:**

For each task:

1. Inspect actual current code and dependencies.
2. Implement **only** the scoped task.
3. Add/update backend and frontend tests for affected workflows.
4. Run full verification (`npm run format:check`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm test --prefix server`, `npm test --prefix client -- --maxWorkers=2`).
5. Review `git diff` / `git status` for unintended changes (verify Stitch & auth untouched).
6. Produce a completion report with exact verification output and limitations.
7. **Stop and wait for explicit user approval** before starting the next task. Do not commit or push automatically.

### Dependency Graph

```text
Task 1 (Shared DB Infra) [COMMITTED: e2334ed]
  ├── Task 2 (Products & Categories) [WORKING TREE — UNCOMMITTED]
  │     ├── Task 4 (Invoices & New Billing POS) ◄── also requires Task 3
  │     │     └── Task 5 (Payments & Allocations)
  │     │           └── Task 8 (Sales Returns, Credit Adjustments & Refunds)
  │     ├── Task 6 (Purchases & Stock Inward)
  │     └── Task 7 (Physical Stock Audit & Adjustments)
  ├── Task 3 (Customers)
  └── Task 9 (Staff Management, Business Settings & Audit Logs)

Task 10 (Dashboard Summary & Reports) ◄── requires Tasks 2, 3, 4, 5, 6, 7, 8
Task 11 (Production Hardening)        ◄── requires Tasks 1–10
```

**Recommended linear execution order:** `1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11`.

---

## 4. Architecture Conflicts & Open Decisions

| #   | Area                                   | Conflict / Decision Needed                                                                                                                                             | Current Baseline / Recommendation                                                                                                                                                                             |
| --- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **`StockMovement` enum naming**        | Planning prompt mentions `RETURN_IN`, while committed Task 1 `StockMovement.ts` defines **`RETURN_RESTOCK_IN`**.                                                       | Reuse canonical **`RETURN_RESTOCK_IN`** from `server/src/models/StockMovement.ts` in Task 8 (do not rename or duplicate the enum).                                                                            |
| 2   | **Zod version split**                  | `server/package.json` uses **Zod v3 (`^3.24.2`)**; `client/package.json` uses **Zod v4 (`^4.6.7`)**.                                                                   | Keep server schemas on Zod v3 syntax until a dedicated upgrade decision; never mix v4 syntax into `server/`.                                                                                                  |
| 3   | **`AuditLog` categories**              | Existing enum is `['AUTH', 'STAFF', 'BILLING', 'PAYMENT', 'INVENTORY', 'SETTINGS']` (no `'PURCHASE'` or `'RETURN'`).                                                   | Map Task 6 to `'INVENTORY'` and Task 8 to `'BILLING'`/`'PAYMENT'`, OR explicitly approve adding `'PURCHASE'` and `'RETURN'` in Tasks 6/8.                                                                     |
| 4   | **Returns/refunds RBAC granularity**   | `billing:cancel_adjust` currently governs invoice cancellation, return creation, and refund processing.                                                                | Reuse `billing:cancel_adjust` (+ `inventory:update_stock` when `restock: true`) for v1, or approve dedicated `returns:create` and `refunds:process` codes in a dedicated migration before Task 8.             |
| 5   | **Customer opening balance**           | Mock `INITIAL_CUSTOMERS.outstandingBalancePaise` does not match mock invoice unpaid sums.                                                                              | Store explicit `openingBalancePaise` on `Customer` (Task 3) separate from derived invoice dues; compute live `outstandingBalancePaise = openingBalancePaise + sum(active invoices effectiveBalanceDuePaise)`. |
| 6   | **Staff schema mismatch**              | Server `StaffUser` enforces `username` max **32** chars and **required** `phone`; client `staffSchemas.ts` currently allows max **40** chars and **optional** `phone`. | Align client `staffSchemas.ts` to server rules during Task 9.                                                                                                                                                 |
| 7   | **Business settings storage**          | Embedded `Business.settings` vs separate `business_settings` collection.                                                                                               | Extend existing embedded `Business.settings` subdocument in Task 9 (single read per auth/settings request).                                                                                                   |
| 8   | **Live MongoDB replica-set runner**    | No local `mongod` or `server/.env` in workspace; Task 1 & 2 rely on in-memory/mocked tests.                                                                            | Choose CI/local harness before Task 11 (`mongodb-memory-server` `MongoMemoryReplSet`, Docker `mongo:7 --replSet rs0`, or dedicated Atlas test URI).                                                           |
| 9   | **Production email adapter**           | `ConsoleMailerAdapter` throws when `NODE_ENV=production`.                                                                                                              | Choose SMTP / Resend / SES provider before Task 11.                                                                                                                                                           |
| 10  | **Pre-existing `server/` `npm audit`** | Prior audit noted 3 vulnerabilities (1 high, 2 critical) in `server/` deps.                                                                                            | Remediate and re-audit in Task 11.                                                                                                                                                                            |
| 11  | **Staff onboarding flow**              | Temporary password (forced change on first login) vs email invite link.                                                                                                | Confirm before Task 9 (invite link requires production `Mailer`).                                                                                                                                             |
| 12  | **Wholesale pricing field**            | `Product` currently stores `sellingPricePaise` and `purchasePricePaise` only.                                                                                          | Confirm before Task 4 whether `wholesalePricePaise` is needed or whether `pos:edit_wholesale_rate` authorizes per-line overrides on `POST /invoices`.                                                         |

---

## 5. Detailed Task Specifications (All 11 Tasks)

---

### TASK 1: Shared Database Infrastructure

**Status:** **Completed & Committed** (`e2334ed feat(phase-3): add shared database infrastructure`)

1. **Objective:** Provide reusable MongoDB transaction, atomic numbering, idempotency, append-only stock movement ledger, safe non-destructive index sync, `TRUST_PROXY` validation, and `/api/ready` readiness infrastructure shared by all Phase 3 modules.
2. **Existing Dependencies:** Phase 1 `server/src/database/mongoose.ts`, `env.ts`, `app.ts`, `AppError.ts`, `token.ts`.
3. **Files Affected (Completed):** `server/src/database/{transaction,indexManager,mongoose}.ts`, `server/src/models/{Counter,IdempotencyKey,StockMovement,index}.ts`, `server/src/services/{counter,idempotency}.service.ts`, `server/src/scripts/syncIndexes.ts`, `server/src/config/env.ts`, `server/src/app.ts`, `server/.env.example`, `server/package.json`, `server/tests/phase3-infra.test.ts`, `docs/phase_3/task_1_shared_infrastructure.md`.
4. **Database Models & Indexes:**
   - `Counter` (`counters`): unique `{ businessId: 1, key: 1, period: 1 }`; `COUNTER_KEYS = ['INVOICE', 'PAYMENT', 'PURCHASE', 'AUDIT', 'RETURN', 'REFUND', 'CUSTOMER']`; period regex `/^(GLOBAL|\d{4}|\d{6})$/`.
   - `IdempotencyKey` (`idempotency_keys`): unique `{ businessId: 1, key: 1 }`, query `{ businessId: 1, staffUserId: 1, status: 1 }`, TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`); CSPRNG `lockToken`; `toJSON` strips `lockToken` and `requestHash`.
   - `StockMovement` (`stock_movements`): append-only (`updatedAt: false`, `versionKey: false`, all fields `immutable: true`, query/doc mutation hooks + `bulkWrite` guard allowing `insertOne` only). Types: `OPENING_STOCK`, `SALE_OUT`, `SALE_CANCEL_IN`, `PURCHASE_IN`, `AUDIT_ADJUSTMENT`, `RETURN_RESTOCK_IN`. Indexes: `{ businessId, productId, occurredAt: -1, createdAt: -1 }`, `{ businessId, sourceType, sourceId }`, `{ businessId, movementType, occurredAt: -1 }`.
5. **API Endpoints:** Preserved `GET /api/health` (`200` liveness); added `GET /api/ready` (`200` when connected, `503` when unavailable).
6. **Request / Response Contracts:** `GET /api/ready` → `{ status: 'ready' | 'not_ready', service: 'billmate-server', database, timestamp }`.
7. **Validation Requirements:** Strict allowlists for counter keys/periods, idempotency key regex (`8–128`), non-zero safe-int `quantityDelta`, non-negative safe-int `resultingQuantity`, `TRUST_PROXY` rejecting `'true'`, `IDEMPOTENCY_TTL_HOURS` (`1–168`, default `24`).
8. **RBAC Permissions:** Infrastructure only (no tenant business endpoints).
9. **Multi-Tenant Security:** All three collections require immutable `businessId`. Idempotency key uniqueness is intentionally business-wide.
10. **Transaction & Idempotency:** `runInTransaction()` delegates to MongoDB driver's `session.withTransaction()` with `AsyncLocalStorage` nested guard and non-swallowing cleanup. `counterService` retries bare `E11000` only when no `session` is passed; inside a transaction session it runs once and propagates. `idempotencyService.executeInTransaction()` enforces `lockToken` write-lock verification + atomic `COMPLETED` transition inside the same transaction.
11. **Frontend Integration:** None.
12. **Financial & Inventory Integrity:** Zero-delta stock movements rejected; mutating `bulkWrite` ops rejected at model layer; `autoIndex: false` forced in production and in `syncIndexes.ts`.
13. **Testing Requirements:** Unit & mocked-session tests in `server/tests/phase3-infra.test.ts` (completed; part of `57/57` passing server suite). Live replica-set tests deferred to Task 11.
14. **Acceptance Criteria:** Met for unit/mock scope and committed in `e2334ed`. Live replica-set execution tracked in Task 11.
15. **Dependencies on Previous Tasks:** Phase 1 auth/DB foundation.
16. **Risks & Constraints:** `runInTransaction()` and `executeInTransaction()` require a MongoDB replica set / sharded cluster. Mongoose hooks cannot block raw `collection.*` driver calls — enforce MongoDB RBAC (`insert` + `find` only on `stock_movements`) in production.

---

### TASK 2: Products & Product Categories

**Status:** **Implemented in Working Tree — Uncommitted** (Verified locally via unit/mocked tests; live MongoDB replica-set tests pending; awaiting review & commit.)

1. **Objective:** Persist product categories and catalog products in MongoDB with strict tenant isolation, SKU/barcode uniqueness, auditable opening stock, and API integration for `ProductsInventoryPage` and `NewBillingPage`.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `StockMovement`, `syncIndexes.ts`), Phase 1 auth/RBAC/AuditLog, existing `client/src/features/products/` and `client/src/features/billing/`.
3. **Files Affected (Implemented in Working Tree):**
   - Backend: `server/src/utils/query.ts`, `server/src/models/{Product,ProductCategory,index}.ts`, `server/src/modules/products/*`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/products-api.test.ts`.
   - Frontend: `client/src/features/products/{types.ts,api/productsApi.ts,schemas/productSchemas.ts,store/useProductStore.ts,components/{ManageCategoriesModal,ProductFormModal,ArchiveProductModal}.tsx,pages/ProductsInventoryPage.tsx}`, `client/src/features/billing/{components/ProductBrowserCard.tsx,pages/NewBillingPage.tsx}`, `client/src/test/{productsInventory,newBillingPos}.test.tsx`.
   - Docs: `docs/phase_3/task_2_products_categories.md`.
4. **Database Models & Indexes:**
   - `ProductCategory` (`product_categories`): unique `{ businessId, normalizedName }`, unique `{ businessId, slug }`, query `{ businessId, isActive, normalizedName }`.
   - `Product` (`products`): unique `{ businessId, sku }`, unique partial `{ businessId, barcode }` (`barcode: { $type: 'string' }`), queries `{ businessId, status, categoryId }`, `{ businessId, status, availableStock }`, `{ businessId, status, normalizedName }`, `{ businessId, status, sellingPricePaise }`.
5. **API Endpoints:**
   - Categories: `GET/POST /api/v1/categories`, `PATCH /api/v1/categories/:categoryId`, `PATCH /api/v1/categories/:categoryId/status`, `DELETE /api/v1/categories/:categoryId`.
   - Products: `GET/POST /api/v1/products`, `GET /api/v1/products/:productId`, `PATCH /api/v1/products/:productId`, `PATCH /api/v1/products/:productId/status`.
6. **Request / Response Contracts:** `GET /products` returns `{ items, pagination: { page, limit, totalItems, totalPages }, summary: { total, inStock, lowStock, outOfStock, inactiveCount } }`. Prices in integer paise; backend status `'ACTIVE' | 'INACTIVE'` mapped to UI `'Active' | 'Inactive'`.
7. **Validation Requirements:** Zod v3 schemas on server; SKU uppercase `/^[A-Z0-9._-]+$/`; blank barcode normalized to `undefined`; `sellingPricePaise >= purchasePricePaise`; `taxRatePercent` `0..28` (max 2 decimals); safe non-negative integer stock/thresholds; `escapeRegex()` for search; allowlisted `sortBy`.
8. **RBAC Permissions:** Read (`GET`): any of `inventory:manage_products`, `inventory:update_stock`, `inventory:view_reports`, `billing:create`. Write (`POST`, `PATCH`, `DELETE`): `inventory:manage_products` (+ `originCheck`).
9. **Multi-Tenant Security:** All repo queries filter by `req.auth.businessId`. Cross-tenant `categoryId` assignment, reads, edits, archives, and deletes return `404`.
10. **Transaction & Idempotency:** `createProduct` runs in `runInTransaction()` (Product + `OPENING_STOCK` `StockMovement` when `openingStock > 0` + `AuditLog`). `updateCategory` syncs `Product.category` in `runInTransaction()`. `deleteCategory` checks reference count + deletes in `runInTransaction()`.
11. **Frontend Integration:** `ProductsInventoryPage` uses server-side debounced search, filters, sorting, pagination, KPIs, `ManageCategoriesModal`, loading/empty/error/retry states. `NewBillingPage` fetches active catalog (`limit: 100`) and categories, preserving visible items during refresh. Legacy synchronous helpers remain on `useProductStore` strictly for mock-only dependent modules (`purchases`, `stock-audit`, `returns`, `reports`).
12. **Financial & Inventory Integrity:** `PATCH /products/:id` rejects `availableStock`/`openingStock`/`stock` (`400 STOCK_EDIT_NOT_ALLOWED`). `POST /products` rejects `availableStock` (`400 USE_OPENING_STOCK`). Category delete rejects with `409 CATEGORY_IN_USE` when any product (active or archived) references it.
13. **Testing Requirements:** `server/tests/products-api.test.ts` (schema indexes, category CRUD/rename/delete-protection/isolation, product CRUD/opening-stock/SKU-barcode uniqueness/stock-edit guard/search-filter-pagination/RBAC/isolation). Client `productsInventory.test.tsx` (7 tests) and `newBillingPos.test.tsx` (3 tests). All green locally.
14. **Acceptance Criteria:** Unit/mock scope passed (`57/57` server, `79/79` client with `--maxWorkers=2`, `format:check`, `typecheck`, `lint`, `build`). Awaiting user commit and later live replica-set test in Task 11.
15. **Dependencies on Previous Tasks:** Task 1.
16. **Risks & Constraints:** `NewBillingPage` fetches up to `100` active products on mount (server search-as-you-type recommended in Task 4 for >100 SKU catalogs). Live partial-unique barcode index and `$expr` low-stock query not yet verified against real MongoDB.

---

### TASK 3: Customers

**Status:** **Pending**

1. **Objective:** Persist business-scoped customer records in MongoDB with explicit `openingBalancePaise` separated from future invoice-derived dues, and integrate `CustomersPage` and `NewBillingPage` customer selection with live backend APIs.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `syncIndexes.ts`), Phase 1 auth/RBAC/AuditLog, `client/src/features/customers/`, `client/src/features/billing/components/CustomerSelectorCard.tsx`.
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/models/Customer.ts`, `server/src/models/index.ts`, `server/src/modules/customers/{customers.schemas,customers.repository,customers.service,customers.controller,customers.routes,index}.ts`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/customers-api.test.ts`.
   - Frontend: `client/src/features/customers/{types.ts,api/customersApi.ts,schemas/customerSchemas.ts,store/useCustomerStore.ts,pages/CustomersPage.tsx,components/*}`, `client/src/features/billing/pages/NewBillingPage.tsx`, `client/src/test/customers.test.tsx`, `client/src/test/newBillingPos.test.tsx`.
   - Docs: `docs/phase_3/task_3_customers.md`.
4. **Database Models & Indexes:**
   - `Customer` (`customers`): `businessId` (immutable), `customerCode` (uppercase, generated via `counterService` key `'CUSTOMER'` when omitted or user-supplied), `name` (2–120), `normalizedName`, `phone` (normalized 10-digit Indian mobile), `email?`, `customerType` (`'RETAIL' | 'WHOLESALE'`), `address?`, `gstin?` (15-char GST regex), `creditLimitPaise?` (safe int `>= 0`), `openingBalancePaise` (safe int `>= 0`, default `0`), `status` (`'ACTIVE' | 'INACTIVE'`), `createdBy`, `updatedBy`, timestamps.
   - Indexes: unique `{ businessId: 1, customerCode: 1 }`, unique `{ businessId: 1, phone: 1 }`, queries `{ businessId: 1, status: 1, customerType: 1 }`, `{ businessId: 1, normalizedName: 1 }`.
5. **API Endpoints:**
   - `GET /api/v1/customers` (paginated, filtered, sorted, with summary counts)
   - `GET /api/v1/customers/:customerId`
   - `POST /api/v1/customers`
   - `PATCH /api/v1/customers/:customerId`
   - `PATCH /api/v1/customers/:customerId/status`
6. **Request / Response Contracts:**
   - List returns `{ items, pagination, summary: { total, active, wholesale, retail, withDues, totalOutstandingPaise } }`.
   - Each customer DTO includes `openingBalancePaise` and derived `outstandingBalancePaise` (initially equal to `openingBalancePaise` until Tasks 4/5/8 add live invoice dues).
   - Walk-in sales do **not** have a `customers` document (`WALK_IN_CUSTOMER` remains a client sentinel mapping to `customerId: null`).
7. **Validation Requirements:** Zod v3; required `name`; 10-digit normalized Indian mobile; valid optional email & 15-char GSTIN; non-negative safe integer `creditLimitPaise` and `openingBalancePaise`; reject direct `outstandingBalancePaise` edits on `PATCH`; `escapeRegex()` on search; allowlisted `sortBy`.
8. **RBAC Permissions:** Read (`GET`): any of `billing:create`, `payments:record`, `billing:view_history`. Write (`POST`, `PATCH`): `billing:create` (+ `originCheck`).
9. **Multi-Tenant Security:** All queries/updates/aggregates scoped by `req.auth.businessId`. Cross-tenant IDs return `404`. Client `businessId` stripped.
10. **Transaction & Idempotency:** Auto-generated `customerCode` uses `counterService.nextSequence(businessId, 'CUSTOMER', { period: 'GLOBAL', session })` inside `runInTransaction()` with `AuditLog`.
11. **Frontend Integration:** Replace mock initialization on `CustomersPage` with API-backed CRUD, search, type/status filter, pagination, loading/empty/error/retry states. Update `NewBillingPage` to load active customers + `WALK_IN_CUSTOMER`. Preserve mock compatibility helpers only where `reportsAnalytics.test.tsx` / `billingHistory.test.tsx` still rely on them until Tasks 5/10.
12. **Financial & Inventory Integrity:** Never store mutable cached `outstandingBalancePaise` as authoritative — store `openingBalancePaise` separately and reject edits to `outstandingBalancePaise` via ordinary `PATCH`. Soft-deactivate (`INACTIVE`) only; never hard-delete customers.
13. **Testing Requirements:** Backend CRUD, duplicate `customerCode`/`phone` `409`, Indian mobile & GSTIN validation, `openingBalancePaise` vs `outstandingBalancePaise` guard, cross-tenant `404`, RBAC, pagination/search. Client loading/error/retry/CRUD + POS customer selection tests.
14. **Acceptance Criteria:** Customers persist across reloads; inactive customers cannot be selected in POS; duplicate codes/phones blocked per business; all checks green.
15. **Dependencies on Previous Tasks:** Task 1. (Independent of Task 2.)
16. **Risks & Constraints:** Reconcile how existing mock `INITIAL_CUSTOMERS.outstandingBalancePaise` maps to `openingBalancePaise` during optional staging demo seeding.

---

### TASK 4: Invoices & New Billing POS

**Status:** **Pending**

1. **Objective:** Implement persistent immutable invoices with server-recomputed integer-paise GST/discount math, atomic `SALE_OUT` stock deduction, idempotent checkout, invoice listing/detail/cancellation APIs, and full `NewBillingPage` + `BillingHistoryPage` read integration.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `idempotencyService.executeInTransaction`, `StockMovement`), Task 2 (`Product`), Task 3 (`Customer`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/utils/money.ts` / `gst.ts` (parity with `billingCalculations.ts`), `server/src/models/Invoice.ts`, `server/src/models/index.ts`, `server/src/modules/invoices/*`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/invoices-api.test.ts`.
   - Frontend: `client/src/features/billing/{api/invoicesApi.ts,pages/NewBillingPage.tsx,components/{CheckoutPreviewModal,ProductBrowserCard,CustomerSelectorCard}.tsx}`, `client/src/features/billing-history/{pages/BillingHistoryPage.tsx,components/InvoiceDetailModal.tsx}`, tests.
   - Docs: `docs/phase_3/task_4_invoices_pos.md`.
4. **Database Models & Indexes:**
   - `Invoice` (`invoices`): `businessId` (immutable), `invoiceNumber` (immutable, `INV-<FY>-XXXX`), `customerId` (`ObjectId | null`), immutable `customerSnapshot`, `invoiceDate` (`Date`), `businessDateKey` (`'YYYY-MM-DD'`), immutable `items[]` (`productId`, `productName`, `sku`, `category`, `unit`, `quantity`, `unitPricePaise`, `standardPricePaise`, `priceOverriddenBy?`, `taxRatePercent`, `lineSubtotalPaise`, `lineDiscountPaise`, `lineTaxPaise`, `lineTotalPaise`), immutable `subtotalPaise`, `discountPaise`, `taxableAmountPaise`, `taxPaise`, `grandTotalPaise`, `initialPaymentMethod` (`'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'`), `invoiceStatus` (`'ACTIVE' | 'CANCELLED'`), `cancelledAt?`, `cancelledBy?`, `cancelReason?`, cached summary fields (`amountPaidPaise`, `returnedCreditPaise`, `effectiveBalanceDuePaise`, `paymentStatus`), `createdBy`, timestamps.
   - Indexes: unique `{ businessId: 1, invoiceNumber: 1 }`, `{ businessId: 1, businessDateKey: -1, invoiceStatus: 1 }`, `{ businessId: 1, customerId: 1, invoiceStatus: 1 }`, `{ businessId: 1, invoiceStatus: 1, paymentStatus: 1, effectiveBalanceDuePaise: 1 }`.
5. **API Endpoints:**
   - `POST /api/v1/invoices` (requires `Idempotency-Key` header recommended/enforced)
   - `GET /api/v1/invoices` (paginated, date-range/status/paymentMethod/search filters + summary KPIs)
   - `GET /api/v1/invoices/:invoiceId`
   - `POST /api/v1/invoices/:invoiceId/cancel` (creates `SALE_CANCEL_IN` movements when eligible)
6. **Request / Response Contracts:**
   - `POST /invoices` accepts `{ customerId: string | null, items: [{ productId, quantity, overrideUnitPricePaise? }], discountPaise, paymentMethod, initialAmountPaidPaise? }`. Ignores any client totals. Returns `201` (or `200`/`201` replayed with idempotency header) containing full immutable invoice DTO.
   - List returns `{ items, pagination, summary }`.
7. **Validation Requirements:** Non-empty `items[]`; positive integer quantities; merge or reject duplicate `productId` lines; `0 <= discountPaise <= subtotalPaise`; valid `paymentMethod`; `customerId` active in same business (or `null` for walk-in); `Idempotency-Key` regex `8–128`.
8. **RBAC Permissions:** `POST /invoices`: `billing:create` (+ `pos:edit_wholesale_rate` ONLY when `overrideUnitPricePaise` differs from `Product.sellingPricePaise`). `GET /invoices`, `GET /invoices/:id`: `billing:view_history`. `POST /invoices/:id/cancel`: `billing:cancel_adjust`.
9. **Multi-Tenant Security:** All customer/product references verified against `req.auth.businessId` inside the transaction. Cross-tenant IDs return `404`.
10. **Transaction & Idempotency:** **Must** use `idempotencyService.executeInTransaction()`: verify lock ownership → read customer & active products → conditional stock decrement `{ _id, businessId, status: 'ACTIVE', availableStock: { $gte: qty } }` `$inc: { availableStock: -qty }` → allocate `invoiceNumber` via `counterService.nextSequence(businessId, 'INVOICE', { period: fyPeriod, session })` → insert `Invoice` → insert `SALE_OUT` `StockMovement` per line → write `AuditLog` → mark idempotency `COMPLETED` in the same tx. Cancellation restores stock via `SALE_CANCEL_IN` inside `runInTransaction()` only when zero payments and zero returns exist.
11. **Frontend Integration:** Wire `NewBillingPage` checkout confirmation to `POST /invoices` generating a fresh `Idempotency-Key` per checkout attempt (reused on retry!). Upgrade POS search to server-side search-as-you-type for catalogs >100 SKUs. Update `BillingHistoryPage` to consume `GET /invoices`. Remove "Not Saved" disclaimers once live.
12. **Financial & Inventory Integrity:** Exact rounding parity with `calculateBillTotals()` (last line absorbs discount remainder). Insufficient stock aborts entire transaction (`409 INSUFFICIENT_STOCK`) with zero partial deduction. Invoice snapshots remain immutable even if products/customers are later edited or archived.
13. **Testing Requirements:** Rounding parity tests (`1/3` splits, `0%` GST), server total recomputation ignoring tampered totals, `pos:edit_wholesale_rate` gating, insufficient stock rollback, idempotent retry (no double deduction), concurrent last-unit checkout (replica-set test in Task 11), cancel restoration + blocking cancel when paid/returned, cross-tenant `404`, RBAC.
14. **Acceptance Criteria:** Live checkout creates immutable MongoDB invoice, decrements stock, writes `SALE_OUT` movements, prevents duplicate submit, and updates `BillingHistoryPage`.
15. **Dependencies on Previous Tasks:** Tasks 1, 2, 3.
16. **Risks & Constraints:** Coordinate counter payment at checkout cleanly with Task 5 (either create invoices unpaid until Task 5 records `Payment`/`PaymentAllocation`, or reserve the `initialAmountPaidPaise` creation hook cleanly so Task 5 owns the payment ledger without duplicating logic). Define business timezone (`Asia/Kolkata`) for `businessDateKey`.

---

### TASK 5: Payments & Payment Allocations

**Status:** **Pending**

1. **Objective:** Persist incoming customer payments and invoice allocations transactionally, synchronize derived invoice balances and customer outstanding dues, and integrate `PaymentCollectionsPage` and live pending badge counts.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `idempotencyService.executeInTransaction`), Task 3 (`Customer`), Task 4 (`Invoice`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/models/{Payment,PaymentAllocation,index}.ts`, `server/src/modules/payments/*`, `server/src/modules/customers/*` (live derived dues), `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/payments-api.test.ts`.
   - Frontend: `client/src/features/payments/{api/paymentsApi.ts,store/useInvoicePaymentStore.ts,pages/PaymentCollectionsPage.tsx,components/{RecordPaymentModal,PaymentDetailModal}.tsx}`, `client/src/config/navigation.ts` (replace static `'12'` badge with live count), tests.
   - Docs: `docs/phase_3/task_5_payments_allocations.md`.
4. **Database Models & Indexes:**
   - `Payment` (`payments`): `businessId` (immutable), `receiptReference` (`REC-<FY>-XXXX`), `customerId` (`ObjectId | null`), `customerSnapshot`, `amountPaise` (safe int `> 0`), `paymentMethod` (`'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'`), `paymentDate` (`'YYYY-MM-DD'`), `paidAt` (`Date`), `transactionReference?`, `notes?`, `recordedBy`, `status` (`'POSTED' | 'VOIDED'`), timestamps (`updatedAt: false` for immutable financial ledger, or guarded status).
   - `PaymentAllocation` (`payment_allocations`): `businessId`, `paymentId`, `invoiceId`, `allocatedAmountPaise` (safe int `> 0`).
   - Indexes: `payments` unique `{ businessId, receiptReference }`, `{ businessId, paymentDate: -1 }`, `{ businessId, paymentMethod, paymentDate: -1 }`, `{ businessId, customerId, paymentDate: -1 }`; `payment_allocations` unique `{ businessId, paymentId, invoiceId }`, `{ businessId, invoiceId }`.
5. **API Endpoints:**
   - `GET /api/v1/payments` (paginated, date/method/customer/search filters)
   - `GET /api/v1/payments/:paymentId`
   - `POST /api/v1/payments` (supports single or multi-invoice `allocations[]`, requires `Idempotency-Key`)
   - `GET /api/v1/collections/summary` (total outstanding, collected, pending count, partial count)
6. **Request / Response Contracts:**
   - `POST /payments` accepts `{ amountPaise, paymentMethod, paymentDate, transactionReference?, notes?, allocations: [{ invoiceId, amountPaise }] }`. Validates `sum(allocations.amountPaise) === amountPaise`. Returns `201` with created payment, allocations, and updated invoice summaries.
7. **Validation Requirements:** `amountPaise > 0` safe int; valid `YYYY-MM-DD` `paymentDate`; valid `paymentMethod`; non-empty `allocations[]` without duplicate `invoiceId`; no allocation exceeding invoice `effectiveBalanceDuePaise`; reject `CANCELLED` or already-`PAID` invoices.
8. **RBAC Permissions:** All payment/collection endpoints require `payments:record` (+ `originCheck` on `POST`).
9. **Multi-Tenant Security:** Verify every `invoiceId` in `allocations[]` belongs to `req.auth.businessId` and shares the same customer (when multi-invoice). Cross-tenant IDs return `404`.
10. **Transaction & Idempotency:** `idempotencyService.executeInTransaction()`: verify lock ownership → read each `Invoice` + authoritative `payment_allocations` + `credit_adjustments` (once Task 8 exists) → validate `allocations[i] <= effectiveBalanceDuePaise` → allocate `receiptReference` via `counterService.nextSequence(..., 'PAYMENT', ...)` → insert `Payment` & `PaymentAllocation[]` → conditionally update cached `Invoice.amountPaidPaise`, `effectiveBalanceDuePaise`, `paymentStatus` (optimistic version check) → write `AuditLog` → mark `COMPLETED`.
11. **Frontend Integration:** Refactor `useInvoicePaymentStore` to API-backed invoices, payments, and collections summary. Generate `Idempotency-Key` in `RecordPaymentModal`. Update customer list/detail to display server-derived `outstandingBalancePaise`. Replace hardcoded `'12'` badge in `navigation.ts`.
12. **Financial & Inventory Integrity:** Incoming customer settlements live exclusively in `payments`/`payment_allocations` (never mixed with supplier purchases or outgoing refunds). Allocations prevent overpayment even across concurrent requests. Derived customer dues equal `openingBalancePaise + sum(active invoice effectiveBalanceDuePaise)`.
13. **Testing Requirements:** Partial/full payment, multi-invoice allocation, mismatched allocation sum `400`, overpayment `409`/`400`, cancelled/paid invoice rejection, idempotent replay, concurrent double-pay (replica set in Task 11), cross-tenant `404`, `payments:record` RBAC.
14. **Acceptance Criteria:** Recorded payments persist, update invoice status (`PAID`/`PARTIAL`/`PENDING`) and customer dues immediately, sync `BillingHistoryPage` & `PaymentCollectionsPage`, and remove static sidebar badge.
15. **Dependencies on Previous Tasks:** Tasks 1, 3, 4.
16. **Risks & Constraints:** Ensure invoice cached summary fields remain reconcilable against `payment_allocations` (checked by Task 11 `reconcile.ts`).

---

### TASK 6: Purchases & Stock Inward

**Status:** **Pending**

1. **Objective:** Persist supplier purchase orders with immutable line snapshots, support partial and full stock receiving with atomic `PURCHASE_IN` `StockMovement` entries, prevent duplicate/over-receiving, and integrate `StockInwardPage`.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `idempotencyService.executeInTransaction`, `StockMovement`), Task 2 (`Product`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/models/{Purchase,index}.ts`, `server/src/modules/purchases/*`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/purchases-api.test.ts`.
   - Frontend: `client/src/features/purchases/{api/purchasesApi.ts,store/usePurchaseStore.ts,pages/StockInwardPage.tsx,components/*}`, `client/src/test/purchasesStockInward.test.tsx`.
   - Docs: `docs/phase_3/task_6_purchases_stock_inward.md`.
4. **Database Models & Indexes:**
   - `Purchase` (`purchases`): `businessId` (immutable), `purchaseReference` (`PO-<FY>-XXXX`), `supplier: { name, phone, email?, invoiceRef? }`, `purchaseDate` (`'YYYY-MM-DD'`), `items[]` (immutable snapshot: `productId`, `productName`, `sku`, `unit`, `quantityOrdered`, `quantityReceived`, `unitPurchasePricePaise`, `taxRatePercent`, `lineSubtotalPaise`, `lineDiscountPaise`, `lineTaxPaise`), `subtotalPaise`, `discountPaise`, `taxPaise`, `grandTotalPaise`, informational supplier payment fields (`amountPaidPaise`, `balanceDuePaise`, `paymentStatus`: `'UNPAID' | 'PARTIALLY_PAID' | 'PAID'`), `stockStatus` (`'DRAFT' | 'PENDING' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'`), `receiptHistory[]`, `notes?`, `createdBy`, `cancelledBy?`, `cancelledAt?`, timestamps.
   - Indexes: unique `{ businessId: 1, purchaseReference: 1 }`, `{ businessId: 1, purchaseDate: -1 }`, `{ businessId: 1, stockStatus: 1, purchaseDate: -1 }`, `{ businessId: 1, paymentStatus: 1 }`.
5. **API Endpoints:**
   - `GET /api/v1/purchases` (paginated, search/date/paymentStatus/stockStatus filters + summary KPIs)
   - `GET /api/v1/purchases/:purchaseId`
   - `POST /api/v1/purchases` (creates PO; **never** changes stock)
   - `POST /api/v1/purchases/:purchaseId/receive` (partial or full receipt; requires `Idempotency-Key`)
   - `POST /api/v1/purchases/:purchaseId/cancel` (only `DRAFT` or `PENDING`)
6. **Request / Response Contracts:**
   - `POST /purchases` accepts supplier info, `purchaseDate`, `items[]`, `discountPaise`, `notes?`. Server recomputes all totals in integer paise.
   - `POST /purchases/:id/receive` accepts `{ receivedDate, notes?, lines: [{ productId, quantity }] }`. Returns updated purchase DTO and created movement count.
7. **Validation Requirements:** Non-empty `items[]`; merge/reject duplicate `productId`; positive whole-int ordered & incoming quantities; non-negative purchase price; `0 < incomingQty <= (quantityOrdered - quantityReceived)`; valid supplier phone/optional email.
8. **RBAC Permissions:** `GET`/`POST /purchases`/`cancel`: any of `inventory:update_stock`, `inventory:manage_products`. `POST /purchases/:id/receive`: `inventory:update_stock` (+ `originCheck`).
9. **Multi-Tenant Security:** All `productId` refs verified in `req.auth.businessId`. Cross-tenant POs return `404`.
10. **Transaction & Idempotency:** `POST /purchases` uses `counterService` (`'PURCHASE'`) inside `runInTransaction()`. `POST /purchases/:id/receive` **must** use `idempotencyService.executeInTransaction()` with conditional status lock (`stockStatus` in `['DRAFT', 'PENDING', 'PARTIALLY_RECEIVED']`), revalidating remaining receivable quantities, incrementing `Product.availableStock`, inserting `PURCHASE_IN` `StockMovement` rows, appending `receiptHistory`, updating `stockStatus`, and writing `AuditLog`.
11. **Frontend Integration:** Wire `usePurchaseStore` to APIs; refresh `useProductStore` after successful stock receipt so Inventory & POS show live stock. Remove mock-only fallback helpers from `useProductStore` once Tasks 7 & 8 also migrate.
12. **Financial & Inventory Integrity:** Creating a purchase never alters stock. Supplier payment fields stay isolated from customer `payments`. Cannot cancel `PARTIALLY_RECEIVED` / `RECEIVED` POs. Cannot receive `CANCELLED` / `RECEIVED` POs or over-receive. Archived product rejection rule enforced cleanly if receiving into an archived SKU. Historical line snapshots stay immutable after product edits.
13. **Testing Requirements:** Create does not change stock, partial + final receive, over-receive `400`/`409`, duplicate receive blocked, idempotent retry, cancelled PO blocked, snapshot preservation after product rename, cross-tenant `404`, RBAC (`inventory:manage_products` without `inventory:update_stock` blocked from receiving).
14. **Acceptance Criteria:** Purchases persist, partial/full receipts atomically increment stock and append `PURCHASE_IN` movements, and POS/Inventory reflect updated stock after reload.
15. **Dependencies on Previous Tasks:** Tasks 1, 2. (Independent of Tasks 3–5.)
16. **Risks & Constraints:** Confirm `AuditLog` category (`'INVENTORY'` vs new `'PURCHASE'`).

---

### TASK 7: Physical Stock Audit & Adjustments

**Status:** **Pending**

1. **Objective:** Persist physical stock audits, enforce optimistic stale-stock snapshot detection before finalization, atomically apply approved `AUDIT_ADJUSTMENT` deltas with immutable adjustment and `StockMovement` records, and integrate `StockAuditPage`.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `idempotencyService.executeInTransaction`, `StockMovement`), Task 2 (`Product`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/models/{StockAudit,StockAdjustment,index}.ts`, `server/src/modules/stock-audits/*`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/stock-audits-api.test.ts`.
   - Frontend: `client/src/features/stock-audit/{api/stockAuditsApi.ts,store/useStockAuditStore.ts,pages/StockAuditPage.tsx,components/{AuditEditorModal,AuditReviewModal,AuditDetailModal}.tsx}`, `client/src/test/stockAudit.test.tsx`.
   - Docs: `docs/phase_3/task_7_stock_audit.md`.
4. **Database Models & Indexes:**
   - `StockAudit` (`stock_audits`): `businessId` (immutable), `auditReference` (`AUD-<FY>-XXXX`), `title?`, `auditDate` (`'YYYY-MM-DD'`), `status` (`'DRAFT' | 'COMPLETED' | 'CANCELLED'`), `notes?`, `items[]` (`productId`, `productName`, `sku`, `unit`, `systemQuantity`, `physicalQuantity: number | null`), `createdBy`, `completedBy?`, `completedAt?`, `cancelledBy?`, `cancelledAt?`, timestamps.
   - `StockAdjustment` (`stock_adjustments`, immutable): `businessId`, `auditId`, `auditReference`, `productId`, `productName`, `sku`, `unit`, `systemQtyBefore`, `physicalQuantity`, `difference` (non-zero int), `systemQtyAfter` (`>= 0`), `adjustmentDate`, `reason?`, `appliedBy`, `createdAt` (`updatedAt: false`).
   - Indexes: `stock_audits` unique `{ businessId, auditReference }`, `{ businessId, status, auditDate: -1 }`; `stock_adjustments` unique `{ businessId, auditId, productId }` (hard DB guard against double adjustment), `{ businessId, productId, createdAt: -1 }`.
5. **API Endpoints:**
   - `GET /api/v1/stock-audits` (paginated, search/date/status filters + summary KPIs)
   - `GET /api/v1/stock-audits/:auditId`
   - `POST /api/v1/stock-audits` (create draft with live `systemQuantity` snapshots)
   - `PATCH /api/v1/stock-audits/:auditId` (update draft counts/notes only)
   - `POST /api/v1/stock-audits/:auditId/refresh-stale` (update stale items' `systemQuantity` to live stock and clear their `physicalQuantity` to `null` while preserving unaffected counts)
   - `POST /api/v1/stock-audits/:auditId/finalize` (requires `Idempotency-Key`)
   - `POST /api/v1/stock-audits/:auditId/cancel` (draft only)
   - `GET /api/v1/stock-adjustments` (paginated immutable adjustment history)
6. **Request / Response Contracts:**
   - On stale stock during `finalize`, return `409 STALE_STOCK_SNAPSHOT` with `{ affected: [{ productId, sku, name, snapshotQuantity, currentQuantity }] }`.
7. **Validation Requirements:** Non-empty `items[]`; active products only by default; `physicalQuantity` non-negative safe integer or `null` (must all be counted before finalize); `difference = physicalQuantity - systemQuantity`; block edits/cancel/finalize on `COMPLETED` or `CANCELLED`.
8. **RBAC Permissions:** Read: any of `inventory:update_stock`, `inventory:approve_writeoff`, `inventory:view_reports`. Draft/edit/refresh/cancel: `inventory:update_stock`. Finalize: `inventory:approve_writeoff` (+ `originCheck`).
9. **Multi-Tenant Security:** All `productId` and `auditId` lookups scoped by `req.auth.businessId`. Cross-tenant returns `404`.
10. **Transaction & Idempotency:** `finalize` **must** use `idempotencyService.executeInTransaction()`: conditional lock `{ _id, businessId, status: 'DRAFT' }` → load ALL selected `Product[]` inside `session` → verify every item exists, is `ACTIVE`, and `live.availableStock === item.systemQuantity` (otherwise abort with `409 STALE_STOCK_SNAPSHOT`, mutating zero products!) → apply non-zero deltas ensuring `afterStock >= 0` → insert `StockAdjustment[]` + `AUDIT_ADJUSTMENT` `StockMovement[]` → transition `status: 'COMPLETED'` → write `AuditLog`.
11. **Frontend Integration:** Wire `useStockAuditStore` to APIs; map `409 STALE_STOCK_SNAPSHOT` directly into `AuditReviewModal` stale alert & `Refresh Affected & Recount` action; refresh `useProductStore` on finalization.
12. **Financial & Inventory Integrity:** Draft never modifies stock. Matched items (`difference === 0`) create zero adjustments/movements. Unique `{ businessId, auditId, productId }` prevents double-finalization at the DB level.
13. **Testing Requirements:** Draft isolation, incomplete count rejection, stale-snapshot abort with zero partial mutation & audit kept `DRAFT`, selective refresh preserving unaffected counts, finalize after recount, double-finalize blocked, archived/negative stock blocked, `inventory:approve_writeoff` RBAC, cross-tenant `404`.
14. **Acceptance Criteria:** Stale-snapshot safety works identically to Phase 2 Task 10 fix, finalized audits are immutable, and `stock_movements` matches `stock_adjustments` exactly.
15. **Dependencies on Previous Tasks:** Tasks 1, 2. (Independent of Tasks 3–6.)
16. **Risks & Constraints:** High-volume POS counters can trigger frequent stale snapshots during long counts — encourage smaller category-scoped audits or fast refresh-and-recount.

---

### TASK 8: Sales Returns, Credit Adjustments & Refunds

**Status:** **Pending**

1. **Objective:** Persist customer sales returns, immutable credit-note adjustments, and outgoing refund records with strict credit-note-first accounting, transactional restocking (`RETURN_RESTOCK_IN`), and full `SalesReturnsPage` integration.
2. **Existing Dependencies:** Task 1 (`runInTransaction`, `counterService`, `idempotencyService.executeInTransaction`, `StockMovement` with canonical **`RETURN_RESTOCK_IN`**), Task 2 (`Product`), Task 4 (`Invoice`), Task 5 (`Payment`/`PaymentAllocation`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/models/{SalesReturn,CreditAdjustment,Refund,index}.ts`, `server/src/modules/returns/*`, `server/src/app.ts`, `server/src/scripts/syncIndexes.ts`, `server/tests/returns-api.test.ts`.
   - Frontend: `client/src/features/returns/{api/returnsApi.ts,store/useSalesReturnStore.ts,pages/SalesReturnsPage.tsx,components/{ReturnFormModal,ReturnDetailModal,ProcessRefundModal}.tsx}`, sync refreshes into `useInvoicePaymentStore` & `useProductStore`, `client/src/test/salesReturns.test.tsx`.
   - Docs: `docs/phase_3/task_8_sales_returns_refunds.md`.
4. **Database Models & Indexes:**
   - `SalesReturn` (`sales_returns`, immutable once confirmed): `businessId`, `returnNumber` (`RET-<FY>-XXXX`), `invoiceId`, `invoiceNumber`, `invoiceDate`, `customerId` (`ObjectId | null`), `customerSnapshot`, `returnDate`, `reason`, `notes?`, `items[]` (original/prev/current return qty, unit selling price, GST, line totals, `condition`, `restock`, `restockApplied`), `totalReturnQuantity`, `subtotalPaise`, `discountPaise`, `taxPaise`, `returnTotalPaise`, `outstandingAdjustmentPaise`, `refundableCapPaise`, cached `refundedAmountPaise`, `returnStatus: 'CONFIRMED'`, `refundStatus` (`'NOT_ELIGIBLE' | 'PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED'`), `restockStatus` (`'RESTOCKED' | 'PARTIAL_RESTOCK' | 'NO_RESTOCK'`), `createdBy`, `createdAt`.
   - `CreditAdjustment` (`credit_adjustments`, immutable): `businessId`, `returnId` (unique per business), `returnNumber`, `invoiceId`, `amountPaise`, `outstandingReductionPaise`, `refundableExcessPaise`, `adjustmentDate`, `createdAt`.
   - `Refund` (`refunds`, immutable outgoing ledger — **separate from `payments`**): `businessId`, `refundReference` (`REF-<FY>-XXXX`), `returnId`, `returnNumber`, `invoiceId`, `invoiceNumber`, `customerId`, `customerName`, `amountPaise` (`> 0`), `refundMethod`, `refundDate`, `transactionReference?`, `notes?`, `processedBy`, `createdAt`.
   - Indexes: `sales_returns` unique `{ businessId, returnNumber }`, `{ businessId, invoiceId }`, `{ businessId, returnDate: -1 }`, `{ businessId, refundStatus }`; `credit_adjustments` unique `{ businessId, returnId }`, `{ businessId, invoiceId }`; `refunds` unique `{ businessId, refundReference }`, `{ businessId, returnId }`, `{ businessId, invoiceId }`, `{ businessId, refundDate: -1 }`.
5. **API Endpoints:**
   - `GET /api/v1/returns` (paginated, search/date/status filters + KPIs)
   - `GET /api/v1/returns/:returnId`
   - `POST /api/v1/returns` (requires `Idempotency-Key`)
   - `POST /api/v1/returns/:returnId/refunds` (requires `Idempotency-Key`)
   - `GET /api/v1/refunds` (paginated outgoing refund ledger)
6. **Request / Response Contracts:** Return creation accepts `{ invoiceId, returnDate, reason, notes?, items: [{ productId, returnQuantity, condition, restock }] }`. Refund accepts `{ amountPaise, refundMethod, refundDate, transactionReference?, notes? }`.
7. **Validation Requirements:** Non-cancelled invoice only; positive int return qty; `prevReturned + currentReturn <= originalQty`; exact remainder paise on final returned unit; damaged items cannot restock; refund amount `0 < amount <= min(remainingOnReturn, liveUnreservedPaidPool)`.
8. **RBAC Permissions:** View: any of `billing:view_history`, `billing:cancel_adjust`. Create return: `billing:cancel_adjust` (+ `inventory:update_stock` if any line has `restock: true`). Process refund: `billing:cancel_adjust` (+ `originCheck`).
9. **Multi-Tenant Security:** Verify `invoiceId`, `returnId`, and restocked `productId`s belong to `req.auth.businessId`. Cross-tenant returns `404`.
10. **Transaction & Idempotency:** Both `POST /returns` and `POST /returns/:id/refunds` **must** use `idempotencyService.executeInTransaction()`. `POST /returns` locks/bumps the parent `Invoice` version inside `session` to serialize concurrent returns, checks prior returns, validates qty, restocks active products + writes **`RETURN_RESTOCK_IN`** `StockMovement` rows, allocates `returnNumber`, creates `SalesReturn` + `CreditAdjustment`, updates cached `Invoice.returnedCreditPaise`/`effectiveBalanceDuePaise`/`paymentStatus`, writes `AuditLog`.
11. **Frontend Integration:** Wire `useSalesReturnStore` to APIs and refresh invoices, collections, customer dues, and products after confirmed returns/refunds. Remove remaining legacy mock helpers on `useProductStore` once Task 8 finishes (verify `reports` impact first).
12. **Financial & Inventory Integrity:** Strictly credit-note-first:
    - Example 1: ₹10k invoice, ₹4k paid, ₹6k due, ₹3k return → ₹3k due, **₹0 refundable**.
    - Example 2: ₹10k invoice, ₹8k paid, ₹2k due, ₹3k return → ₹0 due, **₹1k refundable max**.
    - Confirming a return never auto-creates a `Refund`. Original invoice snapshots remain untouched. Outgoing refunds never touch `payments`.
13. **Testing Requirements:** Unpaid return, partial `return <= unpaid`, partial `return > unpaid`, full/sequential returns exact-paise remainder, damaged item never restocked, archived product restock aborts atomically, payment after return capped at effective balance, duplicate credit adjustment blocked, refund isolation from `payments`, RBAC (restock requires `inventory:update_stock`), cross-tenant `404`, concurrency test (Task 11).
14. **Acceptance Criteria:** Billing History, Payment Collections, Customers, Returns, and Reports agree to the exact paise across all return/refund scenarios.
15. **Dependencies on Previous Tasks:** Tasks 1, 2, 4, 5.
16. **Risks & Constraints:** Use canonical `StockMovement` enum **`RETURN_RESTOCK_IN`** (not `RETURN_IN`). Decide before Task 8 whether to split `billing:cancel_adjust` into `returns:create` / `refunds:process` and whether to extend `AUDIT_CATEGORIES`.

---

### TASK 9: Staff Management, Business Settings & Audit Logs

**Status:** **Pending**

1. **Objective:** Persist staff CRUD/role/status management, extended business profile/billing settings, and immutable audit log browsing while preserving Phase 1 authentication and enforcing last-`OWNER` safety rules server-side.
2. **Existing Dependencies:** Phase 1 `Business`, `Role`, `StaffUser`, `Session`, `AuditLog`, `/api/v1/auth/*` (preserved untouched!), Task 1 (`runInTransaction`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: Extend `server/src/models/Business.ts` (`settings` subdocument), add `server/src/modules/staff/*`, `server/src/modules/settings/*`, `server/src/app.ts`, `server/tests/staff-settings-api.test.ts`.
   - Frontend: Align `client/src/features/staff/schemas/staffSchemas.ts` (32-char username, required phone) and `types.ts`; add API clients for `StaffManagementPage`, `SettingsPage`, and audit logs; keep `/account/change-password` on existing auth API.
   - Docs: `docs/phase_3/task_9_staff_settings.md`.
4. **Database Models & Indexes:**
   - Extend `Business.settings`: `legalName?`, `gstin?`, `address?`, `stateCode?`, `invoicePrefix` (`'INV'`), `purchasePrefix` (`'PO'`), `returnPrefix` (`'RET'`), `refundPrefix` (`'REF'`), `auditPrefix` (`'AUD'`), `currency` (`'INR'`), `printerPaperWidth` (`'58mm' | '80mm' | 'A4'`), `autoPrintReceipt` (`false`), `notifications: { lowStockEnabled, paymentDueEnabled }`, `allowBillingStockNegative: false`.
   - Reuse existing `StaffUser`, `Role`, `Session`, `AuditLog` schemas and indexes unchanged.
5. **API Endpoints:**
   - `GET /api/v1/staff`, `GET /api/v1/staff/:staffId`, `POST /api/v1/staff`, `PATCH /api/v1/staff/:staffId`, `PATCH /api/v1/staff/:staffId/status`
   - `GET /api/v1/settings/business`, `PATCH /api/v1/settings/business`
   - `GET /api/v1/audit-logs` (paginated, category/action/date/actor filters)
   - `GET /api/v1/admin/sessions`, `DELETE /api/v1/admin/sessions/:sessionId`
6. **Request / Response Contracts:** Explicit staff DTOs **never** expose `passwordHash`, `failedLoginAttempts` secrets, or token hashes. Business settings DTO strips internal Mongo metadata.
7. **Validation Requirements:** Align username regex `/^[a-z0-9._-]{3,32}$/`; required 10-digit Indian mobile; optional valid email; GSTIN regex when supplied; prefix regex `/^[A-Z0-9]{2,8}$/`.
8. **RBAC Permissions:** All staff, settings, audit-log, and admin-session endpoints require `admin:staff_settings` (+ `originCheck` on writes). Non-`OWNER` callers cannot grant `app:full_access` or modify an `OWNER` account.
9. **Multi-Tenant Security:** All lookups/updates scoped by `req.auth.businessId`. Cross-tenant returns `404`.
10. **Transaction & Idempotency:** Serialize staff role/status changes inside `runInTransaction()` to prevent concurrent last-`OWNER` lockout. Deactivating a staff user atomically revokes all their active `Session` records (`revokeReason: 'ACCOUNT_DEACTIVATED'`).
11. **Frontend Integration:** Wire `useStaffStore`, `SettingsPage`, and audit-log table to live APIs with loading/empty/error/retry states. Reuse existing `/account/change-password` flow without duplicating it.
12. **Financial & Inventory Integrity:** Never allow self-deactivation, self-demotion from `OWNER`, or removing/deactivating the last active `OWNER`. Never hard-delete staff (preserves `createdBy`/`recordedBy`/`appliedBy` references).
13. **Testing Requirements:** Self-deactivation blocked, last-`OWNER` demote/deactivate blocked (including concurrent test in Task 11), deactivated user's existing JWT immediately rejected by `requireAuth`, `passwordHash` absent in responses, business settings validation & persistence, audit log filtering, cross-tenant `404`, RBAC.
14. **Acceptance Criteria:** Staff lifecycle, settings, and audit logs persist in MongoDB while all 10 `/api/v1/auth/*` endpoints continue passing untouched.
15. **Dependencies on Previous Tasks:** Phase 1 auth + Task 1. (Independent of Tasks 2–8.)
16. **Risks & Constraints:** Confirm staff onboarding method (admin-set temporary password with forced change on first login vs email invite link requiring production `Mailer`).

---

### TASK 10: Dashboard Summary & Reports

**Status:** **Pending**

1. **Objective:** Replace all static mock dashboard widgets and client-side report store scans with tenant-scoped MongoDB aggregation APIs and safe RFC-4180 CSV exports, reconciling **Gross Sales**, **Return Credits**, and **Net Sales** cleanly.
2. **Existing Dependencies:** Tasks 2–8 (`Product`, `ProductCategory`, `Customer`, `Invoice`, `Payment`, `PaymentAllocation`, `Purchase`, `StockMovement`, `SalesReturn`, `CreditAdjustment`, `Refund`).
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/modules/dashboard/*`, `server/src/modules/reports/*`, `server/src/app.ts`, `server/tests/reports-dashboard-api.test.ts`.
   - Frontend: `client/src/features/dashboard/{api/dashboardApi.ts,pages/DashboardPage.tsx}`, `client/src/features/reports/{api/reportsApi.ts,pages/ReportsAnalyticsPage.tsx}`, remove remaining runtime imports of `mock*.ts`, update tests.
   - Docs: `docs/phase_3/task_10_dashboard_reports.md`.
4. **Database Models & Indexes:** **No new collections** — 100% derived via MongoDB aggregation pipelines using existing indexed `businessId` + `businessDateKey` / `paymentDate` / `purchaseDate` / `returnDate` / `refundDate` fields.
5. **API Endpoints:**
   - `GET /api/v1/dashboard/summary`
   - `GET /api/v1/reports/sales`
   - `GET /api/v1/reports/collections`
   - `GET /api/v1/reports/outstanding`
   - `GET /api/v1/reports/purchases`
   - `GET /api/v1/reports/products` (Gross Sales, Return Credits, Net Sales per product & category!)
   - `GET /api/v1/reports/customers`
   - `GET /api/v1/reports/inventory`
   - `GET /api/v1/reports/:type/export` (RFC-4180 CSV with formula-injection neutralization)
6. **Request / Response Contracts:** Query params: `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`), `granularity` (`day` | `week` | `month`), optional pagination on detailed tables. All amounts returned in integer paise.
7. **Validation Requirements:** Strict `YYYY-MM-DD` date validation, `from <= to`, maximum date window (e.g., 366 days) to bound aggregation cost, allowlisted `:type` enum on exports.
8. **RBAC Permissions:** Financial sales/collections/outstanding/purchases/customers/dashboard-revenue data require `reports:export` (or `app:full_access`). `inventory:view_reports` grants access to `/reports/inventory` and inventory KPIs only (never leaks financial revenue!). CSV exports require `reports:export`.
9. **Multi-Tenant Security:** **First stage of every aggregation pipeline MUST be `$match: { businessId: bid, ... }`.** Verify zero cross-tenant leakage in every endpoint and CSV export.
10. **Transaction & Idempotency:** Read-only endpoints (no transactions or idempotency keys required). Apply rate limiting on expensive aggregation and export endpoints.
11. **Frontend Integration:** Wire `DashboardPage` and `ReportsAnalyticsPage` to server APIs with loading, empty-range, error, retry states, and CSV download. Remove Phase 2 preview banners and verify zero runtime `mock*.ts` imports remain in `client/src/features/`.
12. **Financial & Inventory Integrity:** Cancelled invoices excluded from sales. Sales grouped by `businessDateKey`, collections by `paymentDate`. Outgoing `refunds` shown separately and **never** added to collections or sales. Product & category tables explicitly distinguish **Gross Sales**, **Return Credits**, and **Net Sales** so totals reconcile exactly with `BillingHistoryPage` and `PaymentCollectionsPage`.
13. **Testing Requirements:** Date-range boundary checks, cancelled invoice exclusion, outgoing refund isolation, exact gross/return/net reconciliation, inventory-only RBAC restriction (no financial leakage), CSV formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`), cross-tenant isolation.
14. **Acceptance Criteria:** Dashboard and Reports display live MongoDB aggregations matching all operational screens to the exact paise; zero mock datasets remain in runtime code.
15. **Dependencies on Previous Tasks:** Tasks 2, 3, 4, 5, 6, 7, 8.
16. **Risks & Constraints:** Large date windows can stress Atlas M0/M2 shared clusters — verify query plans use compound `businessId` + date indexes.

---

### TASK 11: Production Hardening

**Status:** **Pending**

1. **Objective:** Validate the entire persisted BillMate system against a live MongoDB replica set, add reconciliation & production email tooling, harden security/performance/bundle size, execute browser E2E smoke tests, and sign off all Phase 3 acceptance criteria.
2. **Existing Dependencies:** Tasks 1–10 completed and verified.
3. **Files / Modules Expected to Be Affected:**
   - Backend: `server/src/scripts/reconcile.ts` (read-only drift checker), `server/src/scripts/seedDemo.ts` (dev/staging only, refuses `NODE_ENV=production`), `server/src/scripts/seed.ts` (wrapped in `runInTransaction`), production `Mailer` adapter in `server/src/config/mailer.ts`, global API rate limiter & structured request logger, replica-set integration tests under `server/tests/`, dependency remediation in `server/package.json`.
   - Frontend: Route-level `React.lazy()` code splitting (resolve Vite >500 kB chunk warning), Playwright/browser E2E smoke suite covering login + core workflows.
   - Docs: Deployment runbook (`docs/phase_3/production_runbook.md`), final audit report.
4. **Database Models & Indexes:** Run `npm run db:indexes:check --prefix server` and `npm run db:indexes:sync --prefix server` against a clean replica-set DB and staging Atlas cluster; confirm zero conflicts and all unique/partial/TTL indexes active. Verify production DB user RBAC restricts `stock_movements` (and immutable ledgers) to `insert` + `find` only.
5. **API Endpoints:** No new business endpoints; verify `/api/health`, `/api/ready`, global rate limiting, and all `/api/v1/*` routes under production env config.
6. **Request / Response Contracts:** Verify zero secrets, hashes, raw tokens, stack traces, or internal DB errors leak in any response or log line.
7. **Validation Requirements:** Confirm `envSchema` enforces `MONGODB_URI`, `JWT_ACCESS_SECRET`, explicit `ALLOWED_ORIGINS`, `COOKIE_SECURE=true` (with HTTPS), safe `TRUST_PROXY` (never `'true'`), and real `MAIL_PROVIDER` when `NODE_ENV=production`.
8. **RBAC Permissions:** Complete automated RBAC matrix verification across `OWNER`, `BILLING`, `INVENTORY`, and custom permission overrides across every endpoint.
9. **Multi-Tenant Security:** Automated cross-tenant IDOR suite attempting cross-business `GET/POST/PATCH/DELETE` and export across **every** collection (`categories`, `products`, `customers`, `invoices`, `payments`, `purchases`, `stock_audits`, `stock_adjustments`, `returns`, `refunds`, `staff`, `settings`, `audit_logs`, `dashboard`, `reports`).
10. **Transaction & Idempotency:** Execute **live MongoDB replica-set concurrency tests (`Promise.all`)** for:
    - Concurrent first-time `Counter` upserts.
    - Concurrent `IdempotencyKey` insert, stale lease reclaim, and mid-transaction `executeInTransaction()` rollback.
    - Concurrent last-unit POS checkout.
    - Concurrent invoice double-payment.
    - Concurrent purchase double-receive.
    - Concurrent stock audit double-finalize & stale snapshot rejection.
    - Concurrent sales returns exceeding original quantity.
    - Concurrent last-`OWNER` deactivation.
11. **Frontend Integration:** Code-split routes with `React.lazy()` + `Suspense`; verify Vite bundle chunk warning resolved; run full browser E2E smoke tests across desktop & mobile viewports for auth + core billing/inventory/return workflows.
12. **Financial & Inventory Integrity:** Run `reconcile.ts` verifying **0 drift** across:
    - `products.availableStock` vs `sum(stock_movements.quantityDelta)`
    - `invoices.amountPaidPaise` vs `sum(payment_allocations.allocatedAmountPaise)`
    - `invoices.returnedCreditPaise` vs `sum(credit_adjustments.amountPaise)`
    - `sales_returns.refundedAmountPaise` vs `sum(refunds.amountPaise)`
13. **Testing Requirements:** Full unit + live replica-set integration + cross-tenant IDOR + concurrency + `npm audit` review + browser E2E smoke tests + backup/restore drill into a fresh staging DB.
14. **Acceptance Criteria:** Every item in `docs/phase_3/phase_3_acceptance_criteria.md` Section 6 passes cleanly.
15. **Dependencies on Previous Tasks:** Tasks 1–10.
16. **Risks & Constraints:** Remediate pre-existing `server/` `npm audit` vulnerabilities (3 previously reported: 1 high, 2 critical) carefully without breaking Mongoose/Express/JWT/Argon2 compatibility. Confirm multi-instance `express-rate-limit` store (`REDIS_URL`) if deploying horizontally.

---

## 6. Reference Documents

- `docs/billmate_technical_analysis.md`
- `docs/phase_3/backend_architecture_audit.md`
- `docs/phase_3/frontend_data_dependency_audit.md`
- `docs/phase_3/database_schema_design.md`
- `docs/phase_3/financial_inventory_integrity.md`
- `docs/phase_3/multi_tenant_security_design.md`
- `docs/phase_3/backend_implementation_roadmap.md`
- `docs/phase_3/phase_3_acceptance_criteria.md`
- `docs/phase_3/task_1_shared_infrastructure.md`
- `docs/phase_3/task_2_products_categories.md`

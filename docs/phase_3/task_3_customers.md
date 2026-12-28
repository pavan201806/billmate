# Phase 3 — Task 3: Customers

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`  
**Previous Commits:** `e2334ed` (Task 1), `5bb1388` (Task 2), `ac990a6` (Master Implementation Plan)

---

## 1. Existing Architecture & Dependencies Inspected

All consumers of `useCustomerStore` and `features/customers/` were reviewed before editing:

- **Migrated to backend APIs in Task 3:**
  - `CustomersPage` (`/customers`) — server-backed CRUD, search, type/balance/status filtering, pagination, KPI summary counts, loading/empty/error/retry states.
  - `NewBillingPage` (`/billing/new`) — loads active customers (`limit: 100`) from `/api/v1/customers` alongside the client-side `WALK_IN_CUSTOMER` sentinel.
- **Preserved mock-only dependent modules (not migrated until Tasks 4, 5, 8, 10):**
  - `billingHistory.test.tsx`, `salesReturns.test.tsx`, `reportsAnalytics.test.tsx`, and `ReportsAnalyticsPage` continue reading compatible `Customer` shapes and legacy synchronous store helpers (`addCustomer`, `updateCustomer`, `setCustomerStatus`, `resetCustomers`).

---

## 2. `Customer` Mongoose Model & Indexes

File: `server/src/models/Customer.ts` (`customers` collection, registered in `syncIndexes.ts`).

| Field                    | Type / Rules                                                  | Notes                                                                           |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `businessId`             | `ObjectId` (ref `Business`, immutable)                        | Mandatory tenant scope                                                          |
| `customerCode`           | `String` (uppercase, `/^[A-Z0-9_-]{3,24}$/`)                  | Auto-allocated via `Counter` (`CUSTOMER`, `GLOBAL`) as `CUST-XXXX` when omitted |
| `name`                   | `String` (trim, 2–120 chars)                                  | Display name                                                                    |
| `normalizedName`         | `String` (lowercase, collapsed spaces)                        | Deterministic sort/lookup                                                       |
| `phone`                  | `String` (normalized 10-digit Indian mobile `/^[6-9]\d{9}$/`) | Unique per business                                                             |
| `email`                  | `String` (optional, lowercase, max 160)                       | Blank strings normalized to `undefined`                                         |
| `customerType`           | `'RETAIL' \| 'WHOLESALE'`                                     | Default `'RETAIL'`                                                              |
| `address`                | `String` (optional, max 250)                                  | Optional                                                                        |
| `gstin`                  | `String` (optional, uppercase 15-char GST regex)              | Blank strings normalized to `undefined`                                         |
| `creditLimitPaise`       | Safe integer `>= 0` (optional)                                | Integer paise only                                                              |
| `openingBalancePaise`    | Safe integer `>= 0` (default `0`, `immutable: true`)          | Stored separately from future invoice-derived dues                              |
| `status`                 | `'ACTIVE' \| 'INACTIVE'` (default `'ACTIVE'`)                 | Soft deactivate only (never hard delete)                                        |
| `createdBy`, `updatedBy` | `ObjectId \| null` (ref `StaffUser`)                          | Audit metadata                                                                  |
| `createdAt`, `updatedAt` | `Date`                                                        | Mongoose timestamps                                                             |

Indexes:

- Unique `{ businessId: 1, customerCode: 1 }`
- Unique `{ businessId: 1, phone: 1 }`
- Query `{ businessId: 1, status: 1, customerType: 1 }`
- Query `{ businessId: 1, normalizedName: 1 }`

---

## 3. API Endpoints & Permissions (`/api/v1/customers`)

All routes require Bearer JWT authentication (`createRequireAuth`). `businessId` comes strictly from `req.auth.businessId`. State-changing routes enforce `originCheck`.

| Method  | Path                  | Permission                                                         | Purpose                                                                                                                                                                                 |
| ------- | --------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/`                   | Any of `billing:create`, `payments:record`, `billing:view_history` | Paginated list (`page`, `limit` 1–100, `search`, `customerType`, `balanceStatus`, `status`, `sortBy`, `sortOrder`) + `pagination` + `summary`                                           |
| `GET`   | `/:customerId`        | Same read permissions                                              | Customer details (`404` if missing or cross-tenant)                                                                                                                                     |
| `POST`  | `/`                   | `billing:create`                                                   | Create customer (`201`); rejects `outstandingBalancePaise`, accepts optional `openingBalancePaise` & optional `customerCode` (auto-allocated via `Counter` inside `runInTransaction()`) |
| `PATCH` | `/:customerId`        | `billing:create`                                                   | Update profile (`400 DERIVED_BALANCE_NOT_WRITABLE` for `outstandingBalancePaise`, `400 OPENING_BALANCE_IMMUTABLE` for `openingBalancePaise`)                                            |
| `PATCH` | `/:customerId/status` | `billing:create`                                                   | Soft deactivate/reactivate (`{ status: 'ACTIVE' \| 'INACTIVE' }`)                                                                                                                       |

Regex search terms are escaped via `escapeRegex()`. Sort fields are strictly allowlisted (`name`, `createdAt`, `creditLimit`, `openingBalance`).

---

## 4. Financial Integrity & Multi-Tenancy

- **Opening balance separation:** `openingBalancePaise` is immutable after creation (`PATCH` rejects `400 OPENING_BALANCE_IMMUTABLE`) and stored separately from derived invoice dues. DTO returns `outstandingBalancePaise` derived as `openingBalancePaise` until Tasks 4/5/8 add `+ sum(active invoices effectiveBalanceDuePaise)`.
- **Derived balance protection:** `outstandingBalancePaise` is rejected on both `POST` and `PATCH` (`400 DERIVED_BALANCE_NOT_WRITABLE`).
- **Auto-generated codes:** When `customerCode` is omitted on `POST`, allocates `CUST-XXXX` atomically via `counterService.nextSequence(auth.businessId, 'CUSTOMER', { period: 'GLOBAL', session })` inside `runInTransaction()`, skipping any codes already occupied by manually created records.
- **Tenant isolation:** Every repository method requires `businessId` first and scopes every query/update/aggregate (`$match` first stage) by `businessId`. Cross-tenant IDs return `404`.
- **Walk-in handling:** `WALK_IN_CUSTOMER` remains a client-side sentinel (`customerId: null` in future Task 4 invoices).
- **Audit logging:** Writes `AuditLog` entries (`category: 'BILLING'`) for `CUSTOMER_CREATED`, `CUSTOMER_UPDATED`, `CUSTOMER_DEACTIVATED`, and `CUSTOMER_REACTIVATED`.

---

## 5. Frontend Integration Summary

- Added `client/src/features/customers/api/customersApi.ts` with typed DTO ↔ UI mapping (`WHOLESALE ↔ Wholesale`, `RETAIL ↔ Retail`, `ACTIVE ↔ Active`, `INACTIVE ↔ Inactive`).
- Updated `client/src/features/customers/types.ts`, `schemas/customerSchemas.ts` (optional `customerCode` + optional `openingBalance` on create), and `store/useCustomerStore.ts` (async API actions + server pagination/summary + loading/error state + legacy sync helpers for mock-only consumers).
- Updated `CustomerFormModal.tsx` (optional `openingBalance` on add, read-only balances on edit, inline `customerCode`/`phone` conflict errors, loading state), `CustomerDetailModal.tsx` (displays opening balance alongside outstanding), `CustomerStatusModal.tsx` (loading/error states), and `CustomersPage.tsx` (server-side debounced search, filters, pagination, KPI summary, error + retry).
- Updated `NewBillingPage.tsx` to load active customers from `/api/v1/customers` on mount while preserving `WALK_IN_CUSTOMER`.

---

## 6. Remaining Limitations & Future Dependencies

- **Live MongoDB replica-set tests not executed here:** No local `mongod` or `server/.env` is configured in this workspace; backend tests use isolated in-memory repositories and mocked transaction runners. Live unique-index collision behavior and transactional counter allocation still need verification against Atlas or local `mongod --replSet` (Task 11).
- **Derived invoice dues pending Tasks 4/5/8:** Until invoices, payments, and credit adjustments are persisted in MongoDB, server-returned `outstandingBalancePaise` equals `openingBalancePaise`.
- **POS customer fetch limit:** `NewBillingPage` currently fetches up to `100` active customers on mount; server-side customer search-as-you-type for larger directories should be added in Task 4.
- **No Stitch source files or `/api/v1/auth` contracts were modified.**

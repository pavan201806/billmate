# Phase 3 — Multi-Tenant Security Design

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Threat Model:** Multiple independent retail/wholesale businesses share one MongoDB cluster and Express API. Every cross-tenant leak, privilege escalation, IDOR, mass-assignment, or injection vector must be blocked server-side.

---

## 1. Tenant Identity Source of Truth

- `req.auth.businessId` is resolved **exclusively** from the verified Bearer JWT + live `Session` + live `Business` + live `StaffUser` lookup inside `createRequireAuth` (`server/src/middleware/requireAuth.ts`).
- **Never trust `businessId` from `req.body`, `req.query`, `req.params`, or custom headers.**
- Zod schemas use strict/strip parsing (unknown fields like `businessId`, `roleId`, `passwordHash`, `availableStock` on product edits, or `grandTotalPaise` on invoice creation are stripped or rejected!).

---

## 2. Mandatory Repository-Level Tenant Scoping

Replicate the pattern already proven in `server/src/modules/auth/auth.repository.ts`:

- Every repository method accepts `businessId: string` as its **first required argument** (never optional).
- Every Mongoose query includes `businessId: bid` inside the filter:
  - `Model.findOne({ _id: oid, businessId: bid })` — **never** `Model.findById(id)` on tenant-owned collections!
  - `Model.updateOne({ _id: oid, businessId: bid }, ...)`
  - `Model.aggregate([{ $match: { businessId: bid, ... } }, ...])` — `$match` on `businessId` **must always be the first pipeline stage**.
- Validate all path/reference IDs with `mongoose.isValidObjectId(id)` before casting; invalid or cross-tenant IDs return **`404 NOT_FOUND`** (never `403` revealing that a document exists in another tenant!).
- **Foreign-key verification:** Whenever a document references another ID (e.g., `invoice.customerId`, `invoice.items[].productId`, `return.invoiceId`, `payment.invoiceId`), verify the referenced document exists **with the exact same `businessId`** inside the same transaction.

---

## 3. Complete Endpoint Permission Matrix (Reusing Existing 12 Codes)

No new permission codes are required to start Phase 3 (limitation noted below on returns/refunds):

| Domain              | Action / Route                                                                                                           | Required Permission(s)                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Products            | `GET /products`, `GET /products/:id`                                                                                     | Any: `inventory:manage_products`, `inventory:update_stock`, `inventory:view_reports`, `billing:create`                                                                                                      |
| Products            | `POST /products`, `PATCH /products/:id`, `PATCH /products/:id/status`                                                    | `inventory:manage_products`                                                                                                                                                                                 |
| Customers           | `GET /customers`, `GET /customers/:id`                                                                                   | Any: `billing:create`, `payments:record`, `billing:view_history`                                                                                                                                            |
| Customers           | `POST /customers`, `PATCH /customers/:id`, `PATCH /customers/:id/status`                                                 | `billing:create`                                                                                                                                                                                            |
| Invoices            | `POST /invoices`                                                                                                         | `billing:create` (plus `pos:edit_wholesale_rate` ONLY if request overrides `sellingPricePaise`!)                                                                                                            |
| Invoices            | `GET /invoices`, `GET /invoices/:id`                                                                                     | `billing:view_history`                                                                                                                                                                                      |
| Invoices            | `POST /invoices/:id/cancel`                                                                                              | `billing:cancel_adjust`                                                                                                                                                                                     |
| Payments            | `GET /payments`, `GET /payments/:id`, `POST /payments`                                                                   | `payments:record`                                                                                                                                                                                           |
| Purchases           | `GET /purchases`, `GET /purchases/:id`, `POST /purchases`, `POST /purchases/:id/cancel`                                  | Any: `inventory:update_stock`, `inventory:manage_products`                                                                                                                                                  |
| Purchases           | `POST /purchases/:id/receive`                                                                                            | `inventory:update_stock`                                                                                                                                                                                    |
| Stock Audits        | `GET /stock-audits`, `GET /stock-audits/:id`, `GET /stock-adjustments`                                                   | Any: `inventory:update_stock`, `inventory:approve_writeoff`, `inventory:view_reports`                                                                                                                       |
| Stock Audits        | `POST /stock-audits`, `PATCH /stock-audits/:id`, `POST /stock-audits/:id/refresh-stale`, `POST /stock-audits/:id/cancel` | `inventory:update_stock`                                                                                                                                                                                    |
| Stock Audits        | `POST /stock-audits/:id/finalize`                                                                                        | `inventory:approve_writeoff`                                                                                                                                                                                |
| Sales Returns       | `GET /returns`, `GET /returns/:id`, `GET /refunds`                                                                       | Any: `billing:view_history`, `billing:cancel_adjust`                                                                                                                                                        |
| Sales Returns       | `POST /returns`                                                                                                          | `billing:cancel_adjust` (and **additionally** `inventory:update_stock` if any line has `restock: true`!)                                                                                                    |
| Refunds             | `POST /returns/:id/refunds`                                                                                              | `billing:cancel_adjust`                                                                                                                                                                                     |
| Reports & Dashboard | `GET /dashboard/summary`, `GET /reports/*`                                                                               | Any: `reports:export`, `inventory:view_reports` (Note: financial sales/collections endpoints require `reports:export` or `app:full_access` — inventory-only staff should receive inventory analytics only!) |
| Reports Export      | `GET /reports/*/export`                                                                                                  | `reports:export`                                                                                                                                                                                            |
| Staff & Settings    | `GET/POST/PATCH /staff`, `GET/PATCH /settings/business`, `GET /audit-logs`, `DELETE /admin/sessions/:id`                 | `admin:staff_settings`                                                                                                                                                                                      |

> **Known RBAC Limitation (Documented):** Currently `billing:cancel_adjust` covers invoice cancellation, return creation, and refund processing. If businesses later need separate approvers for creating returns vs issuing cash refunds, introduce `returns:create` and `refunds:process` in a dedicated RBAC migration.

---

## 4. Object-Level & Business-Rule Authorization Checks

- **Staff management safety (enforced server-side inside transaction):**
  - Actor cannot deactivate their own `StaffUser` account.
  - Actor cannot remove their own `OWNER` role.
  - Cannot deactivate or demote the last `ACTIVE` `OWNER` in the business.
  - Non-`OWNER` staff with `admin:staff_settings` override cannot grant `app:full_access` or modify an `OWNER` account.
  - Changing a staff member's status to `INACTIVE` immediately revokes all their active `Session` records (`revokeReason: 'ACCOUNT_DEACTIVATED'`).
- **Wholesale price override:** `POST /invoices` ignores client `unitPricePaise` unless the caller holds `pos:edit_wholesale_rate` (or `app:full_access`), and records `standardPricePaise` + `priceOverriddenBy` in the invoice snapshot + `AuditLog`.
- **Cross-tenant `POST /auth/forgot-password` / `login`:** Existing behavior preserved untouched (username scoped by `businessId`, 409 disambiguation when ambiguous).

---

## 5. Safe Pagination, Sorting, & Filtering

- **Strict Zod query schemas** on every list endpoint:
  - `page`: integer `>= 1`, default `1`.
  - `limit`: integer `1..100`, default `20` (prevents unbounded `limit=100000` DoS queries).
  - `sortBy`: **explicit allowlist enum** mapped server-side to indexed fields (never pass `req.query.sortBy` directly into `.sort()`).
  - `sortOrder`: `'asc' | 'desc'`.
  - `search`: trimmed string capped at `80` chars; **escape regex metacharacters** (`/[.*+?^${}()|[\]\\]/g`) before building `$regex` queries (prevents ReDoS!).
  - No raw Mongo operators (`$where`, `$ne`, `$gt`) accepted from query params; Zod types force primitives.
- **CSV Export hardening:** Reuse formula-injection neutralization (prefix `=`, `+`, `-`, `@`, `\t`, `\r` with `'`) already implemented in `client/src/features/reports/utils/reportCsvExport.ts` on server-generated exports too.

---

## 6. CSRF, Origin Check, Rate Limiting & Headers

- Keep `helmet()`, strict `cors` allowlist, `originCheck`, and double-submit `csrfProtection` untouched for `/api/v1/auth`.
- Business API endpoints are **Bearer JWT authenticated** (no cookies needed to authorize writes). Apply `originCheck` on state-changing routes as defense-in-depth, plus:
  - General API rate limiter (e.g., 120–300 req/min/IP) and stricter write limiter on exports/reports (e.g., 10 req/min/user).
  - Configure `app.set('trust proxy', 1)` (configurable via env var `TRUST_PROXY`) in production behind reverse proxy.
- **Payload limits:** Keep `express.json({ limit: '1mb' })` globally.

---

## 7. Audit Log Integrity & Sensitive Field Protection

- Reuse `AuditLog` (`server/src/models/AuditLog.ts`) and `sanitizeAuditMetadata()` (`server/src/services/audit.service.ts`).
- Write an immutable `AuditLog` inside the transaction for every sensitive mutation: product create/edit/archive, customer create/edit/archive, invoice create/cancel, payment record, purchase create/receive/cancel, audit finalize/cancel, return create, refund process, staff create/edit/status/role change, business settings update.
- Never log `password`, `passwordHash`, `refreshToken`, `accessToken`, `resetToken`, cookies, `Authorization` headers, or full payment card numbers.
- All user-facing API responses use explicit DTO mapper functions (matching `mapUser` / `mapSession` in `auth.repository.ts`) — never return raw Mongoose documents.

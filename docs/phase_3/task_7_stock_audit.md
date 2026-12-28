# Phase 3 — Task 7: Physical Stock Audit & Adjustments

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Models & Indexes

- **`StockAudit` (`stock_audits`, `server/src/models/StockAudit.ts`)**: `businessId`, `auditReference` (`AUD-<FY>-XXXX`), `title?`, `auditDate`, `status: 'DRAFT' | 'COMPLETED' | 'CANCELLED'`, `notes?`, `items[]` (snapshots with `systemQuantity` and `physicalQuantity: number | null`). Hard-delete blocked.
  - Unique `{ businessId: 1, auditReference: 1 }`
  - Query `{ businessId: 1, status: 1, auditDate: -1 }`
- **`StockAdjustment` (`stock_adjustments`, `server/src/models/StockAdjustment.ts`)**: immutable adjustment ledger. Update and delete blocked.
  - Unique `{ businessId: 1, auditId: 1, productId: 1 }` (hard DB guard against double-adjusting)
  - Query `{ businessId: 1, productId: 1, createdAt: -1 }`

---

## 2. API Endpoints & RBAC (`/api/v1/stock-audits`, `/api/v1/stock-adjustments`)

| Method  | Path                                   | Permission                                                                           | Behavior                                                                                                                                                                                                                                        |
| ------- | -------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/stock-audits`                        | `inventory:update_stock` \| `inventory:approve_writeoff` \| `inventory:view_reports` | Paginated audit history + KPI summary                                                                                                                                                                                                           |
| `GET`   | `/stock-audits/:auditId`               | Same                                                                                 | Audit details with adjustments                                                                                                                                                                                                                  |
| `POST`  | `/stock-audits`                        | `inventory:update_stock` + `originCheck`                                             | Creates draft with live `systemQuantity` snapshots                                                                                                                                                                                              |
| `PATCH` | `/stock-audits/:auditId`               | `inventory:update_stock` + `originCheck`                                             | Updates draft counts/notes only                                                                                                                                                                                                                 |
| `POST`  | `/stock-audits/:auditId/refresh-stale` | `inventory:update_stock` + `originCheck`                                             | Updates stale items' snapshots and clears `physicalQuantity` while preserving unaffected counts                                                                                                                                                 |
| `POST`  | `/stock-audits/:auditId/finalize`      | `inventory:approve_writeoff` + `originCheck`                                         | Requires `Idempotency-Key`. Detects stale stock and aborts with `409 STALE_STOCK_SNAPSHOT` (`{ affected: [...] }`) before any mutation; applies non-zero deltas, writes `StockAdjustment[]` and `AUDIT_ADJUSTMENT` `StockMovement[]` atomically |
| `POST`  | `/stock-audits/:auditId/cancel`        | `inventory:update_stock` + `originCheck`                                             | Draft only                                                                                                                                                                                                                                      |
| `GET`   | `/stock-adjustments`                   | Same read perms                                                                      | Immutable adjustment ledger                                                                                                                                                                                                                     |

---

## 3. Stale-Snapshot Safety & Frontend Client

- Any mismatch between captured `systemQuantity` and live `Product.availableStock` aborts finalization cleanly with zero partial stock changes and keeps the audit `DRAFT`.
- Added `client/src/features/stock-audit/api/stockAuditsApi.ts` with typed DTO mappers for all 8 endpoints.

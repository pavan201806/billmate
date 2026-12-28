# Phase 3 — Task 8: Sales Returns, Credit Adjustments & Refunds

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Models & Indexes

- **`SalesReturn` (`sales_returns`, `server/src/models/SalesReturn.ts`)**: immutable return snapshots (`RET-<FY>-XXXX`), `outstandingAdjustmentPaise`, `refundableCapPaise`, cached `refundedAmountPaise`, `refundStatus`, `restockStatus`.
  - Unique `{ businessId: 1, returnNumber: 1 }`; query `{ businessId: 1, invoiceId: 1 }`, `{ businessId: 1, returnDate: -1 }`, `{ businessId: 1, refundStatus: 1 }`.
- **`CreditAdjustment` (`credit_adjustments`, `server/src/models/CreditAdjustment.ts`)**: immutable credit-note ledger (updates & deletes blocked).
  - Unique `{ businessId: 1, returnId: 1 }`; query `{ businessId: 1, invoiceId: 1 }`.
- **`Refund` (`refunds`, `server/src/models/Refund.ts`)**: immutable outgoing refund ledger (`REF-<FY>-XXXX`), strictly isolated from incoming `payments` (updates & deletes blocked).
  - Unique `{ businessId: 1, refundReference: 1 }`; query `{ businessId: 1, returnId: 1 }`, `{ businessId: 1, invoiceId: 1 }`, `{ businessId: 1, refundDate: -1 }`.

---

## 2. API Endpoints & RBAC (`/api/v1/returns`, `/api/v1/refunds`)

| Method | Path                         | Permission                                                                         | Behavior                                                                                                                                                 |
| ------ | ---------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/returns`                   | `billing:view_history` \| `billing:cancel_adjust`                                  | Paginated returns + summary KPIs                                                                                                                         |
| `GET`  | `/returns/:returnId`         | Same                                                                               | Single return snapshot (`404` cross-tenant)                                                                                                              |
| `POST` | `/returns`                   | `billing:cancel_adjust` (+ `inventory:update_stock` if restocking) + `originCheck` | Requires `Idempotency-Key`. Credit-note-first accounting inside `idempotencyService.executeInTransaction()`; writes `RETURN_RESTOCK_IN` `StockMovement`s |
| `POST` | `/returns/:returnId/refunds` | `billing:cancel_adjust` + `originCheck`                                            | Requires `Idempotency-Key`. Caps outgoing refund to `min(remainingOnReturn, unreservedPaidPool)`                                                         |
| `GET`  | `/refunds`                   | `billing:view_history` \| `billing:cancel_adjust`                                  | Outgoing refund ledger                                                                                                                                   |

---

## 3. Credit-Note-First Accounting Guarantees

- Reduces unpaid invoice balance FIRST before creating refundable excess.
- Confirming a return **never** automatically records a cash refund.
- Damaged items are never restockable (`restock` forced `false`).
- Final returned units absorb exact proportional remainder paise.
- Canonical `StockMovement` type `RETURN_RESTOCK_IN` is used (`sourceType: 'SalesReturn'`).
- Added `client/src/features/returns/api/returnsApi.ts` with typed DTO mappers.

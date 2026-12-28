# Phase 3 — Task 6: Purchases & Stock Inward

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Model & Indexes

- **`Purchase` (`purchases`, `server/src/models/Purchase.ts`)**: immutable `businessId`, `purchaseReference` (`PO-<FY>-XXXX`), supplier snapshot, line item snapshots (`quantityOrdered`, `quantityReceived`, `unitPurchasePricePaise`, `taxRatePercent`, totals), informational supplier payment fields (`amountPaidPaise`, `balanceDuePaise`, `paymentStatus`), `stockStatus` (`DRAFT | PENDING | PARTIALLY_RECEIVED | RECEIVED | CANCELLED`), and `receiptHistory[]`. Hard-delete blocked via `pre` hooks.
  - Unique `{ businessId: 1, purchaseReference: 1 }`
  - Query `{ businessId: 1, purchaseDate: -1 }`, `{ businessId: 1, stockStatus: 1, purchaseDate: -1 }`, `{ businessId: 1, paymentStatus: 1 }`

---

## 2. API Endpoints & RBAC (`/api/v1/purchases`)

| Method | Path                   | Permission                                                              | Behavior                                                                                                                                                                                                                                |
| ------ | ---------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/`                    | `inventory:update_stock` or `inventory:manage_products`                 | Paginated PO list, search/date/status filters, KPI summary                                                                                                                                                                              |
| `GET`  | `/:purchaseId`         | Same                                                                    | Single PO (`404` cross-tenant)                                                                                                                                                                                                          |
| `POST` | `/`                    | Same + `originCheck`                                                    | Creates PO (`PO-<FY>-XXXX`) via `Counter` inside `runInTransaction()`. **Never changes stock.**                                                                                                                                         |
| `POST` | `/:purchaseId/receive` | `inventory:update_stock` + `originCheck`                                | Requires `Idempotency-Key`. Partial/full receive inside `idempotencyService.executeInTransaction()`; increments active `Product.availableStock`, appends `PURCHASE_IN` `StockMovement` rows, updates `receiptHistory` and `stockStatus` |
| `POST` | `/:purchaseId/cancel`  | `inventory:update_stock` or `inventory:manage_products` + `originCheck` | Only `DRAFT` or `PENDING` POs                                                                                                                                                                                                           |

---

## 3. Integrity & Frontend Integration

- Creating a purchase never alters inventory; over-receiving, receiving archived products, duplicate receiving, and cancelling partially/fully received orders are rejected (`409`).
- Supplier payment status fields stay isolated from customer `payments` / `payment_allocations`.
- Added `client/src/features/purchases/api/purchasesApi.ts` and connected `StockInwardPage`, `CreatePurchaseModal`, and `ReceiveStockModal` to live APIs with `Idempotency-Key` support and live `useProductStore` refresh after receipt.

# Phase 3 — Financial & Inventory Integrity Specification

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Goal:** Define server-side invariants, calculation parity with Phase 2 utilities, idempotency, concurrency control, and exact MongoDB transaction boundaries so persisted financial and inventory state can never drift or corrupt.

---

## 1. Integer-Paise Monetary Rules

- **Never use floats for money storage or arithmetic.** Store every price, discount, tax, total, paid amount, credit adjustment, refund, and balance as a **safe integer in paise** (`₹1 = 100 paise`).
- Validate every monetary input via Zod (`z.number().int().nonnegative().safe()` or strict string-to-paise parser matching `client/src/features/billing/utils/billingCalculations.ts`).
- Server **recomputes every subtotal, discount allocation, tax, and grand total from authoritative DB records** (`Product.sellingPricePaise`, `Product.taxRatePercent`). Never accept client-computed totals.

---

## 2. GST & Proportional Invoice-Level Discount Allocation

Must mirror `calculateBillTotals()` (`client/src/features/billing/utils/billingCalculations.ts`) and `calculatePurchaseTotals()` (`client/src/features/purchases/utils/purchaseCalculations.ts`) identically:

1. `lineSubtotalPaise = unitPricePaise * quantity`
2. `subtotalPaise = sum(lineSubtotalPaise)`
3. `clampedDiscountPaise = min(max(0, discountPaise), subtotalPaise)`
4. For lines `0 .. n-2`: `lineDiscountPaise = round((lineSubtotalPaise * clampedDiscountPaise) / subtotalPaise)`
5. For line `n-1`: `lineDiscountPaise = clampedDiscountPaise - sum(allocatedDiscounts)` (exact remainder — guarantees `sum(lineDiscountPaise) === clampedDiscountPaise`).
6. `lineTaxablePaise = max(0, lineSubtotalPaise - lineDiscountPaise)`
7. `lineTaxPaise = round((lineTaxablePaise * taxRatePercent) / 100)`
8. `taxPaise = sum(lineTaxPaise)`, `grandTotalPaise = (subtotalPaise - clampedDiscountPaise) + taxPaise`.

_For full-precision rounding audit:_ Verify edge cases with `1/3` splits and `0%` GST items in unit tests shared conceptually between client and server.

---

## 3. Credit-Note-First Return & Refund Accounting

Mirrors the Phase 2 Task 11 correction (`useSalesReturnStore.ts` + `useInvoicePaymentStore.ts`):

1. **Immutability:** Never overwrite `Invoice.grandTotalPaise`, `Invoice.subtotalPaise`, `Invoice.taxPaise`, or `Invoice.items[]`.
2. **Return Value (`returnTotalPaise`):** Exact proportional share of the original line's `subtotal`, `discount`, and `tax`. For the final remaining units of a line (`prevReturned + currentReturn === originalQty`), compute exact remainder (`fullLineTotal - sum(previousLineReturnTotals)`) so cumulative full returns match `Invoice.grandTotalPaise` to the exact paise.
3. **Credit-Note-First Offset:**
   - `effectiveCollectiblePaise = max(0, invoice.grandTotalPaise - sum(unique credit_adjustments.amountPaise))`
   - `effectiveBalanceDuePaise = max(0, effectiveCollectiblePaise - invoice.amountPaidPaise)`
   - `outstandingAdjustmentPaise = min(returnTotalPaise, effectiveBalanceDuePaise)`
   - `excessAboveUnpaidPaise = max(0, returnTotalPaise - outstandingAdjustmentPaise)`
   - `availableUnreservedPaidPool = max(0, invoice.amountPaidPaise - sum(refunds.amountPaise) - sum(otherReturns.remainingRefundableCap))`
   - `refundableCapPaise = min(excessAboveUnpaidPaise, availableUnreservedPaidPool)`
4. **Separate ledgers:** Incoming customer settlements live in `payments` / `payment_allocations`. Return credits live in `credit_adjustments` (unique `{ businessId, returnId }`). Outgoing refunds live in `refunds`.
5. **No auto-refunds:** Confirming a return never automatically creates a `refunds` document.
6. **Payment cap after return:** Recording a customer payment validates strictly against `effectiveBalanceDuePaise`, preventing overpayment after a return reduces the invoice balance.

---

## 4. Inventory Integrity & Stock Ledger Rules

1. **Single authoritative stock balance:** `products.availableStock` (non-negative integer).
2. **Forbidden mutation path:** `PATCH /api/v1/products/:id` **must never accept or update `availableStock`**.
3. **Every stock mutation writes a `stock_movements` row** in the same MongoDB transaction recording `balanceBefore`, `quantityDelta`, `balanceAfter`, `movementType`, `sourceType`, `sourceId`, `sourceReference`, `performedBy`.
4. **Purchase receiving:**
   - Creating a purchase never touches `products.availableStock`.
   - Receiving (`POST /purchases/:id/receive`) validates `0 < incomingQty <= (quantityOrdered - quantityReceived)` per line, rejects `CANCELLED`/`RECEIVED` POs, increments `availableStock`, appends `receiptHistory`, writes `PURCHASE_IN` `stock_movements`, and updates `stockStatus`.
5. **Physical Stock Audit stale-snapshot safety:**
   - Finalization (`POST /stock-audits/:id/finalize`) loads EVERY selected product inside the transaction and verifies:
     - product exists, belongs to `businessId`, and is `ACTIVE`
     - `liveProduct.availableStock === auditItem.systemQuantity` (optimistic snapshot lock!)
   - If ANY product changed, **abort the entire transaction**, return `409 STALE_STOCK_SNAPSHOT` with affected `productId`/`snapshotQty`/`currentQty`, keep audit `DRAFT`, modify zero stock.
   - Provide `POST /stock-audits/:id/refresh-stale` to update stale items' `systemQuantity` to live stock and clear their `physicalQuantity` to `null` (forcing recount while preserving unaffected counts).
   - Unique index `{ businessId: 1, auditId: 1, productId: 1 }` on `stock_adjustments` makes double-finalization impossible at DB level.
6. **Sales Return restock:**
   - Only lines with `restock === true && condition !== 'Damaged'` increase stock (`RETURN_RESTOCK_IN`).
   - Archived/missing products in a restock batch abort the entire return transaction atomically.

---

## 5. Idempotency & Concurrency Control

| Risk                                                                                                         | Mechanism                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Double-click / network retry on create invoice, record payment, receive stock, create return, process refund | Require optional/recommended `Idempotency-Key` header persisted in `idempotency_keys` (unique `{ businessId, key }`, 24h TTL) **inside the same transaction**. Same key + different body hash → `409 IDEMPOTENCY_KEY_REUSED`.                      |
| Concurrent POS sales deducting last unit                                                                     | Conditional atomic update inside transaction: `Product.updateOne({ _id, businessId, status: 'ACTIVE', availableStock: { $gte: qty } }, { $inc: { availableStock: -qty } }, { session })`. `matchedCount === 0` → abort & `409 INSUFFICIENT_STOCK`. |
| Concurrent payments overpaying same invoice                                                                  | Transaction + conditional update / version check on `Invoice` (`optimisticConcurrency: true` or `$expr`/version check) re-reading `effectiveBalanceDuePaise` inside the session.                                                                   |
| Concurrent purchase double-receive                                                                           | Transaction + conditional update checking `stockStatus: { $in: ['DRAFT', 'PENDING', 'PARTIALLY_RECEIVED'] }` and re-verifying remaining qty per line.                                                                                              |
| Concurrent audit double-finalize                                                                             | Transaction + conditional status transition `{ _id, businessId, status: 'DRAFT' }` → `'COMPLETED'` plus unique `{ businessId, auditId, productId }` on `stock_adjustments`.                                                                        |
| Concurrent duplicate returns exceeding invoice qty                                                           | Transaction reading all existing `sales_returns` for `invoiceId` and bumping invoice `__v` / `returnSeq` to serialize concurrent writes on the same invoice (MongoDB write-conflict retry!).                                                       |
| Transient MongoDB `WriteConflict` / `TransientTransactionError`                                              | `session.withTransaction()` automatically retries transient errors when the callback is pure/side-effect-free (no emails or external HTTP inside the transaction!).                                                                                |

---

## 6. MongoDB Transaction Boundaries

Every operation below **must** execute inside `withTransaction(async (session) => { ... })` (requires MongoDB replica set / Atlas):

| Operation                                                | Documents Read/Written Inside Transaction                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create Invoice (`POST /invoices`)                        | Read `Customer` + `Product[]`; increment `counters`; conditional `$inc: -qty` on each `Product`; create `Invoice`; create `stock_movements` (`SALE_OUT`); optional initial `Payment` + `PaymentAllocation`; write `AuditLog`; save `IdempotencyKey`.                                                                                                                                                                                             |
| Record Payment (`POST /payments`)                        | Read `Invoice` + `credit_adjustments` + `payment_allocations`; validate `amount <= effectiveBalanceDue`; increment `counters`; create `Payment` + `PaymentAllocation`; update cached `Invoice.amountPaidPaise`, `effectiveBalanceDuePaise`, `paymentStatus`; write `AuditLog`; save `IdempotencyKey`.                                                                                                                                            |
| Receive Purchase Stock (`POST /purchases/:id/receive`)   | Conditional lock/read `Purchase`; validate remaining qty per line; `$inc: +qty` on each `Product`; write `stock_movements` (`PURCHASE_IN`); update `Purchase.items[].quantityReceived`, `receiptHistory`, `stockStatus`; write `AuditLog`; save `IdempotencyKey`.                                                                                                                                                                                |
| Finalize Stock Audit (`POST /stock-audits/:id/finalize`) | Conditional lock/read `StockAudit` (`status: 'DRAFT'`); read ALL selected `Product[]` verifying `ACTIVE` + `availableStock === systemQuantity`; apply non-zero deltas; create `stock_adjustments` + `stock_movements` (`AUDIT_ADJUSTMENT`); set `status: 'COMPLETED'`; write `AuditLog`.                                                                                                                                                         |
| Create Sales Return (`POST /returns`)                    | Lock/read `Invoice` (bump version/returnLock); read prior `sales_returns` + `credit_adjustments` + `refunds`; validate remaining returnable qty; atomic `restockReturnedBatch` on active products + `stock_movements` (`RETURN_RESTOCK_IN`); increment `counters`; create `SalesReturn` + `CreditAdjustment`; update cached `Invoice.returnedCreditPaise`, `effectiveBalanceDuePaise`, `paymentStatus`; write `AuditLog`; save `IdempotencyKey`. |
| Process Outgoing Refund (`POST /returns/:id/refunds`)    | Lock/read `SalesReturn` + `Invoice` + `refunds`; revalidate `amount <= min(remainingOnReturn, liveRemainingPaidPool)`; increment `counters`; create `Refund`; update cached `SalesReturn.refundedAmountPaise`, `refundStatus`; write `AuditLog`; save `IdempotencyKey`.                                                                                                                                                                          |
| Create Product w/ Opening Stock (`POST /products`)       | Create `Product`; if `openingStock > 0`, write `stock_movements` (`OPENING_STOCK`); write `AuditLog`.                                                                                                                                                                                                                                                                                                                                            |
| Cancel Invoice (`POST /invoices/:id/cancel`)             | Read `Invoice` + check zero active `sales_returns` & zero `payments`; set `CANCELLED`; restore stock + write `stock_movements` (`SALE_CANCEL_IN`); write `AuditLog`.                                                                                                                                                                                                                                                                             |

---

## 7. Reconciliation Job / Sanity Check (Recommended)

Implement a lightweight read-only verification script (`server/src/scripts/reconcile.ts` in Phase 3 final hardening) that compares:

- `products.availableStock` vs `sum(stock_movements.quantityDelta)` for every product.
- `invoices.amountPaidPaise` vs `sum(payment_allocations.allocatedAmountPaise)`.
- `invoices.returnedCreditPaise` vs `sum(credit_adjustments.amountPaise)`.
- `sales_returns.refundedAmountPaise` vs `sum(refunds.amountPaise)`.

Any drift flags immediately before production cutover.

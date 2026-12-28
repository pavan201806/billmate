# Phase 3 — Task 4: Invoices & New Billing POS

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`  
**Previous Commits:** `e2334ed` (Task 1), `5bb1388` (Task 2), `ac990a6` (Master Implementation Plan), `b29dc28` (Task 3)

---

## 1. Objective & Scope

Task 4 introduces persistent, immutable MongoDB invoices with server-recomputed integer-paise GST/discount math, atomic `SALE_OUT` stock deductions, idempotent checkout via `Idempotency-Key`, business-scoped Indian FY invoice numbering, cancellation stock restoration (`SALE_CANCEL_IN`), and live frontend integration for **New Billing (POS)** and **Billing History**.

Out of scope for Task 4 (deferred cleanly to later Phase 3 tasks):

- Incoming customer payment collection and `PaymentAllocation` APIs (Task 5).
- Supplier purchases and receiving APIs (Task 6).
- Physical stock audits and adjustments (Task 7).
- Sales returns, credit notes, and outgoing refunds (Task 8).
- Aggregation-based dashboard and reports APIs (Task 10).

Accordingly, `POST /api/v1/invoices` records `initialPaymentMethod` only and initializes `amountPaidPaise: 0`, `returnedCreditPaise: 0`, `effectiveBalanceDuePaise: grandTotalPaise`, and `paymentStatus: 'PENDING'` (or `'PAID'` when `grandTotalPaise === 0`).

---

## 2. `Invoice` Mongoose Model & Indexes

File: `server/src/models/Invoice.ts` (`invoices` collection, registered in `server/src/scripts/syncIndexes.ts`).

| Field                                        | Type / Rules                                                                                                                                                                                                                                                                         | Mutability | Notes                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------- |
| `businessId`                                 | `ObjectId` (ref `Business`)                                                                                                                                                                                                                                                          | Immutable  | Mandatory tenant scope                                            |
| `invoiceNumber`                              | `String` (uppercase `INV-<FY>-XXXX`)                                                                                                                                                                                                                                                 | Immutable  | Allocated atomically via `Counter` (`INVOICE`, FY period)         |
| `customerId`                                 | `ObjectId \| null` (ref `Customer`)                                                                                                                                                                                                                                                  | Immutable  | `null` for Walk-in Customer                                       |
| `customerSnapshot`                           | Embedded snapshot (`customerCode`, `name`, `phone`, `gstin?`, `address?`, `customerType`)                                                                                                                                                                                            | Immutable  | Frozen at billing time (`WALK_IN` sentinel when walk-in)          |
| `invoiceDate`                                | `Date`                                                                                                                                                                                                                                                                               | Immutable  | Server timestamp at creation                                      |
| `businessDateKey`                            | `String` (`YYYY-MM-DD`)                                                                                                                                                                                                                                                              | Immutable  | Computed in `Asia/Kolkata` timezone                               |
| `items[]`                                    | Embedded `InvoiceItemSnapshot[]` (`productId`, `productName`, `sku`, `category`, `unit`, `quantity`, `unitPricePaise`, `standardPricePaise`, `priceOverriddenBy?`, `taxRatePercent`, `lineSubtotalPaise`, `lineDiscountPaise`, `lineTaxablePaise`, `lineTaxPaise`, `lineTotalPaise`) | Immutable  | Frozen product metadata, rate, GST, and per-line calculated paise |
| `subtotalPaise`                              | Safe integer `>= 0`                                                                                                                                                                                                                                                                  | Immutable  | Sum of `unitPricePaise * quantity`                                |
| `discountPaise`                              | Safe integer `>= 0`                                                                                                                                                                                                                                                                  | Immutable  | Validated `0 <= discountPaise <= subtotalPaise`                   |
| `taxableAmountPaise`                         | Safe integer `>= 0`                                                                                                                                                                                                                                                                  | Immutable  | `subtotalPaise - discountPaise`                                   |
| `taxPaise`                                   | Safe integer `>= 0`                                                                                                                                                                                                                                                                  | Immutable  | Sum of rounded per-line GST                                       |
| `grandTotalPaise`                            | Safe integer `>= 0`                                                                                                                                                                                                                                                                  | Immutable  | `taxableAmountPaise + taxPaise`                                   |
| `initialPaymentMethod`                       | `'CASH' \| 'UPI' \| 'CARD' \| 'BANK_TRANSFER'`                                                                                                                                                                                                                                       | Immutable  | Intended payment method selected at POS                           |
| `createdBy`, `createdByName`                 | `ObjectId` + `String` snapshot                                                                                                                                                                                                                                                       | Immutable  | Actor audit reference                                             |
| `invoiceStatus`                              | `'ACTIVE' \| 'CANCELLED'`                                                                                                                                                                                                                                                            | Guarded    | Transitions `ACTIVE -> CANCELLED` only when unpaid & unreturned   |
| `cancelledAt`, `cancelledBy`, `cancelReason` | Nullable metadata                                                                                                                                                                                                                                                                    | Guarded    | Populated only on cancellation                                    |
| `amountPaidPaise`                            | Safe integer `>= 0` (cached summary, default `0`)                                                                                                                                                                                                                                    | Derived    | Authoritatively maintained starting Task 5                        |
| `returnedCreditPaise`                        | Safe integer `>= 0` (cached summary, default `0`)                                                                                                                                                                                                                                    | Derived    | Authoritatively maintained starting Task 8                        |
| `effectiveBalanceDuePaise`                   | Safe integer `>= 0` (cached summary)                                                                                                                                                                                                                                                 | Derived    | `grandTotalPaise` on creation (`0` on cancel)                     |
| `paymentStatus`                              | `'PAID' \| 'PARTIAL' \| 'PENDING'` (cached summary)                                                                                                                                                                                                                                  | Derived    | `'PENDING'` (or `'PAID'` for zero total) on creation              |

**Delete protection:** Mongoose `pre` hooks block `deleteOne` (document and query), `deleteMany`, and `findOneAndDelete` so financial invoice records cannot be hard-deleted.

**Indexes:**

- Unique `{ businessId: 1, invoiceNumber: 1 }`
- Query `{ businessId: 1, businessDateKey: -1, invoiceStatus: 1 }`
- Query `{ businessId: 1, customerId: 1, invoiceStatus: 1 }`
- Query `{ businessId: 1, invoiceStatus: 1, paymentStatus: 1, effectiveBalanceDuePaise: 1 }`

---

## 3. API Endpoints & RBAC (`/api/v1/invoices`)

All routes require Bearer JWT authentication (`createRequireAuth`). `businessId` comes strictly from `req.auth.businessId`. State-changing routes enforce `originCheck`.

| Method | Path                 | Permission                                                                                                      | Header / Body Rules                                                                                                                                                                                          | Status Codes                                                                        |
| ------ | -------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `GET`  | `/`                  | `billing:view_history`                                                                                          | Query: `page`, `limit` (1–100), `search`, `fromDate`, `toDate`, `paymentStatus`, `invoiceStatus`, `paymentMethod`, `customerId`, `sortBy`, `sortOrder`                                                       | `200`, `400`, `401`, `403`                                                          |
| `GET`  | `/:invoiceId`        | `billing:view_history`                                                                                          | Valid ObjectId param (`404` for missing or cross-tenant)                                                                                                                                                     | `200`, `400`, `401`, `403`, `404`                                                   |
| `POST` | `/`                  | `billing:create` (+ `pos:edit_wholesale_rate` only when `overrideUnitPricePaise !== product.sellingPricePaise`) | Required `Idempotency-Key` header (8–128 chars). Body: `{ customerId: string \| null, items: [{ productId, quantity, overrideUnitPricePaise? }], discountPaise, paymentMethod }`. Ignores any client totals. | `201` (new), `200` (`X-Idempotent-Replay: true`), `400`, `401`, `403`, `404`, `409` |
| `POST` | `/:invoiceId/cancel` | `billing:cancel_adjust`                                                                                         | Optional `{ reason?: string }` (max 300 chars). Only active invoices with `amountPaidPaise === 0` and `returnedCreditPaise === 0` can cancel.                                                                | `200`, `400`, `401`, `403`, `404`, `409`                                            |

Search regex terms are escaped with `escapeRegex()`, and sort fields are allowlisted (`invoiceDate`, `grandTotal`, `invoiceNumber`).

---

## 4. Invoice Numbering & Date Rules

Utility: `server/src/utils/billing.ts`.

- **Timezone:** `DEFAULT_BUSINESS_TIMEZONE = 'Asia/Kolkata'`.
- **Business date key:** `getBusinessDateKey(date)` formats `YYYY-MM-DD` in `Asia/Kolkata`.
- **Indian financial year period:** `getIndianFinancialYearPeriod(date)` computes `YY(YY+1)` starting April 1 in `Asia/Kolkata` (e.g. `2026-12-28` → `'2627'`, `2027-04-01` → `'2728'`).
- **Counter allocation:** Inside the invoice transaction, `counterService.nextSequence(auth.businessId, 'INVOICE', { period: fyPeriod, session })` formats `INV-2627-0001`, `INV-2627-0002`, etc. No sequence is consumed if the transaction aborts.

---

## 5. Transaction, Stock Deduction & Idempotency

`createInvoice` runs inside `idempotencyService.executeInTransaction()`:

1. **Pre-validation:** Reject duplicate `productId` lines (`400 DUPLICATE_PRODUCT_LINE`).
2. **Idempotency claim & lock:** Acquires or replays `IdempotencyKey` (`operation: 'POST:/api/v1/invoices'`) using the request fingerprint hash.
   - Same key + same payload replays HTTP `200` with `X-Idempotent-Replay: true` without double-deducting stock or incrementing the invoice counter.
   - Same key + different payload rejects with `409 IDEMPOTENCY_KEY_REUSED`.
3. **Customer & product validation inside `session`:**
   - When `customerId` is `null`, freezes the `WALK_IN` snapshot (`customerCode: 'WALK-IN'`, `name: 'Walk-in Customer'`, `phone: '—'`, `customerType: 'WALK_IN'`).
   - Otherwise requires an existing `ACTIVE` customer inside `auth.businessId` (`404 CUSTOMER_NOT_FOUND` or `400 CUSTOMER_INACTIVE`).
   - Loads each product inside `auth.businessId` (`404 PRODUCT_NOT_FOUND` or `400 PRODUCT_INACTIVE`).
   - Checks `pos:edit_wholesale_rate` only when `overrideUnitPricePaise` differs from `product.sellingPricePaise` (`403 PERMISSION_DENIED` otherwise).
4. **Server-side integer-paise calculation:** Recomputes subtotal, pro-rated discount (remainder absorbed by last line), taxable amount, per-line rounded GST, and grand total using `calculateInvoiceTotals()`. Rejects `discountPaise > subtotalPaise` (`400 INVALID_DISCOUNT`).
5. **Conditional atomic stock decrement:** Executes `decrementProductStockAtomic` (`status: 'ACTIVE'`, `availableStock: { $gte: quantity }`, `$inc: { availableStock: -quantity }`). If any line fails, throws `409 INSUFFICIENT_STOCK` and rolls back the entire transaction with zero partial deductions.
6. **Numbering, persistence & ledger:** Allocates `invoiceNumber`, inserts immutable `Invoice`, appends `SALE_OUT` `StockMovement` entries (`sourceType: 'Invoice'`), writes `AuditLog` (`INVOICE_CREATED`), and marks the idempotency record `COMPLETED` in the same transaction.

`cancelInvoice` runs inside `runInTransaction()`:

1. Verifies invoice exists in `auth.businessId` (`404`), is not already cancelled (`409 ALREADY_CANCELLED`), and has `amountPaidPaise === 0 && returnedCreditPaise === 0` (`409 INVOICE_NOT_CANCELLABLE`).
2. Guards the transition atomically (`invoiceStatus: 'ACTIVE', amountPaidPaise: 0, returnedCreditPaise: 0` → `CANCELLED`, `effectiveBalanceDuePaise: 0`).
3. Restores stock via `incrementProductStockAtomic` and appends `SALE_CANCEL_IN` `StockMovement` rows plus `AuditLog` (`INVOICE_CANCELLED`).

---

## 6. Integer-Paise Calculation Parity

`server/src/utils/billing.ts` mirrors `client/src/features/billing/utils/billingCalculations.ts`:

- Every monetary value is an integer number of paise (`₹1 = 100 paise`).
- `lineSubtotalPaise = unitPricePaise * quantity`.
- Discount distributes proportionally across lines using `Math.floor((discountPaise * lineSubtotalPaise) / subtotalPaise)` with the remaining rounding paise assigned to the final line.
- `lineTaxablePaise = lineSubtotalPaise - lineDiscountPaise`.
- `lineTaxPaise = Math.round((lineTaxablePaise * taxRatePercent) / 100)`.
- `lineTotalPaise = lineTaxablePaise + lineTaxPaise`.
- Totals are exact sums of lines; client-supplied totals are never accepted.

---

## 7. Frontend Integration & Downstream Compatibility

- **New API client:** `client/src/features/billing/api/invoicesApi.ts` wraps `GET /invoices`, `GET /invoices/:id`, `POST /invoices` (with `Idempotency-Key` header and `X-Idempotent-Replay` detection), and `POST /invoices/:id/cancel`, with bidirectional DTO ↔ UI status/method mappers and `generateIdempotencyKey()`.
- **`NewBillingPage` & `CheckoutPreviewModal`:**
  - Keeps existing Stitch UI layout intact.
  - Generates a fresh `Idempotency-Key` per checkout draft and **reuses the exact key on retry** after an API failure; resets on cart/customer/discount/method edits, Clear Cart, or Start New Bill.
  - Maps `WALK_IN_CUSTOMER` → `customerId: null`.
  - Shows persisted confirmation with the generated `invoiceNumber` (and replay indicator when applicable), refreshes active products from `/api/v1/products` so deducted stock updates live on POS, and provides a **Start New Bill** action.
  - Updates persistence notice text accurately (invoices save and deduct stock atomically; payment collections are recorded separately in Task 5).
  - Keeps `isLoading={isProductsLoading && activeProducts.length === 0}` on `ProductBrowserCard` to avoid flickering already-loaded items during refresh.
- **`BillingHistoryPage` & `InvoiceDetailModal`:**
  - Reads live persisted invoices from `GET /api/v1/invoices` with 150ms debounced search, date range, payment status, invoice status, payment method filters, server pagination, server KPI summary, loading/empty/error/retry states.
  - Preserves Copy Invoice # and Print Invoice actions and displays immutable snapshot metadata.
  - Updates notice banners to reflect live persisted invoices while noting that payment collections and sales returns will synchronize live in Tasks 5 and 8.
- **Downstream mock-only module preservation:**
  - `client/src/features/payments/store/useInvoicePaymentStore.ts` is **completely untouched**, so `PaymentCollectionsPage`, `SalesReturnsPage`, and `ReportsAnalyticsPage` continue operating cleanly on their mock stores until Tasks 5, 8, and 10.
  - In `client/src/test/paymentCollections.test.tsx`, `invoicesApi.listInvoices` is stubbed to delegate to `useInvoicePaymentStore.getState()` so that test continues verifying the mock Payment Collections → Billing History flow during the transition.

---

## 8. Security & Multi-Tenancy Controls

- All repository reads/writes require and filter by `req.auth.businessId`; cross-tenant invoice reads and cancellations return `404`.
- Client-supplied `businessId`, totals, line prices (unless authorized with `pos:edit_wholesale_rate`), and payment status are never trusted.
- CSRF/Origin checks (`originCheck`) protect `POST /api/v1/invoices` and `POST /api/v1/invoices/:invoiceId/cancel`.
- Invoice documents cannot be deleted via Mongoose delete APIs, and historical snapshots remain unaffected by later product or customer updates.

---

## 9. Verification Results

Executed after Task 4 changes:

| Command                                      | Result | Details                                                                                                                                                       |
| -------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`                       | Passed | All matched files formatted with Prettier                                                                                                                     |
| `npm run typecheck`                          | Passed | `client` (`tsc -b --noEmit`) and `server` (`tsc -p tsconfig.json --noEmit`) exited `0`                                                                        |
| `npm run lint`                               | Passed | `eslint .` clean in both `client` and `server`                                                                                                                |
| `npm run build`                              | Passed | `client` Vite production build and `server` `tsc` build exited `0`                                                                                            |
| `npm test --prefix server`                   | Passed | `70/70` tests (`18/18` suites, `0` failed, `3.6s`), including `11` new tests in `server/tests/invoices-api.test.ts`                                           |
| `npm test --prefix client -- --maxWorkers=2` | Passed | `81/81` tests (`15/15` files, `0` failed, `40.56s`), including updated `newBillingPos.test.tsx`, `billingHistory.test.tsx`, and `paymentCollections.test.tsx` |

---

## 10. Known Limitations

- **Live MongoDB replica-set tests not executed in this environment:** No local `mongod` or `server/.env` is configured in the workspace. Backend integration tests use isolated in-memory repositories and a rollback-simulating transaction runner. Live multi-document transactions, real concurrent last-unit checkout races, partial/unique index enforcement, and `syncIndexes.ts` execution remain to be verified against a live replica set (Task 11).
- **Counter-payment hook deferred to Task 5:** Newly created invoices start with `amountPaidPaise: 0` / `paymentStatus: 'PENDING'` until Task 5 introduces persistent `Payment` and `PaymentAllocation` records.
- **POS catalog pagination ceiling:** `NewBillingPage` currently loads up to `100` active products on mount (server search-as-you-type recommended for catalogs exceeding 100 SKUs).

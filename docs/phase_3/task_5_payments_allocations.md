# Phase 3 — Task 5: Payments & Payment Allocations

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Models & Indexes

- **`Payment` (`payments`, `server/src/models/Payment.ts`)**: immutable incoming receipt ledger (`businessId`, `receiptReference` `REC-<FY>-XXXX`, `customerId`, `customerSnapshot`, `amountPaise`, `paymentMethod`, `paymentDate`, `paidAt`, `transactionReference?`, `notes?`, `recordedBy`, `recordedByName`, `status: 'POSTED' | 'VOIDED'`). Hard-delete blocked via `pre` hooks.
  - Unique `{ businessId: 1, receiptReference: 1 }`
  - Query `{ businessId: 1, paymentDate: -1 }`, `{ businessId: 1, paymentMethod: 1, paymentDate: -1 }`, `{ businessId: 1, customerId: 1, paymentDate: -1 }`
- **`PaymentAllocation` (`payment_allocations`, `server/src/models/PaymentAllocation.ts`)**: immutable link table (`businessId`, `paymentId`, `invoiceId`, `allocatedAmountPaise`). Update and delete operations blocked via `pre` hooks.
  - Unique `{ businessId: 1, paymentId: 1, invoiceId: 1 }`
  - Query `{ businessId: 1, invoiceId: 1 }`

---

## 2. API Endpoints & RBAC

All endpoints enforce `createRequireAuth`, `payments:record`, and tenant scoping by `req.auth.businessId` (`originCheck` on `POST`).

| Method | Endpoint                      | Behavior                                                                                                           |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/api/v1/payments`            | Paginated receipt history with search/date/method/customer/invoice filters                                         |
| `GET`  | `/api/v1/payments/:paymentId` | Single receipt with hydrated allocations (`404` cross-tenant)                                                      |
| `POST` | `/api/v1/payments`            | Requires `Idempotency-Key`. Single or multi-invoice allocations inside `idempotencyService.executeInTransaction()` |
| `GET`  | `/api/v1/collections/summary` | Returns `{ totalOutstandingPaise, totalCollectedPaise, pendingCount, partialCount, outstandingInvoiceCount }`      |

---

## 3. Financial Integrity Safeguards

- `sum(allocations.amountPaise) === amountPaise`, positive safe integer paise, no duplicate `invoiceId`, and same customer across multi-invoice allocations.
- Authoritative paid amount is recomputed from `payment_allocations` inside the transaction before updating cached `Invoice` summary fields (`amountPaidPaise`, `effectiveBalanceDuePaise`, `paymentStatus`) with optimistic guards (`amountPaidPaise`, `returnedCreditPaise`, `invoiceStatus: 'ACTIVE'`).
- Overpayments, cancelled invoices, and already-paid invoices return `409`.
- `customers.repository.ts` now derives `outstandingBalancePaise` live as `openingBalancePaise + sum(active invoice effectiveBalanceDuePaise)`.

---

## 4. Frontend Integration

- Added `client/src/features/payments/api/paymentsApi.ts`.
- Wired `PaymentCollectionsPage`, `RecordPaymentModal`, and `PaymentDetailModal` to live APIs with `Idempotency-Key` support, loading/error/retry states, and live refresh.
- Removed hardcoded `'12'` badge from `client/src/config/navigation.ts`; `Sidebar.tsx` now fetches live `outstandingInvoiceCount` from `/api/v1/collections/summary`.
- `useInvoicePaymentStore` remains temporarily for `SalesReturnsPage` (Task 8) and `ReportsAnalyticsPage` (Task 10).

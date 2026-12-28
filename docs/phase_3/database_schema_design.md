# Phase 3 — Database Schema Design Proposal (MongoDB / Mongoose)

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Principle:** Reuse existing Phase 1 authentication collections untouched where possible; extend only where required (`Business`, `AuditLog`). Every tenant-owned document stores an immutable `businessId: ObjectId` referencing `businesses._id`. All monetary values are strictly **integer paise** (`safe integer >= 0`, `₹1 = 100 paise`).

---

## 1. Existing Collections (Reuse / Minor Extension)

### 1.1 `businesses` (`server/src/models/Business.ts`) — **Extend**

Already stores `name`, `code` (unique uppercase), `email`, `phone`, `status`, `settings: { idleTimeoutMinutes, rememberTerminalHours }`.

- **Recommended extension (avoid separate `business_settings` collection unless settings grow large):**
  Extend `settings` subdocument with:
  - `legalName?`, `gstin?` (15-char GST regex), `address?`, `stateCode?`
  - `invoicePrefix` (default `'INV'`), `purchasePrefix` (`'PO'`), `returnPrefix` (`'RET'`), `refundPrefix` (`'REF'`), `auditPrefix` (`'AUD'`)
  - `defaultTaxInclusive: false` (reserved), `currency: 'INR'`
  - `printerPaperWidth: '58mm' | '80mm' | 'A4'` (default `'80mm'`), `autoPrintReceipt: false`
  - `notifications: { lowStockEnabled: true, paymentDueEnabled: true }`
  - `allowBillingStockNegative: false` (recommended always `false`)
- **Decision needed:** Confirm whether embedded `business.settings` suffices (recommended for v1 — single read in `requireAuth` / `/settings`) vs a separate `business_settings` collection.

### 1.2 `roles` (`server/src/models/Role.ts`) — **Reuse as-is**

Unique `{ businessId: 1, key: 1 }`. No schema changes required in Phase 3 v1.

### 1.3 `staff_users` (`server/src/models/StaffUser.ts`) — **Reuse as-is**

Already enforces `{ businessId: 1, username: 1 }` unique, global partial unique `email`, `passwordHash` (`select: false`), permission overrides, lockout fields, `status: 'ACTIVE' | 'INACTIVE'`.  
_Note:_ Align frontend `staffSchemas.ts` to server's max-32 username and required `phone`.

### 1.4 `sessions` & `password_reset_tokens` — **Reuse as-is**

No schema changes needed.

### 1.5 `audit_logs` (`server/src/models/AuditLog.ts`) — **Minor Enum Extension**

Already immutable (`updatedAt: false`, `versionKey: false`).

- **Optional extension:** Add `'RETURN'` and `'PURCHASE'` to `AUDIT_CATEGORIES` (currently `['AUTH', 'STAFF', 'BILLING', 'PAYMENT', 'INVENTORY', 'SETTINGS']`), or map returns to `'BILLING'`/`'PAYMENT'` and purchases to `'INVENTORY'`. Extending cleanly to include `'PURCHASE'` and `'RETURN'` improves filtering without breaking existing records.

---

## 2. New Infrastructure Collections

### 2.1 `counters` (Atomic Business-Scoped Numbering)

- **Fields:** `businessId` (ObjectId, immutable), `key` (`'INVOICE' | 'PAYMENT' | 'PURCHASE' | 'AUDIT' | 'RETURN' | 'REFUND' | 'CUSTOMER'`), `period` (e.g. `'2627'` Indian FY or `'GLOBAL'`), `seq` (Number, integer >= 0).
- **Indexes:** Unique `{ businessId: 1, key: 1, period: 1 }`.
- **Usage:** `findOneAndUpdate(..., { $inc: { seq: 1 } }, { upsert: true, new: true, session })` inside transactions so numbering (`INV-2627-0001`, `PO-2627-0001`, etc.) is gap-resistant and race-free per business.

### 2.2 `idempotency_keys` (Duplicate-Submit Protection)

- **Fields:** `businessId`, `staffUserId`, `key` (client-supplied UUID header `Idempotency-Key`), `method`, `path`, `requestHash` (SHA-256 of canonical body), `statusCode`, `responseBody` (Mixed), `expiresAt` (Date, e.g., +24h).
- **Indexes:** Unique `{ businessId: 1, key: 1 }`; TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`).
- **Rule:** Same key + different `requestHash` → `409 IDEMPOTENCY_KEY_REUSED`. Same key + matching hash → replay saved response.

---

## 3. New Domain Collections

### 3.1 `product_categories` (Optional Normalized Catalog Lookup)

- **Why:** Currently `Product.category` is a fixed 4-value union in `products/types.ts`. Supporting custom categories per business requires a tenant-scoped collection.
- **Fields:** `businessId`, `name` (trimmed, 2–60 chars), `slug` (lowercase), `isActive` (Boolean).
- **Indexes:** Unique `{ businessId: 1, slug: 1 }`.
- **Soft delete:** `isActive: false` (never hard-delete categories referenced by products).

### 3.2 `products`

- **Fields:**
  - `businessId` (ObjectId, immutable)
  - `name` (required, trim, 2–120 chars), `sku` (required, uppercase trim, 2–40 chars), `barcode?` (trim, 4–64 chars)
  - `categoryId?` (ref `ProductCategory`) + `category` (String fallback/denormalized name)
  - `description?` (max 500), `imageUrl?` (validated URL or omitted)
  - `purchasePricePaise` (int >= 0), `sellingPricePaise` (int >= 0; validate `selling >= purchase` if enforced by policy — note: allow warning or hard rule consistently with `productSchemas.ts`), `wholesalePricePaise?` (optional for `pos:edit_wholesale_rate`)
  - `taxRatePercent` (enum `[0, 5, 12, 18, 28]`)
  - `unit` (required, trim, e.g. `'Tin'`, `'Bag'`, `'Pack'`)
  - `availableStock` (int >= 0, **never writable via generic PATCH `/products/:id`** — mutated only by transactional inventory services!)
  - `lowStockThreshold` (int >= 0)
  - `version` (int >= 0, optimistic concurrency counter incremented on stock/catalog writes, or rely on Mongoose `optimisticConcurrency: true`)
  - `status` (`'ACTIVE' | 'INACTIVE'`)
  - `createdBy`, `updatedBy` (ObjectId ref `StaffUser`)
- **Indexes:**
  - Unique `{ businessId: 1, sku: 1 }`
  - Unique partial `{ businessId: 1, barcode: 1 }` where `barcode: { $type: 'string' }`
  - `{ businessId: 1, status: 1, category: 1 }`
  - `{ businessId: 1, status: 1, availableStock: 1 }` (low/out-of-stock queries)
  - Text or prefix index on `{ businessId: 1, name: 1 }`
- **Soft delete:** Archive via `status: 'INACTIVE'`. Never hard-delete.

### 3.3 `customers`

- **Fields:**
  - `businessId` (immutable)
  - `customerCode` (uppercase trim, generated via `counters` or user-supplied)
  - `name` (required, 2–120), `phone` (normalized 10-digit Indian mobile), `email?`, `customerType` (`'WHOLESALE' | 'RETAIL'`)
  - `address?`, `gstin?` (15-char regex when provided)
  - `creditLimitPaise?` (int >= 0)
  - `openingBalancePaise` (int >= 0, default `0`, immutable after creation or adjusted only via audited action — replaces ambiguous static `outstandingBalancePaise`!)
  - `status` (`'ACTIVE' | 'INACTIVE'`)
  - `createdBy`, `updatedBy`
- **Indexes:**
  - Unique `{ businessId: 1, customerCode: 1 }`
  - Unique `{ businessId: 1, phone: 1 }`
  - `{ businessId: 1, status: 1, customerType: 1 }`
  - `{ businessId: 1, name: 1 }`
- **Derived (not stored as authoritative):** Current `outstandingBalancePaise = openingBalancePaise + sum(active invoices effectiveBalanceDuePaise)`.
- **Soft delete:** `status: 'INACTIVE'`. Walk-in sales do **not** require a `customers` row (`customerId: null`, `customerType: 'WALK_IN'`, snapshot name `'Walk-in Customer'`).

### 3.4 `invoices` (Immutable Financial Document + Line Snapshots)

- **Fields:**
  - `businessId` (immutable), `invoiceNumber` (immutable, e.g. `'INV-2627-0001'`)
  - `customerId` (ObjectId ref `Customer` | `null` for walk-in)
  - `customerSnapshot`: `{ customerCode, name, phone, gstin?, address?, customerType: 'WHOLESALE' | 'RETAIL' | 'WALK_IN' }` (immutable)
  - `invoiceDate` (Date, immutable), `businessDateKey` (`'YYYY-MM-DD'` in business TZ for deterministic date-range reporting)
  - `items[]` (embedded **immutable** `InvoiceItemSnapshot`):
    `{ productId, productName, sku, category, unit, quantity, unitPricePaise, standardPricePaise, priceOverriddenBy?, taxRatePercent, lineSubtotalPaise, lineDiscountPaise, lineTaxPaise, lineTotalPaise }`
  - `subtotalPaise`, `discountPaise`, `taxableAmountPaise`, `taxPaise`, `grandTotalPaise` (all int >= 0, immutable, server-computed)
  - `initialPaymentMethod` (`'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'`)
  - `invoiceStatus` (`'ACTIVE' | 'CANCELLED'`), `cancelledAt?`, `cancelledBy?`, `cancelReason?`
  - **Cached summary fields** (updated strictly inside transactions with ledger source of truth!):
    `amountPaidPaise`, `returnedCreditPaise`, `effectiveBalanceDuePaise`, `paymentStatus` (`'PAID' | 'PARTIAL' | 'PENDING'`)
    _(Ledger tables `payments`/`payment_allocations` and `credit_adjustments` remain authoritative; cache enables fast indexed pagination & filtering and can be reconciled anytime!)_
  - `createdBy` (ObjectId ref `StaffUser`)
- **Indexes:**
  - Unique `{ businessId: 1, invoiceNumber: 1 }`
  - `{ businessId: 1, businessDateKey: -1, invoiceStatus: 1 }`
  - `{ businessId: 1, customerId: 1, invoiceStatus: 1 }`
  - `{ businessId: 1, invoiceStatus: 1, paymentStatus: 1, effectiveBalanceDuePaise: 1 }`
- **Immutability:** Line items and original totals never change. Cancellation sets `invoiceStatus: 'CANCELLED'` (only allowed when no returns/payments exist or via reversing workflow) and creates reversal `stock_movements`.

### 3.5 `payments` & `payment_allocations` (Incoming Customer Collections ONLY)

- **`payments` fields:** `businessId` (immutable), `receiptReference` (unique per business), `customerId` (`ObjectId | null`), `customerSnapshot: { name, phone, code }`, `amountPaise` (int > 0), `paymentMethod` (`'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'`), `paymentDate` (`'YYYY-MM-DD'`), `paidAt` (Date), `transactionReference?`, `notes?`, `recordedBy` (ObjectId ref `StaffUser`), `status` (`'POSTED' | 'VOIDED'`).
- **`payment_allocations` fields:** `businessId`, `paymentId`, `invoiceId`, `allocatedAmountPaise` (int > 0).
  _(Separating allocations from `payments` supports 1-to-1 today and multi-invoice lump-sum settlements later without schema migration!)_
- **Indexes:**
  - `payments`: Unique `{ businessId: 1, receiptReference: 1 }`; `{ businessId: 1, paymentDate: -1 }`; `{ businessId: 1, paymentMethod: 1, paymentDate: -1 }`; `{ businessId: 1, customerId: 1, paymentDate: -1 }`.
  - `payment_allocations`: Unique `{ businessId: 1, paymentId: 1, invoiceId: 1 }`; `{ businessId: 1, invoiceId: 1 }`.
- **Immutability:** Append-only financial records. No edit or hard delete.

### 3.6 `purchases` (Stock Inward Orders + Embedded Snapshots & Receipts)

- **Fields:**
  - `businessId` (immutable), `purchaseReference` (unique per business)
  - `supplier: { name, phone, email?, invoiceRef? }`
  - `purchaseDate` (`'YYYY-MM-DD'`)
  - `items[]`: `{ productId, productName, sku, unit, quantityOrdered, quantityReceived, unitPurchasePricePaise, taxRatePercent, lineSubtotalPaise, lineDiscountPaise, lineTaxPaise }`
  - `subtotalPaise`, `discountPaise`, `taxPaise`, `grandTotalPaise`
  - **Informational supplier payment tracking:** `amountPaidPaise`, `balanceDuePaise`, `paymentStatus` (`'UNPAID' | 'PARTIALLY_PAID' | 'PAID'`) — isolated from customer collections!
  - `stockStatus` (`'DRAFT' | 'PENDING' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'`)
  - `receiptHistory[]`: `{ receiptId, receivedDate, recordedBy, notes?, lines: [{ productId, productName, sku, unit, quantity }], createdAt }`
  - `notes?`, `createdBy`, `cancelledBy?`, `cancelledAt?`
- **Indexes:**
  - Unique `{ businessId: 1, purchaseReference: 1 }`
  - `{ businessId: 1, purchaseDate: -1 }`
  - `{ businessId: 1, stockStatus: 1, purchaseDate: -1 }`
  - `{ businessId: 1, paymentStatus: 1 }`
- **Rules:** Cannot cancel `PARTIALLY_RECEIVED` or `RECEIVED`. Cannot receive `CANCELLED` or `RECEIVED`.

### 3.7 `stock_movements` (Append-Only Canonical Stock Ledger)

- **Purpose:** Authoritative audit trail for every stock change across the business (replaces guesswork for dashboard/reports stock-movement analytics!).
- **Fields:**
  - `businessId`, `productId`, `productSnapshot: { name, sku, unit }`
  - `movementType`: `'OPENING_STOCK' | 'SALE_OUT' | 'SALE_CANCEL_IN' | 'PURCHASE_IN' | 'AUDIT_ADJUSTMENT' | 'RETURN_RESTOCK_IN'`
  - `quantityDelta` (non-zero signed integer: `+` inward, `-` outward)
  - `balanceBefore` (int >= 0), `balanceAfter` (int >= 0)
  - `sourceType` (`'Product' | 'Invoice' | 'Purchase' | 'StockAudit' | 'SalesReturn'`), `sourceId` (ObjectId), `sourceReference` (String)
  - `performedBy` (ObjectId ref `StaffUser`), `notes?`, `occurredAt` (Date), `createdAt` (immutable)
- **Indexes:**
  - `{ businessId: 1, productId: 1, createdAt: -1 }`
  - `{ businessId: 1, movementType: 1, occurredAt: -1 }`
  - `{ businessId: 1, sourceType: 1, sourceId: 1 }`
- **Immutability:** Strictly append-only (`updatedAt: false`, all fields `immutable: true`).

### 3.8 `stock_audits` & `stock_adjustments`

- **`stock_audits` fields:**
  - `businessId`, `auditReference` (unique per business), `title?`, `auditDate` (`'YYYY-MM-DD'`), `status` (`'DRAFT' | 'COMPLETED' | 'CANCELLED'`), `notes?`
  - `items[]`: `{ productId, productName, sku, unit, systemQuantity, physicalQuantity: number | null }`
  - `createdBy`, `completedBy?`, `completedAt?`, `cancelledBy?`, `cancelledAt?`
- **`stock_adjustments` fields (immutable ledger — separate collection for indexed history queries):**
  - `businessId`, `auditId`, `auditReference`, `productId`, `productName`, `sku`, `unit`
  - `systemQtyBefore`, `physicalQuantity`, `difference` (non-zero int), `systemQtyAfter`
  - `adjustmentDate` (`'YYYY-MM-DD'`), `reason?`, `appliedBy`, `createdAt` (immutable)
- **Indexes:**
  - `stock_audits`: Unique `{ businessId: 1, auditReference: 1 }`; `{ businessId: 1, status: 1, auditDate: -1 }`.
  - `stock_adjustments`: Unique `{ businessId: 1, auditId: 1, productId: 1 }` (hard DB guard against double-adjustment!); `{ businessId: 1, productId: 1, createdAt: -1 }`.

### 3.9 `sales_returns`, `credit_adjustments`, & `refunds`

- **`sales_returns` fields (immutable once created):**
  - `businessId`, `returnNumber` (unique per business), `invoiceId`, `invoiceNumber`, `invoiceDate`
  - `customerId` (`ObjectId | null`), `customerSnapshot: { customerCode, name, phone }`
  - `returnDate` (`'YYYY-MM-DD'`), `reason` (enum), `notes?`
  - `items[]`: `{ productId, productName, sku, unit, originalQuantity, previouslyReturnedQuantity, returnQuantity, unitSellingPricePaise, taxRatePercent, lineSubtotalPaise, lineDiscountPaise, lineTaxPaise, lineTotalPaise, condition, restock, restockApplied }`
  - `totalReturnQuantity`, `subtotalPaise`, `discountPaise`, `taxPaise`, `returnTotalPaise`
  - `outstandingAdjustmentPaise`, `refundableCapPaise`, `refundedAmountPaise` (cached from `refunds`)
  - `returnStatus` (`'CONFIRMED'`), `refundStatus` (`'NOT_ELIGIBLE' | 'PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED'`), `restockStatus` (`'RESTOCKED' | 'PARTIAL_RESTOCK' | 'NO_RESTOCK'`)
  - `createdBy`, `createdAt`
- **`credit_adjustments` fields (immutable credit-note ledger):**
  - `businessId`, `returnId` (unique per business!), `returnNumber`, `invoiceId`, `amountPaise`, `outstandingReductionPaise`, `refundableExcessPaise`, `adjustmentDate`, `createdAt`
- **`refunds` fields (immutable outgoing refund ledger — completely separate from `payments`!):**
  - `businessId`, `refundReference` (unique per business), `returnId`, `returnNumber`, `invoiceId`, `invoiceNumber`, `customerId` (`ObjectId | null`), `customerName`
  - `amountPaise` (int > 0), `refundMethod` (`'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'`), `refundDate` (`'YYYY-MM-DD'`), `transactionReference?`, `notes?`, `processedBy`, `createdAt`
- **Indexes:**
  - `sales_returns`: Unique `{ businessId: 1, returnNumber: 1 }`; `{ businessId: 1, invoiceId: 1 }`; `{ businessId: 1, returnDate: -1 }`; `{ businessId: 1, refundStatus: 1 }`.
  - `credit_adjustments`: Unique `{ businessId: 1, returnId: 1 }`; `{ businessId: 1, invoiceId: 1 }`.
  - `refunds`: Unique `{ businessId: 1, refundReference: 1 }`; `{ businessId: 1, returnId: 1 }`; `{ businessId: 1, invoiceId: 1 }`; `{ businessId: 1, refundDate: -1 }`.

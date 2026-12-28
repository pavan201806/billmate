# Phase 3 — Frontend Data Dependency Audit

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop` (HEAD: `f667f82`)  
**Scope:** Audit of all Phase 2 frontend feature modules (`client/src/features/`) to map stores, types, calculations, validation schemas, mock data dependencies, permissions, and persistence boundaries.

---

## 1. Cross-Module Store Dependency Graph

```text
useAuthStore (API-backed — keep as-is)
  └── Provides: user, business, role, permissions, hasPermission()

useProductStore (products/store/useProductStore.ts)
  ├── Read by: ProductsInventoryPage, NewBillingPage, StockInwardPage,
  │            CreatePurchaseModal, StockAuditPage, AuditEditorModal,
  │            AuditReviewModal, ReportsAnalyticsPage
  └── Mutated by:
        • ProductsInventoryPage -> addProduct, updateProduct, setProductStatus
        • usePurchaseStore.receiveStock -> receiveStockBatch
        • useStockAuditStore.finalizeAudit -> applyStockAdjustments (with expectedSystemQty)
        • useSalesReturnStore.createReturn -> restockReturnedBatch

useCustomerStore (customers/store/useCustomerStore.ts)
  ├── Read by: CustomersPage, NewBillingPage (active only + WALK_IN_CUSTOMER),
  │            ReportsAnalyticsPage (directory counts)
  └── Mutated by: CustomersPage -> addCustomer, updateCustomer, setCustomerStatus

useInvoicePaymentStore (payments/store/useInvoicePaymentStore.ts)
  ├── Holds: invoices, payments, creditAdjustments
  ├── Read by: BillingHistoryPage, PaymentCollectionsPage, CustomersPage
  │            (derived live dues), ReportsAnalyticsPage, ReturnFormModal
  └── Mutated by:
        • PaymentCollectionsPage -> recordPayment
        • useSalesReturnStore.createReturn -> applyReturnCreditAdjustment

usePurchaseStore (purchases/store/usePurchaseStore.ts)
  └── Calls: useProductStore.receiveStockBatch

useStockAuditStore (stock-audit/store/useStockAuditStore.ts)
  └── Calls: useProductStore.applyStockAdjustments (with expectedSystemQty)

useSalesReturnStore (returns/store/useSalesReturnStore.ts)
  ├── Holds: returns, refundLedger (outgoing refunds ONLY)
  └── Calls: useProductStore.restockReturnedBatch,
             useInvoicePaymentStore.applyReturnCreditAdjustment

useStaffStore (staff/store/useStaffStore.ts)
  └── Independent mock directory (must NOT replace useAuthStore)

DashboardPage (dashboard/data/mockDashboardData.ts)
  └── Static disconnected placeholder data (NOT wired to any Zustand store)
```

> **Note on `billing/data/`:** `client/src/features/billing/data/mockProducts.ts` and `mockCustomers.ts` are thin re-export shims pointing to `products/data/mockProducts.ts` and `customers/data/mockCustomers.ts` — they are **not** duplicate datasets and can be removed once API integration completes.

---

## 2. Module-by-Module Audit (All 11 Phase 2 Modules)

### 2.1 Dashboard (`features/dashboard/`)

- **Files:** `DashboardPage.tsx`, `data/mockDashboardData.ts`, 6 widget components.
- **Store / Mock dependency:** Pure static arrays (`MOCK_DASHBOARD_KPIS`, `MOCK_SALES_TREND`, etc.). No Zustand store.
- **Permissions:** Authenticated shell route (`/dashboard`); `New Bill` CTA gated on `billing:create`.
- **Persist vs. Derived:** **Derived only** — zero new collection; backend exposes `GET /api/v1/dashboard/summary` aggregated from `invoices`, `payments`, `credit_adjustments`, `products`, and `stock_movements`.

### 2.2 New Billing POS (`features/billing/`)

- **Files:** `NewBillingPage.tsx`, `types.ts`, `utils/billingCalculations.ts`, `BillingCartPanel.tsx`, `CustomerSelectorCard.tsx`, `ProductBrowserCard.tsx`, `CheckoutPreviewModal.tsx`.
- **Store / Mock dependency:** Reads active products from `useProductStore` and active customers (+ `WALK_IN_CUSTOMER`) from `useCustomerStore`. Cart state is local React state. Currently checkout displays a **preview modal only** (does not persist invoices or deduct stock).
- **Calculations:** `calculateBillTotals(items, requestedDiscountPaise)` — integer-paise subtotal, proportional line-level discount allocation (remainder absorbed into last line), post-discount GST per line, `grandTotalPaise`. `formatPaiseToINR`, `parseRupeesToPaise`, `getStockStatus`, `validateCheckout`.
- **Permissions:** `billing:create` (route `/billing/new`). Rate override permission exists (`pos:edit_wholesale_rate`) but is not yet enforced in the UI form.
- **Persist:** `POST /api/v1/invoices` — must persist immutable invoice + line snapshots and deduct stock atomically inside a MongoDB transaction (server recomputes ALL totals, ignoring client-submitted prices/totals unless authorized by `pos:edit_wholesale_rate`).

### 2.3 Products & Inventory (`features/products/`)

- **Files:** `ProductsInventoryPage.tsx`, `types.ts`, `data/mockProducts.ts` (`INITIAL_PRODUCTS`, `PRODUCT_CATEGORIES`, `PRODUCT_UNITS`, `GST_RATE_OPTIONS`), `schemas/productSchemas.ts`, `store/useProductStore.ts`, 3 modals.
- **Model fields:** `id`, `name`, `sku`, `barcode?`, `category` (4 enum values), `description?`, `purchasePricePaise`, `sellingPricePaise`, `taxRatePercent` (`0/5/12/18/28`), `unit`, `availableStock`, `lowStockThreshold`, `status` (`Active`/`Inactive`), `createdAt`, `imageUrl?`.
- **Important constraint:** Ordinary `Edit Product` does **not** allow editing `availableStock`. Stock only changes via Purchase Receiving (`receiveStockBatch`), Stock Audit (`applyStockAdjustments`), Sales Return Restock (`restockReturnedBatch`), and future POS invoicing.
- **Permissions:** View `/inventory/products`: any of `inventory:manage_products`, `inventory:update_stock`, `inventory:view_reports`, `billing:create`. Create/Edit/Archive: `inventory:manage_products`.
- **Persist vs. Derived:** Persist `products` (and optionally `product_categories`). Derive `stockStatus` (`In Stock` / `Low Stock` / `Out of Stock`) and KPI counts.

### 2.4 Customers (`features/customers/`)

- **Files:** `CustomersPage.tsx`, `types.ts`, `data/mockCustomers.ts` (`INITIAL_CUSTOMERS`, `WALK_IN_CUSTOMER`), `schemas/customerSchemas.ts`, `store/useCustomerStore.ts`, 3 modals.
- **Model fields:** `id`, `customerCode`, `name`, `phone`, `email?`, `customerType` (`Wholesale`/`Retail`), `address?`, `gstin?`, `creditLimitPaise?`, `outstandingBalancePaise`, `status` (`Active`/`Inactive`), `createdAt`, `updatedAt`.
- **Key mismatch discovered:** `INITIAL_CUSTOMERS.outstandingBalancePaise` holds **static opening numbers** that do not match the sum of `MOCK_BILLING_HISTORY` unpaid balances (e.g., Kumar General Store is `₹7,400` in `INITIAL_CUSTOMERS` vs `₹9,324` on `INV-SAMPLE-1082`). In Phase 3, backend should either store an explicit `openingBalancePaise` separate from derived invoice dues, or seed opening balances as real historical invoices so **customer outstanding is always strictly derived**.
- **Validation:** `customerSchemas.ts` validates required name, 10-digit Indian mobile (normalized), optional email, optional 15-char GSTIN, non-negative credit limit, unique `customerCode` and `phone`.
- **Permissions:** View `/customers`: any of `billing:create`, `payments:record`, `billing:view_history`. Create/Edit/Deactivate: `billing:create`.
- **Persist vs. Derived:** Persist `customers` (and optional `openingBalancePaise`). Derive `outstandingBalancePaise` from active invoices minus credit adjustments minus payments.

### 2.5 Billing History (`features/billing-history/`)

- **Files:** `BillingHistoryPage.tsx`, `types.ts`, `data/mockInvoices.ts` (6 `INV-SAMPLE-*` snapshots), `utils/billingHistoryUtils.ts`, `InvoiceDetailModal.tsx`.
- **Store dependency:** Reads `invoices` and `creditAdjustments` from `useInvoicePaymentStore`, applying `applyEffectiveAccounting()` and `computeBillingHistorySummary()`.
- **Permissions:** `billing:view_history` (route `/billing/history`).
- **Persist vs. Derived:** Persist immutable `invoices` (with embedded `items[]` snapshots). Derive `returnedCreditPaise`, `effectiveCollectiblePaise`, `effectiveBalanceDuePaise`, `effectivePaymentStatus`, and summary KPIs.

### 2.6 Payment Collections (`features/payments/`)

- **Files:** `PaymentCollectionsPage.tsx`, `types.ts`, `data/mockPayments.ts` (`INITIAL_PAYMENTS`), `schemas/paymentSchemas.ts`, `store/useInvoicePaymentStore.ts`, `RecordPaymentModal.tsx`, `PaymentDetailModal.tsx`.
- **Model fields:**
  - `PaymentRecord`: `id`, `receiptReference`, `invoiceId`, `invoiceNumber`, `customerId`, `customerName`, `customerPhone`, `amountPaise`, `paymentMethod` (`Cash`/`UPI`/`Card`/`Bank Transfer`), `paymentDate` (`YYYY-MM-DD`), `transactionReference?`, `notes?`, `recordedBy`, `createdAt`.
  - `InvoiceCreditAdjustment`: `id`, `returnId`, `returnNumber`, `invoiceId`, `amountPaise`, `outstandingReductionPaise`, `refundableExcessPaise`, `date`, `createdAt`.
- **Sidebar note:** `client/src/config/navigation.ts` still has hardcoded `badge: '12'` on `Payment Collections` — replace with live pending count API in Phase 3.
- **Permissions:** `payments:record` (route `/collections` and `Record Payment` action).
- **Persist vs. Derived:** Persist `payments` (and `payment_allocations` for multi-invoice future-proofing) + immutable `credit_adjustments`. Derive `totalOutstandingPaise`, `pendingCount`, `partialCount`, `effectiveBalanceDuePaise`.

### 2.7 Reports & Analytics (`features/reports/`)

- **Files:** `ReportsAnalyticsPage.tsx`, `types.ts`, `utils/dateRangeUtils.ts`, `utils/reportCalculations.ts`, `utils/reportCsvExport.ts`, 8 chart/card components.
- **Store dependency:** Reads `useInvoicePaymentStore` (`invoices`, `payments`, `creditAdjustments`), `useProductStore`, `useCustomerStore`, `useAuthStore`.
- **Accounting behavior:** Uses `effectiveCollectiblePaise` (net of return credits) for sales revenue and `effectiveBalanceDuePaise` for outstanding; uses incoming `payments` filtered by `paymentDate` for collections (never treats outgoing refunds as collections or sales); excludes cancelled invoices.
- **Subtle caveat for Phase 3:** Currently `reportCalculations.ts` calculates `categoryBreakdown` and `productSalesRows` from **original invoice line snapshots** (not subtracting returned line quantities/values) while `totalSalesPaise` uses `effectiveCollectiblePaise`. In Phase 3, backend aggregation should explicitly distinguish **Gross Sales**, **Sales Returns**, and **Net Sales** on both product and category reports so every table reconciles to the exact paise.
- **Permissions:** View `/reports`: `reports:export` or `inventory:view_reports`. CSV export: `reports:export`.
- **Persist vs. Derived:** **100% derived** via MongoDB aggregation pipelines — zero separate report collection needed.

### 2.8 Staff Management & Settings (`features/staff/`)

- **Files:** `StaffManagementPage.tsx`, `SettingsPage.tsx`, `types.ts`, `constants/rolePermissions.ts`, `data/mockStaff.ts`, `schemas/staffSchemas.ts`, `store/useStaffStore.ts`, 5 components.
- **Discrepancy discovered between client and server:**
  - Server `StaffUser` (`server/src/models/StaffUser.ts`): `username` regex `/^[a-z0-9._-]{3,32}$/` (max **32** chars); `phone` is **required**; `status` is `'ACTIVE' | 'INACTIVE'`.
  - Client `staffSchemas.ts` / `types.ts`: `username` max **40** chars; `phone` is **optional**; `status` is `'Active' | 'Inactive'`.
  - **Action for Phase 3:** Align client schema to server rules (max 32 username, required phone) and normalize status casing at the API adapter boundary.
- **Safety rules already modeled:** No self-deactivation, no self-demotion from `OWNER`, no deactivating/demoting the last active `OWNER`, no password fields in normal edit form.
- **Permissions:** `admin:staff_settings` for `/staff` and `/settings`. Account password change reuses existing `/account/change-password` API.
- **Persist vs. Derived:** Extend existing `Business` model (`settings` subdocument) and reuse existing `StaffUser`, `Role`, `AuditLog` models.

### 2.9 Purchases / Stock Inward (`features/purchases/`)

- **Files:** `StockInwardPage.tsx`, `types.ts`, `data/mockPurchases.ts` (4 `PO-SAMPLE-*`), `schemas/purchaseSchemas.ts`, `store/usePurchaseStore.ts`, `utils/purchaseCalculations.ts`, 3 modals.
- **Model fields:** `purchaseReference`, `supplierName`, `supplierPhone`, `supplierEmail?`, `supplierInvoiceRef?`, `purchaseDate`, `items[]` (snapshot with `quantityOrdered`, `quantityReceived`, `unitPurchasePricePaise`, `taxRatePercent`), `subtotalPaise`, `discountPaise`, `taxPaise`, `grandTotalPaise`, `amountPaidPaise`, `balanceDuePaise`, `paymentStatus` (`Unpaid`/`Partially Paid`/`Paid`), `stockStatus` (`Draft`/`Pending`/`Partially Received`/`Received`/`Cancelled`), `receiptHistory[]`, `notes?`, `createdBy`.
- **Key rule:** Creating a purchase never increases stock. Only explicit `receiveStock()` increments `availableStock` (with partial receiving and over-receive/cancelled/duplicate-receive guards).
- **Permissions:** Route & create/cancel: `inventory:update_stock` or `inventory:manage_products`. Receive stock: `inventory:update_stock`.
- **Persist:** `purchases` collection (with embedded line snapshots and receipt entries, OR separate `stock_movements` ledger rows per receipt).

### 2.10 Physical Stock Audit (`features/stock-audit/`)

- **Files:** `StockAuditPage.tsx`, `types.ts`, `data/mockAudits.ts` (2 `AUD-SAMPLE-*`), `schemas/stockAuditSchemas.ts`, `store/useStockAuditStore.ts`, `utils/stockAuditCalculations.ts`, 3 modals.
- **Model fields:** `auditReference`, `title?`, `auditDate`, `status` (`Draft`/`Completed`/`Cancelled`), `items[]` (`systemQuantity`, `physicalQuantity: number | null`), `adjustments[]` (`systemQtyBefore`, `physicalQuantity`, `difference`, `systemQtyAfter`, `adjustmentDate`, `reason`, `appliedBy`).
- **Stale-snapshot safety:** `detectStaleAuditItems` + `expectedSystemQty` optimistic lock in `applyStockAdjustments` + `refreshStaleItems` (clears only stale items' `physicalQuantity` for recounting, preserving unaffected counts).
- **Permissions:** Route: `inventory:update_stock`, `inventory:approve_writeoff`, or `inventory:view_reports`. Draft/edit/cancel/refresh: `inventory:update_stock`. Finalize/apply adjustments: `inventory:approve_writeoff`.
- **Persist:** `stock_audits` collection + immutable `stock_adjustments` (and `stock_movements` ledger rows).

### 2.11 Sales Returns & Refunds (`features/returns/`)

- **Files:** `SalesReturnsPage.tsx`, `types.ts`, `data/mockReturns.ts` (empty defaults), `schemas/returnSchemas.ts`, `store/useSalesReturnStore.ts`, `utils/returnCalculations.ts`, 3 modals.
- **Model fields:** `returnNumber`, `invoiceId`, `invoiceNumber`, `invoiceDate`, customer snapshot, `returnDate`, `reason`, `items[]` (original/prev/return qty, prices, GST, `condition`, `restock`, `restockApplied`), `returnTotalPaise`, `outstandingAdjustmentPaise`, `refundableCapPaise`, `refundedAmountPaise`, `returnStatus` (`Confirmed`), `refundStatus` (`Not Eligible`/`Pending`/`Partially Refunded`/`Refunded`), `restockStatus`. Separate `refundLedger` (`RefundRecord[]`).
- **Accounting rule:** Credit-note-first (`outstandingAdjustmentPaise = min(returnTotal, effectiveBalanceDue)`, excess becomes `refundableCapPaise` capped by unreserved paid pool). Damaged items cannot be restocked.
- **Permissions:** View `/returns`: `billing:view_history` or `billing:cancel_adjust`. Create return & process refund: `billing:cancel_adjust` (**limitation:** dedicated `returns:create` / `refunds:process` codes do not exist in `auth.constants.ts` yet). Restock: `inventory:update_stock`.
- **Persist:** `sales_returns`, `credit_adjustments`, `refunds` (plus `stock_movements` for restocked lines).

---

## 3. Summary: Persist vs. Derived Matrix

| Persist in MongoDB                                                                      | Always Compute / Derive                                                           |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `businesses`, `roles`, `staff_users`, `sessions`, `password_reset_tokens`, `audit_logs` | Effective RBAC permissions (`Role` + overrides)                                   |
| `product_categories`, `products`                                                        | Product stock status (`In Stock`/`Low`/`Out of Stock`), catalog KPIs              |
| `customers` (profile + optional `openingBalancePaise`)                                  | Customer live `outstandingBalancePaise`, wholesale/retail KPIs                    |
| `invoices` (immutable line snapshots)                                                   | `effectiveCollectiblePaise`, `effectiveBalanceDuePaise`, `effectivePaymentStatus` |
| `payments`, `payment_allocations`                                                       | Collections KPIs, method distribution, collection ratio                           |
| `purchases` (immutable line snapshots + receipt entries)                                | Purchase KPIs, remaining receivable qty per line                                  |
| `stock_movements` (append-only stock ledger)                                            | Audit/reconciliation verification against `products.availableStock`               |
| `stock_audits` (draft/completed/cancelled) + `stock_adjustments`                        | Line `difference`, `lineStatus`, discrepancy counts                               |
| `sales_returns` (immutable snapshots), `credit_adjustments`, `refunds`                  | Remaining returnable qty, unreserved paid pool, `refundStatus`                    |
| `counters` (atomic sequence docs) & `idempotency_keys`                                  | Dashboard summary & all Reports/Analytics aggregations                            |

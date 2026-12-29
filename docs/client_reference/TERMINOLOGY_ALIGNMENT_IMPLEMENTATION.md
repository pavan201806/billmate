# BillMate – Client Terminology Alignment Implementation

**Date:** 2026-12-29  
**Scope:** Presentation-only frontend UI label alignment with the client's previous Vyapar software (based on [CLIENT_TERMINOLOGY_MAPPING.md](./CLIENT_TERMINOLOGY_MAPPING.md) and [CLIENT_WORKFLOW_COMPARISON.md](./CLIENT_WORKFLOW_COMPARISON.md)).  
**Constraints respected:** Zero changes to `server/`, database schemas, collections, models, API endpoints, response contracts, routes, enum values (`'PENDING'` / `'Pending'`), authentication/authorization, billing/inventory calculations, dependencies, `docs/phase_3/PHASE_3_MASTER_IMPLEMENTATION_PLAN.md`, `stitch_enterprise_billing_inventory_suite/`, or `docs/previous_software_recording.mp4`.

---

## 1. Required Label Changes Applied

| Existing BillMate Label                                                                    | New UI Label                                                                 | Where Applied                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Billing History`                                                                          | `Sale Invoices`                                                              | `navigation.ts` (nav & page title), `BillingHistoryPage.tsx`, `CheckoutPreviewModal.tsx`, `rolePermissions.ts` (`View sale invoices`)                                                                                                                                                                                                                                                              |
| `New Billing` / `New Bill`                                                                 | `+ Add Sale`                                                                 | `navigation.ts` (nav & page title), `DashboardPage.tsx`, `NewBillingPage.tsx`, `BillingHistoryPage.tsx` (empty state), `ArchiveProductModal.tsx`, `CustomerStatusModal.tsx`                                                                                                                                                                                                                        |
| `Payment Collections`                                                                      | `Payment-In`                                                                 | `navigation.ts` (nav & page title), `DashboardPage.tsx`, `NewBillingPage.tsx` (`Payment-In receipts`), `CheckoutPreviewModal.tsx`, `BillingHistoryPage.tsx`, `PaymentCollectionsPage.tsx`, `SalesReturnsPage.tsx` (`Payment-In receipts`), `CollectionTrendCard.tsx` (`Receipts recorded in Payment-In`)                                                                                           |
| `Sales Returns` / `Sales Returns & Refunds`                                                | `Sales Return / Credit Note`                                                 | `navigation.ts` (nav & page title), `BillingHistoryPage.tsx`, `SalesReturnsPage.tsx` (title, summary aria-label, table aria-label)                                                                                                                                                                                                                                                                 |
| `Stock Inward` / `Stock Inward & Purchases`                                                | `Purchase Bills`                                                             | `navigation.ts` (nav & page title), `DashboardPage.tsx`, `StockInwardPage.tsx`, `CreatePurchaseModal.tsx` (`Create Purchase Bill`)                                                                                                                                                                                                                                                                 |
| `Products & Inventory`                                                                     | `Items & Inventory`                                                          | `navigation.ts` (nav & page title), `ProductsInventoryPage.tsx`, `ProductBrowserCard.tsx`, `ArchiveProductModal.tsx`, `CreatePurchaseModal.tsx`, `AuditEditorModal.tsx`                                                                                                                                                                                                                            |
| `SKU`                                                                                      | `SKU / Item Code`                                                            | `ProductBrowserCard.tsx`, `ProductsInventoryPage.tsx`, `ProductFormModal.tsx`, `CreatePurchaseModal.tsx`, `AuditEditorModal.tsx`, `DetailedReportTabs.tsx`, `reportCsvExport.ts` (`product` export header)                                                                                                                                                                                         |
| `Pending` _(invoice payment status only)_                                                  | `Unpaid`                                                                     | `CheckoutPreviewModal.tsx`, `BillingHistoryPage.tsx` (`PAYMENT_STATUS_LABEL`, KPI `Unpaid Invoices`, filter `<option value="Pending">Unpaid</option>`), `InvoiceDetailModal.tsx` (`PAYMENT_STATUS_LABEL`), `PaymentCollectionsPage.tsx` (`PAYMENT_STATUS_LABEL`, KPI `Unpaid Invoices`, filter `<option value="Pending">Unpaid Only</option>`), `PaymentAnalyticsCard.tsx`                         |
| `Outstanding Dues` / `Total Outstanding Amount` / `Total Outstanding:`                     | `Total Receivable`                                                           | `DashboardPage.tsx` (`Total Receivable`), `PaymentCollectionsPage.tsx` (`Total Receivable`), `CustomersPage.tsx` (`Has Total Receivable`), `PaymentAnalyticsCard.tsx` (`Total Receivable (Period Invoices)`), `ReportsAnalyticsPage.tsx` (`Total Receivable` tab, `Total Receivable:` header, `Customers` tab column `Total Receivable`, empty state `No unpaid or partial invoices.`)             |
| `Product Catalog` / `Add Product` / `Edit Product` / `Archive Product` / `Restore Product` | `Items Catalog` / `Add Item` / `Edit Item` / `Archive Item` / `Restore Item` | `ProductsInventoryPage.tsx` (`Items Catalog`, `Add Item`, `Item Name`, `Showing X of Y items`), `ProductFormModal.tsx` (`Add New Item`, `Edit Item`, `Item Name *`, `Add Item`, subtitle `SKU / Item Code`), `ProductDetailModal.tsx` (`Edit Item`), `ArchiveProductModal.tsx` (`Archive Item`, `Restore Item`, `+ Add Sale item selection`), `CreatePurchaseModal.tsx` (`Add Items from Catalog`) |
| `Selling Price`                                                                            | `Sale Price (Excl. Tax)`                                                     | `ProductsInventoryPage.tsx`, `ProductFormModal.tsx`, `ProductDetailModal.tsx`, `ProductBrowserCard.tsx` (`per {unit} (Excl. Tax)`)                                                                                                                                                                                                                                                                 |

---

## 2. Labels & Identifiers Intentionally Retained

| Label / Identifier                                                                                                                                                      | Reason                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Dashboard`, `Staff Management`, `Settings`, `Stock Audit`                                                                                                              | Explicitly required to remain unchanged.                                                                                                                                                                                                                                                                                                         |
| `Export CSV`                                                                                                                                                            | Explicitly required to remain unchanged (Excel `.xlsx` export is out of scope for this terminology-only task).                                                                                                                                                                                                                                   |
| `Customer` and `Supplier` (separate)                                                                                                                                    | No unified `Parties` module and no `Payment-Out` workflow introduced in this task.                                                                                                                                                                                                                                                               |
| `Pending` in `StockInwardPage`, `CreatePurchaseModal`, `PurchaseDetailModal`                                                                                            | Represents supplier PO delivery/receiving status, not an unpaid customer invoice.                                                                                                                                                                                                                                                                |
| `Pending` / `Pending Refunds` in `SalesReturnsPage`                                                                                                                     | Represents outgoing customer refund status, not an unpaid customer invoice.                                                                                                                                                                                                                                                                      |
| `Pending counts or review` in `StockAuditPage`                                                                                                                          | Represents physical counting/review status, not an unpaid customer invoice.                                                                                                                                                                                                                                                                      |
| Routes (`/billing/new`, `/billing/history`, `/returns`, `/inventory/products`, `/inventory/purchases`, `/collections`, `/customers`, `/reports`, `/staff`, `/settings`) | Internal technical identifiers preserved.                                                                                                                                                                                                                                                                                                        |
| API endpoints, DB fields, Mongoose models, Zustand stores, TypeScript union values (`'PENDING'`, `'Pending'`, `'PARTIAL'`, `'Partial'`)                                 | Internal contracts preserved.                                                                                                                                                                                                                                                                                                                    |
| `client/src/features/reports/utils/reportCsvExport.ts` CSV column headers `'Pending Invoices'`, `'Oldest Pending Invoice'`, `'Oldest Pending Date'`                     | Verified in `reportCalculations.ts` (`outstandingAgg`): `pendingInvoiceCount` increments for every active invoice with `effectiveBalanceDuePaise > 0` (**both `Pending`/Unpaid and `Partial` invoices**), not solely unpaid invoices. Renaming to `'Unpaid Invoices'` would misrepresent partial invoices, so `'Pending Invoices'` was retained. |
| `client/src/features/reports/utils/reportCsvExport.ts` `'Product Name'` & `'Outstanding Balance (INR)'`                                                                 | Retained to keep CSV export column contracts minimal; only `'SKU'` → `'SKU / Item Code'` was updated because it is a 1:1 semantic match.                                                                                                                                                                                                         |
| Unused legacy mock components (`PaymentOverviewCard.tsx`, `RecentTransactionsCard.tsx`, `InventoryOverviewCard.tsx`)                                                    | Verified via repo-wide search under `client/`: none are imported or rendered anywhere. Left untouched as requested.                                                                                                                                                                                                                              |

---

## 3. Files Modified

### Frontend Source Files (24)

1. `client/src/config/navigation.ts`
2. `client/src/features/billing-history/components/InvoiceDetailModal.tsx`
3. `client/src/features/billing-history/pages/BillingHistoryPage.tsx`
4. `client/src/features/billing/components/CheckoutPreviewModal.tsx`
5. `client/src/features/billing/components/ProductBrowserCard.tsx`
6. `client/src/features/billing/pages/NewBillingPage.tsx`
7. `client/src/features/customers/components/CustomerStatusModal.tsx`
8. `client/src/features/customers/pages/CustomersPage.tsx`
9. `client/src/features/dashboard/pages/DashboardPage.tsx`
10. `client/src/features/payments/pages/PaymentCollectionsPage.tsx`
11. `client/src/features/products/components/ArchiveProductModal.tsx`
12. `client/src/features/products/components/ProductDetailModal.tsx`
13. `client/src/features/products/components/ProductFormModal.tsx`
14. `client/src/features/products/pages/ProductsInventoryPage.tsx`
15. `client/src/features/purchases/components/CreatePurchaseModal.tsx`
16. `client/src/features/purchases/pages/StockInwardPage.tsx`
17. `client/src/features/reports/components/CollectionTrendCard.tsx`
18. `client/src/features/reports/components/DetailedReportTabs.tsx`
19. `client/src/features/reports/components/PaymentAnalyticsCard.tsx`
20. `client/src/features/reports/pages/ReportsAnalyticsPage.tsx`
21. `client/src/features/reports/utils/reportCsvExport.ts`
22. `client/src/features/returns/pages/SalesReturnsPage.tsx`
23. `client/src/features/staff/constants/rolePermissions.ts`
24. `client/src/features/stock-audit/components/AuditEditorModal.tsx`

### Frontend Test Files (9)

1. `client/src/test/appShell.test.tsx`
2. `client/src/test/billingHistory.test.tsx`
3. `client/src/test/customers.test.tsx`
4. `client/src/test/newBillingPos.test.tsx`
5. `client/src/test/paymentCollections.test.tsx`
6. `client/src/test/productsInventory.test.tsx`
7. `client/src/test/purchasesStockInward.test.tsx`
8. `client/src/test/reportsAnalytics.test.tsx`
9. `client/src/test/salesReturns.test.tsx`

---

## 4. Verification Results

All checks were run against `client/` after completing the terminology edits:

| Command                                                     | Result                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| `npm run typecheck --prefix client`                         | Passed (`tsc -b --noEmit`, exit code 0)                      |
| `npm run lint --prefix client`                              | Passed (`eslint .`, exit code 0)                             |
| `npm test --prefix client -- --maxWorkers=2`                | Passed (**15/15 test files, 83/83 tests passed**, 34.98s)    |
| `npm run build --prefix client`                             | Passed (`tsc -b && vite build`, 295 modules, built in 2.21s) |
| `npx prettier --check` (on 33 modified `client/src/` files) | Passed (`All matched files use Prettier code style!`)        |

---

## 5. Terminology Conflicts & Follow-Up Decisions

1. **Tax-inclusive vs. tax-exclusive pricing:** BillMate stores and calculates **tax-exclusive** selling prices (now labeled `Sale Price (Excl. Tax)`). The client's Vyapar recording used **tax-inclusive (`With Tax`)** line pricing. Any switch to tax-inclusive input mode requires an explicit pricing/calculation workflow decision in a future task.
2. **Remaining secondary `Product` copy:** Top-level catalog/CRUD flows (`Items & Inventory`, `Items Catalog`, `Add Item`, `Edit Item`, `Archive Item`, `Restore Item`, `Item Name`, `Add Items from Catalog`) are now aligned. Minor secondary labels remain (`Product Sales` report tab/CSV/headers, `Product Name` CSV column, `productSchemas.ts` validation message `"Product name must be at least 2 characters."` / `"Selling price cannot be less than purchase price."`, and `DetailedReportTabs.tsx` / `rolePermissions.ts` descriptions).
3. **Separate `Customers` & `Suppliers` vs. `Parties`:** BillMate intentionally keeps `Customers` and supplier fields inside `Purchase Bills` separate; no unified `Parties` module or `Payment-Out` flow was added.
4. **CSV `'Pending Invoices'` header (`reportCsvExport.ts`):** Retained intentionally because `pendingInvoiceCount` counts **both `Pending` (Unpaid) and `Partial`** invoices with `effectiveBalanceDuePaise > 0`. If the client wants clearer spreadsheet wording later, consider `'Unpaid / Partial Invoices'` rather than `'Unpaid Invoices'`. (`DetailedReportTabs.tsx` also shows `Pending Bills` / `Oldest Pending Bill` with the same `Unpaid + Partial` meaning.)
5. **CSV vs. Excel (`.xlsx`) export:** `Export CSV` was intentionally kept as requested; no Excel wording or `.xlsx` library was introduced.
6. **Unused legacy dashboard components:** Confirmed via repo-wide search that `PaymentOverviewCard.tsx`, `RecentTransactionsCard.tsx`, and `InventoryOverviewCard.tsx` are never imported or rendered anywhere. Left untouched; safe to remove during future cleanup.

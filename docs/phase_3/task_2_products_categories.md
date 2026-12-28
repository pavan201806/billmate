# Phase 3 — Task 2: Products & Product Categories

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`  
**Previous Commit:** `e2334ed feat(phase-3): add shared database infrastructure`

---

## 1. Existing Architecture & Frontend Dependencies Discovered

Before implementation, all consumers of `useProductStore` and `features/products/` were audited:

- **Migrated to backend APIs in Task 2:**
  - `ProductsInventoryPage` (`/inventory/products`) — full server-backed CRUD, category management, search, filters, sorting, pagination, KPI summary counts, loading/error/retry/empty states.
  - `NewBillingPage` / `ProductBrowserCard` (`/billing/new`) — loads active products and categories from `/api/v1/products` and `/api/v1/categories` with loading/error/retry states.
- **Preserved mock-only dependent modules (not migrated until Tasks 4–10):**
  - `purchases` (`CreatePurchaseModal`, `usePurchaseStore`) → calls `receiveStockBatch`.
  - `stock-audit` (`AuditEditorModal`, `AuditReviewModal`, `useStockAuditStore`) → calls `applyStockAdjustments`.
  - `returns` (`useSalesReturnStore`) → calls `restockReturnedBatch`.
  - `reports` (`ReportsAnalyticsPage`) → reads `useProductStore.products`.
  - Synchronous compatibility helpers on `useProductStore` (`addProduct`, `updateProduct`, `setProductStatus`, `receiveStockBatch`, `applyStockAdjustments`, `restockReturnedBatch`, `resetProducts`) are retained strictly so those downstream Phase 2 modules and tests remain unaffected until their own Phase 3 tasks.

---

## 2. Mongoose Models & Indexes

### `ProductCategory` (`server/src/models/ProductCategory.ts`, collection `product_categories`)

| Field                    | Type / Rules                            | Notes                                  |
| ------------------------ | --------------------------------------- | -------------------------------------- |
| `businessId`             | `ObjectId` (ref `Business`, immutable)  | Mandatory tenant scope                 |
| `name`                   | `String` (trim, 2–60 chars)             | Display name                           |
| `normalizedName`         | `String` (lowercase, collapsed spaces)  | Normalized uniqueness key              |
| `slug`                   | `String` (lowercase kebab-case, max 64) | URL-safe uniqueness key                |
| `isActive`               | `Boolean` (default `true`)              | Inactive blocks new product assignment |
| `createdBy`, `updatedBy` | `ObjectId \| null` (ref `StaffUser`)    | Audit metadata                         |
| `createdAt`, `updatedAt` | `Date`                                  | Mongoose timestamps                    |

Indexes:

- Unique `{ businessId: 1, normalizedName: 1 }`
- Unique `{ businessId: 1, slug: 1 }`
- Query `{ businessId: 1, isActive: 1, normalizedName: 1 }`

### `Product` (`server/src/models/Product.ts`, collection `products`)

| Field                    | Type / Rules                                          | Notes                                                              |
| ------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `businessId`             | `ObjectId` (ref `Business`, immutable)                | Mandatory tenant scope                                             |
| `name`                   | `String` (trim, 2–120 chars)                          | Display name                                                       |
| `normalizedName`         | `String` (lowercase trimmed)                          | Case-insensitive sort/lookup                                       |
| `sku`                    | `String` (uppercase, 2–32, `/^[A-Z0-9._-]+$/`)        | Unique per business                                                |
| `barcode`                | `String` (optional, trimmed, max 40)                  | Empty strings normalized to `undefined`                            |
| `categoryId`             | `ObjectId` (ref `ProductCategory`)                    | Verified same-business                                             |
| `category`               | `String` (2–60 chars)                                 | Denormalized name synced on category rename                        |
| `description`            | `String` (optional, max 300)                          | Optional notes                                                     |
| `imageUrl`               | `String` (optional, `http://` or `https://`, max 500) | Optional image                                                     |
| `purchasePricePaise`     | Safe integer `>= 0`                                   | Integer paise only                                                 |
| `sellingPricePaise`      | Safe integer `>= 0`, `>= purchasePricePaise`          | Integer paise only                                                 |
| `taxRatePercent`         | Finite `0..28`, max 2 decimals                        | Matches existing POS GST calculation                               |
| `unit`                   | `String` (trim, 1–24 chars)                           | Unit of measurement                                                |
| `availableStock`         | Safe integer `>= 0`                                   | Set only via `openingStock` on create or dedicated stock workflows |
| `lowStockThreshold`      | Safe integer `>= 0`                                   | Low-stock cutoff (`0 < stock <= threshold`)                        |
| `status`                 | `'ACTIVE' \| 'INACTIVE'`                              | Archive instead of hard delete                                     |
| `createdBy`, `updatedBy` | `ObjectId \| null` (ref `StaffUser`)                  | Audit metadata                                                     |
| `createdAt`, `updatedAt` | `Date`                                                | Mongoose timestamps                                                |

Indexes:

- Unique `{ businessId: 1, sku: 1 }`
- Unique partial `{ businessId: 1, barcode: 1 }` (`partialFilterExpression: { barcode: { $type: 'string' } }`)
- Query `{ businessId: 1, status: 1, categoryId: 1 }`
- Query `{ businessId: 1, status: 1, availableStock: 1 }`
- Query `{ businessId: 1, status: 1, normalizedName: 1 }`
- Query `{ businessId: 1, status: 1, sellingPricePaise: 1 }`

Both models are registered in `server/src/scripts/syncIndexes.ts`.

---

## 3. API Endpoints & Permissions

All endpoints require Bearer JWT authentication (`createRequireAuth`). `businessId` is always sourced from `req.auth.businessId` (never from request body/query). State-changing routes enforce `originCheck`.

### Categories (`/api/v1/categories`)

| Method   | Path                  | Permission                                                                                               | Purpose                                                                                          |
| -------- | --------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET`    | `/`                   | Any of `inventory:manage_products`, `inventory:update_stock`, `inventory:view_reports`, `billing:create` | List categories with `productCount` (`?status=ACTIVE\|INACTIVE\|ALL`, `?search=`)                |
| `POST`   | `/`                   | `inventory:manage_products`                                                                              | Create category (`201`)                                                                          |
| `PATCH`  | `/:categoryId`        | `inventory:manage_products`                                                                              | Rename category & atomically sync `Product.category`                                             |
| `PATCH`  | `/:categoryId/status` | `inventory:manage_products`                                                                              | Activate/deactivate category (`{ isActive }`)                                                    |
| `DELETE` | `/:categoryId`        | `inventory:manage_products`                                                                              | Delete only if zero products (active or archived) reference it (`409 CATEGORY_IN_USE` otherwise) |

### Products (`/api/v1/products`)

| Method  | Path                 | Permission                                                                                               | Purpose                                                                                                                                               |
| ------- | -------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/`                  | Any of `inventory:manage_products`, `inventory:update_stock`, `inventory:view_reports`, `billing:create` | Paginated list (`page`, `limit` 1–100, `search`, `categoryId`, `category`, `stockStatus`, `status`, `sortBy`, `sortOrder`) + `pagination` + `summary` |
| `GET`   | `/:productId`        | Same read permissions                                                                                    | Get product details (`404` if missing or cross-tenant)                                                                                                |
| `POST`  | `/`                  | `inventory:manage_products`                                                                              | Create product (`201`; rejects `availableStock`, accepts `openingStock` and writes `OPENING_STOCK` `StockMovement` when `> 0`)                        |
| `PATCH` | `/:productId`        | `inventory:manage_products`                                                                              | Edit metadata/pricing (`400 STOCK_EDIT_NOT_ALLOWED` if `availableStock`, `openingStock`, or `stock` is sent)                                          |
| `PATCH` | `/:productId/status` | `inventory:manage_products`                                                                              | Archive/restore product (`{ status: 'ACTIVE' \| 'INACTIVE' }`)                                                                                        |

Regex search terms are escaped via `escapeRegex()` (`server/src/utils/query.ts`) to prevent ReDoS/regex injection. Sort fields are strictly allowlisted.

---

## 4. Inventory Integrity Decisions

- **No silent stock overwrites:** `PATCH /api/v1/products/:productId` explicitly rejects `availableStock`, `openingStock`, and `stock` with `400 STOCK_EDIT_NOT_ALLOWED`.
- **Auditable opening stock:** `POST /api/v1/products` rejects `availableStock` (`400 USE_OPENING_STOCK`), accepts `openingStock >= 0`, and when `openingStock > 0`, runs inside `runInTransaction()` to create the `Product`, append an immutable `OPENING_STOCK` `StockMovement` (`sourceType: 'Product'`), and write an `AuditLog` atomically. Zero-delta movements are never created.
- **No competing ledger:** Reuses the existing Phase 3 Task 1 `StockMovement` model directly.
- **Category rename consistency:** `PATCH /api/v1/categories/:categoryId` updates denormalized `Product.category` across matching business products inside the same transaction.
- **Category delete protection:** Counts both active and archived products referencing `categoryId` before deleting (`409 CATEGORY_IN_USE`).

---

## 5. Frontend Integration Summary

- Added `client/src/features/products/api/productsApi.ts` with typed DTO ↔ UI mapping (`ACTIVE` ↔ `'Active'`, `INACTIVE` ↔ `'Inactive'`).
- Updated `client/src/features/products/types.ts` to support dynamic `ProductCategoryRecord` objects and server pagination/summary metadata while preserving existing `Product` compatibility.
- Updated `client/src/features/products/schemas/productSchemas.ts` to validate dynamic categories and added `categoryFormSchema`.
- Added `client/src/features/products/components/ManageCategoriesModal.tsx` (create, rename, activate/deactivate, delete empty categories with inline `409` handling).
- Updated `ProductFormModal.tsx`, `ArchiveProductModal.tsx`, and `ProductsInventoryPage.tsx` for server-backed queries, debounced search, loading/empty/error/retry states, and inline duplicate SKU/barcode errors.
- Updated `NewBillingPage.tsx` and `ProductBrowserCard.tsx` to load active products/categories from the backend API with loading/error/retry states.

---

## 6. Remaining Limitations & Future Dependencies

- **Live MongoDB replica-set tests not executed here:** No local `mongod` or `server/.env` is provisioned in this workspace; backend tests use isolated in-memory repositories and mocked transaction runners. Live partial-unique barcode index enforcement, MongoDB `$expr` low-stock aggregation, and transactional rollback on `POST /products` must be verified against Atlas or local `mongod --replSet`.
- **POS catalog fetch limit:** `NewBillingPage` currently requests `limit: 100` active products on mount. Server-side search-as-you-type for catalogs exceeding 100 SKUs should be added in Task 4 (Invoices & POS integration).
- **Downstream mock modules:** Purchases, Stock Audit, Sales Returns, Billing History/Checkout, Dashboard, and Reports remain mock-backed until Phase 3 Tasks 4–10.
- **No Stitch source files or `/api/v1/auth` contracts were modified.**

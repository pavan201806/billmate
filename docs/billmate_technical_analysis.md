# BillMate — Technical Analysis & Implementation Blueprint

> **UI Source of Truth:** All **13 `code.html` files**, **13 `screen.png` renders**, and `vyaparflow_design_system.md` inside `stitch_enterprise_billing_inventory_suite/` are preserved unmodified. The Stitch mockups use the prototype name **VyaparFlow** (demonstrated for **Sri Balaji Mart**, Chickpet, Bengaluru), which is implemented as **BillMate**.

---

## 1. Finalized Project Stack

| Layer            | Technology                      |
| ---------------- | ------------------------------- |
| **Frontend**     | React + Vite + TypeScript       |
| **Backend**      | Node.js + Express + TypeScript  |
| **Database**     | MongoDB Atlas                   |
| **ODM**          | Mongoose                        |
| **Validation**   | Zod                             |
| **Code Quality** | ESLint (flat config) + Prettier |

---

## 2. Screen Inventory (All 13 Stitch Screens)

| #   | Screen Folder                          | Auth Tier           | Layout Shell        |
| --- | -------------------------------------- | ------------------- | ------------------- |
| 1   | `vyaparflow_staff_login`               | Public              | Split 2-column Auth |
| 2   | `vyaparflow_forgot_password`           | Public              | Centered Card Auth  |
| 3   | `vyaparflow_reset_password`            | Public (Token)      | Centered Card Auth  |
| 4   | `vyaparflow_change_password`           | Authenticated       | Centered Card Auth  |
| 5   | `vyaparflow_session_expired`           | Public (Re-auth)    | Centered Card Auth  |
| 6   | `vyaparflow_business_dashboard`        | Authenticated       | App Shell           |
| 7   | `vyaparflow_new_billing_pos`           | Authenticated (POS) | App Shell           |
| 8   | `vyaparflow_billing_history`           | Authenticated       | App Shell           |
| 9   | `vyaparflow_products_inventory`        | Authenticated       | App Shell           |
| 10  | `vyaparflow_customer_management`       | Authenticated       | App Shell           |
| 11  | `vyaparflow_payment_collections`       | Authenticated       | App Shell           |
| 12  | `vyaparflow_reports_analytics`         | Authenticated       | App Shell           |
| 13  | `vyaparflow_staff_management_settings` | Admin / Owner       | App Shell           |

**Missing reference note:** `vyaparflow_design_system.md` references `@components/*.html` sticker sheets, which are not present in the repository. The 13 screen HTML files remain the canonical reference.

---

## 3. Design System Summary & Static Libraries Found

- **CSS Framework (in Stitch HTML):** Tailwind Play CDN (`forms`, `container-queries` plugins) with inline token config.
- **Typography:** **Inter** (`400, 500, 600, 700`) with `tabular-nums` for `₹` currency; **Geist Mono** (`500`) for invoice numbers, SKUs, GSTIN, phone numbers, and terminal labels.
- **Icons:** **Google Material Symbols Outlined** (`wght,FILL@100..700,0..1`).
- **Charts (in Stitch HTML):** Zero `<canvas>`, zero `<svg>`, zero charting libraries. All bar charts and progress bars are pure HTML/CSS `<div>` elements (to be replaced with a React charting library when implementing analytics).
- **Colors:**
  - Primary: `#3525CD` (Indigo 700) / `#4F46E5` (Indigo 600) / `#EEF2FF` tint
  - Neutrals (Light): Canvas `#F8FAFC`, Surface `#FFFFFF`, Border `#E2E8F0`, Text `#0F172A`, Secondary Text `#475569`
  - Semantics: Success/Paid/In Stock `#059669` (`#ECFDF5`), Warning/Partial/Low Stock `#D97706` (`#FFFBEB`), Error/Pending/Out of Stock `#DC2626` (`#FEF2F2`), Info/Wholesale/PhonePe `#2563EB` (`#EFF6FF`)
- **Dark Mode:** Tokens are defined (`darkMode: 'class'`), though all 13 screens render in light mode only.
- **App Shell:** `248px` collapsible left sidebar + `64px` top header; drawer collapse below `1024px`.
- **Localization:** Indian Rupee `₹` with Indian numbering (`en-IN`, e.g., `₹1,48,250`) and `DD MMM YYYY` dates (`28 Dec 2026`).
- **Contrast note:** Verify WCAG AA contrast on solid semantic buttons (`on-success`, `on-warning`, `on-tertiary` tokens in the YAML spec vs. white text used in HTML mockups).

---

## 4. Screen-by-Screen Functional Overview

### Authentication & Session (5 Screens)

1. **Staff Login (`vyaparflow_staff_login`)**: Split layout; username/email + password (show/hide toggle), `Remember this terminal for 12 hours`, error/success states, links to Forgot Password, Change Password, Session Expired. _(Note: Stitch HTML pre-fills demo credentials; remove in production.)_
2. **Forgot Password (`vyaparflow_forgot_password`)**: Username/email input, reset link request, generic success confirmation.
3. **Reset Password (`vyaparflow_reset_password`)**: New + confirm password inputs with visibility toggles, mismatch alert, token validation.
4. **Change Password (`vyaparflow_change_password`)**: Authenticated password update (current, new, confirm) with user badge. Shares form component with Settings → Security tab.
5. **Session Expired (`vyaparflow_session_expired`)**: 30-minute inactivity timeout notice, last signed-in staff/counter display, `Sign In Again` CTA.

### Core App Shell (8 Screens)

6. **Business Dashboard (`vyaparflow_business_dashboard`)**: 4 KPI cards (`Today's Total Sales`, `Today's Collections`, `Total Outstanding`, `Total Bills`), `7 Days / 30 Days` Daily Sales Trend bar chart, Retail vs Wholesale split, Payment Method Breakdown, Payment Overview, Inventory Overview + Recent Stock Movements, Recent Transactions table.
7. **New Billing / POS (`vyaparflow_new_billing_pos`)**: Invoice number badge, `F2 / F9` shortcut hint (unwired in Stitch HTML), Customer search/quick-select + Previous Outstanding readout, barcode/SKU search + category tabs, **dual-unit entry (Cases + Loose Units)** with live stock check and totals, Product quick-pick table, sticky Current Bill Summary (discount, grand total, separate previous balance info), Payment Collection (`Full` / `Partial` / `Credit (₹0)`, `Cash` / `PhonePe` / `Other`), and 3-inch **Thermal Delivery Slip** modal _(explicitly excludes previous dues)_.
8. **Billing History (`vyaparflow_billing_history`)**: 5 KPI cards, search + 4 filter dropdowns (date, type, status, staff), 11-column invoice log (needs horizontal scroll fix on `1366px`), split Bill Details + 80mm Delivery Challan Preview, `Print` / `Reprint` / `PDF` / `Return / Refund`, and **Cancel Bill** confirmation modal (reverses stock, adjusts ledger, logs audit trail).
9. **Products & Inventory (`vyaparflow_products_inventory`)**: 4 KPI cards, filterable catalog table (inline `Mismatch` badge), 6-tile Stock Movement Reconciliation Strip (`Opening`, `Received`, `Sold`, `Returned`, `Adjustments`, `Closing`), Stock Mismatch Alert Banner, 4 detail tabs (`Overview`, `Stock History`, `Sales History`, `Customer Transactions`), Add/Edit Product modal (10 fields), bulk import button. _(Needs Stock Inward & Physical Audit Adjustment modals.)_
10. **Customer Management (`vyaparflow_customer_management`)**: 4 KPI cards, filterable directory, selected customer profile with action bar (`Create New Bill`, `Record Payment`, `Reprint Slip`, `Contact`, `Edit`), 3 summary tiles, 4 tabs (`All Transactions`, `Payment History`, `Purchase History`, `Account Statement` running balance), Add Customer modal (8 fields).
11. **Payment Collections (`vyaparflow_payment_collections`)**: 5 KPI cards, Record New Payment form (`50%` / `Full` quick-fill, `Cash` / `PhonePe` / `Other`, UTR/ref, notes) with live Payment Confirmation Preview, Daily Collection History (date/method chips — needs horizontal scroll fix), Aging-sorted Pending Dues table (`Collect` jump-link), Customer Payment Details tabs, 3 bottom analytics cards.
12. **Reports & Analytics (`vyaparflow_reports_analytics`)**: Date range presets + custom range, Export PDF / Excel / Print, 5 KPI cards, Daily Sales Trend, Channel/Category/Top Products, Payment Method & Collection Ratio, Collection & Outstanding Trends, Customer & Inventory Analytics, and 4 tabbed report tables (`Sales`, `Collection`, `Outstanding`, `Product Sales`).
13. **Staff Management & Settings (`vyaparflow_staff_management_settings`)**: Owner/Admin only. 6 tabs: `Staff & Roles` (directory, Add Staff modal, 3-role RBAC permission matrix with individual overrides), `Business Profile` (with live header preview), `Thermal Printer` (80mm/58mm, USB/LAN/BT, test slip), `Notifications` (WhatsApp API & MSG91 SMS templates), `Application Settings` (INR, date/invoice format, defaults, low-stock threshold, daily backup toggle), `Security & Audit Logs` (change password, active sessions w/ Revoke, audit trail).

---

## 5. MongoDB / Mongoose Domain Collections & Relationships

Use **MongoDB Atlas replica-set multi-document transactions** (`mongoose.startSession()` + `session.withTransaction(...)`) for every billing, cancellation, return, payment, and stock mutation.

| Collection                | Key Fields & Indexing Notes                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roles` / `permissions`   | Built-in roles (`OWNER`, `BILLING`, `INVENTORY`) + permission codes                                                                                                                                                                                                                                                                                                                                                                       |
| `staff_users`             | `fullName`, `username` (unique), `email`, `phone`, `passwordHash`, `roleId`, `permissionOverrides[]`, `status`, `lastLoginAt`                                                                                                                                                                                                                                                                                                             |
| `sessions`                | `staffUserId`, `refreshTokenHash`, `deviceLabel`, `ipAddress`, `rememberTerminal`, `lastActiveAt`, `expiresAt`, `revokedAt`                                                                                                                                                                                                                                                                                                               |
| `password_reset_tokens`   | `staffUserId`, `tokenHash`, `expiresAt`, `usedAt` (TTL index)                                                                                                                                                                                                                                                                                                                                                                             |
| `categories`              | `name` (unique), `slug`                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `products`                | `name`, `sku` (unique), `barcode`, `categoryId`, `baseUnit`, `caseLabel`, `unitsPerCase`, `wholesaleCasePrice`, `wholesaleUnitPrice`, `retailUnitPrice`, `minAlertBaseUnits`, `currentStockBaseUnits` (integer base units), `isActive`                                                                                                                                                                                                    |
| `stock_movements`         | Append-only ledger: `productId`, `type` (`INWARD`, `SALE_WHOLESALE`, `SALE_RETAIL`, `RETURN`, `CANCEL_REVERSAL`, `DAMAGED_LEAK`, `AUDIT_ADJUSTMENT`), signed `qtyDeltaBaseUnits`, `referenceType`, `referenceId`, `staffUserId`, `notes`, `createdAt`                                                                                                                                                                                     |
| `stock_audits`            | `productId`, `systemClosingUnits`, `physicalClosingUnits`, `differenceUnits`, `status`, `approvedBy`, `createdAt`                                                                                                                                                                                                                                                                                                                         |
| `customers`               | `name`, `businessName`, `mobile` (indexed), `altPhone`, `customerType` (`WHOLESALE`/`RETAIL`), `address`, `notes`, `openingBalance`, `creditLimit`, `cachedOutstanding`                                                                                                                                                                                                                                                                   |
| `bills`                   | `billNumber` (unique), `billType`, `customerId`, embedded/referenced items snapshot (`casesQty`, `looseUnitsQty`, `totalBaseUnits`, `caseRate`, `unitRate`, `lineTotal`, `unitsPerCaseSnapshot`), `subtotal`, `discount`, `grandTotal`, `paidAmount`, `outstandingAmount`, `paymentStatus` (`PAID`/`PARTIAL`/`PENDING`/`CANCELLED`), `prevOutstandingSnapshot`, `counterLabel`, `createdBy`, `cancelledBy`, `cancelledAt`, `cancelReason` |
| `payments`                | `receiptNumber` (unique), `customerId`, `amount`, `method` (`CASH`/`PHONEPE`/`OTHER`), `referenceNo`, `notes`, `paymentDate`, `receivedBy`, `allocations[]` (`billId`, `allocatedAmount`)                                                                                                                                                                                                                                                 |
| `customer_ledger_entries` | Append-only statement: `customerId`, `entryType`, `referenceId`, `debit`, `credit`, `runningBalance`, `createdAt`                                                                                                                                                                                                                                                                                                                         |
| `sequence_counters`       | Atomic FY counters (`_id`: `INV-2627`, `RET-2627`, `RCP-2627`, `ADJ-2627`, `seq`) updated with `$inc` inside transactions                                                                                                                                                                                                                                                                                                                 |
| `settings`                | Typed singleton docs (`business`, `printer`, `notifications`, `application`)                                                                                                                                                                                                                                                                                                                                                              |
| `notifications`           | In-app bell items (`type`, `title`, `message`, `isRead`, `createdAt`)                                                                                                                                                                                                                                                                                                                                                                     |
| `audit_logs`              | Immutable trail (`timestamp`, `staffUserId`, `category`, `entityType`, `entityId`, `action`, `metadata`, `ipAddress`)                                                                                                                                                                                                                                                                                                                     |

**Numeric precision rule:** Store monetary amounts as integer **paise** (or Mongoose `Decimal128`) and inventory strictly in integer **base units** (`cases * unitsPerCase + loose`) to avoid JavaScript floating-point rounding bugs.

---

## 6. API Plan (`/api/v1`)

- **Auth:** `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`, `GET /auth/me`
- **Global & Dashboard:** `GET /search?q=`, `GET /notifications`, `PATCH /notifications/:id/read`, `GET /dashboard/summary?range=`
- **Billing & POS:** `POST /bills` (idempotency key + atomic stock/sequence/ledger), `GET /bills`, `GET /bills/:id`, `GET /bills/:id/slip`, `POST /bills/:id/cancel`, `POST /bills/:id/returns`, `GET /bills/export`
- **Products & Inventory:** `GET/POST /products`, `PATCH /products/:id`, `POST /products/import`, `GET /products/:id/overview|stock-history|sales-history|customers`, `GET /inventory/reconciliation`, `POST /inventory/inward`, `POST /inventory/adjust`, `POST /inventory/audits/:id/approve-writeoff`
- **Customers:** `GET/POST /customers`, `PATCH /customers/:id`, `GET /customers/:id/summary|transactions|payments|purchases|statement`, `GET /customers/export`
- **Payments & Collections:** `GET /payments/summary`, `POST /payments` (atomic FIFO/bill-wise allocation), `GET /payments`, `GET /payments/:id/receipt`, `POST /payments/:id/send`, `GET /collections/outstanding`
- **Reports:** `GET /reports/analytics`, `GET /reports/sales|collections|outstanding|products`, `GET /reports/export?format=pdf|xlsx`
- **Admin & Settings:** `GET/POST /staff`, `PATCH /staff/:id`, `GET/PUT /roles/permissions`, `GET/PUT /settings/:section`, `POST /settings/printer/test-slip`, `GET /security/sessions`, `DELETE /security/sessions/:id`, `GET /audit-logs`

---

## 7. Key Implementation Considerations & Inconsistencies to Resolve

1. **Horizontal Table Clipping:** Wrap `Billing History` (11 cols) and `Daily Collection History` (9 cols) in `overflow-x-auto` with sticky action columns for `1366px` terminals.
2. **Design Sample Inconsistencies:** Unify business name (`business_settings`), receipt prefixes (`RCP-2627-XXXX`), counter count (active sessions), and inventory KPIs (single DB source of truth).
3. **Thermal Slip Isolation:** Delivery Challan strictly excludes `previousOutstanding`; keep separate view models for screen vs. print.
4. **Missing Modals in Stitch HTML:** Wire POS `Add New Customer`, line-item edit/remove, Product `Stock Inward` / `Physical Audit`, and Billing History `Return / Refund` modals.
5. **Keyboard Shortcuts & Draft Persistence:** Wire `F2` (focus search) / `F9` (Save & Print) and preserve active POS draft carts across 30-min inactivity timeouts.
6. **Direct Thermal Printing:** Start with `@media print` 80mm/58mm CSS templates; evaluate a local print bridge (e.g., QZ Tray) for silent USB/LAN printing later.

---

## 8. Phased Development Roadmap

- **Phase 0 (Current):** Project initialization (`client/`, `server/`, `docs/`, root scripts, ESLint/Prettier, `.env.example`, Git repo).
- **Phase 1:** MongoDB Atlas connection, Auth & Session Management (5 auth screens, JWT + httpOnly refresh cookie, 30m idle timeout, RBAC, audit logs), App Shell & Design System tokens.
- **Phase 2:** Products, Dual-Unit Inventory (stock ledger, inward, audit mismatch) & Customer Management (directory, profile, running-balance statement).
- **Phase 3:** New Billing (POS) with atomic checkout, FY numbering, hotkeys, 80mm/58mm slip, and Billing History with Cancel/Return reversal.
- **Phase 4:** Payment Collections, bill-wise/FIFO allocations, aging dues, and receipt generation.
- **Phase 5:** Dashboard & Reports/Analytics (interactive charts + PDF/Excel exports).
- **Phase 6:** Staff Management & Settings (all 6 tabs, live header preview, printer config, WhatsApp/MSG91 notifications, daily backup strategy).
- **Phase 7:** Integration/concurrency testing, WCAG/responsive QA, thermal printer hardware testing, and pilot rollout.

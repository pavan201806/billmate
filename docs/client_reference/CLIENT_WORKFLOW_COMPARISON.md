# Client Workflow Comparison — Previous Software vs BillMate

**Reference Recording:** `docs/previous_software_recording.mp4` (`00:00`–`05:32`; active software demo `00:14`–`04:30`, AnyDesk disconnected at `04:30`)  
**Previous Software:** **Vyapar** Desktop App (`SRI VENKATA SAI ENTERPRISES`)  
**Secondary Portal (1 frame at `00:00`):** Bizom DMS (`missionfreedom.bizom.in/payments/sale`) — outside main demo.  
**Status:** Documentation-only analysis. **No source code, schemas, or API contracts were modified.**

---

## 1. Workflows Actually Demonstrated in the Recording

1. **Checking Item Stock & Transaction History (`00:14`, `00:28`–`00:30`, `00:48`–`00:54`):**
   - Browsed `Items` → `PRODUCTS`, viewed item `# SOYA 600 GMS` (`SALE PRICE: ₹ 106.00 (incl)`, `PURCHASE PRICE: ₹ 93.33 (excl)`, `STOCK QUANTITY: 0`, `STOCK VALUE: ₹ 0.00`), reviewed per-item `TRANSACTIONS` mixing `Sale` and `Purchase` entries (`Paid`/`Unpaid`), observed negative stock (`60L`: `-1`) allowed in Vyapar.
2. **Browsing Unified Parties & Party Ledger (`00:18`–`00:26`, `02:13`):**
   - Opened `Parties` → `Party Details`, inspected `GOKA SANTHOSH` (`INV-SVSE-6792`, `₹ 7,875.00`, Balance `₹ 0.00`). Observed color-coded Receivable (green) vs Payable (red, e.g., `B.VASU` `9,400.00` matching Purchase Bill `B.VASU` `9400` `Unpaid`).
3. **Inspecting Sale Invoices List (`00:32`):**
   - Opened `Sale` → `Sale Invoices`, filtered `Custom` date range `22/12/2026 To 22/12/2026`, `All Firms`, `All Users`, viewed `Total Sales Amount` (`₹ 14,29,249`, `Received: ₹ 2,03,379`, `Balance: ₹ 12,25,870`) and transaction grid.
4. **Inspecting Purchase Bills List & OCR Tooltip (`00:34`–`00:38`):**
   - Opened `Purchase & Expense` → `Purchase Bills` (`This Month`, `01/12/2026 To 31/12/2026`), saw `Paid: ₹ 0.00` + `Unpaid: ₹ 1,59,80,801.70` = `Total`, viewed `Manage OCR Files` tooltip next to `Upload Purchase Bills`.
5. **Opening Add Item Modal (`00:56`–`02:12`):**
   - Entered `Item Name`: `FD SF 15KG`, `Item HSN`, `Item Code`, browsed `Category` (`+ Add New Category`), opened `Select Unit` (`PRIMARY UNIT` + `SECONDARY UNIT`), clicked `Purchase Price`, inspected `Pricing` tab (`Sale Price`, `Wholesale Price` + `Minimum Wholesale Qty`, `Purchase Price`, `Tax Rate`). Closed without saving (`Stock` tab not opened).
6. **Opening Add Party Modal (`02:18`–`02:26`):**
   - Opened `Add Party` (`Party Name *`, `GSTIN`, `Phone Number`, `GST & Address` tab with `GST Type`, `State`, `Email ID`, `Billing Address`, `Shipping Address`). Closed without saving (`Credit & Balance` and `Additional Fields` tabs not opened).
7. **Viewing Home Dashboard (`02:32`):**
   - Viewed `Total Receivable`, `Total Payable`, `Total Sale` (`This Month`), quick links (`Sale Report`, `All Transactions`, `Daybook Report`, `Party Statement`).
8. **Creating a Sale Invoice with Tax-Inclusive Dynamic Price Override (`02:30`–`04:28`):**
   - Switched to `Sale #1` tab (`Credit`/`Cash` toggle set to `Cash`).
   - Clicked through `Billing Name(Optional)`, `Phone No.`, `Billing Address`, `Shipping Address`, `E-Way Bill No.`, `SALES MAN NAME`.
   - Searched item `"GOLD"` → saw `SALE PRICE`, `PURCHASE PRICE`, `STOCK` right inside autocomplete.
   - Added `GOLD DROP SF OIL 1*15KG` (`QTY: 1`, `UNIT: T`, `PRICE/UNIT (With Tax): 2625`, `GST@5%` → tax `125`, amount `2625`).
   - Updated `QTY` to `2` → amount `5250`, tax `250`.
   - Overrode `PRICE/UNIT` to `2580` → **reverse-calculated tax `245.71`, total `5160`**.
   - Scrolled down to `Payment Type` (`SRI VENKATA S...`), `Reference No.`, `+ Add Payment type`, `Discount`, `Tax`, `Convenience Fee`, `Round Off` (checked), `Total: 5160`, `Generate Eway Bill`, `Share`, `Save`.
   - Session closed by AnyDesk free-license timer at `04:30` before `Save` was clicked.

---

## 2. Matching Workflows (BillMate Already Covers)

| Workflow | Previous Software (Vyapar) | BillMate Current Implementation | Notes |
|---|---|---|---|
| Create Sale Invoice | `Sale` screen with item search, qty, discount, GST, payment type | `New Billing` (`POST /api/v1/invoices`) | Server-recomputed integer-paise math, immutable snapshots, idempotency, atomic stock deduction. |
| Override Unit Price at Sale | Directly edit `PRICE/UNIT` (`2625` → `2580`) | `overrideUnitPricePaise` supported on backend (`pos:edit_wholesale_rate`) | **Gap in UI:** BillMate backend supports price override with RBAC, but `NewBillingPage` currently lacks an inline unit-price edit input. |
| Sales Invoice List & Summary | `Sale Invoices` with date range, total/received/balance | `Billing History` (`GET /api/v1/invoices`) | Live pagination, filters, immutable detail modal, print & copy invoice #. |
| Incoming Customer Payments | `Payment-In` (menu visible) | `Payment Collections` (`POST /api/v1/payments`) | Supports partial & multi-invoice allocations, prevents overpayment, atomic ledger (`PaymentAllocation`). |
| Sales Returns / Credit Notes | `Sale Return/ Credit Note` (menu visible) | `Sales Returns` (`POST /api/v1/returns`) | Credit-note-first offset (`CreditAdjustment`), separate outgoing `Refund` ledger, damaged-item non-restock protection. |
| Product / Item Master & Categories | `Items` → `PRODUCTS`, `CATEGORY` (`+ Add New Category`) | `Products & Inventory` (`/api/v1/products`, `/api/v1/categories`) | Enforces SKU & barcode uniqueness, safe category deletion, soft archiving. |
| Purchase Bills / Orders | `Purchase Bills`, `Purchase Order` | `Stock Inward` (`POST /api/v1/purchases`, `POST /purchases/:id/receive`) | Separates PO creation from stock receiving (`PURCHASE_IN` ledger); prevents over-receiving & double-receiving. |
| Stock Adjustment | `ADJUST ITEM` inside `Items` | `Stock Audit` (`POST /api/v1/stock-audits`) | Much safer: draft counting, `409 STALE_STOCK_SNAPSHOT` detection, immutable `StockAdjustment` ledger. |
| Dashboard KPIs | `Home` (`Total Receivable`, `Total Sale`) | `Dashboard` (`GET /api/v1/dashboard/summary`) | RBAC-gated financial KPIs (`reports:export` required). |
| Reports & Export | `Reports`, `Excel Report` | `Reports & Analytics` (7 endpoints + server CSV export) | Formula-injection-safe RFC-4180 CSV exports; outgoing refunds isolated from collections. |
| Multi-user / Roles | `All Users` filter on Sale/Purchase lists | `Staff Management` + RBAC (`OWNER`, `BILLING`, `INVENTORY`) | Full staff lifecycle, Argon2id, session revocation on deactivation, audit logs. |

---

## 3. Different Workflows (Important Behavioral Differences)

| Area | Previous Software (Vyapar) | BillMate Current Implementation | Risk / Impact |
|---|---|---|---|
| **Tax Basis on Sale Price** | **`With Tax` (tax-inclusive)** default (`₹2,625` incl. 5% GST = `₹125` tax; `₹2,580` incl. = `₹245.71` tax) | **Tax-exclusive only** (`lineTax = round(taxable * rate / 100)`) | **HIGH.** Counter staff entering familiar tax-inclusive oil prices (`2625`) would accidentally charge `2625 + 5% = 2756.25`! Must clarify before live cutover. |
| **Parties vs Separate Customers/Suppliers** | Single unified `Parties` directory for both buyers & suppliers (`Amount` green receivable / red payable) | Separate `Customer` collection; suppliers stored inline on each `Purchase` | **MEDIUM.** Cannot currently view a single party's combined balance or supplier ledger across multiple POs. |
| **Immediate Payment on `Cash` Sale** | `Credit` / `Cash` toggle + `Payment Type` right on invoice screen (`+ Add Payment type` for split payments) | Invoice creation saves `amountPaidPaise = 0` (`PENDING`); payment collected separately in `Payment Collections` | **HIGH (UX).** Client expects a `Cash` sale to settle immediately as `Paid` (with optional split payment), not require a second trip to `Payment Collections`. |
| **Negative Stock** | Allowed (`60L`: `-1` visible in `Items` list) | Strictly forbidden (`availableStock >= 0`, `allowBillingStockNegative: false`) | **MEDIUM.** BillMate's approach protects stock accuracy, but client must confirm operational procedure when physical stock arrives before PO entry. |
| **Stock Adjustment** | Single-click `ADJUST ITEM` button on item detail | Full `Stock Audit` workflow (Draft → Count → Finalize with `inventory:approve_writeoff`) | **LOW–MEDIUM.** Safer for auditing, slightly more steps for quick single-item corrections. |
| **Item Display & Lookup** | Spreadsheet-like row grid (`ADD ROW`) with inline search showing `SALE PRICE`, `PURCHASE PRICE`, `STOCK` | Card browser + right-hand cart panel | **MEDIUM.** Keyboard-heavy distributors often prefer rapid row entry; showing live stock & price is already preserved. |
| **Purchase Receiving vs Bill Entry** | `Purchase Bills` creates bill + shows `Unpaid` balance (`₹ 1,59,80,801.70`) | `Create Purchase` creates PO without increasing stock; separate `Receive Stock` action increases stock | **LOW–MEDIUM.** More accurate for partial deliveries; client should confirm whether they need 1-step "Create & Receive" option. |

---

## 4. Missing Workflows / Features Observed in Recording

> Listed strictly from **visible** menus/fields in `docs/previous_software_recording.mp4`. Do **not** build any of these without explicit client prioritization and approval.

### A. Directly Demonstrated in Active Workflows
1. **Tax-inclusive (`With Tax`) pricing toggle** on items & sale lines.
2. **Inline unit-price override UI** on `NewBillingPage` (backend already supports `overrideUnitPricePaise` + `pos:edit_wholesale_rate`).
3. **One-step `Cash` / split-payment settlement** during invoice creation (`Credit` vs `Cash` + `+ Add Payment type`).
4. **Wholesale Price + Minimum Wholesale Qty** fields on `Product`.
5. **Item-level Discount (`%` and `₹`)** and **Bill-level Discount `%`** toggle.
6. **HSN/SAC code** (`Item HSN`) on products/invoices.
7. **Primary + Secondary Unit conversion** (e.g., Box ↔ Bottles / Tin ↔ Kg).
8. **Round Off** checkbox on invoice totals.
9. **Billing Address & Shipping Address** (separate fields) + **GST Type** + **State of Supply** (IGST vs CGST/SGST).
10. **E-Way Bill No.** field on invoice (and optional `Generate Eway Bill` integration).
11. **Salesman Name** field separate from logged-in operator.
12. **Multi-tab concurrent billing** (`Sale #1`, `+` to hold/switch open bills).
13. **Item-level Transaction Ledger** (per-item list of `Sale` + `Purchase` movements right on item detail).
14. **Party Statement / Customer Ledger** printable view.
15. **Per-supplier Payable Tracking & `Payment-Out`** (currently `Purchase` tracks informational `amountPaidPaise`, no `Payment-Out` ledger or `Total Payable` KPI on Dashboard).
16. **Convenience Fee**, **Terms & Conditions**, and **Invoice description/attachments**.
17. **Native Excel (`.xlsx`) export** (BillMate currently exports RFC-4180 `.csv`).

### B. Visible in Sidebar / Menus Only (Not Opened in Recording)
- `Estimate/ Quotation`, `Proforma Invoice`, `Sale Order`, `Delivery Challan`
- `Expenses`, `Purchase Return/ Dr. Note`
- `Cash & Bank`
- `Daybook Report`, `All Transactions`
- `Upload Purchase Bills` (`Manage OCR Files`)
- `Bulk Items Update`
- `Services` tab (non-inventory items)
- `Loyalty Points`, `Whatsapp Connect` / Share, `Vyapar Network`, `Sync, Share & Backup`, `VyaparAI`
- **Bizom DMS (`00:00` frame only):** `Sauda Booking`, `Fulfill Order`, `Direct Sale`, `Loadsheet`, `Add Vehicles`, `Transporters`, `Secondary Sale Upload`, `Areas`/`Beats`

---

## 5. BillMate Usability & Integrity Advantages Over Previous Software

1. **Strict inventory integrity:** Append-only `StockMovement` ledger prevents silent negative stock drift (`-1` seen in Vyapar) and catches stale counts before audit finalization.
2. **Credit-note-first return accounting:** Prevents double-counting or accidental cash refunds against unpaid invoices; isolates outgoing refunds from incoming collections.
3. **Immutable transaction snapshots:** Editing product names/prices or customer details never rewrites historical invoices, purchases, or returns.
4. **Idempotency & transactional safety:** Network retries and double-clicks cannot duplicate invoices, stock deductions, payments, receipts, or refunds.
5. **Enterprise RBAC & multi-tenant security:** Argon2id password hashing, tenant-scoped `businessId`, HTTP-only refresh cookies, CSRF protection, formula-injection-safe CSV exports, immutable `AuditLog`, and session revocation on deactivation.
6. **Zero desktop lock-in:** Runs in any browser on desktop, tablet, or mobile (vs Windows-only AnyDesk/Vyapar desktop session).

---

## 6. Items Requiring Client Clarification (Prioritized Questions)

1. **[P0 — Pricing & GST]** Should BillMate support **tax-inclusive (`With Tax`) sale prices** (matching Vyapar's `₹2,625` incl. 5% GST behavior), tax-exclusive only, or a per-item/per-invoice toggle?
2. **[P0 — Checkout Settlement]** On a **`Cash` sale**, should saving the invoice automatically record the full `Payment` + `PaymentAllocation` as `Paid`, and do you need **split payments** (e.g., part Cash + part UPI) at checkout?
3. **[P0 — Wholesale Rate Override]** Do you need a stored **`Wholesale Price` + `Minimum Wholesale Qty`** on every item, plus inline unit-price editing on the POS screen (with role permission)?
4. **[P1 — Parties & Suppliers]** Do you prefer a **unified `Parties` directory** (customers + suppliers together, as in Vyapar) or separate **Customers** and **Suppliers** modules with a **`Payment-Out`** ledger and **`Total Payable`** KPI?
5. **[P1 — Units & HSN]** Do you actively bill using **Secondary Units** (e.g., 1 Box = 12 Bottles) and require **`HSN/SAC`**, **`State of Supply` (CGST/SGST vs IGST)**, **`Shipping Address`**, and **`E-Way Bill No.`** on printed GST invoices?
6. **[P1 — Discounts & Rounding]** Do you require **item-level discounts (`%` / `₹`)**, **bill-level `%` discount**, **Convenience Fee**, and **Round Off** (to nearest rupee)?
7. **[P1 — Negative Stock Policy]** In Vyapar, item `60L` showed stock **`-1`**. Should BillMate strictly keep blocking negative stock (recommended), forcing purchase entry first?
8. **[P2 — Operations & Documents]** Which secondary Vyapar modules are actually used daily: `Estimate/Quotation`, `Proforma Invoice`, `Sale Order`, `Delivery Challan`, `Expenses`, `Purchase Return / Dr. Note`, `Cash & Bank`, `Daybook Report`, `Party Statement`, `Salesman Name`, `Multi-tab billing`, `Bulk Items Update`, or **`.xlsx` Excel** exports vs CSV?
9. **[P2 — Bizom DMS]** Is the **Bizom** portal (`missionfreedom.bizom.in`) shown at `00:00` a brand-mandated external system to keep separate, or does BillMate need to replace/export to it?
10. **[P2 — Purchase & Audit UX]** Do you want a quick **"Create & Receive"** 1-step toggle for walk-in supplier purchases, and a simple **item-level movement history** view inside each Product/Item detail screen?

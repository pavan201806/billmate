# Client Software Terminology Mapping

**Source Recording:** `docs/previous_software_recording.mp4` (`00:00`–`05:32`, AnyDesk session closed at `04:30`)  
**Client Business Observed:** `SRI VENKATA SAI ENTERPRISES` (Andhra Pradesh; invoice prefix `INV-SVSE-`)  
**Primary Previous Software:** **Vyapar** Desktop App (`00:14`–`04:30`)  
**Secondary Portal Glimpsed (1 frame only, `00:00`):** **Bizom** (`missionfreedom.bizom.in/payments/sale`, user `360992 - Sri Venkata Sai Enterprises`) — listed separately below because it is a distributor DMS portal, not the main billing app demonstrated.  
**Status:** Documentation-only audit. **No application code, API contracts, or DB schemas were modified.**

> **Evidence constraint:** This mapping records **only** labels visibly legible in the recording. Tabs/screens that were visible in menus or modals but **not opened** (e.g., `Credit & Balance`, `Additional Fields`, `Stock` tab in Add Item, `Reports` submenu, `Cash & Bank`, `Expenses`, `Utilities`, `Sync, Share & Backup`, `Grow Your Business`, `Payment-In`, `Payment-Out`, `Sale Return/ Credit Note`) are explicitly marked as *not opened in recording* rather than guessed. Note: the recording has no spoken commentary.

---

## 1. Navigation & Module Names

| Area | Previous Software (Vyapar) | Current BillMate Label (`navigation.ts`) | Recommended UI Label | Reason |
|---|---|---|---|---|
| Dashboard | `Home` | `Dashboard` (`Business Dashboard`) | `Dashboard` (subtitle: `Home & Summary`) or keep `Dashboard` | Clear, standard web ERP term; familiar alongside `Total Receivable` / `Total Payable` KPIs. |
| Customers / Suppliers | `Parties` → `Party Details` | `Customers` (no separate Suppliers nav; suppliers entered inline on POs) | **`Parties` (or `Customers & Parties`)** *if Suppliers are unified later*; otherwise keep `Customers` until client confirms | In Vyapar, **both** buyers and suppliers appear in `Parties` (e.g., `B.VASU` appears both in `Parties` red payable `9,400.00` and `Purchase Bills`). If BillMate keeps separate models, clarify label before renaming. |
| Catalog & Stock | `Items` (tabs: `PRODUCTS`, `SERVICES`, `CATEGORY`, `UNITS`) | `Products & Inventory` | `Items & Inventory` *(or keep `Products & Inventory`)* | `Items` is shorter and matches Vyapar's muscle memory; keeping `Inventory` preserves clarity for stock/audit workflows. |
| Create Bill | `+ Add Sale` / `Sale` → `Vyapar POS` | `New Billing` (`/billing/new`) | `New Sale` *(keep internal route `/billing/new`)* | Client clicks **`+ Add Sale`** repeatedly across the app; `New Sale` immediately signals billing creation. |
| Sales List | `Sale` → `Sale Invoices` | `Billing History` (`/billing/history`) | **`Sale Invoices`** *(keep internal route `/billing/history`)* | Directly matches Vyapar screen title and separates sales from purchases unambiguously. |
| Customer Payments | `Sale` → `Payment-In` | `Payment Collections` (`/collections`) | **`Payment-In (Collections)`** or **`Payment-In`** | Client already thinks in `Payment-In` (from buyers) vs `Payment-Out` (to suppliers). Reduces confusion when supplier payments are added later. |
| Sales Returns | `Sale` → `Sale Return/ Credit Note` | `Sales Returns` (`/returns`, page title `Sales Returns & Refunds`) | **`Sales Return / Credit Note`** | Preserves Indian GST accounting concept (`Credit Note`) already reflected in BillMate's credit-note-first ledger. |
| Purchases | `+ Add Purchase` / `Purchase & Expense` → `Purchase Bills` | `Stock Inward` (`/inventory/purchases`, page title `Stock Inward & Purchases`) | **`Purchase Bills (Stock Inward)`** or **`Purchase Bills`** | Client searches for `Purchase Bills` and `Purchase Order`. Showing `Stock Inward` alone hides purchase-bill familiarity. |
| Physical Audit | `ADJUST ITEM` button inside `Items` (no standalone audit menu visible) | `Stock Audit` (`/inventory/stock-audit`) | Keep `Stock Audit` (subtitle: `Physical Count & Stock Adjustments`) | BillMate's auditable workflow is strictly stronger than Vyapar's single-click `ADJUST ITEM` button; keep distinct name and explain clearly. |
| Reports | `Reports` (submenu not opened; `Home` shows `Sale Report`, `All Transactions`, `Daybook Report`, `Party Statement`) | `Reports & Analytics` | `Reports` (or keep `Reports & Analytics`) | Concise and familiar. |
| Staff & Roles | `All Users` filter visible on `Sale Invoices` and `Purchase Bills` (no staff screen opened) | `Staff Management` | Keep `Staff Management` | Clear RBAC module name; aligns with multi-staff architecture. |
| Settings | `Settings` (gear icons on lists/modals; screen not opened) | `Settings` | Keep `Settings` | Exact match. |
| Not in BillMate (seen in Vyapar nav) | `Estimate/ Quotation`, `Proforma Invoice`, `Sale Order`, `Delivery Challan`, `Payment-Out`, `Expenses`, `Purchase Order`, `Purchase Return/ Dr. Note`, `Cash & Bank`, `Grow Your Business`, `Loyalty Points`, `Whatsapp Connect`, `Vyapar Network`, `Sync, Share & Backup`, `Utilities`, `VyaparAI` | Not implemented | Do **not** add UI labels until confirmed by client | Avoid dead menus or unrequested scope expansion. |

---

## 2. Screen Titles, CTAs & Global Actions

| Previous Software (Vyapar) | Current BillMate Label | Recommended UI Label | Reason |
|---|---|---|---|
| `+ Add Sale` | `New Bill` / `New Billing` | `+ Add Sale` (or `+ New Sale`) | Matches top-bar CTA client uses from every screen. |
| `+ Add Purchase` | `Create Purchase` / `Stock Inward` | `+ Add Purchase` | Familiar primary button label for purchase bills/orders. |
| `+ Add Party` | `Add Customer` | Keep `Add Customer` (or `Add Party` if suppliers unified) | Only rename if BillMate adopts unified Parties. |
| `+ Add Item` | `Add Product` | `Add Item` (or keep `Add Product`) | Matches Vyapar catalog vocabulary (`Items`). |
| `ADJUST ITEM` | `Start New Audit` (on `Stock Audit`) | Keep `Start New Audit` | Reflects BillMate's draft → count → stale-check → finalize workflow. |
| `Upload Purchase Bills` (`Manage OCR Files`) | Not implemented | Defer pending client confirmation | OCR bill upload is out of current scope. |
| `Save & New` / `Save` | `Create ...` / `Save Draft` / `Confirm ...` | Consider adding `Save & New` convenience action on Item/Customer/Sale forms *(UX enhancement)* | Speeds up high-volume counter entry. |
| `Excel Report` / `Print` | `Export CSV` / `Print Report` | Keep `Export CSV` (note: clarify if client specifically requires `.xlsx`) | Accurately reflects current CSV format. |
| `Generate Eway Bill` / `Share` | Print / Copy Invoice # only | Defer pending client confirmation | Requires external GST E-Way Bill / WhatsApp integration. |
| `Open Anything (Ctrl+F)` / `Search Transactions` | Per-page search fields | Optional future global quick-search | Nice-to-have usability improvement, not a terminology blocker. |

---

## 3. Customer / Party Terminology

| Previous Software (Vyapar) | Current BillMate Label | Recommended UI Label | Reason |
|---|---|---|---|
| `Party` / `Parties` | `Customer` / `Customers` (and `Supplier` on Purchases) | Keep `Customer` / `Supplier` separately for now; add tooltip/subtitle noting `Party` if needed | Avoids breaking clear DB separation unless client asks to merge receivables & payables in one directory. |
| `Party Name *` | `Customer Name` | `Customer Name (Party Name)` or `Customer Name` | Familiar without rewriting internal keys. |
| `Phone Number` / `Phone No.` | `Phone Number` | `Phone Number` | Exact match. |
| `GSTIN` | `GSTIN` | `GSTIN` | Exact match. |
| `GST Type` (`Unregistered/Consumer`) | Not present (has `Customer Type`: `Wholesale` / `Retail`) | Clarify with client | Vyapar tracks GST registration type separately from wholesale/retail pricing. |
| `State` | Not present (server has `Business.settings.stateCode`) | Clarify with client | Needed only if inter-state IGST vs intra-state CGST/SGST splitting is required. |
| `Email ID` | `Email` | `Email` | Equivalent. |
| `Billing Address` / `Shipping Address` | Single `Address` field | Clarify with client (`Shipping Address` only if deliveries differ) | Observed on both `Add Party` and `Sale` invoice screens. |
| `Credit & Balance` tab *(contents not opened)* | `Credit Limit`, `Opening Balance` | Keep `Credit Limit` & `Opening Balance` | Exact accounting distinction preserved in BillMate. |
| Green vs Red `Amount` on Parties list (`To Receive` / receivable vs `To Pay` / payable implied by `B.VASU` matching Purchase Bills) | `Outstanding` (`outstandingBalancePaise`) | Label clearly: `Receivable (Due)` | Avoids confusion between customer receivable and supplier payable. |
| `Party Statement` (Home quick link) | Customer Detail modal (no statement table yet) | Add as requested feature question for client | Common distributor workflow. |
| `Loyalty Points` (sidebar item; not opened) | Not implemented | Out of scope unless requested | Confirm with client. |

---

## 4. Product / Item Terminology

| Previous Software (Vyapar) | Current BillMate Label | Recommended UI Label | Reason |
|---|---|---|---|
| `Item` / `Item Name *` | `Product` / `Product Name` | `Item Name` *(presentation label)* or keep `Product Name` | Matches Vyapar modal; keep internal model `Product`. |
| `Product` / `Service` toggle | Products only | Keep Products only unless client bills services | Confirm with client. |
| `Item HSN` | Not present | Clarify with client | Important for GST invoices (`HSN/SAC` code). |
| `Item Code` (`Assign Code`) | `SKU` | `SKU / Item Code` | Bridges Vyapar terminology with BillMate's `SKU`. |
| `Category` (`+ Add New Category`) | `Category` (`Manage Categories`) | Keep `Category` | Match. |
| `Select Unit` (`PRIMARY UNIT`, `SECONDARY UNIT`, e.g. `BAGS (Bag)`, `BOTTLES (Btl)`, `T` / `Tin`, `KILOGRAMS (Kg)`) | Single `Unit` string field | Keep `Unit`; ask client if **Primary + Secondary Unit conversion** (e.g., 1 Box = 12 Bottles) is required | Major workflow question for distributors. |
| `Sale Price` (`With Tax` / `Without Tax` selector) | `Selling Price` (**tax-exclusive** only in BillMate calculations) | **`Sale Price (Excl. Tax)`** explicitly until tax-inclusive pricing is decided | **Critical finding:** Vyapar defaults to **`With Tax`** (`₹2,625` incl. 5% GST = `₹125` tax; `₹2,580` incl. = `₹245.71` tax!). Labeling BillMate clearly prevents pricing errors! |
| `Disc. On Sale Price` (`Percentage` / type) | Bill-level discount only (no item-level discount) | Clarify with client | Observed on both `Add Item` and `Sale` grid. |
| `Wholesale Price` + `Minimum Wholesale Qty` | Not stored on `Product` (uses `pos:edit_wholesale_rate` override at POS) | Clarify with client | Client actively overrides unit price on `Sale` screen (`2625` → `2580`). |
| `Purchase Price` (`Without Tax` / `With Tax`) | `Purchase Price` | `Purchase Price (Excl. Tax)` | Unambiguous tax basis. |
| `Tax Rate` (`GST@5%`, `None`) | `GST %` (`taxRatePercent`) | `GST Rate (%)` | Match. |
| `STOCK QUANTITY` | `Available Stock` | `Stock Quantity` or `Available Stock` | Equivalent; keep clear. |
| `STOCK VALUE` (`₹ 0.00`) | Not displayed on product detail | Optional enhancement | Nice KPI on Inventory report/detail. |
| Negative stock (e.g., `60L`: `-1`) | Strictly blocked (`>= 0`, `allowBillingStockNegative: false`) | **Keep BillMate's strict block** unless client explicitly demands negative billing | Prevents inventory corruption; confirm policy with client. |

---

## 5. Sales, Purchase, Billing & Payment Terminology

| Previous Software (Vyapar) | Current BillMate Label | Recommended UI Label | Reason |
|---|---|---|---|
| `Credit` / `Cash` toggle (top of Sale screen) | `Payment Method` selector (`Cash`, `UPI`, `Card`, `Bank Transfer`) — **Note:** Task 4 saves invoices with `amountPaidPaise = 0` until Task 5 `Payment` is recorded! | Label clearly: **`Sale Type: Credit / Cash`** or clarify initial-payment behavior with client | Prevents counter staff from assuming selecting `Cash` marks the invoice `Paid`. |
| `Billing Name(Optional)` + `SHOW PARTIES` | Customer selector (`Walk-in Customer` / registered customer) | `Customer / Billing Name` | Matches Vyapar walk-in billing ease. |
| `Invoice Number` (prefix `INV-SVSE` + `6809`) | `Invoice #` (`INV-2627-0001`) | Keep `Invoice #` (prefix configurable in Settings) | Already supported via `Business.settings.invoicePrefix`. |
| `Invoice Date` + `Time` | `invoiceDate` (server timestamp) | Keep `Invoice Date & Time` | Match. |
| `State of supply` (`Andhra Pradesh`) | Not on Invoice screen (`Business.settings.stateCode` exists) | Clarify with client | Needed for IGST vs CGST/SGST tax breakdown. |
| `E-Way Bill No.` | Not present | Clarify with client | Visible on wholesale Sale screen (`INV-SVSE-6809`). |
| `SALES MAN NAME` | `createdByName` (logged-in staff user) | Clarify with client if salesman differs from billing operator | Very common in FMCG/oil distribution. |
| `PRICE/UNIT` (`With Tax` / `Without Tax`) | Unit Price (tax-exclusive) | **`Price / Unit (Excl. Tax)`** | Prevents GST mispricing during migration. |
| `DISCOUNT` (`%` and `AMOUNT` per line + bill-level) | Bill-level discount in ₹ only | Clarify with client | Both `%` and `₹` shown in Vyapar. |
| `Convenience Fee` | Not present | Clarify with client | Present above `Round Off` on Vyapar Sale screen. |
| `Round Off` checkbox | Not present (exact paise total) | Clarify with client | Checked by default in Vyapar demo (`Total: ₹5,160`). |
| `Payment Type` + `Reference No.` + `+ Add Payment type` | Single `Payment Method` + optional `Transaction Reference` (on `Payment-In` modal) | Keep `Payment Method` + `Reference No.`; ask if **split payment** at invoice time is needed | Vyapar supports multiple payment types on one invoice (e.g., Cash + Bank). |
| `Terms & Conditions` (`Title`, text) | Not present | Optional enhancement for printed invoices | Low-effort print improvement. |
| `ADD DESCRIPTION` / `ADD IMAGE` / `ADD DOCUMENT` | Notes on Payments/Purchases/Returns/Audits only (not on Invoice) | Clarify with client | Confirm if invoice remarks/attachments are needed. |
| `Received` / `Balance` (on `Sale Invoices`) | `Paid` / `Balance Due` | `Received` / `Balance Due` (or keep `Paid` / `Balance Due`) | Exact financial meaning; `Balance Due` matches Vyapar `Purchase Bills`. |
| `Paid` / `Unpaid` / `Partial` | `Paid` / `Pending` / `Partial` | Consider **`Unpaid`** instead of `Pending` *(presentation label only)* | Directly matches Vyapar (`Unpaid` on both Item Transactions and Purchase Bills). |
| `Total Receivable` / `Total Payable` (Home) | `Outstanding Dues` (receivables only; no supplier payable KPI) | Label **`Total Receivable`** on Dashboard (add `Total Payable` only when supplier payments exist) | Eliminates ambiguity between buyer dues and supplier dues. |
| `GST Status` column (on `Sale Invoices`) | Not present | Clarify with client | Likely tracks GST filing/e-invoice status (cells were blank in demo). |

---

## 6. Secondary Portal Noted at `00:00` — Bizom DMS (1 Frame Only)

Shown briefly before switching to the desktop; **not** part of the demonstrated billing workflow:
- URL: `missionfreedom.bizom.in/payments/sale`
- Visible menu items: `Landing Page Dashboard`, `Sauda Booking Status`, `Inventory`, `Sauda Booking`, `Fulfill Order`, `Direct Sale`, `OPSC Printout - Report`, `Add Vehicles`, `Transporters`, `Secondary Sale Upload`, `Invoice History`, `Custom Reports`, `Loadsheet`, `Sales Return`, `Banking`, `Collection`.
- Visible screen: `Direct Sale` → `Step 1: Account Details` (`Filter Buyer`: `All OUTLETS`, `AREAs`, `BEATS`, `Key Customers`, `Mapped DISTRIBUTOR`; `Select Buyer` → `Select Outlet`; `CATEGORY`, `SUBCATEGORY`).
- **Recommendation:** Ask the client explicitly whether BillMate needs to integrate with or replace **any** Bizom DMS functions (e.g., `Sauda Booking`, `Loadsheet`, `Beats`/`Areas`, `Transporters`/`Vehicles`) — do **not** assume they are in BillMate scope.

---

## 7. Technical Impact Summary (Presentation-First Principle)

| Proposed Terminology Adjustment | Layer Affected | Change Required | Internal Identifier Impact |
|---|---|---|---|
| `Billing History` → `Sale Invoices` | Frontend UI only (`navigation.ts`, page header, tests) | Label string update | **None** — keep `/billing/history`, `Invoice` model, `/api/v1/invoices` |
| `New Billing` → `New Sale` (`+ Add Sale`) | Frontend UI only (`navigation.ts`, buttons, tests) | Label string update | **None** — keep `/billing/new` |
| `Payment Collections` → `Payment-In (Collections)` | Frontend UI only (`navigation.ts`, page header, tests) | Label string update | **None** — keep `/collections`, `Payment` model, `/api/v1/payments` |
| `Sales Returns` → `Sales Return / Credit Note` | Frontend UI only (`navigation.ts`, page header, tests) | Label string update | **None** — keep `/returns`, `SalesReturn`, `CreditAdjustment` |
| `Stock Inward` → `Purchase Bills (Stock Inward)` | Frontend UI only (`navigation.ts`, page header, tests) | Label string update | **None** — keep `/inventory/purchases`, `Purchase` model |
| `SKU` → `SKU / Item Code` | Frontend UI only (labels, table headers, tests) | Label string update | **None** — keep `sku` field |
| `Pending` → `Unpaid` (payment status badge) | Frontend UI mapping only (`invoicesApi.ts`, `BillingHistoryPage`, `PaymentCollectionsPage`, tests) | Display mapping update | **None** — keep `'PENDING'` enum in DB/API |
| `Outstanding Dues` → `Total Receivable` (Dashboard KPI) | Frontend UI only (`DashboardPage.tsx`, tests) | Label string update | **None** — keep `totalOutstandingPaise` |
| `Selling Price` → `Sale Price (Excl. Tax)` | Frontend UI only (form labels, cart header) | Label string update | **None** — **if** client requests **tax-inclusive pricing**, that requires **backend calculation + schema changes** (separate Phase 4+ decision) |
| Report exports: `CSV` vs `Excel (.xlsx)` | Backend/Frontend (only if `.xlsx` required) | Keep CSV unless `.xlsx` approved | New dependency would be needed for native `.xlsx` |

**Zero database migrations, zero API contract breaks, and zero Phase 3 plan changes** are required for presentation-label alignment.

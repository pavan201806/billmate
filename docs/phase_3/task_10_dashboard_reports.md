# Phase 3 — Task 10: Dashboard Summary & Reports / CSV Export

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Endpoints & RBAC (MongoDB Aggregations, Zero New Collections)

Every aggregation pipeline begins with `$match: { businessId: bid, ... }`. Rate limited at 60 req/min (`express-rate-limit`). Maximum date window: 366 days (`from <= to`).

| Method | Path                           | Permission                                      | Details                                                                                                     |
| ------ | ------------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/dashboard/summary`    | Authenticated (`reports:export` for financials) | Returns inventory KPIs; omits financial KPIs (`financials: null`) when caller lacks `reports:export`        |
| `GET`  | `/api/v1/reports/sales`        | `reports:export`                                | Cancelled excluded; reports `grossSalesPaise`, `returnCreditsPaise`, `netSalesPaise`                        |
| `GET`  | `/api/v1/reports/collections`  | `reports:export`                                | Grouped by `paymentDate`; outgoing `refunds` reported separately                                            |
| `GET`  | `/api/v1/reports/outstanding`  | `reports:export`                                | Active invoices with `effectiveBalanceDuePaise > 0`                                                         |
| `GET`  | `/api/v1/reports/purchases`    | `reports:export`                                | Non-cancelled purchases grouped by `purchaseDate`                                                           |
| `GET`  | `/api/v1/reports/products`     | `reports:export`                                | Per-product Gross Sales, Return Credits, and Net Sales                                                      |
| `GET`  | `/api/v1/reports/customers`    | `reports:export`                                | Per-customer invoice count, sales, and derived dues                                                         |
| `GET`  | `/api/v1/reports/inventory`    | `inventory:view_reports` \| `reports:export`    | Stock quantities & thresholds only (zero revenue leakage)                                                   |
| `GET`  | `/api/v1/reports/:type/export` | `reports:export`                                | RFC-4180 CSV with OWASP formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`) |

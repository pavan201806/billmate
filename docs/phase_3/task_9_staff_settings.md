# Phase 3 — Task 9: Staff Management, Business Settings & Audit Logs

**Project:** BillMate (`F:\PMK_internship\BillMate`)  
**Branch:** `develop`

---

## 1. Extended `Business.settings` Schema

Updated `server/src/models/Business.ts` with `legalName?`, `gstin?`, `address?`, `stateCode?`, document prefixes (`INV`, `PO`, `RET`, `REF`, `AUD`), `currency: 'INR'`, `printerPaperWidth` (`58mm | 80mm | A4`), `autoPrintReceipt`, `notifications: { lowStockEnabled, paymentDueEnabled }`, and `allowBillingStockNegative: false`.

---

## 2. Endpoints & RBAC (`admin:staff_settings` required on all)

- `GET /api/v1/staff`, `GET /api/v1/staff/:staffId`, `POST /api/v1/staff`, `PATCH /api/v1/staff/:staffId`, `PATCH /api/v1/staff/:staffId/status`
  - Never returns `passwordHash` or token hashes.
  - Serializes role/status updates inside `runInTransaction()`.
  - Blocks self-deactivation, self-demotion from `OWNER`, and removing/deactivating the last active `OWNER`.
  - Deactivating an account immediately revokes all active `Session` records (`revokeReason: 'ACCOUNT_DEACTIVATED'`).
- `GET /api/v1/settings/business`, `PATCH /api/v1/settings/business`
- `GET /api/v1/audit-logs`
- `GET /api/v1/admin/sessions`, `DELETE /api/v1/admin/sessions/:sessionId`

All existing Phase 1 `/api/v1/auth/*` endpoints remain completely untouched.

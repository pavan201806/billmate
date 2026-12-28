# BillMate — Phase 1 Authentication Analysis & Design

> **Scope:** Analysis only. No application code was modified, no packages were installed, and all Stitch files inside `stitch_enterprise_billing_inventory_suite/` remain untouched as the UI source of truth.
>
> **Companion doc:** [`docs/billmate_technical_analysis.md`](billmate_technical_analysis.md)
>
> **Target stack:** React + Vite + TypeScript (`client/`), Node.js + Express + TypeScript (`server/`), MongoDB Atlas + Mongoose, Zod.

---

## 1. Executive Summary & Core Requirements

BillMate will serve **multiple independent businesses**, each with **multiple staff accounts** operating across desktop billing counters and back-office monitors. Phase 1 establishes the authentication, session, multi-tenant isolation, and backend-enforced RBAC foundation required before any billing, inventory, or customer modules are built.

### Non-Negotiable Principles

1. **Multi-tenant isolation from day one:** Every business-owned document carries a required, indexed `businessId` (`ObjectId` referencing `businesses`). Queries always derive `businessId` from the verified server session/JWT—never from client request bodies or query parameters.
2. **Backend-enforced authorization:** Role checks and individual permission overrides execute in Express middleware before every protected handler. Frontend guards are UX helpers only.
3. **Zero plaintext secrets:** Passwords use a strong slow hash (`argon2id` preferred, or `bcryptjs`). Refresh tokens and password-reset tokens are stored strictly as SHA-256 hashes in MongoDB. All signing secrets live exclusively in `server/.env`.
4. **Secure cookie transport for refresh tokens:** Short-lived JWT access tokens live in React memory (never `localStorage`); long-lived opaque refresh tokens travel in `HttpOnly`, `Secure`, `SameSite=Lax` cookies.
5. **Strict Zod validation:** Every incoming body, query, and parameter object is validated and stripped of unknown keys before hitting business logic.
6. **Stitch UI fidelity:** All five authentication screens match the finalized Stitch visual designs, adapting only the prototype brand label (`VyaparFlow` → `BillMate`) and removing hardcoded demo credentials.

---

## 2. Screen-by-Screen Design & Functional Analysis

All five screens share the **same Tailwind design tokens**:

- **Fonts:** `Inter` (`400, 500, 600, 700`) for headings, labels, body, and buttons; `Geist Mono` (`500`) for terminal/username/version badges (`tabular-nums`).
- **Icons:** Google Material Symbols Outlined (`storefront`, `person`, `lock`, `visibility`, `visibility_off`, `error`, `check_circle`, `progress_activity`, `arrow_forward`, `arrow_back`, `schedule`, `login`).
- **Colors:** Canvas `#F8FAFC`, Card Surface `#FFFFFF`, Hairline Border `#E2E8F0`, Primary CTA `#4F46E5` (hover `#3525CD`), Tint `#EEF2FF` / `#312E81`, Text Primary `#0F172A`, Text Secondary `#475569`, Muted/Icon `#64748B`, Error Alert `#FEF2F2` / `#991B1B`, Success Alert `#ECFDF5` / `#065F46`, Warning Icon `#FFFBEB` / `#92400E`.
- **Spacing & Elevation:** `gutter-xs` 4px, `gutter-sm` 8px, `gutter-md` 16px, `gutter-lg` 20px, `gutter-xl` 24px; card radius `rounded-lg` (16px) with `shadow-sm` and `1px` border; input/button radius `DEFAULT` (8px); transition `120ms ease-out`.
- **Viewport hint:** Stitch uses `min-h-[1024px]` with `data-stitch-vh="min-h-[1024px]===min-h-screen"`. Use `min-h-screen` in production.

### 2.1 Staff Login (`vyaparflow_staff_login`)

- **Route:** `/login` (Public-only; redirect authenticated users to `/dashboard` or `?next=` path).
- **Layout & Responsive Behavior:**
  - Desktop (`lg` ≥ 1024px): 12-column split screen (`6 / 6`).
    - Left panel (`bg-light-surface`, right border `#E2E8F0`, `p-6`, `justify-between`): Brand header (`36×36` indigo icon + title + subtitle), abstract operations preview card (`bg-[#F8FAFC]`, green status dot, `Main Depot • BLR`, counter badge, 2 mini value cards, 6-bar CSS chart), `headline-lg` heading (_"Manage Your Business Smarter"_), supporting description, footer (_"Authorized Staff Access Only"_ + version `v2.4 Enterprise`).
    - Right panel (`p-6`, centered): Single login card (`max-w-md`, `w-full`, `p-6`, `#FFFFFF`, border `#E2E8F0`, `shadow-sm`).
  - Tablet/Mobile (`< 1024px`): Single-column stack; left branding sits above right card with bottom border. _(Consider hiding or compacting the abstract chart card below `md` if vertical scroll feels tall.)_
- **Form Fields & Controls (`#login-form`, `novalidate`):**
  1. `#login-username` (`type="text"`, `name="username"`, `autocomplete="username"`, `required`, leading `person` icon) — Label: `Username or Email`. Placeholder: `e.g. rajesh.owner or accounts@sribalajimart.in`. _(Stitch HTML hardcodes `value="rajesh.owner"` — **remove in production**.)_
  2. `#login-password` (`type="password"`, `name="password"`, `autocomplete="current-password"`, `required`, leading `lock` icon) — Label: `Password`, right-aligned link `Forgot password?` → `/forgot-password`. _(Stitch HTML hardcodes `value="SriBalaji@2026"` — **remove in production**.)_
  3. `#toggle-password-btn` (`type="button"`, `aria-label="Show password"` / `"Hide password"`) — toggles `visibility` / `visibility_off`.
  4. Checkbox `Remember this terminal for 12 hours` (`rememberTerminal: boolean`, default **unchecked** recommended in production on shared terminals, or configurable — Stitch shows `checked`).
  5. `#sign-in-btn` (`type="submit"`, full-width `#4F46E5`) — shows spinner `#sign-in-spinner` (`progress_activity` `animate-spin`) + label `"Signing in..."` while submitting, disabled during request.
- **Validation & Alert States:**
  - `#login-error-alert` (`role="alert"`, `hidden` by default): `error` icon + message (empty fields, invalid credentials, inactive account, rate limited, network error).
  - `#login-success-panel` (`hidden` by default): Stitch mockup shows a green confirmation panel with manual `Open Dashboard` button. In production, **immediately navigate** to `/dashboard` (or `?next=` safe relative route) instead of stopping on an extra click.
- **Links:**
  - `Forgot password?` → `/forgot-password`
  - Footer links in Stitch (`Change Password`, `Session Expired View`) are **demo quick-links** for reviewing mockups; remove them from the unauthenticated production login footer (`Change Password` requires authentication, and `Session Expired` is system-triggered).
- **Important production gap:** Add a subtle error message for `ACCOUNT_INACTIVE` (_"Your staff account has been deactivated. Contact your administrator."_) and `RATE_LIMITED` (_"Too many sign-in attempts. Try again in X minutes."_). Keep invalid-username and invalid-password messages **identical** (_"Incorrect username/email or password."_) to avoid user enumeration.

### 2.2 Forgot Password (`vyaparflow_forgot_password`)

- **Route:** `/forgot-password` (Public).
- **Layout & Responsive Behavior:** Single centered card (`max-w-md`, `w-full`, `p-6`) on `#F8FAFC` canvas with `p-4 lg:p-6`. Brand header at top (`36×36` icon + name + subtitle).
- **Form Fields & Controls (`#forgot-form`):**
  1. `#forgot-email` (`type="text"`, `required`) — Label: `Staff Username or Email`. _(Stitch HTML hardcodes `value="accounts@sribalajimart.in"` — **remove in production**.)_
  2. Submit button `Send Reset Link` (full-width primary `#4F46E5`). Add loading state matching Login.
- **Validation & Alert States:**
  - `#forgot-success` (`role="status"`): `check_circle` icon + generic message: _"If an active staff account matches those details, password reset instructions have been sent to the registered email."_
  - _(Production security change:)_ Do **NOT** render a direct `Open Reset Password` link inside the success alert as in the Stitch demo. Reset links are delivered strictly via email.
- **Links:**
  - `Back to Sign In` (`arrow_back`) → `/login`.
  - `Have a reset token?` → Optional secondary link to `/reset-password` (manual token entry if email link cannot be clicked on a counter PC).
- **Multi-tenant note:** If a staff member enters a **username** that exists in multiple businesses, only email lookup can uniquely identify the account without a Business Code. Recommend accepting **registered email address** primarily (or username scoped by optional Business Code when multi-store conflict occurs).

### 2.3 Reset Password (`vyaparflow_reset_password`)

- **Route:** `/reset-password` (Public; reads `?token=<rawToken>` from query string, or allows manual token entry if absent).
- **Layout & Responsive Behavior:** Centered card (`max-w-md`, `w-full`, `p-6`) on `#F8FAFC` canvas. Brand header at top.
- **Form Fields & Controls (`#reset-form`):**
  1. `#reset-new-pwd` (`type="password"`, `required`, `autocomplete="new-password"`, placeholder `Minimum 8 characters`) + `.pwd-toggle-btn`.
  2. `#reset-confirm-pwd` (`type="password"`, `required`, `autocomplete="new-password"`, placeholder `Re-enter new password`) + `.pwd-toggle-btn`.
  3. Submit button `Reset Password` (full-width primary `#4F46E5`) with loading state.
- **Validation & Alert States:**
  - `#reset-error` (`role="alert"`): Displays mismatch error, password policy failure, missing/invalid/expired token error.
  - `#reset-success` (`role="status"`): _"Password updated successfully. You may now sign in."_ — redirect to `/login` after brief confirmation or show primary `Sign In` button.
- **Production Gaps to Implement:**
  - Validate token existence/expiry on page load via `GET /api/v1/auth/reset-password/validate?token=...` (show clear expired-link state + link to `/forgot-password` instead of letting the user fill the form first).
  - Add accessible `aria-label` toggles on both eye buttons (Stitch HTML omits `aria-label` change inside JS).
  - On submit, **strip `?token=` from browser URL/history** (`window.history.replaceState`) once read into React state to minimize token leakage via Referer/history.

### 2.4 Change Password (`vyaparflow_change_password`)

- **Route:** `/account/change-password` (**Protected** — any authenticated staff role).
- **Layout & Responsive Behavior:** Centered card (`max-w-md`, `w-full`, `p-6`) on `#F8FAFC` canvas. Brand header row includes right-aligned username pill (`rajesh.owner` → dynamic `user.username`, styled `bg-[#EEF2FF] text-[#312E81] rounded-full`).
- **Form Fields & Controls (`#change-form`):**
  1. `#chg-current` (`type="password"`, `required`, `autocomplete="current-password"`) — Label: `Current Password`. _(Add eye toggle for consistency with New Password.)_
  2. `#chg-new` (`type="password"`, `required`, `autocomplete="new-password"`, placeholder `Minimum 8 characters`) + `.pwd-toggle-btn`.
  3. `#chg-confirm` (`type="password"`, `required`, `autocomplete="new-password"`) — Label: `Confirm New Password`. _(Add eye toggle for consistency.)_
  4. 2-column button grid: `Cancel` (secondary outlined button — navigates back to previous route, `/settings/security`, or `/dashboard`) and `Update Password` (primary `#4F46E5`).
- **Validation & Alert States:**
  - `#change-success` (`role="status"`): _"Your password has been changed successfully."_
  - _(Missing in Stitch HTML:)_ Add inline error alert (`role="alert"`) for wrong current password, password mismatch, weak password, and new-password-same-as-current.
- **Reuse note:** Share `<ChangePasswordForm />` between `/account/change-password` and the future `Staff Management & Settings → Security & Audit Logs` tab.

### 2.5 Session Expired (`vyaparflow_session_expired`)

- **Route:** `/session-expired` (Public re-auth landing page; triggered automatically on idle timeout or unrecoverable `401`).
- **Layout & Responsive Behavior:** Centered card (`max-w-md`, `w-full`, `p-6`), centered text alignment.
  - `48×48` circular warning icon badge (`bg-[#FFFBEB] text-[#92400E]`, icon `schedule`).
  - `headline-lg` heading: `Session Expired`.
  - Body text: _"Your counter session timed out after 30 minutes of inactivity to protect store billing and financial data."_
  - Info row (`bg-[#F8FAFC]`, border `#E2E8F0`, `rounded`): `Last Signed-in Staff` (left) + `user.username (counterLabel)` in `Geist Mono` (right). _(Only populate non-sensitive hint from `sessionStorage` or memory—never sensitive PII/tokens. Fallback gracefully to hiding the row if user opens `/session-expired` directly.)_
  - Primary CTA button: `Sign In Again` (`login` icon) → `/login?next=<previousRoute>`.
  - Subtle footer: `BillMate • <Business Name>` (falls back to `BillMate` if business name unavailable).
- **Dynamic reason support:** Optionally vary subtitle for `reason=revoked` (_"Your session was signed out by an administrator."_) or `reason=idle` (default 30-min message) vs `reason=expired` (_"Your session has expired. Please sign in again."_).

---

## 3. Navigation & Authentication Flows

```mermaid
flowchart TD
    Visitor["Unauthenticated User"] --> Login["/login"]
    Login -->|"Forgot password?"| Forgot["/forgot-password"]
    Forgot -->|"Back to Sign In"| Login
    Forgot -->|"Email Reset Link (raw token)"| Reset["/reset-password?token=..."]
    Forgot -->|"Have a reset token?"| Reset
    Reset -->|"Success / Back to Sign In"| Login

    Login -->|"Valid credentials + rememberTerminal"| App["Protected App (/dashboard or ?next=)"]
    App -->|"Account menu"| ChangePwd["/account/change-password"]
    ChangePwd -->|"Cancel"| App
    ChangePwd -->|"Password updated (other sessions revoked)"| App

    App -->|"30m idle (if !rememberTerminal) / Refresh 401 / Revoked"| Expired["/session-expired?reason=..."]
    Expired -->|"Sign In Again"| Login
    App -->|"Sign Out"| Login
```

### Login, Token Rotation & Idle Timeout Sequence

```mermaid
sequenceDiagram
    participant C as React Client (Memory + Cookie)
    participant A as Express API
    participant DB as MongoDB Atlas

    C->>A: POST /api/v1/auth/login (identifier, password, rememberTerminal, deviceLabel)
    A->>DB: Find active staff_user + business + role + permissions
    A->>A: Verify passwordHash (Argon2id/bcrypt)
    A->>DB: Create Session doc (refreshTokenHash, expiresAt, lastActiveAt)
    A->>DB: Write AuditLog (STAFF_LOGIN)
    A-->>C: 200 OK { accessToken (15m JWT), user, business, permissions } + Set-Cookie: bm_rt (HttpOnly)

    Note over C,A: Subsequent Protected API Call
    C->>A: GET /api/v1/auth/me (Authorization: Bearer accessToken)
    A->>A: Verify JWT signature, exp, sid, businessId, permissions
    A-->>C: 200 OK

    Note over C,A: Access Token Expired (401 TOKEN_EXPIRED)
    C->>A: POST /api/v1/auth/refresh (Cookie: bm_rt)
    A->>DB: Lookup session by SHA-256(bm_rt)
    alt Session valid & not idle-timed-out & not revoked
        A->>DB: Rotate refreshTokenHash + update lastActiveAt
        A-->>C: 200 OK { new accessToken } + Set-Cookie: new bm_rt
        C->>A: Retry original queued request
    else Reuse detected (hash mismatch against active family)
        A->>DB: Revoke ENTIRE session family + AuditLog (TOKEN_REUSE_DETECTED)
        A-->>C: 401 SESSION_REVOKED (clear cookie)
        C->>C: Redirect /session-expired?reason=revoked
    else Expired / Idle > 30m / Revoked
        A-->>C: 401 SESSION_EXPIRED (clear cookie)
        C->>C: Redirect /session-expired?reason=idle|expired
    end
```

---

## 4. Multi-Tenant Business Isolation & Staff Roles / RBAC

### 4.1 Multi-Tenant Isolation Model

- Each store/enterprise is a **`Business`** document (`_id`, `name`, `code` e.g., `SBM01`, `status`: `ACTIVE`/`SUSPENDED`).
- Every staff user belongs to exactly one `businessId` in v1 (a single-store/multi-counter owner and their employees). _(Future multi-branch support can evolve to a `memberships` junction collection without breaking auth contracts.)_
- **Login Identifier Resolution:**
  - **Email login:** Email addresses are globally unique (`{ email: 1 }` unique index, lowercased) so a user can sign in with email alone and the server resolves `businessId` unambiguously.
  - **Username login:** Staff usernames are unique **within a business** (`{ businessId: 1, username: 1 }` compound unique index). On `/login`, if the identifier is **not** an email:
    - If it matches exactly **one** business, authenticate normally against that account.
    - If it matches **multiple** businesses (collision), return `409 BUSINESS_CODE_REQUIRED` so the frontend reveals an optional `Business Code` input field **only when needed**, keeping the default Stitch Login UI untouched!
    - _(Alternative simpler rule for v1: enforce globally unique lowercase usernames such as `sbm.suresh` or check uniqueness across businesses. Either works—confirm before Phase 1 coding.)_
- **Strict Query Scoping:**
  - Every protected middleware attaches `req.auth = { userId, businessId, sessionId, roleKey, permissions }`.
  - Every service/repository function takes `businessId` as its **first required parameter** and includes `{ businessId: req.auth.businessId }` on every read/update/delete query. Never trust `businessId` from `req.body`, `req.query`, or `req.params`.
  - Return `404` (not `403`) when a record ID exists in a _different_ business to avoid leaking cross-tenant resource existence.

### 4.2 Roles & Permissions Matrix (Matches Stitch `Staff & Roles` Screen)

From `vyaparflow_staff_management_settings/code.html`, the exact 3 roles and 12 permissions are:

| Permission Code              | UI Label (Stitch)                     | `OWNER`       | `BILLING`   | `INVENTORY` |
| ---------------------------- | ------------------------------------- | ------------- | ----------- | ----------- |
| `app:full_access`            | Full application access               | ✅            | ❌          | ❌          |
| `reports:export`             | Financial reports & exports           | ✅            | ❌          | ❌          |
| `admin:staff_settings`       | Staff management & settings           | ✅            | ❌          | ❌          |
| `billing:cancel_adjust`      | Bill cancellation & stock adjustments | ✅            | ❌          | ❌          |
| `billing:create`             | Create bills & search customers       | ✅ (via full) | ✅          | ❌          |
| `payments:record`            | Record payments & print slips         | ✅ (via full) | ✅          | ❌          |
| `billing:view_history`       | View billing history                  | ✅ (via full) | ✅          | ❌          |
| `pos:edit_wholesale_rate`    | Edit wholesale rate on POS            | ✅ (via full) | ⬜ Override | ❌          |
| `inventory:manage_products`  | Manage products & SKUs                | ✅ (via full) | ❌          | ✅          |
| `inventory:update_stock`     | Update stock & record movements       | ✅ (via full) | ❌          | ✅          |
| `inventory:view_reports`     | View inventory reports                | ✅ (via full) | ❌          | ✅          |
| `inventory:approve_writeoff` | Approve stock mismatch write-off      | ✅ (via full) | ❌          | ⬜ Override |

- **Effective permissions formula:**
  `effective = (role.defaultPermissions ∪ user.grantedPermissions) \ user.revokedPermissions`
  _(If `app:full_access` is present on an active `OWNER`, all permissions evaluate `true` on the backend—while still preventing an Owner from accidentally deleting/deactivating the last active Owner of a business.)_
- **Role vs Individual Overrides:** Keep `role.defaultPermissions` per business (seeded on business creation) plus `grantedPermissions[]` and `revokedPermissions[]` on `staff_users` so individual toggles in the future Settings screen work seamlessly.
- **Note on Phase 1 scope:** Define the permission enum, role defaults, `requirePermission()` middleware, and `GET /auth/me` effective permissions payload in Phase 1. The Staff Management CRUD UI itself belongs to Phase 6.

---

## 5. JWT Access Token & Refresh Token Session Strategy

| Property             | Access Token (JWT)                                                                                                                             | Refresh Token (Opaque)                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Format**           | Signed JWT (`HS256` with ≥ 256-bit secret, or `EdDSA`/`RS256` if multi-service)                                                                | 64-byte CSPRNG random hex/base64url string                                                                                                                                              |
| **Storage (Client)** | **In-memory only** (React AuthContext / module variable — never `localStorage` or `sessionStorage`)                                            | **`HttpOnly` cookie** (`bm_rt`), `Path=/api/v1/auth`, `SameSite=Lax`, `Secure` (true in prod HTTPS; false only on `http://localhost` dev)                                               |
| **Storage (Server)** | Stateless verification (+ optional quick `sessions` active check on sensitive actions)                                                         | **SHA-256 hash** stored in `sessions.refreshTokenHash`                                                                                                                                  |
| **Lifetime**         | **15 minutes**                                                                                                                                 | **30 minutes idle** (sliding) by default; **12 hours** max when `rememberTerminal: true` (matching Stitch Login & Session Expired copy)                                                 |
| **Rotation**         | Re-issued on every `/auth/refresh`                                                                                                             | **Rotated on every `/auth/refresh`**; previous hash stored in `previousTokenHash` with short 10s grace window to prevent multi-tab race conditions, otherwise triggers reuse revocation |
| **Payload Claims**   | `sub` (`userId`), `bid` (`businessId`), `sid` (`sessionId`), `role` (`roleKey`), `iat`, `exp`, `iss: "billmate-api"`, `aud: "billmate-client"` | None (opaque lookup key)                                                                                                                                                                |

### Idle Timeout & Logout Behavior

1. **Default session (`rememberTerminal = false`):**
   - Server enforces `now - session.lastActiveAt <= 30 min` on every `/auth/refresh` (and optionally updates `lastActiveAt` throttled to once/min during authenticated API calls).
   - Hard absolute cap: `24 hours` (even if active, force re-login once a day).
   - Frontend `useIdleTimeout` hook listens to user activity (`pointerdown`, `keydown`, `touchstart`, `scroll`) with a warning toast at **28 min** and automatic logout + redirect to `/session-expired?reason=idle` at **30 min**.
2. **Remember this terminal (`rememberTerminal = true`):**
   - Extends idle timeout and cookie `Max-Age` to **12 hours** (absolute cap 12 hours), ideal for dedicated counter terminals.
3. **Explicit Logout (`POST /api/v1/auth/logout`):**
   - Sets `revokedAt = now`, `revokeReason = 'USER_LOGOUT'` on the current `sessions` row.
   - Clears `bm_rt` cookie (`Max-Age=0`).
   - Clears in-memory access token, React Query cache, and writes `STAFF_LOGOUT` audit log.
   - Broadcasts logout to other open browser tabs via `BroadcastChannel('billmate_auth')` (with `localStorage` event fallback) so every tab logs out immediately.
4. **Password Reset / Password Change:**
   - **Reset Password:** Revokes **all** active sessions for that user.
   - **Change Password:** Revokes all **other** active sessions for that user (keeps current session valid, or rotates it cleanly).
5. **Admin Session Revocation:**
   - Sets `revokedAt = now`, `revokeReason = 'ADMIN_REVOKED'` on target `sessions` doc; on next refresh (or immediately if `sid` revocation check runs), client redirects to `/session-expired?reason=revoked`.
   - **Permissions freshness:** Because JWT lives 15 min max and `/auth/refresh` recomputes `permissions` from MongoDB, role/status changes take effect within minutes—and deactivating a staff member immediately revokes all their `sessions` rows for instant cutoff.

---

## 6. Secure Password Storage & Reset Workflow

- **Hashing Algorithm:** **`argon2id`** (`memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1` per OWASP baseline) — or `bcryptjs` (cost factor `12`) if native binary compilation on Windows is ever undesired. Confirm choice before installing Phase 1 deps.
- **Password Policy (Zod):**
  - Minimum **8 characters**, maximum **128 characters** (prevents hashing DoS).
  - Must include at least **1 letter** and **1 digit** (recommended: 1 uppercase, 1 lowercase, 1 digit, 1 special char to match enterprise posture; validate clearly in UI).
  - On Change Password: `newPassword !== currentPassword` and `newPassword === confirmPassword`.
- **Password Reset Token Flow:**
  1. User submits email (or username) to `POST /api/v1/auth/forgot-password`.
  2. Server **always returns `200 OK`** with identical generic message (_prevents user enumeration_).
  3. If an active user in an active business matches:
     - Invalidate any prior unused reset tokens for that user.
     - Generate `rawToken = crypto.randomBytes(32).toString('base64url')`.
     - Store `tokenHash = sha256(rawToken)` in `password_reset_tokens` with `expiresAt = now + 30 min`.
     - Dispatch reset URL (`${CLIENT_ORIGIN}/reset-password?token=${rawToken}`) via mailer service interface (console/dev logger in Phase 1 dev; SMTP/Resend/Brevo in production).
  4. Client opens `/reset-password?token=...`, strips token from URL bar, and calls `GET /api/v1/auth/reset-password/validate` (header or query) to confirm token is unused & unexpired.
  5. User submits new password → `POST /api/v1/auth/reset-password`:
     - Verify `tokenHash` matches unused, unexpired token (`usedAt: null, expiresAt: { $gt: now }`).
     - In a **MongoDB transaction**: update `staff_users.passwordHash`, set `usedAt = now`, revoke all `sessions` for that user, insert `audit_logs` (`PASSWORD_RESET`).
  6. Never log `rawToken` or passwords in production logs.

---

## 7. MongoDB / Mongoose Model Designs

All models use `{ timestamps: true }` and strict schemas (`strict: 'throw'` or `'true'`).

### 7.1 `businesses` (`Business`)

| Field                            | Type       | Notes                                          |
| -------------------------------- | ---------- | ---------------------------------------------- |
| `_id`                            | `ObjectId` | Tenant identifier (`businessId`)               |
| `name`                           | `String`   | Required, trimmed (e.g., `"Sri Balaji Mart"`)  |
| `code`                           | `String`   | Required, unique, uppercase (e.g., `"SBM01"`)  |
| `email`                          | `String`   | Optional contact email                         |
| `phone`                          | `String`   | Optional contact phone                         |
| `status`                         | `Enum`     | `'ACTIVE' \| 'SUSPENDED'` (default `'ACTIVE'`) |
| `settings.idleTimeoutMinutes`    | `Number`   | Default `30`                                   |
| `settings.rememberTerminalHours` | `Number`   | Default `12`                                   |
| **Indexes**                      |            | `{ code: 1 }` unique, `{ status: 1 }`          |

### 7.2 `roles` (`Role`)

| Field                | Type       | Notes                                           |
| -------------------- | ---------- | ----------------------------------------------- |
| `_id`                | `ObjectId` |                                                 |
| `businessId`         | `ObjectId` | Ref `Business`, required                        |
| `key`                | `Enum`     | `'OWNER' \| 'BILLING' \| 'INVENTORY'`           |
| `name`               | `String`   | Display label (`"Owner / Administrator"`, etc.) |
| `defaultPermissions` | `String[]` | Enum-validated permission codes                 |
| `isSystem`           | `Boolean`  | Default `true` (cannot delete built-in roles)   |
| **Indexes**          |            | `{ businessId: 1, key: 1 }` unique              |

### 7.3 `staff_users` (`StaffUser`)

| Field                 | Type           | Notes                                                                                                                              |
| --------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `_id`                 | `ObjectId`     |                                                                                                                                    |
| `businessId`          | `ObjectId`     | Ref `Business`, required, immutable                                                                                                |
| `roleId`              | `ObjectId`     | Ref `Role`, required                                                                                                               |
| `fullName`            | `String`       | Required, trimmed                                                                                                                  |
| `username`            | `String`       | Required, lowercase, trimmed, regex `^[a-z0-9._-]{3,32}$`                                                                          |
| `email`               | `String`       | Optional/Recommended, lowercase, trimmed                                                                                           |
| `phone`               | `String`       | Required (10-digit Indian mobile normalized)                                                                                       |
| `passwordHash`        | `String`       | Required, **`select: false`** (never leaked in API JSON)                                                                           |
| `grantedPermissions`  | `String[]`     | Individual grants overriding role default                                                                                          |
| `revokedPermissions`  | `String[]`     | Individual denials overriding role default                                                                                         |
| `status`              | `Enum`         | `'ACTIVE' \| 'INACTIVE'` (default `'ACTIVE'`)                                                                                      |
| `failedLoginAttempts` | `Number`       | Default `0`, reset on success                                                                                                      |
| `lockedUntil`         | `Date \| null` | Temporary lockout after repeated failures                                                                                          |
| `lastLoginAt`         | `Date \| null` | Shown in Staff Directory                                                                                                           |
| `passwordChangedAt`   | `Date \| null` | Invalidates pre-change access tokens                                                                                               |
| **Indexes**           |                | `{ businessId: 1, username: 1 }` unique; `{ email: 1 }` unique **sparse/partial** (`email` string); `{ businessId: 1, status: 1 }` |

### 7.4 `sessions` (`Session`)

| Field                     | Type             | Notes                                                                                                                                                                                              |
| ------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_id`                     | `ObjectId`       | Embedded in JWT as `sid`                                                                                                                                                                           |
| `businessId`              | `ObjectId`       | Ref `Business`, required                                                                                                                                                                           |
| `staffUserId`             | `ObjectId`       | Ref `StaffUser`, required                                                                                                                                                                          |
| `refreshTokenHash`        | `String`         | SHA-256 hex, required, **`select: false`**                                                                                                                                                         |
| `previousTokenHash`       | `String \| null` | Supports 10s multi-tab refresh grace period, **`select: false`**                                                                                                                                   |
| `previousTokenGraceUntil` | `Date \| null`   | Expiry for grace window                                                                                                                                                                            |
| `deviceLabel`             | `String`         | e.g., `"Counter 1 — Chrome (Windows)"` (parsed UA + optional counter label)                                                                                                                        |
| `userAgent`               | `String`         | Truncated UA string                                                                                                                                                                                |
| `ipAddress`               | `String`         | Client IP                                                                                                                                                                                          |
| `rememberTerminal`        | `Boolean`        | Default `false`                                                                                                                                                                                    |
| `lastActiveAt`            | `Date`           | Updated on refresh & throttled API activity                                                                                                                                                        |
| `expiresAt`               | `Date`           | Absolute expiration (24h default / 12h rememberTerminal)                                                                                                                                           |
| `revokedAt`               | `Date \| null`   | Non-null = revoked                                                                                                                                                                                 |
| `revokeReason`            | `String \| null` | `'USER_LOGOUT' \| 'IDLE_TIMEOUT' \| 'ADMIN_REVOKED' \| 'PASSWORD_CHANGED' \| 'PASSWORD_RESET' \| 'ACCOUNT_DEACTIVATED' \| 'TOKEN_REUSE'`                                                           |
| **Indexes**               |                  | `{ refreshTokenHash: 1 }` unique; `{ businessId: 1, staffUserId: 1, revokedAt: 1 }`; `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 604800` — keeps revoked history 7 days for audit before cleanup) |

### 7.5 `password_reset_tokens` (`PasswordResetToken`)

| Field         | Type           | Notes                                                                                                            |
| ------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| `_id`         | `ObjectId`     |                                                                                                                  |
| `businessId`  | `ObjectId`     | Ref `Business`, required                                                                                         |
| `staffUserId` | `ObjectId`     | Ref `StaffUser`, required                                                                                        |
| `tokenHash`   | `String`       | SHA-256 hex, unique, **`select: false`**                                                                         |
| `expiresAt`   | `Date`         | `createdAt + 30 min`                                                                                             |
| `usedAt`      | `Date \| null` | Single-use marker                                                                                                |
| `requestedIp` | `String`       | Audit context                                                                                                    |
| **Indexes**   |                | `{ tokenHash: 1 }` unique; `{ staffUserId: 1, usedAt: 1 }`; `{ expiresAt: 1 }` TTL (`expireAfterSeconds: 86400`) |

### 7.6 `audit_logs` (`AuditLog`)

| Field         | Type               | Notes                                                                                                                                                                            |
| ------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_id`         | `ObjectId`         |                                                                                                                                                                                  |
| `businessId`  | `ObjectId`         | Ref `Business`, required                                                                                                                                                         |
| `staffUserId` | `ObjectId \| null` | Ref `StaffUser` (nullable for failed unknown login)                                                                                                                              |
| `category`    | `Enum`             | `'AUTH' \| 'STAFF' \| 'BILLING' \| 'PAYMENT' \| 'INVENTORY' \| 'SETTINGS'`                                                                                                       |
| `action`      | `String`           | e.g., `'STAFF_LOGIN'`, `'LOGIN_FAILED'`, `'STAFF_LOGOUT'`, `'PASSWORD_RESET_REQUESTED'`, `'PASSWORD_RESET'`, `'PASSWORD_CHANGED'`, `'SESSION_REVOKED'`, `'TOKEN_REUSE_DETECTED'` |
| `entityType`  | `String`           | e.g., `'Session'`, `'StaffUser'`                                                                                                                                                 |
| `entityId`    | `String \| null`   | Target ID                                                                                                                                                                        |
| `details`     | `String`           | Human-readable summary matching Stitch Audit Trail                                                                                                                               |
| `metadata`    | `Mixed`            | Sanitized context (no passwords, tokens, or secrets!)                                                                                                                            |
| `ipAddress`   | `String`           | Request IP                                                                                                                                                                       |
| `createdAt`   | `Date`             | Immutable (disable `updatedAt`)                                                                                                                                                  |
| **Indexes**   |                    | `{ businessId: 1, createdAt: -1 }`; `{ businessId: 1, category: 1, createdAt: -1 }`                                                                                              |

---

## 8. Authentication API Specification (`/api/v1/auth`)

### Response & Error Envelope

```json
// Success
{ "success": true, "data": { ... } }

// Error
{ "success": false, "error": { "code": "INVALID_CREDENTIALS", "message": "Incorrect username/email or password.", "details": {} } }
```

### Endpoint Catalog

| Method & Path                              | Auth                                    | Rate Limit                                           | Request Validation (Zod)                                                                                                                     | Responses                                                                                                                                                                                                                                                |
| ------------------------------------------ | --------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/auth/login`                  | Public                                  | 5 req / 15 min per IP+identifier; 20 / 15 min per IP | `{ identifier: string(1..120), password: string(1..128), businessCode?: string, rememberTerminal?: boolean, counterLabel?: string(max 40) }` | `200` `{ accessToken, user, business, permissions }` + `Set-Cookie: bm_rt`; `400` validation; `401` `INVALID_CREDENTIALS`; `403` `ACCOUNT_INACTIVE` / `BUSINESS_SUSPENDED`; `409` `BUSINESS_CODE_REQUIRED`; `423` `ACCOUNT_LOCKED`; `429` `RATE_LIMITED` |
| `POST /api/v1/auth/refresh`                | Cookie `bm_rt`                          | 30 req / 15 min per IP                               | Origin check + cookie presence                                                                                                               | `200` `{ accessToken, user, business, permissions }` + rotated `bm_rt`; `401` `SESSION_EXPIRED` / `SESSION_REVOKED` (clears cookie)                                                                                                                      |
| `POST /api/v1/auth/logout`                 | Cookie `bm_rt` or Bearer                | Standard                                             | None                                                                                                                                         | `200` `{ message: "Signed out" }` (clears cookie, revokes session)                                                                                                                                                                                       |
| `GET /api/v1/auth/me`                      | Bearer                                  | Standard                                             | None                                                                                                                                         | `200` `{ user, business, role, permissions, session: { id, deviceLabel, rememberTerminal, lastActiveAt } }`; `401`                                                                                                                                       |
| `POST /api/v1/auth/forgot-password`        | Public                                  | 3 req / 15 min per IP+identifier; 10 / hr per IP     | `{ identifier: string(1..120), businessCode?: string }`                                                                                      | `200` generic confirmation (never reveals existence); `400` validation; `429`                                                                                                                                                                            |
| `GET /api/v1/auth/reset-password/validate` | Public                                  | 10 req / 15 min per IP                               | Header `x-reset-token` or query `token` (min 20 chars)                                                                                       | `200` `{ valid: true }`; `400` `INVALID_OR_EXPIRED_TOKEN`                                                                                                                                                                                                |
| `POST /api/v1/auth/reset-password`         | Public                                  | 5 req / 15 min per IP                                | `{ token: string(min 20), newPassword: passwordSchema, confirmPassword: string }` (refined match)                                            | `200` `{ message: "Password updated successfully." }`; `400` `INVALID_OR_EXPIRED_TOKEN` / validation                                                                                                                                                     |
| `POST /api/v1/auth/change-password`        | Bearer                                  | 5 req / 15 min per user                              | `{ currentPassword: string, newPassword: passwordSchema, confirmPassword: string }` (refined match & differs from current)                   | `200` `{ message: "Your password has been changed successfully." }`; `400` validation / `SAME_PASSWORD`; `401` `INVALID_CURRENT_PASSWORD`                                                                                                                |
| `GET /api/v1/auth/sessions`                | Bearer                                  | Standard                                             | None                                                                                                                                         | `200` list of current user's active sessions (with `isCurrent: true/false`)                                                                                                                                                                              |
| `DELETE /api/v1/auth/sessions/:id`         | Bearer (self) or `admin:staff_settings` | Standard                                             | Param `id` = valid Mongo ObjectId                                                                                                            | `200` revoked; `404` if not found in same `businessId`                                                                                                                                                                                                   |

> **Note:** Phase 1 also exposes a minimal health check update `GET /api/health` including `database: "connected" | "disconnected"` (no secrets or URIs exposed).

---

## 9. Security Architecture Checklist

- **Secrets & Environment (`server/src/config/env.ts`):**
  - Require `MONGODB_URI`, `JWT_ACCESS_SECRET` (min 32 chars random), `CLIENT_ORIGIN`, `COOKIE_SECRET` (optional), `RESET_TOKEN_PEPPER` (optional), `EMAIL_PROVIDER` config. Fail fast on startup in production if missing or weak.
  - Zero secrets in `client/.env` (only `VITE_API_BASE_URL`).
- **Headers & CORS:**
  - `helmet()` security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security` in prod, etc.).
  - `cors({ origin: env.CLIENT_ORIGIN, credentials: true })` — exact origin match (never wildcard `*` with credentials).
- **CSRF Protection for Refresh Cookie:**
  - Cookie `SameSite=Lax` + `HttpOnly` + `Secure` (in production).
  - Verify `Origin` header equals `env.CLIENT_ORIGIN` on `POST /auth/refresh` and `POST /auth/logout` (reject cross-site form/fetch requests with `403`).
- **Rate Limiting & Brute-Force Lockout:**
  - Use `express-rate-limit` (in-memory store for single-instance v1; Redis store if horizontally scaled later).
  - Account lockout: after **5 consecutive failed logins** on a staff account, set `lockedUntil = now + 15 min` (audit logged, cleared on successful login).
  - Trust proxy (`app.set('trust proxy', 1)`) when deployed behind a reverse proxy so IP rate limits see real client IPs.
- **NoSQL Injection & Mass Assignment Prevention:**
  - Zod parses and strips unknown keys (`z.object({...})` strips extras by default).
  - Never pass raw `req.body` into Mongoose `.find()`, `.create()`, or `.updateOne()`.
  - Validate `:id` params with `mongoose.isValidObjectId`.
  - Use `express-mongo-sanitize` only if needed alongside strict Zod string validation (Zod already guarantees primitive types!).
- **Error Handling & Logging:**
  - Central error middleware returns safe error codes/messages; never leaks stack traces in `production`.
  - Redact `password`, `currentPassword`, `newPassword`, `token`, `authorization`, and `cookie` fields in logs.
- **Production Demo Cleanup:**
  - Strip hardcoded `value="rajesh.owner"`, `value="SriBalaji@2026"`, and `value="accounts@sribalajimart.in"` from the rendered React forms.

---

## 10. Frontend Implementation Plan (`client/`)

### Recommended Packages for Phase 1

_(To be approved & installed before coding Phase 1—NOT installed yet.)_

- `tailwindcss` + `@tailwindcss/forms` + `@tailwindcss/container-queries` (or Tailwind v4 `@tailwindcss/vite` + CSS theme tokens from `vyaparflow_design_system.md`)
- `react-router-dom`
- `axios` (or native `fetch` wrapper with interceptor queue)
- `react-hook-form`, `@hookform/resolvers`, `zod`
- `@fontsource/inter`, `@fontsource/geist-mono` (or Google Fonts links + Material Symbols Outlined)

### Planned Folder Structure

```text
client/src/
├── app/
│   ├── router.tsx              # Route tree with ProtectedRoute / PublicOnlyRoute / PermissionGuard
│   └── providers.tsx           # AuthProvider wrapper
├── components/
│   ├── layout/
│   │   ├── AuthSplitLayout.tsx     # Login left value-prop + right card
│   │   └── AuthCenteredLayout.tsx  # Forgot / Reset / Change / Expired card shell
│   └── ui/
│       ├── BrandHeader.tsx         # BillMate icon + title + subtitle
│       ├── Button.tsx              # Primary / Secondary / Ghost + loading spinner
│       ├── AlertBanner.tsx         # Error (role="alert") & Success (role="status")
│       ├── TextInput.tsx           # Icon prefix, error message, focus ring
│       └── PasswordInput.tsx       # Lock icon option + accessible show/hide toggle
├── features/auth/
│   ├── api/authApi.ts              # Typed API calls using apiClient
│   ├── components/
│   │   ├── ChangePasswordForm.tsx  # Shared by /account/change-password & future Settings tab
│   │   └── ProtectedRoute.tsx      # Redirects to /login or /session-expired; checks permissions
│   ├── context/AuthContext.tsx     # In-memory accessToken, user, business, permissions, login/logout/refresh
│   ├── hooks/useIdleTimeout.ts     # 30m idle tracker (disabled/12h when rememberTerminal)
│   ├── schemas/authSchemas.ts      # Zod form validation mirroring backend rules
│   └── pages/
│       ├── LoginPage.tsx
│       ├── ForgotPasswordPage.tsx
│       ├── ResetPasswordPage.tsx
│       ├── ChangePasswordPage.tsx
│       └── SessionExpiredPage.tsx
├── lib/
│   ├── apiClient.ts                # Bearer injection + single-flight 401 refresh queue
│   ├── safeRedirect.ts             # Prevents open redirects on ?next= (relative paths only)
│   └── authBroadcast.ts            # Cross-tab logout/refresh sync
└── types/auth.ts
```

### Key Frontend Edge Cases

1. **Single-flight 401 refresh queue:** If 3 API calls hit `401` simultaneously when the access token expires, only **one** `POST /auth/refresh` runs while the other 2 await the promise and retry with the new token.
2. **Initial hydration:** On app mount, `AuthProvider` calls `POST /auth/refresh` once (showing a minimal blank/spinner gate) so refreshing the page keeps the user logged in without ever storing the JWT in `localStorage`.
3. **Safe `?next=` redirect:** Accept only internal relative paths starting with `/` and not `//` to prevent open-redirect vulnerabilities.
4. **Placeholder landing page:** Until the Phase 5 Dashboard is built, `/dashboard` renders a minimal authenticated placeholder displaying logged-in user, business name, role, permissions summary, and buttons for `Change Password` and `Sign Out` so Phase 1 can be fully tested E2E.

---

## 11. Backend Implementation Plan (`server/`)

### Recommended Packages for Phase 1

_(To be approved & installed before coding Phase 1—NOT installed yet.)_

- `argon2` _(or `bcryptjs` + `@types/bcryptjs`)_
- `jsonwebtoken` + `@types/jsonwebtoken`
- `cookie-parser` + `@types/cookie-parser`
- `helmet`
- `express-rate-limit`
- `nodemailer` + `@types/nodemailer` _(optional in Phase 1 if using console dev mailer interface first)_

### Planned Folder Structure

```text
server/src/
├── config/
│   ├── env.ts                  # Extended Zod schema (JWT secret, cookie/reset settings)
│   └── database.ts             # Mongoose Atlas connection + graceful shutdown
├── constants/
│   └── permissions.ts          # Role keys, 12 permission codes, default role matrices
├── models/
│   ├── Business.ts
│   ├── Role.ts
│   ├── StaffUser.ts
│   ├── Session.ts
│   ├── PasswordResetToken.ts
│   └── AuditLog.ts
├── middlewares/
│   ├── validate.ts             # Generic Zod body/query/params validator
│   ├── requireAuth.ts          # Verify Bearer JWT, check active user/session, attach req.auth
│   ├── requirePermission.ts    # Enforce permission codes server-side (403 on denial)
│   ├── originCheck.ts          # CSRF origin validation for cookie endpoints
│   ├── rateLimiters.ts         # Login, forgot, reset, change-pwd limiters
│   └── errorHandler.ts         # Uniform safe JSON error responses
├── modules/auth/
│   ├── auth.schemas.ts         # Zod request DTO schemas
│   ├── auth.service.ts         # Core auth, rotation, reuse detection, lockout, reset logic
│   ├── auth.controller.ts      # Thin HTTP handlers + cookie helpers
│   └── auth.routes.ts          # Express Router mounted at /api/v1/auth
├── services/
│   ├── password.service.ts     # Argon2id / bcrypt hash & verify
│   ├── token.service.ts        # JWT sign/verify + CSPRNG opaque tokens + SHA-256 hash
│   ├── mailer.service.ts       # Interface + dev console logger (SMTP plug-in ready)
│   └── audit.service.ts        # Safe append-only AuditLog writer
├── scripts/
│   └── seed.ts                 # Idempotent dev seed: 1 business, 3 roles, 1 Owner + optional test staff
├── app.ts                      # Express setup (helmet, cors, cookieParser, routes, errorHandler)
└── server.ts                   # Connect DB -> start HTTP listener -> graceful SIGINT/SIGTERM
```

### Multi-Tenant Seeding Strategy (Phase 1)

Instead of building an unrequested public self-signup flow, provide an idempotent CLI seed script (`npm run seed --prefix server`) reading initial Owner credentials from env/prompt to create:

- `Business` (`Sri Balaji Mart`, code `SBM01`)
- 3 `Role` documents (`OWNER`, `BILLING`, `INVENTORY`) with exact Stitch default permissions
- Initial `OWNER` account + optional sample `BILLING` and `INVENTORY` test staff (for verifying RBAC in Phase 1).

---

## 12. Testing Requirements

### Backend Tests (Unit & Integration)

- **Password & Token utilities:** hash/verify roundtrip, expired/tampered JWT rejection, SHA-256 hashing consistency, wrong-issuer/audience rejection.
- **Login flow:** valid email login, valid username login, `rememberTerminal` 12h vs default 30m idle TTL, invalid password, unknown user (identical error message), `INACTIVE` staff (`403`), `SUSPENDED` business (`403`), lockout after 5 failures (`423`), multi-business username collision (`409 BUSINESS_CODE_REQUIRED`), rate limit (`429`).
- **Refresh & Token Rotation:** rotates `bm_rt` cookie & DB hash, allows 10s grace period for concurrent tab refresh, **revokes entire session on reuse attack**, rejects idle > 30m (`SESSION_EXPIRED`), rejects revoked session (`SESSION_REVOKED`).
- **Forgot / Reset / Change Password:** forgot-password returns identical `200` for existing & non-existing emails, reset token expires after 30m, single-use enforced, reset revokes ALL sessions, change password rejects wrong current password & revokes OTHER sessions.
- **RBAC & Multi-Tenant Isolation:**
  - `BILLING` account receives `403` on an `admin:staff_settings`-protected route.
  - Individual `grantedPermissions` override grants access; `revokedPermissions` denies access even if role grants it.
  - Staff from Business A **cannot** revoke a session or read profile/audit data belonging to Business B (`404`).
- **Validation & Security Hygiene:** unknown fields stripped, weak passwords rejected, API responses **never** contain `passwordHash`, `refreshTokenHash`, or `tokenHash`, missing/bad `Origin` on `/auth/refresh` returns `403`.

### Frontend Tests & Manual QA

- Visual parity check against all 5 Stitch `screen.png` images at `1366×768`, `1920×1080`, and `390×844` mobile.
- Password show/hide toggles work with keyboard and screen-reader `aria-label`.
- Unauthenticated visit to `/dashboard` redirects to `/login?next=/dashboard` and returns after login.
- Refreshing the browser tab preserves session via HttpOnly cookie without `localStorage` tokens.
- 30-minute idle timeout (tested with shortened dev interval) redirects to `/session-expired?reason=idle` displaying last username.
- Logout in Tab 1 immediately logs out Tab 2 via `BroadcastChannel`.

---

## 13. Decisions to Confirm Before Starting Phase 1 Implementation

1. **Password hashing library:** `argon2` (OWASP top recommendation, native addon) vs. `bcryptjs` (pure JS, zero Windows native build issues).
2. **Username uniqueness:** Globally unique usernames (simpler login) vs. per-business usernames with dynamic `Business Code` prompt only on collision (recommended above).
3. **Frontend styling setup in Phase 1:** Install Tailwind CSS (`v3` matching Stitch `tailwind.config` or `v4` CSS theme) + `Inter`/`Geist Mono` + `Material Symbols Outlined` now so the 5 auth screens match Stitch pixel-for-pixel.
4. **Password reset email delivery in dev:** Use a console-logging dev mailer adapter in Phase 1 (prints reset URL strictly to server terminal when `NODE_ENV=development`) and defer live SMTP/Resend credentials until deployment.
5. **Initial business provisioning:** Confirm CLI seed script (no public signup screen) matches the Stitch `"Authorized Staff Access Only"` model.

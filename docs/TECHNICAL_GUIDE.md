# Vishal Footwear — Technical Reference & Deployment Guide

> Detailed repository structure, Cloudflare D1 schema, REST API endpoints, local verification checklist, and Cloudflare production deployment runbook. Return to the main overview in [`README.md`](../README.md).

---

## Repository Directory Structure

The repository uses a **unified root dependency tree** (`package.json` and `vite.config.ts` live at the repository root; `src/App.tsx` re-exports `frontend/src/App.tsx`, while `backend/wrangler.toml` compiles and deploys the Cloudflare Worker directly from `backend/src/index.ts`).

```text
.
├── package.json                       # Unified root scripts (dev, build, preview, lint) & dependencies
├── vite.config.ts                     # Vite 8 + React + Tailwind v4 config & /api dev proxy (:8787)
├── tsconfig.json                      # TypeScript compiler configuration
├── index.html                         # SPA HTML shell & Google Fonts (Plus Jakarta Sans, DM Sans, JetBrains Mono)
├── .env.example                       # Root environment variable template
│
├── docs/
│   ├── TECHNICAL_GUIDE.md             # Deep-dive reference & deployment runbook
│   └── images/                        # Product preview thumbnails for README showcase
│
├── src/                               # Vite entrypoint shim
│   ├── main.tsx                       # React 19 root mount
│   ├── App.tsx                        # Re-exports frontend/src/App.tsx
│   └── index.css                      # Tailwind v4 entry & typography theme tokens
│
├── shared/
│   └── types.ts                       # Shared TypeScript interfaces, DTOs & API envelope types
│
├── frontend/
│   ├── .env.example                   # Frontend Vite env template
│   └── src/
│       ├── App.tsx                    # React Router v7 routes, QueryClientProvider & ErrorBoundary
│       ├── components/
│       │   ├── admin/                 # AdminBadges, CategoryManagementModal
│       │   ├── auth/                  # ProtectedRoute (cookie session guard)
│       │   ├── billing/               # EditInvoiceModal
│       │   ├── common/                # ErrorBoundary, FootwearImage
│       │   ├── employees/             # FinalSettlementModal
│       │   └── public/                # CatalogFilterControls
│       ├── hooks/                     # React Query hooks (useAuth, useInventory, useEmployees, useInvoices, useReturnsExchanges, useSalesTracking, usePayroll)
│       ├── pages/
│       │   ├── public/                # CatalogPage.tsx
│       │   └── admin/                 # AdminPortalShell, LoginPage + 8 ERP Dashboard Pages
│       ├── services/api/              # Centralized fetch client.ts + domain API modules
│       └── utils/                     # currency.ts (paise <-> INR), payrollMath.ts (pure proration engine)
│
└── backend/
    ├── wrangler.toml                  # Cloudflare Worker config, D1 & R2 bindings (dev + [env.production])
    ├── schema.sql                     # Authoritative 17-table D1 SQLite schema & 24 indexes
    ├── .dev.vars.example              # Local Wrangler secret template
    ├── migrations/                    # Incremental SQL migrations (0002..0006)
    └── src/
        ├── index.ts                   # Hono app entry, CORS, security headers, middleware & route mounting
        ├── types/env.ts               # Cloudflare Worker bindings & Hono context types
        ├── middleware/                # requireAdmin.ts (JWT cookie auth), rateLimit.ts (D1 IP limiter)
        ├── routes/                    # auth, inventory, employees, invoices, returnsExchanges, salesTracking, payroll
        ├── services/                  # Domain logic & validation orchestration (7 service classes)
        ├── repositories/              # Parameterized D1 SQL & atomic db.batch() persistence (7 repositories)
        └── utils/                     # cookies.ts, crypto.ts, jwt.ts, errors.ts, validation.ts
```

---

## Cloudflare D1 Schema (`backend/schema.sql`)

All primary keys are server-generated UUID strings, dates use ISO-8601 (`YYYY-MM-DD`, `YYYY-MM`, UTC timestamps), and all monetary columns store integer **paise** (`1 INR = 100 paise`).

| Domain | Tables | Key Constraints & Design Notes |
| :--- | :--- | :--- |
| **Auth & Security** | `admin_users`, `auth_rate_limits` | PBKDF2-SHA256 password hash format (`100,000` iterations, 128-bit salt); IP/user brute-force lockout tracking. |
| **Inventory & Taxonomy** | `footwear_categories`, `footwear_subcategories`, `footwear_articles`, `footwear_sizes` | `UNIQUE(article_code COLLATE NOCASE, color COLLATE NOCASE)`; `UNIQUE(article_id, size_value)`; `stock_qty >= 0`; `cost_price_paise` admin-only. |
| **Employees & Comp** | `employees`, `employee_compensation_history` | `UNIQUE(employee_code)`; immutable per-month compensation snapshots via `UNIQUE(employee_id, effective_month)`. |
| **Attendance** | `attendance_records`, `shop_weekly_offs` | `UNIQUE(employee_id, attendance_date)`; `leave_deducted IN (0.0, 0.5, 1.0)`; bulk weekly-off audit log. |
| **POS & Commissions** | `invoices`, `invoice_items`, `commission_ledger`, `daily_commission_payouts` | Supports `SALE` & `RETURN` invoices; `commission_ledger` enforces XOR link to `invoice_id` or `return_exchange_id`; daily per-employee settlement rollups. |
| **Returns & Exchanges** | `return_exchanges`, `return_exchange_items` | Supports `INVOICE_LINKED` & `MANUAL` workflows; tracks `RETURNED` and `REPLACEMENT` line directions, signed `net_difference_paise`, and `payment_direction` (`REFUND`/`COLLECT`/`EVEN`). |
| **Payroll & Expenses** | `payroll_records`, `salary_advances`, `payroll_payouts`, `expenses` | `UNIQUE(employee_id, payroll_month)` for finalized records and `payout_type IN ('MONTH_END', 'FINAL_SETTLEMENT')`; shop expense tracking for cash/UPI reconciliation. |

---

## REST API Reference (`/api/v1`)

All responses return a typed JSON envelope: `{ success: true, data, meta: { timestamp, requestId } }` or `{ success: false, error: { code, message, details? } }`.

| Group | Auth | Endpoints |
| :--- | :--- | :--- |
| **Health** | Public | `GET /api/v1/health` |
| **Public Catalog & Media** | Public | `GET /api/v1/catalog`<br>`GET /api/v1/catalog/images/footwear/:filename` |
| **Authentication** | Public / Cookie | `POST /api/v1/auth/login` *(rate-limited)*<br>`POST /api/v1/auth/logout`<br>`GET /api/v1/auth/me`<br>`POST /api/v1/auth/setup-owner` *(one-time, `X-Setup-Secret`)* |
| **Admin Session** | `requireAdmin` | `GET /api/v1/admin/session` |
| **Inventory & Taxonomy** | `requireAdmin` | `GET\|POST /api/v1/admin/categories`<br>`PUT\|PATCH\|DELETE /api/v1/admin/categories/:id`<br>`POST /api/v1/admin/categories/:id/reassign-delete`<br>`POST /api/v1/admin/subcategories`<br>`PUT\|PATCH\|DELETE /api/v1/admin/subcategories/:id`<br>`POST /api/v1/admin/subcategories/:id/reassign-delete`<br>`POST /api/v1/admin/upload-image`<br>`GET\|POST /api/v1/admin/articles`<br>`GET\|PUT /api/v1/admin/articles/:id`<br>`PATCH /api/v1/admin/articles/:id/status` |
| **Employees & Attendance** | `requireAdmin` | `GET\|POST /api/v1/admin/employees`<br>`GET\|PUT\|DELETE /api/v1/admin/employees/:id`<br>`GET /api/v1/admin/employees/:id/compensation-history`<br>`GET /api/v1/admin/employees/:id/settlement-preview`<br>`POST /api/v1/admin/employees/:id/deactivate`<br>`GET\|POST /api/v1/admin/attendance`<br>`POST /api/v1/admin/attendance/weekly-off` |
| **POS Billing & Commissions** | `requireAdmin` | `GET\|POST /api/v1/admin/invoices`<br>`GET\|PUT\|POST /api/v1/admin/invoices/:id`<br>`POST /api/v1/admin/invoices/:id/return`<br>`GET /api/v1/admin/commissions`<br>`PATCH /api/v1/admin/commissions/payout` |
| **Returns & Exchanges** | `requireAdmin` | `GET /api/v1/admin/returns-exchanges/lookup-invoices`<br>`GET /api/v1/admin/returns-exchanges`<br>`GET /api/v1/admin/returns-exchanges/:id`<br>`POST /api/v1/admin/returns-exchanges/invoice-linked`<br>`POST /api/v1/admin/returns-exchanges/manual` |
| **Sales Tracking & Expenses** | `requireAdmin` | `GET /api/v1/admin/sales-tracking`<br>`GET\|POST /api/v1/admin/expenses`<br>`DELETE /api/v1/admin/expenses/:id` |
| **Payroll & Advances** | `requireAdmin` | `GET /api/v1/admin/payroll`<br>`GET /api/v1/admin/payroll/history`<br>`POST /api/v1/admin/payroll/advances`<br>`DELETE /api/v1/admin/payroll/advances/:id`<br>`POST /api/v1/admin/payroll/finalize`<br>`POST /api/v1/admin/payroll/pay` |

---

## Local Setup & Verification Checklist

### Environment Files

Never commit real secrets (`.env`, `.env.local`, and `backend/.dev.vars` are gitignored).

1. **Root `.env`** (copy from [`.env.example`](../.env.example)):
   ```env
   VITE_API_BASE_URL="http://127.0.0.1:8787/api/v1"
   VITE_APP_NAME="Vishal Footwear"
   ```
2. **Backend Wrangler Secrets `backend/.dev.vars`** (copy from [`backend/.dev.vars.example`](../backend/.dev.vars.example)):
   ```env
   JWT_SECRET="REPLACE_WITH_64_CHAR_RANDOM_HEX_SECRET"
   CORS_ORIGIN="http://localhost:3000"
   SETUP_SECRET="REPLACE_WITH_MIN_24_CHAR_SETUP_SECRET"
   ```

> [!TIP]
> **Windows Users:** Save `.env` and `.env.production` as **UTF-8 without BOM**. PowerShell's default `Set-Content -Encoding UTF8` prepends a BOM (`EF BB BF`) that breaks Vite's `loadEnv` key parsing.

### Bootstrapping the Local Owner Account

With the local Worker running (`npx wrangler dev --ip 0.0.0.0`), run the one-time interactive setup script from the repository root:

```bash
# macOS / Linux / Git Bash
API_URL="http://127.0.0.1:8787/api/v1" node backend/scripts/setup-owner.mjs
```

```powershell
# Windows PowerShell
$env:API_URL="http://127.0.0.1:8787/api/v1"; node backend/scripts/setup-owner.mjs
```

Once created, `POST /api/v1/auth/setup-owner` permanently rejects subsequent calls with `409 CONFLICT`.

### 3-Minute End-to-End Verification Walkthrough

1. **Public Storefront (`http://localhost:3000/`):** Verify the catalog renders cleanly with zero links or buttons pointing to `/admin/login`.
2. **Owner Authentication (`http://localhost:3000/admin/login`):** Sign in and confirm in DevTools → Application → Cookies that `vishal_footwear_admin_session` is set with `HttpOnly` and `localStorage`/`sessionStorage` contain zero tokens.
3. **Inventory & R2 Media (`/admin/inventory`):** Create a Category + Sub-Category, add an article with a photo upload and `IND` sizes (`IND 7 = 2`, `IND 8 = 0`), then open `/` to confirm `IND 7` is active, `IND 8` is crossed out, and exact stock counts are hidden.
4. **Staff & Attendance (`/admin/employees`, `/admin/attendance`):** Add an employee (`EMP-001`) with a `3%` commission rate and mark today's attendance as `PRESENT`.
5. **POS Billing (`/admin/billing`):** Create a sale for 1 pair of `IND 7` attributed to `EMP-001` using a `MIXED` (`CASH` + `UPI`) split and discount. Confirm `IND 7` decrements to `1` and daily commission updates under `/admin/commissions`.
6. **Returns / Exchanges & Drawer Reconciliation (`/admin/returns-exchanges`, `/admin/sales-tracking`):** Process an invoice-linked return or exchange, log a shop expense, and verify **Net Cash in Hand** and **Net UPI Balance** reconcile accurately.
7. **Payroll Guardrail (`/admin/payroll`):** Open the current month's payroll breakdown and confirm the missing-attendance gate, prorated base salary math, and optional leave encashment / advance deductions calculate as expected.

---

## Cloudflare Production Deployment Guide

The backend and frontend deploy independently to **Cloudflare Workers** (`[env.production]` in `backend/wrangler.toml`) and **Cloudflare Pages**.

### 1. Provision Cloudflare D1 & R2 Resources

```bash
cd backend
npx wrangler login
npx wrangler d1 create solecraft-retail-db
npx wrangler r2 bucket create solecraft-footwear-images
```

Update `database_id`, `CORS_ORIGIN`, and `R2_PUBLIC_BASE_URL` under `[env.production]` in `backend/wrangler.toml` so `CORS_ORIGIN` matches your exact Cloudflare Pages origin (never `*` with credentialed cookies).

### 2. Apply Schema & Set Worker Secrets

```bash
cd backend
npx wrangler d1 execute solecraft-retail-db --remote --env production --file=./schema.sql
npx wrangler secret put JWT_SECRET --env production
npx wrangler secret put SETUP_SECRET --env production
```

### 3. Deploy the Production Worker & Bootstrap Owner

```bash
cd backend
npx wrangler deploy --env production
curl https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/health
API_URL="https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1" node backend/scripts/setup-owner.mjs
```

> [!WARNING]
> Delete `SETUP_SECRET` immediately after bootstrapping the production owner account:
> `npx wrangler secret delete SETUP_SECRET --env production`

### 4. Build & Deploy Frontend to Cloudflare Pages

1. Create a **BOM-free UTF-8** `.env.production` at the repository root:
   ```env
   VITE_API_BASE_URL="https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1"
   VITE_APP_NAME="Vishal Footwear"
   ```
   *(Windows PowerShell BOM-free write:)*
   ```powershell
   [System.IO.File]::WriteAllText("$PWD\.env.production", "VITE_API_BASE_URL=`"https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1`"`nVITE_APP_NAME=`"Vishal Footwear`"`n", (New-Object System.Text.UTF8Encoding($false)))
   ```
2. Build and deploy `dist/` to Cloudflare Pages:
   ```bash
   npm run build
   npx wrangler pages deploy dist --project-name vishal-footwear --branch master
   ```

### 5. Post-Deployment Smoke Checks

- **API Connectivity:** Open `https://vishal-footwear.pages.dev` and confirm requests target `https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/catalog` with HTTP `200`.
- **Cross-Site Cookie Auth:** Sign in at `https://vishal-footwear.pages.dev/admin/login` and verify `Set-Cookie: vishal_footwear_admin_session=...; HttpOnly; Secure; SameSite=None` followed by `200` on `/api/v1/admin/articles`.
- **R2 Image Delivery:** Upload a test product photo in `/admin/inventory` and verify it renders publicly via `https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/catalog/images/footwear/<filename>`.

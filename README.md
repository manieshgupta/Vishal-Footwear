<div align="center">

# Vishal Footwear

### Full-Stack Retail ERP, POS & Boutique Floor Catalog

![React 19](https://img.shields.io/badge/React-19-0A0A0A?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0A0A0A?style=flat-square&logo=typescript)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-Hono_v4-F38020?style=flat-square&logo=cloudflare)
![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare_D1_(SQLite)-F38020?style=flat-square&logo=sqlite)
![Cloudflare R2](https://img.shields.io/badge/Storage-Cloudflare_R2-F38020?style=flat-square&logo=cloudflare)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)

A production-grade, edge-native retail operating system built for single-store footwear operations — uniting a zero-authentication walk-in customer floor catalog with an 8-module Owner Admin ERP.

**17 Normalized D1 Tables** · **8 ERP Modules** · **100% Integer Paise Financials** · **Zero External Auth SaaS**

[Live Storefront](https://vishal-footwear.pages.dev) · [Product Preview](#product-preview) · [Why Vishal Footwear](#why-vishal-footwear) · [Architecture](#system-architecture) · [Modules](#core-modules) · [Quick Start](#local-quick-start) · [Deployment](#production-deployment)

</div>

---

## Executive Summary & Live Deployments

**Vishal Footwear** powers day-to-day boutique footwear retail end to end: customers browse live in-store stock and size availability from their phone or counter display without signing in, while the store owner manages Inventory, POS Billing, Returns & Exchanges, Cash/UPI Drawer Reconciliation, Staff, Daily Attendance, Daily Commissions, and Calendar-Prorated Monthly Payroll from a single protected dashboard.

All transactional state runs at the edge on **Cloudflare Workers + Hono + D1 (SQLite) + R2**, paired with a responsive **React 19 + TypeScript + Vite 8 + Tailwind CSS v4** SPA deployed on **Cloudflare Pages**.

| Surface | Endpoint / URL | Access Model |
| :--- | :--- | :--- |
| **Customer Storefront (SPA)** | https://vishal-footwear.pages.dev | Public read-only floor catalog (no auth, zero admin links) |
| **API Health Check** | https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/health | Public operational status JSON |
| **Public Catalog API** | https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/catalog | Public filtered catalog & boolean size availability |
| **Owner Admin Portal** | `https://vishal-footwear.pages.dev/admin/login` | Owner-only (`HttpOnly` JWT cookie; intentionally unlinked from `/`) |

---

## Product Preview

### Customer Storefront — Live Floor Catalog (Desktop & Mobile)

![Vishal Footwear Customer Portal — Live Floor Catalog across desktop and mobile](./docs/images/customer-portal-preview.jpg)

> Zero-authentication walk-in floor catalog featuring live size-availability pills, dynamic discount badges, and bidirectional faceted filtering across desktop counter displays and mobile devices.

### Owner Admin Portal — 8-Module Retail ERP (Desktop & Mobile)

![Vishal Footwear Admin Portal — Retail ERP dashboard across desktop and mobile](./docs/images/admin-portal-preview.jpg)

> Owner-only operations workspace unifying Footwear Inventory, POS Billing, Returns & Exchanges, Sales Tracking, Employees, Attendance, Commissions, and Monthly Payroll with full mobile navigation.

---

## Why Vishal Footwear

Single-store footwear retail has unique operational friction that generic e-commerce or spreadsheet setups handle poorly:

| Retail Pain Point | How Vishal Footwear Solves It |
| :--- | :--- |
| **Constant stockroom size checks** | Walk-in customers check live in-store availability by `IND`/`UK`/`EU`/`US` size on their phone—showing active vs. crossed-out size pills without leaking exact inventory counts or cost prices. |
| **Floating-point drift on split bills & returns** | Every rupee is stored as integer **paise** (`1 INR = 100 paise`) with atomic Cloudflare D1 `db.batch()` writes across `CASH`, `UPI`, `CARD`, and `MIXED` splits, proportional return refunds, and stock deltas. |
| **Commission disputes on exchanges & staff exits** | Salesperson commission `%` is snapshotted at sale time, rolled up into daily payouts strictly separate from monthly salary, and automatically guards former employees (`is_active = 0`) against retroactive clawbacks. |
| **Error-prone monthly payroll & advances** | Exact calendar-day proration (`28`/`29`/`30`/`31` days), a strict **Missing Attendance Gate**, one-click **Shop Weekly Off** deductions, optional leave encashment, and mid-month salary advance reconciliation. |

---

## System Architecture

### High-Level Architecture

```mermaid
flowchart LR
    subgraph Clients["Client Layer (Desktop 1440px & Mobile 360px+)"]
        C1["Walk-In Customers\n(Public Catalog /)"]
        C2["Store Owner\n(Admin ERP /admin/*)"]
    end

    subgraph Pages["Cloudflare Pages — React 19 SPA"]
        UI["React 19 + TypeScript + Vite 8\nTailwind CSS v4 + Lucide Icons\nTanStack React Query + React Router v7"]
        CLIENT["Centralized Fetch Client\n(frontend/src/services/api/client.ts)\ncredentials: 'include'"]
        UI --> CLIENT
    end

    subgraph Worker["Cloudflare Workers — Hono Edge API (/api/v1)"]
        MW["Middleware Pipeline\n• Request ID & Security Headers\n• Strict Origin CORS (credentials: true)\n• D1-Backed IP Rate Limiter\n• requireAdmin (HS256 HttpOnly JWT)"]
        ROUTES["REST Route Groups\n/health | /catalog | /auth | /admin/*"]
        SVC["Service & Repository Layer\nZod Validation + Domain Rules\nParameterized D1 Queries & db.batch()"]
        MW --> ROUTES --> SVC
    end

    subgraph Storage["Cloudflare Edge Persistence"]
        D1[("Cloudflare D1 (SQLite)\nBinding: DB\n17 Normalized Tables\nInteger Paise Financials")]
        R2[("Cloudflare R2 Bucket\nBinding: FOOTWEAR_IMAGES\nFootwear Photography\n(<= 5 MB)")]
    end

    SHARED["Shared Contract Layer\nshared/types.ts"]

    C1 --> UI
    C2 --> UI
    CLIENT -- "HTTPS REST + HttpOnly Cookie" --> MW
    SVC -- "Atomic db.batch() & .bind()" --> D1
    SVC -- "Put / Stream Proxy\n(max-age=31536000, immutable)" --> R2
    SHARED -. "Typed DTOs & Envelopes" .-> Pages
    SHARED -. "Typed DTOs & Envelopes" .-> Worker
```

### Tech Stack & Visual System

| Layer | Technologies |
| :--- | :--- |
| **Frontend SPA** | React `19.0.1`, TypeScript, Vite `8.3.0`, Tailwind CSS `4.3.3` (`@tailwindcss/vite`), React Router `7.18.6`, TanStack React Query `5.108.0`, Lucide Icons |
| **Edge API** | Cloudflare Workers (`nodejs_compat`), Hono `4.13.19`, Zod `4.6.7`, Web Crypto API (HS256 JWT & PBKDF2-SHA256) |
| **Database & Media** | Cloudflare D1 (SQLite with `PRAGMA foreign_keys = ON`, 17 tables, 24 indexes), Cloudflare R2 (`FOOTWEAR_IMAGES`) |
| **Shared Layer** | [`shared/types.ts`](./shared/types.ts) — end-to-end typed domain models, API response/error envelopes, and filter DTOs |
| **Visual Tokens** | Minimalist monochrome retail palette (`#FAFAFA` canvas, `#FFFFFF` cards, `#0A0A0A` obsidian primary actions) with `Plus Jakarta Sans` (display), `DM Sans` (UI body), and `JetBrains Mono` (`tabular-nums` pricing & SKU codes) |

### Key Architectural Decisions

1. **XSS-Resistant Cookie Authentication** ([`cookies.ts`](./backend/src/utils/cookies.ts), [`jwt.ts`](./backend/src/utils/jwt.ts), [`crypto.ts`](./backend/src/utils/crypto.ts))
   - Admin sessions use HS256 JWTs signed via the Web Crypto API and stored strictly in an `HttpOnly` cookie (`vishal_footwear_admin_session`)—never in `localStorage` or `sessionStorage`.
   - Cookie attributes adapt cleanly to the deployment topology: `HttpOnly; Secure; SameSite=None` for cross-site HTTPS (`*.pages.dev` → `*.workers.dev`), `HttpOnly; Secure; SameSite=Strict` for same-site HTTPS, and `HttpOnly; SameSite=Strict` for local HTTP development.
   - Owner passwords use `PBKDF2-SHA256` (`100,000` iterations, 128-bit random salt) with constant-time comparison and a dummy hash verification path to prevent username enumeration via timing leaks.
   - `/api/v1/auth/login` and `/api/v1/auth/setup-owner` enforce D1-backed IP rate limiting and temporary lockouts (`auth_rate_limits`).
2. **Atomic D1 Writes & Integer Paise Precision**
   - Every monetary field is persisted as an integer in **paise** (`1 INR = 100 paise`) to prevent floating-point drift across discounts, proportional return refunds, commissions, and prorated payroll.
   - Multi-table operations (POS invoice creation/edits, returns/exchanges, category reassignment, employee deactivation settlements, payroll finalization) execute via strictly parameterized `.bind()` statements inside Cloudflare D1 `db.batch()` calls.
3. **Immutable Historical Snapshots**
   - `employee_compensation_history` snapshots base salary, monthly paid leaves, and commission `%` per `effective_month` so raises or rate changes never retroactively alter past payrolls.
   - `invoices` and `invoice_items` snapshot salesperson commission `%` and article/size descriptors at sale time.
4. **R2 Media Proxy & Strict Customer Data Isolation**
   - Footwear photos are stored privately in R2 (`footwear/<uuid>.<ext>`, max `5 MB`) and streamed via `GET /api/v1/catalog/images/footwear/:filename` with `Cache-Control: public, max-age=31536000, immutable` and `X-Content-Type-Options: nosniff`.

> [!IMPORTANT]
> **Zero-Leak Public Storefront:** Public catalog queries strip all admin-only cost fields (`cost_price_paise`) and replace exact `stock_qty` numbers with boolean size availability. The customer storefront contains zero links, buttons, or navigation hints pointing to `/admin/login`.

---

## Core Modules

### Public Customer Floor Catalog (`/`)

- **Zero-Auth Walk-In Experience:** Fast browsing in-store on mobile (`360px+`) or counter displays without touching inventory counts.
- **Bidirectional Faceted Filtering & Sorting:** Filter by Gender, Brand, Category, Sub-Category, Sizing System (`IND`, `UK`, `EU`, `US`, `CUSTOM`), and Size, with `Sort By` (`Featured`, `Newest`, `Price Low-to-High`, `Price High-to-Low`).
- **Smart Retail Visibility Rules:**
  - `Unisex` articles automatically appear under **All**, **Men**, and **Women**.
  - Filter options with `0` matching articles hide dynamically to eliminate dead-end states.
  - Articles with `mrp > selling_price` display slashed MRP, selling price, and a live `X% OFF` badge.
  - Size pills clearly differentiate in-stock (`stock_qty > 0`, active pill) vs. out-of-stock (`stock_qty === 0`, faded/crossed-out pill).

### Owner Admin Portal (`/admin/*`)

Protected by server-enforced `requireAdmin` middleware across all `/api/v1/admin/*` endpoints. The responsive shell features a persistent desktop sidebar (`1440px`), a mobile (`< 1024px`) slide-out drawer covering all 8 modules, a pinned 4-tab floor bar (`POS`, `Inventory`, `Returns`, `Sales`), and mobile card views below `768px`.

#### Storefront Operations

| Module | Route | Capabilities & Business Rules |
| :--- | :--- | :--- |
| **Inventory** | `/admin/inventory` | Composite `(article_code, color)` SKU uniqueness; multi-system size matrices (`IND`/`UK`/`EU`/`US`/`CUSTOM`) with per-size stock counts; R2 photo uploads; catalog visibility toggles; dynamic Categories & Sub-Categories with inline rename and safe reassignment-before-delete modals. |
| **POS Billing** | `/admin/billing` | Live article search with thumbnails; per-bill salesperson attribution with snapshotted commission `%`; flat `₹` or `%` discounts; `CASH`, `UPI`, `CARD`, and validated `MIXED` splits; post-sale Invoice Edit modal reconciling stock deltas, payment splits, and commission adjustments. |
| **Returns & Exchanges** | `/admin/returns-exchanges` | Dual entry modes: **Invoice-Linked** (exact proportional discounted unit price paid) and **Manual Walk-In** (defaults to current selling price with manual `₹`/`%` override). Atomically restocks returned pairs, deducts replacements, settles `REFUND`/`COLLECT`/`EVEN` differences, and protects former employees (`is_active = 0`) from clawbacks. |
| **Sales Tracking** | `/admin/sales-tracking` | Unified receipt ledger (`SALE`, `RETURN`, `EXCHANGE`) across `Today`, `Yesterday`, `This Week`, `This Month`, and `Custom` ranges; shop expense logging (`CASH`/`UPI`/`MIXED`); live **Net Cash in Hand** and **Net UPI Balance** drawer reconciliation across all inflows and outflows. |

#### Team & Finance

| Module | Route | Capabilities & Business Rules |
| :--- | :--- | :--- |
| **Employees** | `/admin/employees` | Auto-generated sequential employee codes (`EMP-001`, `EMP-002`, …); compensation history audit trail; guarded **Employee Deactivation & Final Settlement** workflow (`FinalSettlementModal`) enforcing attendance completion up to `deactivated_date`, pending commission payout, and final prorated salary settlement. |
| **Attendance** | `/admin/attendance` | Daily attendance marking (`PRESENT` = `0`, `HALF_DAY` = `0.5`, `ABSENT` = `1.0` with mandatory reason) and one-click bulk **Mark Shop Weekly Off** (`shop_weekly_offs`) deducting `1.0` paid leave across active staff. |
| **Commissions** | `/admin/commissions` | Daily per-employee commission rollup (`daily_commission_payouts`) kept strictly separate from monthly base salary, aggregating signed sale commissions and return/exchange adjustments with `CASH`/`UPI`/`MIXED` payout recording. |
| **Payroll** | `/admin/payroll` | Exact calendar-day proration (`28`/`29`/`30`/`31` days via [`payrollMath.ts`](./frontend/src/utils/payrollMath.ts)) for mid-month joiners/leavers; strict **Missing Attendance Gate**; optional unused paid leave encashment; mid-month salary advance tracking & deduction; month-end payout settlement (`CASH`/`UPI`/`MIXED`) and full Payroll & Advance History. |

---

## Reference Documentation

Expand any section below for the full repository map, normalized database schema, and REST API contract.

<details>
<summary><strong>Repository Directory Structure (Unified Root Monorepo)</strong></summary>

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

</details>

<details>
<summary><strong>Cloudflare D1 Database Schema (17 Tables, 24 Indexes — <code>backend/schema.sql</code>)</strong></summary>

All primary keys are server-generated UUID strings, dates use ISO-8601 (`YYYY-MM-DD`, `YYYY-MM`, UTC timestamps), and all money columns store integer **paise**.

| Domain | Tables | Key Constraints & Design Notes |
| :--- | :--- | :--- |
| **Auth & Security** | `admin_users`, `auth_rate_limits` | PBKDF2-SHA256 password hash format; IP/user brute-force lockout tracking. |
| **Inventory & Taxonomy** | `footwear_categories`, `footwear_subcategories`, `footwear_articles`, `footwear_sizes` | `UNIQUE(article_code COLLATE NOCASE, color COLLATE NOCASE)`; `UNIQUE(article_id, size_value)`; `stock_qty >= 0`; `cost_price_paise` admin-only. |
| **Employees & Comp** | `employees`, `employee_compensation_history` | `UNIQUE(employee_code)`; immutable per-month compensation snapshots via `UNIQUE(employee_id, effective_month)`. |
| **Attendance** | `attendance_records`, `shop_weekly_offs` | `UNIQUE(employee_id, attendance_date)`; `leave_deducted IN (0.0, 0.5, 1.0)`; bulk weekly-off audit log. |
| **POS & Commissions** | `invoices`, `invoice_items`, `commission_ledger`, `daily_commission_payouts` | Supports `SALE` & `RETURN` invoices; `commission_ledger` enforces XOR link to `invoice_id` or `return_exchange_id`; daily per-employee settlement rollups. |
| **Returns & Exchanges** | `return_exchanges`, `return_exchange_items` | Supports `INVOICE_LINKED` & `MANUAL` workflows; tracks `RETURNED` and `REPLACEMENT` line directions, signed `net_difference_paise`, and `payment_direction` (`REFUND`/`COLLECT`/`EVEN`). |
| **Payroll & Expenses** | `payroll_records`, `salary_advances`, `payroll_payouts`, `expenses` | `UNIQUE(employee_id, payroll_month)` for finalized records and `payout_type IN ('MONTH_END', 'FINAL_SETTLEMENT')`; shop expense tracking for cash/UPI reconciliation. |

</details>

<details>
<summary><strong>REST API Reference (<code>/api/v1</code> — 10 Route Groups)</strong></summary>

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

</details>

---

## Local Quick Start

### Prerequisites

- **Node.js** `v18+` (recommended `v20 LTS`) and **npm**
- **Wrangler CLI** (invoked via `npx wrangler`, no global install required)

### 1. Install Dependencies & Configure Environment

Install all frontend, shared, and backend dependencies from the repository root:

```bash
npm install
```

Create local environment files from the checked-in templates (`.env`, `.env.local`, and `backend/.dev.vars` are gitignored—never commit real secrets):

1. **Root `.env`** (copy from [`.env.example`](./.env.example)):
   ```env
   VITE_API_BASE_URL="http://127.0.0.1:8787/api/v1"
   VITE_APP_NAME="Vishal Footwear"
   ```
2. **Backend Wrangler Secrets `backend/.dev.vars`** (copy from [`backend/.dev.vars.example`](./backend/.dev.vars.example)):
   ```env
   JWT_SECRET="REPLACE_WITH_64_CHAR_RANDOM_HEX_SECRET"
   CORS_ORIGIN="http://localhost:3000"
   SETUP_SECRET="REPLACE_WITH_MIN_24_CHAR_SETUP_SECRET"
   ```

> [!TIP]
> **Windows Users:** Save `.env` and `.env.production` as **UTF-8 without BOM**. PowerShell's default `Set-Content -Encoding UTF8` prepends a BOM (`EF BB BF`) that breaks Vite's `loadEnv` key parsing.

### 2. Initialize Local D1 & Run the Edge API (`:8787`)

In **Terminal 1**:

```bash
cd backend
npx wrangler d1 execute solecraft-retail-db --local --file=./schema.sql
npx wrangler dev --ip 0.0.0.0
```

Verify the Worker is live:

```bash
curl http://127.0.0.1:8787/api/v1/health
```

### 3. Bootstrap the Initial Owner Account (One-Time)

With the local Worker running, run the interactive owner setup script from the **repository root** (uses `SETUP_SECRET` from `backend/.dev.vars` and requires a strong 12+ character password):

```bash
# macOS / Linux / Git Bash
API_URL="http://127.0.0.1:8787/api/v1" node backend/scripts/setup-owner.mjs
```

```powershell
# Windows PowerShell
$env:API_URL="http://127.0.0.1:8787/api/v1"; node backend/scripts/setup-owner.mjs
```

Once created, `POST /api/v1/auth/setup-owner` permanently rejects subsequent calls with `409 CONFLICT`.

### 4. Start the Frontend Dev Server (`:3000`)

In **Terminal 2** (from the **repository root**):

```bash
npm run dev
```

Vite serves the SPA at `http://localhost:3000` and proxies `/api/*` requests to `http://127.0.0.1:8787`.

```bash
npm run lint     # TypeScript strict type-check (tsc --noEmit)
npm run build    # Production Vite bundle output to dist/
```

<details>
<summary><strong>3-Minute End-to-End Verification Walkthrough</strong></summary>

1. **Public Storefront (`http://localhost:3000/`):** Verify the catalog renders cleanly with zero links or buttons pointing to `/admin/login`.
2. **Owner Authentication (`http://localhost:3000/admin/login`):** Sign in with the bootstrapped owner credentials. In browser DevTools → Application → Cookies, confirm `vishal_footwear_admin_session` is set with `HttpOnly` and that `localStorage`/`sessionStorage` contain zero tokens.
3. **Inventory & R2 Media (`/admin/inventory`):** Create a Category + Sub-Category, add a footwear article with a photo upload and `IND` sizes (e.g., `IND 7 = 2`, `IND 8 = 0`), then open `/` in another tab to confirm `IND 7` is active, `IND 8` is crossed out, and exact stock counts are hidden.
4. **Staff & Attendance (`/admin/employees`, `/admin/attendance`):** Add an employee (verify auto-code `EMP-001`) with a commission rate (e.g., `3%`), and mark today's attendance as `PRESENT`.
5. **POS Billing (`/admin/billing`):** Create a sale for 1 pair of `IND 7` attributed to `EMP-001` using a `MIXED` (`CASH` + `UPI`) split and a discount. Verify `IND 7` decrements to `1` in Inventory and daily commission updates under `/admin/commissions`.
6. **Returns / Exchanges & Drawer Reconciliation (`/admin/returns-exchanges`, `/admin/sales-tracking`):** Process an invoice-linked return or exchange, log a shop expense, and confirm **Net Cash in Hand** and **Net UPI Balance** reconcile accurately.
7. **Payroll Guardrail (`/admin/payroll`):** Open the current month's payroll breakdown and confirm the missing-attendance gate, prorated base salary math, and optional leave encashment / advance deduction columns calculate as expected.

</details>

---

## Production Deployment

The backend and frontend deploy independently to **Cloudflare Workers** (`[env.production]` in `backend/wrangler.toml`) and **Cloudflare Pages**.

<details>
<summary><strong>Step-by-Step Cloudflare Workers + Pages Deployment Guide</strong></summary>

### 1. Provision Cloudflare D1 & R2 Resources

Authenticate Wrangler (`npx wrangler login`), then provision production storage if creating a fresh environment:

```bash
cd backend
npx wrangler d1 create solecraft-retail-db
npx wrangler r2 bucket create solecraft-footwear-images
```

Update `database_id`, `CORS_ORIGIN`, and `R2_PUBLIC_BASE_URL` under `[env.production]` in `backend/wrangler.toml` so `CORS_ORIGIN` matches your exact Cloudflare Pages origin (never `*` when using credentialed cookies).

### 2. Apply Schema to Remote Production D1

```bash
cd backend
npx wrangler d1 execute solecraft-retail-db --remote --env production --file=./schema.sql
```

### 3. Set Production Worker Secrets

```bash
cd backend
npx wrangler secret put JWT_SECRET --env production
npx wrangler secret put SETUP_SECRET --env production
```

### 4. Deploy the Production Cloudflare Worker

```bash
cd backend
npx wrangler deploy --env production
```

Verify the live API and bootstrap the production owner account once:

```bash
curl https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/health
API_URL="https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1" node backend/scripts/setup-owner.mjs
```

> [!WARNING]
> After creating the production owner account, delete `SETUP_SECRET` immediately:
> `npx wrangler secret delete SETUP_SECRET --env production`

### 5. Build & Deploy Frontend to Cloudflare Pages

1. Create a **BOM-free UTF-8** `.env.production` at the repository root pointing to the production Worker API:
   ```env
   VITE_API_BASE_URL="https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1"
   VITE_APP_NAME="Vishal Footwear"
   ```
   *(On Windows PowerShell, write BOM-free UTF-8 explicitly:)*
   ```powershell
   [System.IO.File]::WriteAllText("$PWD\.env.production", "VITE_API_BASE_URL=`"https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1`"`nVITE_APP_NAME=`"Vishal Footwear`"`n", (New-Object System.Text.UTF8Encoding($false)))
   ```
2. Build the production SPA bundle from the repository root:
   ```bash
   npm run build
   ```
3. Deploy `dist/` to Cloudflare Pages (production branch `master`):
   ```bash
   npx wrangler pages deploy dist --project-name vishal-footwear --branch master
   ```

### 6. Post-Deployment Smoke Checks

- **API Connectivity:** Open `https://vishal-footwear.pages.dev` and confirm network calls target `https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/catalog` with HTTP `200`.
- **Cross-Site Cookie Auth:** Sign in at `https://vishal-footwear.pages.dev/admin/login` and verify `POST /api/v1/auth/login` returns `Access-Control-Allow-Credentials: true` and `Set-Cookie: vishal_footwear_admin_session=...; HttpOnly; Secure; SameSite=None`, followed by authenticated `200` responses on `/api/v1/admin/articles`.
- **R2 Image Delivery:** Upload a test product photo in `/admin/inventory` and verify it renders publicly via `https://vishal-footwear-api-prod.vishalfootwear.workers.dev/api/v1/catalog/images/footwear/<filename>`.

</details>

---

<div align="center">

Built by **[Maniesh Gupta](https://github.com/manieshgupta)** · Powered by Cloudflare Workers, D1, R2 & Pages

[Live Storefront](https://vishal-footwear.pages.dev) · [Back to top ↑](#vishal-footwear)

</div>

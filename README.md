<div align="center">

# Vishal Footwear

### Full-Stack Retail ERP, POS & Boutique Floor Catalog

![React 19](https://img.shields.io/badge/React-19-0A0A0A?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0A0A0A?style=flat-square&logo=typescript)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-Hono_v4-F38020?style=flat-square&logo=cloudflare)
![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare_D1_(SQLite)-F38020?style=flat-square&logo=sqlite)
![Cloudflare R2](https://img.shields.io/badge/Storage-Cloudflare_R2-F38020?style=flat-square&logo=cloudflare)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)

An edge-native retail operating system built for single-store footwear operations — uniting a real-time, zero-auth walk-in customer floor catalog with an 8-module Owner Admin ERP.

**17 D1 Tables** · **8 ERP Modules** · **Integer Paise Financials** · **Zero External Auth SaaS**

**[Live Customer Storefront ↗](https://vishal-footwear.pages.dev)** · [Product Preview](#product-preview) · [Why Vishal Footwear](#why-vishal-footwear) · [Architecture](#system-architecture) · [Modules](#core-modules) · [Quick Start](#local-quick-start)

</div>

> **Live Access:** Explore the public floor catalog at **[vishal-footwear.pages.dev](https://vishal-footwear.pages.dev)** *(zero login required; the Owner Admin Portal at `/admin/login` is intentionally unlinked and protected by `HttpOnly` JWT cookies)*.

---

## Product Preview

### Customer Storefront — Live Floor Catalog (Desktop & Mobile)

![Vishal Footwear Customer Portal — Live Floor Catalog across desktop and mobile](./docs/images/customer-portal-preview.jpg)

> Zero-authentication walk-in floor catalog featuring live size-availability pills, dynamic discount badges, and bidirectional faceted filtering across desktop counter displays and mobile devices.

### Owner Admin Portal — 8-Module Retail ERP (Desktop & Mobile)

![Vishal Footwear Admin Portal — Retail ERP dashboard across desktop and mobile](./docs/images/admin-portal-preview.jpg)

> Owner-only operations workspace unifying Inventory, POS Billing, Returns & Exchanges, Sales Tracking, Employees, Attendance, Commissions, and Monthly Payroll with full mobile navigation.

---

## Why Vishal Footwear

Single-store footwear retail involves domain rules that generic e-commerce tools and spreadsheets handle poorly:

| Retail Challenge | How Vishal Footwear Solves It |
| :--- | :--- |
| **Constant stockroom size checks** | Walk-in shoppers check real-time availability by `IND`/`UK`/`EU`/`US` size on their phone—seeing active vs. sold-out pills without exposing exact inventory counts or cost prices. |
| **Rounding drift on split bills & returns** | Every amount is stored in integer **paise** (`1 INR = 100 paise`) with atomic Cloudflare D1 `db.batch()` writes across `CASH`, `UPI`, `CARD`, and `MIXED` splits, proportional refunds, and stock updates. |
| **Commission disputes on exchanges & exits** | Salesperson commission `%` is snapshotted at sale time, settled daily separate from monthly salary, and guards deactivated staff against retroactive clawbacks. |
| **Error-prone monthly payroll & advances** | Exact calendar-day proration (`28`/`29`/`30`/`31` days), a strict missing-attendance gate, one-click weekly-off deductions, optional leave encashment, and salary advance reconciliation. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Client Layer (Desktop & Mobile)"]
        C1["Walk-In Customers\n(Public Catalog /)"]
        C2["Store Owner\n(Admin ERP /admin/*)"]
    end

    subgraph Pages["Cloudflare Pages — React 19 SPA"]
        UI["React 19 + TypeScript + Vite 8\nTailwind CSS v4 + TanStack Query\nReact Router v7"]
    end

    subgraph Worker["Cloudflare Workers — Hono Edge API (/api/v1)"]
        API["CORS & Security Headers\nD1 IP Rate Limiter + HttpOnly JWT Auth\nZod Validation + Service/Repository Layer"]
    end

    subgraph Storage["Cloudflare Edge Persistence"]
        D1[("Cloudflare D1 (SQLite)\n17 Normalized Tables\nAtomic db.batch()")]
        R2[("Cloudflare R2 Bucket\nFootwear Photos\nImmutable Edge Cache")]
    end

    C1 --> UI
    C2 --> UI
    UI -- "HTTPS REST + HttpOnly Cookie" --> API
    API -- "Parameterized SQL" --> D1
    API -- "Put / Stream Proxy" --> R2
```

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript (Strict), Vite 8, Tailwind CSS v4, React Router v7, TanStack Query, Lucide Icons |
| **Edge API** | Cloudflare Workers, Hono v4, Zod, Web Crypto API (HS256 JWT & PBKDF2-SHA256) |
| **Data & Media** | Cloudflare D1 (SQLite — [17 tables, 24 indexes](./backend/schema.sql)), Cloudflare R2 |
| **Shared Types** | End-to-end TypeScript contracts in [`shared/types.ts`](./shared/types.ts) |

### Engineering Highlights

- **XSS-Resistant Auth & Rate Limiting:** HS256 JWTs live strictly in `HttpOnly` cookies (never `localStorage`), paired with `PBKDF2-SHA256` password hashing (`100k` iterations, constant-time compare) and D1-backed IP rate limiting.
- **Financial Precision & Atomicity:** All money values persist as integer paise (`1 INR = 100 paise`), and multi-table mutations (POS sales, invoice edits, returns, payroll finalization) run atomically via D1 `db.batch()`.
- **Immutable Audit Snapshots:** Per-month compensation history and per-invoice commission snapshots guarantee salary raises or rate edits never corrupt historical payouts.
- **Zero-Leak Public Storefront & Edge Media:** Public queries strip cost prices and exact stock quantities (exposing boolean availability only), while private R2 photos stream with `immutable` 1-year edge caching.

---

## Core Modules

### Public Customer Floor Catalog (`/`)
- **Zero-Auth Mobile & Counter Browsing:** Live in-store catalog with bidirectional filtering (Gender, Brand, Category, Sub-Category, Sizing System, Size) and sorting.
- **Smart Retail Visibility:** `Unisex` styles surface under Men & Women, empty filter options auto-hide, discounted items show live `% OFF` badges, and sizes show in-stock vs. crossed-out pills.

### Owner Admin Portal (`/admin/*`)

#### Storefront Operations
| Module | Highlights |
| :--- | :--- |
| **Inventory** | Composite `(article_code, color)` SKUs, multi-system size matrices (`IND`/`UK`/`EU`/`US`/`CUSTOM`), R2 image uploads, and safe category reassignment before deletion. |
| **POS Billing** | Live visual article search, salesperson commission attribution, flat `₹`/`%` discounts, `CASH`/`UPI`/`CARD`/`MIXED` splits, and post-sale invoice editing with automatic stock & commission reconciliation. |
| **Returns & Exchanges** | Invoice-linked (exact proportional discounted price) and manual walk-in modes; atomically restocks returns, deducts replacements, and settles `REFUND`/`COLLECT`/`EVEN` balances. |
| **Sales Tracking** | Unified `SALE`/`RETURN`/`EXCHANGE` ledger across custom date ranges, shop expense logging, and live **Net Cash in Hand** & **Net UPI Balance** drawer reconciliation. |

#### Team & Finance
| Module | Highlights |
| :--- | :--- |
| **Employees** | Sequential employee codes (`EMP-001`…), compensation history audit trail, and guarded deactivation with final prorated salary & commission settlement. |
| **Attendance** | Daily attendance tracking (`Present`, `Half Day`, `Absent` with reason) plus one-click bulk **Shop Weekly Off** leave deduction across active staff. |
| **Commissions** | Daily per-employee commission rollups kept separate from monthly salary, reconciling sale earnings and return adjustments with `CASH`/`UPI`/`MIXED` payouts. |
| **Payroll** | Exact calendar-day proration ([`payrollMath.ts`](./frontend/src/utils/payrollMath.ts)), mandatory attendance completion gate, leave encashment, salary advance deductions, and full payout history. |

---

## Local Quick Start

```bash
# 1. Install dependencies (Node.js 18+)
npm install

# 2. Create local env files from templates
cp .env.example .env
cp backend/.dev.vars.example backend/.dev.vars

# 3. Terminal 1 — Initialize local Cloudflare D1 & start Edge API (:8787)
cd backend
npx wrangler d1 execute solecraft-retail-db --local --file=./schema.sql
npx wrangler dev --ip 0.0.0.0

# 4. Terminal 2 — Bootstrap owner account (one-time) & start React SPA (:3000)
API_URL="http://127.0.0.1:8787/api/v1" node backend/scripts/setup-owner.mjs
npm run dev
```

---

## Author & Links

Built by **[Maniesh Gupta](https://github.com/manieshgupta)** · Powered by Cloudflare Workers, D1, R2 & Pages

- **Live App:** [https://vishal-footwear.pages.dev/](https://vishal-footwear.pages.dev/)
- **GitHub:** [https://github.com/manieshgupta](https://github.com/manieshgupta)
- **Repository:** [https://github.com/manieshgupta/Vishal-Footwear](https://github.com/manieshgupta/Vishal-Footwear)
- **LinkedIn:** [https://linkedin.com/in/manieshgupta](https://linkedin.com/in/manieshgupta)
- **Portfolio:** [https://manieshgupta.netlify.app/](https://manieshgupta.netlify.app/)
- **Email:** [manieshgupta333@gmail.com](mailto:manieshgupta333@gmail.com)

---

## License

MIT

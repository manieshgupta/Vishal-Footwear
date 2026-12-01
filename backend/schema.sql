-- =============================================================================
-- SoleCraft Retail — Cloudflare D1 (SQLite) Database Schema
-- =============================================================================
-- Conventions:
--   - All table and column names use snake_case.
--   - All primary keys use UUID TEXT strings generated server-side.
--   - All monetary values are stored as INTEGER minor units (paise) to avoid
--     floating-point precision errors.
--   - All dates use ISO-8601 strings:
--       * Business dates: 'YYYY-MM-DD'
--       * Business months: 'YYYY-MM'
--       * Timestamps: UTC 'YYYY-MM-DDTHH:MM:SS.sssZ'
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. OWNER / ADMIN AUTHENTICATION & BRUTE-FORCE RATE LIMITING
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, -- PBKDF2-SHA256 format: pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>
  full_name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  rate_key TEXT PRIMARY KEY, -- e.g. 'ip:<client_ip>' or 'user:<username>'
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_start TEXT NOT NULL,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- -----------------------------------------------------------------------------
-- 2. FOOTWEAR INVENTORY & DYNAMIC SIZING
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS footwear_articles (
  id TEXT PRIMARY KEY,
  article_code TEXT NOT NULL UNIQUE, -- SKU / Article Number (e.g., SC-OXF-104)
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,            -- Sneakers, Formal, Loafers, Sandals, Boots, Sports, Ethnic, Casual
  gender TEXT NOT NULL DEFAULT 'UNISEX' CHECK (gender IN ('MEN', 'WOMEN', 'KIDS', 'UNISEX')),
  color TEXT NOT NULL,
  material TEXT,
  description TEXT,
  mrp_paise INTEGER NOT NULL CHECK (mrp_paise >= 0),
  selling_price_paise INTEGER NOT NULL CHECK (selling_price_paise >= 0),
  cost_price_paise INTEGER CHECK (cost_price_paise IS NULL OR cost_price_paise >= 0), -- Admin-only; never exposed publicly
  size_system TEXT NOT NULL DEFAULT 'IND' CHECK (size_system IN ('IND', 'UK', 'EU', 'US', 'CUSTOM')),
  image_key TEXT,                    -- R2 object key (e.g., footwear/<uuid>.webp)
  image_url TEXT,                    -- Public/proxied URL
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS footwear_sizes (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES footwear_articles(id) ON DELETE CASCADE,
  size_value TEXT NOT NULL,          -- Canonical size value, e.g., '6', '7', '8', '42', 'XL'
  display_label TEXT NOT NULL,       -- Display label, e.g., 'IND 6', 'UK 8', 'EU 42', 'Custom XL'
  size_label TEXT NOT NULL,          -- Normalized display label alias for indexing/uniqueness
  sort_order INTEGER NOT NULL DEFAULT 0,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (article_id, size_value)
);

-- -----------------------------------------------------------------------------
-- 3. EMPLOYEES & IMMUTABLE COMPENSATION HISTORY SNAPSHOTS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  employee_code TEXT NOT NULL UNIQUE, -- e.g., EMP-001
  full_name TEXT NOT NULL,
  phone TEXT,
  role_title TEXT NOT NULL DEFAULT 'Sales Associate',
  joining_date TEXT NOT NULL,         -- 'YYYY-MM-DD'
  exit_date TEXT,                     -- 'YYYY-MM-DD' (nullable)
  current_base_salary_paise INTEGER NOT NULL CHECK (current_base_salary_paise >= 0),
  current_monthly_paid_leaves REAL NOT NULL DEFAULT 4.0 CHECK (current_monthly_paid_leaves >= 0),
  current_commission_pct REAL NOT NULL DEFAULT 0.0 CHECK (current_commission_pct >= 0 AND current_commission_pct <= 100),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Every employee creation and salary/leave/commission edit writes a snapshot row
-- so historical payrolls and past invoices NEVER recalculate retroactively.
CREATE TABLE IF NOT EXISTS employee_compensation_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  effective_month TEXT NOT NULL,      -- 'YYYY-MM' (e.g., '2026-11')
  effective_from TEXT NOT NULL,       -- 'YYYY-MM-DD'
  base_salary_paise INTEGER NOT NULL CHECK (base_salary_paise >= 0),
  monthly_paid_leaves REAL NOT NULL CHECK (monthly_paid_leaves >= 0),
  commission_pct REAL NOT NULL CHECK (commission_pct >= 0 AND commission_pct <= 100),
  change_reason TEXT,
  created_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (employee_id, effective_month)
);

-- -----------------------------------------------------------------------------
-- 4. DAILY ATTENDANCE & ONE-CLICK SHOP WEEKLY OFF
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS shop_weekly_offs (
  id TEXT PRIMARY KEY,
  off_date TEXT NOT NULL UNIQUE,      -- 'YYYY-MM-DD'
  note TEXT NOT NULL DEFAULT 'Shop Weekly Off',
  affected_employees_count INTEGER NOT NULL DEFAULT 0 CHECK (affected_employees_count >= 0),
  marked_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,      -- 'YYYY-MM-DD'
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'HALF_DAY', 'WEEKLY_OFF')),
  leave_deducted REAL NOT NULL DEFAULT 0.0 CHECK (leave_deducted IN (0.0, 0.5, 1.0)),
  reason TEXT,                        -- Required at application layer when status = 'ABSENT'
  is_shop_weekly_off INTEGER NOT NULL DEFAULT 0 CHECK (is_shop_weekly_off IN (0, 1)),
  marked_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (employee_id, attendance_date)
);

-- -----------------------------------------------------------------------------
-- 5. INVOICING (SALES & RETURNS) & DAILY COMMISSION LEDGER
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE, -- e.g., INV-202611-0001 or RET-202611-0001
  invoice_type TEXT NOT NULL DEFAULT 'SALE' CHECK (invoice_type IN ('SALE', 'RETURN')),
  original_invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL, -- Set when invoice_type = 'RETURN'
  invoice_date TEXT NOT NULL,          -- 'YYYY-MM-DD' (shop business date)
  customer_name TEXT,
  customer_phone TEXT,
  salesperson_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  commission_pct_snapshot REAL NOT NULL CHECK (commission_pct_snapshot >= 0 AND commission_pct_snapshot <= 100),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  commission_amount_paise INTEGER NOT NULL, -- Signed: positive for SALE, negative for RETURN
  payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'UPI', 'CARD', 'MIXED')),
  notes TEXT,
  created_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES footwear_articles(id) ON DELETE RESTRICT,
  size_id TEXT NOT NULL REFERENCES footwear_sizes(id) ON DELETE RESTRICT,
  article_code_snapshot TEXT NOT NULL,
  article_name_snapshot TEXT NOT NULL,
  size_label_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  line_discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (line_discount_paise >= 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Daily commission ledger kept strictly separate from monthly salary.
-- RETURN invoices insert a negative RETURN_ADJUSTMENT entry on the return business date.
CREATE TABLE IF NOT EXISTS commission_ledger (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  invoice_id TEXT NOT NULL UNIQUE REFERENCES invoices(id) ON DELETE CASCADE,
  business_date TEXT NOT NULL,         -- 'YYYY-MM-DD'
  entry_type TEXT NOT NULL CHECK (entry_type IN ('SALE_COMMISSION', 'RETURN_ADJUSTMENT')),
  sale_amount_paise INTEGER NOT NULL,  -- Signed: + for SALE, - for RETURN
  commission_pct_snapshot REAL NOT NULL CHECK (commission_pct_snapshot >= 0 AND commission_pct_snapshot <= 100),
  commission_amount_paise INTEGER NOT NULL, -- Signed: + for SALE_COMMISSION, - for RETURN_ADJUSTMENT
  payout_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payout_status IN ('PENDING', 'PAID')),
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Daily per-employee commission settlement summary (upserted on every SALE or RETURN)
CREATE TABLE IF NOT EXISTS daily_commission_payouts (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  payout_date TEXT NOT NULL,           -- 'YYYY-MM-DD'
  sales_count INTEGER NOT NULL DEFAULT 0 CHECK (sales_count >= 0),
  returns_count INTEGER NOT NULL DEFAULT 0 CHECK (returns_count >= 0),
  gross_sales_paise INTEGER NOT NULL DEFAULT 0,
  returns_paise INTEGER NOT NULL DEFAULT 0,
  net_sales_paise INTEGER NOT NULL DEFAULT 0,
  commission_earned_paise INTEGER NOT NULL DEFAULT 0, -- Signed net commission for the day
  payout_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payout_status IN ('PENDING', 'PAID')),
  paid_at TEXT,
  paid_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (employee_id, payout_date)
);

-- -----------------------------------------------------------------------------
-- 6. MONTHLY PAYROLL SETTLEMENTS (IMMUTABLE ONCE FINALIZED / PAID)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS payroll_records (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  payroll_month TEXT NOT NULL,         -- 'YYYY-MM'
  calendar_days_in_month INTEGER NOT NULL CHECK (calendar_days_in_month IN (28, 29, 30, 31)),
  eligible_days INTEGER NOT NULL CHECK (eligible_days >= 0 AND eligible_days <= 31),
  allowed_paid_leaves REAL NOT NULL CHECK (allowed_paid_leaves >= 0),
  leaves_taken REAL NOT NULL CHECK (leaves_taken >= 0),
  unpaid_leaves REAL NOT NULL CHECK (unpaid_leaves >= 0),
  unused_paid_leaves REAL NOT NULL CHECK (unused_paid_leaves >= 0),
  base_salary_snapshot_paise INTEGER NOT NULL CHECK (base_salary_snapshot_paise >= 0),
  base_salary_payable_paise INTEGER NOT NULL CHECK (base_salary_payable_paise >= 0),
  encash_unused_leaves INTEGER NOT NULL DEFAULT 0 CHECK (encash_unused_leaves IN (0, 1)),
  leave_encashment_paise INTEGER NOT NULL DEFAULT 0 CHECK (leave_encashment_paise >= 0),
  commission_earned_paise INTEGER NOT NULL DEFAULT 0, -- Informational cumulative commission for the month
  cumulative_total_paise INTEGER NOT NULL,            -- base_salary_payable + leave_encashment + commission_earned
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FINALIZED', 'PAID')),
  finalized_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  finalized_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (employee_id, payroll_month)
);

-- -----------------------------------------------------------------------------
-- 7. PERFORMANCE INDEXES
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_footwear_articles_active_filters
  ON footwear_articles (is_active, category, gender, brand);

CREATE INDEX IF NOT EXISTS idx_footwear_sizes_article_sort
  ON footwear_sizes (article_id, sort_order, stock_qty);

CREATE INDEX IF NOT EXISTS idx_employees_active_joining
  ON employees (is_active, joining_date);

CREATE INDEX IF NOT EXISTS idx_comp_history_emp_month
  ON employee_compensation_history (employee_id, effective_month DESC, effective_from DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_date_emp
  ON attendance_records (attendance_date, employee_id);

CREATE INDEX IF NOT EXISTS idx_attendance_emp_date
  ON attendance_records (employee_id, attendance_date);

CREATE INDEX IF NOT EXISTS idx_invoices_date_type
  ON invoices (invoice_date DESC, invoice_type);

CREATE INDEX IF NOT EXISTS idx_invoices_salesperson_date
  ON invoices (salesperson_id, invoice_date DESC);

CREATE INDEX IF NOT EXISTS idx_invoices_original
  ON invoices (original_invoice_id);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice
  ON invoice_items (invoice_id);

CREATE INDEX IF NOT EXISTS idx_invoice_items_article
  ON invoice_items (article_id, size_id);

CREATE INDEX IF NOT EXISTS idx_commission_ledger_emp_date
  ON commission_ledger (employee_id, business_date DESC);

CREATE INDEX IF NOT EXISTS idx_commission_ledger_date_status
  ON commission_ledger (business_date DESC, payout_status);

CREATE INDEX IF NOT EXISTS idx_daily_comm_payouts_date_emp
  ON daily_commission_payouts (payout_date DESC, employee_id, payout_status);

CREATE INDEX IF NOT EXISTS idx_payroll_records_month_status
  ON payroll_records (payroll_month, status);

/**
 * Shared TypeScript types, domain constants, and API contracts for SoleCraft Retail.
 * Used across both the Hono/Cloudflare Workers backend and the React/Vite frontend.
 *
 * Monetary values use integer minor units (`_paise`) to prevent floating-point
 * rounding discrepancies (100 paise = 1 INR).
 */

// =============================================================================
// 1. DOMAIN ENUMS & UNION TYPES
// =============================================================================

export type SizeSystem = 'IND' | 'UK' | 'EU' | 'US' | 'CUSTOM';

export type SizePresetKey =
  | 'IND_6_10'
  | 'IND_6_12'
  | 'UK_6_10'
  | 'UK_6_12'
  | 'CUSTOM';

export type GenderCategory = 'MEN' | 'WOMEN' | 'KIDS' | 'UNISEX';

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'WEEKLY_OFF';

export type InvoiceType = 'SALE' | 'RETURN';

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'MIXED';

export type CommissionEntryType = 'SALE_COMMISSION' | 'RETURN_ADJUSTMENT';

export type CommissionPayoutStatus = 'PENDING' | 'PAID';

export type CommissionRangePreset = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

export type PayrollStatus = 'DRAFT' | 'FINALIZED' | 'PAID';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INSUFFICIENT_STOCK'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INTERNAL_ERROR';

// =============================================================================
// 2. SIZE PRESETS & UPLOAD CONSTANTS
// =============================================================================

export interface SizePresetDefinition {
  key: SizePresetKey;
  label: string;
  sizeSystem: SizeSystem;
  sizes: readonly string[];
}

export const SIZE_PRESETS: Record<Exclude<SizePresetKey, 'CUSTOM'>, SizePresetDefinition> = {
  IND_6_10: {
    key: 'IND_6_10',
    label: 'IND 6-10',
    sizeSystem: 'IND',
    sizes: ['6', '7', '8', '9', '10'],
  },
  IND_6_12: {
    key: 'IND_6_12',
    label: 'IND 6-12',
    sizeSystem: 'IND',
    sizes: ['6', '7', '8', '9', '10', '11', '12'],
  },
  UK_6_10: {
    key: 'UK_6_10',
    label: 'UK 6-10',
    sizeSystem: 'UK',
    sizes: ['6', '7', '8', '9', '10'],
  },
  UK_6_12: {
    key: 'UK_6_12',
    label: 'UK 6-12',
    sizeSystem: 'UK',
    sizes: ['6', '7', '8', '9', '10', '11', '12'],
  },
} as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

// =============================================================================
// 3. AUTHENTICATION & ADMIN USER TYPES
// =============================================================================

export interface AdminUser {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: AdminUser | null;
}

// =============================================================================
// 4. INVENTORY & PUBLIC CATALOG TYPES
// =============================================================================

/** Publicly exposed size stock (customers can view real-time availability only). */
export interface PublicCatalogSize {
  id: string;
  sizeValue: string;
  displayLabel: string;
  sizeLabel: string;
  sortOrder: number;
  stockQty: number;
  inStock: boolean;
}

/** Publicly exposed footwear article (strictly excludes cost price and internal fields). */
export interface PublicCatalogArticle {
  id: string;
  articleCode: string;
  name: string;
  brand: string;
  category: string;
  gender: GenderCategory;
  color: string;
  material: string | null;
  description: string | null;
  mrpPaise: number;
  sellingPricePaise: number;
  sizeSystem: SizeSystem;
  imageUrl: string | null;
  totalStockQty: number;
  sizes: PublicCatalogSize[];
  updatedAt: string;
}

export interface CatalogFacets {
  categories: string[];
  brands: string[];
  sizeSystems: SizeSystem[];
  sizeValues: string[];
}

export interface PublicCatalogResponse {
  items: PublicCatalogArticle[];
  facets: CatalogFacets;
  total: number;
}

export interface CatalogFilterParams {
  search?: string;
  category?: string;
  brand?: string;
  gender?: GenderCategory;
  sizeSystem?: SizeSystem;
  sizeValue?: string;
  sizeLabel?: string;
  inStockOnly?: boolean;
  minPricePaise?: number;
  maxPricePaise?: number;
  page?: number;
  pageSize?: number;
}

export interface AdminFootwearSize extends PublicCatalogSize {
  articleId: string;
  updatedAt: string;
}

export interface AdminFootwearArticle extends Omit<PublicCatalogArticle, 'sizes'> {
  costPricePaise: number | null;
  imageKey: string | null;
  isActive: boolean;
  sizes: AdminFootwearSize[];
  createdAt: string;
}

export interface SizeStockInput {
  sizeValue: string;
  displayLabel: string;
  sortOrder: number;
  stockQty: number;
}

export interface CreateArticleInput {
  articleCode: string;
  name: string;
  brand: string;
  category: string;
  gender: GenderCategory;
  color: string;
  material?: string | null;
  description?: string | null;
  mrpPaise: number;
  sellingPricePaise: number;
  costPricePaise?: number | null;
  sizeSystem: SizeSystem;
  imageKey?: string | null;
  imageUrl?: string | null;
  sizes: SizeStockInput[];
  isActive?: boolean;
}

export interface UpdateArticleInput extends Partial<CreateArticleInput> {
  imageKey?: string | null;
  imageUrl?: string | null;
}

export interface ImageUploadResponse {
  imageKey: string;
  imageUrl: string;
  contentType: AllowedImageMimeType;
  sizeBytes: number;
}

// =============================================================================
// 5. EMPLOYEES & HISTORICAL COMPENSATION SNAPSHOTS
// =============================================================================

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  phone: string | null;
  roleTitle: string;
  joiningDate: string; // 'YYYY-MM-DD'
  exitDate: string | null; // 'YYYY-MM-DD'
  currentBaseSalaryPaise: number;
  currentMonthlyPaidLeaves: number;
  currentCommissionPct: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeCompensationSnapshot {
  id: string;
  employeeId: string;
  effectiveMonth: string; // 'YYYY-MM'
  effectiveFrom: string; // 'YYYY-MM-DD'
  baseSalaryPaise: number;
  monthlyPaidLeaves: number;
  commissionPct: number;
  changeReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface CreateEmployeeInput {
  employeeCode: string;
  fullName: string;
  phone?: string | null;
  roleTitle?: string;
  joiningDate: string; // 'YYYY-MM-DD'
  baseSalaryPaise: number;
  monthlyPaidLeaves: number;
  commissionPct: number;
}

export interface UpdateEmployeeInput {
  fullName?: string;
  phone?: string | null;
  roleTitle?: string;
  exitDate?: string | null;
  isActive?: boolean;
  baseSalaryPaise?: number;
  monthlyPaidLeaves?: number;
  commissionPct?: number;
  effectiveMonth?: string; // 'YYYY-MM' for compensation snapshot
  effectiveFrom?: string; // 'YYYY-MM-DD'
  changeReason?: string | null;
}

// =============================================================================
// 6. ATTENDANCE & SHOP WEEKLY OFF
// =============================================================================

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  attendanceDate: string; // 'YYYY-MM-DD'
  status: AttendanceStatus;
  leaveDeducted: 0 | 0.5 | 1;
  reason: string | null;
  isShopWeeklyOff: boolean;
  markedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarkAttendanceInput {
  employeeId: string;
  attendanceDate: string; // 'YYYY-MM-DD'
  status: Exclude<AttendanceStatus, 'WEEKLY_OFF'>;
  reason?: string | null; // Required when status === 'ABSENT'
}

export interface BulkAttendanceInput {
  attendanceDate: string; // 'YYYY-MM-DD'
  entries: Array<{
    employeeId: string;
    status: Exclude<AttendanceStatus, 'WEEKLY_OFF'>;
    reason?: string | null;
  }>;
}

export interface MarkShopWeeklyOffInput {
  date: string; // 'YYYY-MM-DD'
  note?: string;
}

export interface ShopWeeklyOffSummary {
  id: string;
  offDate: string;
  note: string;
  affectedEmployeesCount: number;
  markedBy: string | null;
  createdAt: string;
}

export interface AttendanceSheetEntry {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  roleTitle: string;
  joiningDate: string;
  record: AttendanceRecord | null;
}

export interface AttendanceSheetResponse {
  date: string;
  weeklyOff: ShopWeeklyOffSummary | null;
  entries: AttendanceSheetEntry[];
}

export interface MarkShopWeeklyOffResult {
  weeklyOff: ShopWeeklyOffSummary;
  markedCount: number;
  skippedCount: number;
}

// =============================================================================
// 7. INVOICING (SALES & RETURNS) & DAILY COMMISSION LEDGER
// =============================================================================

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  articleId: string;
  sizeId: string;
  articleCodeSnapshot: string;
  articleNameSnapshot: string;
  sizeLabelSnapshot: string;
  quantity: number;
  unitPricePaise: number;
  lineDiscountPaise: number;
  lineTotalPaise: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  originalInvoiceId: string | null;
  invoiceDate: string; // 'YYYY-MM-DD'
  customerName: string | null;
  customerPhone: string | null;
  salespersonId: string;
  salespersonName?: string;
  commissionPctSnapshot: number;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  commissionAmountPaise: number; // Positive for SALE, negative for RETURN
  paymentMethod: PaymentMethod;
  notes: string | null;
  items: InvoiceItem[];
  createdBy: string | null;
  createdAt: string;
}

export interface InvoiceLineInput {
  articleId: string;
  sizeId: string;
  quantity: number;
  unitPricePaise?: number;
  lineDiscountPaise?: number;
}

export interface CreateSaleInvoiceInput {
  invoiceDate: string; // 'YYYY-MM-DD'
  salespersonId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  discountPaise?: number;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  items: InvoiceLineInput[];
}

export interface CreateReturnInvoiceInput {
  invoiceDate: string; // 'YYYY-MM-DD'
  salespersonId?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  items: Array<{
    articleId: string;
    sizeId: string;
    quantity: number;
  }>;
}

export interface DailyCommissionPayout {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  payoutDate: string; // 'YYYY-MM-DD'
  salesCount: number;
  returnsCount: number;
  grossSalesPaise: number;
  returnsPaise: number;
  netSalesPaise: number;
  commissionEarnedPaise: number;
  payoutStatus: CommissionPayoutStatus;
  paidAt: string | null;
}

export interface MarkCommissionPayoutInput {
  employeeId: string;
  startDate: string; // 'YYYY-MM-DD'
  endDate: string; // 'YYYY-MM-DD'
  payoutDate?: string; // Optional specific day
}

export interface CommissionLedgerEntry {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  invoiceId: string;
  invoiceNumber?: string;
  businessDate: string; // 'YYYY-MM-DD'
  entryType: CommissionEntryType;
  saleAmountPaise: number; // Signed (+ sale, - return)
  commissionPctSnapshot: number;
  commissionAmountPaise: number; // Signed (+ sale commission, - return adjustment)
  payoutStatus: CommissionPayoutStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface EmployeeCommissionSummary {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  salesCount: number;
  returnsCount: number;
  grossSalesPaise: number;
  returnsTotalPaise: number;
  netSalesPaise: number;
  commissionEarnedPaise: number;
  commissionPaidPaise: number;
  commissionPendingPaise: number;
}

export interface CommissionReportResponse {
  rangePreset: CommissionRangePreset;
  startDate: string;
  endDate: string;
  totals: {
    netSalesPaise: number;
    totalCommissionPaise: number;
    paidCommissionPaise: number;
    pendingCommissionPaise: number;
  };
  byEmployee: EmployeeCommissionSummary[];
  dailyPayouts: DailyCommissionPayout[];
  entries: CommissionLedgerEntry[];
}

// =============================================================================
// 8. DYNAMIC MONTHLY PAYROLL
// =============================================================================

export interface PayrollLineItem {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  joiningDate: string;
  exitDate: string | null;
  payrollMonth: string; // 'YYYY-MM'
  calendarDaysInMonth: number; // 28 | 29 | 30 | 31
  eligibleDays: number;
  baseSalarySnapshotPaise: number;
  perDayRatePaise: number;
  proratedBaseEligiblePaise: number;
  allowedPaidLeaves: number; // Prorated & rounded to nearest 0.5 for mid-month joiners
  leavesTaken: number;
  unpaidLeaves: number;
  unusedPaidLeaves: number;
  excessLeaveDeductionPaise: number;
  baseSalaryPayablePaise: number; // Net Base Salary Payable (excl. commission & encashment)
  encashUnusedLeaves: boolean;
  optionalLeaveEncashmentPaise: number; // Calculated separately for owner decision
  leaveEncashmentPaise: number; // 0 unless owner opts to pay encashment
  commissionEarnedPaise: number; // Tracked separately (monthly net commission sum)
  commissionPaidPaise: number;
  commissionPendingPaise: number;
  cumulativeEarnedPaise: number; // baseSalaryPayablePaise + commissionEarnedPaise
  cumulativeTotalPaise: number; // cumulativeEarnedPaise + leaveEncashmentPaise
  status: PayrollStatus;
  finalizedAt: string | null;
  paidAt: string | null;
}

export interface MonthlyPayrollReport {
  payrollMonth: string; // 'YYYY-MM'
  calendarDaysInMonth: number;
  summary: {
    totalBaseSalaryPayablePaise: number;
    totalOptionalEncashmentPaise: number;
    totalLeaveEncashmentPaise: number;
    totalCommissionEarnedPaise: number;
    totalCumulativeEarnedPaise: number;
    totalCumulativePayablePaise: number;
  };
  employees: PayrollLineItem[];
}

export interface FinalizePayrollInput {
  payrollMonth: string; // 'YYYY-MM'
  encashEmployeeIds?: string[]; // Employees opting to encash unused paid leaves
  markAsPaid?: boolean;
}

// =============================================================================
// 9. STANDARDIZED VERSIONED API RESPONSE ENVELOPES
// =============================================================================

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    timestamp: string;
    requestId?: string;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ApiErrorCode;
    message: string;
    details?: Record<string, string[]>;
  };
}

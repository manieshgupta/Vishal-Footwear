import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { PayrollLineItem, PayrollStatus } from '../../../shared/types';

export interface PayrollEmployeeInputRow {
  id: string;
  employee_code: string;
  full_name: string;
  joining_date: string;
  exit_date: string | null;
  current_base_salary_paise: number;
  current_monthly_paid_leaves: number;
  is_active: number;
}

export interface SnapshotRateRow {
  employee_id: string;
  base_salary_paise: number;
  monthly_paid_leaves: number;
}

export interface MonthlyCommissionTotals {
  earnedPaise: number;
  paidPaise: number;
  pendingPaise: number;
}

export interface ExistingPayrollRecordRow {
  id: string;
  employee_id: string;
  payroll_month: string;
  encash_unused_leaves: number;
  leave_encashment_paise: number;
  status: PayrollStatus;
  finalized_at: string | null;
  paid_at: string | null;
}

/**
 * Data-access repository for monthly payroll aggregation and settlement records.
 * Uses strictly parameterized D1 `.bind()` statements.
 */
export class PayrollRepository {
  constructor(private readonly db: D1Database) {}

  /**
   * Lists all employees who were employed at any point during `[monthStart, monthEnd]`.
   */
  async listEligibleEmployeesForMonth(
    monthStart: string,
    monthEnd: string,
  ): Promise<PayrollEmployeeInputRow[]> {
    const res = await this.db
      .prepare(
        `SELECT id, employee_code, full_name, joining_date, exit_date,
                current_base_salary_paise, current_monthly_paid_leaves, is_active
         FROM employees
         WHERE joining_date <= ?
           AND (exit_date IS NULL OR exit_date >= ?)
         ORDER BY full_name ASC`,
      )
      .bind(monthEnd, monthStart)
      .all<PayrollEmployeeInputRow>();

    return res.results ?? [];
  }

  /**
   * Resolves the effective historical compensation rate for each employee as of `payrollMonth`
   * (`effective_month <= payrollMonth` ordered by `effective_month DESC LIMIT 1`).
   */
  async getHistoricalRatesForMonth(
    employeeIds: string[],
    payrollMonth: string,
  ): Promise<Map<string, SnapshotRateRow>> {
    const map = new Map<string, SnapshotRateRow>();
    if (employeeIds.length === 0) return map;

    const results = await Promise.all(
      employeeIds.map((empId) =>
        this.db
          .prepare(
            `SELECT employee_id, base_salary_paise, monthly_paid_leaves
             FROM employee_compensation_history
             WHERE employee_id = ? AND effective_month <= ?
             ORDER BY effective_month DESC, created_at DESC
             LIMIT 1`,
          )
          .bind(empId, payrollMonth)
          .first<SnapshotRateRow>(),
      ),
    );

    for (const row of results) {
      if (row) {
        map.set(row.employee_id, row);
      }
    }

    return map;
  }

  /**
   * Sums `leave_deducted` from `attendance_records` (including `ABSENT`, `HALF_DAY`, `WEEKLY_OFF`)
   * per employee for `[monthStart, monthEnd]`.
   */
  async getMonthlyLeavesTakenMap(
    monthStart: string,
    monthEnd: string,
  ): Promise<Map<string, number>> {
    const res = await this.db
      .prepare(
        `SELECT employee_id, COALESCE(SUM(leave_deducted), 0) AS total_leaves
         FROM attendance_records
         WHERE attendance_date >= ? AND attendance_date <= ?
         GROUP BY employee_id`,
      )
      .bind(monthStart, monthEnd)
      .all<{ employee_id: string; total_leaves: number }>();

    const map = new Map<string, number>();
    for (const row of res.results ?? []) {
      map.set(row.employee_id, Number(row.total_leaves ?? 0));
    }
    return map;
  }

  /**
   * Fetches monthly net commission earned (sales minus return adjustments) plus
   * paid vs pending status separately from `commission_ledger` / `invoices`.
   */
  async getMonthlyCommissionsMap(
    monthStart: string,
    monthEnd: string,
  ): Promise<Map<string, MonthlyCommissionTotals>> {
    const res = await this.db
      .prepare(
        `SELECT employee_id,
                COALESCE(SUM(commission_amount_paise), 0) AS earned_paise,
                COALESCE(SUM(CASE WHEN payout_status = 'PAID' THEN commission_amount_paise ELSE 0 END), 0) AS paid_paise,
                COALESCE(SUM(CASE WHEN payout_status != 'PAID' THEN commission_amount_paise ELSE 0 END), 0) AS pending_paise
         FROM commission_ledger
         WHERE business_date >= ? AND business_date <= ?
         GROUP BY employee_id`,
      )
      .bind(monthStart, monthEnd)
      .all<{
        employee_id: string;
        earned_paise: number;
        paid_paise: number;
        pending_paise: number;
      }>();

    const map = new Map<string, MonthlyCommissionTotals>();
    for (const row of res.results ?? []) {
      map.set(row.employee_id, {
        earnedPaise: Number(row.earned_paise ?? 0),
        paidPaise: Number(row.paid_paise ?? 0),
        pendingPaise: Number(row.pending_paise ?? 0),
      });
    }
    return map;
  }

  async getExistingPayrollRecordsMap(
    payrollMonth: string,
  ): Promise<Map<string, ExistingPayrollRecordRow>> {
    const res = await this.db
      .prepare(
        `SELECT id, employee_id, payroll_month, encash_unused_leaves,
                leave_encashment_paise, status, finalized_at, paid_at
         FROM payroll_records
         WHERE payroll_month = ?`,
      )
      .bind(payrollMonth)
      .all<ExistingPayrollRecordRow>();

    const map = new Map<string, ExistingPayrollRecordRow>();
    for (const row of res.results ?? []) {
      map.set(row.employee_id, row);
    }
    return map;
  }

  async upsertPayrollRecords(
    items: PayrollLineItem[],
    status: PayrollStatus,
    adminUserId: string | null,
  ): Promise<void> {
    if (items.length === 0) return;

    const nowIso = new Date().toISOString();
    const finalizedAt = status === 'FINALIZED' || status === 'PAID' ? nowIso : null;
    const paidAt = status === 'PAID' ? nowIso : null;

    const statements: D1PreparedStatement[] = items.map((item) =>
      this.db
        .prepare(
          `INSERT INTO payroll_records (
             id, employee_id, payroll_month, calendar_days_in_month,
             eligible_days, allowed_paid_leaves, leaves_taken, unpaid_leaves,
             unused_paid_leaves, base_salary_snapshot_paise, base_salary_payable_paise,
             encash_unused_leaves, leave_encashment_paise, commission_earned_paise,
             cumulative_total_paise, status, finalized_by, finalized_at, paid_at,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(employee_id, payroll_month) DO UPDATE SET
             calendar_days_in_month = excluded.calendar_days_in_month,
             eligible_days = excluded.eligible_days,
             allowed_paid_leaves = excluded.allowed_paid_leaves,
             leaves_taken = excluded.leaves_taken,
             unpaid_leaves = excluded.unpaid_leaves,
             unused_paid_leaves = excluded.unused_paid_leaves,
             base_salary_snapshot_paise = excluded.base_salary_snapshot_paise,
             base_salary_payable_paise = excluded.base_salary_payable_paise,
             encash_unused_leaves = excluded.encash_unused_leaves,
             leave_encashment_paise = excluded.leave_encashment_paise,
             commission_earned_paise = excluded.commission_earned_paise,
             cumulative_total_paise = excluded.cumulative_total_paise,
             status = excluded.status,
             finalized_by = excluded.finalized_by,
             finalized_at = COALESCE(payroll_records.finalized_at, excluded.finalized_at),
             paid_at = COALESCE(excluded.paid_at, payroll_records.paid_at),
             updated_at = excluded.updated_at`,
        )
        .bind(
          crypto.randomUUID(),
          item.employeeId,
          item.payrollMonth,
          item.calendarDaysInMonth,
          item.eligibleDays,
          item.allowedPaidLeaves,
          item.leavesTaken,
          item.unpaidLeaves,
          item.unusedPaidLeaves,
          item.baseSalarySnapshotPaise,
          item.baseSalaryPayablePaise,
          item.encashUnusedLeaves ? 1 : 0,
          item.leaveEncashmentPaise,
          item.commissionEarnedPaise,
          item.cumulativeTotalPaise,
          status,
          adminUserId,
          finalizedAt,
          paidAt,
          nowIso,
          nowIso,
        ),
    );

    await this.db.batch(statements);
  }
}

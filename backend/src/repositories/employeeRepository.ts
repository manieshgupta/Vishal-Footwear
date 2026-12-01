import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type {
  AttendanceRecord,
  AttendanceSheetEntry,
  AttendanceStatus,
  Employee,
  EmployeeCompensationSnapshot,
  ShopWeeklyOffSummary,
} from '../../../shared/types';

interface EmployeeRow {
  id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  role_title: string;
  joining_date: string;
  exit_date: string | null;
  current_base_salary_paise: number;
  current_monthly_paid_leaves: number;
  current_commission_pct: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface CompensationHistoryRow {
  id: string;
  employee_id: string;
  effective_month: string;
  effective_from: string;
  base_salary_paise: number;
  monthly_paid_leaves: number;
  commission_pct: number;
  change_reason: string | null;
  created_by: string | null;
  created_at: string;
}

interface AttendanceRow {
  id: string;
  employee_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  leave_deducted: 0 | 0.5 | 1;
  reason: string | null;
  is_shop_weekly_off: number;
  marked_by: string | null;
  created_at: string;
  updated_at: string;
}

interface ShopWeeklyOffRow {
  id: string;
  off_date: string;
  note: string;
  affected_employees_count: number;
  marked_by: string | null;
  created_at: string;
}

function mapEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    employeeCode: row.employee_code,
    fullName: row.full_name,
    phone: row.phone,
    roleTitle: row.role_title,
    joiningDate: row.joining_date,
    exitDate: row.exit_date,
    currentBaseSalaryPaise: row.current_base_salary_paise,
    currentMonthlyPaidLeaves: row.current_monthly_paid_leaves,
    currentCommissionPct: row.current_commission_pct,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSnapshot(row: CompensationHistoryRow): EmployeeCompensationSnapshot {
  return {
    id: row.id,
    employeeId: row.employee_id,
    effectiveMonth: row.effective_month,
    effectiveFrom: row.effective_from,
    baseSalaryPaise: row.base_salary_paise,
    monthlyPaidLeaves: row.monthly_paid_leaves,
    commissionPct: row.commission_pct,
    changeReason: row.change_reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function mapAttendance(row: AttendanceRow): AttendanceRecord {
  return {
    id: row.id,
    employeeId: row.employee_id,
    attendanceDate: row.attendance_date,
    status: row.status,
    leaveDeducted: row.leave_deducted,
    reason: row.reason,
    isShopWeeklyOff: row.is_shop_weekly_off === 1,
    markedBy: row.marked_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWeeklyOff(row: ShopWeeklyOffRow): ShopWeeklyOffSummary {
  return {
    id: row.id,
    offDate: row.off_date,
    note: row.note,
    affectedEmployeesCount: row.affected_employees_count,
    markedBy: row.marked_by,
    createdAt: row.created_at,
  };
}

/**
 * Repository for Employees, Compensation History Snapshots, and Daily Attendance.
 * Uses strictly parameterized D1 `.bind()` queries and atomic D1 batch transactions.
 */
export class EmployeeRepository {
  constructor(private readonly db: D1Database) {}

  async findByEmployeeCode(employeeCode: string): Promise<{ id: string } | null> {
    const row = await this.db
      .prepare('SELECT id FROM employees WHERE employee_code = ? LIMIT 1')
      .bind(employeeCode)
      .first<{ id: string }>();
    return row ?? null;
  }

  async getEmployeeById(id: string): Promise<Employee | null> {
    const row = await this.db
      .prepare(
        `SELECT id, employee_code, full_name, phone, role_title, joining_date,
                exit_date, current_base_salary_paise, current_monthly_paid_leaves,
                current_commission_pct, is_active, created_at, updated_at
         FROM employees
         WHERE id = ?
         LIMIT 1`,
      )
      .bind(id)
      .first<EmployeeRow>();

    return row ? mapEmployee(row) : null;
  }

  async listEmployees(options: {
    includeInactive?: boolean;
    search?: string;
  }): Promise<Employee[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!options.includeInactive) {
      conditions.push('is_active = 1');
    }

    if (options.search?.trim()) {
      const pattern = `%${options.search.trim()}%`;
      conditions.push('(employee_code LIKE ? OR full_name LIKE ? OR role_title LIKE ?)');
      params.push(pattern, pattern, pattern);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await this.db
      .prepare(
        `SELECT id, employee_code, full_name, phone, role_title, joining_date,
                exit_date, current_base_salary_paise, current_monthly_paid_leaves,
                current_commission_pct, is_active, created_at, updated_at
         FROM employees
         ${whereSql}
         ORDER BY is_active DESC, full_name ASC`,
      )
      .bind(...params)
      .all<EmployeeRow>();

    return (result.results ?? []).map(mapEmployee);
  }

  async getCompensationHistory(employeeId: string): Promise<EmployeeCompensationSnapshot[]> {
    const result = await this.db
      .prepare(
        `SELECT id, employee_id, effective_month, effective_from, base_salary_paise,
                monthly_paid_leaves, commission_pct, change_reason, created_by, created_at
         FROM employee_compensation_history
         WHERE employee_id = ?
         ORDER BY effective_month DESC, created_at DESC`,
      )
      .bind(employeeId)
      .all<CompensationHistoryRow>();

    return (result.results ?? []).map(mapSnapshot);
  }

  async createEmployeeWithSnapshot(input: {
    id: string;
    employeeCode: string;
    fullName: string;
    phone: string | null;
    roleTitle: string;
    joiningDate: string;
    baseSalaryPaise: number;
    monthlyPaidLeaves: number;
    commissionPct: number;
    effectiveMonth: string;
    createdBy: string | null;
  }): Promise<Employee> {
    const nowIso = new Date().toISOString();

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO employees (
             id, employee_code, full_name, phone, role_title, joining_date,
             current_base_salary_paise, current_monthly_paid_leaves,
             current_commission_pct, is_active, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .bind(
          input.id,
          input.employeeCode,
          input.fullName,
          input.phone,
          input.roleTitle,
          input.joiningDate,
          input.baseSalaryPaise,
          input.monthlyPaidLeaves,
          input.commissionPct,
          nowIso,
          nowIso,
        ),
      this.db
        .prepare(
          `INSERT INTO employee_compensation_history (
             id, employee_id, effective_month, effective_from, base_salary_paise,
             monthly_paid_leaves, commission_pct, change_reason, created_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          input.id,
          input.effectiveMonth,
          input.joiningDate,
          input.baseSalaryPaise,
          input.monthlyPaidLeaves,
          input.commissionPct,
          'Initial onboarding rate',
          input.createdBy,
          nowIso,
        ),
    ]);

    const created = await this.getEmployeeById(input.id);
    if (!created) {
      throw new Error('Created employee could not be retrieved.');
    }
    return created;
  }

  /**
   * Updates employee details and atomically upserts the target month's
   * compensation history row whenever salary, paid leaves, or commission % changed,
   * preserving past months' historical payroll snapshots untouched.
   */
  async updateEmployeeWithSnapshot(
    id: string,
    input: {
      fullName: string;
      phone: string | null;
      roleTitle: string;
      exitDate: string | null;
      isActive: boolean;
      baseSalaryPaise: number;
      monthlyPaidLeaves: number;
      commissionPct: number;
      upsertSnapshot: boolean;
      effectiveMonth: string;
      effectiveFrom: string;
      changeReason: string | null;
      updatedBy: string | null;
    },
  ): Promise<Employee> {
    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE employees
           SET full_name = ?,
               phone = ?,
               role_title = ?,
               exit_date = ?,
               is_active = ?,
               current_base_salary_paise = ?,
               current_monthly_paid_leaves = ?,
               current_commission_pct = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          input.fullName,
          input.phone,
          input.roleTitle,
          input.exitDate,
          input.isActive ? 1 : 0,
          input.baseSalaryPaise,
          input.monthlyPaidLeaves,
          input.commissionPct,
          nowIso,
          id,
        ),
    ];

    if (input.upsertSnapshot) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO employee_compensation_history (
               id, employee_id, effective_month, effective_from, base_salary_paise,
               monthly_paid_leaves, commission_pct, change_reason, created_by, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(employee_id, effective_month) DO UPDATE SET
               effective_from = excluded.effective_from,
               base_salary_paise = excluded.base_salary_paise,
               monthly_paid_leaves = excluded.monthly_paid_leaves,
               commission_pct = excluded.commission_pct,
               change_reason = excluded.change_reason,
               created_by = excluded.created_by,
               created_at = excluded.created_at`,
          )
          .bind(
            crypto.randomUUID(),
            id,
            input.effectiveMonth,
            input.effectiveFrom,
            input.baseSalaryPaise,
            input.monthlyPaidLeaves,
            input.commissionPct,
            input.changeReason,
            input.updatedBy,
            nowIso,
          ),
      );
    }

    await this.db.batch(statements);

    const updated = await this.getEmployeeById(id);
    if (!updated) {
      throw new Error('Updated employee could not be retrieved.');
    }
    return updated;
  }

  async softDeleteEmployee(id: string, defaultExitDate: string): Promise<Employee | null> {
    const nowIso = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE employees
         SET is_active = 0,
             exit_date = COALESCE(exit_date, ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(defaultExitDate, nowIso, id)
      .run();

    return this.getEmployeeById(id);
  }

  async getAttendanceSheetForDate(attendanceDate: string): Promise<{
    weeklyOff: ShopWeeklyOffSummary | null;
    entries: AttendanceSheetEntry[];
  }> {
    const [employeesRes, attendanceRes, weeklyOffRow] = await Promise.all([
      this.db
        .prepare(
          `SELECT id, employee_code, full_name, phone, role_title, joining_date,
                  exit_date, current_base_salary_paise, current_monthly_paid_leaves,
                  current_commission_pct, is_active, created_at, updated_at
           FROM employees
           WHERE is_active = 1
             AND joining_date <= ?
             AND (exit_date IS NULL OR exit_date >= ?)
           ORDER BY full_name ASC`,
        )
        .bind(attendanceDate, attendanceDate)
        .all<EmployeeRow>(),
      this.db
        .prepare(
          `SELECT id, employee_id, attendance_date, status, leave_deducted,
                  reason, is_shop_weekly_off, marked_by, created_at, updated_at
           FROM attendance_records
           WHERE attendance_date = ?`,
        )
        .bind(attendanceDate)
        .all<AttendanceRow>(),
      this.db
        .prepare(
          `SELECT id, off_date, note, affected_employees_count, marked_by, created_at
           FROM shop_weekly_offs
           WHERE off_date = ?
           LIMIT 1`,
        )
        .bind(attendanceDate)
        .first<ShopWeeklyOffRow>(),
    ]);

    const attendanceByEmp = new Map<string, AttendanceRecord>();
    for (const row of attendanceRes.results ?? []) {
      attendanceByEmp.set(row.employee_id, mapAttendance(row));
    }

    const entries: AttendanceSheetEntry[] = (employeesRes.results ?? []).map((emp) => ({
      employeeId: emp.id,
      employeeCode: emp.employee_code,
      fullName: emp.full_name,
      roleTitle: emp.role_title,
      joiningDate: emp.joining_date,
      record: attendanceByEmp.get(emp.id) ?? null,
    }));

    return {
      weeklyOff: weeklyOffRow ? mapWeeklyOff(weeklyOffRow) : null,
      entries,
    };
  }

  async upsertIndividualAttendance(input: {
    employeeId: string;
    attendanceDate: string;
    status: Exclude<AttendanceStatus, 'WEEKLY_OFF'>;
    leaveDeducted: 0 | 0.5 | 1;
    reason: string | null;
    markedBy: string | null;
  }): Promise<AttendanceRecord> {
    const nowIso = new Date().toISOString();
    const newId = crypto.randomUUID();

    await this.db
      .prepare(
        `INSERT INTO attendance_records (
           id, employee_id, attendance_date, status, leave_deducted,
           reason, is_shop_weekly_off, marked_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
         ON CONFLICT(employee_id, attendance_date) DO UPDATE SET
           status = excluded.status,
           leave_deducted = excluded.leave_deducted,
           reason = excluded.reason,
           is_shop_weekly_off = 0,
           marked_by = excluded.marked_by,
           updated_at = excluded.updated_at`,
      )
      .bind(
        newId,
        input.employeeId,
        input.attendanceDate,
        input.status,
        input.leaveDeducted,
        input.reason,
        input.markedBy,
        nowIso,
        nowIso,
      )
      .run();

    const saved = await this.db
      .prepare(
        `SELECT id, employee_id, attendance_date, status, leave_deducted,
                reason, is_shop_weekly_off, marked_by, created_at, updated_at
         FROM attendance_records
         WHERE employee_id = ? AND attendance_date = ?
         LIMIT 1`,
      )
      .bind(input.employeeId, input.attendanceDate)
      .first<AttendanceRow>();

    if (!saved) {
      throw new Error('Failed to retrieve saved attendance record.');
    }
    return mapAttendance(saved);
  }

  /**
   * Atomically marks all active employees (who joined on or before `offDate`)
   * as `WEEKLY_OFF` (`leave_deducted = 1.0`) in a single D1 batch transaction,
   * skipping employees already marked `ABSENT` or `WEEKLY_OFF` to avoid duplicate deductions.
   */
  async markShopWeeklyOffBatch(input: {
    offDate: string;
    note: string;
    markedBy: string | null;
  }): Promise<{
    weeklyOff: ShopWeeklyOffSummary;
    markedCount: number;
    skippedCount: number;
  }> {
    const [eligibleRes, existingAttendanceRes] = await Promise.all([
      this.db
        .prepare(
          `SELECT id
           FROM employees
           WHERE is_active = 1
             AND joining_date <= ?
             AND (exit_date IS NULL OR exit_date >= ?)`,
        )
        .bind(input.offDate, input.offDate)
        .all<{ id: string }>(),
      this.db
        .prepare(
          `SELECT employee_id, status, leave_deducted
           FROM attendance_records
           WHERE attendance_date = ?`,
        )
        .bind(input.offDate)
        .all<{ employee_id: string; status: AttendanceStatus; leave_deducted: number }>(),
    ]);

    const existingByEmp = new Map<
      string,
      { status: AttendanceStatus; leaveDeducted: number }
    >();
    for (const row of existingAttendanceRes.results ?? []) {
      existingByEmp.set(row.employee_id, {
        status: row.status,
        leaveDeducted: row.leave_deducted,
      });
    }

    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    let markedCount = 0;
    let skippedCount = 0;

    for (const emp of eligibleRes.results ?? []) {
      const existing = existingByEmp.get(emp.id);
      if (
        existing &&
        (existing.status === 'ABSENT' || existing.status === 'WEEKLY_OFF') &&
        existing.leaveDeducted >= 1
      ) {
        skippedCount += 1;
        continue;
      }

      markedCount += 1;
      statements.push(
        this.db
          .prepare(
            `INSERT INTO attendance_records (
               id, employee_id, attendance_date, status, leave_deducted,
               reason, is_shop_weekly_off, marked_by, created_at, updated_at
             ) VALUES (?, ?, ?, 'WEEKLY_OFF', 1.0, ?, 1, ?, ?, ?)
             ON CONFLICT(employee_id, attendance_date) DO UPDATE SET
               status = 'WEEKLY_OFF',
               leave_deducted = 1.0,
               reason = excluded.reason,
               is_shop_weekly_off = 1,
               marked_by = excluded.marked_by,
               updated_at = excluded.updated_at`,
          )
          .bind(
            crypto.randomUUID(),
            emp.id,
            input.offDate,
            input.note,
            input.markedBy,
            nowIso,
            nowIso,
          ),
      );
    }

    const weeklyOffId = crypto.randomUUID();
    statements.push(
      this.db
        .prepare(
          `INSERT INTO shop_weekly_offs (
             id, off_date, note, affected_employees_count, marked_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(off_date) DO UPDATE SET
             note = excluded.note,
             affected_employees_count = shop_weekly_offs.affected_employees_count + excluded.affected_employees_count,
             marked_by = excluded.marked_by`,
        )
        .bind(
          weeklyOffId,
          input.offDate,
          input.note,
          markedCount,
          input.markedBy,
          nowIso,
        ),
    );

    await this.db.batch(statements);

    const savedWeeklyOff = await this.db
      .prepare(
        `SELECT id, off_date, note, affected_employees_count, marked_by, created_at
         FROM shop_weekly_offs
         WHERE off_date = ?
         LIMIT 1`,
      )
      .bind(input.offDate)
      .first<ShopWeeklyOffRow>();

    if (!savedWeeklyOff) {
      throw new Error('Failed to retrieve shop weekly off summary.');
    }

    return {
      weeklyOff: mapWeeklyOff(savedWeeklyOff),
      markedCount,
      skippedCount,
    };
  }
}

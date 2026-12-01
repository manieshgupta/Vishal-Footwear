import type {
  AttendanceRecord,
  AttendanceSheetResponse,
  AttendanceStatus,
  CreateEmployeeInput,
  Employee,
  EmployeeCompensationSnapshot,
  MarkAttendanceInput,
  MarkShopWeeklyOffInput,
  MarkShopWeeklyOffResult,
  UpdateEmployeeInput,
} from '../../../shared/types';
import { EmployeeRepository } from '../repositories/employeeRepository';
import type { Env } from '../types/env';
import { conflictError, notFoundError, validationError } from '../utils/errors';

const LEAVE_DEDUCTION_BY_STATUS: Record<
  Exclude<AttendanceStatus, 'WEEKLY_OFF'>,
  0 | 0.5 | 1
> = {
  PRESENT: 0,
  HALF_DAY: 0.5,
  ABSENT: 1,
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentYearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export class EmployeeService {
  private readonly repo: EmployeeRepository;

  constructor(env: Env) {
    this.repo = new EmployeeRepository(env.DB);
  }

  async listEmployees(options: {
    includeInactive?: boolean;
    search?: string;
  }): Promise<Employee[]> {
    return this.repo.listEmployees(options);
  }

  async getEmployeeById(id: string): Promise<Employee> {
    const employee = await this.repo.getEmployeeById(id);
    if (!employee) {
      throw notFoundError('Employee not found.');
    }
    return employee;
  }

  async getCompensationHistory(id: string): Promise<EmployeeCompensationSnapshot[]> {
    await this.getEmployeeById(id);
    return this.repo.getCompensationHistory(id);
  }

  /**
   * Creates a new employee and writes their initial monthly compensation snapshot
   * anchored to their joining month (`joiningDate.slice(0, 7)`).
   */
  async createEmployee(
    input: CreateEmployeeInput,
    adminUserId: string | null,
  ): Promise<Employee> {
    const normalizedCode = input.employeeCode.trim().toUpperCase();
    const existing = await this.repo.findByEmployeeCode(normalizedCode);
    if (existing) {
      throw conflictError(`Employee code "${normalizedCode}" already exists.`);
    }

    const effectiveMonth = input.joiningDate.slice(0, 7);

    return this.repo.createEmployeeWithSnapshot({
      id: crypto.randomUUID(),
      employeeCode: normalizedCode,
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      roleTitle: input.roleTitle?.trim() || 'Sales Associate',
      joiningDate: input.joiningDate,
      baseSalaryPaise: input.baseSalaryPaise,
      monthlyPaidLeaves: input.monthlyPaidLeaves,
      commissionPct: input.commissionPct,
      effectiveMonth,
      createdBy: adminUserId,
    });
  }

  /**
   * Updates an employee profile. If salary, monthly paid leaves, or commission %
   * changes, upserts ONLY the current (or specified) month's snapshot in
   * `employee_compensation_history` so prior months' payroll records never recalculate.
   */
  async updateEmployee(
    id: string,
    input: UpdateEmployeeInput,
    adminUserId: string | null,
  ): Promise<Employee> {
    const current = await this.repo.getEmployeeById(id);
    if (!current) {
      throw notFoundError('Employee not found.');
    }

    const nextBaseSalary =
      input.baseSalaryPaise !== undefined
        ? input.baseSalaryPaise
        : current.currentBaseSalaryPaise;
    const nextPaidLeaves =
      input.monthlyPaidLeaves !== undefined
        ? input.monthlyPaidLeaves
        : current.currentMonthlyPaidLeaves;
    const nextCommissionPct =
      input.commissionPct !== undefined
        ? input.commissionPct
        : current.currentCommissionPct;

    const compensationChanged =
      nextBaseSalary !== current.currentBaseSalaryPaise ||
      nextPaidLeaves !== current.currentMonthlyPaidLeaves ||
      nextCommissionPct !== current.currentCommissionPct;

    const effectiveMonth = input.effectiveMonth || currentYearMonth();
    const effectiveFrom = input.effectiveFrom || todayIsoDate();

    if (input.exitDate && input.exitDate < current.joiningDate) {
      throw validationError('Exit date cannot be earlier than joining date.');
    }

    return this.repo.updateEmployeeWithSnapshot(id, {
      fullName: input.fullName !== undefined ? input.fullName.trim() : current.fullName,
      phone: input.phone !== undefined ? input.phone?.trim() || null : current.phone,
      roleTitle:
        input.roleTitle !== undefined
          ? input.roleTitle.trim() || 'Sales Associate'
          : current.roleTitle,
      exitDate: input.exitDate !== undefined ? input.exitDate : current.exitDate,
      isActive: input.isActive !== undefined ? input.isActive : current.isActive,
      baseSalaryPaise: nextBaseSalary,
      monthlyPaidLeaves: nextPaidLeaves,
      commissionPct: nextCommissionPct,
      upsertSnapshot: compensationChanged,
      effectiveMonth,
      effectiveFrom,
      changeReason: input.changeReason?.trim() || 'Compensation updated',
      updatedBy: adminUserId,
    });
  }

  /**
   * Soft-deletes an employee (`is_active = 0`) to preserve historical invoices,
   * commissions, attendance, and payroll integrity.
   */
  async deactivateEmployee(id: string): Promise<Employee> {
    const updated = await this.repo.softDeleteEmployee(id, todayIsoDate());
    if (!updated) {
      throw notFoundError('Employee not found.');
    }
    return updated;
  }

  async getAttendanceSheetForDate(date: string): Promise<AttendanceSheetResponse> {
    const sheet = await this.repo.getAttendanceSheetForDate(date);
    return {
      date,
      weeklyOff: sheet.weeklyOff,
      entries: sheet.entries,
    };
  }

  /**
   * Marks individual employee attendance (`PRESENT` = 0, `HALF_DAY` = 0.5, `ABSENT` = 1.0)
   * with an optional reason. Rejects attendance dates earlier than employee's joining date.
   */
  async markAttendance(
    input: MarkAttendanceInput,
    adminUserId: string | null,
  ): Promise<AttendanceRecord> {
    const employee = await this.repo.getEmployeeById(input.employeeId);
    if (!employee) {
      throw notFoundError('Employee not found.');
    }

    if (!employee.isActive) {
      throw validationError('Cannot mark attendance for an inactive employee.');
    }

    if (input.attendanceDate < employee.joiningDate) {
      throw validationError(
        `Cannot mark attendance before ${employee.fullName}'s joining date (${employee.joiningDate}).`,
      );
    }

    if (employee.exitDate && input.attendanceDate > employee.exitDate) {
      throw validationError(
        `Cannot mark attendance after ${employee.fullName}'s exit date (${employee.exitDate}).`,
      );
    }

    const leaveDeducted = LEAVE_DEDUCTION_BY_STATUS[input.status];

    return this.repo.upsertIndividualAttendance({
      employeeId: input.employeeId,
      attendanceDate: input.attendanceDate,
      status: input.status,
      leaveDeducted,
      reason: input.reason?.trim() || null,
      markedBy: adminUserId,
    });
  }

  /**
   * Atomically marks all active employees (`joining_date <= date`) as `WEEKLY_OFF`
   * (`leave_deducted = 1.0`) in a single D1 batch, avoiding duplicate deductions if
   * already marked `ABSENT` or `WEEKLY_OFF` on that date.
   */
  async markShopWeeklyOff(
    input: MarkShopWeeklyOffInput,
    adminUserId: string | null,
  ): Promise<MarkShopWeeklyOffResult> {
    const note = input.note?.trim() || 'Shop Weekly Off';
    return this.repo.markShopWeeklyOffBatch({
      offDate: input.date,
      note,
      markedBy: adminUserId,
    });
  }
}

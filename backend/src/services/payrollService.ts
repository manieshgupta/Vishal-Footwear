import {
  calculateEmployeeMonthlyPayroll,
  getCalendarDaysInMonth,
} from '../../../frontend/src/utils/payrollMath';
import type {
  FinalizePayrollInput,
  MonthlyPayrollReport,
  PayrollLineItem,
} from '../../../shared/types';
import { PayrollRepository } from '../repositories/payrollRepository';
import type { Env } from '../types/env';

export class PayrollService {
  private readonly repo: PayrollRepository;

  constructor(env: Env) {
    this.repo = new PayrollRepository(env.DB);
  }

  /**
   * Computes the monthly payroll report for `payrollMonth` ('YYYY-MM'):
   * - Uses exact calendar days via `getCalendarDaysInMonth(payrollMonth)`.
   * - Resolves historical compensation rate snapshots (`employee_compensation_history`)
   *   so prior months never recalculate when future salary edits occur.
   * - Aggregates attendance leave units and monthly commissions separately.
   */
  async getMonthlyPayrollReport(
    payrollMonth: string,
    encashEmployeeIdsOverride?: Set<string>,
  ): Promise<MonthlyPayrollReport> {
    const calendarDaysInMonth = getCalendarDaysInMonth(payrollMonth);
    const monthStart = `${payrollMonth}-01`;
    const monthEnd = `${payrollMonth}-${String(calendarDaysInMonth).padStart(2, '0')}`;

    const [employees, leavesMap, commissionsMap, existingRecordsMap] =
      await Promise.all([
        this.repo.listEligibleEmployeesForMonth(monthStart, monthEnd),
        this.repo.getMonthlyLeavesTakenMap(monthStart, monthEnd),
        this.repo.getMonthlyCommissionsMap(monthStart, monthEnd),
        this.repo.getExistingPayrollRecordsMap(payrollMonth),
      ]);

    const historicalRatesMap = await this.repo.getHistoricalRatesForMonth(
      employees.map((e) => e.id),
      payrollMonth,
    );

    const lineItems: PayrollLineItem[] = employees.map((emp) => {
      const rateSnapshot = historicalRatesMap.get(emp.id);
      const baseSalarySnapshotPaise =
        rateSnapshot?.base_salary_paise ?? emp.current_base_salary_paise;
      const monthlyPaidLeavesSnapshot =
        rateSnapshot?.monthly_paid_leaves ?? emp.current_monthly_paid_leaves;

      const leavesTaken = leavesMap.get(emp.id) ?? 0;
      const commTotals = commissionsMap.get(emp.id) ?? {
        earnedPaise: 0,
        paidPaise: 0,
        pendingPaise: 0,
      };
      const existingRecord = existingRecordsMap.get(emp.id);

      const encashUnusedLeaves = encashEmployeeIdsOverride
        ? encashEmployeeIdsOverride.has(emp.id)
        : existingRecord?.encash_unused_leaves === 1;

      return calculateEmployeeMonthlyPayroll({
        employeeId: emp.id,
        employeeCode: emp.employee_code,
        employeeName: emp.full_name,
        joiningDate: emp.joining_date,
        exitDate: emp.exit_date,
        payrollMonth,
        baseSalarySnapshotPaise,
        monthlyPaidLeavesSnapshot,
        leavesTaken,
        commissionEarnedPaise: commTotals.earnedPaise,
        commissionPaidPaise: commTotals.paidPaise,
        commissionPendingPaise: commTotals.pendingPaise,
        encashUnusedLeaves,
        status: existingRecord?.status ?? 'DRAFT',
        finalizedAt: existingRecord?.finalized_at ?? null,
        paidAt: existingRecord?.paid_at ?? null,
      });
    });

    const summary = lineItems.reduce(
      (acc, item) => {
        acc.totalBaseSalaryPayablePaise += item.baseSalaryPayablePaise;
        acc.totalOptionalEncashmentPaise += item.optionalLeaveEncashmentPaise;
        acc.totalLeaveEncashmentPaise += item.leaveEncashmentPaise;
        acc.totalCommissionEarnedPaise += item.commissionEarnedPaise;
        acc.totalCumulativeEarnedPaise += item.cumulativeEarnedPaise;
        acc.totalCumulativePayablePaise += item.cumulativeTotalPaise;
        return acc;
      },
      {
        totalBaseSalaryPayablePaise: 0,
        totalOptionalEncashmentPaise: 0,
        totalLeaveEncashmentPaise: 0,
        totalCommissionEarnedPaise: 0,
        totalCumulativeEarnedPaise: 0,
        totalCumulativePayablePaise: 0,
      },
    );

    return {
      payrollMonth,
      calendarDaysInMonth,
      summary,
      employees: lineItems,
    };
  }

  /**
   * Saves/finalizes monthly payroll records in D1, applying the owner's
   * leave-encashment selections and optional PAID settlement mark.
   */
  async finalizeMonthlyPayroll(
    input: FinalizePayrollInput,
    adminUserId: string | null,
  ): Promise<MonthlyPayrollReport> {
    const encashSet = new Set(input.encashEmployeeIds ?? []);
    const computed = await this.getMonthlyPayrollReport(input.payrollMonth, encashSet);

    const targetStatus = input.markAsPaid ? 'PAID' : 'FINALIZED';
    await this.repo.upsertPayrollRecords(computed.employees, targetStatus, adminUserId);

    return this.getMonthlyPayrollReport(input.payrollMonth, encashSet);
  }
}

import type { PayrollLineItem, PayrollStatus } from '../../../shared/types';

export interface PayrollCalculationInput {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  joiningDate: string; // 'YYYY-MM-DD'
  exitDate: string | null; // 'YYYY-MM-DD'
  payrollMonth: string; // 'YYYY-MM'
  baseSalarySnapshotPaise: number;
  monthlyPaidLeavesSnapshot: number;
  leavesTaken: number;
  commissionEarnedPaise: number;
  commissionPaidPaise: number;
  commissionPendingPaise: number;
  encashUnusedLeaves?: boolean;
  status?: PayrollStatus;
  finalizedAt?: string | null;
  paidAt?: string | null;
}

/**
 * Returns the exact number of calendar days in a given `YYYY-MM` month
 * using `new Date(year, month, 0).getDate()` (handles 28, 29, 30, and 31 days).
 */
export function getCalendarDaysInMonth(payrollMonth: string): number {
  const [yearStr, monthStr] = payrollMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid payroll month "${payrollMonth}". Expected YYYY-MM.`);
  }
  return new Date(year, month, 0).getDate();
}

/**
 * Rounds a leave count to the nearest 0.5 day increment.
 */
export function roundToNearestHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Pure payroll calculation engine for a single employee in a given calendar month.
 *
 * Business rules enforced:
 * 1. Uses exact calendar days (`new Date(year, month, 0).getDate()`).
 * 2. Mid-month joiners (`joiningDate` inside `payrollMonth`) receive
 *    `eligibleDays = (daysInMonth - joinDay) + 1`, prorated base eligible pay
 *    `(baseSalary / daysInMonth) * eligibleDays`, and prorated paid leaves
 *    `allowedPaidLeaves * (eligibleDays / daysInMonth)` rounded to nearest 0.5.
 * 3. Excess leaves (`leavesTaken > allowedPaidLeaves`) deduct
 *    `(leavesTaken - allowedPaidLeaves) * perDayRate` from Net Base Salary Payable.
 * 4. Unused paid leaves (`leavesTaken < allowedPaidLeaves`) compute
 *    `optionalLeaveEncashment = remainingPaidLeaves * perDayRate`, kept strictly
 *    separate from Net Base Salary Payable unless `encashUnusedLeaves` is enabled.
 * 5. Commission earned is tracked separately and summed into `cumulativeEarnedPaise`.
 */
export function calculateEmployeeMonthlyPayroll(
  input: PayrollCalculationInput,
): PayrollLineItem {
  const calendarDaysInMonth = getCalendarDaysInMonth(input.payrollMonth);
  const monthStart = `${input.payrollMonth}-01`;
  const monthEnd = `${input.payrollMonth}-${String(calendarDaysInMonth).padStart(2, '0')}`;

  const perDayRateFloat = input.baseSalarySnapshotPaise / calendarDaysInMonth;
  const perDayRatePaise = Math.round(perDayRateFloat);

  const isIneligible =
    input.joiningDate > monthEnd ||
    (input.exitDate !== null && input.exitDate < monthStart);

  if (isIneligible) {
    return {
      employeeId: input.employeeId,
      employeeCode: input.employeeCode,
      employeeName: input.employeeName,
      joiningDate: input.joiningDate,
      exitDate: input.exitDate,
      payrollMonth: input.payrollMonth,
      calendarDaysInMonth,
      eligibleDays: 0,
      baseSalarySnapshotPaise: input.baseSalarySnapshotPaise,
      perDayRatePaise,
      proratedBaseEligiblePaise: 0,
      allowedPaidLeaves: 0,
      leavesTaken: 0,
      unpaidLeaves: 0,
      unusedPaidLeaves: 0,
      excessLeaveDeductionPaise: 0,
      baseSalaryPayablePaise: 0,
      encashUnusedLeaves: Boolean(input.encashUnusedLeaves),
      optionalLeaveEncashmentPaise: 0,
      leaveEncashmentPaise: 0,
      commissionEarnedPaise: input.commissionEarnedPaise,
      commissionPaidPaise: input.commissionPaidPaise,
      commissionPendingPaise: input.commissionPendingPaise,
      cumulativeEarnedPaise: input.commissionEarnedPaise,
      cumulativeTotalPaise: input.commissionEarnedPaise,
      status: input.status ?? 'DRAFT',
      finalizedAt: input.finalizedAt ?? null,
      paidAt: input.paidAt ?? null,
    };
  }

  const startDay =
    input.joiningDate > monthStart ? Number(input.joiningDate.slice(8, 10)) : 1;
  const endDay =
    input.exitDate !== null && input.exitDate < monthEnd
      ? Number(input.exitDate.slice(8, 10))
      : calendarDaysInMonth;

  const eligibleDays = Math.max(0, endDay - startDay + 1);

  const proratedBaseEligiblePaise =
    eligibleDays === calendarDaysInMonth
      ? input.baseSalarySnapshotPaise
      : Math.round(perDayRateFloat * eligibleDays);

  const allowedPaidLeaves =
    eligibleDays === calendarDaysInMonth
      ? input.monthlyPaidLeavesSnapshot
      : roundToNearestHalf(
          input.monthlyPaidLeavesSnapshot * (eligibleDays / calendarDaysInMonth),
        );

  const leavesTaken = Math.max(0, input.leavesTaken);

  let unpaidLeaves = 0;
  let unusedPaidLeaves = 0;
  let excessLeaveDeductionPaise = 0;
  let optionalLeaveEncashmentPaise = 0;

  if (leavesTaken > allowedPaidLeaves) {
    unpaidLeaves = roundToNearestHalf(leavesTaken - allowedPaidLeaves);
    excessLeaveDeductionPaise = Math.round(unpaidLeaves * perDayRateFloat);
  } else if (leavesTaken < allowedPaidLeaves) {
    unusedPaidLeaves = roundToNearestHalf(allowedPaidLeaves - leavesTaken);
    optionalLeaveEncashmentPaise = Math.round(unusedPaidLeaves * perDayRateFloat);
  }

  // Net Base Salary Payable strictly excludes commission and optional leave encashment
  const baseSalaryPayablePaise = Math.max(
    0,
    proratedBaseEligiblePaise - excessLeaveDeductionPaise,
  );

  const encashUnusedLeaves = Boolean(input.encashUnusedLeaves);
  const leaveEncashmentPaise = encashUnusedLeaves ? optionalLeaveEncashmentPaise : 0;

  const cumulativeEarnedPaise = baseSalaryPayablePaise + input.commissionEarnedPaise;
  const cumulativeTotalPaise = cumulativeEarnedPaise + leaveEncashmentPaise;

  return {
    employeeId: input.employeeId,
    employeeCode: input.employeeCode,
    employeeName: input.employeeName,
    joiningDate: input.joiningDate,
    exitDate: input.exitDate,
    payrollMonth: input.payrollMonth,
    calendarDaysInMonth,
    eligibleDays,
    baseSalarySnapshotPaise: input.baseSalarySnapshotPaise,
    perDayRatePaise,
    proratedBaseEligiblePaise,
    allowedPaidLeaves,
    leavesTaken,
    unpaidLeaves,
    unusedPaidLeaves,
    excessLeaveDeductionPaise,
    baseSalaryPayablePaise,
    encashUnusedLeaves,
    optionalLeaveEncashmentPaise,
    leaveEncashmentPaise,
    commissionEarnedPaise: input.commissionEarnedPaise,
    commissionPaidPaise: input.commissionPaidPaise,
    commissionPendingPaise: input.commissionPendingPaise,
    cumulativeEarnedPaise,
    cumulativeTotalPaise,
    status: input.status ?? 'DRAFT',
    finalizedAt: input.finalizedAt ?? null,
    paidAt: input.paidAt ?? null,
  };
}

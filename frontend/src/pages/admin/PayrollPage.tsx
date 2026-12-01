import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  X,
} from 'lucide-react';
import {
  useFinalizePayrollMutation,
  useMonthlyPayroll,
} from '../../hooks/usePayroll';
import { ApiClientError } from '../../services/api/client';
import { formatInr } from '../../utils/currency';

function currentMonthIso(): string {
  return new Date().toISOString().slice(0, 7);
}

function shiftMonthIso(monthStr: string, deltaMonths: number): string {
  const [year, month] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return dt.toISOString().slice(0, 7);
}

export function PayrollPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthIso);
  const [encashMap, setEncashMap] = useState<Record<string, boolean>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const payrollQuery = useMonthlyPayroll(selectedMonth);
  const finalizeMutation = useFinalizePayrollMutation();

  const report = payrollQuery.data;

  useEffect(() => {
    if (!report) return;
    const initial: Record<string, boolean> = {};
    for (const emp of report.employees) {
      initial[emp.employeeId] = emp.encashUnusedLeaves;
    }
    setEncashMap(initial);
  }, [report]);

  const toggleEncashment = (employeeId: string) => {
    setEncashMap((prev) => ({
      ...prev,
      [employeeId]: !prev[employeeId],
    }));
  };

  const liveTotals = useMemo(() => {
    const employees = report?.employees ?? [];
    let basePayable = 0;
    let optionalPool = 0;
    let selectedEncashment = 0;
    let commissionEarned = 0;
    let cumulativeEarned = 0;
    let cumulativeWithEncashment = 0;

    for (const emp of employees) {
      const includeEncash = encashMap[emp.employeeId] ?? emp.encashUnusedLeaves;
      const appliedEncash = includeEncash ? emp.optionalLeaveEncashmentPaise : 0;

      basePayable += emp.baseSalaryPayablePaise;
      optionalPool += emp.optionalLeaveEncashmentPaise;
      selectedEncashment += appliedEncash;
      commissionEarned += emp.commissionEarnedPaise;
      cumulativeEarned += emp.cumulativeEarnedPaise;
      cumulativeWithEncashment += emp.cumulativeEarnedPaise + appliedEncash;
    }

    return {
      basePayable,
      optionalPool,
      selectedEncashment,
      commissionEarned,
      cumulativeEarned,
      cumulativeWithEncashment,
    };
  }, [report, encashMap]);

  const handleFinalize = async (markAsPaid: boolean) => {
    setFeedbackBanner(null);
    setErrorBanner(null);

    const encashEmployeeIds = Object.entries(encashMap)
      .filter(([, enabled]) => enabled)
      .map(([employeeId]) => employeeId);

    try {
      await finalizeMutation.mutateAsync({
        payrollMonth: selectedMonth,
        encashEmployeeIds,
        markAsPaid,
      });
      setFeedbackBanner(
        markAsPaid
          ? `Payroll for ${selectedMonth} finalized and marked PAID.`
          : `Payroll snapshot saved for ${selectedMonth}.`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof ApiClientError ? err.message : 'Unable to save payroll.',
      );
    }
  };

  const employees = report?.employees ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Monthly Payroll Report
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Exact calendar-day proration, historical compensation snapshots, separate optional leave encashment, and monthly commission tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthIso(m, -1))}
            aria-label="Previous month"
            className="min-h-[40px] px-3 py-2 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) setSelectedMonth(e.target.value);
            }}
            aria-label="Select payroll month"
            className="min-h-[40px] px-3 py-2 text-sm font-mono font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
          />

          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthIso(m, 1))}
            aria-label="Next month"
            className="min-h-[40px] px-3 py-2 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 text-slate-700"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>

          {report && (
            <span className="ml-1 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
              {report.calendarDaysInMonth} calendar days
            </span>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Net Base Salary Payable</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(liveTotals.basePayable)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">
            Optional Leave Encashment
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {formatInr(liveTotals.selectedEncashment)}
          </dd>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Max eligible pool: {formatInr(liveTotals.optionalPool)}
          </p>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Commission Earned</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatInr(liveTotals.commissionEarned)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">
            Cumulative Earned (Base + Comm.)
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(liveTotals.cumulativeEarned)}
          </dd>
          {liveTotals.selectedEncashment > 0 && (
            <p className="mt-1 text-xs font-mono text-slate-600 tabular-nums">
              With encashment: {formatInr(liveTotals.cumulativeWithEncashment)}
            </p>
          )}
        </div>
      </dl>

      {feedbackBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 text-emerald-700 hover:text-emerald-950"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="p-1 text-red-700 hover:text-red-950"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Payroll Breakdown Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Employee Payroll Breakdown · {selectedMonth}
            </h2>
            <p className="text-xs text-slate-500">
              Net Base Salary Payable excludes commissions and optional leave encashment.
            </p>
          </div>

          {employees.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={finalizeMutation.isPending}
                onClick={() => handleFinalize(false)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Payroll Snapshot</span>
              </button>
              <button
                type="button"
                disabled={finalizeMutation.isPending}
                onClick={() => handleFinalize(true)}
                className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                Mark Month Payroll Paid
              </button>
            </div>
          )}
        </div>

        {payrollQuery.isLoading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((r) => (
              <div key={r} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : payrollQuery.isError ? (
          <div className="p-8 text-center">
            <AlertCircle className="w-6 h-6 text-red-600 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              Failed to calculate monthly payroll
            </p>
            <button
              type="button"
              onClick={() => void payrollQuery.refetch()}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
            >
              Retry
            </button>
          </div>
        ) : employees.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No employees were active during {selectedMonth}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 text-right">Net Base Salary Payable</th>
                  <th className="py-3 px-4">Leaves (Allow / Taken / Rem)</th>
                  <th className="py-3 px-4 text-right">Optional Leave Encashment</th>
                  <th className="py-3 px-4 text-right">Commission Earned</th>
                  <th className="py-3 px-4 text-right">Cumulative Earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {employees.map((emp) => {
                  const includeEncash = encashMap[emp.employeeId] ?? emp.encashUnusedLeaves;
                  const totalWithOptional =
                    emp.cumulativeEarnedPaise +
                    (includeEncash ? emp.optionalLeaveEncashmentPaise : 0);

                  return (
                    <tr key={emp.employeeId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{emp.employeeName}</p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {emp.employeeCode} · {emp.eligibleDays}/{emp.calendarDaysInMonth} days
                          {emp.eligibleDays < emp.calendarDaysInMonth ? ' (Prorated)' : ''}
                          {' · '}
                          Rate: {formatInr(emp.baseSalarySnapshotPaise)}/mo
                        </p>
                        {emp.status !== 'DRAFT' && (
                          <p className="text-xs font-medium text-emerald-700 mt-0.5">
                            Status: {emp.status}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <p className="font-mono font-semibold text-slate-900">
                          {formatInr(emp.baseSalaryPayablePaise)}
                        </p>
                        {emp.excessLeaveDeductionPaise > 0 && (
                          <p className="text-xs font-mono text-red-700">
                            -{formatInr(emp.excessLeaveDeductionPaise)} ({emp.unpaidLeaves} unpaid)
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums">
                        <span>{emp.allowedPaidLeaves}</span>
                        <span className="text-slate-400"> / </span>
                        <span>{emp.leavesTaken}</span>
                        <span className="text-slate-400"> / </span>
                        <span
                          className={
                            emp.unusedPaidLeaves > 0
                              ? 'font-semibold text-emerald-700'
                              : emp.unpaidLeaves > 0
                                ? 'font-semibold text-red-700'
                                : 'text-slate-700'
                          }
                        >
                          {emp.unusedPaidLeaves}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {emp.optionalLeaveEncashmentPaise > 0 ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <span className="font-mono font-semibold text-amber-800 tabular-nums">
                              {formatInr(emp.optionalLeaveEncashmentPaise)}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleEncashment(emp.employeeId)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                                includeEncash
                                  ? 'bg-slate-900 border-slate-900 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {includeEncash ? 'Included in Final' : 'Optional · Exclude'}
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <p className="font-mono font-semibold text-slate-900">
                          {formatInr(emp.commissionEarnedPaise)}
                        </p>
                        <p className="text-xs font-mono text-slate-500">
                          Paid: {formatInr(emp.commissionPaidPaise)} · Pend:{' '}
                          <span
                            className={
                              emp.commissionPendingPaise !== 0
                                ? 'text-amber-700 font-semibold'
                                : 'text-emerald-700'
                            }
                          >
                            {formatInr(emp.commissionPendingPaise)}
                          </span>
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <p className="font-mono text-base font-bold text-slate-900">
                          {formatInr(emp.cumulativeEarnedPaise)}
                        </p>
                        {includeEncash && emp.optionalLeaveEncashmentPaise > 0 && (
                          <p className="text-xs font-mono text-slate-600">
                            +Encash: {formatInr(totalWithOptional)}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

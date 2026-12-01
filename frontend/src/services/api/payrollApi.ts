import type {
  FinalizePayrollInput,
  MonthlyPayrollReport,
} from '../../../../shared/types';
import { apiRequest } from './client';

export function fetchMonthlyPayroll(month: string): Promise<MonthlyPayrollReport> {
  return apiRequest<MonthlyPayrollReport>(
    `/admin/payroll?month=${encodeURIComponent(month)}`,
    { method: 'GET' },
  );
}

export function finalizeMonthlyPayroll(
  input: FinalizePayrollInput,
): Promise<MonthlyPayrollReport> {
  return apiRequest<MonthlyPayrollReport>('/admin/payroll/finalize', {
    method: 'POST',
    body: input,
  });
}

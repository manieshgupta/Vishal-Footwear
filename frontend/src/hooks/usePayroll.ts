import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FinalizePayrollInput } from '../../../shared/types';
import {
  fetchMonthlyPayroll,
  finalizeMonthlyPayroll,
} from '../services/api/payrollApi';

export function useMonthlyPayroll(month: string) {
  return useQuery({
    queryKey: ['admin', 'payroll', month],
    queryFn: () => fetchMonthlyPayroll(month),
    enabled: /^\d{4}-\d{2}$/.test(month),
    staleTime: 10_000,
  });
}

export function useFinalizePayrollMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FinalizePayrollInput) => finalizeMonthlyPayroll(input),
    onSuccess: (report) => {
      queryClient.setQueryData(['admin', 'payroll', report.payrollMonth], report);
    },
  });
}

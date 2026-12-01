import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateEmployeeInput,
  MarkAttendanceInput,
  MarkShopWeeklyOffInput,
  UpdateEmployeeInput,
} from '../../../shared/types';
import {
  createEmployee,
  deactivateEmployee,
  fetchAttendanceSheet,
  fetchEmployeeCompensationHistory,
  fetchEmployees,
  markIndividualAttendance,
  markShopWeeklyOff,
  updateEmployee,
} from '../services/api/employeeApi';

export function useEmployees(options: { includeInactive?: boolean; search?: string } = {}) {
  return useQuery({
    queryKey: ['admin', 'employees', options],
    queryFn: () => fetchEmployees(options),
    staleTime: 15_000,
  });
}

export function useEmployeeCompensationHistory(employeeId: string | null) {
  return useQuery({
    queryKey: ['admin', 'employees', employeeId, 'history'],
    queryFn: () => fetchEmployeeCompensationHistory(employeeId!),
    enabled: Boolean(employeeId),
    staleTime: 15_000,
  });
}

export function useCreateEmployeeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEmployeeInput) => createEmployee(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] });
    },
  });
}

export function useUpdateEmployeeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateEmployeeInput }) =>
      updateEmployee(id, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'employees', vars.id, 'history'],
      });
    },
  });
}

export function useDeactivateEmployeeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deactivateEmployee(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance'] });
    },
  });
}

export function useAttendanceSheet(date: string) {
  return useQuery({
    queryKey: ['admin', 'attendance', date],
    queryFn: () => fetchAttendanceSheet(date),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    staleTime: 10_000,
  });
}

export function useMarkAttendanceMutation(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MarkAttendanceInput) => markIndividualAttendance(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance', date] });
    },
  });
}

export function useMarkShopWeeklyOffMutation(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MarkShopWeeklyOffInput) => markShopWeeklyOff(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'attendance', date] });
    },
  });
}

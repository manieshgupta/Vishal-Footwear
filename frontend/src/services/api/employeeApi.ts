import type {
  AttendanceRecord,
  AttendanceSheetResponse,
  CreateEmployeeInput,
  Employee,
  EmployeeCompensationSnapshot,
  MarkAttendanceInput,
  MarkShopWeeklyOffInput,
  MarkShopWeeklyOffResult,
  UpdateEmployeeInput,
} from '../../../../shared/types';
import { apiRequest } from './client';

export function fetchEmployees(options: {
  includeInactive?: boolean;
  search?: string;
} = {}): Promise<{ items: Employee[]; total: number }> {
  const params = new URLSearchParams();
  if (options.includeInactive) params.set('includeInactive', 'true');
  if (options.search?.trim()) params.set('search', options.search.trim());
  const query = params.toString();

  return apiRequest<{ items: Employee[]; total: number }>(
    `/admin/employees${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
}

export function fetchEmployeeCompensationHistory(
  employeeId: string,
): Promise<{ items: EmployeeCompensationSnapshot[] }> {
  return apiRequest<{ items: EmployeeCompensationSnapshot[] }>(
    `/admin/employees/${encodeURIComponent(employeeId)}/compensation-history`,
    { method: 'GET' },
  );
}

export function createEmployee(input: CreateEmployeeInput): Promise<Employee> {
  return apiRequest<Employee>('/admin/employees', {
    method: 'POST',
    body: input,
  });
}

export function updateEmployee(
  id: string,
  input: UpdateEmployeeInput,
): Promise<Employee> {
  return apiRequest<Employee>(`/admin/employees/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
}

export function deactivateEmployee(id: string): Promise<Employee> {
  return apiRequest<Employee>(`/admin/employees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchAttendanceSheet(date: string): Promise<AttendanceSheetResponse> {
  return apiRequest<AttendanceSheetResponse>(
    `/admin/attendance?date=${encodeURIComponent(date)}`,
    { method: 'GET' },
  );
}

export function markIndividualAttendance(
  input: MarkAttendanceInput,
): Promise<AttendanceRecord> {
  return apiRequest<AttendanceRecord>('/admin/attendance', {
    method: 'POST',
    body: input,
  });
}

export function markShopWeeklyOff(
  input: MarkShopWeeklyOffInput,
): Promise<MarkShopWeeklyOffResult> {
  return apiRequest<MarkShopWeeklyOffResult>('/admin/attendance/weekly-off', {
    method: 'POST',
    body: input,
  });
}

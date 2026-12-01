import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Pencil,
  Plus,
  Search,
  UserMinus,
  X,
} from 'lucide-react';
import type { Employee } from '../../../../shared/types';
import {
  useCreateEmployeeMutation,
  useDeactivateEmployeeMutation,
  useEmployeeCompensationHistory,
  useEmployees,
  useUpdateEmployeeMutation,
} from '../../hooks/useEmployees';
import { ApiClientError } from '../../services/api/client';
import {
  formatInr,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/currency';

interface EmployeeFormState {
  employeeCode: string;
  fullName: string;
  phone: string;
  roleTitle: string;
  joiningDate: string;
  baseSalaryRupees: string;
  monthlyPaidLeaves: string;
  commissionPct: string;
  changeReason: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthIso(): string {
  return new Date().toISOString().slice(0, 7);
}

function createEmptyForm(): EmployeeFormState {
  return {
    employeeCode: '',
    fullName: '',
    phone: '',
    roleTitle: 'Sales Associate',
    joiningDate: todayIso(),
    baseSalaryRupees: '',
    monthlyPaidLeaves: '4',
    commissionPct: '2',
    changeReason: '',
  };
}

function formFromEmployee(emp: Employee): EmployeeFormState {
  return {
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    phone: emp.phone ?? '',
    roleTitle: emp.roleTitle,
    joiningDate: emp.joiningDate,
    baseSalaryRupees: paiseToRupeesInput(emp.currentBaseSalaryPaise),
    monthlyPaidLeaves: String(emp.currentMonthlyPaidLeaves),
    commissionPct: String(emp.currentCommissionPct),
    changeReason: '',
  };
}

export function EmployeesPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(() => createEmptyForm());
  const [formError, setFormError] = useState<string | null>(null);

  const [historyEmployee, setHistoryEmployee] = useState<Employee | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<Employee | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, error, refetch } = useEmployees({
    includeInactive,
    search: debouncedSearch || undefined,
  });

  const historyQuery = useEmployeeCompensationHistory(historyEmployee?.id ?? null);
  const createMutation = useCreateEmployeeMutation();
  const updateMutation = useUpdateEmployeeMutation();
  const deactivateMutation = useDeactivateEmployeeMutation();

  const employees = data?.items ?? [];

  const summary = useMemo(() => {
    const active = employees.filter((e) => e.isActive);
    const totalMonthlyBasePaise = active.reduce(
      (sum, e) => sum + e.currentBaseSalaryPaise,
      0,
    );
    const avgCommission =
      active.length > 0
        ? active.reduce((sum, e) => sum + e.currentCommissionPct, 0) / active.length
        : 0;

    return {
      activeCount: active.length,
      inactiveCount: employees.length - active.length,
      totalMonthlyBasePaise,
      avgCommissionPct: avgCommission.toFixed(1),
    };
  }, [employees]);

  const openAddModal = () => {
    setEditingEmployee(null);
    setForm(createEmptyForm());
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setForm(formFromEmployee(emp));
    setFormError(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingEmployee(null);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFeedbackBanner(null);

    const baseSalaryPaise = rupeesToPaise(form.baseSalaryRupees);
    const monthlyPaidLeaves = Number(form.monthlyPaidLeaves);
    const commissionPct = Number(form.commissionPct);

    if (!form.fullName.trim()) {
      setFormError('Employee full name is required.');
      return;
    }

    if (!editingEmployee && !form.employeeCode.trim()) {
      setFormError('Employee code is required.');
      return;
    }

    if (!Number.isFinite(monthlyPaidLeaves) || monthlyPaidLeaves < 0 || !Number.isInteger(monthlyPaidLeaves * 2)) {
      setFormError('Monthly paid leaves must be 0 or higher in 0.5 day increments.');
      return;
    }

    if (!Number.isFinite(commissionPct) || commissionPct < 0 || commissionPct > 100) {
      setFormError('Commission percentage must be between 0 and 100.');
      return;
    }

    try {
      if (editingEmployee) {
        const updated = await updateMutation.mutateAsync({
          id: editingEmployee.id,
          input: {
            fullName: form.fullName.trim(),
            phone: form.phone.trim() || null,
            roleTitle: form.roleTitle.trim() || 'Sales Associate',
            baseSalaryPaise,
            monthlyPaidLeaves,
            commissionPct,
            effectiveMonth: currentMonthIso(),
            effectiveFrom: todayIso(),
            changeReason: form.changeReason.trim() || null,
          },
        });
        setFeedbackBanner(
          `Updated ${updated.fullName}. Any rate changes were snapshotted for ${currentMonthIso()}.`,
        );
      } else {
        const created = await createMutation.mutateAsync({
          employeeCode: form.employeeCode.trim().toUpperCase(),
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          roleTitle: form.roleTitle.trim() || 'Sales Associate',
          joiningDate: form.joiningDate,
          baseSalaryPaise,
          monthlyPaidLeaves,
          commissionPct,
        });
        setFeedbackBanner(`Onboarded ${created.fullName} (${created.employeeCode}).`);
      }
      closeModal();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save employee details.',
      );
    }
  };

  const handleDeactivate = async () => {
    if (!confirmDeactivate) return;
    setFeedbackBanner(null);
    try {
      const updated = await deactivateMutation.mutateAsync(confirmDeactivate.id);
      setFeedbackBanner(
        `${updated.fullName} (${updated.employeeCode}) marked inactive. Historical invoices and payroll remain intact.`,
      );
      setConfirmDeactivate(null);
    } catch (err) {
      setFeedbackBanner(
        err instanceof ApiClientError ? err.message : 'Unable to deactivate employee.',
      );
      setConfirmDeactivate(null);
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Employees &amp; Compensation
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage staff salaries, paid leave allowances, and commission rates with monthly historical snapshots.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* KPI Summary Strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Active Staff</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.activeCount}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Monthly Base Commitment</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(summary.totalMonthlyBasePaise)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Avg. Commission Rate</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.avgCommissionPct}%
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Inactive Shown</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-500 tabular-nums">
            {summary.inactiveCount}
          </dd>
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

      {/* Employee Directory Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by code, name, or role..."
              aria-label="Search employees"
              className="w-full min-h-[40px] pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span>Include inactive staff</span>
          </label>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <AlertCircle className="w-6 h-6 text-red-600 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              Unable to load employees
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {error instanceof Error ? error.message : 'Please try again.'}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Retry
            </button>
          </div>
        ) : employees.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">No employees found</p>
            <p className="mt-1 text-sm text-slate-500">
              Add your sales staff to track daily attendance, commissions, and monthly payroll.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add First Employee</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Joining Date</th>
                  <th className="py-3 px-4 text-right">Base Salary</th>
                  <th className="py-3 px-4 text-right">Paid Leaves / Mo</th>
                  <th className="py-3 px-4 text-right">Commission %</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{emp.fullName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono text-slate-700">{emp.employeeCode}</span>
                        {' · '}
                        {emp.roleTitle}
                        {emp.phone ? ` · ${emp.phone}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {emp.joiningDate}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatInr(emp.currentBaseSalaryPaise)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {emp.currentMonthlyPaidLeaves}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {emp.currentCommissionPct}%
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium">
                      <span
                        className={
                          emp.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }
                      >
                        {emp.isActive ? 'Active' : `Inactive (${emp.exitDate ?? ''})`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryEmployee(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                        >
                          <History className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Snapshots</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {emp.isActive && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeactivate(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50"
                          >
                            <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Deactivate</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Employee Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2
                  id="employee-modal-title"
                  className="font-display text-lg font-semibold text-slate-900"
                >
                  {editingEmployee ? `Edit ${editingEmployee.fullName}` : 'Add New Employee'}
                </h2>
                <p className="text-xs text-slate-500">
                  {editingEmployee
                    ? `Rate updates snapshot ${currentMonthIso()} only; past months stay locked.`
                    : 'Creates employee profile and initial compensation snapshot.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="emp-code" className="block text-xs font-medium text-slate-700">
                    Employee Code
                  </label>
                  <input
                    id="emp-code"
                    type="text"
                    required
                    disabled={Boolean(editingEmployee)}
                    value={form.employeeCode}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        employeeCode: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="EMP-001"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="emp-joining" className="block text-xs font-medium text-slate-700">
                    Joining Date
                  </label>
                  <input
                    id="emp-joining"
                    type="date"
                    required
                    disabled={Boolean(editingEmployee)}
                    value={form.joiningDate}
                    onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="emp-name" className="block text-xs font-medium text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="emp-name"
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="Rahul Sharma"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="emp-role" className="block text-xs font-medium text-slate-700">
                    Role Title
                  </label>
                  <input
                    id="emp-role"
                    type="text"
                    value={form.roleTitle}
                    onChange={(e) => setForm((p) => ({ ...p, roleTitle: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="emp-phone" className="block text-xs font-medium text-slate-700">
                    Phone (Optional)
                  </label>
                  <input
                    id="emp-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="emp-salary" className="block text-xs font-medium text-slate-700">
                    Monthly Salary (₹)
                  </label>
                  <input
                    id="emp-salary"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.baseSalaryRupees}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, baseSalaryRupees: e.target.value }))
                    }
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="emp-leaves" className="block text-xs font-medium text-slate-700">
                    Paid Leaves / Mo
                  </label>
                  <input
                    id="emp-leaves"
                    type="number"
                    min="0"
                    max="31"
                    step="0.5"
                    required
                    value={form.monthlyPaidLeaves}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, monthlyPaidLeaves: e.target.value }))
                    }
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="emp-comm" className="block text-xs font-medium text-slate-700">
                    Commission (%)
                  </label>
                  <input
                    id="emp-comm"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={form.commissionPct}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, commissionPct: e.target.value }))
                    }
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {editingEmployee && (
                <div>
                  <label htmlFor="emp-reason" className="block text-xs font-medium text-slate-700">
                    Revision Note (Optional, stored in snapshot history)
                  </label>
                  <input
                    id="emp-reason"
                    type="text"
                    value={form.changeReason}
                    onChange={(e) => setForm((p) => ({ ...p, changeReason: e.target.value }))}
                    placeholder="Annual increment / Festival incentive adjustment"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {isSaving
                    ? 'Saving...'
                    : editingEmployee
                      ? 'Save Employee'
                      : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compensation Snapshot History Modal */}
      {historyEmployee && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2
                  id="history-modal-title"
                  className="font-display text-lg font-semibold text-slate-900"
                >
                  Monthly Rate Snapshots · {historyEmployee.fullName}
                </h2>
                <p className="text-xs text-slate-500">
                  Historical payroll uses the snapshot matching each month so past settlements never change.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryEmployee(null)}
                aria-label="Close snapshot history"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4">
              {historyQuery.isLoading ? (
                <div className="space-y-2 py-4">
                  <div className="h-10 bg-slate-100 rounded animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded animate-pulse" />
                </div>
              ) : (historyQuery.data?.items ?? []).length === 0 ? (
                <p className="py-6 text-sm text-slate-500 text-center">
                  No compensation snapshots recorded yet.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pr-4">Month</th>
                      <th className="py-2.5 px-3 text-right">Base Salary</th>
                      <th className="py-2.5 px-3 text-right">Paid Leaves</th>
                      <th className="py-2.5 px-3 text-right">Commission</th>
                      <th className="py-2.5 pl-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(historyQuery.data?.items ?? []).map((snap) => (
                      <tr key={snap.id}>
                        <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900">
                          {snap.effectiveMonth}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatInr(snap.baseSalaryPaise)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {snap.monthlyPaidLeaves}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {snap.commissionPct}%
                        </td>
                        <td className="py-3 pl-3 text-xs text-slate-600">
                          {snap.changeReason || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Soft-Delete Confirmation Dialog */}
      {confirmDeactivate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-dialog-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <h2
              id="deactivate-dialog-title"
              className="font-display text-lg font-semibold text-slate-900"
            >
              Deactivate {confirmDeactivate.fullName}?
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              This hides <span className="font-mono">{confirmDeactivate.employeeCode}</span> from active billing and daily attendance while preserving all past invoices, commissions, and payroll records.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeactivate(null)}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={deactivateMutation.isPending}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {deactivateMutation.isPending ? 'Deactivating...' : 'Confirm Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

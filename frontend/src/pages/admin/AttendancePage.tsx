import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import type { AttendanceStatus } from '../../../../shared/types';
import {
  useAttendanceSheet,
  useMarkAttendanceMutation,
  useMarkShopWeeklyOffMutation,
} from '../../hooks/useEmployees';
import { ApiClientError } from '../../services/api/client';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

type EditableStatus = Exclude<AttendanceStatus, 'WEEKLY_OFF'>;

export function AttendancePage() {
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [isWeeklyOffModalOpen, setIsWeeklyOffModalOpen] = useState(false);
  const [weeklyOffNote, setWeeklyOffNote] = useState('Shop Weekly Off');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useAttendanceSheet(selectedDate);
  const markMutation = useMarkAttendanceMutation(selectedDate);
  const weeklyOffMutation = useMarkShopWeeklyOffMutation(selectedDate);

  const entries = data?.entries ?? [];
  const weeklyOff = data?.weeklyOff ?? null;

  const stats = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let weeklyOffCount = 0;
    let unmarked = 0;

    for (const entry of entries) {
      const status = entry.record?.status;
      if (!status) unmarked += 1;
      else if (status === 'PRESENT') present += 1;
      else if (status === 'HALF_DAY') halfDay += 1;
      else if (status === 'ABSENT') absent += 1;
      else if (status === 'WEEKLY_OFF') weeklyOffCount += 1;
    }

    return {
      total: entries.length,
      present,
      halfDay,
      absent,
      weeklyOffCount,
      unmarked,
    };
  }, [entries]);

  const handleMarkStatus = async (
    employeeId: string,
    employeeName: string,
    status: EditableStatus,
    fallbackReason: string | null,
  ) => {
    setErrorBanner(null);
    setFeedbackBanner(null);
    const reason =
      reasonDrafts[employeeId] !== undefined
        ? reasonDrafts[employeeId]
        : (fallbackReason ?? '');

    try {
      await markMutation.mutateAsync({
        employeeId,
        attendanceDate: selectedDate,
        status,
        reason: reason.trim() || null,
      });
      setFeedbackBanner(`Marked ${employeeName} as ${status.replace('_', '-')} on ${selectedDate}.`);
    } catch (err) {
      setErrorBanner(
        err instanceof ApiClientError ? err.message : 'Unable to save attendance.',
      );
    }
  };

  const handleConfirmWeeklyOff = async () => {
    setErrorBanner(null);
    setFeedbackBanner(null);
    try {
      const result = await weeklyOffMutation.mutateAsync({
        date: selectedDate,
        note: weeklyOffNote.trim() || 'Shop Weekly Off',
      });
      setIsWeeklyOffModalOpen(false);
      setFeedbackBanner(
        `Shop Weekly Off applied for ${selectedDate}: ${result.markedCount} employee(s) marked (1.0 paid leave deducted), ${result.skippedCount} already marked absent/off skipped.`,
      );
    } catch (err) {
      setIsWeeklyOffModalOpen(false);
      setErrorBanner(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to apply Shop Weekly Off.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Daily Attendance &amp; Shop Weekly Off
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track daily staff attendance (`Present` = 0, `Half-Day` = 0.5, `Absent` = 1.0 leave) or mark a shop-wide weekly off.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setWeeklyOffNote('Shop Weekly Off');
            setIsWeeklyOffModalOpen(true);
          }}
          disabled={entries.length === 0}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <CalendarOff className="w-4 h-4" aria-hidden="true" />
          <span>Mark Shop Weekly Off for Selected Date</span>
        </button>
      </div>

      {/* Date Navigation & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            aria-label="Previous day"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="relative flex items-center">
            <Calendar
              className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              aria-label="Attendance date"
              className="min-h-[40px] pl-9 pr-3 py-2 text-sm font-mono font-medium text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
            aria-label="Next day"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setSelectedDate(todayIso())}
            className="min-h-[40px] px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 tabular-nums">
          <span>
            Eligible: <strong className="font-mono text-slate-900">{stats.total}</strong>
          </span>
          <span>
            Present: <strong className="font-mono text-emerald-700">{stats.present}</strong>
          </span>
          <span>
            Half-Day: <strong className="font-mono text-amber-700">{stats.halfDay}</strong>
          </span>
          <span>
            Absent: <strong className="font-mono text-red-700">{stats.absent}</strong>
          </span>
          <span>
            Weekly Off: <strong className="font-mono text-slate-900">{stats.weeklyOffCount}</strong>
          </span>
          <span>
            Unmarked: <strong className="font-mono text-slate-500">{stats.unmarked}</strong>
          </span>
        </div>
      </div>

      {weeklyOff && (
        <div className="rounded-lg border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800 flex items-center justify-between gap-3">
          <div>
            <span className="font-semibold">Shop Weekly Off Recorded:</span>{' '}
            <span>{weeklyOff.note}</span>
            <span className="text-slate-500"> · {weeklyOff.offDate}</span>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            1.0 leave deducted
          </span>
        </div>
      )}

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

      {/* Daily Attendance Sheet */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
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
              Unable to load attendance sheet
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
        ) : entries.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No active employees eligible on {selectedDate}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Only active staff whose joining date is on or before {selectedDate} appear on this sheet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Current Status</th>
                  <th className="py-3 px-4">Mark Attendance</th>
                  <th className="py-3 px-4">Reason / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {entries.map((entry) => {
                  const status = entry.record?.status ?? null;
                  const leaveDeducted = entry.record?.leaveDeducted;
                  const reasonValue =
                    reasonDrafts[entry.employeeId] !== undefined
                      ? reasonDrafts[entry.employeeId]
                      : (entry.record?.reason ?? '');

                  return (
                    <tr key={entry.employeeId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{entry.fullName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono text-slate-700">{entry.employeeCode}</span>
                          {' · '}
                          {entry.roleTitle}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        {!status ? (
                          <span className="text-slate-400 font-medium">Unmarked</span>
                        ) : (
                          <div className="space-y-0.5">
                            <span
                              className={`font-semibold ${
                                status === 'PRESENT'
                                  ? 'text-emerald-700'
                                  : status === 'HALF_DAY'
                                    ? 'text-amber-700'
                                    : status === 'ABSENT'
                                      ? 'text-red-700'
                                      : 'text-slate-900'
                              }`}
                            >
                              {status.replace('_', ' ')}
                            </span>
                            <p className="font-mono text-slate-500 tabular-nums">
                              Leave deducted: {leaveDeducted}
                            </p>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                          {(
                            [
                              { label: 'Present', value: 'PRESENT', sub: '0' },
                              { label: 'Half-Day', value: 'HALF_DAY', sub: '0.5' },
                              { label: 'Absent', value: 'ABSENT', sub: '1.0' },
                            ] as Array<{ label: string; value: EditableStatus; sub: string }>
                          ).map((opt) => {
                            const active = status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={markMutation.isPending}
                                onClick={() =>
                                  handleMarkStatus(
                                    entry.employeeId,
                                    entry.fullName,
                                    opt.value,
                                    entry.record?.reason ?? null,
                                  )
                                }
                                className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                  active
                                    ? opt.value === 'PRESENT'
                                      ? 'bg-emerald-700 text-white'
                                      : opt.value === 'HALF_DAY'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-red-700 text-white'
                                    : 'text-slate-700 hover:bg-white hover:text-slate-900'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[240px]">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={reasonValue}
                            onChange={(e) =>
                              setReasonDrafts((prev) => ({
                                ...prev,
                                [entry.employeeId]: e.target.value,
                              }))
                            }
                            placeholder="Optional reason (e.g., Sick leave, Late arrival)"
                            aria-label={`Reason for ${entry.fullName}`}
                            className="flex-1 min-h-[38px] px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                          />
                          {status &&
                            status !== 'WEEKLY_OFF' &&
                            reasonDrafts[entry.employeeId] !== undefined &&
                            reasonDrafts[entry.employeeId] !== (entry.record?.reason ?? '') && (
                              <button
                                type="button"
                                disabled={markMutation.isPending}
                                onClick={() =>
                                  handleMarkStatus(
                                    entry.employeeId,
                                    entry.fullName,
                                    status as EditableStatus,
                                    entry.record?.reason ?? null,
                                  )
                                }
                                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                              >
                                Save Note
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Shop Weekly Off Confirmation Dialog */}
      {isWeeklyOffModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="weekly-off-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <h2
              id="weekly-off-title"
              className="font-display text-lg font-semibold text-slate-900"
            >
              Confirm Shop Weekly Off
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              This will mark all <strong className="text-slate-900">{entries.length}</strong> active eligible employee(s) on{' '}
              <span className="font-mono font-semibold text-slate-900">{selectedDate}</span> as{' '}
              <span className="font-semibold">WEEKLY OFF</span> (deducting{' '}
              <span className="font-mono">1.0</span> paid leave). Staff already marked Absent or Weekly Off on this date will be skipped to avoid duplicate deductions.
            </p>

            <div className="mt-4">
              <label htmlFor="weekly-off-note" className="block text-xs font-medium text-slate-700">
                Note (Optional)
              </label>
              <input
                id="weekly-off-note"
                type="text"
                value={weeklyOffNote}
                onChange={(e) => setWeeklyOffNote(e.target.value)}
                placeholder="Shop Weekly Off"
                className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsWeeklyOffModalOpen(false)}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmWeeklyOff}
                disabled={weeklyOffMutation.isPending}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {weeklyOffMutation.isPending ? 'Applying...' : 'Confirm Weekly Off'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

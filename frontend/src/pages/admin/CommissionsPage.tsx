import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { CommissionRangePreset } from '../../../../shared/types';
import {
  useCommissionReport,
  useMarkCommissionPayoutMutation,
} from '../../hooks/useInvoices';
import { ApiClientError } from '../../services/api/client';
import { formatInr } from '../../utils/currency';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getWeekBounds(dateStr: string): { start: string; end: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = new Date(Date.UTC(y, m - 1, d + diffToMon));
  const end = new Date(Date.UTC(y, m - 1, d + diffToMon + 6));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function getMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = dateStr.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 0));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export function CommissionsPage() {
  const today = useMemo(() => todayIso(), []);
  const [preset, setPreset] = useState<CommissionRangePreset>('DAILY');
  const [startDate, setStartDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>(today);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const reportQuery = useCommissionReport({
    startDate,
    endDate,
    rangePreset: preset,
  });
  const payoutMutation = useMarkCommissionPayoutMutation();

  const applyPreset = (nextPreset: CommissionRangePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'DAILY') {
      setStartDate(today);
      setEndDate(today);
    } else if (nextPreset === 'WEEKLY') {
      const bounds = getWeekBounds(today);
      setStartDate(bounds.start);
      setEndDate(bounds.end);
    } else if (nextPreset === 'MONTHLY') {
      const bounds = getMonthBounds(today);
      setStartDate(bounds.start);
      setEndDate(bounds.end);
    }
  };

  const handleMarkPaid = async (
    employeeId: string,
    employeeName: string,
    payoutDate?: string,
  ) => {
    setFeedbackBanner(null);
    setErrorBanner(null);
    try {
      await payoutMutation.mutateAsync({
        employeeId,
        startDate: payoutDate || startDate,
        endDate: payoutDate || endDate,
        payoutDate,
      });
      setFeedbackBanner(
        `Marked pending commission as PAID for ${employeeName}${payoutDate ? ` (${payoutDate})` : ` (${startDate} to ${endDate})`}.`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof ApiClientError ? err.message : 'Unable to mark payout as paid.',
      );
    }
  };

  const report = reportQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Sales Commissions &amp; Daily Payouts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Commissions are tracked separately from monthly base salary and adjusted immediately on product returns.
          </p>
        </div>

        {/* Preset Filter Tabs */}
        <div
          role="group"
          aria-label="Commission date range presets"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
        >
          {(
            [
              { label: 'Today', value: 'DAILY' },
              { label: 'This Week', value: 'WEEKLY' },
              { label: 'This Month', value: 'MONTHLY' },
              { label: 'Custom', value: 'CUSTOM' },
            ] as Array<{ label: string; value: CommissionRangePreset }>
          ).map((tab) => {
            const active = preset === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => applyPreset(tab.value)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Date Range Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="comm-start" className="text-xs font-medium text-slate-600">
              From
            </label>
            <input
              id="comm-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset('CUSTOM');
                if (e.target.value) setStartDate(e.target.value);
              }}
              className="min-h-[38px] px-3 py-1.5 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="comm-end" className="text-xs font-medium text-slate-600">
              To
            </label>
            <input
              id="comm-end"
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset('CUSTOM');
                if (e.target.value) setEndDate(e.target.value);
              }}
              className="min-h-[38px] px-3 py-1.5 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <span className="text-xs font-mono text-slate-500">
          Range: {startDate} → {endDate}
        </span>
      </div>

      {/* Totals KPI Strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Net Sales Volume</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(report?.totals.netSalesPaise ?? 0)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Total Commission</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(report?.totals.totalCommissionPaise ?? 0)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Paid Out</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatInr(report?.totals.paidCommissionPaise ?? 0)}
          </dd>
        </div>
        <div className="p-5">
          <dt className="text-xs font-medium text-slate-500">Pending Payout</dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {formatInr(report?.totals.pendingCommissionPaise ?? 0)}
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

      {/* Employee Commission Summary Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Commission by Salesperson
          </h2>
        </div>

        {reportQuery.isLoading ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        ) : (report?.byEmployee ?? []).length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No sales or return commissions recorded for this date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Salesperson</th>
                  <th className="py-3 px-4 text-right">Bills / Returns</th>
                  <th className="py-3 px-4 text-right">Net Sales</th>
                  <th className="py-3 px-4 text-right">Earned</th>
                  <th className="py-3 px-4 text-right">Pending</th>
                  <th className="py-3 px-4 text-right">End-of-Day Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {(report?.byEmployee ?? []).map((row) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{row.employeeName}</p>
                      <p className="text-xs font-mono text-slate-500">{row.employeeCode}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {row.salesCount} sale(s) · {row.returnsCount} return(s)
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {formatInr(row.netSalesPaise)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatInr(row.commissionEarnedPaise)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.commissionPendingPaise !== 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }
                      >
                        {formatInr(row.commissionPendingPaise)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {row.commissionPendingPaise !== 0 ? (
                        <button
                          type="button"
                          disabled={payoutMutation.isPending}
                          onClick={() => handleMarkPaid(row.employeeId, row.employeeName)}
                          className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
                        >
                          Mark Paid
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-700">
                          Paid
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Daily Payout Breakdown & Ledger Entries */}
      {(report?.entries ?? []).length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Invoice Commission Ledger
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Net Sale</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {(report?.entries ?? []).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {entry.businessDate}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {entry.invoiceNumber ?? entry.invoiceId}
                    </td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                      {entry.employeeName ?? entry.employeeId}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          entry.entryType === 'RETURN_ADJUSTMENT'
                            ? 'font-semibold text-red-700'
                            : 'text-slate-700'
                        }
                      >
                        {entry.entryType === 'RETURN_ADJUSTMENT'
                          ? 'Return Adjustment'
                          : 'Sale Commission'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatInr(entry.saleAmountPaise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {entry.commissionPctSnapshot}%
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        entry.commissionAmountPaise < 0
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {entry.commissionAmountPaise >= 0
                        ? `+${formatInr(entry.commissionAmountPaise)}`
                        : formatInr(entry.commissionAmountPaise)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          entry.payoutStatus === 'PAID'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }
                      >
                        {entry.payoutStatus === 'PAID' ? 'Paid' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

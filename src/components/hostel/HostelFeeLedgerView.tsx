import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  IndianRupee,
  PlusCircle,
  Printer,
  Receipt,
  User,
  X,
} from 'lucide-react';
import type { AuthUser, SchoolSettings } from '../../types/school';
import { todayIsoDate } from '../../types/school';
import { hasUserPermission } from '../../types/erp';
import {
  formatReadableShortDate,
  type HostelFeeAdjustment,
  type HostelPaymentTransaction,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import { createHostelAdjustmentApi } from '../../services/erpApiClient';
import { exportReportToExcel, exportReportToPdf } from '../../utils/reportExporter';
import { fmtInr, statusBadgeClass } from './hostelUiUtils';

interface HostelFeeLedgerViewProps {
  authUser: AuthUser;
  summaries: StudentHostelSummary[];
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  settings: SchoolSettings;
  onOpenCollectFee: (studentId: string) => void;
  onOpenReceipt: (tx: HostelPaymentTransaction, photo?: string, phone?: string) => void;
  onRefreshData: () => Promise<void>;
}

export const HostelFeeLedgerView: React.FC<HostelFeeLedgerViewProps> = ({
  authUser,
  summaries,
  selectedStudentId,
  onSelectStudent,
  settings,
  onOpenCollectFee,
  onOpenReceipt,
  onRefreshData,
}) => {
  const canAdjust =
    authUser.role === 'super_admin' ||
    authUser.isDirectorOrPrincipal ||
    ((hasUserPermission(authUser, 'manage_hostel') || hasUserPermission(authUser, 'manage_fees')) &&
      hasUserPermission(authUser, 'edit'));

  const summary = useMemo(
    () => summaries.find((s) => s.studentId === selectedStudentId) || summaries[0] || null,
    [summaries, selectedStudentId]
  );

  const [monthFilter, setMonthFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjInstallmentId, setAdjInstallmentId] = useState('');
  const [adjType, setAdjType] = useState<HostelFeeAdjustment['type']>('Discount');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const filteredRows = useMemo(() => {
    if (!summary) return [];
    return summary.khataRows.filter((row) => {
      if (monthFilter && !row.date.startsWith(monthFilter)) return false;
      if (fromDate && row.date < fromDate) return false;
      if (toDate && row.date > toDate) return false;
      return true;
    });
  }, [summary, monthFilter, fromDate, toDate]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    setSavingAdj(true);
    setError('');
    setMessage('');
    try {
      const amt = Number(adjAmount);
      if (!Number.isFinite(amt) || amt === 0) {
        setError('Enter a valid non-zero amount.');
        setSavingAdj(false);
        return;
      }
      await createHostelAdjustmentApi({
        studentId: summary.studentId,
        installmentId: adjInstallmentId || undefined,
        type: adjType,
        amount: adjType === 'Extra Charge' ? Math.abs(amt) : adjType === 'Manual Adjustment' ? amt : Math.abs(amt),
        reason: adjReason.trim(),
        effectiveDate: todayIsoDate(),
      });
      await onRefreshData();
      setShowAdjModal(false);
      setAdjAmount('');
      setAdjReason('');
      setMessage('Fee adjustment recorded and ledger balance updated automatically.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply fee adjustment.');
    } finally {
      setSavingAdj(false);
    }
  };

  const buildExportPayload = () => {
    if (!summary) return null;
    const stuName = summary.student?.name || summary.latestAllocation?.studentName || 'Student';
    return {
      reportTitle: `Hostel Digital Khata / Fee Ledger — ${stuName}`,
      fileSlug: `Hostel_Khata_${stuName.replace(/[^A-Za-z0-9]/g, '_')}`,
      academicYear: summary.profile?.academicYear || settings.defaultSession || '2026-27',
      filterSummary: `Adm No: ${summary.student?.admissionNo || '-'} | Room: ${summary.latestAllocation?.roomNo || '-'} | Joined: ${summary.latestAllocation?.admittedOn || '-'}`,
      orientation: 'landscape' as const,
      kpis: [
        { label: 'Monthly Hostel Fee', value: fmtInr(summary.monthlyFee) },
        { label: 'Total Fees Generated', value: fmtInr(summary.totalGenerated) },
        { label: 'Total Amount Paid', value: fmtInr(summary.totalPaid) },
        { label: 'Total Pending Balance', value: fmtInr(summary.totalPending) },
        { label: 'Next Fee Cycle', value: formatReadableShortDate(summary.nextFeeDate) },
      ],
      sections: [
        {
          title: 'Running Balance Transaction Ledger (Digital Khata)',
          columns: ['Date', 'Type', 'Description', 'Fee Generated', 'Amount Paid', 'Running Balance', 'Receipt / Ref'],
          rows: filteredRows.map((r) => [
            formatReadableShortDate(r.date),
            r.entryType,
            r.description,
            r.feeGenerated > 0 ? fmtInr(r.feeGenerated) : '-',
            r.amountPaid > 0 ? fmtInr(r.amountPaid) : '-',
            fmtInr(r.runningBalance),
            r.receiptNo || r.statusTag || '-',
          ]),
        },
      ],
    };
  };

  if (summaries.length === 0 || !summary) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
        No hostel student fee accounts yet. Admit a student first to open their Digital Khata.
      </div>
    );
  }

  const stu = summary.student;
  const alloc = summary.latestAllocation;
  const photoUrl = summary.profile?.photoDataUrl;

  return (
    <div className="space-y-5">
      {/* Selector & Export Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-sm print:hidden">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <label className="text-xs font-bold uppercase text-slate-500 shrink-0">Student Khata:</label>
          <select
            value={summary.studentId}
            onChange={(e) => onSelectStudent(e.target.value)}
            className="w-full max-w-md rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800"
          >
            {summaries.map((s) => (
              <option key={s.studentId} value={s.studentId}>
                {s.student?.name || s.latestAllocation?.studentName} ({s.student?.admissionNo || '—'}) • Pending:{' '}
                {fmtInr(s.totalPending)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCollectFee(summary.studentId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <IndianRupee className="h-3.5 w-3.5" />
            Collect Fee
          </button>
          {canAdjust && (
            <button
              type="button"
              onClick={() => {
                setAdjInstallmentId(summary.installments[summary.installments.length - 1]?.id || '');
                setShowAdjModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Fee Adjustment
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const p = buildExportPayload();
              if (p) void exportReportToPdf(p, settings);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#133378]"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => {
              const p = buildExportPayload();
              if (p) exportReportToExcel(p, settings);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-700">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Student Khata Summary Header */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-slate-100 pb-4">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={stu?.name || 'Student'}
              className="h-20 w-20 rounded-2xl object-cover border-2 border-[#0B245B]/20 shrink-0"
            />
          ) : (
            <div className="h-20 w-20 rounded-2xl bg-slate-100 flex items-center justify-center text-[#0B245B] shrink-0">
              <User className="h-9 w-9" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-[#0B245B]">{stu?.name || alloc?.studentName}</h3>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusBadgeClass(
                  summary.overallStatus
                )}`}
              >
                {summary.overallStatus}
              </span>
              {summary.maxOverdueDays > 0 && (
                <span className="rounded-full bg-red-100 text-red-700 px-2.5 py-0.5 text-xs font-bold">
                  {summary.maxOverdueDays} day(s) overdue
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
              <span>Adm No: <strong>{stu?.admissionNo || '—'}</strong></span>
              <span>Class: <strong>{stu?.className || alloc?.className}</strong></span>
              <span>Room: <strong>{alloc?.roomNo || '—'} ({alloc?.bedNo || '—'})</strong></span>
              <span>Hostel Admission Date: <strong>{formatReadableShortDate(alloc?.admittedOn)}</strong></span>
              <span>Current Period: <strong>{summary.currentBillingPeriod}</strong></span>
            </div>
          </div>
        </div>

        {/* Carry-Forward + Totals Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">Monthly Fee</div>
            <div className="text-base font-extrabold text-slate-900 mt-0.5">{fmtInr(summary.monthlyFee)}</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">Total Generated</div>
            <div className="text-base font-extrabold text-[#0B245B] mt-0.5">{fmtInr(summary.totalGenerated)}</div>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <div className="text-[11px] text-emerald-700">Total Paid</div>
            <div className="text-base font-extrabold text-emerald-800 mt-0.5">{fmtInr(summary.totalPaid)}</div>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
            <div className="text-[11px] text-amber-800">Previous Pending</div>
            <div className="text-base font-extrabold text-amber-900 mt-0.5">{fmtInr(summary.previousPending)}</div>
          </div>
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-3">
            <div className="text-[11px] text-orange-800">Current Cycle Due</div>
            <div className="text-base font-extrabold text-orange-900 mt-0.5">{fmtInr(summary.currentCyclePending)}</div>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
            <div className="text-[11px] text-rose-700 font-semibold">Total Running Due</div>
            <div className="text-base font-extrabold text-rose-800 mt-0.5">{fmtInr(summary.totalPending)}</div>
          </div>
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3">
            <div className="text-[11px] text-blue-700">Next Billing Date</div>
            <div className="text-sm font-extrabold text-[#0B245B] mt-1">{formatReadableShortDate(summary.nextFeeDate)}</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white border border-slate-200 p-3.5 text-xs print:hidden">
        <span className="font-bold text-slate-600">Filter Khata:</span>
        <input
          type="month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5"
        />
        <span className="text-slate-400">or range:</span>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5"
        />
        <span className="text-slate-400">to</span>
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5"
        />
        {(monthFilter || fromDate || toDate) && (
          <button
            type="button"
            onClick={() => {
              setMonthFilter('');
              setFromDate('');
              setToDate('');
            }}
            className="text-xs font-semibold text-rose-600 hover:underline"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Digital Khata Running Balance Table */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-[#0B245B] text-white flex items-center justify-between">
          <h4 className="text-sm font-bold">Digital Khata — Running Balance Ledger</h4>
          <span className="text-xs text-amber-200">
            Last Payment: {summary.lastPaymentDate ? formatReadableShortDate(summary.lastPaymentDate) : 'None yet'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3.5 py-2.5 text-left font-bold">Date</th>
                <th className="px-3.5 py-2.5 text-left font-bold">Description</th>
                <th className="px-3.5 py-2.5 text-right font-bold">Fee Generated</th>
                <th className="px-3.5 py-2.5 text-right font-bold">Amount Paid</th>
                <th className="px-3.5 py-2.5 text-right font-bold">Running Balance</th>
                <th className="px-3.5 py-2.5 text-center font-bold print:hidden">Status / Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No ledger entries match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const tx = row.paymentId
                    ? summary.payments.find((p) => p.id === row.paymentId)
                    : undefined;
                  return (
                    <tr
                      key={row.id}
                      className={
                        row.entryType === 'Payment'
                          ? 'bg-emerald-50/40'
                          : row.entryType === 'Adjustment'
                            ? 'bg-amber-50/40'
                            : 'hover:bg-slate-50'
                      }
                    >
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                        {formatReadableShortDate(row.date)}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-800">
                        <div className="font-medium">{row.description}</div>
                        {row.receiptNo && (
                          <div className="text-[11px] text-emerald-700 font-semibold">
                            Receipt: {row.receiptNo} {row.transactionRef ? `• Ref: ${row.transactionRef}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {row.feeGenerated > 0 ? fmtInr(row.feeGenerated) : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                        {row.amountPaid > 0 ? fmtInr(row.amountPaid) : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-extrabold text-[#0B245B] whitespace-nowrap">
                        {fmtInr(row.runningBalance)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center whitespace-nowrap print:hidden">
                        {tx ? (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(tx, photoUrl, stu?.phone || alloc?.guardianPhone)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0B245B] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#133378]"
                          >
                            <Receipt className="h-3 w-3" />
                            Receipt
                          </button>
                        ) : (
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                              row.statusTag || ''
                            )}`}
                          >
                            {row.statusTag}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fee Adjustment Modal */}
      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveAdjustment}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h4 className="text-sm font-bold text-[#0B245B]">Add Authorized Fee Adjustment</h4>
              <button
                type="button"
                onClick={() => setShowAdjModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Apply to Installment</label>
                <select
                  value={adjInstallmentId}
                  onChange={(e) => setAdjInstallmentId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {summary.installments.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.monthLabel} — Pending: {fmtInr(inst.pendingAmount)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Adjustment Type</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as HostelFeeAdjustment['type'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="Discount">Discount (Reduces Fee)</option>
                  <option value="Scholarship">Scholarship (Reduces Fee)</option>
                  <option value="Late Fee Waiver">Late Fee Waiver</option>
                  <option value="Extra Charge">Extra Charge (Adds to Fee)</option>
                  <option value="Manual Adjustment">Manual Adjustment (+ or -)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Amount (₹)</label>
                <input
                  type="number"
                  step="1"
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Reason (Required for Audit Log) *</label>
                <input
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Sibling discount approved by Principal"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdjModal(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdj}
                className="rounded-xl bg-[#0B245B] px-4 py-2 text-xs font-bold text-white hover:bg-[#133378] disabled:opacity-60"
              >
                {savingAdj ? 'Applying...' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

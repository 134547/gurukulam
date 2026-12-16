import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Printer,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { HostelModuleData } from '../../types/erp';
import { hasUserPermission } from '../../types/erp';
import type { AuthUser, SchoolClass, SchoolSettings } from '../../types/school';
import { todayIsoDate } from '../../types/school';
import {
  DEFAULT_HOSTEL_FEE_SETTINGS,
  formatReadableShortDate,
  roundMoney,
  type HostelFeeSettings,
  type HostelPaymentMethod,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import {
  saveHostelFeeSettingsApi,
  updateHostelFeeRateApi,
} from '../../services/erpApiClient';
import { exportReportToExcel, exportReportToPdf } from '../../utils/reportExporter';
import { fmtInr, statusBadgeClass } from './hostelUiUtils';

// ============================================================================
// 1. COMPLETE HOSTEL FINANCIAL REPORTS (STUDENT / MONTHLY / YEARLY / CUSTOM)
// ============================================================================

interface HostelReportsViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  classes: SchoolClass[];
  settings: SchoolSettings;
}

export const HostelReportsView: React.FC<HostelReportsViewProps> = ({
  hostel,
  summaries,
  classes,
  settings,
}) => {
  const today = todayIsoDate();
  const [reportType, setReportType] = useState<'student' | 'monthly' | 'yearly' | 'custom'>('student');
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(today.slice(0, 4));
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);
  const [classFilter, setClassFilter] = useState('ALL');
  const [roomFilter, setRoomFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [studentFilter, setStudentFilter] = useState('ALL');

  const uniqueRooms = useMemo(() => {
    const s = new Set<string>();
    hostel.rooms.forEach((r) => s.add(r.roomNo));
    hostel.allocations.forEach((a) => a.roomNo && s.add(a.roomNo));
    return Array.from(s).sort();
  }, [hostel]);

  const filteredSummaries = useMemo(() => {
    return summaries.filter((s) => {
      if (studentFilter !== 'ALL' && s.studentId !== studentFilter) return false;
      if (classFilter !== 'ALL' && (s.student?.className || s.latestAllocation?.className) !== classFilter) {
        return false;
      }
      if (roomFilter !== 'ALL' && s.latestAllocation?.roomNo !== roomFilter) return false;
      if (statusFilter !== 'ALL' && s.overallStatus !== statusFilter) return false;
      return true;
    });
  }, [summaries, studentFilter, classFilter, roomFilter, statusFilter]);

  const monthlyReport = useMemo(() => {
    const insts = (hostel.installments || []).filter((i) => i.billingMonthKey === selectedMonth);
    const pays = (hostel.payments || []).filter((p) => p.paymentDate.startsWith(selectedMonth));
    const generated = roundMoney(insts.reduce((s, i) => s + i.netAmount, 0));
    const collected = roundMoney(pays.reduce((s, p) => s + p.amount, 0));
    const pending = roundMoney(insts.reduce((s, i) => s + i.pendingAmount, 0));
    const overdue = roundMoney(insts.filter((i) => i.status === 'Overdue').reduce((s, i) => s + i.pendingAmount, 0));
    const byMethod = ['Cash', 'UPI', 'Bank Transfer', 'Other'].map((m) => ({
      method: m,
      count: pays.filter((p) => p.method === m).length,
      amount: roundMoney(pays.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0)),
    }));
    return { insts, pays, generated, collected, pending, overdue, byMethod };
  }, [hostel, selectedMonth]);

  const yearlyReport = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => `${selectedYear}-${String(idx + 1).padStart(2, '0')}`);
    const rows = months.map((ym) => {
      const insts = (hostel.installments || []).filter((i) => i.billingMonthKey === ym);
      const pays = (hostel.payments || []).filter((p) => p.paymentDate.startsWith(ym));
      const exps = (hostel.expenses || []).filter((e) => e.date.startsWith(ym));
      return {
        month: ym,
        generated: roundMoney(insts.reduce((s, i) => s + i.netAmount, 0)),
        collected: roundMoney(pays.reduce((s, p) => s + p.amount, 0)),
        pending: roundMoney(insts.reduce((s, i) => s + i.pendingAmount, 0)),
        expenses: roundMoney(exps.reduce((s, e) => s + e.amount, 0)),
        admissions: (hostel.allocations || []).filter((a) => a.admittedOn.startsWith(ym)).length,
      };
    });
    return {
      rows,
      totalGenerated: roundMoney(rows.reduce((s, r) => s + r.generated, 0)),
      totalCollected: roundMoney(rows.reduce((s, r) => s + r.collected, 0)),
      totalPending: roundMoney(rows.reduce((s, r) => s + r.pending, 0)),
      totalExpenses: roundMoney(rows.reduce((s, r) => s + r.expenses, 0)),
    };
  }, [hostel, selectedYear]);

  const customReport = useMemo(() => {
    const allowedIds = new Set(filteredSummaries.map((s) => s.studentId));
    const payments = (hostel.payments || []).filter(
      (p) => allowedIds.has(p.studentId) && p.paymentDate >= startDate && p.paymentDate <= endDate
    );
    const installments = (hostel.installments || []).filter(
      (i) => allowedIds.has(i.studentId) && i.periodStart >= startDate && i.periodStart <= endDate
    );
    return {
      payments,
      installments,
      totalGenerated: roundMoney(installments.reduce((s, i) => s + i.netAmount, 0)),
      totalCollected: roundMoney(payments.reduce((s, p) => s + p.amount, 0)),
      totalPending: roundMoney(installments.reduce((s, i) => s + i.pendingAmount, 0)),
    };
  }, [hostel, filteredSummaries, startDate, endDate]);

  const buildPayload = () => {
    if (reportType === 'student') {
      const totGen = roundMoney(filteredSummaries.reduce((s, x) => s + x.totalGenerated, 0));
      const totPaid = roundMoney(filteredSummaries.reduce((s, x) => s + x.totalPaid, 0));
      const totPen = roundMoney(filteredSummaries.reduce((s, x) => s + x.totalPending, 0));
      return {
        reportTitle: 'Hostel Student Fee Summary & Outstanding Report',
        fileSlug: 'Hostel_Student_Report',
        academicYear: settings.defaultSession || '2026-27',
        filterSummary: `Class: ${classFilter} | Room: ${roomFilter} | Status: ${statusFilter}`,
        orientation: 'landscape' as const,
        kpis: [
          { label: 'Students Included', value: String(filteredSummaries.length) },
          { label: 'Total Fees Generated', value: fmtInr(totGen) },
          { label: 'Total Collected', value: fmtInr(totPaid) },
          { label: 'Total Pending', value: fmtInr(totPen) },
        ],
        sections: [
          {
            title: 'Student-Wise Hostel Fee Ledger Summary',
            columns: ['Student Name', 'Adm No', 'Class', 'Room', 'Joined On', 'Monthly Fee', 'Generated', 'Paid', 'Pending', 'Status'],
            rows: filteredSummaries.map((s) => [
              s.student?.name || s.latestAllocation?.studentName || '-',
              s.student?.admissionNo || '-',
              s.student?.className || s.latestAllocation?.className || '-',
              s.latestAllocation?.roomNo || '-',
              formatReadableShortDate(s.latestAllocation?.admittedOn),
              fmtInr(s.monthlyFee),
              fmtInr(s.totalGenerated),
              fmtInr(s.totalPaid),
              fmtInr(s.totalPending),
              s.overallStatus,
            ]),
          },
        ],
      };
    }

    if (reportType === 'monthly') {
      return {
        reportTitle: `Monthly Hostel Financial Report — ${selectedMonth}`,
        fileSlug: `Hostel_Monthly_Report_${selectedMonth}`,
        academicYear: settings.defaultSession || '2026-27',
        filterSummary: `Billing & Collection Month: ${selectedMonth}`,
        orientation: 'landscape' as const,
        kpis: [
          { label: 'Fees Generated', value: fmtInr(monthlyReport.generated) },
          { label: 'Fees Collected', value: fmtInr(monthlyReport.collected) },
          { label: 'Pending Dues', value: fmtInr(monthlyReport.pending) },
          { label: 'Overdue Fees', value: fmtInr(monthlyReport.overdue) },
        ],
        sections: [
          {
            title: 'Payment Method Breakdown',
            columns: ['Payment Method', 'Receipts Count', 'Total Amount'],
            rows: monthlyReport.byMethod.map((m) => [m.method, m.count, fmtInr(m.amount)]),
          },
          {
            title: 'Monthly Receipts Collected',
            columns: ['Receipt No', 'Date', 'Student', 'Room', 'Method', 'Amount', 'Received By'],
            rows: monthlyReport.pays.map((p) => [
              p.receiptNo,
              formatReadableShortDate(p.paymentDate),
              p.studentName,
              p.roomNo,
              p.method,
              fmtInr(p.amount),
              p.receivedBy,
            ]),
          },
        ],
      };
    }

    if (reportType === 'yearly') {
      return {
        reportTitle: `Yearly Hostel Financial Report — ${selectedYear}`,
        fileSlug: `Hostel_Yearly_Report_${selectedYear}`,
        academicYear: selectedYear,
        filterSummary: `Calendar / Financial Year ${selectedYear}`,
        orientation: 'landscape' as const,
        kpis: [
          { label: 'Annual Generated', value: fmtInr(yearlyReport.totalGenerated) },
          { label: 'Annual Collected', value: fmtInr(yearlyReport.totalCollected) },
          { label: 'Annual Pending', value: fmtInr(yearlyReport.totalPending) },
          { label: 'Annual Expenses', value: fmtInr(yearlyReport.totalExpenses) },
        ],
        sections: [
          {
            title: 'Month-by-Month Hostel Financial Summary',
            columns: ['Month', 'Admissions', 'Fees Generated', 'Fees Collected', 'Pending Balance', 'Hostel Expenses'],
            rows: yearlyReport.rows.map((r) => [
              r.month,
              r.admissions,
              fmtInr(r.generated),
              fmtInr(r.collected),
              fmtInr(r.pending),
              fmtInr(r.expenses),
            ]),
          },
        ],
      };
    }

    return {
      reportTitle: `Custom Hostel Financial Report (${startDate} to ${endDate})`,
      fileSlug: `Hostel_Custom_Report_${startDate}_to_${endDate}`,
      academicYear: settings.defaultSession || '2026-27',
      filterSummary: `Range: ${startDate} to ${endDate} | Class: ${classFilter} | Room: ${roomFilter} | Status: ${statusFilter}`,
      orientation: 'landscape' as const,
      kpis: [
        { label: 'Fees Generated (Range)', value: fmtInr(customReport.totalGenerated) },
        { label: 'Fees Collected (Range)', value: fmtInr(customReport.totalCollected) },
        { label: 'Pending Dues (Range)', value: fmtInr(customReport.totalPending) },
        { label: 'Receipts Count', value: String(customReport.payments.length) },
      ],
      sections: [
        {
          title: 'Filtered Payment Transactions',
          columns: ['Receipt No', 'Date', 'Student', 'Class', 'Room', 'Method', 'Amount', 'Balance After'],
          rows: customReport.payments.map((p) => [
            p.receiptNo,
            formatReadableShortDate(p.paymentDate),
            p.studentName,
            p.className,
            p.roomNo,
            p.method,
            fmtInr(p.amount),
            fmtInr(p.remainingBalance),
          ]),
        },
      ],
    };
  };

  return (
    <div className="space-y-5">
      {/* Report Type Tabs & Export Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-sm print:hidden">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['student', 'Student Reports'],
              ['monthly', 'Monthly Report'],
              ['yearly', 'Yearly Report'],
              ['custom', 'Custom Date & Filter Report'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportType(id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                reportType === id ? 'bg-[#0B245B] text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void exportReportToPdf(buildPayload(), settings)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#133378]"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel(buildPayload(), settings)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Download Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Dynamic Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs print:hidden">
        {reportType === 'monthly' && (
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600">Select Month:</span>
            <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5" />
          </div>
        )}
        {reportType === 'yearly' && (
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600">Select Year:</span>
            <input type="number" min={2020} max={2035} value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 w-28" />
          </div>
        )}
        {(reportType === 'student' || reportType === 'custom') && (
          <>
            {reportType === 'custom' && (
              <>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
                <span className="text-slate-400">to</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
              </>
            )}
            <select value={studentFilter} onChange={(e) => setStudentFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
              <option value="ALL">All Students</option>
              {summaries.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.student?.name || s.latestAllocation?.studentName}
                </option>
              ))}
            </select>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
              <option value="ALL">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
            <select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
              <option value="ALL">All Rooms</option>
              {uniqueRooms.map((r) => (
                <option key={r} value={r}>Room {r}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5">
              <option value="ALL">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Unpaid">Unpaid</option>
            </select>
          </>
        )}
      </div>

      {/* Report Content Tables */}
      {reportType === 'student' && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B245B] text-white">
                <tr>
                  <th className="px-3 py-2.5 text-left">Student</th>
                  <th className="px-3 py-2.5 text-left">Class / Room</th>
                  <th className="px-3 py-2.5 text-right">Monthly Fee</th>
                  <th className="px-3 py-2.5 text-right">Generated</th>
                  <th className="px-3 py-2.5 text-right">Collected</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSummaries.map((s) => (
                  <tr key={s.studentId}>
                    <td className="px-3 py-2 font-bold text-slate-900">
                      {s.student?.name || s.latestAllocation?.studentName}
                      <div className="text-[10px] text-slate-500 font-normal">{s.student?.admissionNo || '—'}</div>
                    </td>
                    <td className="px-3 py-2">{s.student?.className || s.latestAllocation?.className} • Room {s.latestAllocation?.roomNo || '—'}</td>
                    <td className="px-3 py-2 text-right">{fmtInr(s.monthlyFee)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{fmtInr(s.totalGenerated)}</td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">{fmtInr(s.totalPaid)}</td>
                    <td className="px-3 py-2 text-right font-extrabold text-rose-700">{fmtInr(s.totalPending)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(s.overallStatus)}`}>{s.overallStatus}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportType === 'monthly' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-slate-500">Generated ({selectedMonth})</div><div className="text-xl font-extrabold text-[#0B245B]">{fmtInr(monthlyReport.generated)}</div></div>
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-emerald-700">Collected ({selectedMonth})</div><div className="text-xl font-extrabold text-emerald-700">{fmtInr(monthlyReport.collected)}</div></div>
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-rose-700">Pending ({selectedMonth})</div><div className="text-xl font-extrabold text-rose-700">{fmtInr(monthlyReport.pending)}</div></div>
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-red-700">Overdue</div><div className="text-xl font-extrabold text-red-700">{fmtInr(monthlyReport.overdue)}</div></div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <h4 className="text-xs font-bold uppercase text-[#0B245B] mb-2.5">Payment Method Breakdown</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {monthlyReport.byMethod.map((m) => (
                <div key={m.method} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="font-bold text-slate-700">{m.method}</div>
                  <div className="text-base font-extrabold text-[#0B245B] mt-1">{fmtInr(m.amount)}</div>
                  <div className="text-[11px] text-slate-500">{m.count} receipt(s)</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {reportType === 'yearly' && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B245B] text-white">
                <tr>
                  <th className="px-3 py-2.5 text-left">Month</th>
                  <th className="px-3 py-2.5 text-center">Admissions</th>
                  <th className="px-3 py-2.5 text-right">Generated</th>
                  <th className="px-3 py-2.5 text-right">Collected</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                  <th className="px-3 py-2.5 text-right">Hostel Expenses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearlyReport.rows.map((r) => (
                  <tr key={r.month}>
                    <td className="px-3 py-2 font-bold text-slate-900">{r.month}</td>
                    <td className="px-3 py-2 text-center">{r.admissions}</td>
                    <td className="px-3 py-2 text-right font-semibold">{fmtInr(r.generated)}</td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">{fmtInr(r.collected)}</td>
                    <td className="px-3 py-2 text-right font-bold text-rose-700">{fmtInr(r.pending)}</td>
                    <td className="px-3 py-2 text-right text-amber-800">{fmtInr(r.expenses)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportType === 'custom' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-slate-500">Generated in Range</div><div className="text-lg font-extrabold text-[#0B245B]">{fmtInr(customReport.totalGenerated)}</div></div>
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-emerald-700">Collected in Range</div><div className="text-lg font-extrabold text-emerald-700">{fmtInr(customReport.totalCollected)}</div></div>
            <div className="rounded-xl bg-white border border-slate-200 p-4"><div className="text-xs text-rose-700">Pending in Range</div><div className="text-lg font-extrabold text-rose-700">{fmtInr(customReport.totalPending)}</div></div>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-[#0B245B] text-white">
                <tr>
                  <th className="px-3 py-2.5 text-left">Receipt</th>
                  <th className="px-3 py-2.5 text-left">Date</th>
                  <th className="px-3 py-2.5 text-left">Student</th>
                  <th className="px-3 py-2.5 text-left">Method</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customReport.payments.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">No payments in selected date range.</td></tr>
                ) : (
                  customReport.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-bold text-[#0B245B]">{p.receiptNo}</td>
                      <td className="px-3 py-2">{formatReadableShortDate(p.paymentDate)}</td>
                      <td className="px-3 py-2 font-semibold">{p.studentName} ({p.roomNo})</td>
                      <td className="px-3 py-2">{p.method}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">{fmtInr(p.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. HOSTEL FEE SETTINGS (ALL 14 SETTINGS + STUDENT-SPECIFIC FEE + AUDIT LOG)
// ============================================================================

interface HostelSettingsViewProps {
  authUser: AuthUser;
  hostel: HostelModuleData;
  onRefreshData: () => Promise<void>;
}

export const HostelSettingsView: React.FC<HostelSettingsViewProps> = ({
  authUser,
  hostel,
  onRefreshData,
}) => {
  const canEdit =
    authUser.role === 'super_admin' ||
    authUser.isDirectorOrPrincipal ||
    hasUserPermission(authUser, 'manage_settings') ||
    (hasUserPermission(authUser, 'manage_hostel') && hasUserPermission(authUser, 'edit'));

  const initial: HostelFeeSettings = {
    ...DEFAULT_HOSTEL_FEE_SETTINGS,
    ...(hostel.feeSettings || {}),
  };

  const [form, setForm] = useState<HostelFeeSettings>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Student-Specific Monthly Fee Rate Change (Effective Date — preserves past bills!)
  const activeAllocs = hostel.allocations.filter((a) => a.status === 'Active');
  const [rateAllocId, setRateAllocId] = useState(activeAllocs[0]?.id || '');
  const [newMonthlyFee, setNewMonthlyFee] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(todayIsoDate());
  const [rateNote, setRateNote] = useState('');
  const [savingRate, setSavingRate] = useState(false);

  const toggleMethod = (m: HostelPaymentMethod) => {
    setForm((prev) => {
      const exists = prev.enabledPaymentMethods.includes(m);
      const next = exists
        ? prev.enabledPaymentMethods.filter((x) => x !== m)
        : [...prev.enabledPaymentMethods, m];
      return { ...prev, enabledPaymentMethods: next.length > 0 ? next : ['Cash'] };
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      await saveHostelFeeSettingsApi(form);
      await onRefreshData();
      setMsg('All 14 Hostel Fee Settings saved & applied cleanly.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save hostel settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateAllocId || !newMonthlyFee) return;
    setSavingRate(true);
    setMsg('');
    setErr('');
    try {
      await updateHostelFeeRateApi(rateAllocId, {
        monthlyFee: Number(newMonthlyFee),
        effectiveDate,
        note: rateNote || 'Student-specific monthly hostel fee updated',
      });
      await onRefreshData();
      setNewMonthlyFee('');
      setRateNote('');
      setMsg('Student-specific monthly fee updated from effective date (past generated bills preserved).');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to update student fee rate.');
    } finally {
      setSavingRate(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-700">{msg}</div>}
      {err && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">{err}</div>}

      {/* Core Hostel Fee Settings Form */}
      <form onSubmit={handleSaveSettings} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-[#0B245B]" />
            <div>
              <h3 className="text-sm font-extrabold text-[#0B245B]">Hostel Fee & Billing Configuration (All 14 Controls)</h3>
              <p className="text-[11px] text-slate-500">Controls automatic admission-date billing, grace period, late fees, discounts, receipts & reminders.</p>
            </div>
          </div>
          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-4 py-2 text-xs font-bold text-white hover:bg-[#133378] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-bold text-slate-700">1. Default Monthly Hostel Fee (₹)</label>
            <input
              type="number"
              disabled={!canEdit}
              value={form.defaultMonthlyFee}
              onChange={(e) => setForm({ ...form, defaultMonthlyFee: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">2. Billing Mode (Individual Admission Date)</label>
            <input
              disabled
              value="Admission-Date Monthly Anniversary (Automatic)"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600 font-semibold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">3. Grace Period (Days before Overdue)</label>
            <input
              type="number"
              min={0}
              max={60}
              disabled={!canEdit}
              value={form.gracePeriodDays}
              onChange={(e) => setForm({ ...form, gracePeriodDays: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">4. Late Fee Type & Amount (₹)</label>
            <div className="mt-1 flex gap-2">
              <select
                disabled={!canEdit}
                value={form.lateFeeType}
                onChange={(e) => setForm({ ...form, lateFeeType: e.target.value as 'fixed' | 'per_day' })}
                className="rounded-lg border border-slate-300 px-2 py-2"
              >
                <option value="fixed">Fixed</option>
                <option value="per_day">Per Day</option>
              </select>
              <input
                type="number"
                min={0}
                disabled={!canEdit}
                value={form.lateFeeAmount}
                onChange={(e) => setForm({ ...form, lateFeeAmount: Number(e.target.value) })}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700">5. Max Discount Limit (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              disabled={!canEdit}
              value={form.maxDiscountPercent}
              onChange={(e) => setForm({ ...form, maxDiscountPercent: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">6. Receipt Prefix & Next Sequence No</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                disabled={!canEdit}
                value={form.receiptPrefix}
                onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value })}
                className="rounded-lg border border-slate-300 px-2.5 py-2 font-bold"
              />
              <input
                type="number"
                disabled={!canEdit}
                value={form.receiptNextNumber}
                onChange={(e) => setForm({ ...form, receiptNextNumber: Number(e.target.value) })}
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700">7. Financial Year</label>
            <input
              disabled={!canEdit}
              value={form.financialYear}
              onChange={(e) => setForm({ ...form, financialYear: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">8. Upcoming Reminder Lead Days</label>
            <input
              type="number"
              min={0}
              max={30}
              disabled={!canEdit}
              value={form.reminderDaysBefore}
              onChange={(e) => setForm({ ...form, reminderDaysBefore: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">9. Currency Format</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input disabled={!canEdit} value={form.currencySymbol} onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2" />
              <input disabled={!canEdit} value={form.currencyCode} onChange={(e) => setForm({ ...form, currencyCode: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2" />
            </div>
          </div>
        </div>

        {/* Toggle Switches */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs pt-2 border-t border-slate-100">
          {(
            [
              ['autoGenerateEnabled', 'Auto Monthly Billing'],
              ['lateFeeEnabled', 'Enable Late Fee'],
              ['discountEnabled', 'Enable Discounts'],
              ['scholarshipEnabled', 'Enable Scholarship'],
              ['allowFeeAdjustments', 'Allow Fee Adjustments'],
              ['stopBillingOnLeave', 'Stop Billing on Leave'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={Boolean(form[key])}
                onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                className="h-4 w-4 rounded text-[#0B245B]"
              />
              <span className="font-semibold text-slate-800">{label}</span>
            </label>
          ))}
        </div>

        {/* Payment Methods */}
        <div className="text-xs space-y-2">
          <div className="font-bold text-slate-700">10. Enabled Payment Methods</div>
          <div className="flex flex-wrap gap-2">
            {(['Cash', 'UPI', 'Bank Transfer', 'Other'] as HostelPaymentMethod[]).map((m) => (
              <label key={m} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={form.enabledPaymentMethods.includes(m)}
                  onChange={() => toggleMethod(m)}
                />
                <span className="font-semibold">{m}</span>
              </label>
            ))}
          </div>
        </div>

        {/* WhatsApp Reminder Template */}
        <div className="text-xs">
          <label className="font-bold text-slate-700">
            11. WhatsApp Fee Reminder Template (Variables: {'{student_name}'}, {'{pending_amount}'}, {'{fee_month}'}, {'{due_date}'}, {'{school_name}'})
          </label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={form.whatsappTemplate}
            onChange={(e) => setForm({ ...form, whatsappTemplate: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
          />
        </div>
      </form>

      {/* Student-Specific Monthly Fee Override (Effective Date) */}
      {canEdit && activeAllocs.length > 0 && (
        <form onSubmit={handleSaveStudentRate} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[#0B245B]" />
            <div>
              <h4 className="text-sm font-bold text-[#0B245B]">Student-Specific Monthly Hostel Fee Change (Effective Date)</h4>
              <p className="text-[11px] text-slate-500">Applies only to future cycles starting on/after the Effective Date — never silently alters past generated bills.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select value={rateAllocId} onChange={(e) => setRateAllocId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">
              {activeAllocs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.studentName} (Room {a.roomNo}) — Current: ₹{a.monthlyHostelFee}/mo
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min={0}
              value={newMonthlyFee}
              onChange={(e) => setNewMonthlyFee(e.target.value)}
              placeholder="New Monthly Fee (₹)"
              className="rounded-lg border border-slate-300 px-3 py-2 font-bold"
            />
            <input
              type="date"
              required
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              type="submit"
              disabled={savingRate}
              className="rounded-xl bg-[#0B245B] px-4 py-2 font-bold text-white hover:bg-[#133378] disabled:opacity-60"
            >
              {savingRate ? 'Updating...' : 'Apply Effective Rate'}
            </button>
          </div>
          <input
            value={rateNote}
            onChange={(e) => setRateNote(e.target.value)}
            placeholder="Reason / Approval note for fee rate change..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </form>
      )}

      {/* Hostel Financial Audit Log */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <h4 className="text-sm font-bold text-[#0B245B]">
            Hostel Financial & Profile Audit Trail ({(hostel.auditLogs || []).length})
          </h4>
        </div>
        {(hostel.auditLogs || []).length === 0 ? (
          <p className="text-xs text-slate-500">No hostel audit events recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
            {(hostel.auditLogs || []).slice(0, 60).map((log) => (
              <div key={log.id} className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold text-slate-900">{log.action}</span>
                  <span className="text-[11px] text-slate-500">{log.timestamp}</span>
                </div>
                <div className="text-slate-700 mt-0.5">{log.details}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  By {log.actorName} ({log.actorDesignation})
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

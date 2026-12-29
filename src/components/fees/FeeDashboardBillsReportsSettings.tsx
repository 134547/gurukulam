import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  Save,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ClassFeeConfig,
  SchoolSettings,
  StudentRecord,
} from '../../types/school';
import { normalizeClassName, todayIsoDate } from '../../types/school';
import {
  ACADEMIC_MONTHS,
  type SchoolBillStatus,
  type SchoolFeeBillKind,
  type SchoolFeeModuleData,
  type SchoolFeeModuleSettings,
  type SchoolFeePaymentRecord,
} from '../../types/schoolFee';
import {
  billStatusBadgeClass,
  downloadCombinedFeeBillPdf,
  downloadCsvFile,
  fmtFeeDate,
  fmtInr2,
} from './schoolFeeUtils';
import { buildWhatsAppUrl } from '../../utils/smsUiHelpers';
import { AdmissionAutoBillingCard } from './AdmissionAutoBillingCard';

// =========================================================================
// 1. FEE DASHBOARD VIEW
// =========================================================================

interface FeeDashboardViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  schoolName?: string;
  onDataUpdated?: () => Promise<void> | void;
  onGoToTab: (tab: string) => void;
  onOpenClassFeeSettings?: (className: string) => void;
  onOpenStudentLedger: (studentId: string) => void;
  onOpenReceipt: (payment: SchoolFeePaymentRecord) => void;
}

export const FeeDashboardView: React.FC<FeeDashboardViewProps> = ({
  students,
  schoolFees,
  orderedClasses,
  schoolName,
  onDataUpdated,
  onGoToTab,
  onOpenClassFeeSettings,
  onOpenStudentLedger,
  onOpenReceipt,
}) => {
  const stats = useMemo(() => {
    const monthlyBilled = schoolFees.monthlyBills.reduce((s, b) => s + b.feeDue, 0);
    const monthlyPaid = schoolFees.payments
      .filter((p) => p.status === 'Confirmed' && p.billKind === 'monthly')
      .reduce((s, p) => s + p.amount, 0);
    const monthlyPending = schoolFees.monthlyBills.reduce((s, b) => s + b.remainingBalance, 0);

    const externalBilled = schoolFees.externalBills.reduce((s, b) => s + b.totalAmount, 0);
    const externalPaid = schoolFees.externalBills.reduce((s, b) => s + b.paidAmount, 0);
    const externalPending = schoolFees.externalBills.reduce((s, b) => s + b.balanceAmount, 0);

    const totalCollected = monthlyPaid + externalPaid;
    const totalPending = monthlyPending + externalPending;
    const confirmedPayments = schoolFees.payments.filter((p) => p.status === 'Confirmed');

    const pendingStudentIds = new Set<string>();
    schoolFees.monthlyBills.forEach((b) => {
      if (b.remainingBalance > 0) pendingStudentIds.add(b.studentId);
    });
    schoolFees.externalBills.forEach((b) => {
      if (b.balanceAmount > 0) pendingStudentIds.add(b.studentId);
    });

    return {
      monthlyBilled,
      monthlyPaid,
      monthlyPending,
      externalBilled,
      externalPaid,
      externalPending,
      totalCollected,
      totalPending,
      confirmedCount: confirmedPayments.length,
      pendingStudentsCount: pendingStudentIds.size,
      recentPayments: confirmedPayments.slice(0, 8),
    };
  }, [schoolFees]);

  const classBreakdown = useMemo(() => {
    return orderedClasses.map((cls) => {
      const clsStudents = students.filter((s) => normalizeClassName(s.className) === cls);
      const mBills = schoolFees.monthlyBills.filter((b) => normalizeClassName(b.className) === cls);
      const eBills = schoolFees.externalBills.filter((b) => normalizeClassName(b.className) === cls);
      const monthlyDue = mBills.reduce((s, b) => s + b.remainingBalance, 0);
      const externalDue = eBills.reduce((s, b) => s + b.balanceAmount, 0);
      const collected = schoolFees.payments
        .filter((p) => p.status === 'Confirmed' && normalizeClassName(p.className) === cls)
        .reduce((s, p) => s + p.amount, 0);
      return {
        className: cls,
        studentsCount: clsStudents.length,
        collected,
        monthlyDue,
        externalDue,
        totalDue: monthlyDue + externalDue,
      };
    });
  }, [orderedClasses, students, schoolFees]);

  const [stuQuery, setStuQuery] = useState('');
  const [stuStatusFilter, setStuStatusFilter] = useState<'ALL' | 'Paid' | 'Partially Paid' | 'Pending'>('ALL');
  const [stuClassFilter, setStuClassFilter] = useState('ALL');

  const studentFeeSummary = useMemo(() => {
    const q = stuQuery.trim().toLowerCase();
    return students
      .map((stu) => {
        const mBills = schoolFees.monthlyBills.filter((b) => b.studentId === stu.id);
        const eBills = schoolFees.externalBills.filter((b) => b.studentId === stu.id);
        const totalFee =
          mBills.reduce((s, b) => s + (b.feeDue || 0), 0) +
          eBills.reduce((s, b) => s + (b.totalAmount || 0), 0);
        const paidFee = schoolFees.payments
          .filter((p) => p.studentId === stu.id && p.status === 'Confirmed')
          .reduce((s, p) => s + (p.amount || 0), 0);
        const remainingFee = Math.max(
          0,
          mBills.reduce((s, b) => s + (b.remainingBalance || 0), 0) +
            eBills.reduce((s, b) => s + (b.balanceAmount || 0), 0)
        );
        const status: 'Paid' | 'Partially Paid' | 'Pending' =
          totalFee > 0 && remainingFee === 0
            ? 'Paid'
            : paidFee > 0 && remainingFee > 0
              ? 'Partially Paid'
              : totalFee === 0 && paidFee > 0
                ? 'Paid'
                : 'Pending';
        return { stu, totalFee, paidFee, remainingFee, status };
      })
      .filter((row) => {
        if (stuClassFilter !== 'ALL' && normalizeClassName(row.stu.className) !== stuClassFilter) {
          return false;
        }
        if (stuStatusFilter !== 'ALL' && row.status !== stuStatusFilter) return false;
        if (!q) return true;
        return `${row.stu.name} ${row.stu.admissionNo} ${row.stu.className} ${row.stu.rollNo}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const c = a.stu.className.localeCompare(b.stu.className, undefined, { numeric: true });
        if (c !== 0) return c;
        return (a.stu.rollNo || '').localeCompare(b.stu.rollNo || '', undefined, { numeric: true }) || a.stu.name.localeCompare(b.stu.name);
      });
  }, [students, schoolFees, stuQuery, stuStatusFilter, stuClassFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Fee Dashboard</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live overview of Monthly School Fees, External Fees (Dress, Books, Stationery), Collections &amp; Pending Dues
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onGoToTab('fee-settings')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" />
            Class-Wise Single Bills
          </button>
          <button
            type="button"
            onClick={() => onGoToTab('generate-bills')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate Fee Bills
          </button>
          <button
            type="button"
            onClick={() => onGoToTab('record-payments')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
          >
            <IndianRupee className="w-3.5 h-3.5" />
            Record Payment
          </button>
          <button
            type="button"
            onClick={() => onGoToTab('external-fees')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0b245b] cursor-pointer"
          >
            + External Fee
          </button>
        </div>
      </div>

      {/* Admission-Date Auto Monthly Fee Add & Father SMS */}
      <AdmissionAutoBillingCard
        schoolName={schoolName}
        onDataUpdated={onDataUpdated}
        onOpenStudentLedger={onOpenStudentLedger}
      />

      {/* Top 4 Combined KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#0b245b] text-white rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
            Total Collected
          </div>
          <div className="mt-1.5 font-display text-2xl font-black tabular-nums">
            {fmtInr2(stats.totalCollected)}
          </div>
          <div className="text-[11px] text-[#fff1b8] mt-1">
            {stats.confirmedCount} confirmed receipt(s)
          </div>
        </div>
        <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
            Combined Pending
          </div>
          <div className="mt-1.5 font-display text-2xl font-black text-rose-600 tabular-nums">
            {fmtInr2(stats.totalPending)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {stats.pendingStudentsCount} student(s) with dues
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Monthly Fee Balance
          </div>
          <div className="mt-1.5 font-display text-2xl font-black text-[#0b245b] tabular-nums">
            {fmtInr2(stats.monthlyPending)}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
            Paid: {fmtInr2(stats.monthlyPaid)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            External Fee Balance
          </div>
          <div className="mt-1.5 font-display text-2xl font-black text-amber-700 tabular-nums">
            {fmtInr2(stats.externalPending)}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
            Paid: {fmtInr2(stats.externalPaid)} of {fmtInr2(stats.externalBilled)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Payments */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-black text-[#0b245b]">Recent Confirmed Payments</h3>
            <button
              type="button"
              onClick={() => onGoToTab('payment-history')}
              className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {stats.recentPayments.length === 0 ? (
              <div className="py-8 text-center text-slate-400">No payments recorded yet.</div>
            ) : (
              stats.recentPayments.map((p) => (
                <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenStudentLedger(p.studentId)}
                      className="font-bold text-[#0f1b33] hover:text-[#0b245b] hover:underline uppercase truncate block cursor-pointer"
                    >
                      {p.studentName}
                    </button>
                    <div className="text-[11px] text-slate-500 truncate">
                      {p.receiptNo} · {p.monthsLabel} · {p.method}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black text-emerald-700 tabular-nums">{fmtInr2(p.amount)}</div>
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(p)}
                      className="text-[10px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                    >
                      Receipt
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Class-wise Summary */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-black text-[#0b245b]">Class-Wise Collection &amp; Dues</h3>
            <button
              type="button"
              onClick={() => onGoToTab('pending-report')}
              className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
            >
              Pending report
            </button>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="py-2 px-4">Class</th>
                  <th className="py-2 px-2 text-center">Students</th>
                  <th className="py-2 px-3 text-right">Collected</th>
                  <th className="py-2 px-3 text-right">Pending</th>
                  <th className="py-2 px-4 text-right">Bills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classBreakdown.map((c) => (
                  <tr key={c.className} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-bold text-[#0b245b]">
                      <button
                        type="button"
                        onClick={() => onOpenClassFeeSettings?.(c.className)}
                        className="hover:underline text-left cursor-pointer"
                      >
                        {c.className}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-center tabular-nums">{c.studentsCount}</td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-700 tabular-nums">
                      {fmtInr2(c.collected)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-rose-600 tabular-nums">
                      {fmtInr2(c.totalDue)}
                    </td>
                    <td className="py-2 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenClassFeeSettings?.(c.className)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#0b245b] hover:text-white text-[11px] font-bold text-[#0b245b] transition-colors cursor-pointer"
                      >
                        Single Bills
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* All Students Fees Overview Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-[#0b245b]">
              All Students Fee Status ({studentFeeSummary.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Remaining Fees = Total Billed Fees − Total Paid Fees (Paid, Partially Paid &amp; Pending)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stuQuery}
                onChange={(e) => setStuQuery(e.target.value)}
                placeholder="Search name / admission no..."
                className="h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 text-xs w-48"
              />
            </div>
            <select
              value={stuClassFilter}
              onChange={(e) => setStuClassFilter(e.target.value)}
              className="h-8 px-2 rounded-lg border border-slate-200 text-xs font-bold text-[#0b245b]"
            >
              <option value="ALL">All Classes</option>
              {orderedClasses.map((cn) => (
                <option key={cn} value={cn}>
                  {cn}
                </option>
              ))}
            </select>
            <select
              value={stuStatusFilter}
              onChange={(e) => setStuStatusFilter(e.target.value as 'ALL' | 'Paid' | 'Partially Paid' | 'Pending')}
              className="h-8 px-2 rounded-lg border border-slate-200 text-xs font-bold text-[#0b245b]"
            >
              <option value="ALL">All Status</option>
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Pending">Pending</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-3">Adm No</th>
                <th className="py-2.5 px-3">Class / Roll</th>
                <th className="py-2.5 px-3 text-right">Total Fees</th>
                <th className="py-2.5 px-3 text-right">Paid Fees</th>
                <th className="py-2.5 px-3 text-right">Remaining</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {studentFeeSummary.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                studentFeeSummary.map(({ stu, totalFee, paidFee, remainingFee, status }) => (
                  <tr key={stu.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-[#0b245b]">{stu.name}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{stu.admissionNo || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {stu.className} · Roll {stu.rollNo || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-700">
                      {fmtInr2(totalFee)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">
                      {fmtInr2(paidFee)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-rose-600">
                      {fmtInr2(remainingFee)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${billStatusBadgeClass(
                          status
                        )}`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenStudentLedger(stu.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold hover:bg-[#081b45] cursor-pointer"
                      >
                        Ledger / Pay
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. GENERATE FEE BILLS VIEW
// =========================================================================

interface GenerateFeeBillsViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  classMonthlyMap: Map<string, number>;
  initialStudentId?: string;
  onGenerateBills: (payload: {
    mode: 'single' | 'class' | 'all';
    studentId?: string;
    className?: string;
    session: string;
    months: string[];
    billDate: string;
    feeDueOverride?: number | null;
    combineSelectedMonths: boolean;
    carryForwardPreviousBalance: boolean;
    notes?: string;
  }) => Promise<{ createdCount: number; skippedCount: number }>;
}

export const GenerateFeeBillsView: React.FC<GenerateFeeBillsViewProps> = ({
  students,
  schoolFees,
  orderedClasses,
  classMonthlyMap,
  initialStudentId,
  onGenerateBills,
}) => {
  const [mode, setMode] = useState<'single' | 'class' | 'all'>(initialStudentId ? 'single' : 'single');
  const [studentQuery, setStudentQuery] = useState('');
  const [studentId, setStudentId] = useState(initialStudentId || students[0]?.id || '');
  const [className, setClassName] = useState(orderedClasses[0] || '');
  const [session, setSession] = useState(schoolFees.settings.defaultSession || '2026–27');
  const [selectedMonths, setSelectedMonths] = useState<string[]>([
    new Date().toLocaleString('en-US', { month: 'long' }),
  ]);
  const [billDate, setBillDate] = useState(todayIsoDate());
  const [combineSelectedMonths, setCombineSelectedMonths] = useState(false);
  const [carryForward, setCarryForward] = useState(schoolFees.settings.carryForwardPreviousBalance);
  const [feeDueOverride, setFeeDueOverride] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleMonth = (m: string) => {
    setSelectedMonths((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students.filter((s) =>
      !q ? true : `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className}`.toLowerCase().includes(q)
    );
  }, [students, studentQuery]);

  const previewTargets = useMemo(() => {
    if (mode === 'single') return students.filter((s) => s.id === studentId);
    if (mode === 'class') return students.filter((s) => normalizeClassName(s.className) === className);
    return students;
  }, [mode, students, studentId, className]);

  const getStudentRate = (s: StudentRecord): number => {
    const ov = schoolFees.settings.studentMonthlyOverrides?.[s.id];
    if (ov !== undefined && Number.isFinite(Number(ov))) return Number(ov);
    return classMonthlyMap.get(normalizeClassName(s.className)) || 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMonths.length === 0) return;
    setSubmitting(true);
    try {
      await onGenerateBills({
        mode,
        studentId: mode === 'single' ? studentId : undefined,
        className: mode === 'class' ? className : undefined,
        session: session.trim() || schoolFees.settings.defaultSession,
        months: selectedMonths,
        billDate,
        feeDueOverride: mode === 'single' && feeDueOverride.trim() !== '' ? Number(feeDueOverride) : null,
        combineSelectedMonths,
        carryForwardPreviousBalance: carryForward,
        notes: notes.trim(),
      });
      setFeeDueOverride('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Generate Fee Bills</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Generate monthly school fee bills for an individual student, an entire class, or all students. Duplicate month bills are automatically prevented.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-5 text-xs">
        {/* Generation Mode */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'single', label: 'Single Student' },
              { id: 'class', label: 'Whole Class (Batch)' },
              { id: 'all', label: 'All School Students' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-4 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
                mode === opt.id
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Target Selector */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {mode === 'single' && (
            <div className="md:col-span-2 space-y-1.5">
              <label className="block font-bold text-slate-600">Select Student *</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Search student..."
                  className="h-10 px-3 rounded-xl border border-slate-200"
                />
                <select
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white font-bold"
                >
                  {filteredStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.className} (₹{getStudentRate(s)}/mo)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode === 'class' && (
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-600 mb-1.5">Select Class *</label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-bold"
              >
                {orderedClasses.map((c) => (
                  <option key={c} value={c}>
                    {c} ({students.filter((s) => normalizeClassName(s.className) === c).length} students · Default ₹
                    {classMonthlyMap.get(c) || 0}/mo)
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'all' && (
            <div className="md:col-span-2 flex items-center px-4 py-2 rounded-xl bg-blue-50 border border-blue-200 text-[#0b245b] font-semibold">
              Will generate bills for all {students.length} students using each student&apos;s individual monthly fee (or class default). Students with ₹0 fee or already billed for the month are skipped automatically.
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-600 mb-1.5">Academic Session *</label>
            <input
              type="text"
              required
              value={session}
              onChange={(e) => setSession(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold"
            />
          </div>
        </div>

        {/* Month Selection Chips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-600">Select Month(s) *</label>
            <span className="text-[11px] text-slate-500">{selectedMonths.length} selected</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ACADEMIC_MONTHS.map((m) => {
              const active = selectedMonths.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMonth(m)}
                  className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        {/* Options */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Bill Date</label>
            <input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200"
            />
          </div>
          {mode === 'single' && (
            <div>
              <label className="block font-bold text-slate-600 mb-1">
                Custom Fee Amount (Optional override)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={feeDueOverride}
                onChange={(e) => setFeeDueOverride(e.target.value)}
                placeholder="Leave blank for student/class monthly rate"
                className="w-full h-10 px-3 rounded-xl border border-slate-200"
              />
            </div>
          )}
          <div>
            <label className="block font-bold text-slate-600 mb-1">Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional bill remark..."
              className="w-full h-10 px-3 rounded-xl border border-slate-200"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={carryForward}
              onChange={(e) => setCarryForward(e.target.checked)}
              className="rounded border-slate-300"
            />
            Carry forward unpaid Previous Balance on new bill
          </label>
          {selectedMonths.length > 1 && (
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={combineSelectedMonths}
                onChange={(e) => setCombineSelectedMonths(e.target.checked)}
                className="rounded border-slate-300"
              />
              Combine selected months into 1 bill (e.g. August, September, October)
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="text-slate-600">
            Target students: <strong className="text-[#0b245b]">{previewTargets.length}</strong> · Months:{' '}
            <strong className="text-[#0b245b]">{selectedMonths.join(', ') || 'None'}</strong>
          </div>
          <button
            type="submit"
            disabled={submitting || selectedMonths.length === 0 || previewTargets.length === 0}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white font-extrabold cursor-pointer disabled:opacity-60"
          >
            <FileText className="w-4 h-4 text-[#e5a91f]" />
            {submitting ? 'Generating Bills...' : 'Generate Fee Bill(s)'}
          </button>
        </div>
      </form>
    </div>
  );
};

// =========================================================================
// 3. ALL FEE BILLS VIEW
// =========================================================================

interface AllFeeBillsViewProps {
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  onOpenBillDetail: (kind: SchoolFeeBillKind, billId: string) => void;
  onOpenPayBill: (kind: SchoolFeeBillKind, billId: string) => void;
  onOpenStudentLedger: (studentId: string) => void;
  onDeleteBill: (billId: string) => Promise<void>;
}

export const AllFeeBillsView: React.FC<AllFeeBillsViewProps> = ({
  schoolFees,
  orderedClasses,
  onOpenBillDetail,
  onOpenPayBill,
  onOpenStudentLedger,
  onDeleteBill,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SchoolBillStatus>('ALL');

  const months = useMemo(() => {
    const s = new Set<string>();
    schoolFees.monthlyBills.forEach((b) => b.month && s.add(b.month));
    return Array.from(s);
  }, [schoolFees.monthlyBills]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schoolFees.monthlyBills.filter((b) => {
      if (classFilter !== 'ALL' && b.className !== classFilter) return false;
      if (monthFilter !== 'ALL' && b.month !== monthFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (q) {
        const hay = `${b.billNo} ${b.studentName} ${b.admissionNo} ${b.className} ${b.month}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schoolFees.monthlyBills, search, classFilter, monthFilter, statusFilter]);

  const handleCsv = () => {
    downloadCsvFile(
      `All_Fee_Bills_${todayIsoDate()}.csv`,
      ['Bill No', 'Date', 'Student', 'Adm No', 'Class', 'Session', 'Month', 'Fee Due', 'Prev Balance', 'Total Due', 'Paid', 'Remaining', 'Status'],
      filtered.map((b) => [
        b.billNo,
        b.billDate,
        b.studentName,
        b.admissionNo,
        b.className,
        b.session,
        b.month,
        b.feeDue,
        b.previousBalance,
        b.totalAmountDue,
        b.amountPaid,
        b.remainingBalance,
        b.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">All Fee Bills</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete register of all generated monthly school fee bills ({filtered.length} shown)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, adm no, bill no..."
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs"
        />
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Classes</option>
          {orderedClasses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SchoolBillStatus)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Status</option>
          <option value="Pending">Pending</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Paid">Paid</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4">Bill No / Date</th>
                <th className="py-3 px-3">Student</th>
                <th className="py-3 px-3">Month / Session</th>
                <th className="py-3 px-3 text-right">Fee Due</th>
                <th className="py-3 px-3 text-right">Prev Bal</th>
                <th className="py-3 px-3 text-right">Total Due</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Remaining</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No monthly fee bills found. Go to &ldquo;Generate Fee Bills&rdquo; to create bills.
                  </td>
                </tr>
              ) : (
                filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenBillDetail('monthly', b.id)}
                        className="font-bold text-[#0b245b] hover:underline cursor-pointer"
                      >
                        {b.billNo}
                      </button>
                      <div className="text-[11px] text-slate-500">{fmtFeeDate(b.billDate)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => onOpenStudentLedger(b.studentId)}
                        className="font-bold text-[#0f1b33] hover:text-[#0b245b] hover:underline uppercase cursor-pointer"
                      >
                        {b.studentName}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {b.admissionNo || '—'} · {b.className}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">{b.month}</div>
                      <div className="text-[11px] text-slate-500">{b.session}</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">{fmtInr2(b.feeDue)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-slate-500">
                      {fmtInr2(b.previousBalance)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold">
                      {fmtInr2(b.totalAmountDue)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                      {fmtInr2(b.amountPaid)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-extrabold text-[#0f1b33]">
                      {fmtInr2(b.remainingBalance)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${billStatusBadgeClass(
                          b.status
                        )}`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {b.remainingBalance > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenPayBill('monthly', b.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenBillDetail('monthly', b.id)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          Open
                        </button>
                        {b.amountPaid === 0 && (
                          <button
                            type="button"
                            onClick={() => onDeleteBill(b.id)}
                            title="Delete unpaid bill"
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. MONTHLY COLLECTION REPORT VIEW
// =========================================================================

interface MonthlyCollectionReportViewProps {
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
}

export const MonthlyCollectionReportView: React.FC<MonthlyCollectionReportViewProps> = ({
  schoolFees,
  orderedClasses,
}) => {
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');

  const confirmedPayments = useMemo(
    () =>
      schoolFees.payments.filter((p) => {
        if (p.status !== 'Confirmed') return false;
        if (sessionFilter !== 'ALL' && p.session !== sessionFilter) return false;
        if (classFilter !== 'ALL' && p.className !== classFilter) return false;
        return true;
      }),
    [schoolFees.payments, sessionFilter, classFilter]
  );

  const byMonth = useMemo(() => {
    const map = new Map<
      string,
      { ym: string; monthlyAmt: number; externalAmt: number; cash: number; upiBank: number; count: number }
    >();
    for (const p of confirmedPayments) {
      const ym = p.date.slice(0, 7);
      const cur = map.get(ym) || { ym, monthlyAmt: 0, externalAmt: 0, cash: 0, upiBank: 0, count: 0 };
      if (p.billKind === 'monthly') cur.monthlyAmt += p.amount;
      else cur.externalAmt += p.amount;
      if (p.method === 'Cash') cur.cash += p.amount;
      else cur.upiBank += p.amount;
      cur.count += 1;
      map.set(ym, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.ym.localeCompare(a.ym));
  }, [confirmedPayments]);

  const grandTotal = confirmedPayments.reduce((s, p) => s + p.amount, 0);
  const cashTotal = confirmedPayments.filter((p) => p.method === 'Cash').reduce((s, p) => s + p.amount, 0);
  const digitalTotal = grandTotal - cashTotal;

  const exportCsv = () => {
    downloadCsvFile(
      `Monthly_Collection_Report_${todayIsoDate()}.csv`,
      ['Month (YYYY-MM)', 'Transactions', 'Monthly Fee', 'External Fee', 'Cash', 'UPI / Bank / Other', 'Total Collected'],
      byMonth.map((r) => [
        r.ym,
        r.count,
        r.monthlyAmt,
        r.externalAmt,
        r.cash,
        r.upiBank,
        r.monthlyAmt + r.externalAmt,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">
            Monthly Collection Report
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Month-wise breakdown of confirmed Monthly Fee &amp; External Fee collections by payment method
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Total Confirmed Collection</div>
          <div className="mt-1.5 text-2xl font-black text-[#0b245b] tabular-nums">{fmtInr2(grandTotal)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Cash Collection</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">{fmtInr2(cashTotal)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">UPI / Bank / Cheque</div>
          <div className="mt-1.5 text-2xl font-black text-indigo-700 tabular-nums">{fmtInr2(digitalTotal)}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={sessionFilter}
          onChange={(e) => setSessionFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Sessions</option>
          <option value={schoolFees.settings.defaultSession}>{schoolFees.settings.defaultSession}</option>
        </select>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Classes</option>
          {orderedClasses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4">Month</th>
                <th className="py-3 px-3 text-center">Receipts</th>
                <th className="py-3 px-3 text-right">Monthly Fee</th>
                <th className="py-3 px-3 text-right">External Fee</th>
                <th className="py-3 px-3 text-right">Cash</th>
                <th className="py-3 px-3 text-right">UPI / Bank</th>
                <th className="py-3 px-4 text-right">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {byMonth.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No confirmed payments found for this filter.
                  </td>
                </tr>
              ) : (
                byMonth.map((r) => (
                  <tr key={r.ym} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-[#0b245b]">{r.ym}</td>
                    <td className="py-3 px-3 text-center tabular-nums">{r.count}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{fmtInr2(r.monthlyAmt)}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{fmtInr2(r.externalAmt)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-emerald-700">{fmtInr2(r.cash)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-indigo-700">{fmtInr2(r.upiBank)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-black text-[#0f1b33]">
                      {fmtInr2(r.monthlyAmt + r.externalAmt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. PENDING FEE REPORT VIEW
// =========================================================================

interface PendingFeeReportViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  settings: SchoolSettings;
  onOpenStudentLedger: (studentId: string) => void;
  onOpenCombinedBill: (studentId: string) => void;
}

export const PendingFeeReportView: React.FC<PendingFeeReportViewProps> = ({
  students,
  schoolFees,
  orderedClasses,
  settings,
  onOpenStudentLedger,
  onOpenCombinedBill,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<'all' | 'monthly' | 'external'>('all');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .map((s) => {
        const monthlyPending = schoolFees.monthlyBills
          .filter((b) => b.studentId === s.id)
          .reduce((acc, b) => acc + b.remainingBalance, 0);
        const externalPending = schoolFees.externalBills
          .filter((b) => b.studentId === s.id)
          .reduce((acc, b) => acc + b.balanceAmount, 0);
        const totalPending = monthlyPending + externalPending;
        return {
          student: s,
          normClass: normalizeClassName(s.className),
          monthlyPending,
          externalPending,
          totalPending,
        };
      })
      .filter((r) => {
        if (typeFilter === 'monthly' && r.monthlyPending <= 0) return false;
        if (typeFilter === 'external' && r.externalPending <= 0) return false;
        if (typeFilter === 'all' && r.totalPending <= 0) return false;
        if (classFilter !== 'ALL' && r.normClass !== classFilter) return false;
        if (q) {
          const hay = `${r.student.name} ${r.student.admissionNo} ${r.student.rollNo} ${r.normClass}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.totalPending - a.totalPending);
  }, [students, schoolFees, search, classFilter, typeFilter]);

  const totalOut = rows.reduce((s, r) => s + r.totalPending, 0);

  const exportCsv = () => {
    downloadCsvFile(
      `Pending_Fee_Report_${todayIsoDate()}.csv`,
      ['Student', 'Admission No', 'Class', 'Parent Phone', 'Monthly Pending', 'External Pending', 'Total Outstanding'],
      rows.map((r) => [
        r.student.name,
        r.student.admissionNo || r.student.rollNo || '',
        r.normClass,
        r.student.phone || '',
        r.monthlyPending,
        r.externalPending,
        r.totalPending,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Pending Fee Report</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {rows.length} student(s) with outstanding balance · Total Pending:{' '}
            <strong className="text-rose-600">{fmtInr2(totalOut)}</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student or adm no..."
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs"
        />
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="ALL">All Classes</option>
          {orderedClasses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | 'monthly' | 'external')}
          className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
        >
          <option value="all">All Pending Dues</option>
          <option value="monthly">Monthly Fee Dues Only</option>
          <option value="external">External Fee Dues Only</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-3">Class</th>
                <th className="py-3 px-3">Parent Phone</th>
                <th className="py-3 px-3 text-right">Monthly Pending</th>
                <th className="py-3 px-3 text-right">External Pending</th>
                <th className="py-3 px-3 text-right">Total Outstanding</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-emerald-700 font-bold">
                    No pending dues found for this filter!
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.student.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0f1b33] uppercase">{r.student.name}</div>
                      <div className="text-[11px] text-slate-500">
                        Adm: {r.student.admissionNo || r.student.rollNo || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-semibold">{r.normClass}</td>
                    <td className="py-3 px-3 text-slate-600">{r.student.phone || '—'}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-rose-600 font-semibold">
                      {fmtInr2(r.monthlyPending)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-amber-700 font-semibold">
                      {fmtInr2(r.externalPending)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-black text-rose-700">
                      {fmtInr2(r.totalPending)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenStudentLedger(r.student.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Ledger
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCombinedBill(r.student.id)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          Bill
                        </button>
                        {(() => {
                          const phone = (r.student.phone || '').replace(/\D/g, '');
                          const msg = `Dear Parent, school fee reminder for ${r.student.name} (${r.normClass}) at ${settings.schoolName}: Monthly Due ${fmtInr2(r.monthlyPending)}, External Due ${fmtInr2(r.externalPending)}, Total Outstanding ${fmtInr2(r.totalPending)}. Kindly clear the dues. Thank you.`;
                          const href = phone
                            ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(msg)}`
                            : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                          return (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp Reminder"
                              className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white inline-flex items-center cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 6. FEE SETTINGS VIEW (Class-Wise Single Bills + External Combine + Rules)
// =========================================================================

interface FeeSettingsViewProps {
  students: StudentRecord[];
  orderedClasses: string[];
  classFees: ClassFeeConfig[];
  schoolFees: SchoolFeeModuleData;
  settings: SchoolSettings;
  selectedClassFilter?: string;
  onSelectClassFilter?: (cls: string) => void;
  onOpenCombinedBill: (studentId: string) => void;
  onOpenStudentLedger: (studentId: string) => void;
  onOpenGenerateBillForStudent: (studentId: string) => void;
  onCreateExternalFee: (payload: {
    studentId: string;
    date: string;
    session: string;
    items: Array<{ name: string; amount: number; quantity?: number }>;
    notes?: string;
  }) => Promise<void>;
  onSaveClassFees: (items: Array<{ className: string; monthlyFee: number; annualFee: number; totalFee: number; notes?: string }>) => Promise<void>;
  onSaveSchoolFeeSettings: (payload: Partial<SchoolFeeModuleSettings>) => Promise<void>;
  onSaveStudentMonthlyFee: (
    studentId: string,
    monthlyFee: number | null | undefined,
    reminder?: { enabled?: boolean; dayOfMonth?: number | null }
  ) => Promise<void>;
}

interface QuickExternalDraftItem {
  name: string;
  amount: string;
  quantity: string;
}

export const FeeSettingsView: React.FC<FeeSettingsViewProps> = ({
  students,
  orderedClasses,
  classFees,
  schoolFees,
  settings,
  selectedClassFilter,
  onSelectClassFilter,
  onOpenCombinedBill,
  onOpenStudentLedger,
  onOpenGenerateBillForStudent,
  onCreateExternalFee,
  onSaveClassFees,
  onSaveSchoolFeeSettings,
  onSaveStudentMonthlyFee,
}) => {
  const [defaultSession, setDefaultSession] = useState(schoolFees.settings.defaultSession);
  const [monthlyBillPrefix, setMonthlyBillPrefix] = useState(schoolFees.settings.monthlyBillPrefix);
  const [externalBillPrefix, setExternalBillPrefix] = useState(schoolFees.settings.externalBillPrefix);
  const [receiptPrefix, setReceiptPrefix] = useState(schoolFees.settings.receiptPrefix);
  const [carryForward, setCarryForward] = useState(schoolFees.settings.carryForwardPreviousBalance);
  const [globalReminderDay, setGlobalReminderDay] = useState<string>(
    schoolFees.settings.globalMonthlyReminderDay ? String(schoolFees.settings.globalMonthlyReminderDay) : ''
  );
  const [savingRules, setSavingRules] = useState(false);

  const classFeeMap = useMemo(() => {
    const map = new Map<string, ClassFeeConfig>();
    classFees.forEach((c) => map.set(normalizeClassName(c.className), c));
    return map;
  }, [classFees]);

  const [classDrafts, setClassDrafts] = useState<
    Record<string, { monthlyFee: string; annualFee: string; notes: string }>
  >(() => {
    const init: Record<string, { monthlyFee: string; annualFee: string; notes: string }> = {};
    orderedClasses.forEach((cn) => {
      const cfg = classFeeMap.get(cn);
      init[cn] = {
        monthlyFee: String(cfg?.monthlyFee ?? 0),
        annualFee: String(cfg?.annualFee ?? 0),
        notes: cfg?.notes ?? '',
      };
    });
    return init;
  });
  const [savingClasses, setSavingClasses] = useState(false);

  // Class-wise student filter & search
  const firstPopulatedClass = useMemo(
    () =>
      orderedClasses.find((cls) =>
        students.some((s) => normalizeClassName(s.className) === cls)
      ) ||
      orderedClasses[0] ||
      'ALL',
    [orderedClasses, students]
  );
  const [localClassFilter, setLocalClassFilter] = useState<string>(firstPopulatedClass);
  const activeClassFilter = selectedClassFilter || localClassFilter;
  const setActiveClassFilter = (cls: string) => {
    setLocalClassFilter(cls);
    onSelectClassFilter?.(cls);
  };

  const [stuSearch, setStuSearch] = useState('');
  const [stuDrafts, setStuDrafts] = useState<Record<string, string>>({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  // Quick Add External Fee modal (to combine external fees directly with student's bill)
  const [extModalStudent, setExtModalStudent] = useState<StudentRecord | null>(null);
  const [extDate, setExtDate] = useState(todayIsoDate());
  const [extSession, setExtSession] = useState(schoolFees.settings.defaultSession || '2026–27');
  const [extItems, setExtItems] = useState<QuickExternalDraftItem[]>([
    { name: '', amount: '', quantity: '1' },
  ]);
  const [extNotes, setExtNotes] = useState('');
  const [savingExt, setSavingExt] = useState(false);

  const openQuickExternalModal = (student: StudentRecord) => {
    setExtModalStudent(student);
    setExtDate(todayIsoDate());
    setExtSession(schoolFees.settings.defaultSession || '2026–27');
    setExtItems([{ name: '', amount: '', quantity: '1' }]);
    setExtNotes('');
  };

  const addExtPreset = (preset: { name: string; defaultAmount: number }) => {
    setExtItems((prev) => {
      if (prev.length === 1 && !prev[0].name.trim() && !prev[0].amount.trim()) {
        return [{ name: preset.name, amount: String(preset.defaultAmount), quantity: '1' }];
      }
      return [...prev, { name: preset.name, amount: String(preset.defaultAmount), quantity: '1' }];
    });
  };

  const extModalTotal = useMemo(
    () =>
      extItems.reduce(
        (sum, it) =>
          sum + Math.max(0, Number(it.amount) || 0) * Math.max(1, Math.round(Number(it.quantity) || 1)),
        0
      ),
    [extItems]
  );

  const handleSaveQuickExternal = async (openBillAfter: boolean) => {
    if (!extModalStudent) return;
    const cleaned = extItems
      .map((it) => ({
        name: it.name.trim(),
        amount: Math.max(0, Number(it.amount) || 0),
        quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
      }))
      .filter((it) => it.name && it.amount > 0);
    if (cleaned.length === 0) return;

    setSavingExt(true);
    try {
      const targetId = extModalStudent.id;
      await onCreateExternalFee({
        studentId: targetId,
        date: extDate,
        session: extSession,
        items: cleaned,
        notes: extNotes.trim(),
      });
      setExtModalStudent(null);
      if (openBillAfter) {
        onOpenCombinedBill(targetId);
      }
    } finally {
      setSavingExt(false);
    }
  };

  const classStudentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    students.forEach((s) => {
      const cn = normalizeClassName(s.className);
      counts.set(cn, (counts.get(cn) || 0) + 1);
    });
    return counts;
  }, [students]);

  const classWiseStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return students
      .filter((s) => {
        if (activeClassFilter !== 'ALL' && normalizeClassName(s.className) !== activeClassFilter) {
          return false;
        }
        if (!q) return true;
        return `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className} ${s.phone || ''}`
          .toLowerCase()
          .includes(q);
      })
      .map((student) => {
        const normCls = normalizeClassName(student.className);
        const classDefault = classFeeMap.get(normCls)?.monthlyFee ?? 0;
        const savedCustom = schoolFees.settings.studentMonthlyOverrides?.[student.id];

        const mBills = schoolFees.monthlyBills.filter((b) => b.studentId === student.id);
        const eBills = schoolFees.externalBills.filter((b) => b.studentId === student.id);
        const cPayments = schoolFees.payments.filter(
          (p) => p.studentId === student.id && p.status === 'Confirmed'
        );

        const monthlyTotal = mBills.reduce((s, b) => s + b.totalAmountDue, 0);
        const monthlyPaid = mBills.reduce((s, b) => s + b.amountPaid, 0);
        const monthlyBal = mBills.reduce((s, b) => s + b.remainingBalance, 0);

        const externalTotal = eBills.reduce((s, b) => s + b.totalAmount, 0);
        const externalPaid = eBills.reduce((s, b) => s + b.paidAmount, 0);
        const externalBal = eBills.reduce((s, b) => s + b.balanceAmount, 0);

        const combinedTotal = monthlyTotal + externalTotal;
        const combinedPaid = monthlyPaid + externalPaid;
        const combinedBal = monthlyBal + externalBal;

        const extItemsSummary = eBills
          .flatMap((b) => (b.items.length > 0 ? b.items.map((it) => it.name) : [b.itemsSummary]))
          .filter(Boolean);

        return {
          student,
          normCls,
          classDefault,
          savedCustom,
          mBills,
          eBills,
          cPayments,
          monthlyTotal,
          monthlyPaid,
          monthlyBal,
          externalTotal,
          externalPaid,
          externalBal,
          combinedTotal,
          combinedPaid,
          combinedBal,
          extItemsSummary,
        };
      });
  }, [students, activeClassFilter, stuSearch, classFeeMap, schoolFees]);

  const activeClassStats = useMemo(() => {
    const monthlyDue = classWiseStudents.reduce((s, r) => s + r.monthlyBal, 0);
    const externalDue = classWiseStudents.reduce((s, r) => s + r.externalBal, 0);
    const totalCollected = classWiseStudents.reduce((s, r) => s + r.combinedPaid, 0);
    const totalBilled = classWiseStudents.reduce((s, r) => s + r.combinedTotal, 0);
    const classRate =
      activeClassFilter !== 'ALL' ? (classFeeMap.get(activeClassFilter)?.monthlyFee ?? 0) : null;
    return {
      count: classWiseStudents.length,
      classRate,
      monthlyDue,
      externalDue,
      totalCollected,
      totalBilled,
      totalPending: monthlyDue + externalDue,
    };
  }, [classWiseStudents, activeClassFilter, classFeeMap]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await onSaveSchoolFeeSettings({
        defaultSession: defaultSession.trim(),
        monthlyBillPrefix: monthlyBillPrefix.trim().toUpperCase(),
        externalBillPrefix: externalBillPrefix.trim().toUpperCase(),
        receiptPrefix: receiptPrefix.trim().toUpperCase(),
        carryForwardPreviousBalance: carryForward,
        globalMonthlyReminderDay:
          globalReminderDay.trim() === ''
            ? null
            : Math.max(1, Math.min(28, Math.round(Number(globalReminderDay) || 0))),
      });
    } finally {
      setSavingRules(false);
    }
  };

  const handleSaveAllClasses = async () => {
    setSavingClasses(true);
    try {
      const payload = orderedClasses.map((cn) => {
        const d = classDrafts[cn] || { monthlyFee: '0', annualFee: '0', notes: '' };
        const m = Math.max(0, Number(d.monthlyFee) || 0);
        const a = Math.max(0, Number(d.annualFee) || 0);
        return {
          className: cn,
          monthlyFee: m,
          annualFee: a,
          totalFee: Math.round((m * 12 + a) * 100) / 100,
          notes: d.notes.trim(),
        };
      });
      await onSaveClassFees(payload);
    } finally {
      setSavingClasses(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">
          Fee Settings &amp; Class-Wise Single Student Bills
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Select any class to set student monthly fees, combine External Fees (Dress, Books, Stationery etc.), and print or download each student&apos;s single combined fee bill with complete hisab.
        </p>
      </div>

      {/* 1. CLASS-WISE STUDENT FEE REGISTER & COMBINED SINGLE BILLS */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-[#0b245b]">
                1. Class-Wise Student Billing &amp; Combined Fee Statement (Pura Hisab)
              </h3>
              <p className="text-[11px] text-slate-500">
                Choose a class below to view every student&apos;s Monthly Fee + External Fee together, attach extra items, adjust custom monthly rate, or print/PDF a single combined bill.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeClassFilter}
                onChange={(e) => setActiveClassFilter(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0b245b]"
              >
                <option value="ALL">All Classes ({students.length})</option>
                {orderedClasses.map((cn) => (
                  <option key={cn} value={cn}>
                    {cn} ({classStudentCounts.get(cn) || 0})
                  </option>
                ))}
              </select>
              <div className="relative w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={stuSearch}
                  onChange={(e) => setStuSearch(e.target.value)}
                  placeholder="Search student / adm / phone..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Quick Class Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveClassFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeClassFilter === 'ALL'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({students.length})
            </button>
            {orderedClasses.map((cn) => {
              const cnt = classStudentCounts.get(cn) || 0;
              if (cnt === 0) return null;
              const active = activeClassFilter === cn;
              return (
                <button
                  key={cn}
                  type="button"
                  onClick={() => setActiveClassFilter(cn)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0b245b] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cn} ({cnt})
                </button>
              );
            })}
          </div>

          {/* Active Class Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Students Shown</div>
              <div className="text-sm font-black text-[#0b245b] tabular-nums">
                {activeClassStats.count}
                {activeClassStats.classRate !== null && (
                  <span className="text-[11px] font-semibold text-slate-500 ml-1">
                    (Rate {fmtInr2(activeClassStats.classRate)}/mo)
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Total Billed</div>
              <div className="text-sm font-black text-slate-800 tabular-nums">
                {fmtInr2(activeClassStats.totalBilled)}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Total Paid (Jama)</div>
              <div className="text-sm font-black text-emerald-800 tabular-nums">
                {fmtInr2(activeClassStats.totalCollected)}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-amber-700">External Pending</div>
              <div className="text-sm font-black text-amber-800 tabular-nums">
                {fmtInr2(activeClassStats.externalDue)}
              </div>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-rose-700">Net Combined Due</div>
              <div className="text-sm font-black text-rose-700 tabular-nums">
                {fmtInr2(activeClassStats.totalPending)}
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[980px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-2.5 px-4">Student &amp; Class</th>
                <th className="py-2.5 px-3">Custom Monthly Rate (₹)</th>
                <th className="py-2.5 px-3 text-right">Monthly Hisab</th>
                <th className="py-2.5 px-3">External Fee (Combined)</th>
                <th className="py-2.5 px-3 text-right">Pura Hisab (Net)</th>
                <th className="py-2.5 px-4 text-right">Single Student Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classWiseStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 font-semibold">
                    No students found in this class or search filter.
                  </td>
                </tr>
              ) : (
                classWiseStudents.map((row) => {
                  const { student: s, normCls, classDefault, savedCustom } = row;
                  const inputVal =
                    stuDrafts[s.id] !== undefined
                      ? stuDrafts[s.id]
                      : savedCustom !== undefined
                        ? String(savedCustom)
                        : '';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/90 align-top">
                      <td className="py-3 px-4">
                        <div className="font-black text-[#0f1b33] uppercase">{s.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {normCls} · Adm: {s.admissionNo || '—'} · Roll: {s.rollNo || '—'}
                        </div>
                        {s.phone && (
                          <div className="text-[10px] text-slate-400">{s.phone}</div>
                        )}
                      </td>

                      {/* Inline Custom Monthly Rate */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={inputVal}
                            onChange={(e) =>
                              setStuDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            placeholder={`Def ₹${classDefault}`}
                            className="w-24 h-8 px-2 rounded-lg border border-slate-200 text-right font-bold"
                          />
                          <button
                            type="button"
                            disabled={savingStudentId === s.id}
                            onClick={async () => {
                              setSavingStudentId(s.id);
                              try {
                                const trimmed = inputVal.trim();
                                await onSaveStudentMonthlyFee(
                                  s.id,
                                  trimmed === '' ? null : Math.max(0, Number(trimmed) || 0)
                                );
                              } finally {
                                setSavingStudentId(null);
                              }
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[#0b245b] text-white text-[10px] font-bold cursor-pointer disabled:opacity-60"
                          >
                            {savingStudentId === s.id ? '...' : 'Save'}
                          </button>
                          {savedCustom !== undefined && (
                            <button
                              type="button"
                              disabled={savingStudentId === s.id}
                              onClick={async () => {
                                setSavingStudentId(s.id);
                                try {
                                  await onSaveStudentMonthlyFee(s.id, null);
                                  setStuDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[s.id];
                                    return next;
                                  });
                                } finally {
                                  setSavingStudentId(null);
                                }
                              }}
                              title="Reset to Class Default"
                              className="h-8 px-2 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold cursor-pointer"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Default: {fmtInr2(classDefault)} · Set once for every month
                        </div>
                        {(() => {
                          const remCfg = schoolFees.settings.studentReminderSettings?.[s.id];
                          const remOn = remCfg ? remCfg.enabled !== false : true;
                          const remDay = remCfg?.dayOfMonth ?? '';
                          const effectiveMonthly = savedCustom !== undefined ? savedCustom : classDefault;
                          const waPhone = (s.phone || '').trim();
                          const parentName = s.fatherName || s.motherName || 'Parent';
                          const waMsg = `Namaste ${parentName}, ${s.name} (${normCls}) ki monthly fee ${fmtInr2(effectiveMonthly)} hai.${row.combinedBal > 0 ? ` Pending balance: ${fmtInr2(row.combinedBal)}.` : ''} Kripya samay par jama kar dein. - ${settings.schoolName || 'S.V.N. Gurukulam'}`;
                          const waUrl = waPhone ? buildWhatsAppUrl(waPhone, waMsg) : '';
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                disabled={savingStudentId === s.id}
                                onClick={async () => {
                                  setSavingStudentId(s.id);
                                  try {
                                    await onSaveStudentMonthlyFee(s.id, undefined, {
                                      enabled: !remOn,
                                    });
                                  } finally {
                                    setSavingStudentId(null);
                                  }
                                }}
                                title="Toggle automatic monthly parent reminder"
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer disabled:opacity-60 ${
                                  remOn
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-slate-100 border-slate-200 text-slate-500'
                                }`}
                              >
                                {remOn ? <Bell className="w-2.5 h-2.5" /> : <BellOff className="w-2.5 h-2.5" />}
                                {remOn ? 'Rem ON' : 'Rem OFF'}
                              </button>
                              <select
                                value={remDay}
                                disabled={savingStudentId === s.id}
                                onChange={async (e) => {
                                  const raw = e.target.value;
                                  setSavingStudentId(s.id);
                                  try {
                                    await onSaveStudentMonthlyFee(s.id, undefined, {
                                      enabled: remOn,
                                      dayOfMonth: raw === '' ? null : Number(raw),
                                    });
                                  } finally {
                                    setSavingStudentId(null);
                                  }
                                }}
                                title="Monthly reminder date"
                                className="h-5 px-1 rounded-md border border-slate-200 bg-white text-[10px] font-semibold text-slate-600 cursor-pointer"
                              >
                                <option value="">Auto date</option>
                                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                                  <option key={d} value={d}>
                                    Day {d}
                                  </option>
                                ))}
                              </select>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Send monthly fee reminder on WhatsApp"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                                >
                                  <MessageCircle className="w-2.5 h-2.5" />
                                  WA
                                </a>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Monthly Hisab */}
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="font-bold text-slate-800">
                          Due: {fmtInr2(row.monthlyTotal)}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold">
                          Paid: {fmtInr2(row.monthlyPaid)}
                        </div>
                        <div
                          className={`text-[11px] font-black ${
                            row.monthlyBal > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          Bal: {fmtInr2(row.monthlyBal)} ({row.mBills.length} bills)
                        </div>
                      </td>

                      {/* External Fee Combined */}
                      <td className="py-3 px-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {row.eBills.length === 0 ? (
                              <span className="text-[11px] text-slate-400">No external fees</span>
                            ) : (
                              <>
                                <div className="font-semibold text-slate-800 truncate max-w-[190px]">
                                  {row.extItemsSummary.join(', ')}
                                </div>
                                <div className="text-[11px] tabular-nums text-slate-600">
                                  Total {fmtInr2(row.externalTotal)} · Paid{' '}
                                  <span className="text-emerald-700 font-semibold">
                                    {fmtInr2(row.externalPaid)}
                                  </span>{' '}
                                  ·{' '}
                                  <span
                                    className={`font-black ${
                                      row.externalBal > 0 ? 'text-amber-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    Bal {fmtInr2(row.externalBal)}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openQuickExternalModal(s)}
                            className="shrink-0 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-[10px] font-extrabold cursor-pointer"
                          >
                            + External
                          </button>
                        </div>
                      </td>

                      {/* Grand Combined Hisab */}
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="text-[11px] text-slate-600">
                          Total: <strong>{fmtInr2(row.combinedTotal)}</strong>
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold">
                          Paid: {fmtInr2(row.combinedPaid)}
                        </div>
                        <div
                          className={`text-xs font-black ${
                            row.combinedBal > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          Net Due: {fmtInr2(row.combinedBal)}
                        </div>
                      </td>

                      {/* Single Student Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCombinedBill(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[11px] font-bold cursor-pointer"
                          >
                            <Receipt className="w-3 h-3 text-[#e5a91f]" />
                            Single Bill
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadCombinedFeeBillPdf({
                                settings,
                                student: s,
                                session: schoolFees.settings.defaultSession,
                                monthlyBills: row.mBills,
                                externalBills: row.eBills,
                                payments: row.cPayments,
                                onlyUnpaid: false,
                              })
                            }
                            title="Download Combined Single Bill PDF (Pura Hisab)"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenGenerateBillForStudent(s.id)}
                            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            + Monthly
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStudentLedger(s.id)}
                            className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#0b245b] text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            Ledger
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Class-Wise Default Monthly Fee */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-[#0b245b]">2. Class-Wise Monthly Fee Structure</h3>
            <p className="text-[11px] text-slate-500">
              Default monthly tuition fee per class (automatically used when generating monthly bills).
            </p>
          </div>
          <button
            type="button"
            disabled={savingClasses}
            onClick={handleSaveAllClasses}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {savingClasses ? 'Saving...' : 'Save All Class Fees'}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-3 text-right">Monthly Fee (₹)</th>
                <th className="py-2.5 px-3 text-right">Quarterly (3 Mo)</th>
                <th className="py-2.5 px-3 text-right">Annual / Other (₹)</th>
                <th className="py-2.5 px-3 text-right">12-Mo Total (₹)</th>
                <th className="py-2.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orderedClasses.map((cn) => {
                const d = classDrafts[cn] || { monthlyFee: '0', annualFee: '0', notes: '' };
                const monthlyVal = Number(d.monthlyFee) || 0;
                const quarterlyVal = monthlyVal * 3;
                const total = monthlyVal * 12 + (Number(d.annualFee) || 0);
                return (
                  <tr key={cn}>
                    <td className="py-2 px-4 font-bold text-[#0b245b]">{cn}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        value={d.monthlyFee}
                        onChange={(e) =>
                          setClassDrafts((prev) => ({
                            ...prev,
                            [cn]: { ...d, monthlyFee: e.target.value },
                          }))
                        }
                        className="w-28 h-8 px-2.5 rounded-lg border border-slate-200 text-right font-bold"
                      />
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-bold text-[#0b245b]">
                      {fmtInr2(quarterlyVal)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        value={d.annualFee}
                        onChange={(e) =>
                          setClassDrafts((prev) => ({
                            ...prev,
                            [cn]: { ...d, annualFee: e.target.value },
                          }))
                        }
                        className="w-28 h-8 px-2.5 rounded-lg border border-slate-200 text-right font-semibold"
                      />
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-extrabold text-slate-700">
                      {fmtInr2(total)}
                    </td>
                    <td className="py-2 px-4">
                      <input
                        type="text"
                        value={d.notes}
                        onChange={(e) =>
                          setClassDrafts((prev) => ({
                            ...prev,
                            [cn]: { ...d, notes: e.target.value },
                          }))
                        }
                        placeholder="Optional note"
                        className="w-full max-w-xs h-8 px-2.5 rounded-lg border border-slate-200"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Billing & Receipt Rules */}
      <form onSubmit={handleSaveRules} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs">
        <div className="font-display text-sm font-black text-[#0b245b]">3. Billing &amp; Receipt Configuration</div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Session</label>
            <input
              type="text"
              value={defaultSession}
              onChange={(e) => setDefaultSession(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Monthly Bill Prefix</label>
            <input
              type="text"
              value={monthlyBillPrefix}
              onChange={(e) => setMonthlyBillPrefix(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold uppercase"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">External Bill Prefix</label>
            <input
              type="text"
              value={externalBillPrefix}
              onChange={(e) => setExternalBillPrefix(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold uppercase"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Receipt Prefix</label>
            <input
              type="text"
              value={receiptPrefix}
              onChange={(e) => setReceiptPrefix(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold uppercase"
            />
          </div>
          <div className="col-span-2 lg:col-span-4">
            <label className="block font-bold text-slate-600 mb-1">
              Every Month Parent Reminder Day (Har Mahine Auto-Reminder Tarikh)
            </label>
            <select
              value={globalReminderDay}
              onChange={(e) => setGlobalReminderDay(e.target.value)}
              className="w-full sm:max-w-sm h-10 px-3 rounded-xl border border-slate-200 bg-white font-bold text-[#0b245b]"
            >
              <option value="">Student admission date cycle (default)</option>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Every month on Day {d} ({d} tarikh)
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Individual student reminder day set in Section 1 overrides this default. Auto SMS runs every 30 minutes automatically.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={carryForward}
              onChange={(e) => setCarryForward(e.target.checked)}
              className="rounded border-slate-300"
            />
            Carry forward unpaid Previous Balance automatically on new monthly bills
          </label>
          <button
            type="submit"
            disabled={savingRules}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5 text-[#e5a91f]" />
            {savingRules ? 'Saving...' : 'Save Billing Rules'}
          </button>
        </div>
      </form>

      {/* Quick Attach External Fee Modal (Combines directly into Student's Bill) */}
      {extModalStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
              <div>
                <div className="font-display text-base font-black">
                  Combine External Fee into Student Bill
                </div>
                <div className="text-[11px] text-blue-200">
                  {extModalStudent.name} · {normalizeClassName(extModalStudent.className)} (Adm:{' '}
                  {extModalStudent.admissionNo || extModalStudent.rollNo || '—'})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExtModalStudent(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Bill Date</label>
                  <input
                    type="date"
                    value={extDate}
                    onChange={(e) => setExtDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Session</label>
                  <input
                    type="text"
                    value={extSession}
                    onChange={(e) => setExtSession(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                  />
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-600 mb-1.5">Quick Presets (Click to Add)</div>
                <div className="flex flex-wrap gap-1.5">
                  {schoolFees.settings.externalFeePresets.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => addExtPreset(preset)}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-900 font-bold text-[11px] cursor-pointer"
                    >
                      + {preset.name} (₹{preset.defaultAmount})
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">External Fee Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setExtItems((prev) => [...prev, { name: '', amount: '', quantity: '1' }])
                    }
                    className="text-[#0b245b] font-bold hover:underline cursor-pointer"
                  >
                    + Add Row
                  </button>
                </div>
                {extItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_90px_64px_32px] gap-2 items-center">
                    <input
                      type="text"
                      value={it.name}
                      onChange={(e) =>
                        setExtItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      placeholder="Item name (e.g. Books, Dress)"
                      className="h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.amount}
                      onChange={(e) =>
                        setExtItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, amount: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Amount ₹"
                      className="h-9 px-2.5 rounded-xl border border-slate-200 text-right font-bold"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) =>
                        setExtItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Qty"
                      className="h-9 px-2 rounded-xl border border-slate-200 text-center font-semibold"
                    />
                    <button
                      type="button"
                      disabled={extItems.length <= 1}
                      onClick={() =>
                        setExtItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="h-9 w-8 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={extNotes}
                  onChange={(e) => setExtNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between font-black text-sm text-[#0b245b]">
                <span>External Bill Total</span>
                <span className="tabular-nums">{fmtInr2(extModalTotal)}</span>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExtModalStudent(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingExt || extModalTotal <= 0}
                onClick={() => void handleSaveQuickExternal(false)}
                className="px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingExt ? 'Saving...' : 'Save & Combine'}
              </button>
              <button
                type="button"
                disabled={savingExt || extModalTotal <= 0}
                onClick={() => void handleSaveQuickExternal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Receipt className="w-3.5 h-3.5" />
                Save &amp; Open Single Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

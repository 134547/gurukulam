import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  MessageCircle,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Users,
  Wallet,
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
import { billStatusBadgeClass, downloadCsvFile, fmtFeeDate, fmtInr2 } from './schoolFeeUtils';

// =========================================================================
// 1. FEE DASHBOARD VIEW
// =========================================================================

interface FeeDashboardViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  onGoToTab: (tab: string) => void;
  onOpenStudentLedger: (studentId: string) => void;
  onOpenReceipt: (payment: SchoolFeePaymentRecord) => void;
}

export const FeeDashboardView: React.FC<FeeDashboardViewProps> = ({
  students,
  schoolFees,
  orderedClasses,
  onGoToTab,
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
                  <th className="py-2 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classBreakdown.map((c) => (
                  <tr key={c.className} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-bold text-[#0b245b]">{c.className}</td>
                    <td className="py-2 px-2 text-center tabular-nums">{c.studentsCount}</td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-700 tabular-nums">
                      {fmtInr2(c.collected)}
                    </td>
                    <td className="py-2 px-4 text-right font-bold text-rose-600 tabular-nums">
                      {fmtInr2(c.totalDue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
// 6. FEE SETTINGS VIEW (Class Fees + Per-Student Monthly Fee + Billing Rules)
// =========================================================================

interface FeeSettingsViewProps {
  students: StudentRecord[];
  orderedClasses: string[];
  classFees: ClassFeeConfig[];
  schoolFees: SchoolFeeModuleData;
  onSaveClassFees: (items: Array<{ className: string; monthlyFee: number; annualFee: number; totalFee: number; notes?: string }>) => Promise<void>;
  onSaveSchoolFeeSettings: (payload: Partial<SchoolFeeModuleSettings>) => Promise<void>;
  onSaveStudentMonthlyFee: (studentId: string, monthlyFee: number | null) => Promise<void>;
}

export const FeeSettingsView: React.FC<FeeSettingsViewProps> = ({
  students,
  orderedClasses,
  classFees,
  schoolFees,
  onSaveClassFees,
  onSaveSchoolFeeSettings,
  onSaveStudentMonthlyFee,
}) => {
  const [defaultSession, setDefaultSession] = useState(schoolFees.settings.defaultSession);
  const [monthlyBillPrefix, setMonthlyBillPrefix] = useState(schoolFees.settings.monthlyBillPrefix);
  const [externalBillPrefix, setExternalBillPrefix] = useState(schoolFees.settings.externalBillPrefix);
  const [receiptPrefix, setReceiptPrefix] = useState(schoolFees.settings.receiptPrefix);
  const [carryForward, setCarryForward] = useState(schoolFees.settings.carryForwardPreviousBalance);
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

  // Per-student override search & edit
  const [stuSearch, setStuSearch] = useState('');
  const [stuDrafts, setStuDrafts] = useState<Record<string, string>>({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    return students
      .filter((s) =>
        !q ? true : `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className}`.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [students, stuSearch]);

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
        <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Fee Settings</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure academic session, bill/receipt prefixes, class-wise monthly fees, and individual student monthly fees
        </p>
      </div>

      {/* 1. Billing & Receipt Rules */}
      <form onSubmit={handleSaveRules} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs">
        <div className="font-display text-sm font-black text-[#0b245b]">1. Billing &amp; Receipt Configuration</div>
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
                <th className="py-2.5 px-3 text-right">Annual / Other (₹)</th>
                <th className="py-2.5 px-3 text-right">12-Mo Total (₹)</th>
                <th className="py-2.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orderedClasses.map((cn) => {
                const d = classDrafts[cn] || { monthlyFee: '0', annualFee: '0', notes: '' };
                const total = (Number(d.monthlyFee) || 0) * 12 + (Number(d.annualFee) || 0);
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

      {/* 3. Individual Student Monthly Fee Override */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-[#0b245b]">
              3. Individual Student Monthly Fee (Custom / Scholarship Rate)
            </h3>
            <p className="text-[11px] text-slate-500">
              Set a separate monthly fee for any individual student (overrides class default). Leave empty &amp; click Reset to use class default.
            </p>
          </div>
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={stuSearch}
              onChange={(e) => setStuSearch(e.target.value)}
              placeholder="Search student..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3 text-right">Class Default</th>
                <th className="py-2.5 px-3 text-right">Student Custom Monthly Fee (₹)</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((s) => {
                const normCls = normalizeClassName(s.className);
                const classDefault = classFeeMap.get(normCls)?.monthlyFee ?? 0;
                const savedCustom = schoolFees.settings.studentMonthlyOverrides?.[s.id];
                const inputVal =
                  stuDrafts[s.id] !== undefined
                    ? stuDrafts[s.id]
                    : savedCustom !== undefined
                      ? String(savedCustom)
                      : '';
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2 px-4">
                      <div className="font-bold text-[#0f1b33] uppercase">{s.name}</div>
                      <div className="text-[11px] text-slate-500">Adm: {s.admissionNo || s.rollNo || '—'}</div>
                    </td>
                    <td className="py-2 px-3 font-semibold">{normCls}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                      {fmtInr2(classDefault)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        value={inputVal}
                        onChange={(e) => setStuDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))}
                        placeholder={`Default (${classDefault})`}
                        className="w-32 h-8 px-2.5 rounded-lg border border-slate-200 text-right font-bold"
                      />
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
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
                          className="px-3 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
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
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            Reset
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
      </div>
    </div>
  );
};

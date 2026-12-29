import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  Search,
  X,
} from 'lucide-react';
import type { SchoolSettings, StudentRecord } from '../../types/school';
import { normalizeClassName, SCHOOL_EMBLEM_URL, todayIsoDate } from '../../types/school';
import type {
  SchoolBillStatus,
  SchoolExternalFeeBill,
  SchoolFeeModuleData,
  SchoolFeePaymentRecord,
  SchoolMonthlyBill,
} from '../../types/schoolFee';
import {
  billStatusBadgeClass,
  downloadCombinedFeeBillPdf,
  downloadCsvFile,
  downloadSchoolReceiptPdf,
  fmtFeeDate,
  fmtInr2,
} from './schoolFeeUtils';

// =========================================================================
// 1. STUDENT FEE LEDGER — COMBINED VIEW (Matches Screenshot 2)
// =========================================================================

interface StudentFeeLedgerViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  classMonthlyMap: Map<string, number>;
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onOpenGenerateBillForStudent: (studentId: string) => void;
  onOpenPayBill: (kind: 'monthly' | 'external', billId: string) => void;
  onOpenCombinedBill: (studentId: string) => void;
  onOpenNewExternalFee: (studentId: string) => void;
  onOpenBillDetail: (kind: 'monthly' | 'external', billId: string) => void;
  onOpenReceipt: (payment: SchoolFeePaymentRecord) => void;
  onSaveStudentMonthlyFee: (studentId: string, monthlyFee: number | null) => Promise<void>;
  onVoidPayment: (payment: SchoolFeePaymentRecord) => void;
}

export const StudentFeeLedgerView: React.FC<StudentFeeLedgerViewProps> = ({
  students,
  schoolFees,
  classMonthlyMap,
  selectedStudentId,
  onSelectStudentId,
  onOpenGenerateBillForStudent,
  onOpenPayBill,
  onOpenCombinedBill,
  onOpenNewExternalFee,
  onOpenBillDetail,
  onOpenReceipt,
  onSaveStudentMonthlyFee,
  onVoidPayment,
}) => {
  const [pickerOpen, setPickerOpen] = useState(!selectedStudentId);
  const [studentQuery, setStudentQuery] = useState('');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SchoolBillStatus>('ALL');

  const [editingMonthly, setEditingMonthly] = useState(false);
  const [monthlyInput, setMonthlyInput] = useState('');
  const [savingMonthly, setSavingMonthly] = useState(false);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const filteredStudentList = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (!q) return true;
        return `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className} ${s.fatherName}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 80);
  }, [students, studentQuery]);

  const studentMonthlyBills = useMemo(() => {
    if (!selectedStudent) return [];
    return schoolFees.monthlyBills.filter((b) => b.studentId === selectedStudent.id);
  }, [schoolFees.monthlyBills, selectedStudent]);

  const studentExternalBills = useMemo(() => {
    if (!selectedStudent) return [];
    return schoolFees.externalBills.filter((b) => b.studentId === selectedStudent.id);
  }, [schoolFees.externalBills, selectedStudent]);

  const studentPayments = useMemo(() => {
    if (!selectedStudent) return [];
    return schoolFees.payments.filter((p) => p.studentId === selectedStudent.id);
  }, [schoolFees.payments, selectedStudent]);

  const availableSessions = useMemo(() => {
    const set = new Set<string>([schoolFees.settings.defaultSession]);
    studentMonthlyBills.forEach((b) => b.session && set.add(b.session));
    studentExternalBills.forEach((b) => b.session && set.add(b.session));
    return Array.from(set);
  }, [schoolFees.settings.defaultSession, studentMonthlyBills, studentExternalBills]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    studentMonthlyBills.forEach((b) => b.month && set.add(b.month));
    return Array.from(set);
  }, [studentMonthlyBills]);

  const filteredMonthlyBills = useMemo(() => {
    return studentMonthlyBills.filter((b) => {
      if (sessionFilter !== 'ALL' && b.session !== sessionFilter) return false;
      if (monthFilter !== 'ALL' && b.month !== monthFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      return true;
    });
  }, [studentMonthlyBills, sessionFilter, monthFilter, statusFilter]);

  const monthlyPayments = useMemo(
    () => studentPayments.filter((p) => p.billKind === 'monthly'),
    [studentPayments]
  );

  const externalPayments = useMemo(
    () => studentPayments.filter((p) => p.billKind === 'external'),
    [studentPayments]
  );

  const totals = useMemo(() => {
    const monthlyDue = studentMonthlyBills.reduce((s, b) => s + b.feeDue, 0);
    const prevBalanceBilled = studentMonthlyBills.reduce((s, b) => s + b.previousBalance, 0);
    const monthlyPaid = monthlyPayments
      .filter((p) => p.status === 'Confirmed')
      .reduce((s, p) => s + p.amount, 0);
    const monthlyOutstanding = studentMonthlyBills.reduce((s, b) => s + b.remainingBalance, 0);
    const externalOutstanding = studentExternalBills.reduce((s, b) => s + b.balanceAmount, 0);
    const totalOutstanding = monthlyOutstanding + externalOutstanding;
    return {
      monthlyDue,
      prevBalanceBilled,
      monthlyPaid,
      monthlyOutstanding,
      externalOutstanding,
      totalOutstanding,
    };
  }, [studentMonthlyBills, studentExternalBills, monthlyPayments]);

  const currentStudentMonthlyRate = useMemo(() => {
    if (!selectedStudent) return 0;
    const override = schoolFees.settings.studentMonthlyOverrides?.[selectedStudent.id];
    if (override !== undefined && Number.isFinite(Number(override))) return Number(override);
    return classMonthlyMap.get(normalizeClassName(selectedStudent.className)) || 0;
  }, [selectedStudent, schoolFees.settings.studentMonthlyOverrides, classMonthlyMap]);

  const hasCustomOverride = Boolean(
    selectedStudent && schoolFees.settings.studentMonthlyOverrides?.[selectedStudent.id] !== undefined
  );

  const handleExportLedgerCsv = () => {
    if (!selectedStudent) return;
    downloadCsvFile(
      `Student_Fee_Ledger_${selectedStudent.name.replace(/[^a-zA-Z0-9]+/g, '_')}.csv`,
      [
        'Bill Type',
        'Bill No',
        'Session',
        'Month / Items',
        'Fee Due',
        'Previous Balance',
        'Total Amount Due',
        'Amount Paid',
        'Remaining Balance',
        'Status',
      ],
      [
        ...filteredMonthlyBills.map((b) => [
          'Monthly Fee',
          b.billNo,
          b.session,
          b.month,
          b.feeDue,
          b.previousBalance,
          b.totalAmountDue,
          b.amountPaid,
          b.remainingBalance,
          b.status,
        ]),
        ...studentExternalBills.map((b) => [
          'External Fee',
          b.billNo,
          b.session,
          b.itemsSummary,
          b.totalAmount,
          0,
          b.totalAmount,
          b.paidAmount,
          b.balanceAmount,
          b.status,
        ]),
      ]
    );
  };

  if (students.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        No students found in the school database. Add students first to manage individual fee ledgers.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">
          Student Fee Ledger — Combined View
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 shadow-2xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Find student
          </button>
          {selectedStudent && (
            <>
              <button
                type="button"
                onClick={() => onOpenGenerateBillForStudent(selectedStudent.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold shadow-2xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate bill
              </button>
              <button
                type="button"
                onClick={() => onOpenCombinedBill(selectedStudent.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 shadow-2xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={handleExportLedgerCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 shadow-2xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
            </>
          )}
        </div>
      </div>

      {/* Find Student Drawer / Selector */}
      {pickerOpen && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search student by name, admission no, roll no, class..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
            {filteredStudentList.map((s) => {
              const sMonthlyBal = schoolFees.monthlyBills
                .filter((b) => b.studentId === s.id)
                .reduce((acc, b) => acc + b.remainingBalance, 0);
              const sExtBal = schoolFees.externalBills
                .filter((b) => b.studentId === s.id)
                .reduce((acc, b) => acc + b.balanceAmount, 0);
              const active = selectedStudent?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectStudentId(s.id);
                    setPickerOpen(false);
                    setEditingMonthly(false);
                  }}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-slate-50/70 hover:bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold truncate">{s.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {s.className}
                    </span>
                  </div>
                  <div
                    className={`mt-1 flex items-center justify-between text-[11px] ${
                      active ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    <span>Adm: {s.admissionNo || s.rollNo || '—'}</span>
                    <span className="font-bold tabular-nums">
                      Due: {fmtInr2(sMonthlyBal + sExtBal)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedStudent && (
        <>
          {/* Student Summary Strip */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs grid grid-cols-2 sm:grid-cols-5 gap-4 items-center">
            <div>
              <div className="text-[11px] text-slate-500 font-semibold">Student</div>
              <div className="text-sm font-black text-[#0f1b33] uppercase mt-0.5 truncate">
                {selectedStudent.name}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-semibold">Admission No.</div>
              <div className="text-sm font-extrabold text-[#0f1b33] mt-0.5 tabular-nums">
                {selectedStudent.admissionNo || selectedStudent.rollNo || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-semibold">Class</div>
              <div className="text-sm font-extrabold text-[#0f1b33] mt-0.5">
                {selectedStudent.className}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-semibold">Session</div>
              <div className="text-sm font-extrabold text-[#0f1b33] mt-0.5">
                {schoolFees.settings.defaultSession}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 font-semibold">
                <span>Monthly fee {hasCustomOverride ? '(Custom)' : '(Class)'}</span>
                {!editingMonthly && (
                  <button
                    type="button"
                    onClick={() => {
                      setMonthlyInput(String(currentStudentMonthlyRate));
                      setEditingMonthly(true);
                    }}
                    className="text-[#0b245b] hover:underline inline-flex items-center gap-0.5 text-[10px] font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                )}
              </div>
              {editingMonthly ? (
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    value={monthlyInput}
                    onChange={(e) => setMonthlyInput(e.target.value)}
                    className="w-24 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold text-[#0f1b33]"
                  />
                  <button
                    type="button"
                    disabled={savingMonthly}
                    onClick={async () => {
                      setSavingMonthly(true);
                      try {
                        const trimmed = monthlyInput.trim();
                        await onSaveStudentMonthlyFee(
                          selectedStudent.id,
                          trimmed === '' ? null : Math.max(0, Number(trimmed) || 0)
                        );
                        setEditingMonthly(false);
                      } finally {
                        setSavingMonthly(false);
                      }
                    }}
                    className="p-1.5 rounded-lg bg-[#0b245b] text-white cursor-pointer disabled:opacity-60"
                    title="Save individual monthly fee"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMonthly(false)}
                    className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="text-sm font-extrabold text-[#0f1b33] mt-0.5 tabular-nums">
                  {fmtInr2(currentStudentMonthlyRate)}
                </div>
              )}
            </div>
          </div>

          {/* COMBINED OUTSTANDING BALANCE Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0b245b]">
              Combined Outstanding Balance
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Monthly Fee Balance
                </div>
                <div className="mt-1.5 text-xl font-black text-rose-600 tabular-nums">
                  {fmtInr2(totals.monthlyOutstanding)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  External Fee Balance
                </div>
                <div className="mt-1.5 text-xl font-black text-rose-600 tabular-nums">
                  {fmtInr2(totals.externalOutstanding)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Total Outstanding
                </div>
                <div className="mt-1.5 text-xl font-black text-rose-600 tabular-nums">
                  {fmtInr2(totals.totalOutstanding)}
                </div>
              </div>
            </div>
          </div>

          {/* MONTHLY FEE SECTION */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-md bg-[#0b245b] text-white text-[10px] font-extrabold uppercase tracking-wider">
                  Monthly Fee
                </span>
                <h3 className="text-base font-black text-[#0b245b]">Monthly School Fee</h3>
              </div>
              <button
                type="button"
                onClick={() => onOpenGenerateBillForStudent(selectedStudent.id)}
                className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
              >
                + Generate Monthly Bill
              </button>
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Total Fees Due
                </div>
                <div className="mt-1.5 text-xl font-black text-[#0b245b] tabular-nums">
                  {fmtInr2(totals.monthlyDue)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Total Paid (Confirmed)
                </div>
                <div className="mt-1.5 text-xl font-black text-emerald-600 tabular-nums">
                  {fmtInr2(totals.monthlyPaid)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Outstanding Balance
                </div>
                <div className="mt-1.5 text-xl font-black text-rose-600 tabular-nums">
                  {fmtInr2(totals.monthlyOutstanding)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Previous Balance Billed
                </div>
                <div className="mt-1.5 text-xl font-black text-[#0f1b33] tabular-nums">
                  {fmtInr2(totals.prevBalanceBilled)}
                </div>
              </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Session</label>
                <select
                  value={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">All</option>
                  {availableSessions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Month</label>
                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">All</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SchoolBillStatus)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">All</option>
                  <option value="Pending">Pending</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Paid">Paid</option>
                </select>
              </div>
            </div>

            {/* Month-wise Bills Table */}
            <div className="space-y-2">
              <div className="text-sm font-extrabold text-[#0b245b]">
                Month-wise bills (Bill type: Monthly Fee)
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                        <th className="py-3 px-4">Month</th>
                        <th className="py-3 px-3 text-right">Fee Due</th>
                        <th className="py-3 px-3 text-right">Previous Balance</th>
                        <th className="py-3 px-3 text-right">Total Amount Due</th>
                        <th className="py-3 px-3 text-right">Amount Paid</th>
                        <th className="py-3 px-3 text-right">Remaining Balance</th>
                        <th className="py-3 px-3 text-center">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredMonthlyBills.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400">
                            No monthly bills generated for this student yet. Click &ldquo;Generate bill&rdquo; to create one.
                          </td>
                        </tr>
                      ) : (
                        filteredMonthlyBills.map((b) => (
                          <tr key={b.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="font-bold text-[#0f1b33]">{b.month}</div>
                              <div className="text-[11px] text-slate-500">
                                {b.session} · {b.billNo}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-700 font-semibold">
                              {fmtInr2(b.feeDue)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                              {fmtInr2(b.previousBalance)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-bold text-[#0f1b33]">
                              {fmtInr2(b.totalAmountDue)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-600">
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
                                    className="px-2.5 py-1 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Pay
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenBillDetail('monthly', b.id)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0b245b] text-slate-700 text-[11px] font-bold cursor-pointer"
                                >
                                  Open bill
                                </button>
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

            {/* Monthly Fee Payment History */}
            <div className="space-y-2">
              <div className="text-sm font-extrabold text-[#0b245b]">Monthly Fee payment history</div>
              {monthlyPayments.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-200 rounded-2xl py-8 text-center text-xs text-slate-500">
                  No payments recorded.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[700px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-3">Receipt</th>
                          <th className="py-2.5 px-3">Bill / Months</th>
                          <th className="py-2.5 px-3">Method</th>
                          <th className="py-2.5 px-3">Reference</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {monthlyPayments.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 whitespace-nowrap">{fmtFeeDate(p.date)}</td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => onOpenReceipt(p)}
                                className="font-bold text-[#0b245b] hover:underline cursor-pointer"
                              >
                                {p.receiptNo}
                              </button>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-800">{p.billNo}</div>
                              <div className="text-[11px] text-slate-500">{p.monthsLabel}</div>
                            </td>
                            <td className="py-2.5 px-3">{p.method}</td>
                            <td className="py-2.5 px-3 text-slate-500">{p.reference || '—'}</td>
                            <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                              {fmtInr2(p.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  p.status === 'Confirmed'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200 line-through'
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(p)}
                                  className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
                                >
                                  Receipt
                                </button>
                                {p.status === 'Confirmed' && (
                                  <button
                                    type="button"
                                    onClick={() => onVoidPayment(p)}
                                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                                  >
                                    Void
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* EXTERNAL FEE SECTION */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-md bg-[#0b245b] text-white text-[10px] font-extrabold uppercase tracking-wider">
                  External Fee
                </span>
                <h3 className="text-base font-black text-[#0b245b]">
                  Dress, Books, Stationery etc.
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onOpenNewExternalFee(selectedStudent.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-[#0b245b] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add external fee
              </button>
            </div>

            {studentExternalBills.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-200 rounded-2xl py-6 text-center text-xs text-slate-500">
                No external fee items billed for this student.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                        <th className="py-2.5 px-4">Bill No</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Items</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-3 text-right">Paid</th>
                        <th className="py-2.5 px-3 text-right">Balance</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {studentExternalBills.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-bold text-[#0b245b]">{b.billNo}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{fmtFeeDate(b.date)}</td>
                          <td className="py-2.5 px-3 font-medium text-slate-800">{b.itemsSummary}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                            {fmtInr2(b.totalAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-emerald-600 font-bold">
                            {fmtInr2(b.paidAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-extrabold">
                            {fmtInr2(b.balanceAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${billStatusBadgeClass(
                                b.status
                              )}`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {b.balanceAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPayBill('external', b.id)}
                                  className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Pay
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenBillDetail('external', b.id)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Open bill
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {externalPayments.length > 0 && (
              <div className="text-[11px] text-slate-500">
                External Fee payments recorded: {externalPayments.filter((p) => p.status === 'Confirmed').length} confirmed ({fmtInr2(externalPayments.filter((p) => p.status === 'Confirmed').reduce((s, p) => s + p.amount, 0))}).
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

// =========================================================================
// 2. COMBINED FEE BILL VIEW (Matches Screenshot 3)
// =========================================================================

interface CombinedFeeBillViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  settings: SchoolSettings;
  orderedClasses?: string[];
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onOpenNewExternalFee?: (studentId: string) => void;
  onOpenGenerateBillForStudent?: (studentId: string) => void;
}

export const CombinedFeeBillView: React.FC<CombinedFeeBillViewProps> = ({
  students,
  schoolFees,
  settings,
  orderedClasses = [],
  selectedStudentId,
  onSelectStudentId,
  onOpenNewExternalFee,
  onOpenGenerateBillForStudent,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState(schoolFees.settings.defaultSession || '2026–27');
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);

  const student = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const classChoices = useMemo(() => {
    if (orderedClasses.length > 0) return orderedClasses;
    return Array.from(new Set(students.map((s) => normalizeClassName(s.className)).filter(Boolean)));
  }, [orderedClasses, students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && normalizeClassName(s.className) !== classFilter) return false;
      if (!q) return true;
      return `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className} ${s.phone || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [students, classFilter, search]);

  const currentIdx = filteredStudents.findIndex((s) => s.id === student?.id);

  const allStudentMonthlyBills = useMemo(() => {
    if (!student) return [];
    return schoolFees.monthlyBills.filter(
      (b) => b.studentId === student.id && (sessionFilter === 'ALL' || b.session === sessionFilter)
    );
  }, [schoolFees.monthlyBills, student, sessionFilter]);

  const allStudentExternalBills = useMemo(() => {
    if (!student) return [];
    return schoolFees.externalBills.filter(
      (b) => b.studentId === student.id && (sessionFilter === 'ALL' || b.session === sessionFilter)
    );
  }, [schoolFees.externalBills, student, sessionFilter]);

  const monthlyBills = useMemo(
    () => (onlyUnpaid ? allStudentMonthlyBills.filter((b) => b.remainingBalance > 0) : allStudentMonthlyBills),
    [allStudentMonthlyBills, onlyUnpaid]
  );

  const externalBills = useMemo(
    () => (onlyUnpaid ? allStudentExternalBills.filter((b) => b.balanceAmount > 0) : allStudentExternalBills),
    [allStudentExternalBills, onlyUnpaid]
  );

  const studentConfirmedPayments = useMemo(() => {
    if (!student) return [];
    return schoolFees.payments.filter(
      (p) =>
        p.studentId === student.id &&
        p.status === 'Confirmed' &&
        (sessionFilter === 'ALL' || p.session === sessionFilter)
    );
  }, [schoolFees.payments, student, sessionFilter]);

  const monthlyBilled = allStudentMonthlyBills.reduce((s, b) => s + b.totalAmountDue, 0);
  const monthlyPaid = allStudentMonthlyBills.reduce((s, b) => s + b.amountPaid, 0);
  const monthlyOutstanding = allStudentMonthlyBills.reduce((s, b) => s + b.remainingBalance, 0);

  const externalBilled = allStudentExternalBills.reduce((s, b) => s + b.totalAmount, 0);
  const externalPaid = allStudentExternalBills.reduce((s, b) => s + b.paidAmount, 0);
  const externalOutstanding = allStudentExternalBills.reduce((s, b) => s + b.balanceAmount, 0);

  const grandTotalBilled = monthlyBilled + externalBilled;
  const grandTotalPaid = monthlyPaid + externalPaid;
  const totalOutstanding = monthlyOutstanding + externalOutstanding;

  const whatsappHref = useMemo(() => {
    if (!student) return '#';
    const phone = (student.phone || '').replace(/\D/g, '');
    const msg = [
      `*${settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}*`,
      `COMBINED FEE BILL (${sessionFilter === 'ALL' ? schoolFees.settings.defaultSession : sessionFilter})`,
      `Student: ${student.name} (${student.className} · Adm: ${student.admissionNo || student.rollNo || '—'})`,
      `Monthly Fee — Total: ${fmtInr2(monthlyBilled)} | Paid: ${fmtInr2(monthlyPaid)} | Bal: ${fmtInr2(monthlyOutstanding)}`,
      `External Fee — Total: ${fmtInr2(externalBilled)} | Paid: ${fmtInr2(externalPaid)} | Bal: ${fmtInr2(externalOutstanding)}`,
      `Grand Billed: ${fmtInr2(grandTotalBilled)} | Total Paid: ${fmtInr2(grandTotalPaid)}`,
      `*Net Remaining Balance: ${fmtInr2(totalOutstanding)}*`,
      `Thank you.`,
    ].join('\n');
    return phone
      ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [
    student,
    settings.schoolName,
    sessionFilter,
    schoolFees.settings.defaultSession,
    monthlyBilled,
    monthlyPaid,
    monthlyOutstanding,
    externalBilled,
    externalPaid,
    externalOutstanding,
    grandTotalBilled,
    grandTotalPaid,
    totalOutstanding,
  ]);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <select
            value={classFilter}
            onChange={(e) => {
              const nextCls = e.target.value;
              setClassFilter(nextCls);
              const firstInCls =
                nextCls === 'ALL'
                  ? students[0]
                  : students.find((s) => normalizeClassName(s.className) === nextCls);
              if (firstInCls) onSelectStudentId(firstInCls.id);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0b245b]"
          >
            <option value="ALL">All Classes ({students.length})</option>
            {classChoices.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
          <div className="relative w-44 sm:w-52">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={filteredStudents.length <= 1 || currentIdx <= 0}
              onClick={() => {
                if (currentIdx > 0) onSelectStudentId(filteredStudents[currentIdx - 1].id);
              }}
              title="Previous Student"
              className="h-9 w-8 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-[#0b245b] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={student?.id || ''}
              onChange={(e) => onSelectStudentId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 max-w-[230px]"
            >
              {filteredStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.className} (Adm: {s.admissionNo || s.rollNo || '—'})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={filteredStudents.length <= 1 || currentIdx < 0 || currentIdx >= filteredStudents.length - 1}
              onClick={() => {
                if (currentIdx >= 0 && currentIdx < filteredStudents.length - 1) {
                  onSelectStudentId(filteredStudents[currentIdx + 1].id);
                }
              }}
              title="Next Student"
              className="h-9 w-8 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-[#0b245b] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value={schoolFees.settings.defaultSession}>{schoolFees.settings.defaultSession}</option>
            <option value="ALL">All Sessions</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyUnpaid}
              onChange={(e) => setOnlyUnpaid(e.target.checked)}
              className="rounded border-slate-300"
            />
            Unpaid dues only
          </label>
        </div>

        {student && (
          <div className="flex flex-wrap items-center gap-2">
            {onOpenNewExternalFee && (
              <button
                type="button"
                onClick={() => onOpenNewExternalFee(student.id)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add External
              </button>
            )}
            {onOpenGenerateBillForStudent && (
              <button
                type="button"
                onClick={() => onOpenGenerateBillForStudent(student.id)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Monthly Bill
              </button>
            )}
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() =>
                downloadCombinedFeeBillPdf({
                  settings,
                  student,
                  session: sessionFilter === 'ALL' ? schoolFees.settings.defaultSession : sessionFilter,
                  monthlyBills: allStudentMonthlyBills,
                  externalBills: allStudentExternalBills,
                  payments: studentConfirmedPayments,
                  onlyUnpaid,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        )}
      </div>

      {/* Printable Combined Fee Bill Document (Full Pura Hisab) */}
      {student && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm max-w-4xl mx-auto space-y-6">
          {/* School Letterhead */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-[#0b245b]">
            <div className="flex items-center gap-3.5">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt={settings.schoolName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-contain border border-slate-200 bg-white p-1 shrink-0"
              />
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b] leading-tight uppercase">
                  {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
                </h2>
                {settings.motto && (
                  <p className="text-xs italic font-semibold text-emerald-700 mt-0.5">
                    {settings.motto}
                  </p>
                )}
                {settings.address && (
                  <p className="text-xs text-slate-500 mt-0.5">{settings.address}</p>
                )}
              </div>
            </div>
            <div className="text-right space-y-1">
              <span className="inline-block px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-extrabold uppercase tracking-wider shrink-0">
                Combined Fee Bill
              </span>
              <div className="text-[11px] font-bold text-slate-500">
                {onlyUnpaid ? 'Unpaid Dues Statement' : 'Complete Account Statement (Pura Hisab)'}
              </div>
            </div>
          </div>

          {/* Student Info Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-700">
            <div className="space-y-1">
              <div>
                Student:{' '}
                <span className="font-black text-[#0f1b33] uppercase">{student.name}</span>
              </div>
              <div>
                Admission No:{' '}
                <span className="font-bold text-[#0f1b33]">
                  {student.admissionNo || '—'}
                </span>
                {' · '}Roll No:{' '}
                <span className="font-bold text-[#0f1b33]">{student.rollNo || '—'}</span>
              </div>
              {(student.fatherName || student.phone) && (
                <div className="text-xs text-slate-600">
                  {student.fatherName ? `Father: ${student.fatherName}` : ''}
                  {student.fatherName && student.phone ? ' · ' : ''}
                  {student.phone ? `Phone: ${student.phone}` : ''}
                </div>
              )}
            </div>
            <div className="space-y-1 sm:text-right">
              <div>
                Statement Date: <span className="font-bold text-[#0f1b33]">{fmtFeeDate(todayIsoDate())}</span>
              </div>
              <div>
                Class: <span className="font-bold text-[#0b245b]">{student.className}</span> · Session:{' '}
                <span className="font-bold text-[#0f1b33]">
                  {sessionFilter === 'ALL' ? schoolFees.settings.defaultSession : sessionFilter}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-500">
                Bills Included: {monthlyBills.length} Monthly + {externalBills.length} External
              </div>
            </div>
          </div>

          {/* 1. MONTHLY FEE TABLE */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-[#0b245b] text-white text-[10px] font-extrabold uppercase">
                  Monthly Fee
                </span>
                <span className="text-sm font-black text-[#0b245b]">1. Monthly School Fee Statement</span>
              </div>
              <span className="text-xs font-bold text-slate-500">
                Billed: {fmtInr2(monthlyBilled)} · Paid: {fmtInr2(monthlyPaid)}
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#0b245b] text-white text-[11px] font-bold">
                    <th className="py-2.5 px-3">Month / Session</th>
                    <th className="py-2.5 px-3">Bill No / Date</th>
                    <th className="py-2.5 px-3 text-right">Due (₹)</th>
                    <th className="py-2.5 px-3 text-right">Paid (₹)</th>
                    <th className="py-2.5 px-3 text-right">Balance (₹)</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyBills.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-5 px-3 text-center text-xs text-slate-500">
                        {onlyUnpaid ? 'No unpaid monthly fee bills.' : 'No monthly fee bills generated yet.'}
                      </td>
                    </tr>
                  ) : (
                    monthlyBills.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#0f1b33]">
                            {b.month} {b.session}
                          </div>
                          {b.previousBalance > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Fee {fmtInr2(b.feeDue)} + Prev Bal {fmtInr2(b.previousBalance)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#0b245b]">{b.billNo}</div>
                          <div className="text-[11px] text-slate-500">{fmtFeeDate(b.billDate)}</div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {fmtInr2(b.totalAmountDue)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-emerald-700 font-semibold">
                          {fmtInr2(b.amountPaid)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-[#0f1b33]">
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-5 text-xs sm:text-sm font-bold text-[#0f1b33] pt-1">
              <span className="text-slate-600">Monthly Total: {fmtInr2(monthlyBilled)}</span>
              <span className="text-emerald-700">Paid: {fmtInr2(monthlyPaid)}</span>
              <span className={monthlyOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                Balance: {fmtInr2(monthlyOutstanding)}
              </span>
            </div>
          </div>

          {/* 2. EXTERNAL FEE TABLE */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-extrabold uppercase">
                  External Fee
                </span>
                <span className="text-sm font-black text-[#0b245b]">
                  2. External Fees (Dress, Books, Stationery etc.)
                </span>
              </div>
              <span className="text-xs font-bold text-slate-500">
                Billed: {fmtInr2(externalBilled)} · Paid: {fmtInr2(externalPaid)}
              </span>
            </div>

            {externalBills.length === 0 ? (
              <p className="text-xs text-slate-500 py-1 px-1">
                {onlyUnpaid ? 'No unpaid external fee items.' : 'No external fee bills added for this student.'}
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#0b245b] text-white text-[11px] font-bold">
                      <th className="py-2.5 px-3">Bill No / Date</th>
                      <th className="py-2.5 px-3">Combined Items Breakdown</th>
                      <th className="py-2.5 px-3 text-right">Total (₹)</th>
                      <th className="py-2.5 px-3 text-right">Paid (₹)</th>
                      <th className="py-2.5 px-3 text-right">Balance (₹)</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {externalBills.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-3 align-top">
                          <div className="font-bold text-[#0b245b]">{b.billNo}</div>
                          <div className="text-[11px] text-slate-500">{fmtFeeDate(b.date)}</div>
                        </td>
                        <td className="py-3 px-3">
                          {b.items.length > 0 ? (
                            <div className="space-y-0.5">
                              {b.items.map((it) => {
                                const qty = Math.max(1, it.quantity || 1);
                                return (
                                  <div
                                    key={it.id}
                                    className="flex items-center justify-between gap-2 text-xs text-slate-800"
                                  >
                                    <span className="font-semibold">
                                      • {it.name}
                                      {qty > 1 ? ` × ${qty}` : ''}
                                    </span>
                                    <span className="tabular-nums text-slate-600 font-semibold">
                                      {fmtInr2(it.amount * qty)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="font-medium text-slate-800">{b.itemsSummary}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums align-top">
                          {fmtInr2(b.totalAmount)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-emerald-700 font-semibold align-top">
                          {fmtInr2(b.paidAmount)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-[#0f1b33] align-top">
                          {fmtInr2(b.balanceAmount)}
                        </td>
                        <td className="py-3 px-3 text-center align-top">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${billStatusBadgeClass(
                              b.status
                            )}`}
                          >
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-5 text-xs sm:text-sm font-bold text-[#0f1b33] pt-1">
              <span className="text-slate-600">External Total: {fmtInr2(externalBilled)}</span>
              <span className="text-emerald-700">Paid: {fmtInr2(externalPaid)}</span>
              <span className={externalOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                Balance: {fmtInr2(externalOutstanding)}
              </span>
            </div>
          </div>

          {/* 3. CONFIRMED PAYMENT RECEIPTS (JAMA HISAB) */}
          {!onlyUnpaid && studentConfirmedPayments.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-extrabold uppercase">
                  Paid History
                </span>
                <span className="text-sm font-black text-[#0b245b]">
                  3. Confirmed Payment Receipts (Jama Hisab)
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white text-[11px] font-bold">
                      <th className="py-2 px-3">Receipt No</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Against Bill / Type</th>
                      <th className="py-2 px-3">Mode</th>
                      <th className="py-2 px-3 text-right">Amount Paid (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentConfirmedPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-bold text-[#0b245b]">{p.receiptNo}</td>
                        <td className="py-2 px-3 text-slate-600">{fmtFeeDate(p.date)}</td>
                        <td className="py-2 px-3 text-slate-800">
                          <span className="font-semibold">
                            {p.billKind === 'monthly' ? 'Monthly Fee' : 'External Fee'}
                          </span>{' '}
                          · {p.monthsLabel} ({p.billNo})
                        </td>
                        <td className="py-2 px-3 text-slate-600">{p.method}</td>
                        <td className="py-2 px-3 text-right tabular-nums font-bold text-emerald-700">
                          {fmtInr2(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Grand Combined Account Summary ("Pura Hisab") */}
          <div className="flex justify-end pt-2">
            <div className="w-full sm:w-96 rounded-xl bg-slate-50 border-2 border-[#0b245b] p-4 space-y-2 text-xs sm:text-sm">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#0b245b] pb-1 border-b border-slate-200">
                Grand Combined Account Summary (Pura Hisab)
              </div>
              <div className="flex items-center justify-between text-slate-700">
                <span>Monthly Fee (Billed / Bal)</span>
                <span className="tabular-nums font-semibold">
                  {fmtInr2(monthlyBilled)} / <strong className="text-rose-700">{fmtInr2(monthlyOutstanding)}</strong>
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-700">
                <span>External Fee (Billed / Bal)</span>
                <span className="tabular-nums font-semibold">
                  {fmtInr2(externalBilled)} / <strong className="text-amber-700">{fmtInr2(externalOutstanding)}</strong>
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-800 font-bold pt-1 border-t border-slate-200">
                <span>Grand Total Billed</span>
                <span className="tabular-nums">{fmtInr2(grandTotalBilled)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-700 font-bold pb-2 border-b border-slate-300">
                <span>Total Amount Paid (Jama)</span>
                <span className="tabular-nums">- {fmtInr2(grandTotalPaid)}</span>
              </div>
              <div className="flex items-center justify-between text-base font-black text-[#0b245b]">
                <span>Net Payable Balance</span>
                <span className={`tabular-nums ${totalOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {fmtInr2(totalOutstanding)}
                </span>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            This combined fee statement includes Monthly School Fee, External Fees (Dress, Books, Stationery etc.), and Confirmed Payment Receipts.
          </p>

          <div className="pt-8 flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Parent&apos;s signature</span>
            <span>Authorised signatory</span>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 3. BILL DETAIL & PAYMENT RECEIPT MODALS
// =========================================================================

interface BillDetailModalProps {
  settings: SchoolSettings;
  kind: 'monthly' | 'external';
  monthlyBill?: SchoolMonthlyBill | null;
  externalBill?: SchoolExternalFeeBill | null;
  payments: SchoolFeePaymentRecord[];
  onClose: () => void;
  onPayNow: () => void;
  onOpenReceipt: (p: SchoolFeePaymentRecord) => void;
}

export const SchoolBillDetailModal: React.FC<BillDetailModalProps> = ({
  settings,
  kind,
  monthlyBill,
  externalBill,
  payments,
  onClose,
  onPayNow,
  onOpenReceipt,
}) => {
  const bill = kind === 'monthly' ? monthlyBill : externalBill;
  if (!bill) return null;
  const remaining =
    kind === 'monthly'
      ? (monthlyBill?.remainingBalance ?? 0)
      : (externalBill?.balanceAmount ?? 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#e5a91f]" />
            <div>
              <div className="text-sm font-black">{bill.billNo}</div>
              <div className="text-[11px] text-blue-200">
                {kind === 'monthly' ? 'Monthly School Fee Bill' : 'External Fee Bill'} ·{' '}
                {settings.schoolName}
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
            <div>
              <div className="text-slate-500">Student</div>
              <div className="font-black text-[#0f1b33] uppercase">{bill.studentName}</div>
            </div>
            <div>
              <div className="text-slate-500">Class / Adm No</div>
              <div className="font-bold text-[#0f1b33]">
                {bill.className} · {bill.admissionNo || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Session</div>
              <div className="font-bold text-[#0f1b33]">{bill.session}</div>
            </div>
            <div>
              <div className="text-slate-500">Status</div>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${billStatusBadgeClass(bill.status)}`}>
                {bill.status}
              </span>
            </div>
          </div>

          {kind === 'monthly' && monthlyBill ? (
            <div className="border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-600">Billing Month(s)</span>
                <span className="font-bold text-[#0f1b33]">{monthlyBill.month}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Bill Date</span>
                <span className="font-semibold">{fmtFeeDate(monthlyBill.billDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Monthly Fee Due</span>
                <span className="font-bold tabular-nums">{fmtInr2(monthlyBill.feeDue)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Previous Balance Carried</span>
                <span className="font-semibold tabular-nums">{fmtInr2(monthlyBill.previousBalance)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm">
                <span>Total Amount Due</span>
                <span className="tabular-nums">{fmtInr2(monthlyBill.totalAmountDue)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-bold">
                <span>Paid (Confirmed)</span>
                <span className="tabular-nums">{fmtInr2(monthlyBill.amountPaid)}</span>
              </div>
              <div className="flex justify-between text-rose-700 font-black text-sm">
                <span>Remaining Balance</span>
                <span className="tabular-nums">{fmtInr2(monthlyBill.remainingBalance)}</span>
              </div>
            </div>
          ) : externalBill ? (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3 text-center">Qty</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {externalBill.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-semibold text-slate-800">{it.name}</td>
                      <td className="py-2 px-3 text-center">{it.quantity || 1}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold">
                        {fmtInr2(it.amount * (it.quantity || 1))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-1">
                <div className="flex justify-between font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">{fmtInr2(externalBill.totalAmount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Paid</span>
                  <span className="tabular-nums">{fmtInr2(externalBill.paidAmount)}</span>
                </div>
                <div className="flex justify-between text-rose-700 font-black">
                  <span>Balance Due</span>
                  <span className="tabular-nums">{fmtInr2(externalBill.balanceAmount)}</span>
                </div>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="font-extrabold text-[#0b245b]">Payments Applied to This Bill</div>
            {payments.length === 0 ? (
              <div className="text-slate-400 italic">No payments recorded against this bill yet.</div>
            ) : (
              <div className="space-y-1.5">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div>
                      <span className="font-bold text-[#0b245b]">{p.receiptNo}</span> ·{' '}
                      <span>{fmtFeeDate(p.date)}</span> · <span>{p.method}</span>
                      {p.status === 'Void' && (
                        <span className="ml-2 text-rose-600 font-bold">(VOID)</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black tabular-nums">{fmtInr2(p.amount)}</span>
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(p)}
                        className="text-[#0b245b] font-bold hover:underline cursor-pointer"
                      >
                        Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <div className="flex items-center gap-2">
            {remaining > 0 && (
              <button
                type="button"
                onClick={onPayNow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                Record Payment ({fmtInr2(remaining)})
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ReceiptModalProps {
  settings: SchoolSettings;
  payment: SchoolFeePaymentRecord | null;
  onClose: () => void;
}

export const SchoolPaymentReceiptModal: React.FC<ReceiptModalProps> = ({
  settings,
  payment,
  onClose,
}) => {
  if (!payment) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#e5a91f]" />
            <span className="font-display font-black text-base">Official Fee Payment Receipt</span>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-[#0b245b]">
            <div className="flex items-start gap-3">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="School Logo"
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-contain border border-[#e5a91f] bg-white p-0.5 shrink-0"
              />
              <div>
                <div className="font-display text-lg font-black text-[#0b245b]">
                  {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
                </div>
                {settings.address && <div className="text-slate-500 mt-0.5">{settings.address}</div>}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${
                payment.status === 'Confirmed'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {payment.status === 'Confirmed' && payment.verifiedPayment ? 'Verified & Paid' : payment.status}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-slate-500">Receipt No</div>
              <div className="font-black text-[#0b245b]">{payment.receiptNo}</div>
            </div>
            <div className="text-right">
              <div className="text-slate-500">Payment Date</div>
              <div className="font-bold text-[#0f1b33]">{fmtFeeDate(payment.date)}</div>
            </div>
            <div>
              <div className="text-slate-500">Student</div>
              <div className="font-black text-[#0f1b33] uppercase">{payment.studentName}</div>
              <div className="text-slate-500">
                {payment.className}
                {payment.rollNo ? ` · Roll: ${payment.rollNo}` : ''} · Adm: {payment.admissionNo || '—'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-slate-500">Bill Reference</div>
              <div className="font-bold text-[#0f1b33]">{payment.billNo}</div>
              <div className="text-slate-500">{payment.monthsLabel}</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#eef1f6] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-500">
                  Amount Received ({payment.method})
                </div>
                {payment.reference && (
                  <div className="text-[11px] text-slate-600 mt-0.5">Ref / UTR: {payment.reference}</div>
                )}
              </div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums">
                {fmtInr2(payment.amount)}
              </div>
            </div>
            {typeof payment.remainingBalanceAfter === 'number' && (
              <div className="pt-2 border-t border-slate-300/70 flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-600">Remaining Balance on This Bill</span>
                <span
                  className={
                    payment.remainingBalanceAfter > 0 ? 'text-rose-600 font-black' : 'text-emerald-700 font-black'
                  }
                >
                  {fmtInr2(payment.remainingBalanceAfter)}
                </span>
              </div>
            )}
          </div>

          {payment.status === 'Void' && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold">
              Voided by {payment.voidedBy} on {payment.voidedAt}: {payment.voidReason}
            </div>
          )}

          <div className="pt-4 flex items-center justify-between text-[11px] text-slate-500">
            <span>Recorded by: {payment.recordedBy}</span>
            <span>Authorised Signatory</span>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => downloadSchoolReceiptPdf(settings, payment)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

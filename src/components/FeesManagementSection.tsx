import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileSpreadsheet,
  History,
  IndianRupee,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ClassFeeConfig,
  DEFAULT_CLASS_NAMES,
  FeePaymentMode,
  normalizeClassName,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  todayIsoDate,
} from '../types/school';
import {
  deleteStudentFeePaymentApi,
  recordStudentFeePaymentApi,
  saveClassFeesApi,
  updateStudentFeePlanApi,
} from '../services/apiClient';
import { MobileActionMenu } from './MobileActionMenu';

interface FeesManagementSectionProps {
  students: StudentRecord[];
  classes: SchoolClass[];
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
}

type FeeTab = 'class-fees' | 'student-fees';
type FeeStatus = 'Paid' | 'Partial' | 'Pending' | 'Not Set';

interface ClassFeeDraft {
  monthlyFee: string;
  annualFee: string;
  totalFee: string;
  totalManuallyEdited: boolean;
  notes: string;
}

const PAYMENT_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];

const MONTH_QUICK_LABELS = [
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
  'Admission Fee',
  'Full Session',
];

function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

function parseNonNeg(val: string): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(10_000_000, Math.round(n * 100) / 100);
}

export const FeesManagementSection: React.FC<FeesManagementSectionProps> = ({
  students,
  classes,
  classFees,
  studentFees,
  settings,
  onRefreshData,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<FeeTab>('class-fees');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Class-wise fee editing state
  const [editingClassName, setEditingClassName] = useState<string | null>(null);
  const [bulkEditingClasses, setBulkEditingClasses] = useState(false);
  const [classDrafts, setClassDrafts] = useState<Record<string, ClassFeeDraft>>({});
  const [savingClassFees, setSavingClassFees] = useState(false);

  // Student-wise fee filters
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FeeStatus>('ALL');

  // Student Payment / Fee Plan Modal state
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMonthLabel, setPayMonthLabel] = useState('Monthly Fee');
  const [payMode, setPayMode] = useState<FeePaymentMode>('Cash');
  const [payReceiptNo, setPayReceiptNo] = useState('');
  const [payNote, setPayNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Custom Fee / Concession section inside modal
  const [showPlanEditor, setShowPlanEditor] = useState(false);
  const [planCustomTotal, setPlanCustomTotal] = useState('');
  const [planDiscount, setPlanDiscount] = useState('0');
  const [planNote, setPlanNote] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // Inline payment delete confirmation
  const [confirmDeletePayId, setConfirmDeletePayId] = useState<string | null>(null);
  const [deletingPayId, setDeletingPayId] = useState<string | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  // Ordered class names across SchoolClass, DEFAULT_CLASS_NAMES, students, and classFees
  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    DEFAULT_CLASS_NAMES.forEach((n) => set.add(normalizeClassName(n)));
    students.forEach((s) => {
      const cn = normalizeClassName(s.className);
      if (cn) set.add(cn);
    });
    classFees.forEach((f) => {
      const cn = normalizeClassName(f.className);
      if (cn) set.add(cn);
    });
    return Array.from(set);
  }, [classes, students, classFees]);

  // Lookup maps
  const classFeeMap = useMemo(() => {
    const map = new Map<string, ClassFeeConfig>();
    for (const cfg of classFees) {
      map.set(normalizeClassName(cfg.className), cfg);
    }
    return map;
  }, [classFees]);

  const studentFeeMap = useMemo(() => {
    const map = new Map<string, StudentFeeRecord>();
    for (const rec of studentFees) {
      map.set(rec.studentId, rec);
    }
    return map;
  }, [studentFees]);

  // Computed student ledger rows
  const studentLedger = useMemo(() => {
    return students
      .map((student) => {
        const normClass = normalizeClassName(student.className);
        const classCfg = classFeeMap.get(normClass);
        const stuFee = studentFeeMap.get(student.id);

        const classMonthlyFee = classCfg?.monthlyFee ?? 0;
        const classAnnualFee = classCfg?.annualFee ?? 0;
        const classTotalFee = classCfg?.totalFee ?? 0;

        const hasCustomTotal =
          stuFee?.customTotalFee !== null && stuFee?.customTotalFee !== undefined;
        const baseTotalFee = hasCustomTotal ? Number(stuFee!.customTotalFee) : classTotalFee;
        const discount = stuFee?.discount ?? 0;
        const netPayable = Math.max(0, Math.round((baseTotalFee - discount) * 100) / 100);
        const paidAmount = stuFee?.paidAmount ?? 0;
        const dueAmount = Math.max(0, Math.round((netPayable - paidAmount) * 100) / 100);

        let status: FeeStatus = 'Not Set';
        if (netPayable > 0 || paidAmount > 0) {
          if (dueAmount <= 0) status = 'Paid';
          else if (paidAmount > 0) status = 'Partial';
          else status = 'Pending';
        }

        return {
          student,
          normClass,
          classMonthlyFee,
          classAnnualFee,
          classTotalFee,
          hasCustomTotal,
          baseTotalFee,
          discount,
          netPayable,
          paidAmount,
          dueAmount,
          status,
          record: stuFee ?? null,
          payments: stuFee?.payments ?? [],
        };
      })
      .sort((a, b) => {
        const classIdxA = orderedClassNames.indexOf(a.normClass);
        const classIdxB = orderedClassNames.indexOf(b.normClass);
        if (classIdxA !== classIdxB) return classIdxA - classIdxB;
        const rollA = parseInt(a.student.rollNo, 10);
        const rollB = parseInt(b.student.rollNo, 10);
        if (Number.isFinite(rollA) && Number.isFinite(rollB) && rollA !== rollB) {
          return rollA - rollB;
        }
        return a.student.name.localeCompare(b.student.name);
      });
  }, [students, classFeeMap, studentFeeMap, orderedClassNames]);

  // Class-wise summary rows
  const classSummaryRows = useMemo(() => {
    return orderedClassNames.map((className) => {
      const cfg = classFeeMap.get(className);
      const classRows = studentLedger.filter((r) => r.normClass === className);
      const expectedTotal = classRows.reduce((s, r) => s + r.netPayable, 0);
      const collectedTotal = classRows.reduce((s, r) => s + r.paidAmount, 0);
      const dueTotal = classRows.reduce((s, r) => s + r.dueAmount, 0);
      const paidStudents = classRows.filter((r) => r.status === 'Paid').length;

      return {
        className,
        studentCount: classRows.length,
        monthlyFee: cfg?.monthlyFee ?? 0,
        annualFee: cfg?.annualFee ?? 0,
        totalFee: cfg?.totalFee ?? 0,
        notes: cfg?.notes ?? '',
        updatedAt: cfg?.updatedAt ?? '',
        expectedTotal,
        collectedTotal,
        dueTotal,
        paidStudents,
      };
    });
  }, [orderedClassNames, classFeeMap, studentLedger]);

  // Overall KPI metrics
  const kpi = useMemo(() => {
    const totalExpected = studentLedger.reduce((s, r) => s + r.netPayable, 0);
    const totalCollected = studentLedger.reduce((s, r) => s + r.paidAmount, 0);
    const totalDue = studentLedger.reduce((s, r) => s + r.dueAmount, 0);
    const paidCount = studentLedger.filter((r) => r.status === 'Paid').length;
    const partialCount = studentLedger.filter((r) => r.status === 'Partial').length;
    const pendingCount = studentLedger.filter((r) => r.status === 'Pending').length;
    const collectionPct =
      totalExpected > 0 ? Math.min(100, Math.round((totalCollected / totalExpected) * 100)) : 0;
    const configuredClasses = classSummaryRows.filter((c) => c.totalFee > 0 || c.monthlyFee > 0).length;

    return {
      totalExpected,
      totalCollected,
      totalDue,
      paidCount,
      partialCount,
      pendingCount,
      collectionPct,
      configuredClasses,
    };
  }, [studentLedger, classSummaryRows]);

  // Filtered student rows for Tab 2
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return studentLedger.filter((row) => {
      if (classFilter !== 'ALL' && row.normClass !== classFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.student.name} ${row.student.rollNo} ${row.student.fatherName} ${row.student.admissionNo} ${row.normClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [studentLedger, studentSearch, classFilter, statusFilter]);

  const selectedLedgerRow = useMemo(
    () => (selectedStudentId ? studentLedger.find((r) => r.student.id === selectedStudentId) ?? null : null),
    [selectedStudentId, studentLedger]
  );

  // Start single class inline edit
  const startEditSingleClass = (className: string) => {
    const row = classSummaryRows.find((r) => r.className === className);
    setBulkEditingClasses(false);
    setEditingClassName(className);
    setClassDrafts({
      [className]: {
        monthlyFee: String(row?.monthlyFee ?? 0),
        annualFee: String(row?.annualFee ?? 0),
        totalFee: String(row?.totalFee ?? 0),
        totalManuallyEdited: false,
        notes: row?.notes ?? '',
      },
    });
  };

  // Start bulk edit all classes
  const startBulkEditAllClasses = () => {
    const drafts: Record<string, ClassFeeDraft> = {};
    for (const row of classSummaryRows) {
      drafts[row.className] = {
        monthlyFee: String(row.monthlyFee),
        annualFee: String(row.annualFee),
        totalFee: String(row.totalFee),
        totalManuallyEdited: false,
        notes: row.notes,
      };
    }
    setEditingClassName(null);
    setClassDrafts(drafts);
    setBulkEditingClasses(true);
  };

  const updateClassDraftField = (
    className: string,
    field: 'monthlyFee' | 'annualFee' | 'totalFee' | 'notes',
    value: string
  ) => {
    setClassDrafts((prev) => {
      const curr = prev[className] || {
        monthlyFee: '0',
        annualFee: '0',
        totalFee: '0',
        totalManuallyEdited: false,
        notes: '',
      };
      if (field === 'notes') {
        return { ...prev, [className]: { ...curr, notes: value } };
      }
      if (field === 'totalFee') {
        return {
          ...prev,
          [className]: { ...curr, totalFee: value, totalManuallyEdited: true },
        };
      }
      const nextMonthly = field === 'monthlyFee' ? value : curr.monthlyFee;
      const nextAnnual = field === 'annualFee' ? value : curr.annualFee;
      const autoTotal = Math.round((parseNonNeg(nextMonthly) * 12 + parseNonNeg(nextAnnual)) * 100) / 100;
      return {
        ...prev,
        [className]: {
          ...curr,
          [field]: value,
          totalFee: curr.totalManuallyEdited ? curr.totalFee : String(autoTotal),
        },
      };
    });
  };

  const handleSaveSingleClass = async (className: string) => {
    const draft = classDrafts[className];
    if (!draft) return;
    setSavingClassFees(true);
    try {
      const monthlyFee = parseNonNeg(draft.monthlyFee);
      const annualFee = parseNonNeg(draft.annualFee);
      const totalFee =
        draft.totalFee.trim() !== ''
          ? parseNonNeg(draft.totalFee)
          : Math.round((monthlyFee * 12 + annualFee) * 100) / 100;
      await saveClassFeesApi([
        {
          className,
          monthlyFee,
          annualFee,
          totalFee,
          notes: draft.notes.trim(),
        },
      ]);
      await onRefreshData();
      setEditingClassName(null);
      showNotice('success', `${className} fee structure saved (${formatINR(totalFee)}/session).`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save class fee.');
    } finally {
      setSavingClassFees(false);
    }
  };

  const handleSaveAllClasses = async () => {
    setSavingClassFees(true);
    try {
      const items = orderedClassNames.map((className) => {
        const draft = classDrafts[className];
        const monthlyFee = parseNonNeg(draft?.monthlyFee ?? '0');
        const annualFee = parseNonNeg(draft?.annualFee ?? '0');
        const totalFee =
          draft && draft.totalFee.trim() !== ''
            ? parseNonNeg(draft.totalFee)
            : Math.round((monthlyFee * 12 + annualFee) * 100) / 100;
        return {
          className,
          monthlyFee,
          annualFee,
          totalFee,
          notes: (draft?.notes ?? '').trim(),
        };
      });
      await saveClassFeesApi(items);
      await onRefreshData();
      setBulkEditingClasses(false);
      showNotice('success', `Saved fee structure for all ${items.length} classes.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save class fees.');
    } finally {
      setSavingClassFees(false);
    }
  };

  // Open Payment Modal for a student
  const openStudentModal = (studentId: string) => {
    const row = studentLedger.find((r) => r.student.id === studentId);
    if (!row) return;
    setSelectedStudentId(studentId);
    const defaultAmt =
      row.classMonthlyFee > 0 && row.dueAmount >= row.classMonthlyFee
        ? row.classMonthlyFee
        : row.dueAmount > 0
          ? row.dueAmount
          : '';
    setPayAmount(defaultAmt !== '' ? String(defaultAmt) : '');
    setPayDate(todayIsoDate());
    const currentMonth = new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    setPayMonthLabel(currentMonth);
    setPayMode('Cash');
    setPayReceiptNo('');
    setPayNote('');
    setShowPlanEditor(false);
    setPlanCustomTotal(
      row.record?.customTotalFee !== null && row.record?.customTotalFee !== undefined
        ? String(row.record.customTotalFee)
        : ''
    );
    setPlanDiscount(String(row.record?.discount ?? 0));
    setPlanNote(row.record?.note ?? '');
    setConfirmDeletePayId(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLedgerRow) return;
    const amount = parseNonNeg(payAmount);
    if (amount <= 0) {
      showNotice('error', 'Please enter a valid fee amount greater than ₹0.');
      return;
    }
    setSavingPayment(true);
    try {
      await recordStudentFeePaymentApi({
        studentId: selectedLedgerRow.student.id,
        amount,
        date: payDate || todayIsoDate(),
        monthLabel: payMonthLabel.trim() || 'Tuition Fee',
        mode: payMode,
        receiptNo: payReceiptNo.trim(),
        note: payNote.trim(),
      });
      await onRefreshData();
      setPayAmount('');
      setPayReceiptNo('');
      setPayNote('');
      showNotice(
        'success',
        `Recorded ${formatINR(amount)} payment for ${selectedLedgerRow.student.name}.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleSaveStudentFeePlan = async () => {
    if (!selectedLedgerRow) return;
    setSavingPlan(true);
    try {
      const customTotalFee =
        planCustomTotal.trim() === '' ? null : parseNonNeg(planCustomTotal);
      const discount = parseNonNeg(planDiscount);
      await updateStudentFeePlanApi(selectedLedgerRow.student.id, {
        customTotalFee,
        discount,
        note: planNote.trim(),
      });
      await onRefreshData();
      setShowPlanEditor(false);
      showNotice('success', `Updated fee plan for ${selectedLedgerRow.student.name}.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update student fee plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!selectedLedgerRow) return;
    setDeletingPayId(paymentId);
    try {
      await deleteStudentFeePaymentApi(selectedLedgerRow.student.id, paymentId);
      await onRefreshData();
      setConfirmDeletePayId(null);
      showNotice('success', 'Payment entry removed.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to remove payment.');
    } finally {
      setDeletingPayId(null);
    }
  };

  // Export Fees Report to Multi-Sheet Excel (.xlsx)
  const handleExportFeesExcel = () => {
    const wb = XLSX.utils.book_new();
    const session = settings.defaultSession || '2026-27';

    // Sheet 1: Summary
    const summaryData = [
      [settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'],
      [`Super Admin Fee Collection Report — Session ${session}`],
      [`Generated on: ${new Date().toLocaleString('en-IN')}`],
      [],
      ['Metric', 'Value'],
      ['Total Students', studentLedger.length],
      ['Configured Classes', `${kpi.configuredClasses} / ${classSummaryRows.length}`],
      ['Total Expected Session Fees (₹)', kpi.totalExpected],
      ['Total Collected Fees (₹)', kpi.totalCollected],
      ['Total Pending / Due Fees (₹)', kpi.totalDue],
      ['Collection Rate (%)', `${kpi.collectionPct}%`],
      ['Fully Paid Students', kpi.paidCount],
      ['Partially Paid Students', kpi.partialCount],
      ['Pending Students', kpi.pendingCount],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary['!cols'] = [{ wch: 36 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    // Sheet 2: Class-Wise Fee Structure
    const classRowsData = [
      [
        'SN',
        'Class',
        'Students',
        'Monthly Fee (₹)',
        'Annual / Other Fee (₹)',
        'Total Fee / Student (₹)',
        'Class Expected (₹)',
        'Collected (₹)',
        'Due (₹)',
        'Notes',
      ],
      ...classSummaryRows.map((c, idx) => [
        idx + 1,
        c.className,
        c.studentCount,
        c.monthlyFee,
        c.annualFee,
        c.totalFee,
        c.expectedTotal,
        c.collectedTotal,
        c.dueTotal,
        c.notes || '',
      ]),
    ];
    const wsClasses = XLSX.utils.aoa_to_sheet(classRowsData);
    wsClasses['!cols'] = [
      { wch: 5 },
      { wch: 15 },
      { wch: 10 },
      { wch: 15 },
      { wch: 20 },
      { wch: 22 },
      { wch: 18 },
      { wch: 15 },
      { wch: 14 },
      { wch: 26 },
    ];
    XLSX.utils.book_append_sheet(wb, wsClasses, 'Class-Wise Fees');

    // Sheet 3: Student Fee Ledger
    const studentRowsData = [
      [
        'SN',
        'Roll No',
        'Student Name',
        'Father Name',
        'Class',
        'Section',
        'Monthly Fee (₹)',
        'Session Fee (₹)',
        'Discount (₹)',
        'Net Payable (₹)',
        'Paid (₹)',
        'Due (₹)',
        'Status',
        'Payments Count',
        'Last Payment Date',
      ],
      ...studentLedger.map((r, idx) => [
        idx + 1,
        r.student.rollNo || '',
        r.student.name,
        r.student.fatherName || '',
        r.normClass,
        r.student.section || 'A',
        r.classMonthlyFee,
        r.baseTotalFee,
        r.discount,
        r.netPayable,
        r.paidAmount,
        r.dueAmount,
        r.status,
        r.payments.length,
        r.payments[0]?.date || '',
      ]),
    ];
    const wsStudents = XLSX.utils.aoa_to_sheet(studentRowsData);
    wsStudents['!cols'] = [
      { wch: 5 },
      { wch: 9 },
      { wch: 24 },
      { wch: 22 },
      { wch: 13 },
      { wch: 8 },
      { wch: 15 },
      { wch: 15 },
      { wch: 13 },
      { wch: 15 },
      { wch: 13 },
      { wch: 13 },
      { wch: 11 },
      { wch: 14 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, wsStudents, 'Student Fee Ledger');

    const safeSession = session.replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `SV_Gurukulam_Fees_Report_${safeSession}.xlsx`);
    showNotice('success', 'Fees report exported to Excel (.xlsx).');
  };

  return (
    <section id="super-admin-fees">
      {/* Sibaq Concave Top Tab Header */}
      <div className="flex justify-center">
        <div className="sibaq-sec-tab px-8 sm:px-12 pt-3 pb-2 font-display text-lg sm:text-xl font-black tracking-tight text-[#0f1b33] inline-flex items-center gap-2">
          <IndianRupee className="w-5 h-5 text-[#0b245b]" />
          Fees Management
        </div>
      </div>

      <div className="rounded-[28px] sm:rounded-[32px] bg-[#eef1f6] p-5 sm:p-7 space-y-5">
        {/* Inline Toast Banner */}
        {feedback && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-rose-50 text-rose-900 border border-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top 4 Fee Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-[22px] bg-[#0b245b] text-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Total Expected Fee
              </span>
              <span className="w-8 h-8 rounded-xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-xl sm:text-2xl font-black tabular-nums leading-tight">
              {formatINR(kpi.totalExpected)}
            </div>
            <div className="mt-1 text-[11px] text-[#fff1b8] font-semibold">
              {kpi.configuredClasses}/{classSummaryRows.length} classes fee set
            </div>
          </div>

          <div className="rounded-[22px] bg-white border border-emerald-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Total Collected
              </span>
              <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-xl sm:text-2xl font-black text-emerald-700 tabular-nums leading-tight">
              {formatINR(kpi.totalCollected)}
            </div>
            <div className="mt-1 text-[11px] text-slate-600 font-semibold tabular-nums">
              {kpi.collectionPct}% collected
            </div>
          </div>

          <div className="rounded-[22px] bg-[#e5a91f] text-[#0f1b33] p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
                Total Balance / Due
              </span>
              <span className="w-8 h-8 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
                <IndianRupee className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-xl sm:text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
              {formatINR(kpi.totalDue)}
            </div>
            <div className="mt-1 text-[11px] text-[#0b245b]/80 font-bold">
              Remaining across students
            </div>
          </div>

          <div className="rounded-[22px] bg-white border border-slate-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Student Fee Status
              </span>
              <span className="w-8 h-8 rounded-xl bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-xl sm:text-2xl font-black text-[#0f1b33] tabular-nums leading-tight">
              {kpi.paidCount}{' '}
              <span className="text-xs font-sans font-bold text-slate-500">
                / {studentLedger.length} Paid
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-bold tabular-nums">
              <span className="text-amber-700">{kpi.partialCount} Partial</span>
              <span className="text-slate-300">·</span>
              <span className="text-rose-700">{kpi.pendingCount} Pending</span>
            </div>
          </div>
        </div>

        {/* Sub-Tabs + Export Excel Button */}
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="inline-flex rounded-full bg-white p-1 border border-slate-200/90 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveSubTab('class-fees')}
              className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'class-fees'
                  ? 'bg-[#0b245b] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0b245b]'
              }`}
            >
              <span className="sm:hidden">Class Fees</span>
              <span className="hidden sm:inline">Class-Wise Fees ({classSummaryRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('student-fees')}
              className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'student-fees'
                  ? 'bg-[#0b245b] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0b245b]'
              }`}
            >
              <span className="sm:hidden">Students</span>
              <span className="hidden sm:inline">Student Fee Payments ({studentLedger.length})</span>
            </button>
          </div>

          {/* Mobile 3-Dots Actions (or Save/Cancel when bulk editing) */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            {activeSubTab === 'class-fees' && bulkEditingClasses ? (
              <>
                <button
                  type="button"
                  disabled={savingClassFees}
                  onClick={handleSaveAllClasses}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingClassFees ? '...' : 'Save'}
                </button>
                <button
                  type="button"
                  disabled={savingClassFees}
                  onClick={() => setBulkEditingClasses(false)}
                  className="h-9 px-3 rounded-xl bg-white text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </>
            ) : (
              <MobileActionMenu
                label="Fee options"
                items={[
                  {
                    id: 'bulk-edit-fees',
                    label: 'Set All Class Fees',
                    icon: <Edit3 className="w-4 h-4 text-amber-700" />,
                    tone: 'amber',
                    hidden: activeSubTab !== 'class-fees' || bulkEditingClasses,
                    onClick: startBulkEditAllClasses,
                  },
                  {
                    id: 'export-fees-excel',
                    label: 'Export Fees Excel',
                    icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                    tone: 'emerald',
                    onClick: handleExportFeesExcel,
                  },
                ]}
              />
            )}
          </div>

          {/* Desktop Full Actions */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            {activeSubTab === 'class-fees' && !bulkEditingClasses && (
              <button
                type="button"
                onClick={startBulkEditAllClasses}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Set All Class Fees
              </button>
            )}
            {activeSubTab === 'class-fees' && bulkEditingClasses && (
              <>
                <button
                  type="button"
                  disabled={savingClassFees}
                  onClick={handleSaveAllClasses}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingClassFees ? 'Saving...' : 'Save All Class Fees'}
                </button>
                <button
                  type="button"
                  disabled={savingClassFees}
                  onClick={() => setBulkEditingClasses(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleExportFeesExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Fees Excel
            </button>
          </div>
        </div>

        {/* TAB 1: CLASS-WISE FEE STRUCTURE */}
        {activeSubTab === 'class-fees' && (
          <div className="bg-white border border-slate-200/90 rounded-[22px] overflow-hidden shadow-2xs">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-extrabold text-[#0f1b33]">
                  Class-Wise Fee Structure — Session {settings.defaultSession || '2026-27'}
                </h3>
                <p className="text-xs text-slate-500">
                  Set Monthly Fee, Annual/Exam Fee, or Session Total Fee for each class. Changing Monthly or Annual auto-calculates 12-month Total Fee (or type any custom Total).
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-[#0b245b] text-white text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-3.5 w-12 text-center">SN</th>
                    <th className="py-3 px-3.5">Class</th>
                    <th className="py-3 px-3 text-center">Students</th>
                    <th className="py-3 px-3 text-right">Monthly Fee (₹)</th>
                    <th className="py-3 px-3 text-right">Annual / Other (₹)</th>
                    <th className="py-3 px-3 text-right">Total / Student (₹)</th>
                    <th className="py-3 px-3 text-right">Collected</th>
                    <th className="py-3 px-3 text-right">Due</th>
                    <th className="py-3 px-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                  {classSummaryRows.map((row, index) => {
                    const isEditingRow = bulkEditingClasses || editingClassName === row.className;
                    const draft = classDrafts[row.className];
                    return (
                      <tr
                        key={row.className}
                        className="hover:bg-[#eef1f6]/55 transition-colors"
                      >
                        <td className="py-3 px-3.5 text-center font-mono-num font-bold text-slate-500">
                          {index + 1}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-extrabold text-[#0b245b]">{row.className}</div>
                          {!isEditingRow && row.notes && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {row.notes}
                            </div>
                          )}
                          {isEditingRow && (
                            <input
                              type="text"
                              value={draft?.notes ?? ''}
                              onChange={(e) =>
                                updateClassDraftField(row.className, 'notes', e.target.value)
                              }
                              placeholder="Optional note (e.g. Exam + Tuition)"
                              className="mt-1 w-44 px-2 py-1 rounded-lg border border-slate-300 text-[11px] text-slate-700 focus:outline-none focus:border-[#0b245b]"
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setClassFilter(row.className);
                              setActiveSubTab('student-fees');
                            }}
                            className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-[#0b245b]/10 hover:bg-[#0b245b] hover:text-white text-[#0b245b] text-xs font-extrabold tabular-nums transition-colors cursor-pointer"
                            title={`View ${row.className} student fees`}
                          >
                            {row.studentCount}
                          </button>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {isEditingRow ? (
                            <input
                              type="number"
                              min={0}
                              step="50"
                              value={draft?.monthlyFee ?? '0'}
                              onChange={(e) =>
                                updateClassDraftField(row.className, 'monthlyFee', e.target.value)
                              }
                              aria-label={`${row.className} Monthly Fee`}
                              className="w-24 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
                            />
                          ) : (
                            <span className="font-semibold text-slate-700">
                              {formatINR(row.monthlyFee)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {isEditingRow ? (
                            <input
                              type="number"
                              min={0}
                              step="50"
                              value={draft?.annualFee ?? '0'}
                              onChange={(e) =>
                                updateClassDraftField(row.className, 'annualFee', e.target.value)
                              }
                              aria-label={`${row.className} Annual Fee`}
                              className="w-24 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
                            />
                          ) : (
                            <span className="font-semibold text-slate-700">
                              {formatINR(row.annualFee)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {isEditingRow ? (
                            <input
                              type="number"
                              min={0}
                              step="100"
                              value={draft?.totalFee ?? '0'}
                              onChange={(e) =>
                                updateClassDraftField(row.className, 'totalFee', e.target.value)
                              }
                              aria-label={`${row.className} Total Fee`}
                              className="w-28 text-right px-2.5 py-1.5 rounded-lg border-2 border-[#0b245b]/40 bg-blue-50/40 font-extrabold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
                            />
                          ) : (
                            <span className="font-extrabold text-[#0b245b]">
                              {formatINR(row.totalFee)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                          {formatINR(row.collectedTotal)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-rose-700">
                          {formatINR(row.dueTotal)}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          {bulkEditingClasses ? (
                            <span className="text-[11px] font-semibold text-slate-400">
                              Bulk mode
                            </span>
                          ) : editingClassName === row.className ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingClassFees}
                                onClick={() => handleSaveSingleClass(row.className)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingClassName(null)}
                                className="px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditSingleClass(row.className)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0b245b]/10 hover:bg-[#0b245b] hover:text-white text-[#0b245b] text-xs font-bold transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit Fee
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: STUDENT-WISE FEE LEDGER */}
        {activeSubTab === 'student-fees' && (
          <div className="bg-white border border-slate-200/90 rounded-[22px] overflow-hidden shadow-2xs">
            {/* Search & Filters Bar */}
            <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student, roll, father name..."
                    className="w-full pl-9 pr-3 py-2 rounded-full border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#0b245b]"
                  />
                </div>

                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  aria-label="Filter Students by Class"
                  className="px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="ALL">All Classes ({studentLedger.length})</option>
                  {orderedClassNames.map((cn) => {
                    const cnt = studentLedger.filter((r) => r.normClass === cn).length;
                    return (
                      <option key={cn} value={cn}>
                        {cn} ({cnt})
                      </option>
                    );
                  })}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | FeeStatus)}
                  aria-label="Filter Students by Fee Status"
                  className="px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="ALL">All Status</option>
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                  <option value="Pending">Pending</option>
                  <option value="Not Set">Fee Not Set</option>
                </select>
              </div>

              <div className="text-xs font-bold text-slate-500 tabular-nums">
                Showing {filteredStudents.length} of {studentLedger.length} students
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <div className="text-sm font-bold text-slate-700">
                  No students match the current filter.
                </div>
                <p className="text-xs text-slate-500">
                  Add students in the Students section or clear your search/class filter.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse min-w-[840px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-[#0b245b] text-white text-[11px] font-bold uppercase tracking-wider">
                      <th className="py-3 px-3.5 w-12 text-center">SN</th>
                      <th className="py-3 px-3 w-16 text-center">Roll</th>
                      <th className="py-3 px-3.5">Student &amp; Father</th>
                      <th className="py-3 px-3">Class</th>
                      <th className="py-3 px-3 text-right">Total Fee</th>
                      <th className="py-3 px-3 text-right">Paid</th>
                      <th className="py-3 px-3 text-right">Due</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                    {filteredStudents.map((row, idx) => (
                      <tr
                        key={row.student.id}
                        className="hover:bg-[#eef1f6]/55 transition-colors"
                      >
                        <td className="py-3 px-3.5 text-center font-mono-num font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num font-bold text-slate-700">
                          {row.student.rollNo || '-'}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-extrabold text-[#0f1b33]">{row.student.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.student.fatherName ? `S/O ${row.student.fatherName}` : ''}
                            {row.student.phone ? ` · ${row.student.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-[#0b245b]">{row.normClass}</span>
                          {row.classMonthlyFee > 0 && (
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              {formatINR(row.classMonthlyFee)}/mo
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-bold text-[#0f1b33]">
                            {formatINR(row.netPayable)}
                          </div>
                          {(row.hasCustomTotal || row.discount > 0) && (
                            <div className="text-[10px] text-amber-700 font-semibold">
                              {row.hasCustomTotal ? 'Custom' : ''}
                              {row.hasCustomTotal && row.discount > 0 ? ' · ' : ''}
                              {row.discount > 0 ? `-${formatINR(row.discount)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-extrabold text-emerald-700">
                            {formatINR(row.paidAmount)}
                          </div>
                          {row.payments.length > 0 && (
                            <div className="text-[10px] text-slate-400">
                              {row.payments.length}{' '}
                              {row.payments.length === 1 ? 'entry' : 'entries'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-extrabold text-rose-700">
                          {formatINR(row.dueAmount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                              row.status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.status === 'Partial'
                                  ? 'bg-amber-100 text-amber-800'
                                  : row.status === 'Pending'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openStudentModal(row.student.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />
                            Collect / Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* STUDENT FEE COLLECTION & HISTORY MODAL */}
      {selectedLedgerRow && (
        <div
          className="fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedStudentId(null)}
        >
          <div
            className="bg-white rounded-[26px] border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 bg-[#0b245b] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-lg font-black truncate">
                  {selectedLedgerRow.student.name}
                </div>
                <div className="text-xs text-[#fff1b8] font-semibold truncate">
                  {selectedLedgerRow.normClass}
                  {selectedLedgerRow.student.section ? ` (${selectedLedgerRow.student.section})` : ''}
                  {selectedLedgerRow.student.rollNo ? ` · Roll ${selectedLedgerRow.student.rollNo}` : ''}
                  {selectedLedgerRow.student.fatherName
                    ? ` · S/O ${selectedLedgerRow.student.fatherName}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                aria-label="Close fee modal"
                className="w-9 h-9 rounded-full bg-[#e5a91f] text-[#0b245b] hover:bg-[#f2ba34] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {/* Live Fee Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-[#eef1f6] p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Net Payable</div>
                  <div className="text-base font-black text-[#0b245b] tabular-nums mt-0.5">
                    {formatINR(selectedLedgerRow.netPayable)}
                  </div>
                  <div className="text-[10px] text-slate-500 tabular-nums">
                    Class: {formatINR(selectedLedgerRow.classTotalFee)}
                  </div>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Paid So Far</div>
                  <div className="text-base font-black text-emerald-700 tabular-nums mt-0.5">
                    {formatINR(selectedLedgerRow.paidAmount)}
                  </div>
                  <div className="text-[10px] text-emerald-700/80">
                    {selectedLedgerRow.payments.length} payment(s)
                  </div>
                </div>
                <div className="rounded-2xl bg-rose-50 border border-rose-100 p-3">
                  <div className="text-[10px] font-bold uppercase text-rose-700">Balance Due</div>
                  <div className="text-base font-black text-rose-700 tabular-nums mt-0.5">
                    {formatINR(selectedLedgerRow.dueAmount)}
                  </div>
                  <div className="text-[10px] text-rose-700/80">{selectedLedgerRow.status}</div>
                </div>
                <div className="rounded-2xl bg-amber-50 border border-amber-100 p-3">
                  <div className="text-[10px] font-bold uppercase text-amber-800">Concession</div>
                  <div className="text-base font-black text-amber-800 tabular-nums mt-0.5">
                    {formatINR(selectedLedgerRow.discount)}
                  </div>
                  <div className="text-[10px] text-amber-800/80">
                    {selectedLedgerRow.hasCustomTotal ? 'Custom Fee Set' : 'Standard Class Fee'}
                  </div>
                </div>
              </div>

              {/* Record New Payment Form */}
              <form
                onSubmit={handleRecordPayment}
                className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-slate-50/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-[#0b245b]">
                    Record New Fee Payment
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedLedgerRow.classMonthlyFee > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayAmount(String(selectedLedgerRow.classMonthlyFee))}
                        className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-[#0b245b] text-[11px] font-bold text-[#0b245b] cursor-pointer tabular-nums"
                      >
                        1 Month ({formatINR(selectedLedgerRow.classMonthlyFee)})
                      </button>
                    )}
                    {selectedLedgerRow.dueAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayAmount(String(selectedLedgerRow.dueAmount))}
                        className="px-2.5 py-1 rounded-full bg-[#e5a91f]/25 hover:bg-[#e5a91f]/45 text-[11px] font-extrabold text-[#0b245b] cursor-pointer tabular-nums"
                      >
                        Full Due ({formatINR(selectedLedgerRow.dueAmount)})
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Amount Received (₹) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="e.g. 1200"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-extrabold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      For Month / Installment *
                    </label>
                    <input
                      type="text"
                      list="fee-month-labels"
                      required
                      value={payMonthLabel}
                      onChange={(e) => setPayMonthLabel(e.target.value)}
                      placeholder="e.g. April 2026 / Q1 Fee"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                    />
                    <datalist id="fee-month-labels">
                      {MONTH_QUICK_LABELS.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={payMode}
                      onChange={(e) => setPayMode(e.target.value as FeePaymentMode)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Receipt No. (Optional)
                    </label>
                    <input
                      type="text"
                      value={payReceiptNo}
                      onChange={(e) => setPayReceiptNo(e.target.value)}
                      placeholder="e.g. RCPT-104"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0b245b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Remarks / Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="e.g. Paid by father"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0b245b]"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4 text-[#e5a91f]" />
                    {savingPayment ? 'Saving Payment...' : 'Save Fee Payment'}
                  </button>
                </div>
              </form>

              {/* Collapsible Custom Fee / Concession Editor */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPlanEditor((prev) => !prev)}
                  className="w-full px-4 py-3 bg-white hover:bg-slate-50 flex items-center justify-between text-xs sm:text-sm font-extrabold text-[#0f1b33] cursor-pointer"
                >
                  <span>Custom Student Fee / Discount (Optional)</span>
                  {showPlanEditor ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>
                {showPlanEditor && (
                  <div className="p-4 border-t border-slate-100 bg-slate-50/40 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Custom Session Fee (₹) — Leave blank for Class Fee
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={planCustomTotal}
                          onChange={(e) => setPlanCustomTotal(e.target.value)}
                          placeholder={`Class default: ${selectedLedgerRow.classTotalFee}`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Concession / Discount (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={planDiscount}
                          onChange={(e) => setPlanDiscount(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Fee Plan Note
                      </label>
                      <input
                        type="text"
                        value={planNote}
                        onChange={(e) => setPlanNote(e.target.value)}
                        placeholder="e.g. Sibling discount / Hostel included"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingPlan}
                        onClick={handleSaveStudentFeePlan}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingPlan ? 'Saving...' : 'Update Student Fee Plan'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Payment History List */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0f1b33]">
                  <History className="w-4 h-4 text-[#0b245b]" />
                  Payment History ({selectedLedgerRow.payments.length})
                </div>

                {selectedLedgerRow.payments.length === 0 ? (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 py-6 text-center text-xs text-slate-500">
                    Abhi tak koi fee payment record nahi hai.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
                    {selectedLedgerRow.payments.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                              {formatINR(entry.amount)}
                            </span>
                            <span className="text-xs font-bold text-[#0f1b33]">
                              · {entry.monthLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#eef1f6] text-[10px] font-bold text-[#0b245b]">
                              {entry.mode}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Date: {entry.date}
                            {entry.receiptNo ? ` · Receipt: ${entry.receiptNo}` : ''}
                            {entry.note ? ` · ${entry.note}` : ''}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {confirmDeletePayId === entry.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingPayId === entry.id}
                                onClick={() => handleDeletePayment(entry.id)}
                                className="px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                              >
                                {deletingPayId === entry.id ? 'Removing...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePayId(null)}
                                className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePayId(entry.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Remove payment entry"
                              aria-label="Remove payment entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

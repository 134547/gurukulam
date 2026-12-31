import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  BedDouble,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronUp,
  Clock,
  CreditCard,
  History,
  IndianRupee,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquareText,
  Receipt,
  School,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import {
  AuthUser,
  ClassFeeConfig,
  FeePaymentEntry,
  FeePaymentMode,
  getIstTodayIso,
  ResultCardRecord,
  SCHOOL_EMBLEM_URL,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
} from '../types/school';
import type { HostelModuleData } from '../types/erp';
import type { HostelPaymentMethod, HostelPaymentTransaction } from '../types/hostelFee';
import {
  ACADEMIC_MONTHS,
  type SchoolFeeModuleData,
  type SchoolFeePaymentRecord,
} from '../types/schoolFee';
import { deleteStudentFeePaymentApi } from '../services/apiClient';
import {
  collectHostelPaymentApi,
  fetchStudentCompleteFeeSummaryApi,
  recordSchoolFeeAdvancePaymentApi,
  recordSchoolFeePaymentV2Api,
} from '../services/erpApiClient';
import {
  buildCompleteStudentFeeSummary,
  type CompletePaymentTransaction,
  type CompleteStudentFeeSummary,
} from '../utils/completeStudentFeeSummary';
import { StudentsView } from './AcademicModules';
import { ProfileView } from './ProfileView';
import { FeeReceiptModal } from './feePortal/FeeReceiptModal';
import { FeeStructureReportsTab } from './feePortal/FeeStructureReportsTab';
import { ManageStudentFeesTab } from './feePortal/ManageStudentFeesTab';
import {
  HostelReceiptModal,
  StudentAllTimeHistoryPanel,
  StudentCompleteFeeSummaryCards,
} from './feePortal/StudentCompleteFeePanel';
import { SchoolPaymentReceiptModal } from './fees/StudentLedgerAndCombinedBill';
import { AdmissionAutoBillingCard } from './fees/AdmissionAutoBillingCard';
import { KhatabookView } from './fees/KhatabookView';
import { AutoMonthlySmsPanel } from './AutoMonthlySmsPanel';
import {
  computeStudentFeeRows,
  feeStatusBadgeClass,
  fmtFeePortalDate,
  fmtInr,
  roundMoney,
  type StudentFeeStatus,
} from './feePortal/feePortalPdf';

type FeeTabId =
  | 'dashboard'
  | 'khatabook'
  | 'collect'
  | 'history'
  | 'manage-students'
  | 'reminders'
  | 'students-directory'
  | 'reports'
  | 'account';

interface ReceiptState {
  student: StudentRecord;
  payment: FeePaymentEntry;
  totalFee: number;
  totalPaid: number;
  remainingAfter: number;
}

interface FeePortalWorkspaceProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
  results: ResultCardRecord[];
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  schoolFeeData?: SchoolFeeModuleData;
  hostel?: HostelModuleData;
  onRefreshData: () => Promise<void>;
  onSaveStudent: (
    id: string | null,
    data: Omit<StudentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
  onBulkDeleteStudents: (payload: {
    ids?: string[];
    deleteAll?: boolean;
    className?: string;
  }) => Promise<{ deletedCount: number }>;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
  onExitToSchoolPortal?: () => void;
}

const FEE_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];

const NAV_ITEMS: Array<{
  id: FeeTabId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Fees Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'khatabook', label: 'Khatabook (All Students)', shortLabel: 'Khatabook', icon: BookOpen },
  { id: 'collect', label: 'Collect Fees', shortLabel: 'Collect', icon: CreditCard },
  { id: 'history', label: 'Payment History', shortLabel: 'History', icon: History },
  { id: 'manage-students', label: 'Manage Student Fees', shortLabel: 'Fees Plan', icon: Users },
  { id: 'reminders', label: 'Monthly Reminders', shortLabel: 'Reminders', icon: MessageSquareText },
  { id: 'reports', label: 'Fee Structure & Reports', shortLabel: 'Reports', icon: BarChart3 },
  { id: 'account', label: 'Account & Security', shortLabel: 'Account', icon: UserCircle2 },
];

export const FeePortalWorkspace: React.FC<FeePortalWorkspaceProps> = ({
  authUser,
  settings,
  classes,
  students,
  results,
  classFees,
  studentFees,
  schoolFeeData,
  hostel,
  onRefreshData,
  onSaveStudent,
  onDeleteStudent,
  onBulkDeleteStudents,
  onUserUpdated,
  onSignOut,
  onExitToSchoolPortal,
}) => {
  const [activeTab, setActiveTab] = useState<FeeTabId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [logoErr, setLogoErr] = useState(false);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [profileMenuOpen]);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [schoolV2Receipt, setSchoolV2Receipt] = useState<SchoolFeePaymentRecord | null>(null);
  const [hostelReceipt, setHostelReceipt] = useState<HostelPaymentTransaction | null>(null);

  // Dashboard filters
  const [dashSearch, setDashSearch] = useState('');
  const [dashClassFilter, setDashClassFilter] = useState('ALL');
  const [dashStatusFilter, setDashStatusFilter] = useState<'ALL' | StudentFeeStatus>('ALL');

  // Collection form state
  const [collectSearch, setCollectSearch] = useState('');
  const [collectClassFilter, setCollectClassFilter] = useState('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [collectCategory, setCollectCategory] = useState<'School' | 'Hostel'>('School');
  const [selectedSchoolBillKey, setSelectedSchoolBillKey] = useState<string>('general'); // 'general' or 'monthly:<id>' or 'external:<id>'
  const [amountInput, setAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => getIstTodayIso());
  const [paymentMode, setPaymentMode] = useState<FeePaymentMode>('Cash');
  const [monthLabel, setMonthLabel] = useState('Tuition Fee');
  const [selectedCollectMonths, setSelectedCollectMonths] = useState<string[]>([]);
  const [isCollectAdvanceFull, setIsCollectAdvanceFull] = useState(false);
  const [referenceInput, setReferenceInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [verifiedChecked, setVerifiedChecked] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Live server-verified complete summary for selected student
  const [liveSummary, setLiveSummary] = useState<CompleteStudentFeeSummary | null>(null);
  const [loadingLiveSummary, setLoadingLiveSummary] = useState(false);
  const [liveSummaryError, setLiveSummaryError] = useState<string | null>(null);
  const summaryReqIdRef = useRef(0);

  // History filters & inline confirm delete (super admin only)
  const [historySearch, setHistorySearch] = useState('');
  const [historyClassFilter, setHistoryClassFilter] = useState('ALL');
  const [historyModeFilter, setHistoryModeFilter] = useState<'ALL' | FeePaymentMode>('ALL');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<'ALL' | 'School' | 'Hostel'>('ALL');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const isSuperAdmin =
    authUser.role === 'super_admin' || Boolean(authUser.isDirectorOrPrincipal);

  const showToast = (kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  const asOfIso = useMemo(() => getIstTodayIso(), []);
  const currentSession =
    settings.defaultSession || schoolFeeData?.settings?.defaultSession || '2026-27';

  // Legacy plan rows kept for ManageStudentFeesTab & FeeStructureReportsTab compatibility
  const legacyStudentRows = useMemo(
    () => computeStudentFeeRows(students, classFees, studentFees),
    [students, classFees, studentFees]
  );

  // Authoritative unified School + Hostel summaries (single source of truth for Dashboard & Collection!)
  const studentSummaries = useMemo<CompleteStudentFeeSummary[]>(() => {
    return [...students]
      .sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name);
      })
      .map((student) =>
        buildCompleteStudentFeeSummary({
          student,
          asOfIso,
          currentSession,
          classFees,
          studentFees,
          schoolFees: schoolFeeData,
          hostel,
        })
      );
  }, [students, classFees, studentFees, schoolFeeData, hostel, asOfIso, currentSession]);

  const summaryByStudentId = useMemo(() => {
    const map = new Map<string, CompleteStudentFeeSummary>();
    studentSummaries.forEach((s) => map.set(s.studentId, s));
    return map;
  }, [studentSummaries]);

  // Unified studentRows view synced with authoritative School + Hostel totals
  const studentRows = useMemo(() => {
    return legacyStudentRows.map((row) => {
      const sum = summaryByStudentId.get(row.student.id);
      if (!sum) return row;
      return {
        ...row,
        monthlyFee: sum.school.monthlyRate > 0 ? sum.school.monthlyRate : row.monthlyFee,
        totalFee: sum.grandTotal.totalFees,
        paidFee: sum.grandTotal.totalPaid,
        remainingFee: sum.grandTotal.remainingBalance,
        status: sum.grandTotal.status,
      };
    });
  }, [legacyStudentRows, summaryByStudentId]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    classes.forEach((c) => c.name && set.add(c.name));
    studentRows.forEach((r) => r.className && set.add(r.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [classes, studentRows]);

  // Dashboard KPIs (synced 1:1 with School + Hostel complete summaries)
  const kpis = useMemo(() => {
    let totalFees = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    let schoolFeesTotal = 0;
    let schoolPaidTotal = 0;
    let hostelFeesTotal = 0;
    let hostelPaidTotal = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    for (const s of studentSummaries) {
      totalFees += s.grandTotal.totalFees;
      totalPaid += s.grandTotal.totalPaid;
      totalRemaining += s.grandTotal.remainingBalance;
      schoolFeesTotal += s.school.totalFees;
      schoolPaidTotal += s.school.totalPaid;
      hostelFeesTotal += s.hostel.totalFees;
      hostelPaidTotal += s.hostel.totalPaid;
      if (s.grandTotal.status === 'Paid') paidCount += 1;
      else if (s.grandTotal.status === 'Partial Paid') partialCount += 1;
      else pendingCount += 1;
    }
    return {
      totalFees: roundMoney(totalFees),
      totalPaid: roundMoney(totalPaid),
      totalRemaining: roundMoney(totalRemaining),
      schoolFeesTotal: roundMoney(schoolFeesTotal),
      schoolPaidTotal: roundMoney(schoolPaidTotal),
      hostelFeesTotal: roundMoney(hostelFeesTotal),
      hostelPaidTotal: roundMoney(hostelPaidTotal),
      paidCount,
      partialCount,
      pendingCount,
    };
  }, [studentSummaries]);

  // Filtered dashboard rows
  const filteredDashRows = useMemo(() => {
    const q = dashSearch.trim().toLowerCase();
    return studentRows.filter((r) => {
      if (dashClassFilter !== 'ALL' && r.className !== dashClassFilter) return false;
      if (dashStatusFilter !== 'ALL' && r.status !== dashStatusFilter) return false;
      if (!q) return true;
      return (
        r.student.name.toLowerCase().includes(q) ||
        (r.student.admissionNo || '').toLowerCase().includes(q) ||
        (r.student.rollNo || '').toLowerCase().includes(q) ||
        r.className.toLowerCase().includes(q)
      );
    });
  }, [studentRows, dashSearch, dashClassFilter, dashStatusFilter]);

  const selectedRow = useMemo(() => {
    if (!selectedStudentId) return studentRows[0] || null;
    return studentRows.find((r) => r.student.id === selectedStudentId) || studentRows[0] || null;
  }, [selectedStudentId, studentRows]);

  // Collect tab student picker (class filter + always keep selected student visible)
  const collectCandidates = useMemo(() => {
    const q = collectSearch.trim().toLowerCase();
    const byClass =
      collectClassFilter === 'ALL'
        ? studentRows
        : studentRows.filter((r) => r.className === collectClassFilter);
    const filtered = !q
      ? byClass.slice(0, 60)
      : byClass
          .filter(
            (r) =>
              r.student.name.toLowerCase().includes(q) ||
              (r.student.admissionNo || '').toLowerCase().includes(q) ||
              (r.student.rollNo || '').toLowerCase().includes(q) ||
              r.className.toLowerCase().includes(q)
          )
          .slice(0, 60);
    if (
      selectedRow &&
      !filtered.some((r) => r.student.id === selectedRow.student.id)
    ) {
      return [selectedRow, ...filtered];
    }
    return filtered;
  }, [studentRows, collectSearch, collectClassFilter, selectedRow]);

  const activeStudentId = selectedRow?.student.id || '';

  const refreshLiveStudentSummary = useCallback(async (studentId: string) => {
    if (!studentId) {
      setLiveSummary(null);
      setLiveSummaryError(null);
      return;
    }
    const reqId = ++summaryReqIdRef.current;
    setLoadingLiveSummary(true);
    setLiveSummaryError(null);
    try {
      const res = await fetchStudentCompleteFeeSummaryApi(studentId);
      if (summaryReqIdRef.current !== reqId) return; // ignore stale response when switching students
      setLiveSummary(res.summary);
    } catch (err) {
      if (summaryReqIdRef.current !== reqId) return;
      setLiveSummaryError(err instanceof Error ? err.message : 'Unable to sync from server.');
    } finally {
      if (summaryReqIdRef.current === reqId) {
        setLoadingLiveSummary(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'collect' || !activeStudentId) return;
    // Never show another student's cached live summary while switching
    setLiveSummary((prev) => (prev?.studentId === activeStudentId ? prev : null));
    void refreshLiveStudentSummary(activeStudentId);
  }, [activeTab, activeStudentId, refreshLiveStudentSummary]);

  const selectedSummary = useMemo<CompleteStudentFeeSummary | null>(() => {
    if (!activeStudentId) return null;
    if (liveSummary && liveSummary.studentId === activeStudentId) {
      return liveSummary;
    }
    return summaryByStudentId.get(activeStudentId) || null;
  }, [activeStudentId, liveSummary, summaryByStudentId]);

  // Keep category safely valid when switching students
  useEffect(() => {
    if (!selectedSummary) return;
    if (collectCategory === 'Hostel' && !selectedSummary.hostel.hasRecords) {
      setCollectCategory('School');
    }
  }, [selectedSummary, collectCategory]);

  const activeSchoolBill = useMemo(() => {
    if (!selectedSummary || selectedSchoolBillKey === 'general') return null;
    const [kind, id] = selectedSchoolBillKey.split(':');
    return (
      selectedSummary.school.unpaidBills.find((b) => b.kind === kind && b.id === id) || null
    );
  }, [selectedSummary, selectedSchoolBillKey]);

  const enteredAmount = roundMoney(Math.max(0, Number(amountInput) || 0));

  // Real-time category + combined live calculation before submission
  const liveCategoryTotal =
    collectCategory === 'Hostel'
      ? selectedSummary?.hostel.totalFees ?? 0
      : selectedSummary?.school.totalFees ?? 0;
  const liveCategoryPaid =
    collectCategory === 'Hostel'
      ? selectedSummary?.hostel.totalPaid ?? 0
      : selectedSummary?.school.totalPaid ?? 0;
  const liveCategoryOutstanding =
    collectCategory === 'Hostel'
      ? selectedSummary?.hostel.remainingBalance ?? 0
      : selectedSummary?.school.remainingBalance ?? 0;
  const projectedCategoryPaid = roundMoney(liveCategoryPaid + enteredAmount);
  const projectedCategoryRemaining = roundMoney(Math.max(0, liveCategoryTotal - projectedCategoryPaid));
  const projectedAdvance = roundMoney(Math.max(0, projectedCategoryPaid - liveCategoryTotal));

  const projectedGrandPaid = roundMoney((selectedSummary?.grandTotal.totalPaid ?? 0) + enteredAmount);
  const projectedGrandRemaining = roundMoney(
    Math.max(0, (selectedSummary?.grandTotal.remainingBalance ?? 0) - enteredAmount)
  );
  const projectedStatus: StudentFeeStatus =
    projectedCategoryPaid >= liveCategoryTotal && (liveCategoryTotal > 0 || projectedCategoryPaid > 0)
      ? 'Paid'
      : projectedCategoryPaid > 0
        ? 'Partial Paid'
        : 'Pending';

  const formatMonthsSummary = (months: string[]) => {
    if (months.length === 0) return '';
    if (months.length === 12) return 'Full Year (Apr–Mar)';
    return months.map((m) => m.slice(0, 3)).join(', ');
  };

  const toggleCollectMonth = (month: string) => {
    setSelectedCollectMonths((prev) => {
      const next = prev.includes(month)
        ? prev.filter((m) => m !== month)
        : ACADEMIC_MONTHS.filter((m) => m === month || prev.includes(m));
      if (next.length === 0) {
        setMonthLabel('Tuition Fee');
      } else {
        const base = formatMonthsSummary(next);
        setMonthLabel(isCollectAdvanceFull ? `${base} (Advance / Full)` : base);
        const rate = selectedSummary?.school.monthlyRate ?? selectedRow?.monthlyFee ?? 0;
        if (rate > 0) {
          setAmountInput(String(roundMoney(rate * next.length)));
        }
      }
      return next;
    });
  };

  // Flattened unified payment history (School v2 + Legacy + Hostel)
  const allPayments = useMemo(() => {
    const flat: Array<{
      student: StudentRecord;
      tx: CompletePaymentTransaction;
      totalFee: number;
      totalPaid: number;
      currentRemaining: number;
    }> = [];
    for (const s of studentSummaries) {
      const stuObj = students.find((st) => st.id === s.studentId);
      if (!stuObj) continue;
      for (const tx of s.payments) {
        flat.push({
          student: stuObj,
          tx,
          totalFee: s.grandTotal.totalFees,
          totalPaid: s.grandTotal.totalPaid,
          currentRemaining: s.grandTotal.remainingBalance,
        });
      }
    }
    return flat.sort((a, b) => {
      const dateCmp = (b.tx.date || '').localeCompare(a.tx.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.tx.recordedAt || '').localeCompare(a.tx.recordedAt || '');
    });
  }, [studentSummaries, students]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return allPayments.filter((item) => {
      if (historyClassFilter !== 'ALL' && item.student.className !== historyClassFilter) {
        return false;
      }
      if (historyCategoryFilter !== 'ALL' && item.tx.category !== historyCategoryFilter) {
        return false;
      }
      if (historyModeFilter !== 'ALL' && item.tx.method !== historyModeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.student.name.toLowerCase().includes(q) ||
        (item.student.admissionNo || '').toLowerCase().includes(q) ||
        (item.tx.receiptNo || '').toLowerCase().includes(q) ||
        (item.tx.reference || '').toLowerCase().includes(q) ||
        (item.tx.periodLabel || '').toLowerCase().includes(q) ||
        (item.tx.category || '').toLowerCase().includes(q)
      );
    });
  }, [allPayments, historySearch, historyClassFilter, historyCategoryFilter, historyModeFilter]);

  const openUnifiedReceipt = useCallback(
    (student: StudentRecord, tx: CompletePaymentTransaction, summary?: CompleteStudentFeeSummary | null) => {
      if (tx.receiptSource === 'school-v2' && tx.schoolV2Payment) {
        setSchoolV2Receipt(tx.schoolV2Payment);
        return;
      }
      if (tx.receiptSource === 'hostel' && tx.hostelPayment) {
        setHostelReceipt(tx.hostelPayment);
        return;
      }
      if (tx.receiptSource === 'school-legacy' && tx.legacyPayment) {
        setReceipt({
          student,
          payment: tx.legacyPayment,
          totalFee: summary?.school.totalFees ?? 0,
          totalPaid: summary?.school.totalPaid ?? 0,
          remainingAfter: tx.remainingBalanceAfter ?? summary?.school.remainingBalance ?? 0,
        });
      }
    },
    []
  );

  const resetCollectForm = (studentId: string) => {
    setSelectedStudentId(studentId);
    setCollectCategory('School');
    setSelectedSchoolBillKey('general');
    setAmountInput('');
    setSelectedCollectMonths([]);
    setIsCollectAdvanceFull(false);
    setMonthLabel('Tuition Fee');
    setReferenceInput('');
    setNoteInput('');
    setVerifiedChecked(false);
  };

  const handleJumpToCollect = (studentId: string) => {
    resetCollectForm(studentId);
    setActiveTab('collect');
    setMobileNavOpen(false);
  };

  const handleJumpToHistory = (studentName: string) => {
    setHistorySearch(studentName);
    setActiveTab('history');
    setMobileNavOpen(false);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPayment) return;
    if (!selectedRow || !selectedSummary) {
      showToast('error', 'Please select a student first.');
      return;
    }
    if (enteredAmount <= 0) {
      showToast('error', 'Enter a payment amount greater than ₹0.');
      return;
    }
    if (!verifiedChecked) {
      showToast(
        'error',
        'Please confirm the payment verification checkbox before recording this payment.'
      );
      return;
    }

    setSubmittingPayment(true);
    try {
      if (collectCategory === 'Hostel') {
        const hostelMethod: HostelPaymentMethod =
          paymentMode === 'UPI' || paymentMode === 'Bank Transfer' || paymentMode === 'Cash'
            ? paymentMode
            : 'Other';
        const res = await collectHostelPaymentApi({
          studentId: selectedRow.student.id,
          amount: enteredAmount,
          paymentDate,
          method: hostelMethod,
          transactionRef: referenceInput.trim(),
          notes: noteInput.trim(),
        });
        await onRefreshData();
        await refreshLiveStudentSummary(selectedRow.student.id);
        setHostelReceipt(res.transaction);
        resetCollectForm(selectedRow.student.id);
        showToast(
          'success',
          `Hostel payment of ${fmtInr(res.transaction.amount)} recorded for ${selectedRow.student.name}. Receipt ${res.transaction.receiptNo}.`
        );
      } else if (activeSchoolBill) {
        if (enteredAmount > activeSchoolBill.remainingAmount + 0.01) {
          showToast(
            'error',
            `Amount (${fmtInr(enteredAmount)}) exceeds selected bill balance (${fmtInr(activeSchoolBill.remainingAmount)}). Switch to "General / Advance" to collect extra amount.`
          );
          setSubmittingPayment(false);
          return;
        }
        const res = await recordSchoolFeePaymentV2Api({
          billKind: activeSchoolBill.kind,
          billId: activeSchoolBill.id,
          amount: enteredAmount,
          date: paymentDate,
          method: paymentMode,
          reference: referenceInput.trim(),
          notes: noteInput.trim(),
          verified: true,
        });
        await onRefreshData();
        await refreshLiveStudentSummary(selectedRow.student.id);
        setSchoolV2Receipt(res.payment);
        resetCollectForm(selectedRow.student.id);
        showToast(
          'success',
          `School fee payment of ${fmtInr(res.payment.amount)} recorded for ${selectedRow.student.name}. Receipt ${res.payment.receiptNo}.`
        );
      } else {
        // Pure payment credit against admission-date accrued school fees or advance (billTotalDue: 0 avoids double-counting!)
        const baseMonth =
          monthLabel.trim() ||
          formatMonthsSummary(selectedCollectMonths) ||
          'Tuition Fee';
        const finalMonthLabel =
          isCollectAdvanceFull && !/advance|full/i.test(baseMonth)
            ? `${baseMonth} (Advance / Full)`
            : baseMonth;
        const autoAdvanceNote = isCollectAdvanceFull
          ? noteInput.trim() || 'Pahle hi pura / advance jama kiya gaya.'
          : noteInput.trim();
        const res = await recordSchoolFeeAdvancePaymentApi({
          studentId: selectedRow.student.id,
          amount: enteredAmount,
          billTotalDue: 0,
          isAdvanceFull: isCollectAdvanceFull,
          date: paymentDate,
          session: currentSession,
          months: selectedCollectMonths,
          monthsLabel: finalMonthLabel,
          method: paymentMode,
          reference: referenceInput.trim(),
          notes: autoAdvanceNote,
          verified: true,
        });
        await onRefreshData();
        await refreshLiveStudentSummary(selectedRow.student.id);
        setSchoolV2Receipt(res.payment);
        resetCollectForm(selectedRow.student.id);
        showToast(
          'success',
          `School payment of ${fmtInr(res.payment.amount)} recorded for ${selectedRow.student.name}. Receipt ${res.payment.receiptNo}.`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not record payment.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleDeletePayment = async (studentId: string, paymentId: string) => {
    const key = `${studentId}:${paymentId}`;
    setDeletingKey(key);
    try {
      await deleteStudentFeePaymentApi(studentId, paymentId);
      await onRefreshData();
      if (activeStudentId === studentId) {
        await refreshLiveStudentSummary(studentId);
      }
      setConfirmDeleteKey(null);
      showToast('success', 'Payment entry removed and logged in audit trail.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to remove payment.');
    } finally {
      setDeletingKey(null);
    }
  };

  const activeNavMeta =
    activeTab === 'students-directory'
      ? { label: 'Students Directory', icon: Users }
      : NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name);
      }),
    [students]
  );

  return (
    <div className="min-h-dvh sibaq-page-canvas flex flex-col lg:flex-row text-slate-800 print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 xl:w-64 bg-[#0b245b] text-white shrink-0 sticky top-0 h-dvh border-r border-[#081b44] print:hidden">
        <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3">
          {!logoErr ? (
            <img
              src={SCHOOL_EMBLEM_URL}
              alt="School logo"
              onError={() => setLogoErr(true)}
              className="w-10 h-10 rounded-xl bg-white p-0.5 object-contain shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-[#e5a91f] text-[#0b245b] font-extrabold text-sm flex items-center justify-center shrink-0">
              SVN
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight truncate">
              School Fees System
            </p>
            <p className="text-[11px] text-amber-300 font-medium truncate">
              {settings.schoolName || 'S.V.N. Gurukulam'}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              activeTab === item.id ||
              (activeTab === 'students-directory' && item.id === 'manage-students');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#e5a91f] text-[#0b245b] shadow-sm'
                    : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div ref={profileMenuRef} className="relative">
            {profileMenuOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl bg-[#071940] border border-[#e5a91f]/45 shadow-2xl p-1.5 space-y-1 z-40">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setActiveTab('account');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                >
                  <UserCircle2 className="w-4 h-4 text-[#e5a91f] shrink-0" />
                  My Profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-200 hover:bg-rose-500/25 hover:text-white cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  Sign Out
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              aria-expanded={profileMenuOpen}
              className={`w-full rounded-xl px-3 py-2.5 flex items-center gap-2.5 text-left transition cursor-pointer ${
                activeTab === 'account' || profileMenuOpen
                  ? 'bg-white/15 ring-1 ring-[#e5a91f]'
                  : 'bg-white/10 hover:bg-white/15'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold truncate">{authUser.name}</p>
                <p className="text-[10px] text-blue-200 truncate">
                  {isSuperAdmin ? 'Super Admin Access' : 'Authorized Fee Admin'}
                </p>
              </div>
              <ChevronUp
                className={`w-4 h-4 text-blue-200 shrink-0 transition-transform ${
                  profileMenuOpen ? 'rotate-180 text-[#e5a91f]' : ''
                }`}
              />
            </button>
          </div>

          {isSuperAdmin && onExitToSchoolPortal && (
            <button
              type="button"
              onClick={onExitToSchoolPortal}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold py-2 transition cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Switch to School Portal
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#0b245b] text-white flex flex-col h-dvh shadow-2xl pt-safe pb-safe">
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#e5a91f] text-[#0b245b] font-extrabold text-xs flex items-center justify-center">
                  ₹
                </div>
                <span className="font-bold text-sm">School Fees System</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#e5a91f] text-[#0b245b]'
                        : 'text-blue-100 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/10 space-y-2">
              {isSuperAdmin && onExitToSchoolPortal && (
                <button
                  type="button"
                  onClick={onExitToSchoolPortal}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/10 py-2 text-xs font-bold cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  School Portal
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-rose-500/25 py-2 text-xs font-bold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-6">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 sm:px-6 py-2.5 sm:py-3 pt-safe flex items-center justify-between gap-2 sm:gap-3 print:hidden">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#0b245b] truncate">
                {activeNavMeta.label}
              </h1>
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                {settings.schoolName || 'S.V.N. Gurukulam Residential School'} · Authorized Fees Admin Panel
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold px-2.5 py-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Protected Admin
            </span>
            {activeTab !== 'collect' && (
              <button
                type="button"
                onClick={() => setActiveTab('collect')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 transition cursor-pointer shadow-xs"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Collect Fee</span>
                <span className="sm:hidden">Collect</span>
              </button>
            )}
          </div>
        </header>

        {/* Inline Toast Banner */}
        {toast && (
          <div className="px-4 sm:px-6 pt-3 print:hidden">
            <div
              className={`rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 border shadow-xs ${
                toast.kind === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                {toast.message}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto min-w-0 space-y-5">
          {/* 1. STUDENT FEES DASHBOARD */}
          {activeTab === 'dashboard' && (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Total Fees
                    </span>
                    <IndianRupee className="w-4 h-4 text-[#0b245b]" />
                  </div>
                  <p className="text-xl sm:text-2xl font-extrabold text-[#0b245b] mt-1.5">
                    {fmtInr(kpis.totalFees)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    School {fmtInr(kpis.schoolFeesTotal)}
                    {kpis.hostelFeesTotal > 0 ? ` · Hostel ${fmtInr(kpis.hostelFeesTotal)}` : ''}
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-emerald-200/90 p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Collected
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-xl sm:text-2xl font-extrabold text-emerald-700 mt-1.5">
                    {fmtInr(kpis.totalPaid)}
                  </p>
                  <p className="text-[11px] text-emerald-700/80 mt-1">
                    School {fmtInr(kpis.schoolPaidTotal)}
                    {kpis.hostelPaidTotal > 0 ? ` · Hostel ${fmtInr(kpis.hostelPaidTotal)}` : ''}
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-rose-200/90 p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                      Remaining Pending
                    </span>
                    <Clock className="w-4 h-4 text-rose-600" />
                  </div>
                  <p className="text-xl sm:text-2xl font-extrabold text-rose-700 mt-1.5">
                    {fmtInr(kpis.totalRemaining)}
                  </p>
                  <p className="text-[11px] text-rose-700/80 mt-1">
                    {kpis.paidCount} Paid · {kpis.partialCount} Partial · {kpis.pendingCount} Pending
                  </p>
                </div>

                <div className="rounded-2xl bg-[#0b245b] text-white p-4 shadow-xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                    Collection Rate
                  </span>
                  <p className="text-xl sm:text-2xl font-extrabold text-[#e5a91f] mt-1.5">
                    {kpis.totalFees > 0
                      ? `${Math.min(100, Math.round((kpis.totalPaid / kpis.totalFees) * 100))}%`
                      : '0%'}
                  </p>
                  <div className="mt-2 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-[#e5a91f] rounded-full transition-all"
                      style={{
                        width: `${
                          kpis.totalFees > 0
                            ? Math.min(100, Math.round((kpis.totalPaid / kpis.totalFees) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Admission-Date Auto Monthly Fee Add & Father SMS */}
              <AdmissionAutoBillingCard
                schoolName={settings.schoolName}
                onDataUpdated={onRefreshData}
                onOpenStudentLedger={(sid) => handleJumpToCollect(sid)}
              />

              {/* Filter Bar */}
              <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search student by name, admission number, or roll number..."
                    value={dashSearch}
                    onChange={(e) => setDashSearch(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={dashClassFilter}
                    onChange={(e) => setDashClassFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                  >
                    <option value="ALL">All Classes</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={dashStatusFilter}
                    onChange={(e) =>
                      setDashStatusFilter(e.target.value as 'ALL' | StudentFeeStatus)
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                  >
                    <option value="ALL">All Status</option>
                    <option value="Paid">Paid</option>
                    <option value="Partial Paid">Partial Paid</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              {/* Desktop Students Fee Table */}
              <div className="hidden md:block rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        <th className="px-4 py-3">Student Name</th>
                        <th className="px-3 py-3">Admission No</th>
                        <th className="px-3 py-3">Class &amp; Roll</th>
                        <th className="px-3 py-3 text-right">Total Fees</th>
                        <th className="px-3 py-3 text-right">Paid Fees</th>
                        <th className="px-3 py-3 text-right">Remaining</th>
                        <th className="px-3 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDashRows.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-12 text-center text-slate-400 text-sm">
                            No students match the selected filters.
                          </td>
                        </tr>
                      ) : (
                        filteredDashRows.map((r) => (
                          <tr key={r.student.id} className="hover:bg-slate-50/75 transition">
                            <td className="px-4 py-3">
                              <p className="font-bold text-[#0b245b]">{r.student.name}</p>
                              {r.student.fatherName && (
                                <p className="text-[11px] text-slate-400">
                                  S/O {r.student.fatherName}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-slate-600">
                              {r.student.admissionNo || '—'}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-700">
                              <span className="font-semibold">{r.className}</span>
                              <span className="text-slate-400">
                                {' '}
                                · Roll {r.student.rollNo || '—'}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-semibold text-slate-800">
                              {fmtInr(r.totalFee)}
                            </td>
                            <td className="px-3 py-3 text-right font-bold text-emerald-700">
                              {fmtInr(r.paidFee)}
                            </td>
                            <td className="px-3 py-3 text-right font-bold text-rose-700">
                              {fmtInr(r.remainingFee)}
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className={`inline-block rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${feeStatusBadgeClass(
                                  r.status
                                )}`}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleJumpToCollect(r.student.id)}
                                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-2.5 py-1.5 transition cursor-pointer"
                                >
                                  Collect
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleJumpToHistory(r.student.name)}
                                  className="rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold px-2.5 py-1.5 transition cursor-pointer"
                                >
                                  History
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

              {/* Mobile Student Cards */}
              <div className="md:hidden space-y-3">
                {filteredDashRows.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-400">
                    No students match the selected filters.
                  </div>
                ) : (
                  filteredDashRows.map((r) => (
                    <div
                      key={r.student.id}
                      className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-[#0b245b] text-sm truncate">
                            {r.student.name}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {r.className} · Roll {r.student.rollNo || '—'} ·{' '}
                            <span className="font-mono">{r.student.admissionNo || 'No Adm'}</span>
                          </p>
                        </div>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-bold shrink-0 ${feeStatusBadgeClass(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                        <div>
                          <p className="text-[10px] uppercase text-slate-400 font-semibold">
                            Total
                          </p>
                          <p className="text-xs font-extrabold text-slate-800 mt-0.5">
                            {fmtInr(r.totalFee)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase text-emerald-600 font-semibold">
                            Paid
                          </p>
                          <p className="text-xs font-extrabold text-emerald-700 mt-0.5">
                            {fmtInr(r.paidFee)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase text-rose-600 font-semibold">
                            Remaining
                          </p>
                          <p className="text-xs font-extrabold text-rose-700 mt-0.5">
                            {fmtInr(r.remainingFee)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleJumpToCollect(r.student.id)}
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2 cursor-pointer"
                        >
                          Collect Fees
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJumpToHistory(r.student.name)}
                          className="rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold py-2 cursor-pointer"
                        >
                          View History
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {/* 2. FEES COLLECTION */}
          {activeTab === 'collect' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Student Search & Selector */}
              <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs p-4 space-y-3 lg:sticky lg:top-20 h-fit">
                <h2 className="text-sm font-bold text-[#0b245b]">
                  1. Search &amp; Select Student
                </h2>
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search by student name or admission no..."
                      value={collectSearch}
                      onChange={(e) => setCollectSearch(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                    />
                  </div>
                  <select
                    value={collectClassFilter}
                    onChange={(e) => setCollectClassFilter(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                  >
                    <option value="ALL">All Classes ({studentRows.length})</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {collectCandidates.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-400">
                      No matching students found.
                    </p>
                  ) : (
                    collectCandidates.map((r) => {
                      const active = selectedRow?.student.id === r.student.id;
                      const sum = summaryByStudentId.get(r.student.id);
                      return (
                        <button
                          key={r.student.id}
                          type="button"
                          disabled={submittingPayment}
                          onClick={() => resetCollectForm(r.student.id)}
                          className={`w-full text-left px-3.5 py-2.5 transition flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-[#0b245b] text-white'
                              : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{r.student.name}</p>
                            <p
                              className={`text-[10px] truncate ${
                                active ? 'text-blue-200' : 'text-slate-500'
                              }`}
                            >
                              {r.className} · Roll {r.student.rollNo || '—'} ·{' '}
                              {r.student.admissionNo || 'No Adm'}
                            </p>
                            {sum && sum.hostel.hasRecords && (
                              <span
                                className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded ${
                                  active
                                    ? 'bg-amber-400/20 text-amber-200'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                School + Hostel
                              </span>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`text-xs font-bold tabular-nums ${
                                active
                                  ? 'text-amber-300'
                                  : r.remainingFee > 0
                                    ? 'text-rose-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {r.remainingFee > 0 ? fmtInr(r.remainingFee) : r.totalFee > 0 ? 'Paid' : 'No Plan'}
                            </p>
                            <p
                              className={`text-[10px] ${
                                active ? 'text-blue-200' : 'text-slate-400'
                              }`}
                            >
                              {r.remainingFee > 0 ? 'due' : r.totalFee > 0 ? 'cleared' : 'setup'}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Complete Summary -> Collection Form -> All-Time History & Receipts */}
              <div className="lg:col-span-8 space-y-5 min-w-0">
                {selectedRow && selectedSummary ? (
                  <>
                    {/* 1–4. Selected Student Info + School + Hostel + Combined Grand Total */}
                    <StudentCompleteFeeSummaryCards
                      summary={selectedSummary}
                      syncing={loadingLiveSummary}
                      fetchError={liveSummaryError}
                      onRetrySync={() => void refreshLiveStudentSummary(activeStudentId)}
                    />

                    {/* 5. New Payment Collection Form */}
                    <form
                      onSubmit={handleRecordPayment}
                      className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div>
                          <p className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
                            2. Record New Payment
                          </p>
                          <h3 className="text-base font-extrabold text-[#0b245b]">
                            Collect {collectCategory} Fee — {selectedSummary.studentName}
                          </h3>
                        </div>

                        {/* School / Hostel Separation Toggle */}
                        <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 border border-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              setCollectCategory('School');
                              setSelectedSchoolBillKey('general');
                              setAmountInput('');
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                              collectCategory === 'School'
                                ? 'bg-[#0b245b] text-white shadow-2xs'
                                : 'text-slate-600 hover:text-[#0b245b]'
                            }`}
                          >
                            <School className="w-3.5 h-3.5" />
                            School Fee
                          </button>
                          <button
                            type="button"
                            disabled={!selectedSummary.hostel.hasRecords}
                            onClick={() => {
                              setCollectCategory('Hostel');
                              setSelectedSchoolBillKey('general');
                              setAmountInput(
                                selectedSummary.hostel.remainingBalance > 0
                                  ? String(selectedSummary.hostel.remainingBalance)
                                  : ''
                              );
                            }}
                            title={
                              selectedSummary.hostel.hasRecords
                                ? 'Collect Hostel Fee'
                                : 'Student is not enrolled in Hostel'
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              collectCategory === 'Hostel'
                                ? 'bg-amber-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-amber-700'
                            }`}
                          >
                            <BedDouble className="w-3.5 h-3.5" />
                            Hostel Fee
                          </button>
                        </div>
                      </div>

                      {/* Optional School Bill Selector (separate unpaid bills vs general/admission-date fee) */}
                      {collectCategory === 'School' && selectedSummary.school.unpaidBills.length > 0 && (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-[#0b245b]">
                            Apply Payment To (School)
                          </label>
                          <select
                            value={selectedSchoolBillKey}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedSchoolBillKey(val);
                              if (val !== 'general') {
                                const [kind, id] = val.split(':');
                                const found = selectedSummary.school.unpaidBills.find(
                                  (b) => b.kind === kind && b.id === id
                                );
                                if (found) {
                                  setAmountInput(String(found.remainingAmount));
                                  setMonthLabel(found.label);
                                }
                              }
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                          >
                            <option value="general">
                              General / Advance / Admission-Date Fee (Balance: {fmtInr(selectedSummary.school.remainingBalance)})
                            </option>
                            {selectedSummary.school.unpaidBills.map((b) => (
                              <option key={`${b.kind}:${b.id}`} value={`${b.kind}:${b.id}`}>
                                {b.kind === 'external' ? '[External]' : '[Monthly]'} {b.label} ({b.billNo}) — Due {fmtInr(b.remainingAmount)}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Month Selector (School general payments) */}
                      {collectCategory === 'School' && selectedSchoolBillKey === 'general' && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#0b245b]">
                              Kis Mahine ka Jama Hai? (Select Month(s))
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const all = [...ACADEMIC_MONTHS];
                                  setSelectedCollectMonths(all);
                                  setIsCollectAdvanceFull(true);
                                  setMonthLabel('Full Year (Apr–Mar) (Advance / Full)');
                                  const yearlyAmt =
                                    selectedSummary.school.monthlyRate > 0
                                      ? roundMoney(selectedSummary.school.monthlyRate * 12)
                                      : selectedRow.annualFee > 0
                                        ? selectedRow.annualFee
                                        : selectedSummary.school.totalFees;
                                  if (yearlyAmt > 0) setAmountInput(String(yearlyAmt));
                                  if (!noteInput.trim()) {
                                    setNoteInput('Full year fees advance jama kiya gaya.');
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer transition"
                              >
                                <Sparkles className="w-3 h-3" />
                                Full Year (12 Mo) Advance
                              </button>
                              {selectedCollectMonths.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCollectMonths([]);
                                    setMonthLabel('Tuition Fee');
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:text-rose-600 cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                            {ACADEMIC_MONTHS.map((m) => {
                              const picked = selectedCollectMonths.includes(m);
                              return (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => toggleCollectMonth(m)}
                                  className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                                    picked
                                      ? 'bg-[#0b245b] text-white border-[#0b245b] shadow-2xs'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]/40'
                                  }`}
                                >
                                  {picked && <Check className="w-3 h-3 text-[#e5a91f]" />}
                                  {m.slice(0, 3)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Quick Fill Amount Chips */}
                      <div className="flex flex-wrap gap-2">
                        {collectCategory === 'School' && selectedSummary.school.monthlyRate > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAmountInput(String(selectedSummary.school.monthlyRate));
                              setMonthLabel('Monthly Tuition Fee');
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                          >
                            1 Month ({fmtInr(selectedSummary.school.monthlyRate)})
                          </button>
                        )}
                        {collectCategory === 'Hostel' && selectedSummary.hostel.monthlyRate > 0 && (
                          <button
                            type="button"
                            onClick={() => setAmountInput(String(selectedSummary.hostel.monthlyRate))}
                            className="rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 cursor-pointer"
                          >
                            1 Month Hostel ({fmtInr(selectedSummary.hostel.monthlyRate)})
                          </button>
                        )}
                        {liveCategoryOutstanding > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAmountInput(
                                String(activeSchoolBill ? activeSchoolBill.remainingAmount : liveCategoryOutstanding)
                              );
                              if (!activeSchoolBill && collectCategory === 'School') {
                                setMonthLabel('Full Balance Settlement');
                              }
                            }}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 cursor-pointer"
                          >
                            Full {collectCategory} Remaining ({fmtInr(activeSchoolBill ? activeSchoolBill.remainingAmount : liveCategoryOutstanding)})
                          </button>
                        )}
                      </div>

                      {/* Advance / Already Paid Full Checkbox (School general) */}
                      {collectCategory === 'School' && selectedSchoolBillKey === 'general' && (
                        <label className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isCollectAdvanceFull}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setIsCollectAdvanceFull(checked);
                              if (checked) {
                                const base =
                                  selectedCollectMonths.length > 0
                                    ? formatMonthsSummary(selectedCollectMonths)
                                    : monthLabel.replace(/\s*\(Advance\s*\/\s*Full\)/gi, '').trim() || 'Tuition Fee';
                                setMonthLabel(`${base} (Advance / Full)`);
                              } else {
                                setMonthLabel((curr) =>
                                  curr.replace(/\s*\(Advance\s*\/\s*Full\)/gi, '').trim() || 'Tuition Fee'
                                );
                              }
                            }}
                            className="mt-0.5 h-4 w-4 accent-indigo-600 rounded shrink-0 cursor-pointer"
                          />
                          <span className="text-xs text-indigo-950 leading-snug">
                            <span className="font-extrabold block">
                              Pahle hi pura paisa / Advance Jama hai
                            </span>
                            <span className="text-[11px] text-indigo-800/90">
                              Receipt aur Khatabook me saaf dikhega ki advance / poora paisa ek saath jama kiya gaya hai.
                            </span>
                          </span>
                        </label>
                      )}

                      {/* Input Fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Amount Being Collected Now (₹) *
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="0.01"
                            required
                            placeholder="Enter amount received"
                            value={amountInput}
                            onChange={(e) => setAmountInput(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-[#0b245b] focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Payment Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={paymentDate}
                            onChange={(e) => setPaymentDate(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Payment Method *
                          </label>
                          <select
                            value={paymentMode}
                            onChange={(e) => setPaymentMode(e.target.value as FeePaymentMode)}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                          >
                            {FEE_MODES.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        {collectCategory === 'School' && (
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Fee Purpose / Month
                            </label>
                            <input
                              type="text"
                              maxLength={80}
                              value={monthLabel}
                              onChange={(e) => setMonthLabel(e.target.value)}
                              placeholder="e.g. Tuition Fee, Jan-Mar"
                              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Transaction Ref / UTR (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={referenceInput}
                            onChange={(e) => setReferenceInput(e.target.value)}
                            placeholder="UPI ref, Cheque no, Bank UTR"
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Remarks / Note (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={180}
                            value={noteInput}
                            onChange={(e) => setNoteInput(e.target.value)}
                            placeholder="Optional note on receipt"
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                          />
                        </div>
                      </div>

                      {/* Real-Time Fee Summary During Collection */}
                      <div
                        className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                          projectedAdvance > 0
                            ? 'bg-indigo-50/80 border-indigo-200'
                            : 'bg-blue-50/70 border-blue-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-black text-[#0b245b]">
                            Live Real-Time {collectCategory} Fee Calculation
                          </p>
                          <span
                            className={`inline-block rounded-lg px-2.5 py-1 font-bold text-[11px] w-fit ${
                              projectedAdvance > 0
                                ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                : feeStatusBadgeClass(projectedStatus)
                            }`}
                          >
                            {projectedAdvance > 0
                              ? `Advance Credit: ${fmtInr(projectedAdvance)}`
                              : `After Save: ${projectedStatus}`}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center tabular-nums">
                          <div className="rounded-lg bg-white/95 border border-slate-200 px-2 py-1.5">
                            <p className="text-[10px] font-bold uppercase text-slate-500">Total Fees</p>
                            <p className="text-xs font-extrabold text-slate-900">{fmtInr(liveCategoryTotal)}</p>
                          </div>
                          <div className="rounded-lg bg-white/95 border border-slate-200 px-2 py-1.5">
                            <p className="text-[10px] font-bold uppercase text-slate-500">Prev. Paid</p>
                            <p className="text-xs font-extrabold text-emerald-700">{fmtInr(liveCategoryPaid)}</p>
                          </div>
                          <div className="rounded-lg bg-white/95 border border-amber-200 px-2 py-1.5">
                            <p className="text-[10px] font-bold uppercase text-amber-700">Collecting Now</p>
                            <p className="text-xs font-extrabold text-amber-800">{fmtInr(enteredAmount)}</p>
                          </div>
                          <div className="rounded-lg bg-white/95 border border-emerald-200 px-2 py-1.5">
                            <p className="text-[10px] font-bold uppercase text-emerald-700">New Total Paid</p>
                            <p className="text-xs font-extrabold text-emerald-700">{fmtInr(projectedCategoryPaid)}</p>
                          </div>
                          <div className="rounded-lg bg-white/95 border border-rose-200 px-2 py-1.5 col-span-2 sm:col-span-1">
                            <p className="text-[10px] font-bold uppercase text-rose-700">Remaining After</p>
                            <p className="text-xs font-extrabold text-rose-700">{fmtInr(projectedCategoryRemaining)}</p>
                          </div>
                        </div>
                        {selectedSummary.hostel.hasRecords && enteredAmount > 0 && (
                          <div className="text-[11px] text-[#0b245b] font-semibold border-t border-blue-200/70 pt-2 flex flex-wrap justify-between gap-2 tabular-nums">
                            <span>Combined Grand Paid After: <strong>{fmtInr(projectedGrandPaid)}</strong></span>
                            <span>Combined Grand Balance After: <strong>{fmtInr(projectedGrandRemaining)}</strong></span>
                          </div>
                        )}
                      </div>

                      {/* Mandatory Verification Gate */}
                      <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={verifiedChecked}
                          onChange={(e) => setVerifiedChecked(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-emerald-600 rounded shrink-0 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-amber-950 leading-relaxed">
                          I verify that this {collectCategory} fee payment of{' '}
                          <span className="font-extrabold">
                            {enteredAmount > 0 ? fmtInr(enteredAmount) : '₹0'}
                          </span>{' '}
                          via <span className="font-extrabold">{paymentMode}</span> has actually been
                          received and verified. Balances will update only after saving succeeds.
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={submittingPayment || !verifiedChecked || enteredAmount <= 0}
                        className={`w-full inline-flex items-center justify-center gap-2 rounded-xl text-white text-sm font-bold py-3 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm ${
                          collectCategory === 'Hostel'
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {submittingPayment ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Receipt className="w-4 h-4" />
                        )}
                        {submittingPayment
                          ? `Saving ${collectCategory} Payment...`
                          : `Confirm Verified ${collectCategory} Payment & Generate Receipt`}
                      </button>
                    </form>

                    {/* 6 & 7. Complete All-Time Fee History & Payment Transaction Receipts */}
                    <StudentAllTimeHistoryPanel
                      summary={selectedSummary}
                      onOpenReceipt={(tx) =>
                        openUnifiedReceipt(selectedRow.student, tx, selectedSummary)
                      }
                    />
                  </>
                ) : (
                  <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
                    No students found. Add students in the School Portal or Manage Student Fees section first.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. PAYMENT HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by student, admission no, receipt no, or ref/UTR..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={historyCategoryFilter}
                    onChange={(e) =>
                      setHistoryCategoryFilter(e.target.value as 'ALL' | 'School' | 'Hostel')
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="ALL">All Categories</option>
                    <option value="School">School Fees</option>
                    <option value="Hostel">Hostel Fees</option>
                  </select>
                  <select
                    value={historyClassFilter}
                    onChange={(e) => setHistoryClassFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="ALL">All Classes</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={historyModeFilter}
                    onChange={(e) =>
                      setHistoryModeFilter(e.target.value as 'ALL' | FeePaymentMode)
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="ALL">All Methods</option>
                    {FEE_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                <span>
                  Showing <strong className="text-slate-800">{filteredHistory.length}</strong>{' '}
                  recorded payments (School + Hostel)
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isSuperAdmin
                    ? 'Super Admin audit controls active'
                    : 'Payment records are protected against deletion'}
                </span>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        <th className="px-4 py-3">Receipt / Date</th>
                        <th className="px-3 py-3">Student</th>
                        <th className="px-3 py-3">Category / Period / Method</th>
                        <th className="px-3 py-3 text-right">Amount Paid</th>
                        <th className="px-3 py-3 text-right">Balance After</th>
                        <th className="px-3 py-3">Recorded By</th>
                        <th className="px-4 py-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredHistory.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-12 text-center text-slate-400 text-sm">
                            No payment transactions recorded yet.
                          </td>
                        </tr>
                      ) : (
                        filteredHistory.map(({ student, tx, currentRemaining }) => {
                          const rowKey = `${student.id}:${tx.id}`;
                          const remAfter =
                            tx.remainingBalanceAfter !== undefined
                              ? tx.remainingBalanceAfter
                              : currentRemaining;
                          const canDeleteLegacy =
                            isSuperAdmin && tx.receiptSource === 'school-legacy' && tx.legacyPayment;
                          return (
                            <tr key={rowKey} className="hover:bg-slate-50/75">
                              <td className="px-4 py-3">
                                <p className="font-mono font-bold text-[#0b245b]">
                                  {tx.receiptNo}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {fmtFeePortalDate(tx.date)} · {tx.session}
                                </p>
                              </td>
                              <td className="px-3 py-3">
                                <p className="font-bold text-slate-900">{student.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {student.className} · Roll {student.rollNo || '—'}
                                </p>
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold border ${
                                      tx.category === 'Hostel'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-blue-50 text-[#0b245b] border-blue-200'
                                    }`}
                                  >
                                    {tx.category}
                                  </span>
                                  <span className="font-semibold text-slate-800">{tx.periodLabel}</span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {tx.method}
                                  {tx.reference ? ` · Ref: ${tx.reference}` : ''}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-right font-extrabold text-emerald-700 text-sm tabular-nums">
                                {fmtInr(tx.amount)}
                              </td>
                              <td className="px-3 py-3 text-right font-bold text-rose-700 tabular-nums">
                                {fmtInr(remAfter)}
                              </td>
                              <td className="px-3 py-3 text-slate-600">
                                <p className="font-medium">{tx.collectedBy || 'Admin'}</p>
                                <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${tx.status === 'Confirmed' ? 'text-emerald-700' : 'text-rose-600'}`}>
                                  <CheckCircle2 className="w-2.5 h-2.5" /> {tx.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openUnifiedReceipt(
                                        student,
                                        tx,
                                        summaryByStudentId.get(student.id)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] hover:bg-[#103075] text-white font-bold px-2.5 py-1.5 cursor-pointer"
                                  >
                                    <Receipt className="w-3 h-3" />
                                    Receipt
                                  </button>
                                  {canDeleteLegacy && tx.legacyPayment && (
                                    confirmDeleteKey === rowKey ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={deletingKey === rowKey}
                                          onClick={() => handleDeletePayment(student.id, tx.legacyPayment!.id)}
                                          className="rounded-lg bg-rose-600 text-white font-bold px-2 py-1.5 cursor-pointer disabled:opacity-60"
                                        >
                                          {deletingKey === rowKey ? '...' : 'Confirm'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteKey(null)}
                                          className="rounded-lg border border-slate-200 px-2 py-1.5 text-slate-600 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(rowKey)}
                                        aria-label="Remove payment"
                                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )
                                  )}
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

              {/* Mobile Payment History Cards */}
              <div className="md:hidden space-y-2.5">
                {filteredHistory.map(({ student, tx, currentRemaining }) => {
                  const rowKey = `${student.id}:${tx.id}`;
                  const remAfter =
                    tx.remainingBalanceAfter !== undefined
                      ? tx.remainingBalanceAfter
                      : currentRemaining;
                  return (
                    <div
                      key={rowKey}
                      className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold border ${
                                tx.category === 'Hostel'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-blue-50 text-[#0b245b] border-blue-200'
                              }`}
                            >
                              {tx.category}
                            </span>
                            <p className="text-sm font-bold text-[#0b245b]">{student.name}</p>
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {tx.receiptNo} · {fmtFeePortalDate(tx.date)} · {tx.session}
                          </p>
                        </div>
                        <p className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          {fmtInr(tx.amount)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span>
                          {tx.method} · {tx.periodLabel}
                        </span>
                        <span className="font-semibold text-rose-700">
                          Bal: {fmtInr(remAfter)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            openUnifiedReceipt(
                              student,
                              tx,
                              summaryByStudentId.get(student.id)
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0b245b] text-white text-xs font-bold py-2 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          View / Print Receipt
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 1B. KHATABOOK (ALL STUDENTS & CLASS-WISE LEDGER) */}
          {activeTab === 'khatabook' && (
            <KhatabookView
              mode="fee-portal"
              students={students}
              orderedClasses={classOptions}
              classFees={classFees}
              studentFees={studentFees}
              schoolFees={schoolFeeData}
              hostel={hostel}
              schoolName={settings.schoolName}
              session={settings.defaultSession || '2026-27'}
              onDataUpdated={onRefreshData}
              onToast={showToast}
              onOpenSchoolReceipt={(p) => setSchoolV2Receipt(p)}
            />
          )}

          {/* 4. MANAGE STUDENT FEES */}
          {activeTab === 'manage-students' && (
            <ManageStudentFeesTab
              rows={studentRows}
              schoolFeeData={schoolFeeData}
              schoolName={settings.schoolName}
              onRefreshData={onRefreshData}
              onToast={showToast}
              onOpenStudentsManager={() => setActiveTab('students-directory')}
            />
          )}

          {/* 4B. MONTHLY PARENT REMINDERS */}
          {activeTab === 'reminders' && (
            <AutoMonthlySmsPanel
              defaultScope="School"
              schoolName={settings.schoolName}
              onAfterAction={onRefreshData}
            />
          )}

          {/* Students Directory (when triggered from Manage Student Fees) */}
          {activeTab === 'students-directory' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setActiveTab('manage-students')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0b245b] cursor-pointer"
                >
                  ← Back to Manage Student Fees
                </button>
              </div>
              <StudentsView
                authUser={authUser}
                students={sortedStudents}
                results={results}
                classes={classes}
                settings={settings}
                hostel={hostel}
                studentFees={studentFees}
                hideResultActions={true}
                onSaveStudent={onSaveStudent}
                onDeleteStudent={async (id) => onDeleteStudent(id)}
                onBulkDeleteStudents={onBulkDeleteStudents}
                onRefreshData={onRefreshData}
                onMakeResultForStudent={() => undefined}
                onEditResult={() => undefined}
                onOpenFeeLedger={(student) => handleJumpToCollect(student.id)}
              />
            </div>
          )}

          {/* 5. FEE STRUCTURE & REPORTS */}
          {activeTab === 'reports' && (
            <FeeStructureReportsTab
              settings={settings}
              logoUrl={SCHOOL_EMBLEM_URL}
              classes={classes}
              classFees={classFees}
              rows={studentRows}
              onRefreshData={onRefreshData}
              onToast={showToast}
            />
          )}

          {/* 6. ACCOUNT & SECURITY */}
          {activeTab === 'account' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-3 text-xs text-slate-600">
                <Settings2 className="w-5 h-5 text-[#0b245b] shrink-0" />
                <p>
                  Only authorized school administrators can manage fees. All payment submissions
                  require verification and are logged with receipt numbers and collector identity.
                </p>
              </div>
              <ProfileView
                user={authUser}
                onUpdateUserPhoto={(photoDataUrl) =>
                  onUserUpdated({ ...authUser, photoDataUrl })
                }
                onSignOut={onSignOut}
              />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Fees mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 px-1 pt-1 pb-[calc(0.35rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_20px_rgba(11,36,91,0.06)] print:hidden"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active =
            activeTab === item.id ||
            (activeTab === 'students-directory' && item.id === 'manage-students');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-[10px] font-bold cursor-pointer ${
                active ? 'text-[#0b245b] bg-blue-50/80' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Automatic Official Fee Receipt Modals (Legacy, School v2 & Hostel) */}
      {receipt && (
        <FeeReceiptModal
          settings={settings}
          student={receipt.student}
          payment={receipt.payment}
          totalFee={receipt.totalFee}
          totalPaid={receipt.totalPaid}
          remainingAfter={receipt.remainingAfter}
          onClose={() => setReceipt(null)}
        />
      )}
      {schoolV2Receipt && (
        <SchoolPaymentReceiptModal
          settings={settings}
          payment={schoolV2Receipt}
          onClose={() => setSchoolV2Receipt(null)}
        />
      )}
      {hostelReceipt && (
        <HostelReceiptModal
          settings={settings}
          payment={hostelReceipt}
          onClose={() => setHostelReceipt(null)}
        />
      )}
    </div>
  );
};

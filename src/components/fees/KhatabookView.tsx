import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellOff,
  BookOpen,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ClassFeeConfig,
  FeePaymentMode,
  StudentFeeRecord,
  StudentRecord,
} from '../../types/school';
import { getIstTodayIso, normalizeClassName, todayIsoDate } from '../../types/school';
import type { AutoSmsDispatchLog, HostelModuleData } from '../../types/erp';
import {
  ACADEMIC_MONTHS,
  type SchoolFeeModuleData,
  type SchoolFeePaymentRecord,
} from '../../types/schoolFee';
import { recordStudentFeePaymentApi } from '../../services/apiClient';
import {
  fetchAdmissionBillingOverviewApi,
  fetchAutoSmsOverviewApi,
  recordSchoolFeeAdvancePaymentApi,
  recordSchoolFeePaymentV2Api,
  saveStudentMonthlyFeeOverrideApi,
  sendManualFeeSmsApi,
  type AutoSmsOverviewResponse,
} from '../../services/erpApiClient';
import { buildWhatsAppUrl, fmtDateShortOrDash } from '../../utils/smsUiHelpers';
import { formatMonthsBadgeLabel } from '../../utils/admissionFeeCalc';
import {
  buildCompleteStudentFeeSummary,
  type CompletePaymentTransaction,
  type CompleteStudentFeeSummary,
} from '../../utils/completeStudentFeeSummary';
import {
  exportKhatabookSummaryExcel,
  exportStudentKhataStatementExcel,
  type StudentKhataStatementRow,
} from '../../utils/classWiseExport';
import { KhataBulkReminderModal, KhataGiveBillModal } from './KhatabookModals';

interface KhatabookViewProps {
  mode: 'school-portal' | 'fee-portal';
  students: StudentRecord[];
  orderedClasses: string[];
  classFees?: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  schoolFees?: SchoolFeeModuleData;
  hostel?: HostelModuleData;
  schoolName?: string;
  session?: string;
  onDataUpdated: () => Promise<void>;
  onToast?: (type: 'success' | 'error', text: string) => void;
  onOpenSchoolReceipt?: (payment: SchoolFeePaymentRecord) => void;
}

type KhataStatusFilter = 'ALL' | 'DUE' | 'ADVANCE' | 'CLEAR' | 'NO_PHONE';
type KhataSortMode = 'CLASS' | 'HIGHEST_DUE' | 'LOWEST_DUE' | 'NAME_ASC' | 'RECENT';

const PAYMENT_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];
const MONTH_SHORT: Record<string, string> = {
  April: 'Apr',
  May: 'May',
  June: 'Jun',
  July: 'Jul',
  August: 'Aug',
  September: 'Sep',
  October: 'Oct',
  November: 'Nov',
  December: 'Dec',
  January: 'Jan',
  February: 'Feb',
  March: 'Mar',
};

function fmtInr(v: number): string {
  const n = Number.isFinite(v) ? Math.round(v) : 0;
  return `₹${n.toLocaleString('en-IN')}`;
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getCurrentMonthName(): string {
  const m = new Date().toLocaleString('en-IN', { month: 'long' });
  return ACADEMIC_MONTHS.includes(m as (typeof ACADEMIC_MONTHS)[number]) ? m : 'January';
}

interface UnpaidBillOption {
  kind: 'monthly' | 'external';
  id: string;
  label: string;
  remaining: number;
  total: number;
}

interface KhataEntryView extends StudentKhataStatementRow {
  category: 'School' | 'Hostel';
  paymentId?: string;
}

interface StudentKhataLedger {
  student: StudentRecord;
  className: string;
  summary: CompleteStudentFeeSummary;
  monthlyRate: number;
  effectiveAdmissionDate: string;
  completedMonthsCount: number;
  runningMonthNumber: number;
  totalFeeSinceAdmission: number;
  totalBilled: number;
  totalPaid: number;
  netBalance: number;
  balanceDue: number;
  advanceCredit: number;
  statusLabel: 'Baki' | 'Advance' | 'Clear';
  entries: KhataEntryView[];
  paymentTxById: Map<string, CompletePaymentTransaction>;
  lastEntryDate: string;
  lastEntryLabel: string;
  unpaidBills: UnpaidBillOption[];
  reminderEnabled: boolean;
  nextBillingDate: string | null;
  dueCyclesCount: number;
  lastSmsLog?: AutoSmsDispatchLog;
}

export const KhatabookView: React.FC<KhatabookViewProps> = ({
  students,
  orderedClasses,
  classFees = [],
  studentFees = [],
  schoolFees,
  hostel,
  schoolName = 'S.V.N. Gurukulam Residential School',
  session = '2026-27',
  onDataUpdated,
  onToast,
  onOpenSchoolReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<KhataStatusFilter>('ALL');
  const [sortMode, setSortMode] = useState<KhataSortMode>('CLASS');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [localMsg, setLocalMsg] = useState<{
    type: 'success' | 'error';
    text: string;
    whatsappUrl?: string;
  } | null>(null);

  // Live admission-schedule + SMS gateway state
  const [admScheduleMap, setAdmScheduleMap] = useState<
    Record<
      string,
      {
        admissionDate: string;
        monthlyRate: number;
        asOfIso: string;
        reminderEnabled: boolean;
        nextBillingDate: string | null;
        dueCyclesCount: number;
      }
    >
  >({});
  const [smsOverview, setSmsOverview] = useState<AutoSmsOverviewResponse | null>(null);
  const [sendingSmsId, setSendingSmsId] = useState<string | null>(null);
  const [togglingReminderId, setTogglingReminderId] = useState<string | null>(null);
  const [showBulkReminderModal, setShowBulkReminderModal] = useState(false);

  // Quick "YOU GOT (JAMA)" Modal State
  const [jamaStudentId, setJamaStudentId] = useState<string | null>(null);
  const [jamaTargetType, setJamaTargetType] = useState<'new' | 'bill'>('new');
  const [jamaBillId, setJamaBillId] = useState<string>('');
  const [jamaBillKind, setJamaBillKind] = useState<'monthly' | 'external'>('monthly');
  const [selectedMonths, setSelectedMonths] = useState<string[]>([getCurrentMonthName()]);
  const [jamaLabel, setJamaLabel] = useState<string>(getCurrentMonthName());
  const [jamaBillTotal, setJamaBillTotal] = useState<string>('');
  const [jamaAmount, setJamaAmount] = useState<string>('');
  const [jamaDate, setJamaDate] = useState<string>(todayIsoDate());
  const [jamaMode, setJamaMode] = useState<FeePaymentMode>('Cash');
  const [jamaRef, setJamaRef] = useState('');
  const [jamaNote, setJamaNote] = useState('');
  const [isAdvanceFull, setIsAdvanceFull] = useState(false);
  const [autoSendJamaSms, setAutoSendJamaSms] = useState(false);
  const [verifiedCheck, setVerifiedCheck] = useState(false);
  const [savingJama, setSavingJama] = useState(false);

  // Quick "YOU GAVE (BILL)" Modal State
  const [giveBillStudentId, setGiveBillStudentId] = useState<string | null>(null);

  const useSchoolV2 = Boolean(schoolFees);
  const smsConfigured = Boolean(smsOverview?.gatewayStatus?.gatewayConfigured);

  const notify = useCallback(
    (type: 'success' | 'error', text: string, whatsappUrl?: string) => {
      setLocalMsg({ type, text, whatsappUrl });
      onToast?.(type, text);
    },
    [onToast]
  );

  const refreshAdmAndSms = useCallback(async () => {
    const [admRes, smsRes] = await Promise.allSettled([
      fetchAdmissionBillingOverviewApi(),
      fetchAutoSmsOverviewApi(),
    ]);
    if (admRes.status === 'fulfilled' && admRes.value?.schedules) {
      const next: typeof admScheduleMap = {};
      for (const s of admRes.value.schedules) {
        next[s.studentId] = {
          admissionDate: s.admissionDate || '',
          monthlyRate: s.monthlyRate,
          asOfIso: admRes.value.asOfIso,
          reminderEnabled: Boolean(s.reminderEnabled),
          nextBillingDate: s.nextBillingDate || null,
          dueCyclesCount: s.dueCyclesCount || 0,
        };
      }
      setAdmScheduleMap(next);
    }
    if (smsRes.status === 'fulfilled' && smsRes.value) {
      setSmsOverview(smsRes.value);
    }
  }, []);

  useEffect(() => {
    void refreshAdmAndSms();
  }, [refreshAdmAndSms, students.length, schoolFees?.settings?.lastAutoBillingRunAt]);

  const latestSmsByStudent = useMemo(() => {
    const m = new Map<string, AutoSmsDispatchLog>();
    for (const log of smsOverview?.logs || []) {
      if (!log.studentId) continue;
      if (!m.has(log.studentId)) {
        m.set(log.studentId, log);
      }
    }
    return m;
  }, [smsOverview]);

  // Build per-student Khatabook Ledgers from the single authoritative summary engine
  const ledgers = useMemo<StudentKhataLedger[]>(() => {
    let fallbackAsOf = getIstTodayIso();
    for (const info of Object.values(admScheduleMap)) {
      if (info.asOfIso) fallbackAsOf = info.asOfIso;
    }

    return students
      .filter((s) => s.status !== 'Inactive')
      .map((stu) => {
        const cls = normalizeClassName(stu.className || 'Unassigned') || 'Unassigned';
        const admInfo = admScheduleMap[stu.id];
        const asOfIso = admInfo?.asOfIso || fallbackAsOf;
        const summary = buildCompleteStudentFeeSummary({
          student: stu,
          admissionDateOverride: admInfo?.admissionDate || undefined,
          asOfIso,
          currentSession: session,
          classFees,
          studentFees,
          schoolFees,
          hostel,
        });

        const unpaidBills: UnpaidBillOption[] = summary.school.unpaidBills.map((b) => ({
          kind: b.kind,
          id: b.id,
          label: b.label,
          remaining: Math.round(b.remainingAmount),
          total: Math.round(b.totalAmount),
        }));

        const paymentTxById = new Map<string, CompletePaymentTransaction>();
        for (const tx of summary.payments) {
          paymentTxById.set(tx.id, tx);
        }

        const chronological = [...summary.history].sort((a, b) => {
          const d = (a.date || '').localeCompare(b.date || '');
          if (d !== 0) return d;
          const rank = (t: string) =>
            t === 'Payment' ? 2 : t === 'Discount / Concession' ? 3 : t === 'Reversed / Void' ? 4 : 1;
          return rank(a.entryType) - rank(b.entryType);
        });

        let running = 0;
        const entries: KhataEntryView[] = chronological
          .filter((item) => item.entryType !== 'Reversed / Void')
          .map((item) => {
            const debit = Math.max(0, Number(item.debit || 0));
            const credit = Math.max(0, Number(item.credit || 0));
            running += debit - credit;
            return {
              date: item.date || todayIsoDate(),
              type: credit > 0 ? 'JAMA' : 'BILL',
              category: item.category,
              paymentId: item.paymentId,
              particulars: `${item.category === 'Hostel' ? '[Hostel] ' : ''}${item.title}`,
              modeOrRef: [item.reference, item.method].filter(Boolean).join(' · '),
              debit,
              credit,
              runningBalance: Math.round(running),
              note: item.notes || '',
            };
          });

        const totalBilled = Math.round(summary.grandTotal.totalFees);
        const totalPaid = Math.round(summary.grandTotal.totalPaid);
        const balanceDue = Math.round(summary.grandTotal.remainingBalance);
        const advanceCredit = Math.round(summary.grandTotal.advanceCredit);
        const netBalance = balanceDue > 0 ? balanceDue : advanceCredit > 0 ? -advanceCredit : 0;
        const statusLabel: 'Baki' | 'Advance' | 'Clear' =
          balanceDue > 0 ? 'Baki' : advanceCredit > 0 ? 'Advance' : 'Clear';
        const lastEv = entries[entries.length - 1];

        return {
          student: stu,
          className: cls,
          summary,
          monthlyRate: summary.school.monthlyRate,
          effectiveAdmissionDate: summary.effectiveAdmissionDate,
          completedMonthsCount: summary.completedMonthsCount,
          runningMonthNumber: summary.runningMonthNumber,
          totalFeeSinceAdmission: Math.round(
            summary.school.accruedMonthlyFromAdmission +
              (summary.hostel.hasRecords ? summary.hostel.totalFees : 0)
          ),
          totalBilled,
          totalPaid,
          netBalance,
          balanceDue,
          advanceCredit,
          statusLabel,
          entries,
          paymentTxById,
          lastEntryDate: lastEv?.date || '',
          lastEntryLabel: lastEv?.particulars || 'No entries yet',
          unpaidBills,
          reminderEnabled: admInfo?.reminderEnabled ?? false,
          nextBillingDate: admInfo?.nextBillingDate ?? null,
          dueCyclesCount: admInfo?.dueCyclesCount ?? 0,
          lastSmsLog: latestSmsByStudent.get(stu.id),
        };
      });
  }, [students, classFees, studentFees, schoolFees, hostel, session, admScheduleMap, latestSmsByStudent]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    orderedClasses.forEach((c) => {
      const n = normalizeClassName(c);
      if (n) set.add(n);
    });
    ledgers.forEach((l) => set.add(l.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [orderedClasses, ledgers]);

  const classCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of ledgers) m.set(l.className, (m.get(l.className) ?? 0) + 1);
    return m;
  }, [ledgers]);

  const filteredLedgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ledgers.filter((l) => {
      if (classFilter !== 'ALL' && l.className !== classFilter) return false;
      if (statusFilter === 'DUE' && l.balanceDue <= 0) return false;
      if (statusFilter === 'ADVANCE' && l.advanceCredit <= 0) return false;
      if (statusFilter === 'CLEAR' && l.netBalance !== 0) return false;
      if (statusFilter === 'NO_PHONE' && Boolean(l.student.phone && l.student.phone.trim())) return false;
      if (!q) return true;
      return `${l.student.name} ${l.className} ${l.student.fatherName || ''} ${l.student.phone || ''} ${l.student.rollNo || ''} ${l.student.admissionNo || ''}`
        .toLowerCase()
        .includes(q);
    });

    if (sortMode === 'HIGHEST_DUE') {
      return [...list].sort((a, b) => b.balanceDue - a.balanceDue || a.student.name.localeCompare(b.student.name));
    }
    if (sortMode === 'LOWEST_DUE') {
      return [...list].sort((a, b) => a.balanceDue - b.balanceDue || a.student.name.localeCompare(b.student.name));
    }
    if (sortMode === 'NAME_ASC') {
      return [...list].sort((a, b) => a.student.name.localeCompare(b.student.name));
    }
    if (sortMode === 'RECENT') {
      return [...list].sort(
        (a, b) =>
          (b.lastEntryDate || '').localeCompare(a.lastEntryDate || '') ||
          a.student.name.localeCompare(b.student.name)
      );
    }
    return [...list].sort(
      (a, b) =>
        a.className.localeCompare(b.className, undefined, { numeric: true }) ||
        (a.student.rollNo || '').localeCompare(b.student.rollNo || '', undefined, { numeric: true }) ||
        a.student.name.localeCompare(b.student.name)
    );
  }, [ledgers, classFilter, statusFilter, search, sortMode]);

  const groupedLedgers = useMemo(() => {
    if (sortMode !== 'CLASS') {
      const label =
        classFilter === 'ALL'
          ? `All Classes (${sortMode === 'HIGHEST_DUE' ? 'Highest Baki First' : sortMode === 'LOWEST_DUE' ? 'Lowest Baki First' : sortMode === 'NAME_ASC' ? 'A–Z' : 'Most Recent'})`
          : classFilter;
      return filteredLedgers.length > 0 ? [[label, filteredLedgers] as [string, StudentKhataLedger[]]] : [];
    }
    const m = new Map<string, StudentKhataLedger[]>();
    for (const l of filteredLedgers) {
      const arr = m.get(l.className) ?? [];
      arr.push(l);
      m.set(l.className, arr);
    }
    return Array.from(m.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [filteredLedgers, sortMode, classFilter]);

  const summaryStats = useMemo(() => {
    const scopeList =
      classFilter === 'ALL' ? ledgers : ledgers.filter((l) => l.className === classFilter);
    return {
      totalBilled: scopeList.reduce((s, l) => s + l.totalBilled, 0),
      totalFeeSinceAdmission: scopeList.reduce((s, l) => s + l.totalFeeSinceAdmission, 0),
      totalMonthsSum: scopeList.reduce((s, l) => s + l.completedMonthsCount, 0),
      totalPaid: scopeList.reduce((s, l) => s + l.totalPaid, 0),
      totalDue: scopeList.reduce((s, l) => s + l.balanceDue, 0),
      totalAdvance: scopeList.reduce((s, l) => s + l.advanceCredit, 0),
      dueCount: scopeList.filter((l) => l.balanceDue > 0).length,
      advanceCount: scopeList.filter((l) => l.advanceCredit > 0).length,
      noPhoneCount: scopeList.filter((l) => !l.student.phone || !l.student.phone.trim()).length,
      studentCount: scopeList.length,
    };
  }, [ledgers, classFilter]);

  const selectedLedger = useMemo(
    () => ledgers.find((l) => l.student.id === selectedStudentId) || null,
    [ledgers, selectedStudentId]
  );

  const jamaLedger = useMemo(
    () => ledgers.find((l) => l.student.id === jamaStudentId) || null,
    [ledgers, jamaStudentId]
  );

  const giveBillLedger = useMemo(
    () => ledgers.find((l) => l.student.id === giveBillStudentId) || null,
    [ledgers, giveBillStudentId]
  );

  const buildKhataMessageText = useCallback(
    (l: StudentKhataLedger) => {
      const parent = l.student.fatherName || 'Parent';
      const balLine =
        l.balanceDue > 0
          ? `Baki (Pending Due): ${fmtInr(l.balanceDue)}`
          : l.advanceCredit > 0
            ? `Advance Credit Jama: ${fmtInr(l.advanceCredit)}`
            : 'Hisab Clear (₹0 Baki)';
      const monthsInfo =
        l.completedMonthsCount > 0 && l.monthlyRate > 0
          ? `\nAdmission se ab tak: ${l.completedMonthsCount} mo × ${fmtInr(l.monthlyRate)} = ${fmtInr(l.summary.school.accruedMonthlyFromAdmission)}`
          : '';
      return `Namaste ${parent}, ${l.student.name} (${l.className}) ka Fee Khatabook update:${monthsInfo}\nKul Fee Bill: ${fmtInr(l.totalBilled)}\nKul Jama: ${fmtInr(l.totalPaid)}\n${balLine}.\nDhanyawad - ${schoolName}`;
    },
    [schoolName]
  );

  const buildKhataWhatsApp = useCallback(
    (l: StudentKhataLedger) => {
      if (!l.student.phone) return '';
      return buildWhatsAppUrl(l.student.phone, buildKhataMessageText(l));
    },
    [buildKhataMessageText]
  );

  const handleSendSingleSms = async (l: StudentKhataLedger) => {
    if (!l.student.phone || !l.student.phone.trim()) {
      notify('error', `${l.student.name} ka phone number saved nahi hai.`);
      return;
    }
    setSendingSmsId(l.student.id);
    const msg = buildKhataMessageText(l);
    const waUrl = buildWhatsAppUrl(l.student.phone, msg);
    try {
      const res = await sendManualFeeSmsApi({
        studentId: l.student.id,
        scope: 'School',
        phoneOverride: l.student.phone,
        message: msg,
        dueAmount: l.balanceDue,
      });
      await refreshAdmAndSms();
      notify(
        res.log.deliveryStatus === 'Failed' ? 'error' : 'success',
        `SMS ${res.log.deliveryStatus} → ${l.student.name} (${l.student.phone}).${
          res.log.errorDetail ? ` ${res.log.errorDetail}` : ''
        }`,
        waUrl
      );
    } catch (err) {
      notify(
        'error',
        `SMS failed for ${l.student.name}: ${err instanceof Error ? err.message : 'Server error'}.`,
        waUrl
      );
    } finally {
      setSendingSmsId(null);
    }
  };

  const handleToggleAutoReminder = async (l: StudentKhataLedger) => {
    setTogglingReminderId(l.student.id);
    try {
      const nextEnabled = !l.reminderEnabled;
      await saveStudentMonthlyFeeOverrideApi(l.student.id, undefined, { enabled: nextEnabled });
      await refreshAdmAndSms();
      notify(
        'success',
        `${l.student.name} ka automatic monthly SMS reminder ${nextEnabled ? 'ON' : 'OFF'} ho gaya.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to toggle reminder.');
    } finally {
      setTogglingReminderId(null);
    }
  };

  const openQuickJama = (ledger: StudentKhataLedger) => {
    setJamaStudentId(ledger.student.id);
    const curM = getCurrentMonthName();
    setSelectedMonths([curM]);
    setJamaLabel(curM);
    setJamaDate(todayIsoDate());
    setJamaMode('Cash');
    setJamaRef('');
    setJamaNote('');
    setIsAdvanceFull(false);
    setAutoSendJamaSms(Boolean(ledger.student.phone && smsConfigured));
    setVerifiedCheck(false);

    if (useSchoolV2 && ledger.unpaidBills.length > 0) {
      const first = ledger.unpaidBills[0];
      setJamaTargetType('bill');
      setJamaBillKind(first.kind);
      setJamaBillId(first.id);
      setJamaAmount(String(first.remaining));
      setJamaBillTotal(String(first.remaining));
    } else {
      setJamaTargetType('new');
      setJamaBillId('');
      const defAmt = ledger.balanceDue > 0 ? ledger.balanceDue : ledger.monthlyRate;
      setJamaAmount(defAmt > 0 ? String(defAmt) : '');
      setJamaBillTotal(ledger.balanceDue > 0 ? String(ledger.balanceDue) : '');
    }
  };

  const toggleJamaMonth = (month: string) => {
    setSelectedMonths((prev) => {
      const exists = prev.includes(month);
      const next = exists ? prev.filter((m) => m !== month) : [...prev, month];
      const ordered = ACADEMIC_MONTHS.filter((m) => next.includes(m));
      const label =
        ordered.length === 12
          ? `Full Year (${session}) Advance`
          : ordered.length === 0
            ? ''
            : ordered.length <= 3
              ? ordered.join(', ')
              : `${MONTH_SHORT[ordered[0]]}–${MONTH_SHORT[ordered[ordered.length - 1]]} (${ordered.length} mo)`;
      setJamaLabel(label);
      if (ordered.length === 12) setIsAdvanceFull(true);
      if (jamaLedger && jamaLedger.monthlyRate > 0 && ordered.length > 0) {
        const calc = jamaLedger.monthlyRate * ordered.length;
        setJamaBillTotal(String(calc));
        setJamaAmount(String(calc));
      }
      return ordered;
    });
  };

  const handleJamaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jamaLedger) return;
    const amt = Math.round(Number(jamaAmount) || 0);
    if (amt <= 0) {
      notify('error', 'Please enter a payment amount greater than ₹0.');
      return;
    }
    if (!verifiedCheck) {
      notify('error', 'Please confirm the payment verification checkbox.');
      return;
    }
    setSavingJama(true);
    try {
      const estRemAfter = Math.max(0, jamaLedger.balanceDue - amt);
      const estAdvAfter = amt > jamaLedger.balanceDue ? amt - jamaLedger.balanceDue : 0;
      let receiptRef = '';
      let finalLabel =
        jamaLabel.trim() ||
        (selectedMonths.length > 0 ? selectedMonths.join(', ') : 'Monthly / Advance Fee');

      if (useSchoolV2) {
        if (jamaTargetType === 'bill' && jamaBillId) {
          const res = await recordSchoolFeePaymentV2Api({
            billKind: jamaBillKind,
            billId: jamaBillId,
            amount: amt,
            date: jamaDate,
            method: jamaMode,
            reference: jamaRef.trim(),
            notes: jamaNote.trim(),
            verified: true,
          });
          receiptRef = res.payment.receiptNo;
          finalLabel = res.payment.monthsLabel || finalLabel;
          await onDataUpdated();
          onOpenSchoolReceipt?.(res.payment);
        } else {
          const res = await recordSchoolFeeAdvancePaymentApi({
            studentId: jamaLedger.student.id,
            amount: amt,
            billTotalDue: 0,
            date: jamaDate,
            months: selectedMonths,
            monthsLabel: finalLabel,
            isAdvanceFull,
            method: jamaMode,
            reference: jamaRef.trim(),
            notes:
              jamaNote.trim() ||
              (isAdvanceFull ? 'Pahle hi pura / Advance fee jama.' : ''),
            session,
            verified: true,
          });
          receiptRef = res.payment.receiptNo;
          await onDataUpdated();
          onOpenSchoolReceipt?.(res.payment);
        }
      } else {
        const legacyLabel =
          finalLabel +
          (isAdvanceFull && !/advance|full/i.test(finalLabel) ? ' (Advance / Full)' : '');
        await recordStudentFeePaymentApi({
          studentId: jamaLedger.student.id,
          amount: amt,
          date: jamaDate,
          monthLabel: legacyLabel,
          mode: jamaMode,
          reference: jamaRef.trim(),
          note:
            jamaNote.trim() ||
            (isAdvanceFull ? 'Pahle hi pura / Advance fee jama.' : ''),
          verified: true,
        });
        await onDataUpdated();
      }

      const balLine =
        estRemAfter > 0
          ? `Baki: ${fmtInr(estRemAfter)}`
          : estAdvAfter > 0
            ? `Advance Jama: ${fmtInr(estAdvAfter)}`
            : 'Hisab Clear (₹0)';
      const receiptMsg = `Namaste ${jamaLedger.student.fatherName || 'Parent'}, ${jamaLedger.student.name} (${jamaLedger.className}) ka ${fmtInr(amt)} Jama (${finalLabel}${receiptRef ? `, Rcpt: ${receiptRef}` : ''}) mil gaya hai.\n${balLine}\nDhanyawad - ${schoolName}`;
      const waUrl = jamaLedger.student.phone
        ? buildWhatsAppUrl(jamaLedger.student.phone, receiptMsg)
        : undefined;

      if (autoSendJamaSms && jamaLedger.student.phone) {
        try {
          const smsRes = await sendManualFeeSmsApi({
            studentId: jamaLedger.student.id,
            scope: 'School',
            phoneOverride: jamaLedger.student.phone,
            message: receiptMsg,
            dueAmount: estRemAfter,
          });
          await refreshAdmAndSms();
          notify(
            'success',
            `${fmtInr(amt)} Jama saved for ${jamaLedger.student.name} · SMS ${smsRes.log.deliveryStatus}.`,
            waUrl
          );
        } catch {
          notify(
            'success',
            `${fmtInr(amt)} Jama saved for ${jamaLedger.student.name}. WhatsApp se receipt bhej sakte hain.`,
            waUrl
          );
        }
      } else {
        notify(
          'success',
          `${fmtInr(amt)} Jama (${finalLabel}) saved for ${jamaLedger.student.name}.`,
          waUrl
        );
      }

      setJamaStudentId(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save payment.');
    } finally {
      setSavingJama(false);
    }
  };

  const handleExportSummaryExcel = () => {
    if (filteredLedgers.length === 0) {
      notify('error', 'No students to export in Excel.');
      return;
    }
    try {
      const res = exportKhatabookSummaryExcel({
        entries: filteredLedgers.map((l) => ({
          rollNo: l.student.rollNo || '',
          admissionNo: l.student.admissionNo || '',
          studentName: l.student.name,
          className: l.className,
          fatherName: l.student.fatherName || '',
          phone: l.student.phone || '',
          admissionDate: l.effectiveAdmissionDate || '',
          completedMonthsCount: l.completedMonthsCount,
          totalFeeSinceAdmission: l.totalFeeSinceAdmission,
          monthlyRate: l.monthlyRate,
          totalBilled: l.totalBilled,
          totalPaid: l.totalPaid,
          balanceDue: l.balanceDue,
          advanceCredit: l.advanceCredit,
          lastEntryDate: l.lastEntryDate,
          lastEntryLabel: l.lastEntryLabel,
          statusLabel: l.statusLabel,
        })),
        schoolName,
        scopeLabel: classFilter === 'ALL' ? 'All Classes' : classFilter,
      });
      notify(
        'success',
        `Khatabook Excel downloaded (${res.totalStudents} students · ${res.classCount} class${res.classCount === 1 ? '' : 'es'}).`
      );
    } catch {
      notify('error', 'Failed to export Khatabook Excel.');
    }
  };

  const handleExportSingleKhata = (ledger: StudentKhataLedger) => {
    try {
      exportStudentKhataStatementExcel({
        studentName: ledger.student.name,
        className: ledger.className,
        fatherName: ledger.student.fatherName,
        phone: ledger.student.phone,
        schoolName,
        rows: ledger.entries,
        totalBilled: ledger.totalBilled,
        totalPaid: ledger.totalPaid,
        netBalance: ledger.netBalance,
      });
      notify('success', `${ledger.student.name} ka Khata Statement Excel download ho gaya.`);
    } catch {
      notify('error', 'Failed to download student Khata Excel.');
    }
  };

  const bulkDueList = useMemo(
    () =>
      (classFilter === 'ALL' ? ledgers : ledgers.filter((l) => l.className === classFilter))
        .filter((l) => l.balanceDue > 0)
        .sort((a, b) => b.balanceDue - a.balanceDue)
        .map((l) => ({
          studentId: l.student.id,
          studentName: l.student.name,
          className: l.className,
          fatherName: l.student.fatherName,
          phone: l.student.phone,
          balanceDue: l.balanceDue,
          totalBilled: l.totalBilled,
          totalPaid: l.totalPaid,
          whatsappUrl: buildKhataWhatsApp(l),
        })),
    [ledgers, classFilter, buildKhataWhatsApp]
  );

  // Live preview inside Jama Modal
  const previewPayAmt = Math.max(0, Math.round(Number(jamaAmount) || 0));
  const previewBaseDue = (() => {
    if (!jamaLedger) return 0;
    if (useSchoolV2 && jamaTargetType === 'bill') {
      const b = jamaLedger.unpaidBills.find((u) => u.id === jamaBillId);
      return b ? b.remaining : 0;
    }
    return jamaLedger.balanceDue;
  })();
  const previewRemaining = Math.max(0, previewBaseDue - previewPayAmt);
  const previewAdvance = previewPayAmt > previewBaseDue ? previewPayAmt - previewBaseDue : 0;

  return (
    <div className="space-y-4">
      {/* Real KhataBook Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white p-3 sm:p-5 shadow-sm space-y-2.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="font-display text-base sm:text-xl font-black tracking-tight">
                  <span className="sm:hidden">Khatabook</span>
                  <span className="hidden sm:inline">School &amp; Hostel Khatabook</span>
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10px] font-bold border ${
                    smsConfigured
                      ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                      : 'bg-amber-400/20 border-amber-300/40 text-amber-100'
                  }`}
                >
                  <Send className="w-2.5 h-2.5" />
                  {smsConfigured ? 'SMS ON' : 'SMS / WA'}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-blue-100/90 mt-0.5">
                Real KhataBook passbook — phone numbers, You Gave (Bill), You Got (Jama), Auto SMS &amp; WhatsApp reminders class-wise.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBulkReminderModal(true)}
              className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-[#e5a91f] hover:bg-[#d89d18] text-[#0b245b] text-[11px] sm:text-xs font-black transition cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              Remind ({summaryStats.dueCount})
            </button>
            <button
              type="button"
              onClick={handleExportSummaryExcel}
              disabled={filteredLedgers.length === 0}
              className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-extrabold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              Excel
            </button>
          </div>
        </div>

        {/* 4 Live KhataBook Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2.5">
          <div className="rounded-xl bg-rose-500/20 border border-rose-300/35 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
            <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider text-rose-100 flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              Baki
            </div>
            <div className="text-base sm:text-xl font-black tabular-nums text-white mt-0.5">
              {fmtInr(summaryStats.totalDue)}
            </div>
            <div className="text-[9.5px] sm:text-[10px] text-rose-100/80 truncate">
              {summaryStats.dueCount} due
              <span className="hidden sm:inline"> · {classFilter === 'ALL' ? 'All Classes' : classFilter}</span>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/35 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
            <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-100 flex items-center gap-1">
              <ArrowDownLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              Jama
            </div>
            <div className="text-base sm:text-xl font-black tabular-nums text-emerald-200 mt-0.5">
              {fmtInr(summaryStats.totalPaid)}
            </div>
            <div className="text-[9.5px] sm:text-[10px] text-emerald-100/80 truncate">Received</div>
          </div>

          <div className="rounded-xl bg-sky-500/20 border border-sky-300/35 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
            <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider text-sky-100 flex items-center gap-1">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              Advance
            </div>
            <div className="text-base sm:text-xl font-black tabular-nums text-sky-100 mt-0.5">
              {fmtInr(summaryStats.totalAdvance)}
            </div>
            <div className="text-[9.5px] sm:text-[10px] text-sky-100/80">{summaryStats.advanceCount} paid</div>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
            <div className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
              Total Bill
            </div>
            <div className="text-base sm:text-xl font-black tabular-nums text-[#e5a91f] mt-0.5">
              {fmtInr(summaryStats.totalBilled)}
            </div>
            <div className="text-[9.5px] sm:text-[10px] text-blue-100/80">
              {summaryStats.studentCount} stu · {summaryStats.totalMonthsSum}m
            </div>
          </div>
        </div>
      </div>

      {localMsg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
            localMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {localMsg.type === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            {localMsg.text}
          </span>
          <div className="flex items-center gap-2">
            {localMsg.whatsappUrl && (
              <a
                href={localMsg.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send on WhatsApp
              </a>
            )}
            <button type="button" onClick={() => setLocalMsg(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Search + Class Dropdown + Sort + Status + Scrollable Class Pills */}
      <div className="rounded-2xl bg-white border border-slate-200 p-2.5 sm:p-3.5 shadow-2xs space-y-2 sm:space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-12 gap-2">
          <div className="relative col-span-2 md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, roll..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0b245b]"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="md:col-span-3 h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-white text-[11px] sm:text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b] min-w-0"
          >
            <option value="ALL">All ({ledgers.length})</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                {cls} ({classCounts.get(cls) ?? 0})
              </option>
            ))}
          </select>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as KhataSortMode)}
            aria-label="Sort students"
            className="md:col-span-3 h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-white text-[11px] sm:text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0b245b] min-w-0"
          >
            <option value="CLASS">Class-Wise</option>
            <option value="HIGHEST_DUE">High Baki</option>
            <option value="LOWEST_DUE">Low Baki</option>
            <option value="NAME_ASC">Name A–Z</option>
            <option value="RECENT">Recent</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: `All (${summaryStats.studentCount})` },
              { id: 'DUE', label: `Baki / Due (${summaryStats.dueCount})` },
              { id: 'ADVANCE', label: `Advance (${summaryStats.advanceCount})` },
              { id: 'CLEAR', label: 'Clear (₹0)' },
              { id: 'NO_PHONE', label: `No Phone (${summaryStats.noPhoneCount})` },
            ] as Array<{ id: KhataStatusFilter; label: string }>
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setStatusFilter(btn.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                statusFilter === btn.id
                  ? 'bg-[#0b245b] text-white border-[#0b245b]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#0b245b]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Scrollable Quick Class Pills */}
        {availableClasses.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setClassFilter('ALL')}
              className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                classFilter === 'ALL'
                  ? 'bg-[#0b245b] text-white border-[#0b245b]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0b245b]'
              }`}
            >
              All ({ledgers.length})
            </button>
            {availableClasses.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                  classFilter === cls
                    ? 'bg-[#e5a91f] text-[#0b245b] border-[#d89d18]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                }`}
              >
                {cls} ({classCounts.get(cls) ?? 0})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Student Khatabook Cards (All Classes Scroll or Single Selected Class) */}
      {groupedLedgers.length === 0 ? (
        <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
          No students match this search/filter.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedLedgers.map(([groupTitle, clsItems]) => {
            const clsDue = clsItems.reduce((s, r) => s + r.balanceDue, 0);
            const clsPaid = clsItems.reduce((s, r) => s + r.totalPaid, 0);
            const clsBilled = clsItems.reduce((s, r) => s + r.totalBilled, 0);
            return (
              <div
                key={groupTitle}
                className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-gradient-to-r from-[#0b245b] to-[#173982] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-black flex items-center gap-2">
                    <span>{sortMode === 'CLASS' ? `Class: ${groupTitle}` : groupTitle}</span>
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-[#fff1b8]">
                      {clsItems.length} students
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold tabular-nums">
                    <span className="text-[#fff1b8]">Bill: {fmtInr(clsBilled)}</span>
                    <span className="text-emerald-200">Jama: {fmtInr(clsPaid)}</span>
                    <span className={clsDue > 0 ? 'text-rose-200' : 'text-emerald-200'}>
                      Baki: {fmtInr(clsDue)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {clsItems.map((l) => {
                    const waUrl = buildKhataWhatsApp(l);
                    const hasPhone = Boolean(l.student.phone && l.student.phone.trim());
                    return (
                      <div
                        key={l.student.id}
                        className="p-3 sm:px-4 hover:bg-slate-50/90 transition flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedStudentId(l.student.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-full bg-[#0b245b] text-[#e5a91f] font-black text-xs flex items-center justify-center shrink-0 overflow-hidden">
                            {l.student.photoDataUrl ? (
                              <img
                                src={l.student.photoDataUrl}
                                alt={l.student.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              getInitials(l.student.name)
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-black text-sm text-[#0b245b] truncate hover:underline">
                                {l.student.name}
                              </span>
                              {l.summary.hostel.hasRecords && (
                                <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[9px] font-extrabold text-amber-800">
                                  Hostel
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span>
                                {l.className} · Roll {l.student.rollNo || '—'} ·{' '}
                                {l.student.fatherName || 'Parent'}
                              </span>
                              {hasPhone ? (
                                <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0b245b]">
                                  <Phone className="w-3 h-3 text-emerald-600" />
                                  {l.student.phone}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">
                                  No Phone
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {l.effectiveAdmissionDate ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-extrabold text-[#0b245b]">
                                  {formatMonthsBadgeLabel(
                                    l.completedMonthsCount,
                                    true,
                                    l.runningMonthNumber
                                  )}
                                  {l.monthlyRate > 0 && l.completedMonthsCount > 0
                                    ? ` · ${fmtInr(l.summary.school.accruedMonthlyFromAdmission)}`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-amber-700">
                                  Adm date not set
                                </span>
                              )}
                              {l.lastSmsLog && (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <Send className="w-2.5 h-2.5" />
                                  SMS {l.lastSmsLog.deliveryStatus} ·{' '}
                                  {fmtDateShortOrDash(
                                    (l.lastSmsLog.sentAt || l.lastSmsLog.cycleCompletionDate || '').slice(0, 10)
                                  )}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 truncate">
                                Last: {l.lastEntryLabel}
                                {l.lastEntryDate ? ` (${fmtDateShortOrDash(l.lastEntryDate)})` : ''}
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 pl-0 sm:pl-13 lg:pl-0">
                          <div className="text-left lg:text-right min-w-[78px]">
                            {l.balanceDue > 0 ? (
                              <>
                                <div className="font-black text-sm text-rose-600 tabular-nums">
                                  {fmtInr(l.balanceDue)}
                                </div>
                                <div className="text-[10px] font-bold text-rose-500 uppercase">
                                  Baki / Due
                                </div>
                              </>
                            ) : l.advanceCredit > 0 ? (
                              <>
                                <div className="font-black text-sm text-emerald-700 tabular-nums">
                                  {fmtInr(l.advanceCredit)}
                                </div>
                                <div className="text-[10px] font-bold text-emerald-600 uppercase">
                                  Advance Jama
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="font-black text-sm text-slate-500 tabular-nums">
                                  ₹0
                                </div>
                                <div className="text-[10px] font-bold text-emerald-600 uppercase">
                                  Clear
                                </div>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openQuickJama(l)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Jama
                            </button>
                            {useSchoolV2 && (
                              <button
                                type="button"
                                onClick={() => setGiveBillStudentId(l.student.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                                Bill
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={togglingReminderId === l.student.id}
                              onClick={() => void handleToggleAutoReminder(l)}
                              title={
                                l.reminderEnabled
                                  ? 'Auto monthly SMS ON (click to turn OFF)'
                                  : 'Auto monthly SMS OFF (click to turn ON)'
                              }
                              className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                                l.reminderEnabled
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              {l.reminderEnabled ? (
                                <Bell className="w-3.5 h-3.5" />
                              ) : (
                                <BellOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {hasPhone && (
                              <>
                                <button
                                  type="button"
                                  disabled={sendingSmsId === l.student.id}
                                  onClick={() => void handleSendSingleSms(l)}
                                  title="Send instant SMS reminder"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#0b245b] text-[10.5px] font-extrabold cursor-pointer disabled:opacity-50"
                                >
                                  {sendingSmsId === l.student.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  SMS
                                </button>
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Send Khata reminder on WhatsApp"
                                  className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                                <a
                                  href={`tel:${l.student.phone}`}
                                  title={`Call ${l.student.phone}`}
                                  className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[#0b245b] hover:bg-slate-100"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* SINGLE STUDENT FULL KHATABOOK PASSBOOK MODAL                      */}
      {/* ================================================================= */}
      {selectedLedger && (
        <div className="fixed inset-0 z-50 bg-[#071940]/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[94dvh] flex flex-col print:max-h-none print:shadow-none">
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
                  Student Khata Passbook · {schoolName}
                </div>
                <h3 className="text-base sm:text-lg font-black truncate">
                  {selectedLedger.student.name}
                </h3>
                <p className="text-[11px] text-blue-100 flex flex-wrap items-center gap-x-2">
                  <span>
                    {selectedLedger.className} · Roll {selectedLedger.student.rollNo || '—'} · Adm{' '}
                    {selectedLedger.student.admissionNo || '—'}
                  </span>
                  <span>Father: {selectedLedger.student.fatherName || '—'}</span>
                  {selectedLedger.student.phone && (
                    <a
                      href={`tel:${selectedLedger.student.phone}`}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#fff1b8] hover:underline"
                    >
                      <Phone className="w-3 h-3" />
                      {selectedLedger.student.phone}
                    </a>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0 print:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Admission-to-Date + Auto Reminder Strip */}
            <div className="px-3 sm:px-4 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <div className="text-[#0b245b] font-bold flex flex-wrap items-center gap-2">
                <span>
                  Adm:{' '}
                  <strong>
                    {selectedLedger.effectiveAdmissionDate
                      ? fmtDateShortOrDash(selectedLedger.effectiveAdmissionDate)
                      : 'Not Set'}
                  </strong>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 font-black">
                  {formatMonthsBadgeLabel(
                    selectedLedger.completedMonthsCount,
                    Boolean(selectedLedger.effectiveAdmissionDate),
                    selectedLedger.runningMonthNumber
                  )}
                </span>
                {selectedLedger.nextBillingDate && (
                  <span className="text-slate-600">
                    Next bill: <strong>{fmtDateShortOrDash(selectedLedger.nextBillingDate)}</strong>
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={togglingReminderId === selectedLedger.student.id}
                onClick={() => void handleToggleAutoReminder(selectedLedger)}
                className={`print:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10.5px] font-extrabold cursor-pointer ${
                  selectedLedger.reminderEnabled
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-white border-slate-300 text-slate-600'
                }`}
              >
                {selectedLedger.reminderEnabled ? (
                  <Bell className="w-3 h-3" />
                ) : (
                  <BellOff className="w-3 h-3" />
                )}
                Auto Monthly SMS: {selectedLedger.reminderEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Balance Strip (Exact School + Hostel Grand Total Match) */}
            <div className="grid grid-cols-3 gap-2 p-3 sm:p-4 bg-slate-50 border-b border-slate-200 shrink-0 text-center">
              <div className="rounded-xl bg-white border border-slate-200 py-2 px-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Kul Bill (You Gave)
                </div>
                <div className="text-sm sm:text-base font-black text-rose-700 tabular-nums">
                  {fmtInr(selectedLedger.totalBilled)}
                </div>
                <div className="text-[9.5px] text-slate-500">
                  School {fmtInr(selectedLedger.summary.school.totalFees)}
                  {selectedLedger.summary.hostel.hasRecords
                    ? ` · Hostel ${fmtInr(selectedLedger.summary.hostel.totalFees)}`
                    : ''}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 py-2 px-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Kul Jama (You Got)
                </div>
                <div className="text-sm sm:text-base font-black text-emerald-700 tabular-nums">
                  {fmtInr(selectedLedger.totalPaid)}
                </div>
                <div className="text-[9.5px] text-emerald-700/80">
                  School {fmtInr(selectedLedger.summary.school.totalPaid)}
                  {selectedLedger.summary.hostel.hasRecords
                    ? ` · Hostel ${fmtInr(selectedLedger.summary.hostel.totalPaid)}`
                    : ''}
                </div>
              </div>
              <div
                className={`rounded-xl border py-2 px-2 ${
                  selectedLedger.balanceDue > 0
                    ? 'bg-rose-50 border-rose-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}
              >
                <div className="text-[10px] font-bold uppercase text-slate-600">
                  {selectedLedger.balanceDue > 0
                    ? 'Baki / Due'
                    : selectedLedger.advanceCredit > 0
                      ? 'Advance Credit'
                      : 'Balance Clear'}
                </div>
                <div
                  className={`text-sm sm:text-base font-black tabular-nums ${
                    selectedLedger.balanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {fmtInr(
                    selectedLedger.balanceDue > 0
                      ? selectedLedger.balanceDue
                      : selectedLedger.advanceCredit
                  )}
                </div>
              </div>
            </div>

            {/* Report / Reminder Bar */}
            <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedLedger.student.phone && (
                  <>
                    <button
                      type="button"
                      disabled={sendingSmsId === selectedLedger.student.id}
                      onClick={() => void handleSendSingleSms(selectedLedger)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      {sendingSmsId === selectedLedger.student.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      Send SMS
                    </button>
                    <a
                      href={buildKhataWhatsApp(selectedLedger)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </a>
                    <a
                      href={`tel:${selectedLedger.student.phone}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[#0b245b] text-[11px] font-bold"
                    >
                      <Phone className="w-3 h-3" />
                      Call
                    </a>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSingleKhata(selectedLedger)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-emerald-800 text-[11px] font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel
                </button>
              </div>
            </div>

            {/* Passbook Entries Table */}
            <div className="flex-1 overflow-y-auto">
              {selectedLedger.entries.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  Abhi is student ke KhataBook me koi bill ya jama entry nahi hai. Niche{' '}
                  <strong>YOU GAVE</strong> ya <strong>YOU GOT</strong> dabakar entry jodein.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 sticky top-0 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Date &amp; Details</th>
                      <th className="py-2 px-2 text-right text-rose-700">You Gave</th>
                      <th className="py-2 px-2 text-right text-emerald-700">You Got</th>
                      <th className="py-2 px-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedLedger.entries.map((row, idx) => {
                      const tx = row.paymentId
                        ? selectedLedger.paymentTxById.get(row.paymentId)
                        : undefined;
                      const canOpenSchoolRcpt =
                        tx?.receiptSource === 'school-v2' && tx.schoolV2Payment && onOpenSchoolReceipt;
                      return (
                        <tr
                          key={idx}
                          className={row.type === 'JAMA' ? 'bg-emerald-50/40' : 'bg-white'}
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{row.particulars}</div>
                            <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1.5">
                              <span>
                                {fmtDateShortOrDash(row.date)}
                                {row.modeOrRef ? ` · ${row.modeOrRef}` : ''}
                              </span>
                              {canOpenSchoolRcpt && (
                                <button
                                  type="button"
                                  onClick={() => onOpenSchoolReceipt(tx.schoolV2Payment!)}
                                  className="print:hidden inline-flex items-center gap-0.5 text-[#0b245b] font-bold hover:underline cursor-pointer"
                                >
                                  <Receipt className="w-3 h-3" />
                                  Receipt
                                </button>
                              )}
                            </div>
                            {row.note && (
                              <div className="text-[10px] text-slate-600 italic mt-0.5">
                                {row.note}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                            {row.debit > 0 ? fmtInr(row.debit) : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                            {row.credit > 0 ? fmtInr(row.credit) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black tabular-nums whitespace-nowrap">
                            {row.runningBalance > 0 ? (
                              <span className="text-rose-600">
                                {fmtInr(row.runningBalance)} Baki
                              </span>
                            ) : row.runningBalance < 0 ? (
                              <span className="text-emerald-700">
                                {fmtInr(Math.abs(row.runningBalance))} Adv
                              </span>
                            ) : (
                              <span className="text-slate-500">₹0 Clear</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Real KhataBook Sticky Bottom Dual Buttons: YOU GAVE | YOU GOT */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 grid grid-cols-2 gap-2.5 shrink-0 print:hidden">
              {useSchoolV2 ? (
                <button
                  type="button"
                  onClick={() => setGiveBillStudentId(selectedLedger.student.id)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-black shadow-xs cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                  YOU GAVE (BILL) ₹
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-200 text-slate-500 text-xs font-bold"
                >
                  YOU GAVE (N/A)
                </button>
              )}
              <button
                type="button"
                onClick={() => openQuickJama(selectedLedger)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-xs cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                YOU GOT (JAMA) ₹
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QUICK JAMA (YOU GOT) MODAL WITH AUTO-SMS RECEIPT OPTION           */}
      {/* ================================================================= */}
      {jamaLedger && (
        <div className="fixed inset-0 z-[60] bg-[#071940]/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleJamaSubmit}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[94dvh] flex flex-col"
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-700 to-emerald-600 text-white flex items-center justify-between gap-2 shrink-0">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                  KhataBook Entry — You Got (Jama)
                </div>
                <h3 className="text-sm sm:text-base font-black">
                  {jamaLedger.student.name} ({jamaLedger.className})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setJamaStudentId(null)}
                className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1 text-xs">
              {useSchoolV2 && jamaLedger.unpaidBills.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setJamaTargetType('bill')}
                    className={`py-1.5 rounded-lg font-extrabold cursor-pointer transition ${
                      jamaTargetType === 'bill'
                        ? 'bg-white text-[#0b245b] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Pending Bill ({jamaLedger.unpaidBills.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setJamaTargetType('new');
                      if (jamaLedger.monthlyRate > 0) {
                        setJamaAmount(String(jamaLedger.monthlyRate));
                        setJamaBillTotal(String(jamaLedger.balanceDue));
                      }
                    }}
                    className={`py-1.5 rounded-lg font-extrabold cursor-pointer transition ${
                      jamaTargetType === 'new'
                        ? 'bg-white text-[#0b245b] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    New Month / Advance
                  </button>
                </div>
              )}

              {useSchoolV2 && jamaTargetType === 'bill' ? (
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Kis Bill Ka Jama Hai?</label>
                  <select
                    value={jamaBillId}
                    onChange={(e) => {
                      const b = jamaLedger.unpaidBills.find((u) => u.id === e.target.value);
                      if (b) {
                        setJamaBillId(b.id);
                        setJamaBillKind(b.kind);
                        setJamaAmount(String(b.remaining));
                        setJamaBillTotal(String(b.remaining));
                      }
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white font-bold text-xs"
                  >
                    {jamaLedger.unpaidBills.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label} — Baki: {fmtInr(u.remaining)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-700">
                      Kis Mahine Ka Jama Hai? (Select Month)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMonths([...ACADEMIC_MONTHS]);
                        setJamaLabel(`Full Year (${session}) Advance`);
                        setIsAdvanceFull(true);
                        if (jamaLedger.monthlyRate > 0) {
                          const total = jamaLedger.monthlyRate * 12;
                          setJamaBillTotal(String(total));
                          setJamaAmount(String(total));
                        }
                      }}
                      className="text-[10.5px] font-black text-emerald-700 hover:underline cursor-pointer"
                    >
                      Select Full Year (12 Mo)
                    </button>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    {ACADEMIC_MONTHS.map((m) => {
                      const active = selectedMonths.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleJamaMonth(m)}
                          className={`py-1.5 rounded-lg border text-[11px] font-extrabold transition cursor-pointer ${
                            active
                              ? 'bg-[#0b245b] text-white border-[#0b245b]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0b245b]'
                          }`}
                        >
                          {MONTH_SHORT[m]}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    value={jamaLabel}
                    onChange={(e) => setJamaLabel(e.target.value)}
                    placeholder="e.g. January 2027, Jan-Mar, or Full Year Advance"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                  />

                  <label className="flex items-center gap-2 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 cursor-pointer font-bold text-sky-900">
                    <input
                      type="checkbox"
                      checked={isAdvanceFull}
                      onChange={(e) => setIsAdvanceFull(e.target.checked)}
                      className="w-4 h-4 accent-[#0b245b]"
                    />
                    Pahle hi pura paisa / Advance Jama hai (Full / Advance Paid)
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Kitna De Raha Hai (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={jamaAmount}
                    onChange={(e) => setJamaAmount(e.target.value)}
                    placeholder="Enter amount"
                    className="w-full h-10 px-3 rounded-xl border border-emerald-400 text-sm font-black text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={jamaDate}
                    onChange={(e) => setJamaDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={jamaMode}
                  onChange={(e) => setJamaMode(e.target.value as FeePaymentMode)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={jamaRef}
                  onChange={(e) => setJamaRef(e.target.value)}
                  placeholder="UTR / Ref No. (Optional)"
                  className="h-9 px-3 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  value={jamaNote}
                  onChange={(e) => setJamaNote(e.target.value)}
                  placeholder="Remark / Advance Note..."
                  className="h-9 px-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 grid grid-cols-3 gap-2 text-center tabular-nums">
                <div>
                  <div className="text-[10px] font-bold text-slate-500">Kul Due</div>
                  <div className="font-black text-slate-800">{fmtInr(previewBaseDue)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-emerald-700">Jama Hoga</div>
                  <div className="font-black text-emerald-700">{fmtInr(previewPayAmt)}</div>
                </div>
                <div>
                  {previewAdvance > 0 ? (
                    <>
                      <div className="text-[10px] font-bold text-sky-700">Advance</div>
                      <div className="font-black text-sky-700">{fmtInr(previewAdvance)}</div>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] font-bold text-rose-600">Baki Rahega</div>
                      <div
                        className={`font-black ${
                          previewRemaining > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {previewRemaining > 0 ? fmtInr(previewRemaining) : '₹0 Clear'}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {jamaLedger.student.phone && (
                <label className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 cursor-pointer text-[11px] font-bold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={autoSendJamaSms}
                    onChange={(e) => setAutoSendJamaSms(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <Send className="w-3.5 h-3.5" />
                    Jama save hote hi automatic SMS bhejein ({jamaLedger.student.phone})
                    {!smsConfigured && (
                      <span className="text-[10px] font-semibold text-amber-700">
                        (Queue / WhatsApp link ready)
                      </span>
                    )}
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 cursor-pointer text-[11px] font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={verifiedCheck}
                  onChange={(e) => setVerifiedCheck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                />
                <span>
                  Main confirm karta hu ki <strong>{fmtInr(previewPayAmt)}</strong> ({jamaMode}) sahi
                  se prapt / verify ho chuka hai.
                </span>
              </label>
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setJamaStudentId(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingJama || !verifiedCheck || previewPayAmt <= 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {savingJama ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {savingJama ? 'Saving...' : 'Save Jama Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* YOU GAVE (BILL / CHARGE) MODAL */}
      {giveBillLedger && (
        <KhataGiveBillModal
          target={{
            studentId: giveBillLedger.student.id,
            studentName: giveBillLedger.student.name,
            className: giveBillLedger.className,
            fatherName: giveBillLedger.student.fatherName,
            phone: giveBillLedger.student.phone,
            currentBalanceDue: giveBillLedger.balanceDue,
          }}
          session={session}
          schoolName={schoolName}
          smsConfigured={smsConfigured}
          onClose={() => setGiveBillStudentId(null)}
          onSaved={async () => {
            await onDataUpdated();
            await refreshAdmAndSms();
          }}
          onNotify={notify}
        />
      )}

      {/* BULK AUTO & CLASS-WISE REMINDER MODAL */}
      {showBulkReminderModal && (
        <KhataBulkReminderModal
          scopeLabel={classFilter === 'ALL' ? 'All Classes' : classFilter}
          schoolName={schoolName}
          dueStudents={bulkDueList}
          smsOverview={smsOverview}
          onClose={() => setShowBulkReminderModal(false)}
          onAfterSend={async () => {
            await refreshAdmAndSms();
          }}
          onNotify={(t, msg) => notify(t, msg)}
        />
      )}
    </div>
  );
};

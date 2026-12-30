import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Search,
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
import { normalizeClassName, parseDateLikeToIso, todayIsoDate } from '../../types/school';
import {
  ACADEMIC_MONTHS,
  type SchoolFeeModuleData,
  type SchoolFeePaymentRecord,
} from '../../types/schoolFee';
import { recordStudentFeePaymentApi } from '../../services/apiClient';
import {
  fetchAdmissionBillingOverviewApi,
  recordSchoolFeeAdvancePaymentApi,
  recordSchoolFeePaymentV2Api,
} from '../../services/erpApiClient';
import { buildWhatsAppUrl, fmtDateShortOrDash } from '../../utils/smsUiHelpers';
import {
  calculateAdmissionFeeProgress,
  formatMonthsBadgeLabel,
} from '../../utils/admissionFeeCalc';
import {
  exportKhatabookSummaryExcel,
  exportStudentKhataStatementExcel,
  type StudentKhataStatementRow,
} from '../../utils/classWiseExport';

interface KhatabookViewProps {
  mode: 'school-portal' | 'fee-portal';
  students: StudentRecord[];
  orderedClasses: string[];
  classFees?: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  schoolFees?: SchoolFeeModuleData;
  schoolName?: string;
  session?: string;
  onDataUpdated: () => Promise<void>;
  onToast?: (type: 'success' | 'error', text: string) => void;
  onOpenSchoolReceipt?: (payment: SchoolFeePaymentRecord) => void;
}

type KhataStatusFilter = 'ALL' | 'DUE' | 'ADVANCE' | 'CLEAR';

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

interface StudentKhataLedger {
  student: StudentRecord;
  className: string;
  monthlyRate: number;
  effectiveAdmissionDate: string;
  completedMonthsCount: number;
  runningMonthNumber: number;
  totalFeeSinceAdmission: number;
  totalBilled: number;
  totalPaid: number;
  netBalance: number; // > 0 = Due (Baki / Lena hai), < 0 = Advance Credit
  balanceDue: number;
  advanceCredit: number;
  statusLabel: 'Baki' | 'Advance' | 'Clear';
  entries: StudentKhataStatementRow[];
  lastEntryDate: string;
  lastEntryLabel: string;
  unpaidBills: UnpaidBillOption[];
}

export const KhatabookView: React.FC<KhatabookViewProps> = ({
  mode,
  students,
  orderedClasses,
  classFees = [],
  studentFees = [],
  schoolFees,
  schoolName = 'S.V.N. Gurukulam Residential School',
  session = '2026-27',
  onDataUpdated,
  onToast,
  onOpenSchoolReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<KhataStatusFilter>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [localMsg, setLocalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Quick Jama Modal State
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
  const [verifiedCheck, setVerifiedCheck] = useState(false);
  const [savingJama, setSavingJama] = useState(false);

  const notify = (type: 'success' | 'error', text: string) => {
    setLocalMsg({ type, text });
    onToast?.(type, text);
  };

  // Load authoritative admission dates saved in Auto Monthly Fee schedule
  const [admScheduleMap, setAdmScheduleMap] = useState<
    Record<string, { admissionDate: string; monthlyRate: number; asOfIso: string }>
  >({});

  useEffect(() => {
    let active = true;
    void fetchAdmissionBillingOverviewApi()
      .then((overview) => {
        if (!active || !overview?.schedules) return;
        const next: Record<string, { admissionDate: string; monthlyRate: number; asOfIso: string }> = {};
        for (const s of overview.schedules) {
          if (s.admissionDate) {
            next[s.studentId] = {
              admissionDate: s.admissionDate,
              monthlyRate: s.monthlyRate,
              asOfIso: overview.asOfIso,
            };
          }
        }
        setAdmScheduleMap(next);
      })
      .catch(() => {
        // Gracefully fall back to student.admissionDate / createdAt if unavailable
      });
    return () => {
      active = false;
    };
  }, [students.length, schoolFees?.settings?.lastAutoBillingRunAt]);

  // Build per-student Khatabook Ledgers
  const ledgers = useMemo<StudentKhataLedger[]>(() => {
    const classFeeMap = new Map<string, ClassFeeConfig>();
    classFees.forEach((cf) => classFeeMap.set(normalizeClassName(cf.className), cf));
    const stuFeeMap = new Map<string, StudentFeeRecord>();
    studentFees.forEach((sf) => stuFeeMap.set(sf.studentId, sf));
    const monthlyOverrides = schoolFees?.settings?.studentMonthlyOverrides || {};

    return students
      .filter((s) => s.status !== 'Inactive')
      .map((stu) => {
        const cls = normalizeClassName(stu.className || 'Unassigned') || 'Unassigned';
        const cf = classFeeMap.get(cls);
        const sf = stuFeeMap.get(stu.id);
        const ov = monthlyOverrides[stu.id];
        const monthlyRate =
          ov !== undefined && Number.isFinite(Number(ov))
            ? Math.max(0, Number(ov))
            : Math.max(0, Number(cf?.monthlyFee ?? 0));

        const serverAdm = admScheduleMap[stu.id];
        const effectiveAdmissionDate =
          serverAdm?.admissionDate ||
          (stu.admissionDate && /^\d{4}-\d{2}-\d{2}$/.test(stu.admissionDate) ? stu.admissionDate : '') ||
          parseDateLikeToIso(stu.createdAt as Parameters<typeof parseDateLikeToIso>[0]) ||
          '';
        const asOfIso = serverAdm?.asOfIso || todayIsoDate();
        const feeProgress = calculateAdmissionFeeProgress({
          admissionIso: effectiveAdmissionDate,
          asOfIso,
          monthlyRate,
        });

        const rawEvents: Array<{
          date: string;
          sortOrder: number;
          type: 'BILL' | 'JAMA';
          particulars: string;
          modeOrRef: string;
          debit: number;
          credit: number;
          note?: string;
        }> = [];
        const unpaidBills: UnpaidBillOption[] = [];

        if (mode === 'school-portal' && schoolFees) {
          const mBills = schoolFees.monthlyBills.filter((b) => b.studentId === stu.id);
          const eBills = schoolFees.externalBills.filter((b) => b.studentId === stu.id);
          const pays = schoolFees.payments.filter(
            (p) => p.studentId === stu.id && p.status === 'Confirmed'
          );

          for (const b of mBills) {
            const charge = Math.max(0, Number(b.feeDue ?? b.totalAmountDue ?? 0));
            rawEvents.push({
              date: b.billDate || todayIsoDate(),
              sortOrder: 1,
              type: 'BILL',
              particulars: `Monthly Bill · ${b.month || b.session}`,
              modeOrRef: b.billNo,
              debit: charge,
              credit: 0,
              note: b.notes || '',
            });
            if (b.remainingBalance > 0.01) {
              unpaidBills.push({
                kind: 'monthly',
                id: b.id,
                label: `${b.month} (${b.billNo})`,
                remaining: Math.round(b.remainingBalance),
                total: Math.round(b.totalAmountDue),
              });
            }
          }

          for (const e of eBills) {
            const charge = Math.max(0, Number(e.totalAmount ?? 0));
            rawEvents.push({
              date: e.date || todayIsoDate(),
              sortOrder: 1,
              type: 'BILL',
              particulars: `External · ${e.itemsSummary || 'Other Fee'}`,
              modeOrRef: e.billNo,
              debit: charge,
              credit: 0,
              note: e.notes || '',
            });
            if (e.balanceAmount > 0.01) {
              unpaidBills.push({
                kind: 'external',
                id: e.id,
                label: `${e.itemsSummary} (${e.billNo})`,
                remaining: Math.round(e.balanceAmount),
                total: Math.round(e.totalAmount),
              });
            }
          }

          for (const p of pays) {
            rawEvents.push({
              date: p.date || todayIsoDate(),
              sortOrder: 2,
              type: 'JAMA',
              particulars: `Jama · ${p.monthsLabel || 'Fee Payment'}`,
              modeOrRef: `${p.method}${p.reference ? ` / ${p.reference}` : ''}`,
              debit: 0,
              credit: Math.max(0, Number(p.amount ?? 0)),
              note: `${p.receiptNo}${p.notes ? ` · ${p.notes}` : ''}`,
            });
          }
        } else {
          // Fee Portal mode (classFees + studentFees)
          const baseTotal =
            sf?.customTotalFee !== null && sf?.customTotalFee !== undefined
              ? Math.max(0, Number(sf.customTotalFee))
              : Math.max(0, Number(cf?.totalFee ?? monthlyRate * 12));
          const discount = Math.max(0, Number(sf?.discount ?? 0));
          const netAnnual = Math.max(0, baseTotal - discount);

          if (netAnnual > 0) {
            rawEvents.push({
              date: stu.admissionDate || `${session.slice(0, 4)}-04-01`,
              sortOrder: 1,
              type: 'BILL',
              particulars: `Session Fee (${session})${discount > 0 ? ` · Disc ₹${Math.round(discount)}` : ''}`,
              modeOrRef: sf?.customTotalFee ? 'Custom Plan' : 'Class Plan',
              debit: netAnnual,
              credit: 0,
              note: sf?.note || '',
            });
          }

          for (const p of sf?.payments || []) {
            rawEvents.push({
              date: p.date || todayIsoDate(),
              sortOrder: 2,
              type: 'JAMA',
              particulars: `Jama · ${p.monthLabel || 'Tuition Fee'}`,
              modeOrRef: `${p.mode}${p.reference ? ` / ${p.reference}` : ''}`,
              debit: 0,
              credit: Math.max(0, Number(p.amount ?? 0)),
              note: `${p.receiptNo}${p.note ? ` · ${p.note}` : ''}`,
            });
          }
        }

        rawEvents.sort((a, b) => {
          const d = a.date.localeCompare(b.date);
          if (d !== 0) return d;
          return a.sortOrder - b.sortOrder;
        });

        let running = 0;
        let totalBilled = 0;
        let totalPaid = 0;
        const entries: StudentKhataStatementRow[] = rawEvents.map((ev) => {
          totalBilled += ev.debit;
          totalPaid += ev.credit;
          running += ev.debit - ev.credit;
          return {
            date: ev.date,
            type: ev.type,
            particulars: ev.particulars,
            modeOrRef: ev.modeOrRef,
            debit: ev.debit,
            credit: ev.credit,
            runningBalance: Math.round(running),
            note: ev.note,
          };
        });

        const netBalance = Math.round(totalBilled - totalPaid);
        const balanceDue = netBalance > 0 ? netBalance : 0;
        const advanceCredit = netBalance < 0 ? Math.abs(netBalance) : 0;
        const statusLabel: 'Baki' | 'Advance' | 'Clear' =
          balanceDue > 0 ? 'Baki' : advanceCredit > 0 ? 'Advance' : 'Clear';
        const lastEv = entries[entries.length - 1];

        return {
          student: stu,
          className: cls,
          monthlyRate,
          effectiveAdmissionDate,
          completedMonthsCount: feeProgress.completedMonthsCount,
          runningMonthNumber: feeProgress.runningMonthNumber,
          totalFeeSinceAdmission: Math.round(feeProgress.totalFeeSinceAdmission),
          totalBilled: Math.round(totalBilled),
          totalPaid: Math.round(totalPaid),
          netBalance,
          balanceDue,
          advanceCredit,
          statusLabel,
          entries,
          lastEntryDate: lastEv?.date || '',
          lastEntryLabel: lastEv?.particulars || 'No entries yet',
          unpaidBills,
        };
      })
      .sort(
        (a, b) =>
          a.className.localeCompare(b.className, undefined, { numeric: true }) ||
          (a.student.rollNo || '').localeCompare(b.student.rollNo || '', undefined, { numeric: true }) ||
          a.student.name.localeCompare(b.student.name)
      );
  }, [students, classFees, studentFees, schoolFees, mode, session, admScheduleMap]);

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
    return ledgers.filter((l) => {
      if (classFilter !== 'ALL' && l.className !== classFilter) return false;
      if (statusFilter === 'DUE' && l.balanceDue <= 0) return false;
      if (statusFilter === 'ADVANCE' && l.advanceCredit <= 0) return false;
      if (statusFilter === 'CLEAR' && l.netBalance !== 0) return false;
      if (!q) return true;
      return `${l.student.name} ${l.className} ${l.student.fatherName || ''} ${l.student.phone || ''} ${l.student.rollNo || ''} ${l.student.admissionNo || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [ledgers, classFilter, statusFilter, search]);

  const groupedLedgers = useMemo(() => {
    const m = new Map<string, StudentKhataLedger[]>();
    for (const l of filteredLedgers) {
      const arr = m.get(l.className) ?? [];
      arr.push(l);
      m.set(l.className, arr);
    }
    return Array.from(m.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [filteredLedgers]);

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
    setVerifiedCheck(false);

    if (mode === 'school-portal' && ledger.unpaidBills.length > 0) {
      const first = ledger.unpaidBills[0];
      setJamaTargetType('bill');
      setJamaBillKind(first.kind);
      setJamaBillId(first.id);
      setJamaAmount(String(first.remaining));
      setJamaBillTotal(String(first.remaining));
    } else {
      setJamaTargetType('new');
      setJamaBillId('');
      const defAmt = ledger.monthlyRate > 0 ? ledger.monthlyRate : ledger.balanceDue;
      setJamaAmount(defAmt > 0 ? String(defAmt) : '');
      setJamaBillTotal(defAmt > 0 ? String(defAmt) : '');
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
      if (mode === 'school-portal') {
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
          await onDataUpdated();
          notify('success', `₹${amt.toLocaleString('en-IN')} Jama saved for ${jamaLedger.student.name}.`);
          onOpenSchoolReceipt?.(res.payment);
        } else {
          const dueBefore = Math.max(amt, Math.round(Number(jamaBillTotal) || 0));
          const finalLabel =
            jamaLabel.trim() ||
            (selectedMonths.length > 0 ? selectedMonths.join(', ') : 'Monthly / Advance Fee');
          const res = await recordSchoolFeeAdvancePaymentApi({
            studentId: jamaLedger.student.id,
            amount: amt,
            billTotalDue: isAdvanceFull ? amt : dueBefore,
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
          await onDataUpdated();
          notify(
            'success',
            `${isAdvanceFull ? 'Advance/Full' : 'Month-wise'} Jama ₹${amt.toLocaleString('en-IN')} (${finalLabel}) saved for ${jamaLedger.student.name}.`
          );
          onOpenSchoolReceipt?.(res.payment);
        }
      } else {
        const finalLabel =
          (jamaLabel.trim() || selectedMonths.join(', ') || 'Monthly Fee') +
          (isAdvanceFull && !/advance|full/i.test(jamaLabel) ? ' (Advance / Full)' : '');
        await recordStudentFeePaymentApi({
          studentId: jamaLedger.student.id,
          amount: amt,
          date: jamaDate,
          monthLabel: finalLabel,
          mode: jamaMode,
          reference: jamaRef.trim(),
          note:
            jamaNote.trim() ||
            (isAdvanceFull ? 'Pahle hi pura / Advance fee jama.' : ''),
          verified: true,
        });
        await onDataUpdated();
        notify(
          'success',
          `₹${amt.toLocaleString('en-IN')} Jama (${finalLabel}) saved for ${jamaLedger.student.name}.`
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

  const buildKhataWhatsApp = (l: StudentKhataLedger) => {
    if (!l.student.phone) return '';
    const parent = l.student.fatherName || 'Parent';
    const balLine =
      l.balanceDue > 0
        ? `Baki (Pending Due): ${fmtInr(l.balanceDue)}`
        : l.advanceCredit > 0
          ? `Advance Credit Jama: ${fmtInr(l.advanceCredit)}`
          : 'Hisab Clear (₹0 Baki)';
    const monthsInfo =
      l.completedMonthsCount > 0 && l.monthlyRate > 0
        ? `\nAdmission se ab tak: ${l.completedMonthsCount} month${l.completedMonthsCount === 1 ? '' : 's'} × ${fmtInr(l.monthlyRate)} = ${fmtInr(l.totalFeeSinceAdmission)}`
        : '';
    const msg = `Namaste ${parent}, ${l.student.name} (${l.className}) ka School Fee Khatabook update:${monthsInfo}\nKul Fee Bill: ${fmtInr(l.totalBilled)}\nKul Jama: ${fmtInr(l.totalPaid)}\n${balLine}.\nDhanyawad - ${schoolName}`;
    return buildWhatsAppUrl(l.student.phone, msg);
  };

  // Live preview inside Jama Modal
  const previewPayAmt = Math.max(0, Math.round(Number(jamaAmount) || 0));
  const previewBaseDue = (() => {
    if (!jamaLedger) return 0;
    if (mode === 'school-portal' && jamaTargetType === 'bill') {
      const b = jamaLedger.unpaidBills.find((u) => u.id === jamaBillId);
      return b ? b.remaining : 0;
    }
    const raw = Math.round(Number(jamaBillTotal) || 0);
    return raw > 0 ? raw : jamaLedger.balanceDue;
  })();
  const previewRemaining = Math.max(0, previewBaseDue - previewPayAmt);
  const previewAdvance = previewPayAmt > previewBaseDue ? previewPayAmt - previewBaseDue : 0;

  return (
    <div className="space-y-4">
      {/* KhataBook Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black tracking-tight">
                School Fee Khatabook
              </h2>
              <p className="text-[11px] text-blue-100/90">
                Real KhataBook passbook — har student ka Kul Bill (You Gave), Kul Jama (You Got), Baki &amp; Advance class-wise ek jagah.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportSummaryExcel}
            disabled={filteredLedgers.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-50 shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {classFilter === 'ALL' ? 'Class-Wise Khata Excel' : `Excel (${classFilter})`}
          </button>
        </div>

        {/* 4 Live Khata Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-rose-500/20 border border-rose-300/35 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-100 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              Lena Hai (Total Baki)
            </div>
            <div className="text-xl font-black tabular-nums text-white mt-0.5">
              {fmtInr(summaryStats.totalDue)}
            </div>
            <div className="text-[10px] text-rose-100/80">{summaryStats.dueCount} students due</div>
          </div>

          <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/35 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100 flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Kul Jama (Received)
            </div>
            <div className="text-xl font-black tabular-nums text-emerald-200 mt-0.5">
              {fmtInr(summaryStats.totalPaid)}
            </div>
            <div className="text-[10px] text-emerald-100/80">Verified payments</div>
          </div>

          <div className="rounded-xl bg-sky-500/20 border border-sky-300/35 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-100 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Advance Jama
            </div>
            <div className="text-xl font-black tabular-nums text-sky-100 mt-0.5">
              {fmtInr(summaryStats.totalAdvance)}
            </div>
            <div className="text-[10px] text-sky-100/80">{summaryStats.advanceCount} advance paid</div>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
              Ab Tak Fee (Adm Se)
            </div>
            <div className="text-xl font-black tabular-nums text-[#e5a91f] mt-0.5">
              {fmtInr(summaryStats.totalFeeSinceAdmission)}
            </div>
            <div className="text-[10px] text-blue-100/80">
              {summaryStats.totalMonthsSum} mo · Billed: {fmtInr(summaryStats.totalBilled)}
            </div>
          </div>
        </div>
      </div>

      {localMsg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between text-xs font-bold ${
            localMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {localMsg.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
            {localMsg.text}
          </span>
          <button type="button" onClick={() => setLocalMsg(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search + Status + Class-Wise Quick Pills */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, father, phone, roll no, adm no..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0b245b]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `All (${summaryStats.studentCount})` },
                { id: 'DUE', label: `Baki / Due (${summaryStats.dueCount})` },
                { id: 'ADVANCE', label: `Advance (${summaryStats.advanceCount})` },
                { id: 'CLEAR', label: 'Clear (₹0)' },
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
        </div>

        {/* Class-Wise Filter Pills */}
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
              All Classes ({ledgers.length})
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

      {/* Class-Wise Student Khatabook List */}
      {groupedLedgers.length === 0 ? (
        <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
          No students match this search/filter.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedLedgers.map(([clsName, clsItems]) => {
            const clsDue = clsItems.reduce((s, r) => s + r.balanceDue, 0);
            const clsPaid = clsItems.reduce((s, r) => s + r.totalPaid, 0);
            const clsAccrued = clsItems.reduce((s, r) => s + r.totalFeeSinceAdmission, 0);
            return (
              <div
                key={clsName}
                className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-gradient-to-r from-[#0b245b] to-[#173982] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-black flex items-center gap-2">
                    <span>Class: {clsName}</span>
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-[#fff1b8]">
                      {clsItems.length} students
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold tabular-nums">
                    <span className="text-[#fff1b8]">Ab Tak: {fmtInr(clsAccrued)}</span>
                    <span className="text-emerald-200">Jama: {fmtInr(clsPaid)}</span>
                    <span className={clsDue > 0 ? 'text-rose-200' : 'text-emerald-200'}>
                      Baki: {fmtInr(clsDue)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {clsItems.map((l) => {
                    const waUrl = buildKhataWhatsApp(l);
                    return (
                      <div
                        key={l.student.id}
                        className="p-3 sm:px-4 hover:bg-slate-50/90 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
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
                          <div className="min-w-0">
                            <div className="font-black text-sm text-[#0b245b] truncate hover:underline">
                              {l.student.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              Roll {l.student.rollNo || '—'} · {l.student.fatherName || 'Father'}
                              {l.student.phone ? ` · ${l.student.phone}` : ''}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              {l.effectiveAdmissionDate ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-extrabold text-[#0b245b]">
                                  {formatMonthsBadgeLabel(
                                    l.completedMonthsCount,
                                    Boolean(l.effectiveAdmissionDate),
                                    l.runningMonthNumber
                                  )}
                                  {l.monthlyRate > 0 && l.completedMonthsCount > 0
                                    ? ` · Ab Tak ${fmtInr(l.totalFeeSinceAdmission)}`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-amber-700">
                                  Adm date set nahi hai
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 truncate">
                                Last: {l.lastEntryLabel}
                                {l.lastEntryDate ? ` (${fmtDateShortOrDash(l.lastEntryDate)})` : ''}
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center justify-between sm:justify-end gap-2.5 pl-13 sm:pl-0">
                          <div className="text-left sm:text-right">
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

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openQuickJama(l)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Jama
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedStudentId(l.student.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#0b245b] bg-white text-[#0b245b] text-[11px] font-bold cursor-pointer"
                            >
                              Khata
                            </button>
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Send Khata reminder on WhatsApp"
                                className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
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
        <div className="fixed inset-0 z-50 bg-[#071940]/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[94dvh] flex flex-col">
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
                  Student Khata Statement
                </div>
                <h3 className="text-base sm:text-lg font-black truncate">
                  {selectedLedger.student.name}
                </h3>
                <p className="text-[11px] text-blue-100 truncate">
                  Class {selectedLedger.className} · Father: {selectedLedger.student.fatherName || '—'}
                  {selectedLedger.student.phone ? ` · ${selectedLedger.student.phone}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Admission-to-Date Summary Strip */}
            {selectedLedger.effectiveAdmissionDate && (
              <div className="px-3 sm:px-4 py-2 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="text-[#0b245b] font-bold">
                  Adm: <strong>{fmtDateShortOrDash(selectedLedger.effectiveAdmissionDate)}</strong> ·{' '}
                  <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 font-black">
                    {formatMonthsBadgeLabel(
                      selectedLedger.completedMonthsCount,
                      true,
                      selectedLedger.runningMonthNumber
                    )}
                  </span>
                </div>
                <div className="font-black text-[#0b245b] tabular-nums">
                  Ab Tak Total Fee: {selectedLedger.completedMonthsCount} × {fmtInr(selectedLedger.monthlyRate)} ={' '}
                  <span className="text-blue-800">{fmtInr(selectedLedger.totalFeeSinceAdmission)}</span>
                </div>
              </div>
            )}

            {/* Balance Strip */}
            <div className="grid grid-cols-3 gap-2 p-3 sm:p-4 bg-slate-50 border-b border-slate-200 shrink-0 text-center">
              <div className="rounded-xl bg-white border border-slate-200 py-2 px-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">Kul Bill (You Gave)</div>
                <div className="text-sm sm:text-base font-black text-rose-700 tabular-nums">
                  {fmtInr(selectedLedger.totalBilled)}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 py-2 px-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">Kul Jama (You Got)</div>
                <div className="text-sm sm:text-base font-black text-emerald-700 tabular-nums">
                  {fmtInr(selectedLedger.totalPaid)}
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

            {/* Passbook Table */}
            <div className="flex-1 overflow-y-auto">
              {selectedLedger.entries.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  Abhi is student ke KhataBook me koi bill ya jama entry nahi hai. Niche{' '}
                  <strong>+ YOU GOT (JAMA)</strong> dabakar pahli entry jodein.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 sticky top-0 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Date &amp; Details</th>
                      <th className="py-2 px-2 text-right text-rose-700">Bill (You Gave)</th>
                      <th className="py-2 px-2 text-right text-emerald-700">Jama (You Got)</th>
                      <th className="py-2 px-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedLedger.entries.map((row, idx) => (
                      <tr key={idx} className={row.type === 'JAMA' ? 'bg-emerald-50/40' : 'bg-white'}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{row.particulars}</div>
                          <div className="text-[10px] text-slate-500">
                            {fmtDateShortOrDash(row.date)} · {row.modeOrRef}
                          </div>
                          {row.note && (
                            <div className="text-[10px] text-slate-600 italic mt-0.5">{row.note}</div>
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
                            <span className="text-rose-600">{fmtInr(row.runningBalance)} Baki</span>
                          ) : row.runningBalance < 0 ? (
                            <span className="text-emerald-700">
                              {fmtInr(Math.abs(row.runningBalance))} Adv
                            </span>
                          ) : (
                            <span className="text-slate-500">₹0 Clear</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Sticky Footer Bar (Real KhataBook Style) */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportSingleKhata(selectedLedger)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Excel
                </button>
                {selectedLedger.student.phone && (
                  <>
                    <a
                      href={`tel:${selectedLedger.student.phone}`}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0b245b]"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </a>
                    <a
                      href={buildKhataWhatsApp(selectedLedger)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => openQuickJama(selectedLedger)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                YOU GOT (JAMA) ₹
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QUICK JAMA / ADVANCE / FULL PAYMENT MODAL                         */}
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
              {/* Target selector in School Portal if unpaid bills exist */}
              {mode === 'school-portal' && jamaLedger.unpaidBills.length > 0 && (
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
                        setJamaBillTotal(String(jamaLedger.monthlyRate));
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

              {mode === 'school-portal' && jamaTargetType === 'bill' ? (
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

              {jamaTargetType === 'new' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Kul Fee / Expected (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={jamaBillTotal}
                      onChange={(e) => setJamaBillTotal(e.target.value)}
                      placeholder="Auto from monthly rate"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold"
                    />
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
                </div>
              )}

              {jamaTargetType === 'bill' && (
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
              )}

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

              {/* Live Remaining / Advance Calculation Strip */}
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 grid grid-cols-3 gap-2 text-center">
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

              <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 cursor-pointer text-[11px] font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={verifiedCheck}
                  onChange={(e) => setVerifiedCheck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                />
                <span>
                  Main confirm karta hu ki <strong>{fmtInr(previewPayAmt)}</strong> ({jamaMode}) sahi se prapt / verify ho chuka hai.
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
                {savingJama ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {savingJama ? 'Saving...' : 'Save Jama Entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

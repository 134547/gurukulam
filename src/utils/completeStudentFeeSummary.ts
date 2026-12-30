import type {
  ClassFeeConfig,
  FeePaymentEntry,
  StudentFeeRecord,
  StudentRecord,
} from '../types/school.ts';
import { normalizeClassName, parseDateLikeToIso } from '../types/school.ts';
import type { HostelModuleData } from '../types/erp.ts';
import {
  buildStudentHostelSummary,
  type HostelMonthlyInstallment,
  type HostelPaymentTransaction,
  type StudentHostelSummary,
} from '../types/hostelFee.ts';
import type {
  SchoolExternalFeeBill,
  SchoolFeeModuleData,
  SchoolFeePaymentRecord,
  SchoolMonthlyBill,
} from '../types/schoolFee.ts';
import { calculateAdmissionFeeProgress } from './admissionFeeCalc.ts';

export type FeeCategory = 'School' | 'Hostel';

export type FeeHistoryEntryType =
  | 'Monthly Fee'
  | 'External Fee'
  | 'Hostel Monthly'
  | 'Payment'
  | 'Discount / Concession'
  | 'Adjustment'
  | 'Reversed / Void';

export type FeeHistoryFilter =
  | 'all'
  | 'current-session'
  | 'previous-sessions'
  | 'school'
  | 'hostel'
  | 'payments'
  | 'outstanding';

export interface CompleteFeeHistoryItem {
  id: string;
  date: string; // YYYY-MM-DD
  sortOrder: number;
  category: FeeCategory;
  entryType: FeeHistoryEntryType;
  session: string; // normalized e.g. '2026-27'
  isCurrentSession: boolean;
  title: string;
  periodLabel: string;
  reference: string;
  debit: number; // fee generated / charge
  credit: number; // payment / discount / concession
  paidAmount?: number;
  remainingAmount?: number;
  status: string; // 'Paid' | 'Partially Paid' | 'Pending' | 'Overdue' | 'Confirmed' | 'Void' | 'Discount' etc.
  isOutstanding: boolean;
  collectedBy?: string;
  method?: string;
  notes?: string;
  paymentId?: string;
}

export interface CompletePaymentTransaction {
  id: string;
  category: FeeCategory;
  receiptSource: 'school-v2' | 'school-legacy' | 'hostel';
  receiptNo: string;
  date: string; // YYYY-MM-DD
  recordedAt: string;
  amount: number;
  session: string;
  isCurrentSession: boolean;
  periodLabel: string;
  method: string;
  reference: string;
  collectedBy: string;
  status: 'Confirmed' | 'Void';
  notes: string;
  remainingBalanceAfter?: number;
  billNo?: string;
  voidReason?: string;
  schoolV2Payment?: SchoolFeePaymentRecord;
  legacyPayment?: FeePaymentEntry;
  hostelPayment?: HostelPaymentTransaction;
}

export interface UnpaidSchoolBillItem {
  kind: 'monthly' | 'external';
  id: string;
  billNo: string;
  label: string;
  session: string;
  date: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
}

export interface CompleteStudentFeeSummary {
  studentId: string;
  studentName: string;
  className: string;
  rollNo: string;
  admissionNo: string;
  fatherName: string;
  phone: string;
  asOfIso: string;
  currentSession: string;
  effectiveAdmissionDate: string;
  admissionDateSource: 'explicit' | 'student_record' | 'hostel_profile' | 'created_at' | 'missing';
  monthlyRate: number;
  isCustomMonthlyRate: boolean;
  completedMonthsCount: number;
  runningMonthNumber: number;
  dataAvailable: boolean;
  dataSourceNote: string;

  // School Fee Summary
  school: {
    hasRecords: boolean;
    usingLegacyPlan: boolean;
    monthlyRate: number;
    completedMonthsCount: number;
    accruedMonthlyFromAdmission: number;
    billedMonthlyTotal: number;
    externalFeesTotal: number;
    discountTotal: number;
    totalFees: number;
    totalPaid: number;
    remainingBalance: number;
    advanceCredit: number;
    unbilledMonthsCount: number;
    unbilledAmount: number;
    status: 'Paid' | 'Partial Paid' | 'Pending';
    unpaidBills: UnpaidSchoolBillItem[];
    monthlyBills: SchoolMonthlyBill[];
    externalBills: SchoolExternalFeeBill[];
  };

  // Hostel Fee Summary
  hostel: {
    hasRecords: boolean;
    isActiveBoarder: boolean;
    roomNo: string;
    admittedOn: string;
    monthlyRate: number;
    totalFees: number;
    totalPaid: number;
    remainingBalance: number;
    advanceCredit: number;
    overdueAmount: number;
    maxOverdueDays: number;
    nextFeeDate: string;
    status: 'Paid' | 'Partial Paid' | 'Pending' | 'Not Enrolled';
    unpaidInstallments: HostelMonthlyInstallment[];
    summary: StudentHostelSummary | null;
  };

  // Combined Grand Total (School + Hostel, zero double-counting)
  grandTotal: {
    totalFees: number;
    totalPaid: number;
    remainingBalance: number;
    advanceCredit: number;
    status: 'Paid' | 'Partial Paid' | 'Pending';
  };

  sessions: string[];
  history: CompleteFeeHistoryItem[];
  payments: CompletePaymentTransaction[];
}

function roundMoney2(val: number): number {
  const safe = Number(val);
  if (!Number.isFinite(safe)) return 0;
  return Math.round(safe * 100) / 100;
}

export function normalizeSessionKey(raw?: string | null): string {
  const s = String(raw || '')
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, '');
  if (!s) return '';
  const fullMatch = /^(\d{4})-(\d{4})$/.exec(s);
  if (fullMatch) {
    return `${fullMatch[1]}-${fullMatch[2].slice(-2)}`;
  }
  const shortMatch = /^(\d{4})-(\d{2})$/.exec(s);
  if (shortMatch) {
    return `${shortMatch[1]}-${shortMatch[2]}`;
  }
  return s;
}

/**
 * Indian academic session: April -> March.
 * e.g. '2026-08-25' -> '2026-27', '2026-02-15' -> '2025-26'
 */
export function deriveAcademicSessionFromIso(isoDate?: string | null): string {
  const clean = String(isoDate || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return '';
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

function normalizeClassKey(raw?: string): string {
  return normalizeClassName(String(raw || ''));
}

function dedupePaymentKey(receiptNo: string, date: string, amount: number): string {
  const cleanR = String(receiptNo || '').trim().toUpperCase();
  if (cleanR) return `R:${cleanR}`;
  return `D:${String(date || '').slice(0, 10)}|A:${Math.round(Number(amount || 0) * 100)}`;
}

/**
 * Single authoritative source of truth for a student's complete School + Hostel
 * fee summary, all-time history, and payment transactions.
 * Reuses `calculateAdmissionFeeProgress` and `buildStudentHostelSummary`.
 */
export function buildCompleteStudentFeeSummary(params: {
  student: StudentRecord;
  admissionDateOverride?: string;
  asOfIso: string;
  currentSession: string;
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  schoolFees?: SchoolFeeModuleData;
  hostel?: HostelModuleData;
}): CompleteStudentFeeSummary {
  const {
    student,
    admissionDateOverride,
    asOfIso,
    currentSession: rawCurrentSession,
    classFees,
    studentFees,
    schoolFees,
    hostel,
  } = params;

  const currentSession =
    normalizeSessionKey(rawCurrentSession) ||
    normalizeSessionKey(schoolFees?.settings?.defaultSession) ||
    deriveAcademicSessionFromIso(asOfIso) ||
    '2026-27';

  const normClass = normalizeClassKey(student.className);
  const classCfg = classFees.find((c) => normalizeClassKey(c.className) === normClass);
  const legacyPlan = studentFees.find((sf) => sf.studentId === student.id);

  // Authoritative Hostel summary via existing engine
  const hostelSummary: StudentHostelSummary | null = hostel
    ? buildStudentHostelSummary(student.id, hostel, student, asOfIso)
    : null;
  const hostelProfDate =
    hostel?.profiles?.find((p) => p.studentId === student.id)?.admissionDate || '';
  const validIso = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

  let effectiveAdmissionDate = '';
  let admissionDateSource: CompleteStudentFeeSummary['admissionDateSource'] = 'missing';
  if (validIso(admissionDateOverride)) {
    effectiveAdmissionDate = admissionDateOverride!;
    admissionDateSource = 'explicit';
  } else if (validIso(student.admissionDate)) {
    effectiveAdmissionDate = student.admissionDate!;
    admissionDateSource = 'student_record';
  } else if (validIso(hostelProfDate)) {
    effectiveAdmissionDate = hostelProfDate;
    admissionDateSource = 'hostel_profile';
  } else {
    const createdIso = parseDateLikeToIso(student.createdAt as Parameters<typeof parseDateLikeToIso>[0]);
    if (createdIso && validIso(createdIso)) {
      effectiveAdmissionDate = createdIso;
      admissionDateSource = 'created_at';
    }
  }

  // Authoritative monthly rate
  const overrideRate = schoolFees?.settings?.studentMonthlyOverrides?.[student.id];
  const isCustomMonthlyRate =
    overrideRate !== undefined && overrideRate !== null && Number.isFinite(Number(overrideRate));
  const monthlyRate = isCustomMonthlyRate
    ? roundMoney2(Math.max(0, Number(overrideRate)))
    : roundMoney2(Math.max(0, Number(classCfg?.monthlyFee ?? 0)));

  const progress = calculateAdmissionFeeProgress({
    admissionIso: effectiveAdmissionDate,
    asOfIso,
    monthlyRate,
  });

  // --------------------------------------------------------------------------
  // SCHOOL FEE RECORDS (modern `schoolFees` + legacy `studentFees`, zero double-count)
  // --------------------------------------------------------------------------
  const schoolMonthlyBills = (schoolFees?.monthlyBills || []).filter(
    (b) => b.studentId === student.id
  );
  const schoolExternalBills = (schoolFees?.externalBills || []).filter(
    (b) => b.studentId === student.id
  );
  const schoolV2PaymentsAll = (schoolFees?.payments || []).filter(
    (p) => p.studentId === student.id
  );
  const schoolV2Confirmed = schoolV2PaymentsAll.filter((p) => p.status === 'Confirmed');

  const billedMonthlyTotal = roundMoney2(
    schoolMonthlyBills.reduce((s, b) => s + Math.max(0, Number(b.feeDue ?? 0)), 0)
  );
  const externalFeesTotal = roundMoney2(
    schoolExternalBills.reduce((s, b) => s + Math.max(0, Number(b.totalAmount ?? 0)), 0)
  );
  const legacyDiscount = roundMoney2(Math.max(0, Number(legacyPlan?.discount ?? 0)));
  const legacyCustomOrClassTotal = roundMoney2(
    Math.max(
      0,
      legacyPlan?.customTotalFee !== null && legacyPlan?.customTotalFee !== undefined
        ? Number(legacyPlan.customTotalFee)
        : Number(classCfg?.totalFee ?? 0)
    )
  );
  const legacyPayments = Array.isArray(legacyPlan?.payments) ? legacyPlan!.payments : [];
  const legacyAggregatePaid =
    legacyPayments.length === 0 ? roundMoney2(Math.max(0, Number(legacyPlan?.paidAmount ?? 0))) : 0;

  // Deduplicate Confirmed School Payments across v2 & legacy tables
  const seenConfirmedPayKeys = new Set<string>();
  const unifiedPayments: CompletePaymentTransaction[] = [];

  let schoolTotalPaid = 0;
  for (const p of schoolV2PaymentsAll) {
    const sess = normalizeSessionKey(p.session) || deriveAcademicSessionFromIso(p.date) || currentSession;
    const isConfirmed = p.status === 'Confirmed';
    if (isConfirmed) {
      const key = dedupePaymentKey(p.receiptNo, p.date, p.amount);
      seenConfirmedPayKeys.add(key);
      schoolTotalPaid += Math.max(0, Number(p.amount) || 0);
    }
    unifiedPayments.push({
      id: `sv2:${p.id}`,
      category: 'School',
      receiptSource: 'school-v2',
      receiptNo: p.receiptNo || p.id.slice(-8).toUpperCase(),
      date: p.date || '',
      recordedAt: p.createdAt || p.date || '',
      amount: roundMoney2(Math.max(0, Number(p.amount) || 0)),
      session: sess,
      isCurrentSession: sess === currentSession,
      periodLabel: p.monthsLabel || (p.billKind === 'external' ? 'External Fee' : 'Monthly Fee'),
      method: p.method || 'Cash',
      reference: p.reference || '',
      collectedBy: p.recordedBy || 'Admin',
      status: isConfirmed ? 'Confirmed' : 'Void',
      notes: p.notes || '',
      remainingBalanceAfter: p.remainingBalanceAfter,
      billNo: p.billNo || '',
      voidReason: p.voidReason,
      schoolV2Payment: p,
    });
  }

  for (const lp of legacyPayments) {
    const key = dedupePaymentKey(lp.receiptNo || '', lp.date, lp.amount);
    if (seenConfirmedPayKeys.has(key)) continue; // prevent double-counting mirrored receipts
    seenConfirmedPayKeys.add(key);
    schoolTotalPaid += Math.max(0, Number(lp.amount) || 0);
    const sess = deriveAcademicSessionFromIso(lp.date) || currentSession;
    unifiedPayments.push({
      id: `leg:${lp.id}`,
      category: 'School',
      receiptSource: 'school-legacy',
      receiptNo: lp.receiptNo || lp.id.slice(-8).toUpperCase(),
      date: lp.date || '',
      recordedAt: lp.recordedAt || lp.date || '',
      amount: roundMoney2(Math.max(0, Number(lp.amount) || 0)),
      session: sess,
      isCurrentSession: sess === currentSession,
      periodLabel: lp.monthLabel || 'Tuition Fee',
      method: lp.mode || 'Cash',
      reference: lp.reference || '',
      collectedBy: lp.recordedBy || 'Admin',
      status: 'Confirmed',
      notes: lp.note || '',
      remainingBalanceAfter: lp.remainingBalanceAfter,
      legacyPayment: lp,
    });
  }
  if (legacyAggregatePaid > 0 && schoolTotalPaid === 0) {
    schoolTotalPaid = legacyAggregatePaid;
    const fallbackDate = effectiveAdmissionDate || asOfIso;
    const sess = deriveAcademicSessionFromIso(fallbackDate) || currentSession;
    unifiedPayments.push({
      id: `leg-agg:${student.id}`,
      category: 'School',
      receiptSource: 'school-legacy',
      receiptNo: 'OPENING-PAID',
      date: fallbackDate,
      recordedAt: fallbackDate,
      amount: legacyAggregatePaid,
      session: sess,
      isCurrentSession: sess === currentSession,
      periodLabel: 'Previously Recorded Fee Payment',
      method: 'Cash',
      reference: '',
      collectedBy: 'Admin',
      status: 'Confirmed',
      notes: legacyPlan?.note || 'Imported aggregate payment balance',
    });
  }
  schoolTotalPaid = roundMoney2(schoolTotalPaid);

  const accruedMonthlyFromAdmission = roundMoney2(progress.totalFeeSinceAdmission);
  const hasExplicitPositiveLegacyTotal =
    legacyPlan?.customTotalFee !== null &&
    legacyPlan?.customTotalFee !== undefined &&
    Number(legacyPlan.customTotalFee) > 0;
  const usesAdmissionMonthlyBilling =
    Boolean(effectiveAdmissionDate) && monthlyRate > 0 && !hasExplicitPositiveLegacyTotal;
  const hasModernSchoolActivity =
    schoolMonthlyBills.length > 0 ||
    schoolExternalBills.length > 0 ||
    schoolV2Confirmed.length > 0 ||
    accruedMonthlyFromAdmission > 0 ||
    usesAdmissionMonthlyBilling;

  let schoolTotalFees = 0;
  let usingLegacyPlan = false;
  if (hasModernSchoolActivity) {
    const monthlyBase = Math.max(billedMonthlyTotal, accruedMonthlyFromAdmission);
    schoolTotalFees = roundMoney2(Math.max(0, monthlyBase + externalFeesTotal - legacyDiscount));
    // If legacy custom annual plan is set explicitly AND modern accrued/billed is 0, keep legacy
    if (
      billedMonthlyTotal === 0 &&
      schoolExternalBills.length === 0 &&
      accruedMonthlyFromAdmission === 0 &&
      !usesAdmissionMonthlyBilling &&
      legacyCustomOrClassTotal > 0
    ) {
      schoolTotalFees = roundMoney2(Math.max(0, legacyCustomOrClassTotal - legacyDiscount));
      usingLegacyPlan = true;
    }
  } else {
    schoolTotalFees = roundMoney2(Math.max(0, legacyCustomOrClassTotal - legacyDiscount));
    usingLegacyPlan =
      legacyCustomOrClassTotal > 0 ||
      legacyDiscount > 0 ||
      legacyPayments.length > 0 ||
      legacyAggregatePaid > 0;
  }

  const schoolRemaining = roundMoney2(Math.max(0, schoolTotalFees - schoolTotalPaid));
  const schoolAdvance = roundMoney2(Math.max(0, schoolTotalPaid - schoolTotalFees));
  const schoolStatus: 'Paid' | 'Partial Paid' | 'Pending' =
    schoolTotalPaid >= schoolTotalFees && (schoolTotalFees > 0 || schoolTotalPaid > 0)
      ? 'Paid'
      : schoolTotalPaid > 0
        ? 'Partial Paid'
        : 'Pending';

  // Count how many completed admission-date monthly cycles haven't been turned into bills yet
  const unbilledAmount = roundMoney2(Math.max(0, accruedMonthlyFromAdmission - billedMonthlyTotal));
  const unbilledMonthsCount =
    monthlyRate > 0 && unbilledAmount > 0 ? Math.max(1, Math.round(unbilledAmount / monthlyRate)) : 0;

  // Unpaid school bills list (for targeted payment collection)
  const unpaidSchoolBills: UnpaidSchoolBillItem[] = [
    ...schoolMonthlyBills
      .filter((b) => (b.remainingBalance || 0) > 0.01)
      .map((b) => ({
        kind: 'monthly' as const,
        id: b.id,
        billNo: b.billNo,
        label: b.month || b.session,
        session: normalizeSessionKey(b.session) || deriveAcademicSessionFromIso(b.billDate) || currentSession,
        date: b.billDate || '',
        totalAmount: roundMoney2(b.totalAmountDue || b.feeDue || 0),
        paidAmount: roundMoney2(b.amountPaid || 0),
        remainingAmount: roundMoney2(b.remainingBalance || 0),
        status: b.status,
      })),
    ...schoolExternalBills
      .filter((e) => (e.balanceAmount || 0) > 0.01)
      .map((e) => ({
        kind: 'external' as const,
        id: e.id,
        billNo: e.billNo,
        label: e.itemsSummary || 'External Fee',
        session: normalizeSessionKey(e.session) || deriveAcademicSessionFromIso(e.date) || currentSession,
        date: e.date || '',
        totalAmount: roundMoney2(e.totalAmount || 0),
        paidAmount: roundMoney2(e.paidAmount || 0),
        remainingAmount: roundMoney2(e.balanceAmount || 0),
        status: e.status,
      })),
  ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  // --------------------------------------------------------------------------
  // HOSTEL FEE RECORDS (authoritative via buildStudentHostelSummary)
  // --------------------------------------------------------------------------
  const hasHostelRecords = Boolean(
    hostelSummary &&
      (hostelSummary.allAllocations.length > 0 ||
        hostelSummary.installments.length > 0 ||
        hostelSummary.payments.length > 0 ||
        hostelSummary.adjustments.length > 0)
  );
  const hostelTotalFees = hasHostelRecords ? roundMoney2(hostelSummary!.totalGenerated) : 0;
  const hostelTxPaidSum = hasHostelRecords
    ? roundMoney2(hostelSummary!.payments.reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0))
    : 0;
  const hostelTotalPaid = hasHostelRecords
    ? roundMoney2(Math.max(hostelSummary!.totalPaid, hostelTxPaidSum))
    : 0;
  const hostelRemaining = hasHostelRecords
    ? roundMoney2(
        hostelTxPaidSum > hostelSummary!.totalPaid
          ? Math.max(0, hostelTotalFees - hostelTotalPaid)
          : Math.max(0, hostelSummary!.totalPending)
      )
    : 0;
  const hostelAdvance = hasHostelRecords
    ? roundMoney2(Math.max(0, hostelTotalPaid - hostelTotalFees))
    : 0;
  const hostelStatus: CompleteStudentFeeSummary['hostel']['status'] = !hasHostelRecords
    ? 'Not Enrolled'
    : hostelTotalPaid >= hostelTotalFees && (hostelTotalFees > 0 || hostelTotalPaid > 0)
      ? 'Paid'
      : hostelTotalPaid > 0
        ? 'Partial Paid'
        : 'Pending';

  if (hostelSummary) {
    for (const hp of hostelSummary.payments) {
      const sess = deriveAcademicSessionFromIso(hp.paymentDate) || currentSession;
      const allocLabel =
        hp.allocations && hp.allocations.length > 0
          ? hp.allocations.map((a) => a.monthLabel.split('(')[0].trim()).join(', ')
          : 'Hostel Monthly Fee';
      unifiedPayments.push({
        id: `hst:${hp.id}`,
        category: 'Hostel',
        receiptSource: 'hostel',
        receiptNo: hp.receiptNo || hp.id.slice(-8).toUpperCase(),
        date: hp.paymentDate || '',
        recordedAt: hp.createdAt || hp.paymentDate || '',
        amount: roundMoney2(Math.max(0, Number(hp.amount) || 0)),
        session: sess,
        isCurrentSession: sess === currentSession,
        periodLabel: allocLabel,
        method: hp.method || 'Cash',
        reference: hp.transactionRef || '',
        collectedBy: hp.receivedBy || 'Admin',
        status: 'Confirmed',
        notes: hp.notes || '',
        remainingBalanceAfter: hp.remainingBalance,
        billNo: hp.roomNo ? `Room ${hp.roomNo}` : '',
        hostelPayment: hp,
      });
    }
  }

  // Sort all payments newest first
  unifiedPayments.sort((a, b) => {
    const dc = (b.date || '').localeCompare(a.date || '');
    if (dc !== 0) return dc;
    return (b.recordedAt || '').localeCompare(a.recordedAt || '');
  });

  // --------------------------------------------------------------------------
  // COMPLETE ALL-TIME FEE HISTORY (Bills, Cycles, Discounts, Adjustments, Payments)
  // --------------------------------------------------------------------------
  const history: CompleteFeeHistoryItem[] = [];
  const sessionsSet = new Set<string>([currentSession]);

  // 1. School Monthly Bills
  for (const b of schoolMonthlyBills) {
    const sess = normalizeSessionKey(b.session) || deriveAcademicSessionFromIso(b.billDate) || currentSession;
    sessionsSet.add(sess);
    const charge = roundMoney2(Math.max(0, Number(b.feeDue ?? 0)));
    const rem = roundMoney2(Math.max(0, Number(b.remainingBalance ?? 0)));
    // Skip zero-charge credit-holder rows from cluttering bill list (the payment row already shows!)
    if (charge <= 0 && rem <= 0) continue;
    history.push({
      id: `smb:${b.id}`,
      date: b.billDate || '',
      sortOrder: 1,
      category: 'School',
      entryType: 'Monthly Fee',
      session: sess,
      isCurrentSession: sess === currentSession,
      title: `School Monthly Fee — ${b.month || sess}`,
      periodLabel: b.month || sess,
      reference: b.billNo,
      debit: charge,
      credit: 0,
      paidAmount: roundMoney2(b.amountPaid || 0),
      remainingAmount: rem,
      status: b.status,
      isOutstanding: rem > 0.01,
      collectedBy: b.createdBy,
      notes: b.notes || '',
    });
  }

  // 2. Accrued Admission-Date Monthly Cycles not yet converted to real bill rows (feeDue > 0)
  if (unbilledAmount > 0 && progress.completedCycleDates.length > 0) {
    const realChargeBills = schoolMonthlyBills.filter((b) => Number(b.feeDue ?? 0) > 0);
    const MONTH_NAMES_FULL = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    let remainingUnbilledToShow = unbilledAmount;
    progress.completedCycleDates.forEach((cycleDate, idx) => {
      if (remainingUnbilledToShow <= 0.01) return;
      const [cy, cm] = cycleDate.split('-').map(Number);
      const monthYearLabel = `${MONTH_NAMES_FULL[((cm || 1) - 1) % 12]} ${cy}`.toLowerCase();
      const alreadyBilled = realChargeBills.some((b) => {
        if (b.billDate === cycleDate) return true;
        if ((b.month || '').toLowerCase() === monthYearLabel) return true;
        if (Array.isArray(b.months) && b.months.some((m) => m.toLowerCase() === monthYearLabel)) {
          return true;
        }
        return false;
      });
      if (alreadyBilled) return;
      const sess = deriveAcademicSessionFromIso(cycleDate) || currentSession;
      sessionsSet.add(sess);
      const amt = roundMoney2(Math.min(monthlyRate, remainingUnbilledToShow));
      remainingUnbilledToShow = roundMoney2(Math.max(0, remainingUnbilledToShow - amt));
      history.push({
        id: `accrued:${student.id}:${idx + 1}`,
        date: cycleDate,
        sortOrder: 1,
        category: 'School',
        entryType: 'Monthly Fee',
        session: sess,
        isCurrentSession: sess === currentSession,
        title: `Admission-Date Monthly Cycle #${idx + 1} (${MONTH_NAMES_FULL[((cm || 1) - 1) % 12]} ${cy})`,
        periodLabel: `${MONTH_NAMES_FULL[((cm || 1) - 1) % 12]} ${cy}`,
        reference: 'Auto-Calculated',
        debit: amt,
        credit: 0,
        remainingAmount: amt,
        status: 'Unbilled Due',
        isOutstanding: true,
        notes: 'Accrued from student admission date (sync pending)',
      });
    });
  } else if (usingLegacyPlan && legacyCustomOrClassTotal > 0) {
    const sess = deriveAcademicSessionFromIso(effectiveAdmissionDate) || currentSession;
    sessionsSet.add(sess);
    history.push({
      id: `leg-plan:${student.id}`,
      date: effectiveAdmissionDate || `${sess.slice(0, 4)}-04-01`,
      sortOrder: 1,
      category: 'School',
      entryType: 'Monthly Fee',
      session: sess,
      isCurrentSession: sess === currentSession,
      title: legacyPlan?.customTotalFee !== null && legacyPlan?.customTotalFee !== undefined
        ? 'Custom Annual School Fee Plan'
        : 'Class School Fee Plan',
      periodLabel: `Session ${sess}`,
      reference: 'Fee Plan',
      debit: legacyCustomOrClassTotal,
      credit: 0,
      remainingAmount: schoolRemaining,
      status: schoolStatus,
      isOutstanding: schoolRemaining > 0.01,
      notes: legacyPlan?.note || '',
    });
  }

  // 3. School External Bills
  for (const e of schoolExternalBills) {
    const sess = normalizeSessionKey(e.session) || deriveAcademicSessionFromIso(e.date) || currentSession;
    sessionsSet.add(sess);
    const rem = roundMoney2(Math.max(0, Number(e.balanceAmount ?? 0)));
    history.push({
      id: `seb:${e.id}`,
      date: e.date || '',
      sortOrder: 1,
      category: 'School',
      entryType: 'External Fee',
      session: sess,
      isCurrentSession: sess === currentSession,
      title: `External Fee — ${e.itemsSummary || 'Extra Items'}`,
      periodLabel: e.itemsSummary || 'External Fee',
      reference: e.billNo,
      debit: roundMoney2(e.totalAmount || 0),
      credit: 0,
      paidAmount: roundMoney2(e.paidAmount || 0),
      remainingAmount: rem,
      status: e.status,
      isOutstanding: rem > 0.01,
      collectedBy: e.createdBy,
      notes: e.notes || '',
    });
  }

  // 4. School Concession / Discount
  if (legacyDiscount > 0) {
    const sess = currentSession;
    history.push({
      id: `disc:${student.id}`,
      date: effectiveAdmissionDate || asOfIso,
      sortOrder: 2,
      category: 'School',
      entryType: 'Discount / Concession',
      session: sess,
      isCurrentSession: true,
      title: 'School Fee Discount / Concession',
      periodLabel: 'Concession',
      reference: 'Fee Plan',
      debit: 0,
      credit: legacyDiscount,
      status: 'Applied',
      isOutstanding: false,
      notes: legacyPlan?.note || '',
    });
  }

  // 5. Hostel Installments & Adjustments
  if (hostelSummary) {
    for (const inst of hostelSummary.installments) {
      const sess = deriveAcademicSessionFromIso(inst.periodStart) || currentSession;
      sessionsSet.add(sess);
      const pending = roundMoney2(Math.max(0, Number(inst.pendingAmount || 0)));
      history.push({
        id: `hinst:${inst.id}`,
        date: inst.periodStart || inst.dueDate || '',
        sortOrder: 1,
        category: 'Hostel',
        entryType: 'Hostel Monthly',
        session: sess,
        isCurrentSession: sess === currentSession,
        title: `Hostel Fee — ${inst.monthLabel || inst.shortPeriod}`,
        periodLabel: inst.shortPeriod || inst.monthLabel,
        reference: `Cycle #${inst.cycleIndex + 1}`,
        debit: roundMoney2(inst.netAmount || 0),
        credit: 0,
        paidAmount: roundMoney2(inst.paidAmount || 0),
        remainingAmount: pending,
        status: inst.status,
        isOutstanding: pending > 0.01,
        notes:
          inst.discountAmount > 0 || inst.scholarshipAmount > 0 || inst.lateFeeAmount > 0
            ? `Base ₹${inst.baseFee}${inst.discountAmount > 0 ? ` · Disc -₹${inst.discountAmount}` : ''}${inst.scholarshipAmount > 0 ? ` · Schol -₹${inst.scholarshipAmount}` : ''}${inst.lateFeeAmount > 0 ? ` · Late +₹${inst.lateFeeAmount}` : ''}`
            : '',
      });
    }

    for (const adj of hostelSummary.adjustments) {
      const sess = deriveAcademicSessionFromIso(adj.effectiveDate) || currentSession;
      sessionsSet.add(sess);
      const isReduction =
        adj.type === 'Discount' ||
        adj.type === 'Scholarship' ||
        adj.type === 'Late Fee Waiver' ||
        adj.amount < 0;
      const absAmt = roundMoney2(Math.abs(adj.amount));
      history.push({
        id: `hadj:${adj.id}`,
        date: adj.effectiveDate || '',
        sortOrder: 2,
        category: 'Hostel',
        entryType: 'Adjustment',
        session: sess,
        isCurrentSession: sess === currentSession,
        title: `Hostel ${adj.type}`,
        periodLabel: adj.effectiveDate.slice(0, 7),
        reference: adj.type,
        debit: isReduction ? 0 : absAmt,
        credit: isReduction ? absAmt : 0,
        status: 'Adjustment',
        isOutstanding: false,
        collectedBy: adj.createdBy,
        notes: adj.reason || '',
      });
    }
  }

  // 6. All Unified Payments (Confirmed & Voided/Reversed)
  for (const p of unifiedPayments) {
    sessionsSet.add(p.session);
    history.push({
      id: `pay:${p.id}`,
      date: p.date,
      sortOrder: 3,
      category: p.category,
      entryType: p.status === 'Void' ? 'Reversed / Void' : 'Payment',
      session: p.session,
      isCurrentSession: p.isCurrentSession,
      title:
        p.status === 'Void'
          ? `${p.category} Payment Reversed — ${p.periodLabel}`
          : `${p.category} Payment Received — ${p.periodLabel}`,
      periodLabel: p.periodLabel,
      reference: p.receiptNo,
      debit: 0,
      credit: p.status === 'Confirmed' ? p.amount : 0,
      status: p.status,
      isOutstanding: false,
      collectedBy: p.collectedBy,
      method: p.method,
      notes: p.status === 'Void' ? p.voidReason || p.notes || 'Payment reversed/voided' : p.notes,
      paymentId: p.id,
    });
  }

  // Sort history newest first for effortless inspection
  history.sort((a, b) => {
    const dc = (b.date || '').localeCompare(a.date || '');
    if (dc !== 0) return dc;
    return b.sortOrder - a.sortOrder;
  });

  // --------------------------------------------------------------------------
  // COMBINED GRAND TOTAL (School + Hostel, strictly separated, no double count)
  // --------------------------------------------------------------------------
  const grandTotalFees = roundMoney2(schoolTotalFees + hostelTotalFees);
  const grandTotalPaid = roundMoney2(schoolTotalPaid + hostelTotalPaid);
  const grandTotalRemaining = roundMoney2(schoolRemaining + hostelRemaining);
  const grandTotalAdvance = roundMoney2(schoolAdvance + hostelAdvance);
  const grandStatus: 'Paid' | 'Partial Paid' | 'Pending' =
    grandTotalPaid >= grandTotalFees && (grandTotalFees > 0 || grandTotalPaid > 0) && grandTotalRemaining <= 0.01
      ? 'Paid'
      : grandTotalPaid > 0
        ? 'Partial Paid'
        : 'Pending';

  const hasAnyData =
    hasModernSchoolActivity ||
    usingLegacyPlan ||
    hasHostelRecords ||
    unifiedPayments.length > 0;

  let dataSourceNote = '';
  if (!hasAnyData) {
    dataSourceNote = effectiveAdmissionDate
      ? 'Is student ka abhi koi fee bill ya monthly rate set nahi hai. Class fee ya admission date check karein.'
      : 'Is student ki admission date aur fee plan abhi set nahi hai.';
  } else if (unbilledAmount > 0) {
    dataSourceNote = `School fees include ${unbilledMonthsCount} unbilled admission-date cycle(s) (${fmtBasic(unbilledAmount)}) pending bill sync.`;
  }

  return {
    studentId: student.id,
    studentName: student.name,
    className: student.className || normClass,
    rollNo: student.rollNo || '',
    admissionNo: student.admissionNo || '',
    fatherName: student.fatherName || student.motherName || '',
    phone: (student.phone || '').trim(),
    asOfIso,
    currentSession,
    effectiveAdmissionDate,
    admissionDateSource,
    monthlyRate,
    isCustomMonthlyRate,
    completedMonthsCount: progress.completedMonthsCount,
    runningMonthNumber: progress.runningMonthNumber,
    dataAvailable: hasAnyData,
    dataSourceNote,
    school: {
      hasRecords: hasModernSchoolActivity || usingLegacyPlan,
      usingLegacyPlan,
      monthlyRate,
      completedMonthsCount: progress.completedMonthsCount,
      accruedMonthlyFromAdmission,
      billedMonthlyTotal,
      externalFeesTotal,
      discountTotal: legacyDiscount,
      totalFees: schoolTotalFees,
      totalPaid: schoolTotalPaid,
      remainingBalance: schoolRemaining,
      advanceCredit: schoolAdvance,
      unbilledMonthsCount,
      unbilledAmount,
      status: schoolStatus,
      unpaidBills: unpaidSchoolBills,
      monthlyBills: schoolMonthlyBills,
      externalBills: schoolExternalBills,
    },
    hostel: {
      hasRecords: hasHostelRecords,
      isActiveBoarder: Boolean(hostelSummary?.activeAllocation),
      roomNo: hostelSummary?.latestAllocation?.roomNo || '',
      admittedOn: hostelSummary?.latestAllocation?.admittedOn || '',
      monthlyRate: roundMoney2(hostelSummary?.monthlyFee || 0),
      totalFees: hostelTotalFees,
      totalPaid: hostelTotalPaid,
      remainingBalance: hostelRemaining,
      advanceCredit: hostelAdvance,
      overdueAmount: roundMoney2(hostelSummary?.overdueAmount || 0),
      maxOverdueDays: hostelSummary?.maxOverdueDays || 0,
      nextFeeDate: hostelSummary?.nextFeeDate || '—',
      status: hostelStatus,
      unpaidInstallments: (hostelSummary?.installments || []).filter((i) => i.pendingAmount > 0.01),
      summary: hostelSummary,
    },
    grandTotal: {
      totalFees: grandTotalFees,
      totalPaid: grandTotalPaid,
      remainingBalance: grandTotalRemaining,
      advanceCredit: grandTotalAdvance,
      status: grandStatus,
    },
    sessions: Array.from(sessionsSet).sort((a, b) => b.localeCompare(a)),
    history,
    payments: unifiedPayments,
  };
}

function fmtBasic(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function filterFeeHistoryItems(
  items: CompleteFeeHistoryItem[],
  filter: FeeHistoryFilter
): CompleteFeeHistoryItem[] {
  switch (filter) {
    case 'current-session':
      return items.filter((i) => i.isCurrentSession);
    case 'previous-sessions':
      return items.filter((i) => !i.isCurrentSession);
    case 'school':
      return items.filter((i) => i.category === 'School');
    case 'hostel':
      return items.filter((i) => i.category === 'Hostel');
    case 'payments':
      return items.filter((i) => i.entryType === 'Payment' || i.entryType === 'Reversed / Void');
    case 'outstanding':
      return items.filter((i) => i.isOutstanding);
    case 'all':
    default:
      return items;
  }
}

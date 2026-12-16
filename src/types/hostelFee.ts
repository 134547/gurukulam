import type { HostelAllocation, HostelModuleData } from './erp.ts';
import type { StudentRecord } from './school.ts';

// ============================================================================
// ADVANCED HOSTEL FEE MANAGEMENT, DIGITAL KHATA & ADMISSION-DATE BILLING ENGINE
// ============================================================================

export type HostelPaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';

export type HostelInstallmentStatus =
  | 'Paid'
  | 'Partially Paid'
  | 'Unpaid'
  | 'Overdue'
  | 'Upcoming';

export interface HostelStudentDocument {
  id: string;
  title: string;
  category: 'Photograph' | 'Admission Document' | 'Identity Document' | 'Other';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface HostelStudentProfileExtra {
  studentId: string;
  photoDataUrl?: string;
  dob?: string;
  bloodGroup?: string;
  admissionDate?: string;
  studentPhone?: string;
  address?: string;
  state?: string;
  district?: string;
  villageCity?: string;
  guardianName?: string;
  altPhone?: string;
  emergencyPhone?: string;
  parentAddress?: string;
  academicYear?: string;
  documents: HostelStudentDocument[];
  updatedBy?: string;
  updatedAt?: string;
}

export interface HostelFeeRateChange {
  monthlyFee: number;
  effectiveDate: string; // YYYY-MM-DD
  note?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface HostelFeeSettings {
  defaultMonthlyFee: number;
  billingMode: 'admission_date';
  autoGenerateEnabled: boolean;
  gracePeriodDays: number; // default 5
  lateFeeEnabled: boolean;
  lateFeeType: 'fixed' | 'per_day';
  lateFeeAmount: number;
  discountEnabled: boolean;
  maxDiscountPercent: number;
  scholarshipEnabled: boolean;
  allowFeeAdjustments: boolean;
  enabledPaymentMethods: HostelPaymentMethod[];
  receiptPrefix: string;
  receiptNextNumber: number;
  financialYear: string;
  reminderDaysBefore: number;
  stopBillingOnLeave: boolean;
  currencySymbol: string;
  currencyCode: string;
  whatsappTemplate: string;
  whatsappApiEnabled: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_HOSTEL_FEE_SETTINGS: HostelFeeSettings = {
  defaultMonthlyFee: 3000,
  billingMode: 'admission_date',
  autoGenerateEnabled: true,
  gracePeriodDays: 5,
  lateFeeEnabled: false,
  lateFeeType: 'fixed',
  lateFeeAmount: 0,
  discountEnabled: true,
  maxDiscountPercent: 50,
  scholarshipEnabled: true,
  allowFeeAdjustments: true,
  enabledPaymentMethods: ['Cash', 'UPI', 'Bank Transfer', 'Other'],
  receiptPrefix: 'SVN-HST',
  receiptNextNumber: 1001,
  financialYear: '2026-27',
  reminderDaysBefore: 3,
  stopBillingOnLeave: true,
  currencySymbol: '₹',
  currencyCode: 'INR',
  whatsappTemplate:
    'Dear Parent, Hostel fee of ₹{pending_amount} for {student_name} ({fee_month}) is due on {due_date}. Please pay at the earliest. - {school_name}',
  whatsappApiEnabled: false,
};

export interface HostelMonthlyInstallment {
  id: string;
  uniqueKey: string; // `${allocationId}::${cycleIndex}` — prevents duplicates
  allocationId: string;
  studentId: string;
  cycleIndex: number; // 0, 1, 2, ...
  monthLabel: string; // e.g., "January 2026 (15 Jan – 14 Feb)"
  shortPeriod: string; // e.g., "15 Jan – 14 Feb 2026"
  billingMonthKey: string; // YYYY-MM
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD (anniversary date)
  baseFee: number;
  discountAmount: number;
  scholarshipAmount: number;
  lateFeeAmount: number;
  adjustmentAmount: number; // signed net manual adjustment
  netAmount: number; // max(0, baseFee - discount - scholarship + lateFee + adjustment)
  paidAmount: number;
  pendingAmount: number;
  status: HostelInstallmentStatus;
  overdueDays: number;
  generatedAt: string;
  generatedBy: string;
}

export interface HostelPaymentAllocation {
  installmentId: string;
  monthLabel: string;
  amountAllocated: number;
}

export interface HostelPaymentTransaction {
  id: string;
  receiptNo: string;
  studentId: string;
  allocationId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  roomNo: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  method: HostelPaymentMethod;
  transactionRef: string;
  receivedBy: string;
  receivedById: string;
  notes: string;
  allocations: HostelPaymentAllocation[];
  totalFeeSnapshot: number;
  previousOutstanding: number;
  remainingBalance: number;
  createdAt: string;
}

export interface HostelFeeAdjustment {
  id: string;
  studentId: string;
  allocationId: string;
  installmentId?: string;
  type: 'Discount' | 'Scholarship' | 'Late Fee Waiver' | 'Extra Charge' | 'Manual Adjustment';
  amount: number; // positive adds to fee, negative reduces fee
  reason: string;
  effectiveDate: string; // YYYY-MM-DD
  createdBy: string;
  createdAt: string;
}

export interface HostelFeeReminder {
  id: string;
  studentId: string;
  studentName: string;
  phone: string;
  channel:
    | 'WhatsApp Web (Manual)'
    | 'WhatsApp API'
    | 'Auto Monthly SMS'
    | 'Manual SMS'
    | 'In-Person'
    | 'Phone Call';
  deliveryStatus:
    | 'Opened in WhatsApp (Manual Send)'
    | 'Confirmed Sent'
    | 'SMS Sent'
    | 'Queued (Gateway Not Configured)'
    | 'SMS Failed'
    | 'Logged Only';
  pendingAmount: number;
  feeMonth: string;
  dueDate: string;
  message: string;
  sentBy: string;
  sentAt: string;
}

export interface HostelFeeAuditLog {
  id: string;
  action: string;
  studentId?: string;
  studentName?: string;
  details: string;
  actorName: string;
  actorDesignation: string;
  timestamp: string;
}

// ============================================================================
// PURE DATE MATH — ADMISSION-DATE MONTHLY CYCLE (Handles Feb & 29/30/31 Safely)
// ============================================================================

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const FULL_MONTHS = [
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

export function isValidIsoDate(iso?: string): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getDaysInMonthUtc(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

export function formatIsoUtc(year: number, monthIndex0: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
}

/**
 * Adds `monthsToAdd` calendar months anchored to the original admission day.
 * Example:
 *  - addMonthsClamped('2026-01-15', 1) => '2026-02-15'
 *  - addMonthsClamped('2026-01-31', 1) => '2026-02-28' (2028 leap year => '2028-02-29')
 *  - addMonthsClamped('2026-01-31', 2) => '2026-03-31' (no drift!)
 */
export function addMonthsClamped(anchorIso: string, monthsToAdd: number): string {
  if (!isValidIsoDate(anchorIso)) return anchorIso;
  const [origY, origM, origD] = anchorIso.split('-').map(Number);
  const totalMonths = origY * 12 + (origM - 1) + monthsToAdd;
  const targetY = Math.floor(totalMonths / 12);
  const targetM0 = ((totalMonths % 12) + 12) % 12;
  const maxDay = getDaysInMonthUtc(targetY, targetM0);
  const clampedD = Math.min(origD, maxDay);
  return formatIsoUtc(targetY, targetM0, clampedD);
}

export function addDaysIso(iso: string, deltaDays: number): string {
  if (!isValidIsoDate(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatIsoUtc(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return 0;
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((ms2 - ms1) / 86_400_000);
}

export function formatReadableShortDate(iso?: string): string {
  if (!iso || !isValidIsoDate(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${SHORT_MONTHS[m - 1]} ${y}`;
}

export function formatBillingPeriodLabels(periodStart: string, periodEnd: string): {
  monthLabel: string;
  shortPeriod: string;
  billingMonthKey: string;
} {
  const [y1, m1, d1] = periodStart.split('-').map(Number);
  const [y2, m2, d2] = periodEnd.split('-').map(Number);
  const monthName = `${FULL_MONTHS[m1 - 1]} ${y1}`;
  const shortPeriod =
    y1 === y2
      ? `${d1} ${SHORT_MONTHS[m1 - 1]} – ${d2} ${SHORT_MONTHS[m2 - 1]} ${y2}`
      : `${d1} ${SHORT_MONTHS[m1 - 1]} ${y1} – ${d2} ${SHORT_MONTHS[m2 - 1]} ${y2}`;
  return {
    monthLabel: `${monthName} (${d1} ${SHORT_MONTHS[m1 - 1]} – ${d2} ${SHORT_MONTHS[m2 - 1]})`,
    shortPeriod,
    billingMonthKey: `${y1}-${String(m1).padStart(2, '0')}`,
  };
}

export function getCycleDatesForIndex(anchorAdmissionIso: string, cycleIndex: number): {
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  nextCycleStart: string;
} {
  const periodStart = addMonthsClamped(anchorAdmissionIso, cycleIndex);
  const nextCycleStart = addMonthsClamped(anchorAdmissionIso, cycleIndex + 1);
  const periodEnd = addDaysIso(nextCycleStart, -1);
  return {
    periodStart,
    periodEnd,
    dueDate: periodStart,
    nextCycleStart,
  };
}

export function resolveMonthlyFeeForDate(
  allocation: HostelAllocation,
  targetIso: string
): number {
  const history = allocation.feeHistory;
  if (!Array.isArray(history) || history.length === 0) {
    return Math.max(0, Number(allocation.monthlyHostelFee) || 0);
  }
  const sorted = [...history].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  let chosen = sorted[0].monthlyFee;
  for (const entry of sorted) {
    if (entry.effectiveDate <= targetIso) {
      chosen = entry.monthlyFee;
    }
  }
  return Math.max(0, Number(chosen) || 0);
}

// ============================================================================
// AUTOMATIC MONTHLY INSTALLMENT SYNC ENGINE (SERVER + CLIENT DETERMINISTIC)
// ============================================================================

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function syncHostelBillingEngine(
  hostel: HostelModuleData,
  asOfDateIso: string,
  generatedBy = 'Auto Billing Engine'
): {
  installments: HostelMonthlyInstallment[];
  newlyGeneratedCount: number;
  changed: boolean;
} {
  const settings: HostelFeeSettings = {
    ...DEFAULT_HOSTEL_FEE_SETTINGS,
    ...(hostel.feeSettings || {}),
  };

  const existingByKey = new Map<string, HostelMonthlyInstallment>();
  const existingList = Array.isArray(hostel.installments) ? hostel.installments : [];
  for (const inst of existingList) {
    if (inst && inst.uniqueKey) {
      existingByKey.set(inst.uniqueKey, { ...inst });
    }
  }

  let newlyGeneratedCount = 0;
  let changed = false;

  // 1. Generate missing monthly installments for every hostel admission cycle
  if (settings.autoGenerateEnabled) {
    for (const alloc of hostel.allocations) {
      if (!isValidIsoDate(alloc.admittedOn)) continue;
      // Determine upper cutoff date: today for Active, vacatedOn for Left (if stopBillingOnLeave)
      let cutoffIso = asOfDateIso;
      if (alloc.status === 'Vacated' && settings.stopBillingOnLeave) {
        cutoffIso = isValidIsoDate(alloc.vacatedOn) ? alloc.vacatedOn! : alloc.admittedOn;
        if (cutoffIso > asOfDateIso) cutoffIso = asOfDateIso;
      }

      // Cap loop safety at 120 months (10 years) per admission cycle
      for (let cycleIndex = 0; cycleIndex < 120; cycleIndex += 1) {
        const { periodStart, periodEnd, dueDate } = getCycleDatesForIndex(
          alloc.admittedOn,
          cycleIndex
        );
        if (periodStart > cutoffIso) break;

        const uniqueKey = `${alloc.id}::${cycleIndex}`;
        if (!existingByKey.has(uniqueKey)) {
          const baseFee = resolveMonthlyFeeForDate(alloc, periodStart);
          const labels = formatBillingPeriodLabels(periodStart, periodEnd);
          const newInst: HostelMonthlyInstallment = {
            id: `hinst_${alloc.id}_${cycleIndex}`,
            uniqueKey,
            allocationId: alloc.id,
            studentId: alloc.studentId,
            cycleIndex,
            monthLabel: labels.monthLabel,
            shortPeriod: labels.shortPeriod,
            billingMonthKey: labels.billingMonthKey,
            periodStart,
            periodEnd,
            dueDate,
            baseFee,
            discountAmount: 0,
            scholarshipAmount: 0,
            lateFeeAmount: 0,
            adjustmentAmount: 0,
            netAmount: baseFee,
            paidAmount: 0,
            pendingAmount: baseFee,
            status: 'Unpaid',
            overdueDays: 0,
            generatedAt: `${periodStart} (Auto)`,
            generatedBy,
          };
          existingByKey.set(uniqueKey, newInst);
          newlyGeneratedCount += 1;
          changed = true;
        }
      }
    }
  }

  // 2. Collect adjustments per installment
  const adjustments = Array.isArray(hostel.adjustments) ? hostel.adjustments : [];
  const adjByInstallment = new Map<
    string,
    { discount: number; scholarship: number; lateFeeWaiver: number; manual: number }
  >();
  for (const adj of adjustments) {
    if (!adj.installmentId) continue;
    const bucket = adjByInstallment.get(adj.installmentId) || {
      discount: 0,
      scholarship: 0,
      lateFeeWaiver: 0,
      manual: 0,
    };
    if (adj.type === 'Discount') {
      bucket.discount += Math.abs(adj.amount);
    } else if (adj.type === 'Scholarship') {
      bucket.scholarship += Math.abs(adj.amount);
    } else if (adj.type === 'Late Fee Waiver') {
      bucket.lateFeeWaiver += Math.abs(adj.amount);
    } else {
      bucket.manual += adj.amount;
    }
    adjByInstallment.set(adj.installmentId, bucket);
  }

  // 3. Collect payments allocated per installment (plus legacy hostel.fees fallback if no modern transactions exist for that student)
  const payments = Array.isArray(hostel.payments) ? hostel.payments : [];
  const paidByInstallment = new Map<string, number>();
  const studentsWithModernTx = new Set<string>();

  for (const tx of payments) {
    studentsWithModernTx.add(tx.studentId);
    for (const allocEntry of tx.allocations || []) {
      const prev = paidByInstallment.get(allocEntry.installmentId) || 0;
      paidByInstallment.set(allocEntry.installmentId, roundMoney(prev + allocEntry.amountAllocated));
    }
  }

  // Sort all installments chronologically per student for FIFO legacy credit if any
  const allInstallments = Array.from(existingByKey.values()).sort((a, b) => {
    const cmp = a.periodStart.localeCompare(b.periodStart);
    return cmp !== 0 ? cmp : a.cycleIndex - b.cycleIndex;
  });

  // Legacy hostel.fees migration support (only for students who have legacy paidAmount > 0 and zero modern transactions)
  const legacyFees = Array.isArray(hostel.fees) ? hostel.fees : [];
  for (const lf of legacyFees) {
    if (!lf || lf.paidAmount <= 0 || studentsWithModernTx.has(lf.studentId)) continue;
    let remainingLegacy = roundMoney(lf.paidAmount);
    for (const inst of allInstallments) {
      if (inst.studentId !== lf.studentId || remainingLegacy <= 0) continue;
      const take = Math.min(remainingLegacy, inst.baseFee);
      paidByInstallment.set(inst.id, roundMoney((paidByInstallment.get(inst.id) || 0) + take));
      remainingLegacy = roundMoney(remainingLegacy - take);
    }
  }

  // 4. Recompute netAmount, late fees, pendingAmount, overdueDays, and status cleanly
  const graceDays = Math.max(0, Number(settings.gracePeriodDays) || 0);
  const recomputed: HostelMonthlyInstallment[] = allInstallments.map((inst) => {
    const adj = adjByInstallment.get(inst.id) || {
      discount: 0,
      scholarship: 0,
      lateFeeWaiver: 0,
      manual: 0,
    };

    const daysPastDue = diffDaysIso(inst.dueDate, asOfDateIso);
    const overdueDays = Math.max(0, daysPastDue - graceDays);

    const paid = roundMoney(paidByInstallment.get(inst.id) || 0);
    const prelimNet = Math.max(
      0,
      roundMoney(inst.baseFee - adj.discount - adj.scholarship + adj.manual)
    );
    const isAlreadySettled = paid >= prelimNet && prelimNet > 0;

    let lateFee = 0;
    if (settings.lateFeeEnabled && settings.lateFeeAmount > 0 && overdueDays > 0 && !isAlreadySettled) {
      const rawLate =
        settings.lateFeeType === 'per_day'
          ? settings.lateFeeAmount * overdueDays
          : settings.lateFeeAmount;
      lateFee = Math.max(0, roundMoney(rawLate - adj.lateFeeWaiver));
    }

    const netAmount = Math.max(
      0,
      roundMoney(inst.baseFee - adj.discount - adj.scholarship + lateFee + adj.manual)
    );
    const pendingAmount = Math.max(0, roundMoney(netAmount - paid));

    let status: HostelInstallmentStatus = 'Unpaid';
    if (netAmount === 0 || pendingAmount <= 0.009) {
      status = 'Paid';
    } else if (paid > 0 && pendingAmount > 0) {
      // Partial payment — never mark Paid until full amount received; mark Overdue if past grace!
      status = overdueDays > 0 ? 'Overdue' : 'Partially Paid';
    } else if (inst.dueDate > asOfDateIso) {
      status = 'Upcoming';
    } else if (overdueDays > 0) {
      status = 'Overdue';
    } else {
      status = 'Unpaid';
    }

    const next: HostelMonthlyInstallment = {
      ...inst,
      discountAmount: roundMoney(adj.discount),
      scholarshipAmount: roundMoney(adj.scholarship),
      lateFeeAmount: roundMoney(lateFee),
      adjustmentAmount: roundMoney(adj.manual),
      netAmount,
      paidAmount: paid,
      pendingAmount,
      status,
      overdueDays: status === 'Paid' ? 0 : overdueDays,
    };

    if (
      next.netAmount !== inst.netAmount ||
      next.paidAmount !== inst.paidAmount ||
      next.pendingAmount !== inst.pendingAmount ||
      next.status !== inst.status ||
      next.overdueDays !== inst.overdueDays ||
      next.lateFeeAmount !== inst.lateFeeAmount
    ) {
      changed = true;
    }

    return next;
  });

  return {
    installments: recomputed,
    newlyGeneratedCount,
    changed,
  };
}

// ============================================================================
// INDIVIDUAL STUDENT DIGITAL KHATA (LEDGER + RUNNING BALANCE)
// ============================================================================

export interface KhataLedgerRow {
  id: string;
  date: string;
  sortOrder: number; // 0 = Fee Generated, 1 = Adjustment, 2 = Payment
  entryType: 'Fee Generated' | 'Payment' | 'Adjustment';
  description: string;
  monthLabel: string;
  dueDate?: string;
  overdueDays?: number;
  feeGenerated: number;
  amountPaid: number;
  runningBalance: number;
  receiptNo?: string;
  paymentMethod?: HostelPaymentMethod;
  transactionRef?: string;
  paymentId?: string;
  installmentId?: string;
  statusTag?: HostelInstallmentStatus | 'Payment' | 'Adjustment';
}

export interface StudentHostelSummary {
  studentId: string;
  student?: StudentRecord;
  profile?: HostelStudentProfileExtra;
  activeAllocation: HostelAllocation | null;
  latestAllocation: HostelAllocation | null;
  allAllocations: HostelAllocation[];
  installments: HostelMonthlyInstallment[];
  payments: HostelPaymentTransaction[];
  adjustments: HostelFeeAdjustment[];
  reminders: HostelFeeReminder[];
  khataRows: KhataLedgerRow[];
  monthlyFee: number;
  totalGenerated: number;
  totalPaid: number;
  totalPending: number;
  previousPending: number;
  currentCyclePending: number;
  overdueAmount: number;
  maxOverdueDays: number;
  lastPaymentDate: string;
  nextFeeDate: string;
  currentBillingPeriod: string;
  overallStatus: HostelInstallmentStatus;
}

export function buildStudentHostelSummary(
  studentId: string,
  hostel: HostelModuleData,
  student: StudentRecord | undefined,
  asOfDateIso: string,
  filterAllocationId?: string
): StudentHostelSummary {
  const allAllocations = (hostel.allocations || [])
    .filter((a) => a.studentId === studentId)
    .sort((a, b) => b.admittedOn.localeCompare(a.admittedOn));

  const activeAllocation = allAllocations.find((a) => a.status === 'Active') || null;
  const latestAllocation = activeAllocation || allAllocations[0] || null;
  const profile = (hostel.profiles || []).find((p) => p.studentId === studentId);

  const installments = (hostel.installments || [])
    .filter((i) => i.studentId === studentId && (!filterAllocationId || i.allocationId === filterAllocationId))
    .sort((a, b) => {
      const c = a.periodStart.localeCompare(b.periodStart);
      return c !== 0 ? c : a.cycleIndex - b.cycleIndex;
    });

  const payments = (hostel.payments || [])
    .filter((p) => p.studentId === studentId && (!filterAllocationId || p.allocationId === filterAllocationId))
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt));

  const adjustments = (hostel.adjustments || [])
    .filter((a) => a.studentId === studentId && (!filterAllocationId || a.allocationId === filterAllocationId))
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));

  const reminders = (hostel.reminders || [])
    .filter((r) => r.studentId === studentId)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));

  // Build chronological Digital Khata entries with exact running balance
  type RawRow = Omit<KhataLedgerRow, 'runningBalance'>;
  const rawRows: RawRow[] = [];

  for (const inst of installments) {
    rawRows.push({
      id: `fee_${inst.id}`,
      date: inst.periodStart,
      sortOrder: 0,
      entryType: 'Fee Generated',
      description: `Monthly Hostel Fee — ${inst.shortPeriod}`,
      monthLabel: inst.monthLabel,
      dueDate: inst.dueDate,
      overdueDays: inst.overdueDays,
      feeGenerated: inst.baseFee + inst.lateFeeAmount,
      amountPaid: 0,
      installmentId: inst.id,
      statusTag: inst.status,
    });
  }

  for (const adj of adjustments) {
    const isReduction = adj.type === 'Discount' || adj.type === 'Scholarship' || adj.type === 'Late Fee Waiver' || adj.amount < 0;
    const absAmt = Math.abs(adj.amount);
    rawRows.push({
      id: `adj_${adj.id}`,
      date: adj.effectiveDate,
      sortOrder: 1,
      entryType: 'Adjustment',
      description: `${adj.type}: ${adj.reason}`,
      monthLabel: adj.effectiveDate.slice(0, 7),
      feeGenerated: isReduction ? 0 : absAmt,
      amountPaid: isReduction ? absAmt : 0,
      installmentId: adj.installmentId,
      statusTag: 'Adjustment',
    });
  }

  for (const tx of payments) {
    const allocDesc =
      tx.allocations && tx.allocations.length > 0
        ? tx.allocations.map((a) => `${a.monthLabel.split('(')[0].trim()} (₹${a.amountAllocated})`).join(', ')
        : 'Hostel Fee Payment';
    rawRows.push({
      id: `pay_${tx.id}`,
      date: tx.paymentDate,
      sortOrder: 2,
      entryType: 'Payment',
      description: `${tx.remainingBalance > 0 ? 'Partial Payment' : 'Payment Received'} (${tx.method}) — ${allocDesc}`,
      monthLabel: tx.allocations?.[0]?.monthLabel || tx.paymentDate.slice(0, 7),
      feeGenerated: 0,
      amountPaid: tx.amount,
      receiptNo: tx.receiptNo,
      paymentMethod: tx.method,
      transactionRef: tx.transactionRef,
      paymentId: tx.id,
      statusTag: 'Payment',
    });
  }

  rawRows.sort((a, b) => {
    const d = a.date.localeCompare(b.date);
    if (d !== 0) return d;
    return a.sortOrder - b.sortOrder;
  });

  let running = 0;
  const khataRows: KhataLedgerRow[] = rawRows.map((r) => {
    running = roundMoney(running + r.feeGenerated - r.amountPaid);
    return {
      ...r,
      runningBalance: running,
    };
  });

  const totalGenerated = roundMoney(installments.reduce((s, i) => s + i.netAmount, 0));
  const totalPaid = roundMoney(installments.reduce((s, i) => s + i.paidAmount, 0));
  const totalPending = roundMoney(installments.reduce((s, i) => s + i.pendingAmount, 0));

  const latestInst = installments[installments.length - 1] || null;
  const currentCyclePending = latestInst ? latestInst.pendingAmount : 0;
  const previousPending = Math.max(0, roundMoney(totalPending - currentCyclePending));
  const overdueInstallments = installments.filter((i) => i.status === 'Overdue' && i.pendingAmount > 0);
  const overdueAmount = roundMoney(overdueInstallments.reduce((s, i) => s + i.pendingAmount, 0));
  const maxOverdueDays = overdueInstallments.reduce((m, i) => Math.max(m, i.overdueDays), 0);

  const lastPaymentDate = payments[0]?.paymentDate || '';

  // Compute Next Fee Generation Date for active allocation
  let nextFeeDate = '—';
  let currentBillingPeriod = latestInst?.shortPeriod || '—';
  if (activeAllocation && isValidIsoDate(activeAllocation.admittedOn)) {
    const activeInsts = installments.filter((i) => i.allocationId === activeAllocation.id);
    const nextCycleIdx =
      activeInsts.length > 0 ? activeInsts[activeInsts.length - 1].cycleIndex + 1 : 0;
    const nextCycle = getCycleDatesForIndex(activeAllocation.admittedOn, nextCycleIdx);
    nextFeeDate = nextCycle.periodStart;
    if (activeInsts.length > 0) {
      currentBillingPeriod = activeInsts[activeInsts.length - 1].shortPeriod;
    }
  }

  let overallStatus: HostelInstallmentStatus = 'Paid';
  if (installments.length === 0) {
    overallStatus = 'Upcoming';
  } else if (overdueAmount > 0) {
    overallStatus = 'Overdue';
  } else if (totalPending > 0 && totalPaid > 0) {
    overallStatus = 'Partially Paid';
  } else if (totalPending > 0) {
    const anyDueTodayOrPast = installments.some(
      (i) => i.pendingAmount > 0 && i.dueDate <= asOfDateIso
    );
    overallStatus = anyDueTodayOrPast ? 'Unpaid' : 'Upcoming';
  }

  return {
    studentId,
    student,
    profile,
    activeAllocation,
    latestAllocation,
    allAllocations,
    installments,
    payments,
    adjustments,
    reminders,
    khataRows,
    monthlyFee: activeAllocation?.monthlyHostelFee ?? latestAllocation?.monthlyHostelFee ?? 0,
    totalGenerated,
    totalPaid,
    totalPending,
    previousPending,
    currentCyclePending,
    overdueAmount,
    maxOverdueDays,
    lastPaymentDate,
    nextFeeDate,
    currentBillingPeriod,
    overallStatus,
  };
}

export function formatWhatsAppReminderMessage(
  template: string,
  params: {
    studentName: string;
    pendingAmount: number;
    feeMonth: string;
    dueDate: string;
    schoolName: string;
  }
): string {
  return (template || DEFAULT_HOSTEL_FEE_SETTINGS.whatsappTemplate)
    .replace(/\{student_name\}/gi, params.studentName)
    .replace(/\{pending_amount\}/gi, Math.round(params.pendingAmount).toLocaleString('en-IN'))
    .replace(/\{fee_month\}/gi, params.feeMonth)
    .replace(/\{due_date\}/gi, formatReadableShortDate(params.dueDate))
    .replace(/\{school_name\}/gi, params.schoolName);
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

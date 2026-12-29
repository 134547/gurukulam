import type { FeePaymentMode } from './school.ts';

export type SchoolBillStatus = 'Pending' | 'Partially Paid' | 'Paid';
export type SchoolPaymentStatus = 'Confirmed' | 'Void';
export type SchoolFeeBillKind = 'monthly' | 'external';

export const ACADEMIC_MONTHS = [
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
] as const;

export interface SchoolMonthlyBill {
  id: string;
  billNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  session: string;
  month: string; // e.g. 'November' or 'August, September, October'
  months: string[]; // normalized array e.g. ['November']
  billDate: string; // YYYY-MM-DD
  dueDate?: string;
  feeDue: number; // current month(s) fee charge
  previousBalance: number; // carry-forward unpaid balance snapshot
  totalAmountDue: number; // feeDue + previousBalance
  amountPaid: number; // confirmed payments applied to this bill
  remainingBalance: number; // max(0, totalAmountDue - amountPaid)
  status: SchoolBillStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface SchoolExternalFeeItem {
  id: string;
  name: string;
  amount: number;
  quantity?: number;
}

export interface SchoolExternalFeeBill {
  id: string;
  billNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  session: string;
  date: string; // YYYY-MM-DD
  items: SchoolExternalFeeItem[];
  itemsSummary: string; // e.g. 'Books, Belt'
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: SchoolBillStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SchoolFeePaymentRecord {
  id: string;
  receiptNo: string;
  billKind: SchoolFeeBillKind;
  billId: string;
  billNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  session: string;
  monthsLabel: string; // e.g. 'November' or 'School Dress'
  date: string; // YYYY-MM-DD
  amount: number;
  method: FeePaymentMode;
  reference: string;
  notes?: string;
  status: SchoolPaymentStatus;
  recordedBy: string;
  createdAt: string;
  voidedBy?: string;
  voidedAt?: string;
  voidReason?: string;
  rollNo?: string;
  remainingBalanceAfter?: number;
  verifiedPayment?: boolean;
}

export interface StudentFeeReminderConfig {
  enabled: boolean;
  /** Fixed day of every month (1–28) for parent reminder. Omit/null to use admission date cycle. */
  dayOfMonth?: number | null;
}

export interface SchoolFeeModuleSettings {
  defaultSession: string;
  monthlyBillPrefix: string; // e.g. 'SVN-B'
  externalBillPrefix: string; // e.g. 'SVN-X'
  receiptPrefix: string; // e.g. 'SVN-R'
  carryForwardPreviousBalance: boolean;
  externalFeePresets: Array<{ name: string; defaultAmount: number }>;
  /** Per-student monthly fee overrides (studentId -> monthlyFee in INR) */
  studentMonthlyOverrides: Record<string, number>;
  /** Per-student monthly reminder settings (studentId -> { enabled, dayOfMonth? }) */
  studentReminderSettings?: Record<string, StudentFeeReminderConfig>;
  /** Optional default fixed day of month (1–28) for monthly parent reminders across all students */
  globalMonthlyReminderDay?: number | null;
  /** Automatically add each student's monthly fee bill on their admission date anniversary every month */
  autoMonthlyBillingEnabled?: boolean;
  lastAutoBillingRunAt?: string;
  lastAutoBillingSummary?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface SchoolFeeModuleData {
  monthlyBills: SchoolMonthlyBill[];
  externalBills: SchoolExternalFeeBill[];
  payments: SchoolFeePaymentRecord[];
  settings: SchoolFeeModuleSettings;
}

export const DEFAULT_SCHOOL_FEE_SETTINGS: SchoolFeeModuleSettings = {
  defaultSession: '2026–27',
  monthlyBillPrefix: 'SVN-B',
  externalBillPrefix: 'SVN-X',
  receiptPrefix: 'SVN-R',
  carryForwardPreviousBalance: true,
  externalFeePresets: [
    { name: 'School Dress', defaultAmount: 550 },
    { name: 'Books', defaultAmount: 800 },
    { name: 'Stationery', defaultAmount: 250 },
    { name: 'Exam Fee', defaultAmount: 100 },
    { name: 'Belt & Tie', defaultAmount: 150 },
    { name: 'ID Card', defaultAmount: 100 },
    { name: 'Arts Fest', defaultAmount: 100 },
    { name: 'School Diary', defaultAmount: 80 },
  ],
  studentMonthlyOverrides: {},
  studentReminderSettings: {},
  globalMonthlyReminderDay: null,
  autoMonthlyBillingEnabled: true,
};

export function roundFeeMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function computeBillStatus(totalDue: number, paid: number): SchoolBillStatus {
  const safeTotal = Math.max(0, roundFeeMoney(totalDue));
  const safePaid = Math.max(0, roundFeeMoney(paid));
  if (safeTotal <= 0 || safePaid >= safeTotal - 0.005) return 'Paid';
  if (safePaid > 0) return 'Partially Paid';
  return 'Pending';
}

export function generateFeeCode(prefix: string, isoDate?: string): string {
  const cleanPrefix = (prefix || 'SVN').replace(/[^A-Z0-9-]/gi, '').toUpperCase().slice(0, 10) || 'SVN';
  const d = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : new Date().toISOString().slice(0, 10);
  const yy = d.slice(2, 4);
  const mm = d.slice(5, 7);
  const dd = d.slice(8, 10);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${cleanPrefix}-${yy}${mm}${dd}-${rand}`;
}

export function recalcSchoolFeeModule(data: SchoolFeeModuleData): SchoolFeeModuleData {
  const confirmedByBill = new Map<string, number>();
  for (const pay of data.payments) {
    if (pay.status !== 'Confirmed') continue;
    const key = `${pay.billKind}::${pay.billId}`;
    confirmedByBill.set(key, roundFeeMoney((confirmedByBill.get(key) || 0) + Math.max(0, pay.amount)));
  }

  const monthlyBills = data.monthlyBills.map((b) => {
    const paid = confirmedByBill.get(`monthly::${b.id}`) || 0;
    const total = roundFeeMoney(Math.max(0, b.feeDue) + Math.max(0, b.previousBalance));
    const remaining = roundFeeMoney(Math.max(0, total - paid));
    return {
      ...b,
      totalAmountDue: total,
      amountPaid: paid,
      remainingBalance: remaining,
      status: computeBillStatus(total, paid),
    };
  });

  const externalBills = data.externalBills.map((b) => {
    const paid = confirmedByBill.get(`external::${b.id}`) || 0;
    const total = roundFeeMoney(Math.max(0, b.totalAmount));
    const balance = roundFeeMoney(Math.max(0, total - paid));
    return {
      ...b,
      totalAmount: total,
      paidAmount: paid,
      balanceAmount: balance,
      status: computeBillStatus(total, paid),
    };
  });

  return {
    ...data,
    monthlyBills,
    externalBills,
  };
}

import {
  addDaysIso,
  formatReadableShortDate,
  isValidIsoDate,
} from '../types/hostelFee.ts';
import { calculateAdmissionFeeProgress } from '../utils/admissionFeeCalc.ts';
import { buildCompleteStudentFeeSummary } from '../utils/completeStudentFeeSummary.ts';
import {
  getIstTodayIso,
  normalizeClassName,
  parseDateLikeToIso,
} from '../types/school.ts';
import {
  DEFAULT_SCHOOL_FEE_SETTINGS,
  generateFeeCode,
  roundFeeMoney,
  type SchoolFeeModuleData,
  type SchoolMonthlyBill,
} from '../types/schoolFee.ts';
import {
  appendActivityLog,
  getSettings,
  listClassFees,
  listStudentFees,
  listStudents,
  makeSafeId,
  nowLabel,
} from '../db/schoolRepo.ts';
import {
  getSchoolFeeData,
  getStudentAdmissionDateMap,
  mutateSchoolFeeData,
} from '../db/erpRepo.ts';
import { runAutomaticMonthlySms } from './autoSmsEngine.ts';

const MONTH_NAMES = [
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
] as const;

const MAX_CYCLES_LOOKBACK = 36;

export interface AdmissionBillingStudentSchedule {
  studentId: string;
  studentName: string;
  className: string;
  admissionNo: string;
  fatherName: string;
  phone: string;
  admissionDate: string; // YYYY-MM-DD (authoritative)
  admissionDateSource: 'explicit' | 'student_record' | 'created_at' | 'missing';
  billingDayOfMonth: number; // e.g., 25
  monthlyRate: number;
  isCustomMonthlyRate: boolean;
  reminderEnabled: boolean;
  dueCyclesCount: number; // completed cycles not yet billed
  dueCyclesAmount: number;
  dueCycleDates: string[];
  completedMonthsCount: number; // total billing months completed since admission date
  runningMonthNumber: number; // current running month (completed + 1)
  totalFeeSinceAdmission: number; // completedMonthsCount * monthlyRate
  totalPaidAmount: number; // sum of confirmed payments
  calculatedPendingSinceAdmission: number; // max(0, totalFeeSinceAdmission - totalPaidAmount)
  calculatedAdvanceAmount: number; // max(0, totalPaidAmount - totalFeeSinceAdmission)
  lastCompletedCycleDate: string | null;
  nextBillingDate: string | null;
  daysUntilNextBilling: number | null;
  isUpcoming7Days: boolean;
  totalPendingBalance: number;
  lastBilledDate: string | null;
  lastBilledMonthLabel: string | null;
}

export interface AdmissionBillingOverview {
  asOfIso: string;
  autoMonthlyBillingEnabled: boolean;
  lastAutoBillingRunAt: string | null;
  lastAutoBillingSummary: string | null;
  stats: {
    totalActiveStudents: number;
    scheduledStudents: number;
    missingAdmissionDateCount: number;
    dueNowStudentsCount: number;
    dueNowBillsCount: number;
    dueNowAmount: number;
    upcoming7DaysCount: number;
    customRateStudentsCount: number;
    totalMonthsElapsedSum: number;
    totalFeeSinceAdmissionSum: number;
    totalPaidSum: number;
    totalCalculatedPendingSum: number;
  };
  schedules: AdmissionBillingStudentSchedule[];
}

function diffDaysUtcIso(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return 0;
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.floor((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

function formatMonthYearLabel(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  const monthName = MONTH_NAMES[(m - 1) % 12] || 'Month';
  return `${monthName} ${y}`;
}

function resolveAuthoritativeAdmissionDate(
  studentId: string,
  studentAdmissionDate: string | undefined,
  createdAt: unknown,
  admissionDateMap: Record<string, string>
): { iso: string; source: AdmissionBillingStudentSchedule['admissionDateSource'] } {
  const mapped = admissionDateMap[studentId];
  if (mapped && isValidIsoDate(mapped)) {
    return { iso: mapped, source: 'explicit' };
  }
  if (studentAdmissionDate && isValidIsoDate(studentAdmissionDate)) {
    return { iso: studentAdmissionDate, source: 'student_record' };
  }
  const createdIso = parseDateLikeToIso(createdAt as Parameters<typeof parseDateLikeToIso>[0]);
  if (createdIso && isValidIsoDate(createdIso)) {
    return { iso: createdIso, source: 'created_at' };
  }
  return { iso: '', source: 'missing' };
}

function isCycleAlreadyBilled(
  studentBills: SchoolMonthlyBill[],
  cycleDate: string,
  monthYearLabel: string
): boolean {
  const targetLabel = monthYearLabel.toLowerCase();
  return studentBills.some((b) => {
    if (b.billDate === cycleDate) return true;
    if ((b.month || '').toLowerCase() === targetLabel) return true;
    if (Array.isArray(b.months) && b.months.some((m) => m.toLowerCase() === targetLabel)) {
      return true;
    }
    return false;
  });
}

function computeDueAndNextCycles(
  admissionIso: string,
  asOfIso: string,
  studentBills: SchoolMonthlyBill[]
): {
  completedUnbilled: Array<{ cycleIndex: number; cycleDate: string; monthYearLabel: string }>;
  completedMonthsCount: number;
  runningMonthNumber: number;
  lastCompletedCycleDate: string | null;
  nextBillingDate: string | null;
} {
  const progress = calculateAdmissionFeeProgress({
    admissionIso,
    asOfIso,
    monthlyRate: 0,
    maxCycles: 120,
  });

  const completedUnbilled: Array<{ cycleIndex: number; cycleDate: string; monthYearLabel: string }> = [];
  progress.completedCycleDates.forEach((cycleDate, idx) => {
    const monthYearLabel = formatMonthYearLabel(cycleDate);
    if (!isCycleAlreadyBilled(studentBills, cycleDate, monthYearLabel)) {
      completedUnbilled.push({ cycleIndex: idx + 1, cycleDate, monthYearLabel });
    }
  });

  // Safety cap so very old unbilled records don't explode into dozens of bills at once
  const cappedUnbilled =
    completedUnbilled.length > MAX_CYCLES_LOOKBACK
      ? completedUnbilled.slice(-MAX_CYCLES_LOOKBACK)
      : completedUnbilled;

  return {
    completedUnbilled: cappedUnbilled,
    completedMonthsCount: progress.completedMonthsCount,
    runningMonthNumber: progress.runningMonthNumber,
    lastCompletedCycleDate: progress.lastCompletedCycleDate,
    nextBillingDate: progress.nextBillingDate,
  };
}

export async function computeAdmissionBillingOverview(
  asOfIso = getIstTodayIso()
): Promise<AdmissionBillingOverview> {
  const [students, admissionDateMap, classFees, studentFees, schoolFeeData, settings] =
    await Promise.all([
      listStudents(),
      getStudentAdmissionDateMap(),
      listClassFees(),
      listStudentFees(),
      getSchoolFeeData(),
      getSettings(),
    ]);
  const currentSession =
    settings.defaultSession || schoolFeeData.settings.defaultSession || '2026-27';

  const classFeeMap = new Map<string, number>();
  for (const cf of classFees) {
    classFeeMap.set(normalizeClassName(cf.className), Math.max(0, Number(cf.monthlyFee) || 0));
  }

  const next7End = addDaysIso(asOfIso, 7);
  const schedules: AdmissionBillingStudentSchedule[] = [];

  for (const student of students) {
    if (student.status !== 'Active') continue;
    const normClass = normalizeClassName(student.className);
    const { iso: admissionIso, source: admissionDateSource } = resolveAuthoritativeAdmissionDate(
      student.id,
      student.admissionDate,
      student.createdAt,
      admissionDateMap
    );
    const override = schoolFeeData.settings.studentMonthlyOverrides?.[student.id];
    const isCustomMonthlyRate = override !== undefined && Number.isFinite(Number(override));
    const monthlyRate = isCustomMonthlyRate
      ? roundFeeMoney(Math.max(0, Number(override)))
      : roundFeeMoney(classFeeMap.get(normClass) || 0);

    const remCfg = schoolFeeData.settings.studentReminderSettings?.[student.id];
    const reminderEnabled = remCfg ? remCfg.enabled !== false : true;

    const studentMonthlyBills = schoolFeeData.monthlyBills.filter((b) => b.studentId === student.id);
    const studentExternalBills = schoolFeeData.externalBills.filter((b) => b.studentId === student.id);
    const unified = buildCompleteStudentFeeSummary({
      student,
      admissionDateOverride: admissionDateMap[student.id],
      asOfIso,
      currentSession,
      classFees,
      studentFees,
      schoolFees: schoolFeeData,
    });
    const totalPaidAmount = unified.school.totalPaid;
    const totalPendingBalance = roundFeeMoney(
      studentMonthlyBills.reduce((s, b) => s + (b.remainingBalance || 0), 0) +
        studentExternalBills.reduce((s, b) => s + (b.balanceAmount || 0), 0)
    );

    const sortedBills = [...studentMonthlyBills].sort((a, b) =>
      (b.billDate || '').localeCompare(a.billDate || '')
    );
    const lastBill = sortedBills[0] || null;

    if (!admissionIso) {
      schedules.push({
        studentId: student.id,
        studentName: student.name,
        className: normClass,
        admissionNo: student.admissionNo || student.rollNo || '',
        fatherName: student.fatherName || student.motherName || '',
        phone: (student.phone || '').trim(),
        admissionDate: '',
        admissionDateSource: 'missing',
        billingDayOfMonth: 0,
        monthlyRate,
        isCustomMonthlyRate,
        reminderEnabled,
        dueCyclesCount: 0,
        dueCyclesAmount: 0,
        dueCycleDates: [],
        completedMonthsCount: 0,
        runningMonthNumber: 0,
        totalFeeSinceAdmission: 0,
        totalPaidAmount,
        calculatedPendingSinceAdmission: 0,
        calculatedAdvanceAmount: totalPaidAmount,
        lastCompletedCycleDate: null,
        nextBillingDate: null,
        daysUntilNextBilling: null,
        isUpcoming7Days: false,
        totalPendingBalance,
        lastBilledDate: lastBill?.billDate || null,
        lastBilledMonthLabel: lastBill?.month || null,
      });
      continue;
    }

    const billingDayOfMonth = Number(admissionIso.slice(8, 10)) || 1;
    const {
      completedUnbilled,
      completedMonthsCount,
      runningMonthNumber,
      lastCompletedCycleDate,
      nextBillingDate,
    } = computeDueAndNextCycles(admissionIso, asOfIso, studentMonthlyBills);

    const totalFeeSinceAdmission = roundFeeMoney(completedMonthsCount * monthlyRate);
    const calculatedPendingSinceAdmission = unified.school.remainingBalance;
    const calculatedAdvanceAmount = unified.school.advanceCredit;

    const effectiveUnbilled = monthlyRate > 0 ? completedUnbilled : [];
    const dueCyclesCount = effectiveUnbilled.length;
    const dueCyclesAmount = roundFeeMoney(dueCyclesCount * monthlyRate);
    const daysUntilNextBilling = nextBillingDate ? diffDaysUtcIso(asOfIso, nextBillingDate) : null;
    const isUpcoming7Days = Boolean(
      nextBillingDate && nextBillingDate > asOfIso && nextBillingDate <= next7End
    );

    schedules.push({
      studentId: student.id,
      studentName: student.name,
      className: normClass,
      admissionNo: student.admissionNo || student.rollNo || '',
      fatherName: student.fatherName || student.motherName || '',
      phone: (student.phone || '').trim(),
      admissionDate: admissionIso,
      admissionDateSource,
      billingDayOfMonth,
      monthlyRate,
      isCustomMonthlyRate,
      reminderEnabled,
      dueCyclesCount,
      dueCyclesAmount,
      dueCycleDates: effectiveUnbilled.map((c) => c.cycleDate),
      completedMonthsCount,
      runningMonthNumber,
      totalFeeSinceAdmission,
      totalPaidAmount,
      calculatedPendingSinceAdmission,
      calculatedAdvanceAmount,
      lastCompletedCycleDate,
      nextBillingDate,
      daysUntilNextBilling,
      isUpcoming7Days,
      totalPendingBalance,
      lastBilledDate: lastBill?.billDate || null,
      lastBilledMonthLabel: lastBill?.month || null,
    });
  }

  schedules.sort((a, b) => {
    if (a.dueCyclesCount !== b.dueCyclesCount) return b.dueCyclesCount - a.dueCyclesCount;
    if (a.isUpcoming7Days !== b.isUpcoming7Days) return a.isUpcoming7Days ? -1 : 1;
    const da = a.daysUntilNextBilling ?? 9999;
    const db = b.daysUntilNextBilling ?? 9999;
    if (da !== db) return da - db;
    return a.studentName.localeCompare(b.studentName);
  });

  const stats = {
    totalActiveStudents: schedules.length,
    scheduledStudents: schedules.filter((s) => Boolean(s.admissionDate)).length,
    missingAdmissionDateCount: schedules.filter((s) => !s.admissionDate).length,
    dueNowStudentsCount: schedules.filter((s) => s.dueCyclesCount > 0).length,
    dueNowBillsCount: schedules.reduce((sum, s) => sum + s.dueCyclesCount, 0),
    dueNowAmount: roundFeeMoney(schedules.reduce((sum, s) => sum + s.dueCyclesAmount, 0)),
    upcoming7DaysCount: schedules.filter((s) => s.isUpcoming7Days).length,
    customRateStudentsCount: schedules.filter((s) => s.isCustomMonthlyRate).length,
    totalMonthsElapsedSum: schedules.reduce((sum, s) => sum + s.completedMonthsCount, 0),
    totalFeeSinceAdmissionSum: roundFeeMoney(
      schedules.reduce((sum, s) => sum + s.totalFeeSinceAdmission, 0)
    ),
    totalPaidSum: roundFeeMoney(schedules.reduce((sum, s) => sum + s.totalPaidAmount, 0)),
    totalCalculatedPendingSum: roundFeeMoney(
      schedules.reduce((sum, s) => sum + s.calculatedPendingSinceAdmission, 0)
    ),
  };

  return {
    asOfIso,
    autoMonthlyBillingEnabled: schoolFeeData.settings.autoMonthlyBillingEnabled !== false,
    lastAutoBillingRunAt: schoolFeeData.settings.lastAutoBillingRunAt || null,
    lastAutoBillingSummary: schoolFeeData.settings.lastAutoBillingSummary || null,
    stats,
    schedules,
  };
}

let activeBillingRunPromise: Promise<{
  createdCount: number;
  createdBills: SchoolMonthlyBill[];
  skippedDisabled: boolean;
  schoolFees: SchoolFeeModuleData;
  smsSummary?: {
    processedCount: number;
    sentCount: number;
    queuedCount: number;
    failedCount: number;
    skippedCount: number;
  };
}> | null = null;

export async function runAdmissionDateAutoBilling(params?: {
  asOfIso?: string;
  triggerLabel?: string;
  forceRun?: boolean;
  sendSms?: boolean;
}): Promise<{
  createdCount: number;
  createdBills: SchoolMonthlyBill[];
  skippedDisabled: boolean;
  schoolFees: SchoolFeeModuleData;
  smsSummary?: {
    processedCount: number;
    sentCount: number;
    queuedCount: number;
    failedCount: number;
    skippedCount: number;
  };
}> {
  if (activeBillingRunPromise) {
    return activeBillingRunPromise;
  }

  const asOfIso = params?.asOfIso || getIstTodayIso();
  const triggerLabel = params?.triggerLabel || 'Auto Billing Engine';
  const forceRun = Boolean(params?.forceRun);
  const sendSms = params?.sendSms !== false;

  activeBillingRunPromise = (async () => {
    const [students, admissionDateMap, classFees] = await Promise.all([
      listStudents(),
      getStudentAdmissionDateMap(),
      listClassFees(),
    ]);

    const classFeeMap = new Map<string, number>();
    for (const cf of classFees) {
      classFeeMap.set(normalizeClassName(cf.className), Math.max(0, Number(cf.monthlyFee) || 0));
    }

    const result = await mutateSchoolFeeData<{
      createdCount: number;
      createdBills: SchoolMonthlyBill[];
      skippedDisabled: boolean;
      schoolFees: SchoolFeeModuleData;
    }>((cur) => {
      const enabled = cur.settings.autoMonthlyBillingEnabled !== false;
      if (!enabled && !forceRun) {
        return {
          next: cur,
          result: { createdCount: 0, createdBills: [], skippedDisabled: true, schoolFees: cur },
        };
      }

      const prefix = cur.settings.monthlyBillPrefix || DEFAULT_SCHOOL_FEE_SETTINGS.monthlyBillPrefix;
      const session = cur.settings.defaultSession || DEFAULT_SCHOOL_FEE_SETTINGS.defaultSession;
      const nextBills = [...cur.monthlyBills];
      const createdBills: SchoolMonthlyBill[] = [];

      for (const student of students) {
        if (student.status !== 'Active') continue;
        const { iso: admissionIso } = resolveAuthoritativeAdmissionDate(
          student.id,
          student.admissionDate,
          student.createdAt,
          admissionDateMap
        );
        if (!admissionIso || admissionIso >= asOfIso) continue;

        const normClass = normalizeClassName(student.className);
        const override = cur.settings.studentMonthlyOverrides?.[student.id];
        const monthlyRate =
          override !== undefined && Number.isFinite(Number(override))
            ? roundFeeMoney(Math.max(0, Number(override)))
            : roundFeeMoney(classFeeMap.get(normClass) || 0);
        if (monthlyRate <= 0) continue;

        const studentBills = nextBills.filter((b) => b.studentId === student.id);
        const { completedUnbilled } = computeDueAndNextCycles(admissionIso, asOfIso, studentBills);

        for (const cycle of completedUnbilled) {
          // Keep each monthly bill strictly equal to that month's feeDue so ledger totals never double-count.
          const totalAmountDue = roundFeeMoney(monthlyRate);
          const bill: SchoolMonthlyBill = {
            id: makeSafeId('sfb'),
            billNo: generateFeeCode(prefix, cycle.cycleDate),
            studentId: student.id,
            studentName: student.name,
            admissionNo: student.admissionNo || student.rollNo || '',
            className: normClass,
            session,
            month: cycle.monthYearLabel,
            months: [cycle.monthYearLabel],
            billDate: cycle.cycleDate, // exact admission anniversary date
            dueDate: cycle.cycleDate,
            feeDue: monthlyRate,
            previousBalance: 0,
            totalAmountDue,
            amountPaid: 0,
            remainingBalance: totalAmountDue,
            status: 'Pending',
            notes: `Auto-added on admission anniversary (Adm: ${formatReadableShortDate(admissionIso)}, Cycle #${cycle.cycleIndex})`,
            createdBy: triggerLabel,
            createdAt: nowLabel(),
          };
          nextBills.unshift(bill);
          createdBills.push(bill);
        }
      }

      const runAt = nowLabel();
      const summary =
        createdBills.length > 0
          ? `Added ${createdBills.length} bill(s) on ${formatReadableShortDate(asOfIso)}`
          : `Checked ${formatReadableShortDate(asOfIso)} — All admission-date fees up to date`;

      const next: SchoolFeeModuleData = {
        ...cur,
        monthlyBills: nextBills,
        settings: {
          ...cur.settings,
          lastAutoBillingRunAt: runAt,
          lastAutoBillingSummary: summary,
        },
      };

      return {
        next,
        result: {
          createdCount: createdBills.length,
          createdBills,
          skippedDisabled: false,
          schoolFees: next,
        },
      };
    });

    if (result.createdCount > 0) {
      await appendActivityLog(
        triggerLabel,
        'Auto-Added Monthly Fee Bills',
        'Fees',
        `Automatically added ${result.createdCount} admission-date monthly fee bill(s).`
      ).catch(() => undefined);
    }

    let smsSummary:
      | {
          processedCount: number;
          sentCount: number;
          queuedCount: number;
          failedCount: number;
          skippedCount: number;
        }
      | undefined;

    if (sendSms && !result.skippedDisabled) {
      const smsRes = await runAutomaticMonthlySms(
        asOfIso,
        forceRun ? 'Manual Sync' : 'Auto Scheduler',
        triggerLabel
      ).catch((err) => {
        console.error('Auto SMS after admission billing warning:', err);
        return null;
      });
      if (smsRes) {
        smsSummary = {
          processedCount: smsRes.processedCount,
          sentCount: smsRes.sentCount,
          queuedCount: smsRes.queuedCount,
          failedCount: smsRes.failedCount,
          skippedCount: smsRes.skippedCount,
        };
      }
    }

    return {
      ...result,
      smsSummary,
    };
  })().finally(() => {
    activeBillingRunPromise = null;
  });

  return activeBillingRunPromise;
}

let schoolBillingSchedulerStarted = false;
export function startSchoolFeeAutoBillingScheduler(): void {
  if (schoolBillingSchedulerStarted) return;
  schoolBillingSchedulerStarted = true;

  // Run shortly after startup so due admission-date bills are added before SMS runs
  const bootTimer = setTimeout(() => {
    void runAdmissionDateAutoBilling({
      asOfIso: getIstTodayIso(),
      triggerLabel: 'Auto Startup Billing',
      forceRun: false,
      sendSms: true,
    }).catch((err) => {
      console.error('School fee startup auto-billing warning:', err);
    });
  }, 8_000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  // Check every 30 minutes automatically (IST date)
  const interval = setInterval(() => {
    void runAdmissionDateAutoBilling({
      asOfIso: getIstTodayIso(),
      triggerLabel: 'Auto Billing Scheduler',
      forceRun: false,
      sendSms: true,
    }).catch((err) => {
      console.error('School fee scheduled auto-billing warning:', err);
    });
  }, 30 * 60 * 1000);
  if (typeof interval.unref === 'function') interval.unref();
}

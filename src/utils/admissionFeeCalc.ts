import { addMonthsClamped, isValidIsoDate } from '../types/hostelFee.ts';

export interface AdmissionFeeProgress {
  hasValidAdmissionDate: boolean;
  billingDayOfMonth: number;
  completedMonthsCount: number;
  runningMonthNumber: number;
  totalFeeSinceAdmission: number;
  lastCompletedCycleDate: string | null;
  nextBillingDate: string | null;
  completedCycleDates: string[];
}

function roundMoney2(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * 100) / 100;
}

/**
 * Computes how many completed monthly billing cycles have elapsed from
 * `admissionIso` up to `asOfIso` (inclusive), matching `schoolAutoBillingEngine.ts`.
 *
 * Example:
 * - admissionIso = '2026-08-25', asOfIso = '2026-12-30', monthlyRate = 1200
 *   => completed cycles: Sep 25, Oct 25, Nov 25, Dec 25 (4 months)
 *   => totalFeeSinceAdmission = 4800, nextBillingDate = '2027-01-25'
 * - admissionIso = '2026-12-25', asOfIso = '2026-12-30', monthlyRate = 1200
 *   => completedMonthsCount = 0, runningMonthNumber = 1, totalFeeSinceAdmission = 0
 */
export function calculateAdmissionFeeProgress(params: {
  admissionIso?: string | null;
  asOfIso: string;
  monthlyRate: number;
  maxCycles?: number;
}): AdmissionFeeProgress {
  const { admissionIso, asOfIso, monthlyRate, maxCycles = 120 } = params;
  const cleanAdm = String(admissionIso || '').trim();
  const safeRate = Math.max(0, Number.isFinite(monthlyRate) ? monthlyRate : 0);

  if (!cleanAdm || !isValidIsoDate(cleanAdm) || !isValidIsoDate(asOfIso)) {
    return {
      hasValidAdmissionDate: false,
      billingDayOfMonth: 0,
      completedMonthsCount: 0,
      runningMonthNumber: 0,
      totalFeeSinceAdmission: 0,
      lastCompletedCycleDate: null,
      nextBillingDate: null,
      completedCycleDates: [],
    };
  }

  const billingDayOfMonth = Number(cleanAdm.slice(8, 10)) || 1;

  // Future admission date
  if (cleanAdm > asOfIso) {
    return {
      hasValidAdmissionDate: true,
      billingDayOfMonth,
      completedMonthsCount: 0,
      runningMonthNumber: 0,
      totalFeeSinceAdmission: 0,
      lastCompletedCycleDate: null,
      nextBillingDate: addMonthsClamped(cleanAdm, 1),
      completedCycleDates: [],
    };
  }

  const completedCycleDates: string[] = [];
  let lastCompletedCycleDate: string | null = null;
  let nextBillingDate: string | null = null;

  for (let m = 1; m <= maxCycles; m += 1) {
    const cycleDate = addMonthsClamped(cleanAdm, m);
    if (cycleDate <= asOfIso) {
      completedCycleDates.push(cycleDate);
      lastCompletedCycleDate = cycleDate;
    } else {
      nextBillingDate = cycleDate;
      break;
    }
  }

  const completedMonthsCount = completedCycleDates.length;
  const runningMonthNumber = completedMonthsCount + 1;
  const totalFeeSinceAdmission = roundMoney2(completedMonthsCount * safeRate);

  return {
    hasValidAdmissionDate: true,
    billingDayOfMonth,
    completedMonthsCount,
    runningMonthNumber,
    totalFeeSinceAdmission,
    lastCompletedCycleDate,
    nextBillingDate,
    completedCycleDates,
  };
}

export function formatMonthsBadgeLabel(
  completedMonthsCount: number,
  hasValidDate: boolean,
  runningMonthNumber: number
): string {
  if (!hasValidDate) return 'Set Date';
  if (completedMonthsCount === 0) {
    return runningMonthNumber === 1 ? '0 mo (1st running)' : 'Upcoming';
  }
  return completedMonthsCount === 1 ? '1 Month' : `${completedMonthsCount} Months`;
}

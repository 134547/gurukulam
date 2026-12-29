import type { AutoSmsDispatchLog, AutoSmsDueCandidate, SmsGatewayPublicStatus } from '../types/erp.ts';
import {
  addDaysIso,
  addMonthsClamped,
  formatReadableShortDate,
  isValidIsoDate,
  roundMoney,
  syncHostelBillingEngine,
  type HostelFeeReminder,
} from '../types/hostelFee.ts';
import { getIstTodayIso, normalizeClassName, parseDateLikeToIso } from '../types/school.ts';
import { getPortalSettings, getSettings, listClassFees, listStudents, makeSafeId, nowLabel } from '../db/schoolRepo.ts';
import {
  getHostelData,
  getSchoolFeeData,
  getStudentAdmissionDateMap,
  listSmsDispatchLogs,
  mutateHostelData,
  mutateSmsDispatchLogs,
} from '../db/erpRepo.ts';
import { dispatchSmsViaGateway, getSmsGatewayStatus, normalizeSmsPhone } from './smsService.ts';

const CATCHUP_LOOKBACK_DAYS = 7;

export function renderAutoMonthlySmsTemplate(
  template: string,
  vars: {
    studentName: string;
    parentName: string;
    className: string;
    admissionDate: string;
    cycleDate: string;
    monthCount: number;
    feeType: string;
    dueAmount: number;
    schoolName: string;
    phone: string;
  }
): string {
  const safeTemplate =
    (template || '').trim() ||
    'Namaste {parent_name}, {student_name} ({class}) ke admission ka {month_count} month ({cycle_date}) pura ho gaya hai. Kripya {fee_type} ₹{due_amount} jama kar dein. - {school_name}';
  return safeTemplate
    .replace(/\{student_name\}/gi, vars.studentName)
    .replace(/\{parent_name\}/gi, vars.parentName || 'Parent')
    .replace(/\{class\}/gi, vars.className)
    .replace(/\{admission_date\}/gi, formatReadableShortDate(vars.admissionDate))
    .replace(/\{cycle_date\}/gi, formatReadableShortDate(vars.cycleDate))
    .replace(/\{month_count\}/gi, String(vars.monthCount))
    .replace(/\{fee_type\}/gi, vars.feeType)
    .replace(/\{due_amount\}/gi, Math.round(vars.dueAmount).toLocaleString('en-IN'))
    .replace(/\{school_name\}/gi, vars.schoolName)
    .replace(/\{phone\}/gi, vars.phone);
}

function diffDaysUtcIso(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return 0;
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.floor((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

function getLatestAndNextMonthlyCycle(admissionIso: string, asOfIso: string): {
  latestCompletedCycle: number;
  latestCompletionDate: string;
  nextCycle: number;
  nextCompletionDate: string;
} {
  let latestCompletedCycle = 0;
  let latestCompletionDate = admissionIso;
  let nextCycle = 1;
  let nextCompletionDate = addMonthsClamped(admissionIso, 1);

  for (let m = 1; m <= 120; m += 1) {
    const dt = addMonthsClamped(admissionIso, m);
    if (dt <= asOfIso) {
      latestCompletedCycle = m;
      latestCompletionDate = dt;
    } else {
      nextCycle = m;
      nextCompletionDate = dt;
      break;
    }
  }
  return { latestCompletedCycle, latestCompletionDate, nextCycle, nextCompletionDate };
}

function getLatestAndNextFixedDayCycle(
  dayOfMonth: number,
  asOfIso: string,
  anchorIso?: string
): {
  latestCompletedCycle: number;
  latestCompletionDate: string;
  nextCycle: number;
  nextCompletionDate: string;
} {
  const safeDay = Math.max(1, Math.min(28, Math.round(dayOfMonth)));
  const [y, m] = asOfIso.split('-').map(Number);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const formatYm = (yr: number, mo: number) => `${yr}-${pad2(mo)}-${pad2(safeDay)}`;
  const thisMonthDate = formatYm(y, m);
  let latestCompletionDate: string;
  let nextCompletionDate: string;
  let latestY = y;
  let latestM = m;
  let nextY = y;
  let nextM = m;

  if (thisMonthDate <= asOfIso) {
    latestCompletionDate = thisMonthDate;
    nextM = m === 12 ? 1 : m + 1;
    nextY = m === 12 ? y + 1 : y;
    nextCompletionDate = formatYm(nextY, nextM);
  } else {
    latestM = m === 1 ? 12 : m - 1;
    latestY = m === 1 ? y - 1 : y;
    latestCompletionDate = formatYm(latestY, latestM);
    nextCompletionDate = thisMonthDate;
  }

  let latestCompletedCycle = latestY * 12 + latestM;
  if (anchorIso && isValidIsoDate(anchorIso)) {
    const [ay, am] = anchorIso.split('-').map(Number);
    const diff = (latestY - ay) * 12 + (latestM - am);
    latestCompletedCycle = diff >= 1 ? diff : latestY * 12 + latestM;
  }
  const nextCycle = latestCompletedCycle + 1;
  return { latestCompletedCycle, latestCompletionDate, nextCycle, nextCompletionDate };
}

export async function computeAutoMonthlySmsOverview(asOfIso = getIstTodayIso()): Promise<{
  asOfIso: string;
  gatewayStatus: SmsGatewayPublicStatus;
  candidatesDue: AutoSmsDueCandidate[];
  upcomingCandidates: AutoSmsDueCandidate[];
  logs: AutoSmsDispatchLog[];
}> {
  const [
    schoolSettings,
    students,
    admissionDateMap,
    classFees,
    schoolFeeData,
    hostelRaw,
    logs,
  ] = await Promise.all([
    getSettings(),
    listStudents(),
    getStudentAdmissionDateMap(),
    listClassFees(),
    getSchoolFeeData(),
    getHostelData(),
    listSmsDispatchLogs(500),
  ]);

  const portalSettings = await getPortalSettings(schoolSettings);
  const notification = portalSettings.notification;
  const gatewayStatus = getSmsGatewayStatus(notification);
  const schoolName = schoolSettings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';
  const scopeSetting = notification.autoMonthlySmsScope || 'both';
  const onlyIfPending = notification.autoMonthlySmsOnlyIfPending ?? true;

  const syncedHostel = syncHostelBillingEngine(hostelRaw, asOfIso, 'Auto SMS Engine');
  const classFeeByName = new Map<string, number>();
  for (const cf of classFees) {
    classFeeByName.set(normalizeClassName(cf.className), Number(cf.monthlyFee) || 0);
  }

  // Index existing logs by uniqueKey (prefer most recent log)
  const logByKey = new Map<string, AutoSmsDispatchLog>();
  for (const l of logs) {
    if (l.uniqueKey && !logByKey.has(l.uniqueKey)) {
      logByKey.set(l.uniqueKey, l);
    }
  }

  const lookbackStart = addDaysIso(asOfIso, -CATCHUP_LOOKBACK_DAYS);
  const next7End = addDaysIso(asOfIso, 7);

  const candidatesDue: AutoSmsDueCandidate[] = [];
  const upcomingCandidates: AutoSmsDueCandidate[] = [];

  for (const student of students) {
    if (student.status !== 'Active') continue;
    const normClass = normalizeClassName(student.className);
    const parentName = student.fatherName || student.motherName || 'Parent';

    // ---- 1. SCHOOL ADMISSION / MONTHLY CYCLE ----
    if (scopeSetting === 'both' || scopeSetting === 'school') {
      const stuReminderCfg = schoolFeeData.settings.studentReminderSettings?.[student.id];
      const reminderDisabledForStudent = stuReminderCfg?.enabled === false;
      const rawPerStudentDay = Number(stuReminderCfg?.dayOfMonth);
      const rawGlobalDay = Number(schoolFeeData.settings.globalMonthlyReminderDay);
      const fixedReminderDay =
        stuReminderCfg?.dayOfMonth !== null &&
        stuReminderCfg?.dayOfMonth !== undefined &&
        Number.isInteger(rawPerStudentDay) &&
        rawPerStudentDay >= 1 &&
        rawPerStudentDay <= 28
          ? rawPerStudentDay
          : schoolFeeData.settings.globalMonthlyReminderDay !== null &&
              schoolFeeData.settings.globalMonthlyReminderDay !== undefined &&
              Number.isInteger(rawGlobalDay) &&
              rawGlobalDay >= 1 &&
              rawGlobalDay <= 28
            ? rawGlobalDay
            : null;

      const schoolAdmissionIso =
        (isValidIsoDate(admissionDateMap[student.id]) ? admissionDateMap[student.id] : undefined) ||
        (isValidIsoDate(student.admissionDate) ? student.admissionDate : undefined) ||
        parseDateLikeToIso(student.createdAt);

      const hasValidAdmission =
        Boolean(schoolAdmissionIso && isValidIsoDate(schoolAdmissionIso) && schoolAdmissionIso < asOfIso);

      if (hasValidAdmission || fixedReminderDay !== null) {
        const phone = (student.phone || '').trim();
        const anchorIso =
          schoolAdmissionIso && isValidIsoDate(schoolAdmissionIso) ? schoolAdmissionIso : asOfIso;
        const { latestCompletedCycle, latestCompletionDate, nextCycle, nextCompletionDate } =
          fixedReminderDay !== null
            ? getLatestAndNextFixedDayCycle(fixedReminderDay, asOfIso, schoolAdmissionIso)
            : getLatestAndNextMonthlyCycle(schoolAdmissionIso!, asOfIso);

        const monthlyBills = schoolFeeData.monthlyBills.filter((b) => b.studentId === student.id);
        const externalBills = schoolFeeData.externalBills.filter((b) => b.studentId === student.id);
        const unpaidMonthly = monthlyBills.reduce((s, b) => s + (b.remainingBalance || 0), 0);
        const unpaidExternal = externalBills.reduce((s, b) => s + (b.balanceAmount || 0), 0);
        const totalOutstanding = roundMoney(unpaidMonthly + unpaidExternal);
        const configuredMonthly =
          schoolFeeData.settings.studentMonthlyOverrides?.[student.id] ??
          classFeeByName.get(normClass) ??
          0;

        if (latestCompletedCycle >= 1) {
          const recentPaidWindowStart = addDaysIso(latestCompletionDate, -20);
          const hasRecentConfirmedPayment = schoolFeeData.payments.some(
            (p) =>
              p.studentId === student.id &&
              p.status === 'Confirmed' &&
              p.date >= recentPaidWindowStart &&
              p.date <= asOfIso
          );
          const dueAmount =
            totalOutstanding > 0
              ? totalOutstanding
              : hasRecentConfirmedPayment
                ? 0
                : configuredMonthly;
          const isPaidOrSettled =
            totalOutstanding <= 0 && (hasRecentConfirmedPayment || configuredMonthly <= 0);
          const cycleKeyTag = fixedReminderDay !== null ? `M${latestCompletionDate.slice(0, 7)}` : String(latestCompletedCycle);
          const uniqueKey = `${student.id}::School::${cycleKeyTag}`;
          const prevLog = logByKey.get(uniqueKey);
          const inWindow =
            latestCompletionDate >= lookbackStart && latestCompletionDate <= asOfIso;
          const eligibleForAutoSms =
            !reminderDisabledForStudent && inWindow && (!onlyIfPending || !isPaidOrSettled);

          const messagePreview = renderAutoMonthlySmsTemplate(
            notification.autoMonthlySmsTemplate,
            {
              studentName: student.name,
              parentName,
              className: normClass,
              admissionDate: anchorIso,
              cycleDate: latestCompletionDate,
              monthCount: fixedReminderDay !== null ? 1 : latestCompletedCycle,
              feeType: 'School Fee',
              dueAmount,
              schoolName,
              phone,
            }
          );

          if (!reminderDisabledForStudent && (inWindow || !isPaidOrSettled)) {
            candidatesDue.push({
              uniqueKey,
              studentId: student.id,
              studentName: student.name,
              className: normClass,
              fatherName: student.fatherName || '',
              phone,
              scope: 'School',
              admissionDate: anchorIso,
              cycleIndex: fixedReminderDay !== null ? Number(latestCompletionDate.slice(5, 7)) : latestCompletedCycle,
              cycleCompletionDate: latestCompletionDate,
              daysUntilOrSince: diffDaysUtcIso(latestCompletionDate, asOfIso),
              dueAmount,
              isPaidOrSettled,
              eligibleForAutoSms,
              alreadyDispatchedStatus: prevLog?.deliveryStatus,
              alreadyDispatchedAt: prevLog?.sentAt,
              messagePreview,
            });
          }
        }

        if (!reminderDisabledForStudent && nextCompletionDate > asOfIso && nextCompletionDate <= next7End) {
          const cycleKeyTag = fixedReminderDay !== null ? `M${nextCompletionDate.slice(0, 7)}` : String(nextCycle);
          const uniqueKey = `${student.id}::School::${cycleKeyTag}`;
          const messagePreview = renderAutoMonthlySmsTemplate(
            notification.autoMonthlySmsTemplate,
            {
              studentName: student.name,
              parentName,
              className: normClass,
              admissionDate: anchorIso,
              cycleDate: nextCompletionDate,
              monthCount: fixedReminderDay !== null ? 1 : nextCycle,
              feeType: 'School Fee',
              dueAmount: totalOutstanding > 0 ? totalOutstanding : configuredMonthly,
              schoolName,
              phone,
            }
          );
          upcomingCandidates.push({
            uniqueKey,
            studentId: student.id,
            studentName: student.name,
            className: normClass,
            fatherName: student.fatherName || '',
            phone,
            scope: 'School',
            admissionDate: anchorIso,
            cycleIndex: fixedReminderDay !== null ? Number(nextCompletionDate.slice(5, 7)) : nextCycle,
            cycleCompletionDate: nextCompletionDate,
            daysUntilOrSince: -diffDaysUtcIso(asOfIso, nextCompletionDate),
            dueAmount: totalOutstanding > 0 ? totalOutstanding : configuredMonthly,
            isPaidOrSettled: false,
            eligibleForAutoSms: false,
            messagePreview,
          });
        }
      }
    }

    // ---- 2. HOSTEL ADMISSION CYCLE ----
    if (scopeSetting === 'both' || scopeSetting === 'hostel') {
      const activeAlloc = hostelRaw.allocations.find(
        (a) => a.studentId === student.id && a.status === 'Active'
      );
      if (activeAlloc && isValidIsoDate(activeAlloc.admittedOn)) {
        const profile = (hostelRaw.profiles || []).find((p) => p.studentId === student.id);
        const hostelAdmissionIso = isValidIsoDate(profile?.admissionDate)
          ? profile!.admissionDate!
          : activeAlloc.admittedOn;
        const phone = (
          student.phone ||
          activeAlloc.guardianPhone ||
          profile?.emergencyPhone ||
          ''
        ).trim();

        const { latestCompletedCycle, latestCompletionDate, nextCycle, nextCompletionDate } =
          getLatestAndNextMonthlyCycle(hostelAdmissionIso, asOfIso);

        const studentInsts = syncedHostel.installments.filter(
          (inst) => inst.studentId === student.id && inst.dueDate <= asOfIso
        );
        const hostelPending = roundMoney(
          studentInsts.reduce((s, inst) => s + (inst.pendingAmount || 0), 0)
        );
        const monthlyRate = Number(activeAlloc.monthlyHostelFee) || 0;

        if (latestCompletedCycle >= 1) {
          const isPaidOrSettled = hostelPending <= 0;
          const dueAmount = hostelPending > 0 ? hostelPending : isPaidOrSettled ? 0 : monthlyRate;
          const uniqueKey = `${student.id}::Hostel::${latestCompletedCycle}`;
          const prevLog = logByKey.get(uniqueKey);
          const inWindow =
            latestCompletionDate >= lookbackStart && latestCompletionDate <= asOfIso;
          const eligibleForAutoSms =
            inWindow && (!onlyIfPending || !isPaidOrSettled);

          const messagePreview = renderAutoMonthlySmsTemplate(
            notification.autoMonthlySmsTemplate,
            {
              studentName: student.name,
              parentName,
              className: normClass,
              admissionDate: hostelAdmissionIso,
              cycleDate: latestCompletionDate,
              monthCount: latestCompletedCycle,
              feeType: 'Hostel Fee',
              dueAmount,
              schoolName,
              phone,
            }
          );

          if (inWindow || !isPaidOrSettled) {
            candidatesDue.push({
              uniqueKey,
              studentId: student.id,
              studentName: student.name,
              className: normClass,
              fatherName: student.fatherName || '',
              phone,
              scope: 'Hostel',
              admissionDate: hostelAdmissionIso,
              cycleIndex: latestCompletedCycle,
              cycleCompletionDate: latestCompletionDate,
              daysUntilOrSince: diffDaysUtcIso(latestCompletionDate, asOfIso),
              dueAmount,
              isPaidOrSettled,
              eligibleForAutoSms,
              alreadyDispatchedStatus: prevLog?.deliveryStatus,
              alreadyDispatchedAt: prevLog?.sentAt,
              messagePreview,
            });
          }
        }

        if (nextCompletionDate > asOfIso && nextCompletionDate <= next7End) {
          const uniqueKey = `${student.id}::Hostel::${nextCycle}`;
          const upcomingAmount = hostelPending > 0 ? hostelPending : monthlyRate;
          const messagePreview = renderAutoMonthlySmsTemplate(
            notification.autoMonthlySmsTemplate,
            {
              studentName: student.name,
              parentName,
              className: normClass,
              admissionDate: hostelAdmissionIso,
              cycleDate: nextCompletionDate,
              monthCount: nextCycle,
              feeType: 'Hostel Fee',
              dueAmount: upcomingAmount,
              schoolName,
              phone,
            }
          );
          upcomingCandidates.push({
            uniqueKey,
            studentId: student.id,
            studentName: student.name,
            className: normClass,
            fatherName: student.fatherName || '',
            phone,
            scope: 'Hostel',
            admissionDate: hostelAdmissionIso,
            cycleIndex: nextCycle,
            cycleCompletionDate: nextCompletionDate,
            daysUntilOrSince: -diffDaysUtcIso(asOfIso, nextCompletionDate),
            dueAmount: upcomingAmount,
            isPaidOrSettled: false,
            eligibleForAutoSms: false,
            messagePreview,
          });
        }
      }
    }
  }

  candidatesDue.sort((a, b) => {
    if (a.eligibleForAutoSms !== b.eligibleForAutoSms) return a.eligibleForAutoSms ? -1 : 1;
    return a.daysUntilOrSince - b.daysUntilOrSince;
  });
  upcomingCandidates.sort((a, b) => b.daysUntilOrSince - a.daysUntilOrSince);

  return {
    asOfIso,
    gatewayStatus,
    candidatesDue,
    upcomingCandidates,
    logs,
  };
}

let activeSmsRunPromise: Promise<{
  processedCount: number;
  sentCount: number;
  queuedCount: number;
  failedCount: number;
  skippedCount: number;
  logs: AutoSmsDispatchLog[];
}> | null = null;

export async function runAutomaticMonthlySms(
  asOfIso = getIstTodayIso(),
  triggerType: 'Auto Scheduler' | 'Manual Sync' = 'Auto Scheduler',
  triggeredBy = 'Auto SMS Engine'
): Promise<{
  processedCount: number;
  sentCount: number;
  queuedCount: number;
  failedCount: number;
  skippedCount: number;
  logs: AutoSmsDispatchLog[];
}> {
  if (activeSmsRunPromise) {
    return activeSmsRunPromise;
  }
  activeSmsRunPromise = (async () => {
    const schoolSettings = await getSettings();
    const portalSettings = await getPortalSettings(schoolSettings);
    const notification = portalSettings.notification;

    if (triggerType === 'Auto Scheduler' && !(notification.autoMonthlySmsEnabled ?? true)) {
      const existing = await listSmsDispatchLogs(500);
      return {
        processedCount: 0,
        sentCount: 0,
        queuedCount: 0,
        failedCount: 0,
        skippedCount: 0,
        logs: existing,
      };
    }

    const overview = await computeAutoMonthlySmsOverview(asOfIso);
    const gatewayLive = overview.gatewayStatus.smsEnabled && overview.gatewayStatus.gatewayConfigured;
    const schoolName = schoolSettings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';

    const newLogs: AutoSmsDispatchLog[] = [];
    const hostelRemindersToAdd: HostelFeeReminder[] = [];

    for (const cand of overview.candidatesDue) {
      if (!cand.eligibleForAutoSms) continue;

      // Never re-send if already Sent; if Queued and gateway is still offline, don't duplicate logs
      if (cand.alreadyDispatchedStatus === 'Sent') continue;
      if (cand.alreadyDispatchedStatus === 'Queued (Gateway Not Configured)' && !gatewayLive) {
        continue;
      }
      if (
        cand.alreadyDispatchedStatus === 'Skipped (No Phone)' &&
        !normalizeSmsPhone(cand.phone).valid
      ) {
        continue;
      }

      const dispatch = await dispatchSmsViaGateway({
        phone: cand.phone,
        message: cand.messagePreview,
        notification,
        studentName: cand.studentName,
        schoolName,
      });

      const logEntry: AutoSmsDispatchLog = {
        id: makeSafeId('sms'),
        uniqueKey: cand.uniqueKey,
        studentId: cand.studentId,
        studentName: cand.studentName,
        className: cand.className,
        fatherName: cand.fatherName,
        phone: cand.phone,
        scope: cand.scope,
        admissionDate: cand.admissionDate,
        cycleIndex: cand.cycleIndex,
        cycleCompletionDate: cand.cycleCompletionDate,
        dueAmount: cand.dueAmount,
        message: cand.messagePreview,
        provider: overview.gatewayStatus.provider,
        deliveryStatus: dispatch.deliveryStatus,
        providerMessageId: dispatch.providerMessageId,
        providerStatus: dispatch.providerStatus,
        errorDetail: dispatch.errorDetail,
        triggerType,
        triggeredBy,
        sentAt: nowLabel(),
        sentAtIso: new Date().toISOString(),
      };
      newLogs.push(logEntry);

      if (cand.scope === 'Hostel') {
        hostelRemindersToAdd.push({
          id: makeSafeId('hrem'),
          studentId: cand.studentId,
          studentName: cand.studentName,
          phone: cand.phone,
          channel: 'Auto Monthly SMS',
          deliveryStatus:
            dispatch.deliveryStatus === 'Sent'
              ? 'SMS Sent'
              : dispatch.deliveryStatus === 'Failed'
                ? 'SMS Failed'
                : 'Queued (Gateway Not Configured)',
          pendingAmount: cand.dueAmount,
          feeMonth: `Month ${cand.cycleIndex} (${formatReadableShortDate(cand.cycleCompletionDate)})`,
          dueDate: cand.cycleCompletionDate,
          message: cand.messagePreview,
          sentBy: triggeredBy,
          sentAt: nowLabel(),
        });
      }
    }

    // Drain any older or manually-queued SMS entries left in 'Queued (Gateway Not Configured)'
    if (gatewayLive) {
      const sentKeys = new Set(
        overview.logs.filter((l) => l.deliveryStatus === 'Sent').map((l) => l.uniqueKey)
      );
      const handledKeys = new Set(newLogs.map((l) => l.uniqueKey));
      const pendingQueuedLogs = overview.logs
        .filter(
          (l) =>
            l.deliveryStatus === 'Queued (Gateway Not Configured)' &&
            l.triggerType !== 'Test SMS' &&
            !sentKeys.has(l.uniqueKey) &&
            !handledKeys.has(l.uniqueKey)
        )
        .slice(0, 50);

      for (const queued of pendingQueuedLogs) {
        handledKeys.add(queued.uniqueKey);
        const dispatch = await dispatchSmsViaGateway({
          phone: queued.phone,
          message: queued.message,
          notification,
          studentName: queued.studentName,
          schoolName,
        });

        const updatedLog: AutoSmsDispatchLog = {
          ...queued,
          id: makeSafeId('sms'),
          provider: overview.gatewayStatus.provider,
          deliveryStatus: dispatch.deliveryStatus,
          providerMessageId: dispatch.providerMessageId,
          providerStatus: dispatch.providerStatus,
          errorDetail: dispatch.errorDetail,
          triggerType: queued.triggerType === 'Manual Send' ? 'Manual Send' : triggerType,
          triggeredBy,
          sentAt: nowLabel(),
          sentAtIso: new Date().toISOString(),
        };
        newLogs.push(updatedLog);

        if (queued.scope === 'Hostel') {
          hostelRemindersToAdd.push({
            id: makeSafeId('hrem'),
            studentId: queued.studentId,
            studentName: queued.studentName,
            phone: queued.phone,
            channel: queued.triggerType === 'Manual Send' ? 'Manual SMS' : 'Auto Monthly SMS',
            deliveryStatus:
              dispatch.deliveryStatus === 'Sent'
                ? 'SMS Sent'
                : dispatch.deliveryStatus === 'Failed'
                  ? 'SMS Failed'
                  : 'Queued (Gateway Not Configured)',
            pendingAmount: queued.dueAmount,
            feeMonth: `Month ${queued.cycleIndex} (${formatReadableShortDate(queued.cycleCompletionDate)})`,
            dueDate: queued.cycleCompletionDate,
            message: queued.message,
            sentBy: triggeredBy,
            sentAt: nowLabel(),
          });
        }
      }
    }

    let finalLogs = overview.logs;
    if (newLogs.length > 0) {
      finalLogs = await mutateSmsDispatchLogs((cur) => {
        // Replace older non-Sent entry for same uniqueKey if retried & keep newest first
        const replacedKeys = new Set(newLogs.map((n) => n.uniqueKey));
        const filtered = cur.filter(
          (item) => !(replacedKeys.has(item.uniqueKey) && item.deliveryStatus !== 'Sent')
        );
        const next = [...newLogs, ...filtered].slice(0, 1000);
        return { next, result: next };
      });
    }

    if (hostelRemindersToAdd.length > 0) {
      await mutateHostelData((cur) => {
        const reminders = [...hostelRemindersToAdd, ...(cur.reminders || [])].slice(0, 600);
        return { next: { ...cur, reminders }, result: undefined };
      }).catch((err) => {
        console.error('Hostel reminder mirror warning:', err);
      });
    }

    return {
      processedCount: newLogs.length,
      sentCount: newLogs.filter((l) => l.deliveryStatus === 'Sent').length,
      queuedCount: newLogs.filter((l) => l.deliveryStatus === 'Queued (Gateway Not Configured)').length,
      failedCount: newLogs.filter((l) => l.deliveryStatus === 'Failed').length,
      skippedCount: newLogs.filter((l) => l.deliveryStatus === 'Skipped (No Phone)').length,
      logs: finalLogs,
    };
  })().finally(() => {
    activeSmsRunPromise = null;
  });

  return activeSmsRunPromise;
}

let smsSchedulerStarted = false;
export function startAutoMonthlySmsScheduler(): void {
  if (smsSchedulerStarted) return;
  smsSchedulerStarted = true;

  const bootTimer = setTimeout(() => {
    void runAutomaticMonthlySms(getIstTodayIso(), 'Auto Scheduler', 'Auto SMS Startup').catch(
      (err) => {
        console.error('Auto SMS startup check warning:', err);
      }
    );
  }, 15_000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  // Check every 30 minutes automatically (using IST date)
  const interval = setInterval(() => {
    void runAutomaticMonthlySms(getIstTodayIso(), 'Auto Scheduler', 'Auto SMS Scheduler').catch(
      (err) => {
        console.error('Auto SMS scheduled check warning:', err);
      }
    );
  }, 30 * 60 * 1000);
  if (typeof interval.unref === 'function') interval.unref();
}

// Shared TypeScript types and pure logic helpers for:
// 1. ZKTeco LX50 Biometric Staff Attendance (USB SSR / Local Sync + Dual-Time Schedules)
// 2. Monthly Tests & Marks Management (1st & 15th, Max 20 Marks + Comparison)

export type BiometricConnectionStatus = 'Connected' | 'Disconnected' | 'Syncing' | 'Error';
export type StaffAttendanceSource = 'Biometric' | 'Face Scan' | 'Manual';
export type PunchSyncStatus = 'synced' | 'pending' | 'failed';

export type StaffDailyStatus =
  | 'Complete Attendance'
  | 'Present'
  | 'Late'
  | 'Early Departure'
  | 'Late & Early Departure'
  | 'Missing IN'
  | 'Missing OUT'
  | 'Absent'
  | 'Leave';

export type DayOfWeekShort = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export const ALL_DAYS_OF_WEEK: DayOfWeekShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DEFAULT_WORKING_DAYS: DayOfWeekShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface TeacherScheduleConfig {
  teacherId: string;
  teacherName: string;
  enrollId: string;
  workingDays: DayOfWeekShort[];
  shiftStart: string;            // HH:MM
  shiftEnd: string;              // HH:MM
  graceMinutes: number;          // Grace period before Late
  lateThresholdMinutes: number;  // Minutes after shiftStart counted as Late
  earlyDepartureMinutes: number; // Allowed early leave buffer before marking Early Departure
  breakMinutes: number;          // Deducted from working hours
}

export interface BiometricDeviceConfig {
  deviceName: string;
  deviceModel: string;
  connectionMode: string;
  status: BiometricConnectionStatus;
  graceMinutes: number;
  defaultShiftStart: string; // HH:MM
  defaultShiftEnd: string;   // HH:MM
  totalReceived: number;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string;
  lastSyncedBy: string;
  lastBatchCount: number;
  lastError: string;
}

export interface BiometricLogRecord {
  id: string;
  deviceModel: string;
  enrollId: string;
  teacherId: string;
  teacherName: string;
  punchTimestamp: string; // YYYY-MM-DD HH:MM:SS
  punchDate: string;      // YYYY-MM-DD
  punchTime: string;      // HH:MM:SS
  verifyMode: string;
  punchState: 'In' | 'Out' | 'Auto';
  source: StaffAttendanceSource;
  syncBatchId: string;
  syncStatus: PunchSyncStatus;
  errorMessage: string;
  rawLine?: string;
  createdAt: string;
}

export interface StaffAttendanceDailyRecord {
  id: string;
  attendanceDate: string; // YYYY-MM-DD
  teacherId: string;
  teacherName: string;
  enrollId: string;
  scheduledStart: string; // HH:MM
  scheduledEnd: string;   // HH:MM
  graceMinutes: number;
  breakMinutes: number;
  checkInTime: string;    // HH:MM or ''
  checkOutTime: string;   // HH:MM or ''
  workingMinutes: number;
  workingHours: string;
  punchCount: number;
  isLate: boolean;
  isEarlyDeparture: boolean;
  isMissingIn: boolean;
  isMissingOut: boolean;
  isComplete: boolean;
  source: StaffAttendanceSource;
  status: StaffDailyStatus;
  isOverridden: boolean;
  overrideReason: string;
  overrideBy: string;
  originalCheckIn?: string;
  originalCheckOut?: string;
  updatedAt: string;
}

export interface BiometricSyncHistoryRecord {
  id: string;
  deviceModel: string;
  syncMode: 'USB Upload' | 'API Bridge' | 'Retry Failed' | 'Manual Sync';
  fileName: string;
  totalLines: number;
  parsedPunches: number;
  matchedPunches: number;
  failedPunches: number;
  unmatchedEnrollIds: string[];
  affectedDates: string[];
  status: 'Success' | 'Partial' | 'Failed';
  notes: string;
  syncedBy: string;
  syncedAt: string;
}

export interface AttendanceAuditEntry {
  id: string;
  recordId: string;
  teacherName: string;
  attendanceDate: string;
  action: string;
  beforeSummary: string;
  afterSummary: string;
  reason: string;
  actorName: string;
  createdAt: string;
}

export interface BiometricBootstrapPayload {
  config: BiometricDeviceConfig;
  schedules: Record<string, TeacherScheduleConfig>;
  dailyRecords: StaffAttendanceDailyRecord[];
  syncHistory: BiometricSyncHistoryRecord[];
  recentLogs: BiometricLogRecord[];
  auditLogs: AttendanceAuditEntry[];
}

export const DEFAULT_BIOMETRIC_CONFIG: BiometricDeviceConfig = {
  deviceName: 'School Main Gate Biometric (LX50)',
  deviceModel: 'ZKTeco LX50',
  connectionMode: 'USB Flash Drive / Local Computer Sync (SSR Firmware)',
  status: 'Disconnected',
  graceMinutes: 15,
  defaultShiftStart: '08:30',
  defaultShiftEnd: '15:00',
  totalReceived: 0,
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: '',
  lastSyncedBy: '',
  lastBatchCount: 0,
  lastError: '',
};

// ---------------- Bi-Monthly Test Types ----------------

export type MonthlyTestDay = '1' | '15';
export type SubjectTestMarkValue = number | 'AB' | '';

export interface MonthlyTestRecord {
  id: string;
  session: string;
  monthKey: string;          // 'YYYY-MM'
  testDay: MonthlyTestDay;   // '1' | '15'
  testDate: string;          // YYYY-MM-DD (defaults to 01 or 15, admin editable)
  className: string;
  section: string;
  subjects: string[];
  maxMarksPerSubject: number; // Always 20
  totalMaxMarks: number;
  title: string;
  isFinalized: boolean;
  finalizedBy: string;
  finalizedAt: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyTestMarkRecord {
  id: string;
  testId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  rollNo: string;
  className: string;
  section: string;
  subjectMarks: Record<string, SubjectTestMarkValue>;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  remarks: string;
  teacherRemarks: string;
  absentSubjectsCount: number;
  incompleteSubjectsCount: number;
  updatedBy: string;
  updatedAt: string;
}

export const MAX_MONTHLY_TEST_MARK = 20;

// ---------------- Time & Dual-Time Attendance Helpers ----------------

export function parseTimeToMinutes(value: string): number | null {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function normalizeHHMM(value: string, fallback = ''): string {
  const mins = parseTimeToMinutes(value);
  if (mins === null) return fallback;
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatWorkingDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0h 00m';
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function evaluateDailyStaffStatus(params: {
  checkInTime: string;
  checkOutTime: string;
  scheduledStart: string;
  scheduledEnd: string;
  graceMinutes: number;
  lateThresholdMinutes?: number;
  earlyDepartureMinutes?: number;
  breakMinutes?: number;
}): {
  status: StaffDailyStatus;
  workingMinutes: number;
  workingHours: string;
  punchCount: number;
  isLate: boolean;
  isEarlyDeparture: boolean;
  isMissingIn: boolean;
  isMissingOut: boolean;
  isComplete: boolean;
} {
  const inMin = parseTimeToMinutes(params.checkInTime);
  const outMin = parseTimeToMinutes(params.checkOutTime);
  const schedIn = parseTimeToMinutes(params.scheduledStart) ?? 8 * 60 + 30;
  const schedOut = parseTimeToMinutes(params.scheduledEnd) ?? 15 * 60;
  const grace = Math.max(0, Math.min(120, Math.floor(Number(params.graceMinutes) || 0)));
  const lateThreshold = Math.max(
    grace,
    Math.min(180, Math.floor(Number(params.lateThresholdMinutes ?? grace) || grace))
  );
  const earlyBuffer = Math.max(0, Math.min(120, Math.floor(Number(params.earlyDepartureMinutes) || 0)));
  const breakMins = Math.max(0, Math.min(180, Math.floor(Number(params.breakMinutes) || 0)));

  if (inMin === null && outMin === null) {
    return {
      status: 'Absent',
      workingMinutes: 0,
      workingHours: '0h 00m',
      punchCount: 0,
      isLate: false,
      isEarlyDeparture: false,
      isMissingIn: true,
      isMissingOut: true,
      isComplete: false,
    };
  }
  if (inMin === null && outMin !== null) {
    return {
      status: 'Missing IN',
      workingMinutes: 0,
      workingHours: '—',
      punchCount: 1,
      isLate: false,
      isEarlyDeparture: outMin < schedOut - earlyBuffer,
      isMissingIn: true,
      isMissingOut: false,
      isComplete: false,
    };
  }
  if (inMin !== null && outMin === null) {
    return {
      status: 'Missing OUT',
      workingMinutes: 0,
      workingHours: '—',
      punchCount: 1,
      isLate: inMin > schedIn + lateThreshold,
      isEarlyDeparture: false,
      isMissingIn: false,
      isMissingOut: true,
      isComplete: false,
    };
  }

  const grossMinutes = Math.max(0, (outMin as number) - (inMin as number));
  const workingMinutes = Math.max(0, grossMinutes - (grossMinutes > breakMins ? breakMins : 0));
  const isLate = (inMin as number) > schedIn + lateThreshold;
  const isEarlyDeparture = (outMin as number) < schedOut - earlyBuffer;

  let status: StaffDailyStatus = 'Complete Attendance';
  if (isLate && isEarlyDeparture) {
    status = 'Late & Early Departure';
  } else if (isLate) {
    status = 'Late';
  } else if (isEarlyDeparture) {
    status = 'Early Departure';
  }

  return {
    status,
    workingMinutes,
    workingHours: formatWorkingDuration(workingMinutes),
    punchCount: 2,
    isLate,
    isEarlyDeparture,
    isMissingIn: false,
    isMissingOut: false,
    isComplete: true,
  };
}

// ---------------- ZKTeco LX50 Log Parser (.dat / .csv / .txt) ----------------

export interface ParsedBiometricPunch {
  enrollId: string;
  punchDate: string;      // YYYY-MM-DD
  punchTime: string;      // HH:MM:SS
  punchTimestamp: string; // YYYY-MM-DD HH:MM:SS
  verifyMode: string;
  punchState: 'In' | 'Out' | 'Auto';
  rawLine: string;
}

const ZK_VERIFY_MODE_MAP: Record<string, string> = {
  '0': 'Password',
  '1': 'Fingerprint',
  '2': 'Card',
  '3': 'Password',
  '4': 'Card',
  '15': 'Face',
};

const ZK_STATE_MAP: Record<string, 'In' | 'Out' | 'Auto'> = {
  '0': 'In',
  '1': 'Out',
  '2': 'Auto',
  '3': 'Auto',
  '4': 'In',
  '5': 'Out',
  in: 'In',
  'check-in': 'In',
  checkin: 'In',
  'c/in': 'In',
  out: 'Out',
  'check-out': 'Out',
  checkout: 'Out',
  'c/out': 'Out',
};

function normalizeDateString(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return null;
}

function normalizeTimeHMS(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3] || 0);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function parseBiometricLogText(text: string): {
  totalLines: number;
  punches: ParsedBiometricPunch[];
} {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  const punches: ParsedBiometricPunch[] = [];

  for (const rawLine of lines) {
    if (/^(enroll[_\s-]?id|user[_\s-]?id|enno|emp[_\s-]?id|staff[_\s-]?id|ac-no|no\.)\b/i.test(rawLine)) {
      continue;
    }

    const parts = rawLine.includes('\t')
      ? rawLine.split('\t').map((p) => p.trim())
      : rawLine.includes(',')
        ? rawLine.split(',').map((p) => p.trim().replace(/^"|"$/g, ''))
        : rawLine.split(/\s+/).map((p) => p.trim());

    if (parts.length < 2) continue;

    const enrollId = parts[0].trim();
    if (!enrollId || enrollId.length > 40) continue;

    let punchDate: string | null = null;
    let punchTime: string | null = null;
    let restStartIdx = 2;

    // Support SSR columns: [EnNo, Name, Date/Time, ...] OR standard [EnNo, Date/Time, State, Verify]
    for (let i = 1; i < Math.min(parts.length, 5); i++) {
      const combinedMatch = parts[i].match(
        /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})[T\s]+(\d{1,2}:\d{2}(?::\d{2})?)$/
      );
      if (combinedMatch) {
        punchDate = normalizeDateString(combinedMatch[1]);
        punchTime = normalizeTimeHMS(combinedMatch[2]);
        restStartIdx = i + 1;
        break;
      }
      if (i + 1 < parts.length) {
        const d = normalizeDateString(parts[i]);
        const t = normalizeTimeHMS(parts[i + 1]);
        if (d && t) {
          punchDate = d;
          punchTime = t;
          restStartIdx = i + 2;
          break;
        }
      }
    }

    if (!punchDate || !punchTime) continue;

    const rawState = String(parts[restStartIdx] || '').toLowerCase();
    const rawVerify = String(parts[restStartIdx + 1] || '1');
    const punchState = ZK_STATE_MAP[rawState] || 'Auto';
    const verifyMode =
      ZK_VERIFY_MODE_MAP[rawVerify] ||
      (rawVerify && rawVerify.length <= 20 ? rawVerify : 'Fingerprint');

    punches.push({
      enrollId,
      punchDate,
      punchTime,
      punchTimestamp: `${punchDate} ${punchTime}`,
      verifyMode,
      punchState,
      rawLine: rawLine.slice(0, 240),
    });
  }

  return { totalLines: lines.length, punches };
}

// ---------------- Monthly 20-Mark Test Helpers ----------------

export function calculateMonthlyTestGradeAndRemarks(percentage: number): {
  grade: string;
  remarks: string;
} {
  if (percentage >= 90) return { grade: 'A+', remarks: 'Outstanding' };
  if (percentage >= 80) return { grade: 'A', remarks: 'Excellent' };
  if (percentage >= 70) return { grade: 'B+', remarks: 'Very Good' };
  if (percentage >= 60) return { grade: 'B', remarks: 'Good' };
  if (percentage >= 50) return { grade: 'C', remarks: 'Satisfactory' };
  if (percentage >= 33) return { grade: 'D', remarks: 'Needs Practice' };
  return { grade: 'E', remarks: 'Needs Attention' };
}

export function computeStudentMonthlyTestTotals(
  subjects: string[],
  subjectMarks: Record<string, SubjectTestMarkValue>,
  maxPerSubject = MAX_MONTHLY_TEST_MARK
): {
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  remarks: string;
  absentSubjectsCount: number;
  incompleteSubjectsCount: number;
} {
  const safeMax = Math.max(1, Math.min(MAX_MONTHLY_TEST_MARK, Math.round(maxPerSubject)));
  let totalObtained = 0;
  let absentSubjectsCount = 0;
  let incompleteSubjectsCount = 0;
  const totalMax = subjects.length * safeMax;

  for (const subj of subjects) {
    const val = subjectMarks[subj];
    if (val === 'AB') {
      absentSubjectsCount += 1;
    } else if (val === '' || val === null || val === undefined) {
      incompleteSubjectsCount += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      totalObtained += Math.max(0, Math.min(safeMax, val));
    } else {
      incompleteSubjectsCount += 1;
    }
  }

  totalObtained = Math.round(totalObtained * 10) / 10;
  const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
  const { grade, remarks } = calculateMonthlyTestGradeAndRemarks(percentage);
  return {
    totalObtained,
    totalMax,
    percentage,
    grade,
    remarks,
    absentSubjectsCount,
    incompleteSubjectsCount,
  };
}

export function formatMonthLabel(monthKey: string): string {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const idx = Number(m[2]) - 1;
  return `${months[idx] || m[2]} ${m[1]}`;
}

export function buildMonthlyTestWhatsAppSummary(params: {
  schoolName: string;
  test: MonthlyTestRecord;
  mark: MonthlyTestMarkRecord;
  rank?: number;
}): string {
  const { schoolName, test, mark, rank } = params;
  const testLabel = test.testDay === '1' ? '1st Test (1 Tarik)' : '2nd Test (15 Tarik)';
  const lines: string[] = [
    `*${schoolName}*`,
    `Monthly Test Report — ${formatMonthLabel(test.monthKey)} (${testLabel})`,
    `--------------------------------`,
    `Student: *${mark.studentName}*`,
    `Class: ${test.className}${test.section ? ` - ${test.section}` : ''} | Roll No: ${mark.rollNo || '—'}${mark.admissionNo ? ` | Adm No: ${mark.admissionNo}` : ''}`,
    `Test Date: ${test.testDate}`,
    ``,
    `*Subject-wise Marks (Max ${test.maxMarksPerSubject}):*`,
  ];

  for (const subj of test.subjects) {
    const val = mark.subjectMarks[subj];
    const display =
      val === 'AB'
        ? 'AB (Absent)'
        : val === '' || val === undefined
          ? '—'
          : `${val}/${test.maxMarksPerSubject}`;
    lines.push(`• ${subj}: ${display}`);
  }

  lines.push(
    ``,
    `*Total: ${mark.totalObtained} / ${mark.totalMax} (${mark.percentage}%)*`,
    `Grade: *${mark.grade}* — ${mark.teacherRemarks || mark.remarks}${rank ? ` | Rank: #${rank}` : ''}`,
    ``,
    `Thank you,\n${schoolName}`
  );
  return lines.join('\n');
}

export interface ComparisonStudentRow {
  studentId: string;
  studentName: string;
  rollNo: string;
  test1Total: number | null;
  test1Max: number;
  test1Pct: number | null;
  test2Total: number | null;
  test2Max: number;
  test2Pct: number | null;
  totalDiff: number | null;
  pctDiff: number | null;
  subjectDeltas: Record<string, { t1: SubjectTestMarkValue; t2: SubjectTestMarkValue; diff: number | null }>;
}

export function buildTestComparisonData(params: {
  test1: MonthlyTestRecord | null;
  marks1: MonthlyTestMarkRecord[];
  test2: MonthlyTestRecord | null;
  marks2: MonthlyTestMarkRecord[];
  subjects: string[];
}): {
  rows: ComparisonStudentRow[];
  classAvg1: number;
  classAvg2: number;
  classPctDiff: number;
  improvedCount: number;
  declinedCount: number;
} {
  const map1 = new Map(params.marks1.map((m) => [m.studentId, m]));
  const map2 = new Map(params.marks2.map((m) => [m.studentId, m]));
  const studentIds = Array.from(new Set([...map1.keys(), ...map2.keys()]));

  let sum1 = 0;
  let cnt1 = 0;
  let sum2 = 0;
  let cnt2 = 0;
  let improvedCount = 0;
  let declinedCount = 0;

  const rows: ComparisonStudentRow[] = studentIds.map((studentId) => {
    const m1 = map1.get(studentId);
    const m2 = map2.get(studentId);
    const subjectDeltas: ComparisonStudentRow['subjectDeltas'] = {};
    for (const subj of params.subjects) {
      const t1 = m1?.subjectMarks?.[subj] ?? '';
      const t2 = m2?.subjectMarks?.[subj] ?? '';
      const diff =
        typeof t1 === 'number' && typeof t2 === 'number'
          ? Math.round((t2 - t1) * 10) / 10
          : null;
      subjectDeltas[subj] = { t1, t2, diff };
    }

    const t1Total = m1 ? m1.totalObtained : null;
    const t2Total = m2 ? m2.totalObtained : null;
    const t1Pct = m1 ? m1.percentage : null;
    const t2Pct = m2 ? m2.percentage : null;
    if (t1Pct !== null) {
      sum1 += t1Pct;
      cnt1 += 1;
    }
    if (t2Pct !== null) {
      sum2 += t2Pct;
      cnt2 += 1;
    }

    const totalDiff =
      t1Total !== null && t2Total !== null ? Math.round((t2Total - t1Total) * 10) / 10 : null;
    const pctDiff =
      t1Pct !== null && t2Pct !== null ? Math.round((t2Pct - t1Pct) * 10) / 10 : null;
    if (pctDiff !== null) {
      if (pctDiff > 0) improvedCount += 1;
      else if (pctDiff < 0) declinedCount += 1;
    }

    return {
      studentId,
      studentName: m2?.studentName || m1?.studentName || 'Student',
      rollNo: m2?.rollNo || m1?.rollNo || '',
      test1Total: t1Total,
      test1Max: m1?.totalMax || params.test1?.totalMaxMarks || 0,
      test1Pct: t1Pct,
      test2Total: t2Total,
      test2Max: m2?.totalMax || params.test2?.totalMaxMarks || 0,
      test2Pct: t2Pct,
      totalDiff,
      pctDiff,
      subjectDeltas,
    };
  });

  rows.sort((a, b) => {
    const na = Number(a.rollNo);
    const nb = Number(b.rollNo);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.studentName.localeCompare(b.studentName);
  });

  const classAvg1 = cnt1 > 0 ? Math.round((sum1 / cnt1) * 10) / 10 : 0;
  const classAvg2 = cnt2 > 0 ? Math.round((sum2 / cnt2) * 10) / 10 : 0;
  const classPctDiff = cnt1 > 0 && cnt2 > 0 ? Math.round((classAvg2 - classAvg1) * 10) / 10 : 0;

  return { rows, classAvg1, classAvg2, classPctDiff, improvedCount, declinedCount };
}

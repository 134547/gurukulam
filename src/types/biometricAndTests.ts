// Shared TypeScript types and pure logic helpers for:
// 1. ZKTeco LX50 Biometric Staff Attendance (Dual-Time Check-In & Check-Out)
// 2. Bi-Monthly Student Test Reports (1st & 15th, 20-Mark Tests)

export type BiometricConnectionStatus = 'Not Connected' | 'Connected';
export type StaffAttendanceSource = 'Biometric' | 'Face Scan' | 'Manual';
export type StaffDailyStatus =
  | 'Present'
  | 'Late'
  | 'Early Exit'
  | 'Late & Early Exit'
  | 'Half Day / Missing Punch'
  | 'Absent'
  | 'Leave';

export interface BiometricDeviceConfig {
  deviceModel: string;
  connectionMode: string;
  status: BiometricConnectionStatus;
  graceMinutes: number;
  defaultShiftStart: string; // HH:MM
  defaultShiftEnd: string;   // HH:MM
  lastSyncedAt: string;
  lastSyncedBy: string;
  lastBatchCount: number;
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
  checkInTime: string;    // HH:MM or ''
  checkOutTime: string;   // HH:MM or ''
  workingMinutes: number;
  workingHours: string;
  punchCount: number;
  source: StaffAttendanceSource;
  status: StaffDailyStatus;
  isOverridden: boolean;
  overrideReason: string;
  overrideBy: string;
  updatedAt: string;
}

export interface BiometricSyncHistoryRecord {
  id: string;
  deviceModel: string;
  syncMode: 'USB Upload' | 'API Bridge' | 'Manual Sync';
  fileName: string;
  totalLines: number;
  parsedPunches: number;
  matchedPunches: number;
  unmatchedEnrollIds: string[];
  affectedDates: string[];
  status: 'Success' | 'Partial' | 'Failed';
  notes: string;
  syncedBy: string;
  syncedAt: string;
}

export interface BiometricBootstrapPayload {
  config: BiometricDeviceConfig;
  dailyRecords: StaffAttendanceDailyRecord[];
  syncHistory: BiometricSyncHistoryRecord[];
  recentLogs: BiometricLogRecord[];
}

export const DEFAULT_BIOMETRIC_CONFIG: BiometricDeviceConfig = {
  deviceModel: 'ZKTeco LX50',
  connectionMode: 'USB / Local Computer Sync',
  status: 'Not Connected',
  graceMinutes: 15,
  defaultShiftStart: '08:30',
  defaultShiftEnd: '15:00',
  lastSyncedAt: '',
  lastSyncedBy: '',
  lastBatchCount: 0,
};

// ---------------- Bi-Monthly Test Types ----------------

export type MonthlyTestDay = '1' | '15';
export type SubjectTestMarkValue = number | 'AB' | '';

export interface MonthlyTestRecord {
  id: string;
  session: string;
  monthKey: string;          // 'YYYY-MM'
  testDay: MonthlyTestDay;   // '1' | '15'
  testDate: string;          // 'YYYY-MM-01' | 'YYYY-MM-15'
  className: string;
  section: string;
  subjects: string[];
  maxMarksPerSubject: number; // Always 20
  totalMaxMarks: number;
  title: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyTestMarkRecord {
  id: string;
  testId: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  className: string;
  section: string;
  subjectMarks: Record<string, SubjectTestMarkValue>;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  remarks: string;
  absentSubjectsCount: number;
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
}): {
  status: StaffDailyStatus;
  workingMinutes: number;
  workingHours: string;
  punchCount: number;
} {
  const inMin = parseTimeToMinutes(params.checkInTime);
  const outMin = parseTimeToMinutes(params.checkOutTime);
  const schedIn = parseTimeToMinutes(params.scheduledStart) ?? 8 * 60 + 30;
  const schedOut = parseTimeToMinutes(params.scheduledEnd) ?? 15 * 60;
  const grace = Math.max(0, Math.min(120, Math.floor(Number(params.graceMinutes) || 0)));

  if (inMin === null && outMin === null) {
    return { status: 'Absent', workingMinutes: 0, workingHours: '0h 00m', punchCount: 0 };
  }
  if (inMin === null || outMin === null) {
    return {
      status: 'Half Day / Missing Punch',
      workingMinutes: 0,
      workingHours: '—',
      punchCount: 1,
    };
  }

  const workingMinutes = Math.max(0, outMin - inMin);
  const isLate = inMin > schedIn + grace;
  const isEarlyExit = outMin < schedOut;

  let status: StaffDailyStatus = 'Present';
  if (isLate && isEarlyExit) {
    status = 'Late & Early Exit';
  } else if (isLate) {
    status = 'Late';
  } else if (isEarlyExit) {
    status = 'Early Exit';
  }

  return {
    status,
    workingMinutes,
    workingHours: formatWorkingDuration(workingMinutes),
    punchCount: 2,
  };
}

// ---------------- ZKTeco LX50 Log Line Parser ----------------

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
  out: 'Out',
  'check-out': 'Out',
  checkout: 'Out',
};

function normalizeDateString(raw: string): string | null {
  const s = raw.trim();
  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // DD-MM-YYYY or DD/MM/YYYY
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

/**
 * Parses ZKTeco LX50 USB export files (.dat / .txt / .csv):
 * Supported formats:
 *  - ZKTeco attlog.dat (tab/space-separated): `<enroll_id>\t<YYYY-MM-DD HH:MM:SS>\t<state>\t<verify>`
 *  - CSV/TXT with columns: `enroll_id,YYYY-MM-DD HH:MM:SS[,state[,verify]]`
 *  - CSV/TXT with separate date & time: `enroll_id,YYYY-MM-DD,HH:MM:SS[,state[,verify]]`
 */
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
    // Skip obvious CSV headers
    if (/^(enroll[_\s-]?id|user[_\s-]?id|emp[_\s-]?id|staff[_\s-]?id)\b/i.test(rawLine)) {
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

    // Case A: parts[1] contains combined datetime "YYYY-MM-DD HH:MM:SS"
    const combinedMatch = parts[1].match(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})[T\s]+(\d{1,2}:\d{2}(?::\d{2})?)$/);
    if (combinedMatch) {
      punchDate = normalizeDateString(combinedMatch[1]);
      punchTime = normalizeTimeHMS(combinedMatch[2]);
      restStartIdx = 2;
    } else if (parts.length >= 3) {
      // Case B: parts[1] is date, parts[2] is time
      punchDate = normalizeDateString(parts[1]);
      punchTime = normalizeTimeHMS(parts[2]);
      restStartIdx = 3;
    }

    if (!punchDate || !punchTime) continue;

    const rawState = String(parts[restStartIdx] || '').toLowerCase();
    const rawVerify = String(parts[restStartIdx + 1] || '1');
    const punchState = ZK_STATE_MAP[rawState] || 'Auto';
    const verifyMode = ZK_VERIFY_MODE_MAP[rawVerify] || (rawVerify && rawVerify.length <= 20 ? rawVerify : 'Fingerprint');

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
} {
  const safeMax = Math.max(1, Math.min(MAX_MONTHLY_TEST_MARK, Math.round(maxPerSubject)));
  let totalObtained = 0;
  let absentSubjectsCount = 0;
  const totalMax = subjects.length * safeMax;

  for (const subj of subjects) {
    const val = subjectMarks[subj];
    if (val === 'AB') {
      absentSubjectsCount += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      totalObtained += Math.max(0, Math.min(safeMax, val));
    }
  }

  const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
  const { grade, remarks } = calculateMonthlyTestGradeAndRemarks(percentage);
  return {
    totalObtained,
    totalMax,
    percentage,
    grade,
    remarks,
    absentSubjectsCount,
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
    `Class: ${test.className}${test.section ? ` - ${test.section}` : ''} | Roll No: ${mark.rollNo || '—'}`,
    `Test Date: ${test.testDate}`,
    ``,
    `*Subject-wise Marks (Max ${test.maxMarksPerSubject}):*`,
  ];

  for (const subj of test.subjects) {
    const val = mark.subjectMarks[subj];
    const display = val === 'AB' ? 'AB (Absent)' : val === '' || val === undefined ? '—' : `${val}/${test.maxMarksPerSubject}`;
    lines.push(`• ${subj}: ${display}`);
  }

  lines.push(
    ``,
    `*Total: ${mark.totalObtained} / ${mark.totalMax} (${mark.percentage}%)*`,
    `Grade: *${mark.grade}* — ${mark.remarks}${rank ? ` | Rank: #${rank}` : ''}`,
    ``,
    `Thank you,` + `\n${schoolName}`
  );
  return lines.join('\n');
}

import type { PortalSettingsConfig } from './portalSettings.ts';
import type { DepartmentScope, ErpBootstrapPayload, PermissionKey } from './erp.ts';

export type NavTab =
  | 'super-admin'
  | 'dashboard'
  | 'students'
  | 'staff'
  | 'teachers'
  | 'staff-attendance'
  | 'classes'
  | 'subjects'
  | 'syllabus'
  | 'timetable'
  | 'homework'
  | 'attendance'
  | 'examinations'
  | 'monthly-tests'
  | 'results'
  | 'result-view'
  | 'grade'
  | 'upload'
  | 'result-maker'
  | 'hostel'
  | 'approvals'
  | 'reports'
  | 'roles-permissions'
  | 'rank-holders'
  | 'certificates'
  | 'id-cards'
  | 'activity-logs'
  | 'academic-calendar'
  | 'online-admissions'
  | 'videos'
  | 'website-hub'
  | 'profiles'
  | 'student-users'
  | 'teacher-documents'
  | 'settings'
  | 'profile';

export type UserRole = 'super_admin' | 'class_admin';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  assignedClass: string;
  classTeacherName: string;
  photoDataUrl?: string;
  // Extended Staff / RBAC identity (optional for backward compatibility)
  employeeId?: string;
  designation?: string;
  department?: DepartmentScope;
  assignedClasses?: string[];
  assignedSubjects?: string[];
  permissions?: PermissionKey[];
  isDirectorOrPrincipal?: boolean;
  accountType?: 'primary_super_admin' | 'staff' | 'class_admin' | 'fee_controller';
  loginMode?: 'school' | 'fee';
}

export interface ClassAdminAccount {
  id: string;
  username: string;
  name: string;
  assignedClass: string;
  classTeacherName: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GradeValue = 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D';
export type PassStatus = 'Pass' | 'Fail';

export interface SubjectConfig {
  name: string;
  maxMarks: number;
  passMarks: number;
}

export interface SubjectMark {
  name: string;
  maxMarks: number;
  passMarks?: number;
  obtainedMarks: number;
  remarks: string;
}

export interface AttendanceTimeSlot {
  id: string;
  label: string;
  startTime: string; // HH:MM (24h IST)
  endTime: string; // HH:MM (24h IST)
  enabled: boolean;
}

export const DEFAULT_ATTENDANCE_WINDOWS: AttendanceTimeSlot[] = [
  { id: 'morning', label: 'Morning', startTime: '08:30', endTime: '09:00', enabled: true },
  { id: 'afternoon', label: 'Afternoon', startTime: '13:30', endTime: '14:00', enabled: true },
  { id: 'evening', label: 'Evening', startTime: '17:00', endTime: '17:30', enabled: true },
];

export interface SchoolSettings {
  id: string;
  ownerId: string;
  schoolName: string;
  shortName: string;
  motto: string;
  affiliationNo: string;
  address: string;
  defaultSession: string;
  defaultExam: string;
  passPercentage: number;
  attendanceStartTime: string;
  attendanceEndTime: string;
  attendanceTimeEnabled: boolean;
  attendanceWindows?: AttendanceTimeSlot[];
  resultCreationEnabled?: boolean;
  seeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolClass {
  id: string;
  ownerId: string;
  name: string;
  order: number;
  sections: string[];
  defaultSubjects: string[];
  subjectConfigs?: SubjectConfig[];
  hasFixedSubjects?: boolean;
  classTeacher: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  ownerId: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  fatherName: string;
  motherName: string;
  phone: string;
  gender: 'Male' | 'Female' | 'Other';
  session: string;
  status: 'Active' | 'Inactive';
  studentType?: 'School' | 'Hostel';
  admissionDate?: string; // YYYY-MM-DD
  photoDataUrl?: string;
  dob?: string; // YYYY-MM-DD
  bloodGroup?: string;
  address?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRosterStudent {
  id: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
}

export interface TeacherRecord {
  id: string;
  ownerId: string;
  name: string;
  designation: string;
  specialization: string;
  assignedClass: string;
  phone: string;
  email: string;
  qualification: string;
  photoDataUrl?: string;
  teacherShiftStart?: string;
  teacherShiftEnd?: string;
  biometricEnrollId?: string;
  status: 'Active' | 'On Leave' | 'Inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherAttendanceRecord {
  id: string;
  date: string;
  teacherId: string;
  teacherName: string;
  assignedClass: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave';
  verifiedByFace: boolean;
  confidence?: number;
  markedAt: string;
  markedBy: string;
  editedAt?: string;
}

export interface ExaminationRecord {
  id: string;
  ownerId: string;
  name: string;
  session: string;
  examDate: string;
  classesScope: string;
  status: 'Upcoming' | 'Ongoing' | 'Completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResultCardRecord {
  id: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  className: string;
  section: string;
  admissionNo: string;
  rollNo: string;
  fatherName: string;
  motherName: string;
  session: string;
  examName: string;
  subjects: SubjectMark[];
  totalMax: number;
  totalObtained: number;
  percentage: number;
  grade: GradeValue;
  status: PassStatus;
  heightFeet: string;
  weightKg: string;
  uniform: string;
  hair: string;
  nail: string;
  shoes: string;
  attendance: string;
  homeWork: string;
  handWriting: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceEntry {
  studentId: string;
  studentName: string;
  rollNo: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave';
}

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  date: string;
  className: string;
  section: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  totalCount: number;
  entries: AttendanceEntry[];
  markedBy?: string;
  editedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  actorName: string;
  action: string;
  module: string;
  details: string;
  createdAt?: unknown;
}

export interface UploadedResultPdfRecord {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  uploadedBy: string;
  studentId: string;
  studentName: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  fatherName: string;
  motherName: string;
  examName: string;
  session: string;
  resultId: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: GradeValue;
  status: PassStatus;
  subjectsCount: number;
}

export type FeePaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Other';

export interface ClassFeeConfig {
  className: string;
  monthlyFee: number;
  quarterlyFee?: number;
  annualFee: number;
  totalFee: number;
  notes?: string;
  updatedAt?: string;
}

export interface FeePaymentEntry {
  id: string;
  amount: number;
  date: string;
  monthLabel: string;
  mode: FeePaymentMode;
  receiptNo?: string;
  reference?: string;
  rollNo?: string;
  remainingBalanceAfter?: number;
  verified?: boolean;
  note?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface StudentFeeRecord {
  studentId: string;
  customTotalFee: number | null;
  discount: number;
  paidAmount: number;
  note?: string;
  payments: FeePaymentEntry[];
  updatedAt?: string;
}

export type SyllabusTerm = 'Term 1' | 'Half Yearly' | 'Term 2' | 'Final Exam' | 'Annual';
export type SyllabusStatus = 'Pending' | 'In Progress' | 'Completed';

export interface SyllabusEntry {
  id: string;
  className: string;
  subject: string;
  unitNo: string;
  chapterTitle: string;
  topics: string;
  term: SyllabusTerm;
  targetMonth: string;
  bookName: string;
  periodsRequired: number;
  status: SyllabusStatus;
  teacherName: string;
  remarks: string;
  session: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface SchoolBootstrapData {
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
  attendanceRoster: AttendanceRosterStudent[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  logs: ActivityLogRecord[];
  classAdmins: ClassAdminAccount[];
  classFees?: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  syllabus?: SyllabusEntry[];
  portalSettings?: PortalSettingsConfig;
  erp?: ErpBootstrapPayload;
}

export const DEFAULT_SUBJECT_NAMES: string[] = [
  'English',
  'Hindi',
  'Maths',
  'Sanskrit',
  'Science',
  'Social Science',
  'Computer',
  'G.K',
  'E.V.S',
  'Art',
  'P.T',
];

export const DEFAULT_CLASS_NAMES: string[] = [
  'NURSERY',
  'CLASS L.K.G',
  'CLASS U.K.G',
  'CLASS 1',
  'CLASS 2',
  'CLASS 3',
  'CLASS 4',
  'CLASS 5',
  'CLASS 6',
  'CLASS 7',
  'CLASS 8',
  'CLASS 9',
  'CLASS 10',
];

export const DEFAULT_SECTIONS = ['A', 'B', 'C', 'D'];

export const STANDARD_EXAMS: string[] = [
  'MIDDLE EXAMINATION',
  'HALF YEARLY EXAMINATION',
  'FINAL YEAR EXAMINATION',
];

export const ALL_GRADES: GradeValue[] = ['A+', 'A', 'B+', 'B', 'C', 'D'];

export const DEFAULT_SCHOOL_SETTINGS: Omit<SchoolSettings, 'id' | 'ownerId'> = {
  schoolName: 'Swami Vivekanand Gurukulam Residential School',
  shortName: 'SV Gurukulam',
  motto: 'विद्या ददाति विनयम्',
  affiliationNo: '1518002',
  address: 'Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand',
  defaultSession: '2026-27',
  defaultExam: 'HALF YEARLY EXAMINATION',
  passPercentage: 33,
  attendanceStartTime: '08:30',
  attendanceEndTime: '17:30',
  attendanceTimeEnabled: true,
  attendanceWindows: DEFAULT_ATTENDANCE_WINDOWS,
  resultCreationEnabled: true,
  seeded: false,
};

export function calculateGrade(percentage: number): GradeValue {
  if (percentage >= 80) return 'A+';
  if (percentage >= 70) return 'A';
  if (percentage >= 60) return 'B+';
  if (percentage >= 50) return 'B';
  if (percentage >= 40) return 'C';
  return 'D';
}

export function calculateSubjectGrade(obtained: number, max: number): GradeValue | '' {
  if (max <= 0) return '';
  const pct = (obtained / max) * 100;
  return calculateGrade(pct);
}

export function getSubjectPassMarks(
  max: number,
  passPercentage = 33,
  customPassMarks?: number
): number {
  if (
    customPassMarks !== undefined &&
    Number.isFinite(customPassMarks) &&
    customPassMarks >= 0
  ) {
    return max > 0 ? Math.min(max, Math.round(customPassMarks * 100) / 100) : 0;
  }
  if (max <= 0) return 0;
  if (max === 100) return passPercentage;
  if (max === 50 && passPercentage === 33) return 17;
  return Math.ceil((passPercentage / 100) * max);
}

export function isSubjectPassing(
  obtained: number,
  max: number,
  passPercentage = 33,
  customPassMarks?: number
): boolean {
  if (max <= 0) return true;
  const required = getSubjectPassMarks(max, passPercentage, customPassMarks);
  return obtained >= required;
}

export function getSubjectPassFailLabel(
  sub: SubjectMark,
  passPercentage = 33,
  hasAnyScore = false
): PassStatus | '' {
  if (sub.maxMarks <= 0) return '';
  if (!hasAnyScore && sub.obtainedMarks === 0) return '';
  return isSubjectPassing(sub.obtainedMarks, sub.maxMarks, passPercentage, sub.passMarks)
    ? 'Pass'
    : 'Fail';
}

export function computeResultTotals(
  subjects: SubjectMark[],
  passPercentage = 33
): {
  totalMax: number;
  totalObtained: number;
  percentage: number;
  grade: GradeValue;
  status: PassStatus;
  failedSubjectsCount: number;
} {
  let totalMax = 0;
  let totalObtained = 0;
  let failedSubjectsCount = 0;
  let hasCustomSubjectPass = false;

  for (const sub of subjects) {
    const max = Number.isFinite(sub.maxMarks) ? Math.max(0, sub.maxMarks) : 0;
    const obt = Number.isFinite(sub.obtainedMarks) ? Math.max(0, sub.obtainedMarks) : 0;
    if (sub.passMarks !== undefined && Number.isFinite(sub.passMarks)) {
      hasCustomSubjectPass = true;
    }
    totalMax += max;
    totalObtained += obt;
    if (max > 0 && !isSubjectPassing(obt, max, passPercentage, sub.passMarks)) {
      failedSubjectsCount += 1;
    }
  }
  const rawPct = totalMax > 0 ? (totalObtained / totalMax) * 100 : 0;
  const percentage = Math.min(100, Math.max(0, Math.round(rawPct * 100) / 100));
  const grade = calculateGrade(percentage);
  const status: PassStatus =
    totalMax > 0 &&
    failedSubjectsCount === 0 &&
    (hasCustomSubjectPass || percentage >= passPercentage)
      ? 'Pass'
      : 'Fail';
  return { totalMax, totalObtained, percentage, grade, status, failedSubjectsCount };
}

export function getClassSubjectConfigs(
  className: string,
  classes: SchoolClass[],
  defaultPassPct = 33
): { configs: SubjectConfig[]; isFixed: boolean } {
  const norm = normalizeClassName(className);
  const found = classes.find((c) => normalizeClassName(c.name) === norm);
  if (found?.hasFixedSubjects && Array.isArray(found.subjectConfigs) && found.subjectConfigs.length > 0) {
    return {
      configs: found.subjectConfigs.map((s) => ({
        name: s.name,
        maxMarks: s.maxMarks,
        passMarks: s.passMarks,
      })),
      isFixed: true,
    };
  }
  if (found && Array.isArray(found.defaultSubjects) && found.defaultSubjects.length > 0) {
    return {
      configs: found.defaultSubjects.map((name) => ({
        name,
        maxMarks: 100,
        passMarks: getSubjectPassMarks(100, defaultPassPct),
      })),
      isFixed: false,
    };
  }
  return {
    configs: DEFAULT_SUBJECT_NAMES.map((name) => ({
      name,
      maxMarks: 100,
      passMarks: getSubjectPassMarks(100, defaultPassPct),
    })),
    isFixed: false,
  };
}

export function normalizeClassName(raw: string | undefined | null): string {
  const cleaned = (raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return 'CLASS 1';
  if (/^NURS/.test(cleaned) || cleaned === 'NUR') return 'NURSERY';
  if (/L\.?\s*K\.?\s*G/.test(cleaned)) return 'CLASS L.K.G';
  if (/U\.?\s*K\.?\s*G/.test(cleaned)) return 'CLASS U.K.G';

  const romanMap: Record<string, string> = {
    I: '1',
    II: '2',
    III: '3',
    IV: '4',
    V: '5',
    VI: '6',
    VII: '7',
    VIII: '8',
    IX: '9',
    X: '10',
  };

  const numMatch = cleaned.match(/(?:CLASS|STD|GRADE|CLS)?[\s._-]*(\d{1,2})(?:ST|ND|RD|TH)?$/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    if (num >= 1 && num <= 12) return `CLASS ${num}`;
  }

  const romanMatch = cleaned.match(/(?:CLASS|STD|GRADE|CLS)?[\s._-]*(X|IX|VIII|VII|VI|V|IV|III|II|I)$/);
  if (romanMatch && romanMap[romanMatch[1]]) {
    return `CLASS ${romanMap[romanMatch[1]]}`;
  }

  return cleaned.slice(0, 50);
}

export function getCurrentIstTime24(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const hh = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    const mm = (parts.find((p) => p.type === 'minute')?.value ?? '00').padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    // Fallback to UTC+05:30 offset calculation
    const istMs = now.getTime() + 330 * 60_000;
    const d = new Date(istMs);
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export function formatTime12h(hhmm: string): string {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return hhmm;
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${suffix}`;
}

export function sanitizeAttendanceWindows(raw: unknown): AttendanceTimeSlot[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_ATTENDANCE_WINDOWS.map((s) => ({ ...s }));
  }
  const clean: AttendanceTimeSlot[] = [];
  for (let i = 0; i < Math.min(raw.length, 8); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const start = /^\d{2}:\d{2}$/.test(String(item.startTime || ''))
      ? String(item.startTime)
      : DEFAULT_ATTENDANCE_WINDOWS[i]?.startTime || '08:30';
    const end = /^\d{2}:\d{2}$/.test(String(item.endTime || ''))
      ? String(item.endTime)
      : DEFAULT_ATTENDANCE_WINDOWS[i]?.endTime || '09:00';
    const label = sanitizeStr(String(item.label || ''), 40) || `Session ${i + 1}`;
    const id = sanitizeStr(String(item.id || ''), 40) || `slot_${i + 1}`;
    clean.push({
      id,
      label,
      startTime: start,
      endTime: end,
      enabled: item.enabled !== false,
    });
  }
  return clean.length > 0 ? clean : DEFAULT_ATTENDANCE_WINDOWS.map((s) => ({ ...s }));
}

export interface AttendanceWindowEvaluation {
  open: boolean;
  currentTime: string; // HH:MM (IST)
  currentTime12h: string; // e.g. '8:45 AM IST'
  activeSlot: AttendanceTimeSlot | null;
  enabledSlots: AttendanceTimeSlot[];
  allSlots: AttendanceTimeSlot[];
  summaryText: string;
}

export function evaluateAttendanceWindows(
  windows: AttendanceTimeSlot[] | undefined,
  enabled: boolean,
  _fallbackStart?: string,
  _fallbackEnd?: string,
  now = new Date()
): AttendanceWindowEvaluation {
  const currentTime = getCurrentIstTime24(now);
  const currentTime12h = `${formatTime12h(currentTime)} IST`;
  const allSlots = sanitizeAttendanceWindows(windows);
  const enabledSlots = allSlots.filter((s) => s.enabled);
  const summaryText =
    enabledSlots.length > 0
      ? enabledSlots
          .map((s) => `${s.label}: ${formatTime12h(s.startTime)} – ${formatTime12h(s.endTime)}`)
          .join(' · ')
      : 'No active slots configured';

  if (!enabled) {
    return {
      open: true,
      currentTime,
      currentTime12h,
      activeSlot: null,
      enabledSlots,
      allSlots,
      summaryText: 'Always Open',
    };
  }

  let activeSlot: AttendanceTimeSlot | null = null;
  for (const slot of enabledSlots) {
    const inside =
      slot.startTime <= slot.endTime
        ? currentTime >= slot.startTime && currentTime <= slot.endTime
        : currentTime >= slot.startTime || currentTime <= slot.endTime;
    if (inside) {
      activeSlot = slot;
      break;
    }
  }

  return {
    open: Boolean(activeSlot),
    currentTime,
    currentTime12h,
    activeSlot,
    enabledSlots,
    allSlots,
    summaryText,
  };
}

export function isWithinAttendanceWindow(
  startTime: string,
  endTime: string,
  enabled: boolean,
  now = new Date(),
  windows?: AttendanceTimeSlot[]
): { open: boolean; currentTime: string; currentTime12h: string; activeSlot: AttendanceTimeSlot | null; summaryText: string } {
  const res = evaluateAttendanceWindows(windows, enabled, startTime, endTime, now);
  return {
    open: res.open,
    currentTime: res.currentTime,
    currentTime12h: res.currentTime12h,
    activeSlot: res.activeSlot,
    summaryText: res.summaryText,
  };
}

export function getAllAvailableClasses(classes: SchoolClass[]): string[] {
  if (classes.length === 0) return DEFAULT_CLASS_NAMES;
  const set = new Set<string>(classes.map((c) => c.name));
  for (const name of DEFAULT_CLASS_NAMES) {
    set.add(name);
  }
  return Array.from(set);
}

export function sanitizeStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function formatFirestoreDate(ts: unknown): string {
  if (!ts) return 'Just now';
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return String(ts);
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIstTodayIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return todayIsoDate();
}

export function parseDateLikeToIso(raw: unknown): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix) return isoPrefix[1];
  const dmyMatch = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const monStr = dmyMatch[2].slice(0, 3).toLowerCase();
    const year = Number(dmyMatch[3]);
    const monMap: Record<string, number> = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12,
    };
    const month = monMap[monStr];
    if (month && day >= 1 && day <= 31 && year >= 1990 && year <= 2100) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return undefined;
}

export function findAllMatchingStudentResults(
  student: StudentRecord,
  results: ResultCardRecord[],
  examName?: string
): ResultCardRecord[] {
  const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
  const normExam = examName?.trim().toUpperCase();
  const normClass = normalizeClassName(student.className);
  const normRoll = norm(student.rollNo);
  const normName = norm(student.name);
  const normFather = norm(student.fatherName);

  return results.filter((r) => {
    if (normExam && r.examName.trim().toUpperCase() !== normExam) {
      return false;
    }
    if (r.studentId && r.studentId === student.id) {
      return true;
    }
    if (normalizeClassName(r.className) !== normClass) {
      return false;
    }
    const rName = norm(r.studentName);
    const rFather = norm(r.fatherName);
    if (normName && rName === normName) {
      if (normFather && rFather && normFather !== rFather) {
        return false;
      }
      return true;
    }
    if (normRoll && norm(r.rollNo) === normRoll && (!normName || !rName || rName === normName)) {
      return true;
    }
    return false;
  });
}

export function findMatchingStudentResult(
  student: StudentRecord,
  results: ResultCardRecord[],
  examName?: string
): ResultCardRecord | undefined {
  return findAllMatchingStudentResults(student, results, examName)[0];
}

export const REPORT_CARD_HEADER_URL = '/assets/report-card/header-banner.png';
export const REPORT_CARD_FOOTER_URL = '/assets/report-card/footer-banner.png';
export const SCHOOL_EMBLEM_URL = '/assets/aistudio/logo_of_gurukulam_1345_e918c5d7.png';
export const SWAMI_PORTRAIT_URL = '/assets/report-card/swami.png';

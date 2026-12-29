import type {
  ResultCardRecord,
  SchoolSettings,
  StudentRecord,
} from './school.ts';
import type { HomeworkRecord, TimetableSlot } from './erp.ts';
import type { AcademicCalendarEvent } from './academicCalendar.ts';
import type { VideoCategory, VideoScope, VideoSourceType } from './videos.ts';

export interface StudentAccountDirectoryEntry {
  studentId: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  fatherName: string;
  phone: string;
  photoDataUrl: string;
  status: 'Active' | 'Inactive';
  username: string;
  password: string; // Decrypted server-side ONLY for authorized Super Admin / own Class Teacher
  defaultPassword: string;
  isCustomPassword: boolean;
  active: boolean;
  lastLoginAt?: string;
  passwordUpdatedAt?: string;
}

export interface StudentAuthUser {
  studentId: string;
  username: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  photoDataUrl?: string;
  accountType: 'student';
  isCustomPassword?: boolean;
}

export interface StudentAttendanceLogItem {
  date: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave';
}

export interface StudentAchievementItem {
  id: string;
  title: string;
  subtitle: string;
  badge: 'Gold' | 'Silver' | 'Bronze' | 'Merit' | 'Attendance' | 'Certificate';
  date?: string;
  metric?: string;
}

export interface StudentPortalVideoItem {
  id: string;
  title: string;
  description: string;
  scope: VideoScope;
  className: string;
  subject: string;
  category: VideoCategory;
  sourceType: VideoSourceType;
  videoUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  uploadedBy: string;
  createdAt: string;
}

export interface StudentPortalFeeSummary {
  monthlyFee: number;
  annualFee: number;
  totalFee: number;
  paidAmount: number;
  dueAmount: number;
  status: string;
  hostelAllocated: boolean;
  hostelRoom?: string;
  hostelFeeDue?: number;
  payments: Array<{
    date: string;
    amount: number;
    mode: string;
    receiptNo?: string;
    note?: string;
  }>;
}

export interface StudentUploadedResultPdfSummary {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  uploadedBy: string;
  examName: string;
  session: string;
  resultId: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  status: string;
}

export interface StudentChatSettings {
  globalEnabled: boolean;
  /** Per-class override keyed by normalized uppercase class name (true = allow, false = block) */
  classOverrides: Record<string, boolean>;
  updatedBy?: string;
  updatedAt?: string;
}

export interface StudentChatClassmate {
  studentId: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
  photoDataUrl: string;
}

export type StudentChatType = 'group' | 'direct';

export interface StudentChatMessage {
  id: string;
  className: string;
  classKey: string;
  chatType: StudentChatType;
  conversationKey: string;
  senderId: string;
  senderRole: 'student' | 'staff';
  senderName: string;
  senderLabel?: string;
  senderPhotoUrl?: string;
  senderRollNo?: string;
  recipientId?: string;
  recipientName?: string;
  text: string;
  createdAt: string;
}

export interface StudentPortalPayload {
  profile: StudentRecord & {
    username: string;
    isCustomPassword: boolean;
    lastLoginAt?: string;
    passwordUpdatedAt?: string;
  };
  schoolSettings: Pick<
    SchoolSettings,
    | 'schoolName'
    | 'shortName'
    | 'motto'
    | 'address'
    | 'defaultSession'
    | 'defaultExam'
    | 'affiliationNo'
    | 'passPercentage'
  >;
  attendance: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    total: number;
    percentage: number;
    recent: StudentAttendanceLogItem[];
  };
  results: ResultCardRecord[];
  uploadedResultPdfs: StudentUploadedResultPdfSummary[];
  resultsPublished?: boolean;
  resultsTabEnabled?: boolean;
  chatEnabled: boolean;
  achievements: StudentAchievementItem[];
  videos: StudentPortalVideoItem[];
  homework: HomeworkRecord[];
  timetable: TimetableSlot[];
  upcomingEvents: AcademicCalendarEvent[];
  fees: StudentPortalFeeSummary;
}

const LEADING_HONORIFICS = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'dr',
  'md',
  'mohd',
  'mohammad',
  'muhammad',
  'shri',
  'smt',
  'master',
]);

/**
 * Extracts ONLY the student's first name (removes surnames/titles like Kumar, Ansari, Chaudhary).
 * Example: "Abhay Kumar" -> "abhay", "Md. Rahul Ansari" -> "rahul", "Anjali Chaudhary" -> "anjali"
 */
export function extractStudentFirstName(name: string): string {
  const parts = String(name || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'student';
  // If first token is a common prefix honorific (like "Mr." or "Md.") and there's a real name after it, skip it.
  if (parts.length >= 2 && LEADING_HONORIFICS.has(parts[0])) {
    return parts[1].slice(0, 24);
  }
  return parts[0].slice(0, 24);
}

/**
 * Normalizes a student's first name into a clean login username (no title/surname).
 * Example: "Abhay Kumar" -> "abhay"
 */
export function buildBaseStudentUsername(name: string): string {
  const first = extractStudentFirstName(name);
  if (first.length >= 2) return first;
  return first ? `${first}stu` : 'student';
}

/**
 * Builds a unique username from the student's first name, adding admission digits or numeric suffix only if taken.
 */
export function buildUniqueStudentUsername(
  name: string,
  admissionNo: string,
  taken: Set<string>
): string {
  const base = buildBaseStudentUsername(name);
  if (!taken.has(base)) return base;

  const admClean = String(admissionNo || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (admClean) {
    const withAdm2 = `${base}${admClean.slice(0, 2)}`;
    if (!taken.has(withAdm2)) return withAdm2;
    const withAdmFull = `${base}${admClean.slice(0, 6)}`;
    if (!taken.has(withAdmFull)) return withAdmFull;
  }

  let n = 2;
  while (taken.has(`${base}${n}`)) {
    n += 1;
  }
  return `${base}${n}`;
}

/**
 * Default password rule requested by the school:
 * Student's first-name username + first 2 alphanumeric characters of admission number.
 * Example: name "Abhay Kumar", admissionNo "564/2026" -> "abhay56"
 */
export function buildDefaultStudentPassword(name: string, admissionNo: string): string {
  const first = buildBaseStudentUsername(name);
  const admChars = String(admissionNo || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const first2 = (admChars || '00').slice(0, 2).padEnd(2, '0');
  return `${first}${first2}`;
}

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

export interface StudentPortalPayload {
  profile: StudentRecord & {
    username: string;
    isCustomPassword: boolean;
    lastLoginAt?: string;
    passwordUpdatedAt?: string;
  };
  schoolSettings: Pick<
    SchoolSettings,
    'schoolName' | 'shortName' | 'motto' | 'address' | 'defaultSession' | 'affiliationNo'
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
  achievements: StudentAchievementItem[];
  videos: StudentPortalVideoItem[];
  homework: HomeworkRecord[];
  timetable: TimetableSlot[];
  upcomingEvents: AcademicCalendarEvent[];
  fees: StudentPortalFeeSummary;
}

/**
 * Normalizes a student's name into a clean login username (lowercase alphanumeric).
 * Example: "Rahul Kumar" -> "rahulkumar"
 */
export function buildBaseStudentUsername(name: string): string {
  const cleaned = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (cleaned.length >= 2) return cleaned.slice(0, 32);
  return cleaned ? `${cleaned}stu` : 'student';
}

/**
 * Builds a unique username from the student's name, adding admission digits or numeric suffix if taken.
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
 * First 4 letters of student's name + first 2 alphanumeric characters of admission number.
 * Example: name "Rahul Kumar", admissionNo "564/2026" -> "rahu56"
 */
export function buildDefaultStudentPassword(name: string, admissionNo: string): string {
  const alphaOnly = String(name || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  const nameFallback = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const first4 = (alphaOnly || nameFallback || 'stud').slice(0, 4);

  const admChars = String(admissionNo || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const first2 = (admChars || '00').slice(0, 2).padEnd(2, '0');

  return `${first4}${first2}`;
}

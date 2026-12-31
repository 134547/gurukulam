import * as XLSX from 'xlsx';
import {
  AttendanceRecord,
  AuthUser,
  ClassAdminAccount,
  ClassFeeConfig,
  ExaminationRecord,
  FeePaymentEntry,
  FeePaymentMode,
  normalizeClassName,
  ResultCardRecord,
  sanitizeStr,
  SchoolBootstrapData,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  SubjectConfig,
  SyllabusEntry,
  SyllabusStatus,
  TeacherAttendanceRecord,
  TeacherRecord,
  UploadedResultPdfRecord,
} from '../types/school';
import type { PortalSettingsConfig, SettingsModuleKey } from '../types/portalSettings';
import type { ModulePermissionKey, StoredModulePermissions } from '../types/modulePermissions';

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function buildHttpFallbackError(status: number, url: string, rawText: string): string {
  console.error(`[API Error] ${status} on ${url}:`, rawText.slice(0, 300));
  if (status === 413) {
    return 'Uploaded file or data is too large. Please choose a smaller file and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Server is temporarily busy or unreachable. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'Server encountered an unexpected error while processing your request. Please try again.';
  }
  return `Unable to complete the request (HTTP ${status}). Please try again.`;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 25000, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: fetchOptions.signal || controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. The server took too long to respond — please try again.');
    }
    console.error(`[Network Error] ${fetchOptions.method || 'GET'} ${url}:`, err);
    throw new Error('Network connection failed. Please check your internet or server connection and try again.');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const serverMsg = typeof json.error === 'string' && json.error.trim() ? json.error.trim() : '';
    throw new Error(serverMsg || buildHttpFallbackError(res.status, url, text));
  }
  return json as T;
}

export interface PublicOverviewResponse {
  settings: Pick<
    SchoolSettings,
    | 'schoolName'
    | 'shortName'
    | 'motto'
    | 'affiliationNo'
    | 'address'
    | 'defaultSession'
    | 'defaultExam'
    | 'passPercentage'
  >;
  stats: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    totalResults: number;
    passRate: number;
  };
  classes: string[];
  exams: Array<{
    id: string;
    name: string;
    session: string;
    examDate: string;
    classesScope: string;
    status: 'Upcoming' | 'Ongoing' | 'Completed';
  }>;
  onlineAdmissionOpen?: boolean;
  studentLoginEnabled?: boolean;
}

export function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  return apiRequest<PublicOverviewResponse>('/api/public/overview');
}

export interface AuthStatusResponse {
  needsSuperAdminSetup: boolean;
  defaultUsername: string;
  defaultName: string;
  schoolName: string;
  studentLoginEnabled?: boolean;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export async function setupSuperAdmin(payload: {
  username: string;
  name: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup-super-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginWithPassword(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginToFeePortal(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/fee-login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function logoutApi(): Promise<void> {
  if (!memoryAuthToken) return;
  try {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  } catch {
    // Always proceed with local sign-out even if the network or token already expired
  } finally {
    setAuthToken(null);
  }
}

export function changeOwnPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateOwnProfilePhotoApi(
  photoDataUrl: string
): Promise<{ ok: boolean; photoDataUrl: string }> {
  return apiRequest<{ ok: boolean; photoDataUrl: string }>('/api/auth/profile-photo', {
    method: 'PUT',
    body: JSON.stringify({ photoDataUrl }),
  });
}

export function fetchSchoolBootstrap(): Promise<SchoolBootstrapData> {
  return apiRequest<SchoolBootstrapData>('/api/school/bootstrap');
}

export function saveSchoolSettingsApi(
  data: Omit<SchoolSettings, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ settings: SchoolSettings }> {
  return apiRequest<{ settings: SchoolSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export function setResultCreationEnabledApi(
  enabled: boolean
): Promise<{ resultCreationEnabled: boolean }> {
  return apiRequest<{ resultCreationEnabled: boolean }>('/api/settings/result-creation', {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  });
}

export function createClassAdminApi(payload: {
  username: string;
  password: string;
  assignedClass: string;
  classTeacherName: string;
}): Promise<{ admin: ClassAdminAccount }> {
  return apiRequest<{ admin: ClassAdminAccount }>('/api/admins', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateClassAdminApi(
  id: string,
  payload: {
    username?: string;
    assignedClass?: string;
    classTeacherName?: string;
    active?: boolean;
    password?: string;
  }
): Promise<{ admin: ClassAdminAccount }> {
  return apiRequest<{ admin: ClassAdminAccount }>(`/api/admins/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteClassAdminApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/admins/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveClassApi(
  id: string | null,
  data: Omit<SchoolClass, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ schoolClass: SchoolClass }> {
  return apiRequest<{ schoolClass: SchoolClass }>('/api/classes', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
}

export function deleteClassApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/classes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveClassSubjectsApi(payload: {
  className: string;
  subjects: SubjectConfig[];
  copyToClasses?: string[];
}): Promise<{ updatedClasses: SchoolClass[] }> {
  return apiRequest<{ updatedClasses: SchoolClass[] }>('/api/subjects/class', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export interface ExtractedStudentDraft {
  name: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  fatherName: string;
  motherName: string;
  phone: string;
  gender: 'Male' | 'Female' | 'Other';
}

export type SaveStudentPayload = Omit<
  StudentRecord,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
> & {
  studentType?: 'School' | 'Hostel';
  hostelRoomId?: string;
  hostelBedNo?: string;
  hostelMonthlyFee?: number;
};

export function saveStudentApi(
  id: string | null,
  data: SaveStudentPayload
): Promise<{ student: StudentRecord }> {
  return apiRequest<{ student: StudentRecord }>('/api/students', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
}

export function updateStudentPhotoApi(
  id: string,
  photoDataUrl: string
): Promise<{ ok: boolean; photoDataUrl: string }> {
  return apiRequest<{ ok: boolean; photoDataUrl: string }>(
    `/api/students/${encodeURIComponent(id)}/photo`,
    {
      method: 'POST',
      body: JSON.stringify({ photoDataUrl }),
    }
  );
}

export function bulkImportStudentsApi(
  students: ExtractedStudentDraft[]
): Promise<{ importedCount: number; skippedOtherClass: number; students: StudentRecord[] }> {
  return apiRequest<{ importedCount: number; skippedOtherClass: number; students: StudentRecord[] }>(
    '/api/students/bulk',
    {
      method: 'POST',
      body: JSON.stringify({ students }),
    }
  );
}

export function deleteStudentApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/students/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function bulkDeleteStudentsApi(payload: {
  ids?: string[];
  deleteAll?: boolean;
  className?: string;
}): Promise<{ ok: boolean; deletedCount: number }> {
  return apiRequest<{ ok: boolean; deletedCount: number }>('/api/students/bulk-delete', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function extractStudentsFromFileApi(payload: {
  mimeType: string;
  base64Data: string;
  fileName: string;
}): Promise<{ students: ExtractedStudentDraft[] }> {
  return apiRequest<{ students: ExtractedStudentDraft[] }>('/api/extract-students', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveTeacherApi(
  id: string | null,
  data: Omit<TeacherRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ teacher: TeacherRecord }> {
  return apiRequest<{ teacher: TeacherRecord }>('/api/teachers', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
}

export function deleteTeacherApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/teachers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function verifyTeacherFaceApi(payload: {
  teacherId: string;
  capturedImageBase64: string;
}): Promise<{
  verified: boolean;
  confidence: number;
  reason: string;
  record?: TeacherAttendanceRecord;
}> {
  return apiRequest('/api/verify-teacher-face', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function editTeacherAttendanceApi(
  id: string,
  status: 'Present' | 'Absent' | 'Late'
): Promise<{ record: TeacherAttendanceRecord }> {
  return apiRequest<{ record: TeacherAttendanceRecord }>(
    `/api/teacher-attendance/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }
  );
}

export function saveManualTeacherAttendanceApi(payload: {
  teacherId: string;
  date: string;
  status: 'Present' | 'Absent' | 'Late';
}): Promise<{ record: TeacherAttendanceRecord }> {
  return apiRequest<{ record: TeacherAttendanceRecord }>('/api/teacher-attendance', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteTeacherAttendanceApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/teacher-attendance/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveExamApi(
  id: string | null,
  data: Omit<ExaminationRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ exam: ExaminationRecord }> {
  return apiRequest<{ exam: ExaminationRecord }>('/api/exams', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
}

export function deleteExamApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/exams/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveResultCardApi(
  id: string | null,
  data: Omit<ResultCardRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ result: ResultCardRecord }> {
  return apiRequest<{ result: ResultCardRecord }>('/api/results', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
}

export function deleteResultCardApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/results/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function recalculateRollNumbersApi(
  className?: string
): Promise<{ ok: boolean; updatedResults: number; updatedStudents: number }> {
  return apiRequest<{ ok: boolean; updatedResults: number; updatedStudents: number }>(
    '/api/results/recalculate-rolls',
    {
      method: 'POST',
      body: JSON.stringify(className ? { className } : {}),
    }
  );
}

export function saveAttendanceApi(
  data: Omit<AttendanceRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { isEdit?: boolean }
): Promise<{ record: AttendanceRecord }> {
  return apiRequest<{ record: AttendanceRecord }>('/api/attendance', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function deleteAttendanceApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/attendance/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function seedSampleDataApi(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/admin/seed-sample', { method: 'POST' });
}

export function resetAllDataApi(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/admin/reset-data', { method: 'POST' });
}

export function saveClassFeesApi(
  items: Array<{
    className: string;
    monthlyFee: number;
    annualFee: number;
    totalFee: number;
    notes?: string;
  }>
): Promise<{ classFees: ClassFeeConfig[] }> {
  return apiRequest<{ classFees: ClassFeeConfig[] }>('/api/fees/class', {
    method: 'PUT',
    body: JSON.stringify({ items }),
  });
}

export function recordStudentFeePaymentApi(payload: {
  studentId: string;
  amount: number;
  date: string;
  monthLabel: string;
  mode: FeePaymentMode;
  receiptNo?: string;
  reference?: string;
  verified?: boolean;
  note?: string;
  customTotalFee?: number | null;
  discount?: number;
  planNote?: string;
}): Promise<{ record: StudentFeeRecord; payment: FeePaymentEntry }> {
  return apiRequest<{ record: StudentFeeRecord; payment: FeePaymentEntry }>('/api/fees/payment', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateStudentFeePlanApi(
  studentId: string,
  payload: {
    customTotalFee: number | null;
    discount: number;
    note?: string;
  }
): Promise<{ record: StudentFeeRecord }> {
  return apiRequest<{ record: StudentFeeRecord }>(
    `/api/fees/student/${encodeURIComponent(studentId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export function deleteStudentFeePaymentApi(
  studentId: string,
  paymentId: string
): Promise<{ ok: boolean; record: StudentFeeRecord | null }> {
  return apiRequest<{ ok: boolean; record: StudentFeeRecord | null }>(
    `/api/fees/payment/${encodeURIComponent(studentId)}/${encodeURIComponent(paymentId)}`,
    {
      method: 'DELETE',
    }
  );
}

export function savePortalSettingsApi(payload: {
  moduleKey: SettingsModuleKey | 'all';
  data?: unknown;
  settings?: PortalSettingsConfig;
}): Promise<{ portalSettings: PortalSettingsConfig; settings: SchoolSettings }> {
  return apiRequest<{ portalSettings: PortalSettingsConfig; settings: SchoolSettings }>(
    '/api/portal-settings',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export function resetPortalSettingsApi(
  moduleKey: SettingsModuleKey | 'all'
): Promise<{ portalSettings: PortalSettingsConfig }> {
  return apiRequest<{ portalSettings: PortalSettingsConfig }>('/api/portal-settings/reset', {
    method: 'POST',
    body: JSON.stringify({ moduleKey }),
  });
}

export function fetchSchoolBackupApi(): Promise<Record<string, unknown>> {
  return apiRequest<Record<string, unknown>>('/api/portal-settings/backup', {
    method: 'GET',
  });
}

export function saveSyllabusEntryApi(
  payload: Omit<SyllabusEntry, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }
): Promise<{ entry: SyllabusEntry }> {
  return apiRequest<{ entry: SyllabusEntry }>('/api/syllabus', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveSyllabusBulkApi(
  entries: Array<Omit<SyllabusEntry, 'id' | 'updatedAt' | 'updatedBy'> & { id?: string }>
): Promise<{ entries: SyllabusEntry[]; count: number }> {
  return apiRequest<{ entries: SyllabusEntry[]; count: number }>('/api/syllabus/bulk', {
    method: 'POST',
    body: JSON.stringify({ entries }),
  });
}

export function updateSyllabusStatusApi(
  id: string,
  status: SyllabusStatus
): Promise<{ entry: SyllabusEntry }> {
  return apiRequest<{ entry: SyllabusEntry }>(`/api/syllabus/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function deleteSyllabusEntryApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/syllabus/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function deleteClassSyllabusApi(
  className: string
): Promise<{ ok: boolean; deletedCount: number }> {
  return apiRequest<{ ok: boolean; deletedCount: number }>(
    `/api/syllabus/class/${encodeURIComponent(className)}`,
    {
      method: 'DELETE',
    }
  );
}

function normalizeHeaderCell(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanCellText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitClassAndSection(
  rawClass: string,
  explicitSection: string
): { className: string; section: string } {
  const cleaned = cleanCellText(rawClass).toUpperCase();
  let section = sanitizeStr(explicitSection, 10).toUpperCase();

  if (!cleaned) {
    return { className: '', section: section || 'A' };
  }

  // Match patterns like "CLASS 1 - B", "CLASS 1 (B)", "5 A", "5-B", "LKG-A", "IV B", "1A"
  const secSuffixMatch = cleaned.match(
    /^(.+?)(?:[\s\-/(),]+(?:SEC(?:TION)?[\s.\-:]*)?([A-D])|\s*\(([A-D])\)|(\d{1,2})([A-D]))$/i
  );

  let classPart = cleaned;
  if (secSuffixMatch) {
    const trailingLetter = (secSuffixMatch[2] || secSuffixMatch[3] || secSuffixMatch[5] || '').toUpperCase();
    if (secSuffixMatch[4] && secSuffixMatch[5]) {
      classPart = `${secSuffixMatch[1]}${secSuffixMatch[4]}`.trim();
    } else if (trailingLetter && !/^(I|V|X)$/.test(trailingLetter)) {
      classPart = secSuffixMatch[1].trim();
    }
    if (!section && trailingLetter && /^[A-D]$/.test(trailingLetter)) {
      section = trailingLetter;
    }
  }

  const normalized = normalizeClassName(classPart);
  return { className: normalized, section: section || 'A' };
}

function detectClassHintFromText(text: string): { className: string; section?: string } | null {
  const cleaned = cleanCellText(text);
  if (!cleaned) return null;

  // Ignore generic sheet names like Sheet1, Data, Students, List
  if (/^(sheet\s*\d*|students?|list|data|all\s*class(es)?|master|export|register)$/i.test(cleaned)) {
    return null;
  }

  // Look for explicit class mentions inside banner/sheet/file titles
  const explicitMatch = cleaned.match(
    /\b(nursery|nur\.?|l\.?\s*k\.?\s*g\.?|u\.?\s*k\.?\s*g\.?|(?:class|cls|std|standard|grade)[\s._:\-]*(\d{1,2}|x|ix|viii|vii|vi|v|iv|iii|ii|i)(?:st|nd|rd|th)?)\b(?:\s*[-/(]?\s*(?:sec(?:tion)?[\s.:-]*)?([A-D])\b)?/i
  );
  if (explicitMatch) {
    const { className, section } = splitClassAndSection(explicitMatch[1], explicitMatch[3] || '');
    return { className, section: explicitMatch[3] ? section : undefined };
  }

  // Pure standalone class cell like "1", "5", "IV", "10", "3A", "1-B"
  const standalone = cleaned.match(/^(\d{1,2}|x|ix|viii|vii|vi|v|iv|iii|ii|i)(?:st|nd|rd|th)?(?:\s*[-/ ]?\s*([A-D]))?$/i);
  if (standalone) {
    const num = Number(standalone[1]);
    if (!Number.isNaN(num) && (num < 1 || num > 12)) return null;
    const { className, section } = splitClassAndSection(standalone[1], standalone[2] || '');
    return { className, section: standalone[2] ? section : undefined };
  }

  return null;
}

interface ColumnMap {
  name: number;
  className: number;
  section: number;
  rollNo: number;
  admissionNo: number;
  fatherName: number;
  motherName: number;
  phone: number;
  gender: number;
  score: number;
}

function mapHeaderRow(cells: string[]): ColumnMap {
  const map: ColumnMap = {
    name: -1,
    className: -1,
    section: -1,
    rollNo: -1,
    admissionNo: -1,
    fatherName: -1,
    motherName: -1,
    phone: -1,
    gender: -1,
    score: 0,
  };

  const normalized = cells.map(normalizeHeaderCell);

  const assignFirst = (
    field: Exclude<keyof ColumnMap, 'score'>,
    matcher: (h: string) => boolean,
    weight = 2
  ) => {
    if (map[field] !== -1) return;
    const idx = normalized.findIndex((h, i) => {
      if (!h) return false;
      // Do not reuse an already mapped column
      if (
        i === map.name ||
        i === map.className ||
        i === map.section ||
        i === map.rollNo ||
        i === map.admissionNo ||
        i === map.fatherName ||
        i === map.motherName ||
        i === map.phone ||
        i === map.gender
      ) {
        return false;
      }
      return matcher(h);
    });
    if (idx !== -1) {
      map[field] = idx;
      map.score += weight;
    }
  };

  // Match parent names first so they NEVER steal the student name column
  assignFirst('fatherName', (h) =>
    /^(father|fathers|f|guardian|parent|pita)\s*(name)?$/.test(h) ||
    h.includes('father') ||
    h.includes('guardian') ||
    h.includes('pita') ||
    h === 'f name' ||
    h === 'fname' ||
    h === 's o' ||
    h === 'd o'
  );
  assignFirst('motherName', (h) =>
    /^(mother|mothers|m|mata)\s*(name)?$/.test(h) ||
    h.includes('mother') ||
    h.includes('mata') ||
    h === 'm name' ||
    h === 'mname'
  );

  // Student Name (strictly excluding father/mother/class/school/teacher)
  assignFirst(
    'name',
    (h) => {
      if (/(father|mother|guardian|parent|class|school|teacher|exam|subject)/.test(h)) {
        return false;
      }
      return (
        h === 'student name' ||
        h === 'students name' ||
        h === 'name of student' ||
        h === 'name of the student' ||
        h === 'pupil name' ||
        h === 'candidate name' ||
        h === 'scholar name' ||
        h === 'child name' ||
        h === 'full name' ||
        h === 'student' ||
        h === 'students' ||
        h === 'name' ||
        h === 'naam' ||
        h === 'chhatra' ||
        h.includes('student name') ||
        h.includes('name of student') ||
        h.includes('pupil') ||
        h.includes('candidate')
      );
    },
    4
  );

  assignFirst(
    'className',
    (h) => {
      if (h.includes('teacher')) return false;
      return (
        h === 'class' ||
        h === 'class name' ||
        h === 'cls' ||
        h === 'std' ||
        h === 'standard' ||
        h === 'grade' ||
        h === 'kaksha' ||
        h.startsWith('class ') ||
        h.includes('class sec') ||
        h.includes('standard')
      );
    },
    3
  );

  assignFirst('section', (h) => h === 'section' || h === 'sec' || h.startsWith('sec '));
  assignFirst('admissionNo', (h) =>
    h.includes('admission') ||
    h.includes('adm') ||
    h.includes('reg') ||
    h.includes('enrol') ||
    h.includes('scholar no') ||
    h === 'srn' ||
    h === 'student id' ||
    h === 'id'
  );
  assignFirst('rollNo', (h) =>
    h.includes('roll') ||
    h === 'r no' ||
    h === 'sr no' ||
    h === 'sl no' ||
    h === 's no' ||
    h === 'sno' ||
    h === 'sr' ||
    h === 'sl' ||
    h === 'serial' ||
    h === 'serial no'
  );
  assignFirst('phone', (h) =>
    h.includes('phone') ||
    h.includes('mobile') ||
    h.includes('contact') ||
    h.includes('whatsapp') ||
    h.includes('tel') ||
    h === 'mob' ||
    h === 'mob no' ||
    h === 'ph' ||
    h === 'ph no'
  );
  assignFirst('gender', (h) => h === 'gender' || h === 'sex' || h === 'm f' || h.includes('gender'));

  return map;
}

function looksLikeHeaderText(val: string): boolean {
  const h = normalizeHeaderCell(val);
  return (
    h === 'name' ||
    h === 'student name' ||
    h === 'students name' ||
    h === 'name of student' ||
    h === 'full name' ||
    h === 'father name' ||
    h === 'fathers name' ||
    h === 'total' ||
    h === 'grand total' ||
    h === 'signature' ||
    h === 'principal'
  );
}

function isLikelyPersonName(val: string): boolean {
  const cleaned = cleanCellText(val);
  if (cleaned.length < 2 || cleaned.length > 90) return false;
  if (looksLikeHeaderText(cleaned)) return false;
  // Must contain letters and must NOT be purely a phone number, date, or class label
  if (!/[a-zA-Z]{2,}/.test(cleaned)) return false;
  if (/^\d[\d\s\-/+().]*$/.test(cleaned)) return false;
  if (/^(nursery|class\s*\d+|class\s*(l\.?k\.?g|u\.?k\.?g|[ivx]+)|l\.?k\.?g|u\.?k\.?g|male|female|active|inactive|section\s*[a-d])$/i.test(cleaned)) {
    return false;
  }
  return true;
}

function inferColumnsWithoutHeaders(dataRows: string[][]): ColumnMap {
  const sample = dataRows.slice(0, 30);
  const maxCols = sample.reduce((m, r) => Math.max(m, r.length), 0);
  const map: ColumnMap = {
    name: -1,
    className: -1,
    section: -1,
    rollNo: -1,
    admissionNo: -1,
    fatherName: -1,
    motherName: -1,
    phone: -1,
    gender: -1,
    score: 0,
  };

  const used = new Set<number>();

  // 1. Phone column (mostly 10-digit numbers)
  for (let c = 0; c < maxCols; c++) {
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const phoneHits = vals.filter((v) => /^(\+?91[\s-]?)?[6-9]\d{9}$/.test(v.replace(/\s+/g, ''))).length;
    if (phoneHits / vals.length >= 0.5) {
      map.phone = c;
      used.add(c);
      break;
    }
  }

  // 2. Class column (explicit class names like CLASS 1, NURSERY, LKG, UKG, I-X)
  for (let c = 0; c < maxCols; c++) {
    if (used.has(c)) continue;
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const clsHits = vals.filter((v) =>
      /^(nursery|nur\.?|l\.?\s*k\.?\s*g\.?|u\.?\s*k\.?\s*g\.?|(?:class|cls|std|grade)[\s._\-]*(\d{1,2}|[ivx]+)|[ivx]{1,4})$/i.test(v)
    ).length;
    if (clsHits / vals.length >= 0.5) {
      map.className = c;
      used.add(c);
      break;
    }
  }

  // 3. Gender column
  for (let c = 0; c < maxCols; c++) {
    if (used.has(c)) continue;
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const genderHits = vals.filter((v) => /^(m|f|male|female|boy|girl|other)$/i.test(v)).length;
    if (genderHits / vals.length >= 0.6) {
      map.gender = c;
      used.add(c);
      break;
    }
  }

  // 4. Section column (single letter A-D)
  for (let c = 0; c < maxCols; c++) {
    if (used.has(c)) continue;
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const secHits = vals.filter((v) => /^[A-D]$/i.test(v)).length;
    if (secHits / vals.length >= 0.6) {
      map.section = c;
      used.add(c);
      break;
    }
  }

  // 5. Roll/Serial column (small numbers 1..150)
  for (let c = 0; c < maxCols; c++) {
    if (used.has(c)) continue;
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const numHits = vals.filter((v) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 200).length;
    if (numHits / vals.length >= 0.7) {
      map.rollNo = c;
      used.add(c);
      break;
    }
  }

  // 6. Text columns -> first is Student Name, second is Father Name, third is Mother Name
  const nameCols: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    if (used.has(c)) continue;
    const vals = sample.map((r) => cleanCellText(r[c])).filter(Boolean);
    if (vals.length === 0) continue;
    const nameHits = vals.filter(isLikelyPersonName).length;
    if (nameHits / vals.length >= 0.5) {
      nameCols.push(c);
    }
  }
  if (nameCols[0] !== undefined) map.name = nameCols[0];
  if (nameCols[1] !== undefined) map.fatherName = nameCols[1];
  if (nameCols[2] !== undefined) map.motherName = nameCols[2];

  return map;
}

export async function parseStudentsFromExcel(
  file: File,
  fallbackClass = 'CLASS 1'
): Promise<ExtractedStudentDraft[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const fileClassHint = detectClassHintFromText(file.name.replace(/\.[^.]+$/, ''));
  const results: ExtractedStudentDraft[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const matrix: string[][] = rawMatrix
      .map((row) => (Array.isArray(row) ? row.map(cleanCellText) : []))
      .filter((row) => row.some((c) => c.length > 0));

    if (matrix.length === 0) continue;

    const sheetClassHint = detectClassHintFromText(sheetName);
    let currentClass = sheetClassHint?.className || fileClassHint?.className || fallbackClass;
    let currentSection = sheetClassHint?.section || fileClassHint?.section || 'A';

    // Scan top rows to find the best header row (supports title banners above the table)
    let headerRowIdx = -1;
    let bestMap: ColumnMap = {
      name: -1,
      className: -1,
      section: -1,
      rollNo: -1,
      admissionNo: -1,
      fatherName: -1,
      motherName: -1,
      phone: -1,
      gender: -1,
      score: 0,
    };

    const scanLimit = Math.min(matrix.length, 25);
    for (let r = 0; r < scanLimit; r++) {
      const candidate = mapHeaderRow(matrix[r]);
      if (candidate.name !== -1 && candidate.score > bestMap.score) {
        bestMap = candidate;
        headerRowIdx = r;
      }
    }

    // Check any banner rows ABOVE the header for a class hint (e.g. "CLASS 5 STUDENT LIST")
    if (headerRowIdx > 0) {
      for (let r = 0; r < headerRowIdx; r++) {
        const joined = matrix[r].filter(Boolean).join(' ');
        const hint = detectClassHintFromText(joined);
        if (hint) {
          currentClass = hint.className;
          if (hint.section) currentSection = hint.section;
        }
      }
    }

    let colMap = bestMap;
    let startRow = headerRowIdx + 1;

    // Fallback: if no header row was found, infer columns from data patterns
    if (headerRowIdx === -1 || colMap.name === -1) {
      colMap = inferColumnsWithoutHeaders(matrix);
      startRow = 0;
    }

    if (colMap.name === -1) continue;

    let classRollCounter = 0;

    for (let r = startRow; r < matrix.length; r++) {
      const row = matrix[r];
      const nonEmptyCells = row.filter((c) => c.length > 0);
      if (nonEmptyCells.length === 0) continue;

      // Detect inline class divider rows inside a single all-class sheet (e.g. "CLASS 2" or "NURSERY - SECTION A")
      if (nonEmptyCells.length <= 2) {
        const dividerHint = detectClassHintFromText(nonEmptyCells.join(' '));
        if (dividerHint) {
          currentClass = dividerHint.className;
          currentSection = dividerHint.section || 'A';
          classRollCounter = 0;
          continue;
        }
      }

      // Detect repeated header rows mid-sheet (common when multiple classes are stacked in one sheet)
      const midHeader = mapHeaderRow(row);
      if (midHeader.name !== -1 && midHeader.score >= 6) {
        colMap = midHeader;
        continue;
      }

      const rawName = row[colMap.name] || '';
      if (!isLikelyPersonName(rawName)) continue;

      const rawClassCell = colMap.className !== -1 ? row[colMap.className] || '' : '';
      const rawSectionCell = colMap.section !== -1 ? row[colMap.section] || '' : '';

      let resolvedClass = currentClass;
      let resolvedSection = sanitizeStr(rawSectionCell, 10).toUpperCase() || currentSection || 'A';

      if (rawClassCell) {
        const split = splitClassAndSection(rawClassCell, rawSectionCell);
        if (split.className) {
          resolvedClass = split.className;
          currentClass = resolvedClass;
        }
        if (split.section) {
          resolvedSection = split.section;
        }
      }

      // Keep section clean (single letter/short code)
      if (resolvedSection.length > 4) {
        resolvedSection = resolvedSection.slice(0, 1);
      }

      classRollCounter += 1;
      const rawRoll = colMap.rollNo !== -1 ? row[colMap.rollNo] || '' : '';
      const rollNo = sanitizeStr(rawRoll, 20) || String(classRollCounter).padStart(2, '0');
      const admissionNo = sanitizeStr(
        colMap.admissionNo !== -1 ? row[colMap.admissionNo] || '' : '',
        40
      );
      const fatherName = sanitizeStr(
        colMap.fatherName !== -1 ? row[colMap.fatherName] || '' : '',
        120
      );
      const motherName = sanitizeStr(
        colMap.motherName !== -1 ? row[colMap.motherName] || '' : '',
        120
      );
      const phone = sanitizeStr(colMap.phone !== -1 ? row[colMap.phone] || '' : '', 25);
      const genderRaw = (colMap.gender !== -1 ? row[colMap.gender] || '' : '').toLowerCase();
      const gender: 'Male' | 'Female' | 'Other' =
        genderRaw.startsWith('f') || genderRaw.startsWith('g')
          ? 'Female'
          : genderRaw.startsWith('o')
            ? 'Other'
            : 'Male';

      results.push({
        name: sanitizeStr(rawName, 120),
        className: resolvedClass,
        section: resolvedSection || 'A',
        rollNo,
        admissionNo,
        fatherName,
        motherName,
        phone,
        gender,
      });
    }
  }

  return results;
}

export async function excelFileToPlainText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const parts: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
    if (csv) {
      parts.push(`=== SHEET: ${sheetName} ===\n${csv}`);
    }
  }
  return parts.join('\n\n').slice(0, 120_000);
}

export function downloadStudentExcelTemplate(): void {
  const sampleRows = [
    {
      'Roll No': '01',
      'Admission No': 'SVG-2026-001',
      'Student Name': 'Aarav Kumar',
      Class: 'CLASS 1',
      Section: 'A',
      "Father's Name": 'Rajesh Kumar',
      "Mother's Name": 'Sunita Devi',
      Phone: '9876543210',
      Gender: 'Male',
    },
    {
      'Roll No': '02',
      'Admission No': 'SVG-2026-002',
      'Student Name': 'Ananya Kumari',
      Class: 'CLASS 1',
      Section: 'A',
      "Father's Name": 'Manoj Prasad',
      "Mother's Name": 'Kiran Devi',
      Phone: '9876543211',
      Gender: 'Female',
    },
    {
      'Roll No': '01',
      'Admission No': 'SVG-2026-003',
      'Student Name': 'Zoya Parween',
      Class: 'CLASS 2',
      Section: 'A',
      "Father's Name": 'Md. Imran Ansari',
      "Mother's Name": 'Shabnam Parween',
      Phone: '9876543212',
      Gender: 'Female',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  XLSX.writeFile(wb, 'SV_Gurukulam_Students_Template.xlsx');
}

export interface ExtractedSubjectMark {
  subject: string;
  obtainedMarks: number;
  maxMarks?: number;
}

export interface ParsedStudentMarksRow {
  label: string;
  studentName: string;
  rollNo: string;
  marks: ExtractedSubjectMark[];
}

export interface ParsedMarksFileResult {
  marks: ExtractedSubjectMark[];
  matchedStudentLabel: string;
  studentRows: ParsedStudentMarksRow[];
}

const SUBJECT_ALIAS_GROUPS: string[][] = [
  ['english', 'eng', 'englit', 'englishlit', 'englishliterature', 'englishgrammar', 'enggrammar'],
  ['hindi', 'hin', 'hindilit', 'hindigrammar', 'हिंदी', 'हिन्दी'],
  ['maths', 'math', 'mathematics', 'mat', 'गणित'],
  ['sanskrit', 'sans', 'skt', 'संस्कृत'],
  ['science', 'sci', 'gen science', 'generalscience', 'vigyan', 'विज्ञान'],
  ['socialscience', 'socialstudies', 'sst', 'soc', 'social', 'socialsci', 'samajik', 'samajikvigyan'],
  ['computer', 'comp', 'computerscience', 'cs', 'it', 'ict', 'कंप्यूटर'],
  ['gk', 'generalknowledge', 'genknowledge', 'सामान्यज्ञान'],
  ['evs', 'environmentalstudies', 'environment', 'environmentalscience', 'पर्यावरण'],
  ['art', 'drawing', 'artcraft', 'artandcraft', 'craft', 'kala', 'चित्रकला'],
  ['pt', 'physicaltraining', 'physicaleducation', 'pe', 'games', 'sports', 'yoga'],
  ['urdu', 'urd', 'उर्दू'],
  ['moralscience', 'moral', 'msc', 'valueeducation', 'gkms'],
];

function normalizeSubjectKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(max|marks?|obt|obtained|theory|practical|paper|sub|subject|\d+)\b/g, ' ')
    .replace(/[^a-z0-9\u0900-\u097f]+/g, '')
    .trim();
}

function getCanonicalSubjectGroup(key: string): number {
  if (!key) return -1;
  for (let i = 0; i < SUBJECT_ALIAS_GROUPS.length; i += 1) {
    if (SUBJECT_ALIAS_GROUPS[i].includes(key)) {
      return i;
    }
  }
  return -1;
}

export function matchSubjectIndex(detectedName: string, targetSubjects: string[]): number {
  const detKey = normalizeSubjectKey(detectedName);
  if (!detKey) return -1;

  // 1. Exact normalized match
  for (let i = 0; i < targetSubjects.length; i += 1) {
    if (normalizeSubjectKey(targetSubjects[i]) === detKey) return i;
  }

  // 2. Known school subject alias group match (e.g. Eng -> English, S.St -> Social Science)
  const detGroup = getCanonicalSubjectGroup(detKey);
  if (detGroup >= 0) {
    for (let i = 0; i < targetSubjects.length; i += 1) {
      if (getCanonicalSubjectGroup(normalizeSubjectKey(targetSubjects[i])) === detGroup) {
        return i;
      }
    }
  }

  // 3. Safe substring match for longer names (>= 4 chars)
  if (detKey.length >= 4) {
    for (let i = 0; i < targetSubjects.length; i += 1) {
      const targetKey = normalizeSubjectKey(targetSubjects[i]);
      if (targetKey.length >= 4 && (targetKey.includes(detKey) || detKey.includes(targetKey))) {
        return i;
      }
    }
  }

  return -1;
}

function parseNumericMarkCell(val: unknown): { obtained: number; max?: number } | null {
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < 0 || val > 1000) return null;
    return { obtained: Math.round(val * 100) / 100 };
  }
  const s = String(val ?? '').trim();
  if (!s) return null;
  // Ignore absent / dash / N/A markers so remaining subjects stay untouched
  if (/^(?:-|—|–|ab|abs|absent|na|n\/a|nil|null|blank|\.+)$/i.test(s)) return null;

  // Handle "42/50" or "78 / 100"
  const fracMatch = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const obt = Number(fracMatch[1]);
    const max = Number(fracMatch[2]);
    if (Number.isFinite(obt) && obt >= 0 && obt <= 1000) {
      return {
        obtained: Math.round(obt * 100) / 100,
        max: Number.isFinite(max) && max > 0 && max <= 1000 ? Math.round(max * 100) / 100 : undefined,
      };
    }
  }

  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (Number.isFinite(num) && num >= 0 && num <= 1000) {
      return { obtained: Math.round(num * 100) / 100 };
    }
  }

  return null;
}

function extractMaxFromHeader(header: string): number | undefined {
  const m = header.match(/(?:\(|\/|\bmax\b|\bfm\b|\bf\.m\.?\b)\s*[:=-]?\s*(\d{2,3})\s*\)?/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 10 && n <= 1000 ? n : undefined;
}

export async function parseMarksFromExcel(
  file: File,
  targetSubjects: string[],
  studentHint?: { studentName?: string; rollNo?: string }
): Promise<ParsedMarksFileResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const allStudentRows: ParsedStudentMarksRow[] = [];
  const directSubjectMarks: ExtractedSubjectMark[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (grid.length === 0) continue;

    // Strategy 1: Wide table (columns are subjects: Roll | Name | English | Hindi | Maths ...)
    let bestHeaderRow = -1;
    let bestSubjectCols: Array<{ colIdx: number; subjectName: string; headerMax?: number }> = [];

    const scanLimit = Math.min(grid.length, 15);
    for (let r = 0; r < scanLimit; r += 1) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      const matchedCols: Array<{ colIdx: number; subjectName: string; headerMax?: number }> = [];
      for (let c = 0; c < row.length; c += 1) {
        const cellText = String(row[c] ?? '').trim();
        if (!cellText || cellText.length > 60) continue;
        // Skip obvious non-subject metadata columns
        if (
          /^(s\.?\s*no|sr\.?\s*no|sl\.?\s*no|roll|name|student|father|mother|class|sec|section|total|percent|%|grade|status|rank|result|remark|adm|admission)$/i.test(
            cellText
          )
        ) {
          continue;
        }
        const matchIdx = matchSubjectIndex(cellText, targetSubjects);
        if (matchIdx >= 0) {
          matchedCols.push({
            colIdx: c,
            subjectName: targetSubjects[matchIdx],
            headerMax: extractMaxFromHeader(cellText),
          });
        }
      }
      if (matchedCols.length >= 2 && matchedCols.length > bestSubjectCols.length) {
        bestHeaderRow = r;
        bestSubjectCols = matchedCols;
      }
    }

    if (bestHeaderRow >= 0 && bestSubjectCols.length >= 2) {
      const headerCells = (grid[bestHeaderRow] as unknown[]).map((h) => String(h ?? '').trim());
      const nameCol = headerCells.findIndex((h) =>
        /(student|pupil|candidate|^\s*name\s*$|full\s*name)/i.test(h) && !/father|mother/i.test(h)
      );
      const rollCol = headerCells.findIndex((h) => /\b(roll|r\.?\s*no)\b/i.test(h));

      // Check if the row immediately below header is a "Max Marks / Full Marks" row
      let dataStartRow = bestHeaderRow + 1;
      const rowMaxMap = new Map<number, number>();
      if (dataStartRow < grid.length) {
        const nextRow = grid[dataStartRow];
        const rowLabel = Array.isArray(nextRow)
          ? nextRow
              .slice(0, 4)
              .map((v) => String(v ?? '').trim())
              .join(' ')
          : '';
        if (/(max|full|f\.?\s*m\.?|total\s*marks)/i.test(rowLabel)) {
          for (const sc of bestSubjectCols) {
            const parsed = parseNumericMarkCell(nextRow[sc.colIdx]);
            if (parsed && parsed.obtained >= 10) {
              rowMaxMap.set(sc.colIdx, parsed.obtained);
            }
          }
          dataStartRow += 1;
        }
      }

      for (let r = dataStartRow; r < grid.length; r += 1) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        const marks: ExtractedSubjectMark[] = [];
        for (const sc of bestSubjectCols) {
          const parsed = parseNumericMarkCell(row[sc.colIdx]);
          if (parsed) {
            marks.push({
              subject: sc.subjectName,
              obtainedMarks: parsed.obtained,
              maxMarks: parsed.max ?? rowMaxMap.get(sc.colIdx) ?? sc.headerMax,
            });
          }
        }
        if (marks.length === 0) continue;

        const sName = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
        const sRoll = rollCol >= 0 ? String(row[rollCol] ?? '').trim() : '';
        if (/^(total|average|avg|max|min|highest|lowest)$/i.test(sName)) continue;

        const labelParts = [
          sName || `Row ${r + 1}`,
          sRoll ? `Roll ${sRoll}` : '',
          workbook.SheetNames.length > 1 ? sheetName : '',
        ].filter(Boolean);

        allStudentRows.push({
          label: labelParts.join(' · '),
          studentName: sName,
          rollNo: sRoll,
          marks,
        });
      }
      continue;
    }

    // Strategy 2: Vertical table (each row is a subject: Subject | Max Marks | Obtained Marks)
    let subjectCol = -1;
    let obtainedCol = -1;
    let maxCol = -1;
    let verticalStart = 0;

    for (let r = 0; r < Math.min(grid.length, 15); r += 1) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      const cells = row.map((v) => String(v ?? '').trim());
      const sCol = cells.findIndex((c) => /^(subject|subjects|sub\.?|paper|course)$/i.test(c));
      if (sCol >= 0) {
        subjectCol = sCol;
        obtainedCol = cells.findIndex(
          (c, i) =>
            i !== sCol && /(obt|obtained|marks?\s*obt|score|scored|^marks?$)/i.test(c) && !/max|full|min|pass/i.test(c)
        );
        maxCol = cells.findIndex(
          (c, i) => i !== sCol && /(max|full|f\.?\s*m\.?|out\s*of|total\s*marks)/i.test(c)
        );
        verticalStart = r + 1;
        break;
      }
    }

    for (let r = verticalStart; r < grid.length; r += 1) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;

      if (subjectCol >= 0) {
        const subText = String(row[subjectCol] ?? '').trim();
        const matchIdx = matchSubjectIndex(subText, targetSubjects);
        if (matchIdx < 0) continue;

        let parsedObt = obtainedCol >= 0 ? parseNumericMarkCell(row[obtainedCol]) : null;
        let parsedMax = maxCol >= 0 ? parseNumericMarkCell(row[maxCol]) : null;

        if (!parsedObt) {
          // Fallback: grab the last numeric cell on the row (not maxCol)
          for (let c = row.length - 1; c >= 0; c -= 1) {
            if (c === subjectCol || c === maxCol) continue;
            const candidate = parseNumericMarkCell(row[c]);
            if (candidate) {
              parsedObt = candidate;
              break;
            }
          }
        }

        if (parsedObt) {
          directSubjectMarks.push({
            subject: targetSubjects[matchIdx],
            obtainedMarks: parsedObt.obtained,
            maxMarks: parsedObt.max ?? (parsedMax && parsedMax.obtained >= 10 ? parsedMax.obtained : undefined),
          });
        }
      } else {
        // Headerless key-value sheet (e.g., Col A: English, Col B: 85 or Col B: 100, Col C: 85)
        for (let c = 0; c < Math.min(row.length, 3); c += 1) {
          const cellText = String(row[c] ?? '').trim();
          const matchIdx = matchSubjectIndex(cellText, targetSubjects);
          if (matchIdx < 0) continue;

          const numsAfter: Array<{ obtained: number; max?: number }> = [];
          for (let k = c + 1; k < row.length; k += 1) {
            const p = parseNumericMarkCell(row[k]);
            if (p) numsAfter.push(p);
          }
          if (numsAfter.length === 1) {
            directSubjectMarks.push({
              subject: targetSubjects[matchIdx],
              obtainedMarks: numsAfter[0].obtained,
              maxMarks: numsAfter[0].max,
            });
          } else if (numsAfter.length >= 2) {
            // Heuristic: if first value is 100/50/80/20 and >= second value, first is Max and second is Obtained
            const first = numsAfter[0].obtained;
            const second = numsAfter[1].obtained;
            if ((first === 100 || first === 50 || first === 80 || first === 20) && second <= first) {
              directSubjectMarks.push({
                subject: targetSubjects[matchIdx],
                obtainedMarks: second,
                maxMarks: first,
              });
            } else {
              directSubjectMarks.push({
                subject: targetSubjects[matchIdx],
                obtainedMarks: first,
                maxMarks: numsAfter[0].max,
              });
            }
          }
          break;
        }
      }
    }
  }

  // If vertical single-student sheet had matches, return them directly
  if (directSubjectMarks.length > 0 && allStudentRows.length === 0) {
    return {
      marks: directSubjectMarks,
      matchedStudentLabel: file.name,
      studentRows: [],
    };
  }

  // If multi-student sheet was parsed, try auto-matching the active student
  if (allStudentRows.length > 0) {
    if (allStudentRows.length === 1) {
      return {
        marks: allStudentRows[0].marks,
        matchedStudentLabel: allStudentRows[0].label,
        studentRows: allStudentRows,
      };
    }

    const hintName = (studentHint?.studentName || '').trim().toLowerCase();
    const hintRoll = (studentHint?.rollNo || '').trim().toLowerCase().replace(/^0+/, '');

    let matchedRow = allStudentRows.find((row) => {
      const rRoll = row.rollNo.trim().toLowerCase().replace(/^0+/, '');
      const rName = row.studentName.trim().toLowerCase();
      if (hintName && rName && rName === hintName) return true;
      if (hintRoll && rRoll && rRoll === hintRoll) return true;
      return false;
    });

    if (!matchedRow && hintName.length >= 3) {
      matchedRow = allStudentRows.find((row) => {
        const rName = row.studentName.trim().toLowerCase();
        return Boolean(rName && (rName.includes(hintName) || hintName.includes(rName)));
      });
    }

    return {
      marks: matchedRow ? matchedRow.marks : [],
      matchedStudentLabel: matchedRow ? matchedRow.label : '',
      studentRows: allStudentRows,
    };
  }

  return {
    marks: [],
    matchedStudentLabel: '',
    studentRows: [],
  };
}

export function extractMarksFromFileApi(payload: {
  mimeType: string;
  base64Data: string;
  fileName: string;
  targetSubjects: string[];
  studentName?: string;
  rollNo?: string;
}): Promise<{ matchedStudentName: string; marks: ExtractedSubjectMark[] }> {
  return apiRequest<{ matchedStudentName: string; marks: ExtractedSubjectMark[] }>(
    '/api/extract-marks',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export interface ProcessUploadedPdfResponse {
  record: UploadedResultPdfRecord;
  student: StudentRecord;
  result: ResultCardRecord;
  studentAction: 'created' | 'updated';
  resultAction: 'created' | 'updated';
}

export function listUploadedPdfsApi(): Promise<{ records: UploadedResultPdfRecord[] }> {
  return apiRequest<{ records: UploadedResultPdfRecord[] }>('/api/uploaded-pdfs');
}

export function processUploadedResultPdfApi(payload: {
  mimeType: string;
  base64Data: string;
  fileName: string;
}): Promise<ProcessUploadedPdfResponse> {
  return apiRequest<ProcessUploadedPdfResponse>('/api/uploaded-pdfs/process', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUploadedPdfBlobUrlApi(id: string): Promise<{
  blobUrl: string;
  mimeType: string;
}> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const res = await fetch(`/api/uploaded-pdfs/${encodeURIComponent(id)}/file`, { headers });
  if (!res.ok) {
    let errMsg = `Failed to load file (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, mimeType: blob.type || 'application/pdf' };
}

export function deleteUploadedPdfApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/uploaded-pdfs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchPublicModulePermissionsApi(): Promise<{
  onlineAdmission: boolean;
  resultsPublished: boolean;
}> {
  return apiRequest<{ onlineAdmission: boolean; resultsPublished: boolean }>(
    '/api/module-permissions/public'
  );
}

export function fetchModulePermissionsApi(): Promise<StoredModulePermissions> {
  return apiRequest<StoredModulePermissions>('/api/module-permissions');
}

export function updateModulePermissionsApi(payload: {
  permissions?: Partial<Record<ModulePermissionKey | string, boolean>>;
  studentResultPublished?: boolean;
}): Promise<StoredModulePermissions> {
  return apiRequest<StoredModulePermissions>('/api/module-permissions', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function addModulePermissionApi(payload: {
  label: string;
  description?: string;
  navTabId?: string;
  enabled?: boolean;
}): Promise<StoredModulePermissions> {
  return apiRequest<StoredModulePermissions>('/api/module-permissions/modules', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function removeModulePermissionApi(key: string): Promise<StoredModulePermissions> {
  return apiRequest<StoredModulePermissions>(
    `/api/module-permissions/modules/${encodeURIComponent(key)}`,
    { method: 'DELETE' }
  );
}

export function setStudentResultPublishApi(published: boolean): Promise<{
  ok: boolean;
  studentResultPublished: boolean;
  updatedBy?: string;
  updatedAt?: string;
}> {
  return apiRequest<{
    ok: boolean;
    studentResultPublished: boolean;
    updatedBy?: string;
    updatedAt?: string;
  }>('/api/module-permissions/result-publish', {
    method: 'PUT',
    body: JSON.stringify({ published }),
  });
}

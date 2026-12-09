import * as XLSX from 'xlsx';
import {
  AttendanceRecord,
  AuthUser,
  ClassAdminAccount,
  ExaminationRecord,
  normalizeClassName,
  ResultCardRecord,
  sanitizeStr,
  SchoolBootstrapData,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
} from '../types/school';

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    throw new Error(String(json.error || `Request failed (${res.status})`));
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
}

export function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  return apiRequest<PublicOverviewResponse>('/api/public/overview');
}

export interface AuthStatusResponse {
  needsSuperAdminSetup: boolean;
  defaultUsername: string;
  defaultName: string;
  schoolName: string;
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

export function changeOwnPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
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

export function saveStudentApi(
  id: string | null,
  data: Omit<StudentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<{ student: StudentRecord }> {
  return apiRequest<{ student: StudentRecord }>('/api/students', {
    method: 'POST',
    body: JSON.stringify({ id, ...data }),
  });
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

export function saveAttendanceApi(
  data: Omit<AttendanceRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { isEdit?: boolean }
): Promise<{ record: AttendanceRecord }> {
  return apiRequest<{ record: AttendanceRecord }>('/api/attendance', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function seedSampleDataApi(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/admin/seed-sample', { method: 'POST' });
}

export function resetAllDataApi(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/admin/reset-data', { method: 'POST' });
}

function findFieldValue(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const exact = keys.find((k) => k.trim().toLowerCase() === alias);
    if (exact && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim()) {
      return String(row[exact]).trim();
    }
  }
  for (const alias of aliases) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(alias));
    if (partial && row[partial] !== undefined && row[partial] !== null && String(row[partial]).trim()) {
      return String(row[partial]).trim();
    }
  }
  return '';
}

function detectClassFromSheetName(sheetName: string): string | null {
  const trimmed = sheetName.trim();
  if (!trimmed || /^sheet\s*\d*$/i.test(trimmed)) return null;
  if (/^(class|nur|l\.?k\.?g|u\.?k\.?g|std|grade|\d{1,2})/i.test(trimmed)) {
    return normalizeClassName(trimmed);
  }
  return null;
}

export async function parseStudentsFromExcel(
  file: File,
  fallbackClass = 'CLASS 1'
): Promise<ExtractedStudentDraft[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const results: ExtractedStudentDraft[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const sheetClassHint = detectClassFromSheetName(sheetName);
    let lastSeenClass = sheetClassHint || fallbackClass;

    rows.forEach((row, idx) => {
      const name = findFieldValue(row, [
        'student name',
        "student's name",
        'name',
        'full name',
        'pupil name',
        'candidate name',
      ]);
      if (!name) return;

      const rawClass = findFieldValue(row, ['class', 'class name', 'std', 'standard', 'grade']);
      const detectedClass = rawClass ? normalizeClassName(rawClass) : lastSeenClass;
      if (rawClass) lastSeenClass = detectedClass;

      const section =
        sanitizeStr(findFieldValue(row, ['section', 'sec']), 10).toUpperCase() || 'A';
      const rollNo =
        sanitizeStr(findFieldValue(row, ['roll no', 'roll no.', 'roll', 'roll number', 'sr no', 's.no']), 20) ||
        String(idx + 1).padStart(2, '0');
      const admissionNo = sanitizeStr(
        findFieldValue(row, ['admission no', 'admission no.', 'adm no', 'adm. no', 'reg no']),
        40
      );
      const fatherName = sanitizeStr(
        findFieldValue(row, ["father's name", 'father name', 'father', 'guardian']),
        120
      );
      const motherName = sanitizeStr(
        findFieldValue(row, ["mother's name", 'mother name', 'mother']),
        120
      );
      const phone = sanitizeStr(
        findFieldValue(row, ['phone', 'mobile', 'contact', 'phone no', 'mobile no']),
        25
      );
      const genderRaw = findFieldValue(row, ['gender', 'sex']).toLowerCase();
      const gender: 'Male' | 'Female' | 'Other' = genderRaw.startsWith('f')
        ? 'Female'
        : genderRaw.startsWith('o')
          ? 'Other'
          : 'Male';

      results.push({
        name: sanitizeStr(name, 120),
        className: detectedClass,
        section,
        rollNo,
        admissionNo,
        fatherName,
        motherName,
        phone,
        gender,
      });
    });
  }

  return results;
}

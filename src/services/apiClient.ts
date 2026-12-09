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


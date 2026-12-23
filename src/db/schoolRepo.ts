import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getSupabaseClient, SupabaseConfigError } from './supabaseClient.ts';
import {
  deleteAllStudentsFromTurso,
  deleteStudentFromTurso,
  deleteStudentsByIdsFromTurso,
  getStudentByIdFromTurso,
  listStudentsFromTurso,
  updateStudentRollNumbersInTurso,
  upsertStudentInTurso,
  upsertStudentsBulkInTurso,
} from './tursoTables.ts';
import { isTursoConfigured } from './tursoMedia.ts';
import type {
  ActivityLogRecord,
  AttendanceEntry,
  AttendanceRecord,
  ClassAdminAccount,
  ClassFeeConfig,
  ExaminationRecord,
  FeePaymentEntry,
  GradeValue,
  PassStatus,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  SubjectConfig,
  SubjectMark,
  SyllabusEntry,
  SyllabusStatus,
  SyllabusTerm,
  TeacherAttendanceRecord,
  TeacherRecord,
  UploadedResultPdfRecord,
} from '../types/school.ts';
import {
  DEFAULT_SCHOOL_SETTINGS,
  getSubjectPassMarks,
  normalizeClassName,
  sanitizeStr,
} from '../types/school.ts';
import type { PortalSettingsConfig } from '../types/portalSettings.ts';
import { mergePortalSettingsWithDefaults } from '../types/portalSettings.ts';

export interface StoredSuperAdmin {
  id: string;
  username: string;
  name: string;
  passwordHash: string;
  updatedAt: string;
}

export interface StoredClassAdmin extends ClassAdminAccount {
  passwordHash: string;
}

export interface UserRow {
  id: string;
  username: string;
  name: string;
  role: string;
  assignedClass: string;
  classTeacherName: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface DbUserRow {
  id: string;
  username: string;
  name: string;
  role: string;
  assigned_class: string;
  class_teacher_name: string;
  password_hash: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface DbSettingsRow {
  id: string;
  owner_id: string;
  school_name: string;
  short_name: string;
  motto: string;
  affiliation_no: string;
  address: string;
  default_session: string;
  default_exam: string;
  pass_percentage: number;
  attendance_start_time: string;
  attendance_end_time: string;
  attendance_time_enabled: boolean;
  seeded: boolean;
  created_at: string;
  updated_at: string;
}

interface DbClassRow {
  id: string;
  owner_id: string;
  name: string;
  order_index: number;
  sections: string[];
  default_subjects: Array<string | SubjectConfig>;
  class_teacher: string;
  created_at: string;
  updated_at: string;
}

interface DbStudentRow {
  id: string;
  owner_id: string;
  name: string;
  class_name: string;
  section: string;
  roll_no: string;
  admission_no: string;
  father_name: string;
  mother_name: string;
  phone: string;
  gender: string;
  session: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbTeacherRow {
  id: string;
  owner_id: string;
  name: string;
  designation: string;
  specialization: string;
  assigned_class: string;
  phone: string;
  email: string;
  qualification: string;
  photo_data_url: string;
  status: string;
  teacher_shift_start?: string;
  teacher_shift_end?: string;
  biometric_enroll_id?: string;
  created_at: string;
  updated_at: string;
}

interface DbTeacherAttendanceRow {
  id: string;
  date: string;
  teacher_id: string;
  teacher_name: string;
  assigned_class: string;
  status: string;
  verified_by_face: boolean;
  confidence: number;
  marked_at: string;
  marked_by: string;
  edited_at: string;
}

interface DbExamRow {
  id: string;
  owner_id: string;
  name: string;
  session: string;
  exam_date: string;
  classes_scope: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbResultRow {
  id: string;
  owner_id: string;
  student_id: string;
  student_name: string;
  class_name: string;
  section: string;
  admission_no: string;
  roll_no: string;
  father_name: string;
  mother_name: string;
  session: string;
  exam_name: string;
  subjects: SubjectMark[];
  total_max: number;
  total_obtained: number;
  percentage: number;
  grade: string;
  status: string;
  height_feet: string;
  weight_kg: string;
  uniform: string;
  hair: string;
  nail: string;
  shoes: string;
  attendance: string;
  home_work: string;
  hand_writing: string;
  created_at: string;
  updated_at: string;
}

interface DbStudentAttendanceRow {
  id: string;
  owner_id: string;
  date: string;
  class_name: string;
  section: string;
  present_count: number;
  absent_count: number;
  late_count: number;
  total_count: number;
  entries: AttendanceEntry[];
  marked_by: string;
  edited_at: string;
  created_at: string;
  updated_at: string;
}

interface DbActivityLogRow {
  id: string;
  seq: number;
  owner_id: string;
  actor_name: string;
  action: string;
  module: string;
  details: string;
  created_at: string;
}

const LEGACY_DB_PATH = path.resolve(process.cwd(), 'data', 'school-db.json');

export const DEFAULT_SUPER_ADMIN_USERNAME =
  (process.env.SUPER_ADMIN_USERNAME && process.env.SUPER_ADMIN_USERNAME.trim().toLowerCase()) ||
  'shamshad';
export const DEFAULT_SUPER_ADMIN_NAME = 'Shamshad Ansari';

export function makeSafeId(prefix: string): string {
  const rand = crypto.randomBytes(5).toString('hex');
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function nowLabel(): string {
  return new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || keyHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(keyHex)) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function defaultExamsList(): ExaminationRecord[] {
  const ts = nowLabel();
  return [
    {
      id: 'exm_middle_exam',
      ownerId: 'super_admin_primary',
      name: 'Middle Examination',
      session: '2026-27',
      examDate: '2026-08-15',
      classesScope: 'All Classes',
      status: 'Upcoming',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'exm_half_yearly',
      ownerId: 'super_admin_primary',
      name: 'Half Yearly Examination',
      session: '2026-27',
      examDate: '2026-10-15',
      classesScope: 'All Classes',
      status: 'Upcoming',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'exm_final_year',
      ownerId: 'super_admin_primary',
      name: 'Final Year Examination',
      session: '2026-27',
      examDate: '2027-03-15',
      classesScope: 'All Classes',
      status: 'Upcoming',
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function defaultSettingsRecord(): SchoolSettings {
  const ts = nowLabel();
  return {
    id: 'settings_default',
    ownerId: 'super_admin_primary',
    ...DEFAULT_SCHOOL_SETTINGS,
    createdAt: ts,
    updatedAt: ts,
  };
}

function wrapDbError(context: string, error: unknown): never {
  if (error instanceof SupabaseConfigError) {
    throw error;
  }
  const pgErr = error as { code?: string; message?: string } | null;
  const code = String(pgErr?.code || '');
  const msg = String(pgErr?.message || '');

  if (code === '42501' || /permission denied/i.test(msg)) {
    console.error(`Supabase permission error in ${context}:`, pgErr?.message || error);
    throw new SupabaseConfigError(
      'Supabase permission denied for table. Please run the GRANT SQL for service_role in Supabase SQL Editor AND ensure SUPABASE_SERVICE_ROLE_KEY uses your Secret (service_role) key.'
    );
  }

  if (code === '42P01' || code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)) {
    console.error(`Supabase schema error in ${context}:`, pgErr?.message || error);
    throw new SupabaseConfigError(
      'Required Supabase tables were not found. Please run supabase/schema.sql in your Supabase SQL Editor.'
    );
  }

  console.error(`Supabase error in ${context}:`, error);
  throw new Error('Supabase database query failed. Please verify your tables and try again.', {
    cause: error,
  });
}

// ---------- ROW MAPPERS ----------

function mapDbUser(row: DbUserRow): UserRow {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    assignedClass: row.assigned_class,
    classTeacherName: row.class_teacher_name,
    passwordHash: row.password_hash,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapUserToSuperAdmin(row: DbUserRow): StoredSuperAdmin {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    passwordHash: row.password_hash,
    updatedAt: row.updated_at,
  };
}

function mapUserToClassAdmin(row: DbUserRow): StoredClassAdmin {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    assignedClass: row.assigned_class,
    classTeacherName: row.class_teacher_name,
    active: Boolean(row.active),
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSettingsRow(row: DbSettingsRow): SchoolSettings {
  return {
    id: row.id,
    ownerId: row.owner_id,
    schoolName: row.school_name,
    shortName: row.short_name,
    motto: row.motto,
    affiliationNo: row.affiliation_no,
    address: row.address,
    defaultSession: row.default_session,
    defaultExam: row.default_exam,
    passPercentage: row.pass_percentage,
    attendanceStartTime: row.attendance_start_time,
    attendanceEndTime: row.attendance_end_time,
    attendanceTimeEnabled: Boolean(row.attendance_time_enabled),
    seeded: Boolean(row.seeded),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapClassRow(row: DbClassRow): SchoolClass {
  const rawList = Array.isArray(row.default_subjects) ? row.default_subjects : [];
  let hasFixedSubjects = false;
  const subjectConfigs: SubjectConfig[] = [];

  for (const item of rawList) {
    if (typeof item === 'string') {
      const name = sanitizeStr(item, 80);
      if (name) {
        subjectConfigs.push({
          name,
          maxMarks: 100,
          passMarks: getSubjectPassMarks(100, 33),
        });
      }
    } else if (item && typeof item === 'object') {
      const obj = item as Partial<SubjectConfig>;
      const name = sanitizeStr(String(obj.name || ''), 80);
      if (name) {
        hasFixedSubjects = true;
        const maxMarks = Number.isFinite(Number(obj.maxMarks))
          ? Math.max(1, Math.min(1000, Number(obj.maxMarks)))
          : 100;
        const rawPass = Number(obj.passMarks);
        const passMarks = Number.isFinite(rawPass)
          ? Math.max(0, Math.min(maxMarks, rawPass))
          : getSubjectPassMarks(maxMarks, 33);
        subjectConfigs.push({ name, maxMarks, passMarks });
      }
    }
  }

  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    order: row.order_index,
    sections: Array.isArray(row.sections) ? row.sections : ['A'],
    defaultSubjects: subjectConfigs.map((s) => s.name),
    subjectConfigs,
    hasFixedSubjects,
    classTeacher: row.class_teacher,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStudentRow(row: DbStudentRow): StudentRecord {
  const gender: 'Male' | 'Female' | 'Other' =
    row.gender === 'Female' || row.gender === 'Other' ? row.gender : 'Male';
  const status: 'Active' | 'Inactive' = row.status === 'Inactive' ? 'Inactive' : 'Active';
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    className: row.class_name,
    section: row.section,
    rollNo: row.roll_no,
    admissionNo: row.admission_no,
    fatherName: row.father_name,
    motherName: row.mother_name,
    phone: row.phone,
    gender,
    session: row.session,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTeacherRow(row: DbTeacherRow): TeacherRecord {
  const status: 'Active' | 'On Leave' | 'Inactive' =
    row.status === 'On Leave' || row.status === 'Inactive' ? row.status : 'Active';
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    designation: row.designation,
    specialization: row.specialization,
    assignedClass: row.assigned_class,
    phone: row.phone,
    email: row.email,
    qualification: row.qualification,
    photoDataUrl: row.photo_data_url,
    teacherShiftStart: row.teacher_shift_start || undefined,
    teacherShiftEnd: row.teacher_shift_end || undefined,
    biometricEnrollId: row.biometric_enroll_id || undefined,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTeacherAttendanceRow(row: DbTeacherAttendanceRow): TeacherAttendanceRecord {
  const status: 'Present' | 'Absent' | 'Late' | 'Leave' =
    row.status === 'Absent' || row.status === 'Late' || row.status === 'Leave'
      ? row.status
      : 'Present';
  return {
    id: row.id,
    date: row.date,
    teacherId: row.teacher_id,
    teacherName: row.teacher_name,
    assignedClass: row.assigned_class,
    status,
    verifiedByFace: Boolean(row.verified_by_face),
    confidence: row.confidence,
    markedAt: row.marked_at,
    markedBy: row.marked_by,
    editedAt: row.edited_at || undefined,
  };
}

function mapExamRow(row: DbExamRow): ExaminationRecord {
  const status: 'Upcoming' | 'Ongoing' | 'Completed' =
    row.status === 'Ongoing' || row.status === 'Completed' ? row.status : 'Upcoming';
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    session: row.session,
    examDate: row.exam_date,
    classesScope: row.classes_scope,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapResultRow(row: DbResultRow): ResultCardRecord {
  const grade = (['A+', 'A', 'B+', 'B', 'C', 'D'].includes(row.grade)
    ? row.grade
    : 'D') as GradeValue;
  const status: PassStatus = row.status === 'Pass' ? 'Pass' : 'Fail';
  return {
    id: row.id,
    ownerId: row.owner_id,
    studentId: row.student_id,
    studentName: row.student_name,
    className: row.class_name,
    section: row.section,
    admissionNo: row.admission_no,
    rollNo: row.roll_no,
    fatherName: row.father_name,
    motherName: row.mother_name,
    session: row.session,
    examName: row.exam_name,
    subjects: Array.isArray(row.subjects) ? row.subjects : [],
    totalMax: row.total_max,
    totalObtained: row.total_obtained,
    percentage: Number(row.percentage) || 0,
    grade,
    status,
    heightFeet: row.height_feet,
    weightKg: row.weight_kg,
    uniform: row.uniform,
    hair: row.hair,
    nail: row.nail,
    shoes: row.shoes,
    attendance: row.attendance,
    homeWork: row.home_work,
    handWriting: row.hand_writing,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStudentAttendanceRow(row: DbStudentAttendanceRow): AttendanceRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    date: row.date,
    className: row.class_name,
    section: row.section,
    presentCount: row.present_count,
    absentCount: row.absent_count,
    lateCount: row.late_count,
    totalCount: row.total_count,
    entries: Array.isArray(row.entries) ? row.entries : [],
    markedBy: row.marked_by || undefined,
    editedAt: row.edited_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLogRow(row: DbActivityLogRow): ActivityLogRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    actorName: row.actor_name,
    action: row.action,
    module: row.module,
    details: row.details,
    createdAt: row.created_at,
  };
}

// ---------- LAZY INITIALIZATION & ONE-TIME LEGACY DATA IMPORT ----------

let initPromise: Promise<void> | null = null;

interface LegacyDatabaseShape {
  superAdmin?: Partial<StoredSuperAdmin>;
  classAdmins?: StoredClassAdmin[];
  settings?: Partial<SchoolSettings>;
  classes?: SchoolClass[];
  students?: StudentRecord[];
  teachers?: TeacherRecord[];
  teacherAttendance?: TeacherAttendanceRecord[];
  exams?: ExaminationRecord[];
  results?: ResultCardRecord[];
  attendance?: AttendanceRecord[];
  logs?: ActivityLogRecord[];
}

async function migrateLegacyJsonIfEmpty(): Promise<void> {
  if (!fs.existsSync(LEGACY_DB_PATH)) return;
  let parsed: LegacyDatabaseShape;
  try {
    parsed = JSON.parse(fs.readFileSync(LEGACY_DB_PATH, 'utf8')) as LegacyDatabaseShape;
  } catch {
    return;
  }

  const supabase = getSupabaseClient();
  const ts = nowLabel();

  if (parsed.superAdmin?.username) {
    await supabase.from('users').upsert(
      {
        id: parsed.superAdmin.id || 'super_admin_primary',
        username: parsed.superAdmin.username.toLowerCase(),
        name: parsed.superAdmin.name || DEFAULT_SUPER_ADMIN_NAME,
        role: 'super_admin',
        assigned_class: 'ALL',
        class_teacher_name: parsed.superAdmin.name || DEFAULT_SUPER_ADMIN_NAME,
        password_hash: parsed.superAdmin.passwordHash || '',
        active: true,
        created_at: ts,
        updated_at: String(parsed.superAdmin.updatedAt || ts),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.classAdmins) && parsed.classAdmins.length > 0) {
    await supabase.from('users').upsert(
      parsed.classAdmins.map((admin) => ({
        id: admin.id,
        username: admin.username.toLowerCase(),
        name: admin.name,
        role: 'class_admin',
        assigned_class: admin.assignedClass,
        class_teacher_name: admin.classTeacherName,
        password_hash: admin.passwordHash,
        active: Boolean(admin.active),
        created_at: String(admin.createdAt || ts),
        updated_at: String(admin.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (parsed.settings) {
    const merged = { ...defaultSettingsRecord(), ...parsed.settings };
    await supabase.from('school_settings').upsert(
      {
        id: 'settings_default',
        owner_id: merged.ownerId || 'super_admin_primary',
        school_name: merged.schoolName,
        short_name: merged.shortName,
        motto: merged.motto,
        affiliation_no: merged.affiliationNo,
        address: merged.address,
        default_session: merged.defaultSession,
        default_exam: merged.defaultExam,
        pass_percentage: Number(merged.passPercentage) || 33,
        attendance_start_time: merged.attendanceStartTime,
        attendance_end_time: merged.attendanceEndTime,
        attendance_time_enabled: Boolean(merged.attendanceTimeEnabled),
        seeded: Boolean(merged.seeded),
        created_at: String(merged.createdAt || ts),
        updated_at: String(merged.updatedAt || ts),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.classes) && parsed.classes.length > 0) {
    await supabase.from('school_classes').upsert(
      parsed.classes.map((c) => ({
        id: c.id,
        owner_id: c.ownerId || 'super_admin_primary',
        name: c.name,
        order_index: Number(c.order) || 0,
        sections: Array.isArray(c.sections) ? c.sections : ['A'],
        default_subjects: Array.isArray(c.defaultSubjects) ? c.defaultSubjects : [],
        class_teacher: c.classTeacher || '',
        created_at: String(c.createdAt || ts),
        updated_at: String(c.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (!isTursoConfigured() && Array.isArray(parsed.students) && parsed.students.length > 0) {
    await supabase.from('students').upsert(
      parsed.students.map((s) => ({
        id: s.id,
        owner_id: s.ownerId || 'super_admin_primary',
        name: s.name,
        class_name: s.className,
        section: s.section || 'A',
        roll_no: s.rollNo || '01',
        admission_no: s.admissionNo || '',
        father_name: s.fatherName || '',
        mother_name: s.motherName || '',
        phone: s.phone || '',
        gender: s.gender || 'Male',
        session: s.session || '2026-27',
        status: s.status || 'Active',
        created_at: String(s.createdAt || ts),
        updated_at: String(s.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.teachers) && parsed.teachers.length > 0) {
    await supabase.from('teachers').upsert(
      parsed.teachers.map((t) => ({
        id: t.id,
        owner_id: t.ownerId || 'super_admin_primary',
        name: t.name,
        designation: t.designation || 'Assistant Teacher',
        specialization: t.specialization || '',
        assigned_class: t.assignedClass || '',
        phone: t.phone || '',
        email: t.email || '',
        qualification: t.qualification || '',
        photo_data_url: t.photoDataUrl || '',
        status: t.status || 'Active',
        created_at: String(t.createdAt || ts),
        updated_at: String(t.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.teacherAttendance) && parsed.teacherAttendance.length > 0) {
    await supabase.from('teacher_attendance').upsert(
      parsed.teacherAttendance.map((ta) => ({
        id: ta.id,
        date: ta.date,
        teacher_id: ta.teacherId,
        teacher_name: ta.teacherName,
        assigned_class: ta.assignedClass || '',
        status: ta.status || 'Present',
        verified_by_face: Boolean(ta.verifiedByFace),
        confidence: Number(ta.confidence) || 0,
        marked_at: ta.markedAt || ts,
        marked_by: ta.markedBy || 'Admin',
        edited_at: ta.editedAt || '',
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.exams) && parsed.exams.length > 0) {
    await supabase.from('examinations').upsert(
      parsed.exams.map((ex) => ({
        id: ex.id,
        owner_id: ex.ownerId || 'super_admin_primary',
        name: ex.name,
        session: ex.session || '2026-27',
        exam_date: ex.examDate || '2026-10-15',
        classes_scope: ex.classesScope || 'All Classes',
        status: ex.status || 'Upcoming',
        created_at: String(ex.createdAt || ts),
        updated_at: String(ex.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.results) && parsed.results.length > 0) {
    await supabase.from('results').upsert(
      parsed.results.map((r) => ({
        id: r.id,
        owner_id: r.ownerId || 'super_admin_primary',
        student_id: r.studentId || '',
        student_name: r.studentName,
        class_name: r.className,
        section: r.section || 'A',
        admission_no: r.admissionNo || '',
        roll_no: r.rollNo || '01',
        father_name: r.fatherName || '',
        mother_name: r.motherName || '',
        session: r.session || '2026-27',
        exam_name: r.examName || 'HALF YEARLY EXAMINATION',
        subjects: Array.isArray(r.subjects) ? r.subjects : [],
        total_max: Number(r.totalMax) || 0,
        total_obtained: Number(r.totalObtained) || 0,
        percentage: Number(r.percentage) || 0,
        grade: r.grade || 'D',
        status: r.status || 'Fail',
        height_feet: r.heightFeet || '',
        weight_kg: r.weightKg || '',
        uniform: r.uniform || '',
        hair: r.hair || '',
        nail: r.nail || '',
        shoes: r.shoes || '',
        attendance: r.attendance || '',
        home_work: r.homeWork || '',
        hand_writing: r.handWriting || '',
        created_at: String(r.createdAt || ts),
        updated_at: String(r.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.attendance) && parsed.attendance.length > 0) {
    await supabase.from('student_attendance').upsert(
      parsed.attendance.map((att) => ({
        id: att.id,
        owner_id: att.ownerId || 'super_admin_primary',
        date: att.date,
        class_name: att.className,
        section: att.section || 'A',
        present_count: Number(att.presentCount) || 0,
        absent_count: Number(att.absentCount) || 0,
        late_count: Number(att.lateCount) || 0,
        total_count: Number(att.totalCount) || 0,
        entries: Array.isArray(att.entries) ? att.entries : [],
        marked_by: att.markedBy || '',
        edited_at: att.editedAt || '',
        created_at: String(att.createdAt || ts),
        updated_at: String(att.updatedAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  if (Array.isArray(parsed.logs) && parsed.logs.length > 0) {
    const oldestFirst = [...parsed.logs].slice(0, 200).reverse();
    await supabase.from('activity_logs').upsert(
      oldestFirst.map((l) => ({
        id: l.id,
        owner_id: l.ownerId || 'system',
        actor_name: l.actorName || 'Admin',
        action: l.action || 'Updated',
        module: l.module || 'System',
        details: l.details || '',
        created_at: String(l.createdAt || ts),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }
}

export async function ensureSchoolInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const supabase = getSupabaseClient();

      const { data: existingUsers, error: userErr } = await supabase
        .from('users')
        .select('id')
        .limit(1);
      if (userErr) throw userErr;

      if (!existingUsers || existingUsers.length === 0) {
        await migrateLegacyJsonIfEmpty();
      }

      const { data: superRows, error: superErr } = await supabase
        .from('users')
        .select('id')
        .eq('role', 'super_admin')
        .limit(1);
      if (superErr) throw superErr;

      if (!superRows || superRows.length === 0) {
        const ts = nowLabel();
        const envPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
        const { error: insertSuperErr } = await supabase.from('users').upsert(
          {
            id: 'super_admin_primary',
            username: DEFAULT_SUPER_ADMIN_USERNAME,
            name: DEFAULT_SUPER_ADMIN_NAME,
            role: 'super_admin',
            assigned_class: 'ALL',
            class_teacher_name: DEFAULT_SUPER_ADMIN_NAME,
            password_hash: envPass ? hashPassword(envPass) : '',
            active: true,
            created_at: ts,
            updated_at: ts,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
        if (insertSuperErr) throw insertSuperErr;
      }

      const { data: settingsRows, error: settingsErr } = await supabase
        .from('school_settings')
        .select('id, pass_percentage')
        .eq('id', 'settings_default')
        .limit(1);
      if (settingsErr) throw settingsErr;

      if (!settingsRows || settingsRows.length === 0) {
        const def = defaultSettingsRecord();
        const { error: insertSetErr } = await supabase.from('school_settings').upsert(
          {
            id: def.id,
            owner_id: def.ownerId,
            school_name: def.schoolName,
            short_name: def.shortName,
            motto: def.motto,
            affiliation_no: def.affiliationNo,
            address: def.address,
            default_session: def.defaultSession,
            default_exam: def.defaultExam,
            pass_percentage: def.passPercentage,
            attendance_start_time: def.attendanceStartTime,
            attendance_end_time: def.attendanceEndTime,
            attendance_time_enabled: def.attendanceTimeEnabled,
            seeded: def.seeded,
            created_at: String(def.createdAt),
            updated_at: String(def.updatedAt),
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
        if (insertSetErr) throw insertSetErr;
      } else if (settingsRows[0].pass_percentage === 35) {
        await supabase
          .from('school_settings')
          .update({ pass_percentage: 33, updated_at: nowLabel() })
          .eq('id', 'settings_default');
      }

      const { data: existingExams, error: examErr } = await supabase
        .from('examinations')
        .select('id, name');
      if (examErr) throw examErr;

      if (!existingExams || existingExams.length === 0) {
        const { error: insertExErr } = await supabase.from('examinations').upsert(
          defaultExamsList().map((ex) => ({
            id: ex.id,
            owner_id: ex.ownerId,
            name: ex.name,
            session: ex.session,
            exam_date: ex.examDate,
            classes_scope: ex.classesScope,
            status: ex.status,
            created_at: String(ex.createdAt),
            updated_at: String(ex.updatedAt),
          })),
          { onConflict: 'id', ignoreDuplicates: true }
        );
        if (insertExErr) throw insertExErr;
      } else if (
        existingExams.length === 2 &&
        existingExams.some((e) => e.id === 'exm_half_yearly') &&
        existingExams.some((e) => e.id === 'exm_final_year') &&
        !existingExams.some((e) => /middle/i.test(String(e.name || '')))
      ) {
        const middle = defaultExamsList()[0];
        await supabase.from('examinations').upsert(
          {
            id: middle.id,
            owner_id: middle.ownerId,
            name: middle.name,
            session: middle.session,
            exam_date: middle.examDate,
            classes_scope: middle.classesScope,
            status: middle.status,
            created_at: String(middle.createdAt),
            updated_at: String(middle.updatedAt),
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      }
    })().catch((err) => {
      initPromise = null;
      wrapDbError('ensureSchoolInitialized', err);
    });
  }
  return initPromise;
}

// ---------- USERS / AUTH ----------

export async function getSuperAdmin(): Promise<StoredSuperAdmin> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'super_admin')
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Primary Super Admin account missing.');
    return mapUserToSuperAdmin(data as DbUserRow);
  } catch (err) {
    wrapDbError('getSuperAdmin', err);
  }
}

export async function updateSuperAdmin(payload: {
  id: string;
  username: string;
  name: string;
  passwordHash: string;
  updatedAt: string;
}): Promise<StoredSuperAdmin> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('users').upsert(
      {
        id: payload.id,
        username: payload.username,
        name: payload.name,
        role: 'super_admin',
        assigned_class: 'ALL',
        class_teacher_name: payload.name,
        password_hash: payload.passwordHash,
        active: true,
        created_at: payload.updatedAt,
        updated_at: payload.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return payload;
  } catch (err) {
    wrapDbError('updateSuperAdmin', err);
  }
}

export async function getUserById(id: string): Promise<UserRow | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapDbUser(data as DbUserRow) : null;
  } catch (err) {
    wrapDbError('getUserById', err);
  }
}

export async function getUserByUsername(username: string): Promise<UserRow | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username.toLowerCase())
      .maybeSingle();
    if (error) throw error;
    return data ? mapDbUser(data as DbUserRow) : null;
  } catch (err) {
    wrapDbError('getUserByUsername', err);
  }
}

export async function listClassAdmins(): Promise<StoredClassAdmin[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'class_admin')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as DbUserRow[]).map(mapUserToClassAdmin);
  } catch (err) {
    wrapDbError('listClassAdmins', err);
  }
}

export async function createClassAdminRecord(
  record: StoredClassAdmin
): Promise<StoredClassAdmin> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('users').insert({
      id: record.id,
      username: record.username.toLowerCase(),
      name: record.name,
      role: 'class_admin',
      assigned_class: record.assignedClass,
      class_teacher_name: record.classTeacherName,
      password_hash: record.passwordHash,
      active: record.active,
      created_at: String(record.createdAt || nowLabel()),
      updated_at: String(record.updatedAt || nowLabel()),
    });
    if (error) throw error;
    return record;
  } catch (err) {
    wrapDbError('createClassAdminRecord', err);
  }
}

export async function updateClassAdminRecord(
  record: StoredClassAdmin
): Promise<StoredClassAdmin> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('users')
      .update({
        username: record.username.toLowerCase(),
        name: record.name,
        assigned_class: record.assignedClass,
        class_teacher_name: record.classTeacherName,
        active: record.active,
        password_hash: record.passwordHash,
        updated_at: String(record.updatedAt || nowLabel()),
      })
      .eq('id', record.id)
      .eq('role', 'class_admin');
    if (error) throw error;
    return record;
  } catch (err) {
    wrapDbError('updateClassAdminRecord', err);
  }
}

export async function updateUserPassword(
  id: string,
  passwordHash: string,
  updatedAt: string
): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('users')
      .update({ password_hash: passwordHash, updated_at: updatedAt })
      .eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('updateUserPassword', err);
  }
}

export async function deleteClassAdminRecord(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('users')
      .delete()
      .eq('id', id)
      .eq('role', 'class_admin');
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteClassAdminRecord', err);
  }
}

// ---------- SCHOOL SETTINGS ----------

export async function getSettings(): Promise<SchoolSettings> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('school_settings')
      .select('*')
      .eq('id', 'settings_default')
      .maybeSingle();
    if (error) throw error;
    return data ? mapSettingsRow(data as DbSettingsRow) : defaultSettingsRecord();
  } catch (err) {
    wrapDbError('getSettings', err);
  }
}

export async function saveSettings(record: SchoolSettings): Promise<SchoolSettings> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const { error } = await supabase.from('school_settings').upsert(
      {
        id: 'settings_default',
        owner_id: record.ownerId,
        school_name: record.schoolName,
        short_name: record.shortName,
        motto: record.motto,
        affiliation_no: record.affiliationNo,
        address: record.address,
        default_session: record.defaultSession,
        default_exam: record.defaultExam,
        pass_percentage: record.passPercentage,
        attendance_start_time: record.attendanceStartTime,
        attendance_end_time: record.attendanceEndTime,
        attendance_time_enabled: record.attendanceTimeEnabled,
        seeded: record.seeded,
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('saveSettings', err);
  }
}

// ---------- CLASSES ----------

export async function listClasses(): Promise<SchoolClass[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('school_classes')
      .select('*')
      .order('order_index', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as DbClassRow[]).map(mapClassRow);
  } catch (err) {
    wrapDbError('listClasses', err);
  }
}

export async function getClassById(id: string): Promise<SchoolClass | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('school_classes')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapClassRow(data as DbClassRow) : null;
  } catch (err) {
    wrapDbError('getClassById', err);
  }
}

export async function upsertClass(record: SchoolClass): Promise<SchoolClass> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const serializedSubjects =
      record.hasFixedSubjects && Array.isArray(record.subjectConfigs) && record.subjectConfigs.length > 0
        ? record.subjectConfigs
        : record.defaultSubjects;
    const { error } = await supabase.from('school_classes').upsert(
      {
        id: record.id,
        owner_id: record.ownerId,
        name: record.name,
        order_index: record.order,
        sections: record.sections,
        default_subjects: serializedSubjects,
        class_teacher: record.classTeacher,
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('upsertClass', err);
  }
}

export async function deleteClassById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('school_classes').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteClassById', err);
  }
}

// ---------- STUDENTS (TURSO PRIMARY — ZERO SUPABASE WHEN TURSO IS CONFIGURED) ----------

export async function readLegacySupabaseStudentsOnce(): Promise<StudentRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const allRows: DbStudentRow[] = [];
    const pageSize = 1000;
    for (let from = 0; from < 20_000; from += pageSize) {
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
      }
      const chunk = (data ?? []) as DbStudentRow[];
      allRows.push(...chunk);
      if (chunk.length < pageSize) break;
    }
    return allRows.map(mapStudentRow);
  } catch {
    return [];
  }
}

export async function listStudents(): Promise<StudentRecord[]> {
  try {
    if (isTursoConfigured()) {
      return await listStudentsFromTurso();
    }
    return await readLegacySupabaseStudentsOnce();
  } catch (err) {
    wrapDbError('listStudents', err);
  }
}

export async function getStudentById(id: string): Promise<StudentRecord | null> {
  try {
    if (isTursoConfigured()) {
      return await getStudentByIdFromTurso(id);
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapStudentRow(data as DbStudentRow) : null;
  } catch (err) {
    wrapDbError('getStudentById', err);
  }
}

export async function upsertStudent(record: StudentRecord): Promise<StudentRecord> {
  try {
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const savedStudent = { ...record, createdAt, updatedAt };
    if (isTursoConfigured()) {
      await upsertStudentInTurso(savedStudent);
      return savedStudent;
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('students').upsert(
      {
        id: record.id,
        owner_id: record.ownerId,
        name: record.name,
        class_name: record.className,
        section: record.section,
        roll_no: record.rollNo,
        admission_no: record.admissionNo,
        father_name: record.fatherName,
        mother_name: record.motherName,
        phone: record.phone,
        gender: record.gender,
        session: record.session,
        status: record.status,
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return savedStudent;
  } catch (err) {
    wrapDbError('upsertStudent', err);
  }
}

export async function insertStudentsBulk(records: StudentRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    if (isTursoConfigured()) {
      await upsertStudentsBulkInTurso(records);
      return;
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const mapped = records.map((r) => ({
      id: r.id,
      owner_id: r.ownerId,
      name: r.name,
      class_name: r.className,
      section: r.section,
      roll_no: r.rollNo,
      admission_no: r.admissionNo,
      father_name: r.fatherName,
      mother_name: r.motherName,
      phone: r.phone,
      gender: r.gender,
      session: r.session,
      status: r.status,
      created_at: String(r.createdAt || nowLabel()),
      updated_at: String(r.updatedAt || nowLabel()),
    }));

    const chunkSize = 200;
    for (let i = 0; i < mapped.length; i += chunkSize) {
      const { error } = await supabase.from('students').insert(mapped.slice(i, i + chunkSize));
      if (error) throw error;
    }
  } catch (err) {
    wrapDbError('insertStudentsBulk', err);
  }
}

export async function deleteStudentById(id: string): Promise<void> {
  try {
    if (isTursoConfigured()) {
      await deleteStudentFromTurso(id);
      return;
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('students').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteStudentById', err);
  }
}

export async function deleteStudentsByIds(
  ids: string[],
  allowedClassName?: string
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter((x) => typeof x === 'string' && x.trim().length > 0)));
  if (uniqueIds.length === 0) return 0;
  try {
    if (isTursoConfigured()) {
      return await deleteStudentsByIdsFromTurso(uniqueIds, allowedClassName);
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    let deletedCount = 0;
    const chunkSize = 200;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      let query = supabase.from('students').delete({ count: 'exact' }).in('id', chunk);
      if (allowedClassName) {
        query = query.ilike('class_name', allowedClassName);
      }
      const { error, count } = await query;
      if (error) throw error;
      deletedCount += count ?? chunk.length;
    }
    return deletedCount;
  } catch (err) {
    wrapDbError('deleteStudentsByIds', err);
  }
}

export async function deleteAllStudents(className?: string): Promise<number> {
  try {
    if (isTursoConfigured()) {
      return await deleteAllStudentsFromTurso(className);
    }
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    let query = supabase.from('students').delete({ count: 'exact' });
    if (className && className.toUpperCase() !== 'ALL') {
      query = query.ilike('class_name', className);
    } else {
      query = query.neq('id', '');
    }
    const { error, count } = await query;
    if (error) throw error;
    return count ?? 0;
  } catch (err) {
    wrapDbError('deleteAllStudents', err);
  }
}

// ---------- TEACHERS & TEACHER ATTENDANCE ----------

export async function listTeachers(): Promise<TeacherRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teachers')
      .select('*')
      .order('id', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as DbTeacherRow[]).map(mapTeacherRow);
  } catch (err) {
    wrapDbError('listTeachers', err);
  }
}

export async function getTeacherById(id: string): Promise<TeacherRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teachers')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapTeacherRow(data as DbTeacherRow) : null;
  } catch (err) {
    wrapDbError('getTeacherById', err);
  }
}

export async function upsertTeacher(record: TeacherRecord): Promise<TeacherRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const basePayload = {
      id: record.id,
      owner_id: record.ownerId,
      name: record.name,
      designation: record.designation,
      specialization: record.specialization,
      assigned_class: record.assignedClass,
      phone: record.phone,
      email: record.email,
      qualification: record.qualification,
      photo_data_url:
        record.photoDataUrl && !/^data:image\//i.test(record.photoDataUrl.trim())
          ? record.photoDataUrl.trim()
          : '',
      status: record.status,
      created_at: createdAt,
      updated_at: updatedAt,
    };
    const extendedPayload = {
      ...basePayload,
      ...(record.teacherShiftStart !== undefined
        ? { teacher_shift_start: record.teacherShiftStart }
        : {}),
      ...(record.teacherShiftEnd !== undefined
        ? { teacher_shift_end: record.teacherShiftEnd }
        : {}),
      ...(record.biometricEnrollId !== undefined
        ? { biometric_enroll_id: record.biometricEnrollId }
        : {}),
    };
    let { error } = await supabase.from('teachers').upsert(extendedPayload, { onConflict: 'id' });
    if (error && (error.code === '42703' || error.code === 'PGRST204' || /Could not find.*column|does not exist/i.test(error.message || ''))) {
      const retry = await supabase.from('teachers').upsert(basePayload, { onConflict: 'id' });
      error = retry.error;
    }
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('upsertTeacher', err);
  }
}

export async function deleteTeacherById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('teachers').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteTeacherById', err);
  }
}

export async function listTeacherAttendance(): Promise<TeacherAttendanceRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teacher_attendance')
      .select('*')
      .order('date', { ascending: false })
      .order('marked_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as DbTeacherAttendanceRow[]).map(mapTeacherAttendanceRow);
  } catch (err) {
    wrapDbError('listTeacherAttendance', err);
  }
}

export async function getTeacherAttendanceById(
  id: string
): Promise<TeacherAttendanceRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teacher_attendance')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapTeacherAttendanceRow(data as DbTeacherAttendanceRow) : null;
  } catch (err) {
    wrapDbError('getTeacherAttendanceById', err);
  }
}

export async function getTeacherAttendanceByDateAndTeacher(
  date: string,
  teacherId: string
): Promise<TeacherAttendanceRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teacher_attendance')
      .select('*')
      .eq('date', date)
      .eq('teacher_id', teacherId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapTeacherAttendanceRow(data as DbTeacherAttendanceRow) : null;
  } catch (err) {
    wrapDbError('getTeacherAttendanceByDateAndTeacher', err);
  }
}

export async function insertTeacherAttendanceRecord(
  record: TeacherAttendanceRecord
): Promise<TeacherAttendanceRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('teacher_attendance').insert({
      id: record.id,
      date: record.date,
      teacher_id: record.teacherId,
      teacher_name: record.teacherName,
      assigned_class: record.assignedClass,
      status: record.status,
      verified_by_face: record.verifiedByFace,
      confidence: record.confidence ?? 0,
      marked_at: record.markedAt,
      marked_by: record.markedBy,
      edited_at: record.editedAt || '',
    });
    if (error) throw error;
    return record;
  } catch (err) {
    wrapDbError('insertTeacherAttendanceRecord', err);
  }
}

export async function updateTeacherAttendanceStatus(
  id: string,
  status: 'Present' | 'Absent' | 'Late',
  editedAt: string
): Promise<TeacherAttendanceRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('teacher_attendance')
      .update({ status, edited_at: editedAt })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    return data ? mapTeacherAttendanceRow(data as DbTeacherAttendanceRow) : null;
  } catch (err) {
    wrapDbError('updateTeacherAttendanceStatus', err);
  }
}

export async function upsertTeacherAttendanceRecord(
  record: TeacherAttendanceRecord
): Promise<TeacherAttendanceRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('teacher_attendance').upsert(
      {
        id: record.id,
        date: record.date,
        teacher_id: record.teacherId,
        teacher_name: record.teacherName,
        assigned_class: record.assignedClass,
        status: record.status,
        verified_by_face: record.verifiedByFace,
        confidence: record.confidence ?? 0,
        marked_at: record.markedAt,
        marked_by: record.markedBy,
        edited_at: record.editedAt || '',
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return record;
  } catch (err) {
    wrapDbError('upsertTeacherAttendanceRecord', err);
  }
}

export async function deleteTeacherAttendanceById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('teacher_attendance').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteTeacherAttendanceById', err);
  }
}

// ---------- EXAMINATIONS ----------

export async function listExams(): Promise<ExaminationRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('examinations')
      .select('*')
      .order('exam_date', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as DbExamRow[]).map(mapExamRow);
  } catch (err) {
    wrapDbError('listExams', err);
  }
}

export async function getExamById(id: string): Promise<ExaminationRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('examinations')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapExamRow(data as DbExamRow) : null;
  } catch (err) {
    wrapDbError('getExamById', err);
  }
}

export async function upsertExam(record: ExaminationRecord): Promise<ExaminationRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const { error } = await supabase.from('examinations').upsert(
      {
        id: record.id,
        owner_id: record.ownerId,
        name: record.name,
        session: record.session,
        exam_date: record.examDate,
        classes_scope: record.classesScope,
        status: record.status,
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('upsertExam', err);
  }
}

export async function deleteExamById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('examinations').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteExamById', err);
  }
}

// ---------- RESULTS ----------

export async function listResults(): Promise<ResultCardRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const allRows: DbResultRow[] = [];
    const pageSize = 1000;
    for (let from = 0; from < 20_000; from += pageSize) {
      const { data, error } = await supabase
        .from('results')
        .select('*')
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      const chunk = (data ?? []) as DbResultRow[];
      allRows.push(...chunk);
      if (chunk.length < pageSize) break;
    }
    return allRows.map(mapResultRow);
  } catch (err) {
    wrapDbError('listResults', err);
  }
}

export async function getResultById(id: string): Promise<ResultCardRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('results')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapResultRow(data as DbResultRow) : null;
  } catch (err) {
    wrapDbError('getResultById', err);
  }
}

export async function upsertResult(record: ResultCardRecord): Promise<ResultCardRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const { error } = await supabase.from('results').upsert(
      {
        id: record.id,
        owner_id: record.ownerId,
        student_id: record.studentId,
        student_name: record.studentName,
        class_name: record.className,
        section: record.section,
        admission_no: record.admissionNo,
        roll_no: record.rollNo,
        father_name: record.fatherName,
        mother_name: record.motherName,
        session: record.session,
        exam_name: record.examName,
        subjects: record.subjects,
        total_max: record.totalMax,
        total_obtained: record.totalObtained,
        percentage: record.percentage,
        grade: record.grade,
        status: record.status,
        height_feet: record.heightFeet,
        weight_kg: record.weightKg,
        uniform: record.uniform,
        hair: record.hair,
        nail: record.nail,
        shoes: record.shoes,
        attendance: record.attendance,
        home_work: record.homeWork,
        hand_writing: record.handWriting,
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('upsertResult', err);
  }
}

export async function insertResultsBulk(records: ResultCardRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('results').insert(
      records.map((r) => ({
        id: r.id,
        owner_id: r.ownerId,
        student_id: r.studentId,
        student_name: r.studentName,
        class_name: r.className,
        section: r.section,
        admission_no: r.admissionNo,
        roll_no: r.rollNo,
        father_name: r.fatherName,
        mother_name: r.motherName,
        session: r.session,
        exam_name: r.examName,
        subjects: r.subjects,
        total_max: r.totalMax,
        total_obtained: r.totalObtained,
        percentage: r.percentage,
        grade: r.grade,
        status: r.status,
        height_feet: r.heightFeet,
        weight_kg: r.weightKg,
        uniform: r.uniform,
        hair: r.hair,
        nail: r.nail,
        shoes: r.shoes,
        attendance: r.attendance,
        home_work: r.homeWork,
        hand_writing: r.handWriting,
        created_at: String(r.createdAt || nowLabel()),
        updated_at: String(r.updatedAt || nowLabel()),
      }))
    );
    if (error) throw error;
  } catch (err) {
    wrapDbError('insertResultsBulk', err);
  }
}

export async function recalculateRollNumbersByMarks(options?: {
  className?: string;
  examName?: string;
  session?: string;
}): Promise<{
  updatedResults: number;
  updatedStudents: number;
  rollMap: Record<string, string>;
}> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const [allResults, allStudents] = await Promise.all([listResults(), listStudents()]);

    const filterClass = options?.className ? normalizeClassName(options.className) : null;
    const filterExam = options?.examName ? options.examName.trim().toUpperCase() : null;
    const filterSession = options?.session ? options.session.trim().toLowerCase() : null;

    const groups = new Map<string, ResultCardRecord[]>();
    for (const r of allResults) {
      const clsKey = normalizeClassName(r.className);
      const examKey = r.examName.trim().toUpperCase();
      const sessKey = r.session.trim().toLowerCase();

      if (filterClass && clsKey !== filterClass) continue;
      if (filterExam && examKey !== filterExam) continue;
      if (filterSession && sessKey !== filterSession) continue;

      const key = `${clsKey}|||${examKey}|||${sessKey}`;
      const list = groups.get(key) ?? [];
      list.push(r);
      groups.set(key, list);
    }

    const rollMap: Record<string, string> = {};
    const resultUpdates: Array<{ id: string; rollNo: string }> = [];
    const studentRollUpdates = new Map<string, string>();
    const ts = nowLabel();

    for (const [, list] of groups.entries()) {
      const sorted = [...list].sort((a, b) => {
        if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
        if (b.percentage !== a.percentage) return b.percentage - a.percentage;
        return a.studentName.localeCompare(b.studentName, undefined, { sensitivity: 'base' });
      });

      sorted.forEach((res, idx) => {
        const newRoll = String(idx + 1).padStart(2, '0');
        rollMap[res.id] = newRoll;
        if (res.rollNo !== newRoll) {
          resultUpdates.push({ id: res.id, rollNo: newRoll });
        }

        const matchedStu =
          (res.studentId ? allStudents.find((s) => s.id === res.studentId) : undefined) ||
          allStudents.find(
            (s) =>
              normalizeClassName(s.className) === normalizeClassName(res.className) &&
              s.name.trim().toLowerCase() === res.studentName.trim().toLowerCase()
          );
        if (matchedStu && matchedStu.rollNo !== newRoll) {
          studentRollUpdates.set(matchedStu.id, newRoll);
        }
      });
    }

    // Apply result roll updates in parallel batches
    const batchSize = 20;
    for (let i = 0; i < resultUpdates.length; i += batchSize) {
      const chunk = resultUpdates.slice(i, i + batchSize);
      await Promise.all(
        chunk.map(async (u) => {
          const { error } = await supabase
            .from('results')
            .update({ roll_no: u.rollNo, updated_at: ts })
            .eq('id', u.id);
          if (error) throw error;
        })
      );
    }

    // Apply student roll updates (exclusively in Turso when configured!)
    const stuEntries = Array.from(studentRollUpdates.entries());
    if (isTursoConfigured()) {
      await updateStudentRollNumbersInTurso(
        stuEntries.map(([id, rollNo]) => ({ id, rollNo })),
        ts
      );
    } else {
      for (let i = 0; i < stuEntries.length; i += batchSize) {
        const chunk = stuEntries.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async ([stuId, newRoll]) => {
            const { error } = await supabase
              .from('students')
              .update({ roll_no: newRoll, updated_at: ts })
              .eq('id', stuId);
            if (error) throw error;
          })
        );
      }
    }

    return {
      updatedResults: resultUpdates.length,
      updatedStudents: stuEntries.length,
      rollMap,
    };
  } catch (err) {
    wrapDbError('recalculateRollNumbersByMarks', err);
  }
}

export async function deleteResultById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('results').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteResultById', err);
  }
}

// ---------- STUDENT ATTENDANCE ----------

export async function listStudentAttendance(): Promise<AttendanceRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('student_attendance')
      .select('*')
      .order('date', { ascending: false })
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as DbStudentAttendanceRow[]).map(mapStudentAttendanceRow);
  } catch (err) {
    wrapDbError('listStudentAttendance', err);
  }
}

export async function getStudentAttendanceById(
  id: string
): Promise<AttendanceRecord | null> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('student_attendance')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapStudentAttendanceRow(data as DbStudentAttendanceRow) : null;
  } catch (err) {
    wrapDbError('getStudentAttendanceById', err);
  }
}

export async function upsertStudentAttendance(
  record: AttendanceRecord
): Promise<AttendanceRecord> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const createdAt = String(record.createdAt || nowLabel());
    const updatedAt = String(record.updatedAt || nowLabel());
    const { error } = await supabase.from('student_attendance').upsert(
      {
        id: record.id,
        owner_id: record.ownerId,
        date: record.date,
        class_name: record.className,
        section: record.section,
        present_count: record.presentCount,
        absent_count: record.absentCount,
        late_count: record.lateCount,
        total_count: record.totalCount,
        entries: record.entries,
        marked_by: record.markedBy || '',
        edited_at: record.editedAt || '',
        created_at: createdAt,
        updated_at: updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
    return { ...record, createdAt, updatedAt };
  } catch (err) {
    wrapDbError('upsertStudentAttendance', err);
  }
}

export async function deleteStudentAttendanceById(id: string): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('student_attendance').delete().eq('id', id);
    if (error) throw error;
  } catch (err) {
    wrapDbError('deleteStudentAttendanceById', err);
  }
}

// ---------- ACTIVITY LOGS ----------

export async function listActivityLogs(limitCount = 200): Promise<ActivityLogRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*')
      .order('seq', { ascending: false })
      .limit(limitCount);
    if (error) throw error;
    return ((data ?? []) as DbActivityLogRow[]).map(mapLogRow);
  } catch (err) {
    wrapDbError('listActivityLogs', err);
  }
}

export async function appendActivityLog(
  actorName: string,
  action: string,
  module: string,
  details: string
): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('activity_logs').insert({
      id: makeSafeId('log'),
      owner_id: 'system',
      actor_name: sanitizeStr(actorName, 80) || 'Admin',
      action: sanitizeStr(action, 80) || 'Updated',
      module: sanitizeStr(module, 40) || 'System',
      details: sanitizeStr(details, 300) || 'Action recorded',
      created_at: nowLabel(),
    });
    if (error) throw error;
  } catch (err) {
    wrapDbError('appendActivityLog', err);
  }
}

// ---------- SEED / RESET HELPERS ----------

export async function insertClassesIfEmpty(sampleClasses: SchoolClass[]): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data: existing, error: checkErr } = await supabase
      .from('school_classes')
      .select('id')
      .limit(1);
    if (checkErr) throw checkErr;
    if ((existing && existing.length > 0) || sampleClasses.length === 0) return;
    const { error } = await supabase.from('school_classes').insert(
      sampleClasses.map((c) => ({
        id: c.id,
        owner_id: c.ownerId,
        name: c.name,
        order_index: c.order,
        sections: c.sections,
        default_subjects: c.defaultSubjects,
        class_teacher: c.classTeacher,
        created_at: String(c.createdAt || nowLabel()),
        updated_at: String(c.updatedAt || nowLabel()),
      }))
    );
    if (error) throw error;
  } catch (err) {
    wrapDbError('insertClassesIfEmpty', err);
  }
}

export async function resetSchoolRecords(): Promise<void> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const tablesToClear = [
      'school_classes',
      'students',
      'teachers',
      'teacher_attendance',
      'examinations',
      'results',
      'student_attendance',
      'activity_logs',
    ];
    for (const table of tablesToClear) {
      const { error } = await supabase.from(table).delete().neq('id', '');
      if (error) throw error;
    }

    await saveSettings(defaultSettingsRecord());
    const { error: exErr } = await supabase.from('examinations').upsert(
      defaultExamsList().map((ex) => ({
        id: ex.id,
        owner_id: ex.ownerId,
        name: ex.name,
        session: ex.session,
        exam_date: ex.examDate,
        classes_scope: ex.classesScope,
        status: ex.status,
        created_at: String(ex.createdAt),
        updated_at: String(ex.updatedAt),
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (exErr) throw exErr;
    await clearStudentFeesStorage().catch(() => {
      // Non-fatal if storage bucket has no fees file yet
    });
  } catch (err) {
    wrapDbError('resetSchoolRecords', err);
  }
}

// ---------- UPLOADED RESULT PDF ARCHIVE (SUPABASE STORAGE) ----------

export const RESULT_PDF_BUCKET = 'result-pdfs';
let pdfBucketReadyPromise: Promise<void> | null = null;

export async function ensureResultPdfBucket(): Promise<void> {
  if (!pdfBucketReadyPromise) {
    pdfBucketReadyPromise = (async () => {
      const supabase = getSupabaseClient();
      const { data: bucket, error: getErr } = await supabase.storage.getBucket(RESULT_PDF_BUCKET);
      if (bucket && !getErr) return;

      const { error: createErr } = await supabase.storage.createBucket(RESULT_PDF_BUCKET, {
        public: false,
        fileSizeLimit: 10 * 1024 * 1024,
      });
      if (createErr && !/already exists|duplicate/i.test(String(createErr.message || ''))) {
        throw createErr;
      }
    })().catch((err) => {
      pdfBucketReadyPromise = null;
      throw err;
    });
  }
  return pdfBucketReadyPromise;
}

export async function saveUploadedPdfRecord(
  record: UploadedResultPdfRecord,
  fileBuffer: Buffer
): Promise<UploadedResultPdfRecord> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();

    const { error: fileErr } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .upload(`files/${record.id}`, fileBuffer, {
        contentType: record.mimeType || 'application/pdf',
        upsert: true,
      });
    if (fileErr) throw fileErr;

    const metaBuf = Buffer.from(JSON.stringify(record), 'utf8');
    const { error: metaErr } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .upload(`meta/${record.id}.json`, metaBuf, {
        contentType: 'application/json',
        upsert: true,
      });
    if (metaErr) throw metaErr;

    return record;
  } catch (err) {
    wrapDbError('saveUploadedPdfRecord', err);
  }
}

export async function listUploadedPdfRecords(): Promise<UploadedResultPdfRecord[]> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();

    const { data: items, error: listErr } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .list('meta', {
        limit: 1000,
        sortBy: { column: 'created_at', order: 'desc' },
      });
    if (listErr) throw listErr;

    const jsonFiles = (items ?? []).filter((f) => f.name && f.name.endsWith('.json'));
    if (jsonFiles.length === 0) return [];

    const records: UploadedResultPdfRecord[] = [];
    const batchSize = 15;
    for (let i = 0; i < jsonFiles.length; i += batchSize) {
      const batch = jsonFiles.slice(i, i + batchSize);
      const settled = await Promise.all(
        batch.map(async (entry) => {
          const { data, error } = await supabase.storage
            .from(RESULT_PDF_BUCKET)
            .download(`meta/${entry.name}`);
          if (error || !data) return null;
          try {
            const text = await data.text();
            return JSON.parse(text) as UploadedResultPdfRecord;
          } catch {
            return null;
          }
        })
      );
      for (const rec of settled) {
        if (rec && rec.id) records.push(rec);
      }
    }

    records.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    return records;
  } catch (err) {
    wrapDbError('listUploadedPdfRecords', err);
  }
}

export async function getUploadedPdfFile(
  id: string
): Promise<{ record: UploadedResultPdfRecord; buffer: Buffer } | null> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();

    const [{ data: metaBlob, error: metaErr }, { data: fileBlob, error: fileErr }] =
      await Promise.all([
        supabase.storage.from(RESULT_PDF_BUCKET).download(`meta/${id}.json`),
        supabase.storage.from(RESULT_PDF_BUCKET).download(`files/${id}`),
      ]);

    if (metaErr || fileErr || !metaBlob || !fileBlob) {
      return null;
    }

    const record = JSON.parse(await metaBlob.text()) as UploadedResultPdfRecord;
    const arrayBuffer = await fileBlob.arrayBuffer();
    return { record, buffer: Buffer.from(arrayBuffer) };
  } catch (err) {
    wrapDbError('getUploadedPdfFile', err);
  }
}

export async function deleteUploadedPdfRecord(
  id: string
): Promise<UploadedResultPdfRecord | null> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();

    let existing: UploadedResultPdfRecord | null = null;
    const { data: metaBlob } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .download(`meta/${id}.json`);
    if (metaBlob) {
      try {
        existing = JSON.parse(await metaBlob.text()) as UploadedResultPdfRecord;
      } catch {
        existing = null;
      }
    }

    const { error } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .remove([`files/${id}`, `meta/${id}.json`]);
    if (error) throw error;

    return existing;
  } catch (err) {
    wrapDbError('deleteUploadedPdfRecord', err);
  }
}

// ---------- SUPER ADMIN FEES STORAGE (SUPABASE SQL TABLES + STORAGE FALLBACK) ----------

const CLASS_FEES_STORAGE_PATH = 'fees/class-fees.json';
const STUDENT_FEES_STORAGE_PATH = 'fees/student-fees.json';

let feesWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueFeesWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = feesWriteQueue.then(task, task);
  feesWriteQueue = next.catch(() => {});
  return next;
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function readFeeJsonArray<T>(storagePath: string): Promise<T[]> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(storagePath);
  if (error || !data) {
    return [];
  }
  try {
    const parsed = JSON.parse(await data.text());
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeFeeJsonArray<T>(storagePath: string, list: T[]): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const buf = Buffer.from(JSON.stringify(list), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(storagePath, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

function normalizeClassFeeItem(item: Partial<ClassFeeConfig>): ClassFeeConfig {
  return {
    className: normalizeClassName(String(item.className ?? '')),
    monthlyFee: Number.isFinite(Number(item.monthlyFee)) ? Math.max(0, Number(item.monthlyFee)) : 0,
    annualFee: Number.isFinite(Number(item.annualFee)) ? Math.max(0, Number(item.annualFee)) : 0,
    totalFee: Number.isFinite(Number(item.totalFee)) ? Math.max(0, Number(item.totalFee)) : 0,
    notes: sanitizeStr(item.notes ?? '', 180),
    updatedAt: item.updatedAt ? String(item.updatedAt) : undefined,
  };
}

function normalizeStudentFeeItem(item: Partial<StudentFeeRecord>): StudentFeeRecord {
  const payments = Array.isArray(item.payments) ? item.payments : [];
  const recomputedPaid = payments.reduce(
    (sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0),
    0
  );
  return {
    studentId: String(item.studentId ?? ''),
    customTotalFee:
      item.customTotalFee !== null &&
      item.customTotalFee !== undefined &&
      Number.isFinite(Number(item.customTotalFee))
        ? Math.max(0, Number(item.customTotalFee))
        : null,
    discount: Number.isFinite(Number(item.discount)) ? Math.max(0, Number(item.discount)) : 0,
    paidAmount: Math.round(recomputedPaid * 100) / 100,
    note: sanitizeStr(item.note ?? '', 200),
    payments,
    updatedAt: item.updatedAt ? String(item.updatedAt) : undefined,
  };
}

async function clearStudentFeesStorage(): Promise<void> {
  await enqueueFeesWrite(async () => {
    const supabase = getSupabaseClient();
    try {
      await supabase.from('fee_payments').delete().neq('id', '');
    } catch {
      // Ignore if optional table not yet created
    }
    try {
      await supabase.from('student_fees').delete().neq('student_id', '');
    } catch {
      // Ignore if optional table not yet created
    }
    await writeFeeJsonArray<StudentFeeRecord>(STUDENT_FEES_STORAGE_PATH, []);
  });
}

export async function listClassFees(): Promise<ClassFeeConfig[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.from('class_fees').select('*');
    if (!error && Array.isArray(data)) {
      if (data.length > 0) {
        return data.map((row) =>
          normalizeClassFeeItem({
            className: row.class_name,
            monthlyFee: Number(row.monthly_fee),
            annualFee: Number(row.annual_fee),
            totalFee: Number(row.total_fee),
            notes: row.notes,
            updatedAt: row.updated_at,
          })
        );
      }
      // Auto-migrate legacy storage JSON into SQL table if present
      const legacy = await readFeeJsonArray<ClassFeeConfig>(CLASS_FEES_STORAGE_PATH);
      const validLegacy = legacy
        .filter((item) => item && typeof item.className === 'string' && item.className.trim().length > 0)
        .map(normalizeClassFeeItem);
      if (validLegacy.length > 0) {
        await supabase.from('class_fees').upsert(
          validLegacy.map((c) => ({
            class_name: c.className,
            monthly_fee: c.monthlyFee,
            annual_fee: c.annualFee,
            total_fee: c.totalFee,
            notes: c.notes ?? '',
            updated_at: c.updatedAt || nowLabel(),
          }))
        );
      }
      return validLegacy;
    }
    if (error && !isMissingTableError(error)) {
      console.error('listClassFees SQL warning:', error);
    }
    const list = await readFeeJsonArray<ClassFeeConfig>(CLASS_FEES_STORAGE_PATH);
    return list
      .filter((item) => item && typeof item.className === 'string' && item.className.trim().length > 0)
      .map(normalizeClassFeeItem);
  } catch (err) {
    console.error('listClassFees non-fatal fallback:', err);
    return [];
  }
}

export async function upsertClassFees(items: ClassFeeConfig[]): Promise<ClassFeeConfig[]> {
  return enqueueFeesWrite(async () => {
    try {
      const existing = await listClassFees();
      const map = new Map<string, ClassFeeConfig>();
      for (const item of existing) {
        if (item.className) map.set(item.className, item);
      }
      const stamp = nowLabel();
      for (const nextItem of items) {
        const norm = normalizeClassName(nextItem.className);
        if (!norm) continue;
        map.set(norm, {
          className: norm,
          monthlyFee: nextItem.monthlyFee,
          annualFee: nextItem.annualFee,
          totalFee: nextItem.totalFee,
          notes: sanitizeStr(nextItem.notes ?? '', 180),
          updatedAt: stamp,
        });
      }
      const merged = Array.from(map.values());

      // Persist to Supabase SQL table if created
      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase.from('class_fees').upsert(
        merged.map((c) => ({
          class_name: c.className,
          monthly_fee: c.monthlyFee,
          annual_fee: c.annualFee,
          total_fee: c.totalFee,
          notes: c.notes ?? '',
          updated_at: c.updatedAt || stamp,
        }))
      );
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('upsertClassFees SQL error:', sqlErr);
      }

      // Mirror to private bucket JSON for resilience
      await writeFeeJsonArray(CLASS_FEES_STORAGE_PATH, merged);
      return merged;
    } catch (err) {
      wrapDbError('upsertClassFees', err);
    }
  });
}

export async function listStudentFees(): Promise<StudentFeeRecord[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.from('student_fees').select('*');
    if (!error && Array.isArray(data)) {
      if (data.length > 0) {
        return data.map((row) =>
          normalizeStudentFeeItem({
            studentId: row.student_id,
            customTotalFee: row.custom_total_fee !== null ? Number(row.custom_total_fee) : null,
            discount: Number(row.discount),
            paidAmount: Number(row.paid_amount),
            note: row.note,
            payments: Array.isArray(row.payments) ? row.payments : [],
            updatedAt: row.updated_at,
          })
        );
      }
      // Auto-migrate legacy storage JSON into SQL table if present
      const legacy = await readFeeJsonArray<StudentFeeRecord>(STUDENT_FEES_STORAGE_PATH);
      const validLegacy = legacy
        .filter((item) => item && typeof item.studentId === 'string' && item.studentId.trim().length > 0)
        .map(normalizeStudentFeeItem);
      if (validLegacy.length > 0) {
        await supabase.from('student_fees').upsert(
          validLegacy.map((s) => ({
            student_id: s.studentId,
            custom_total_fee: s.customTotalFee ?? null,
            discount: s.discount,
            paid_amount: s.paidAmount,
            note: s.note ?? '',
            payments: s.payments,
            updated_at: s.updatedAt || nowLabel(),
          }))
        );
      }
      return validLegacy;
    }
    if (error && !isMissingTableError(error)) {
      console.error('listStudentFees SQL warning:', error);
    }
    const list = await readFeeJsonArray<StudentFeeRecord>(STUDENT_FEES_STORAGE_PATH);
    return list
      .filter((item) => item && typeof item.studentId === 'string' && item.studentId.trim().length > 0)
      .map(normalizeStudentFeeItem);
  } catch (err) {
    console.error('listStudentFees non-fatal fallback:', err);
    return [];
  }
}

async function persistStudentFeeRow(
  updated: StudentFeeRecord,
  list: StudentFeeRecord[],
  newPayment?: FeePaymentEntry,
  deletedPaymentId?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: sqlErr } = await supabase.from('student_fees').upsert({
    student_id: updated.studentId,
    custom_total_fee: updated.customTotalFee ?? null,
    discount: updated.discount,
    paid_amount: updated.paidAmount,
    note: updated.note ?? '',
    payments: updated.payments,
    updated_at: updated.updatedAt || nowLabel(),
  });
  if (sqlErr && !isMissingTableError(sqlErr)) {
    console.error('persistStudentFeeRow SQL error:', sqlErr);
  }

  if (newPayment) {
    const { error: payErr } = await supabase.from('fee_payments').upsert({
      id: newPayment.id,
      student_id: updated.studentId,
      amount: newPayment.amount,
      payment_date: newPayment.date,
      month_label: newPayment.monthLabel || '',
      mode: newPayment.mode || 'Cash',
      receipt_no: newPayment.receiptNo || '',
      note: newPayment.note || '',
      recorded_by: newPayment.recordedBy || '',
      created_at: nowLabel(),
    });
    if (payErr && !isMissingTableError(payErr)) {
      console.error('fee_payments upsert warning:', payErr);
    }
  }

  if (deletedPaymentId) {
    const { error: delErr } = await supabase
      .from('fee_payments')
      .delete()
      .eq('id', deletedPaymentId);
    if (delErr && !isMissingTableError(delErr)) {
      console.error('fee_payments delete warning:', delErr);
    }
  }

  await writeFeeJsonArray(STUDENT_FEES_STORAGE_PATH, list);
}

export async function recordStudentFeePayment(
  studentId: string,
  payment: FeePaymentEntry,
  planOverride?: { customTotalFee?: number | null; discount?: number; note?: string }
): Promise<StudentFeeRecord> {
  return enqueueFeesWrite(async () => {
    try {
      const list = await listStudentFees();
      const idx = list.findIndex((r) => r.studentId === studentId);
      const prev: StudentFeeRecord =
        idx >= 0
          ? {
              ...list[idx],
              payments: Array.isArray(list[idx].payments) ? [...list[idx].payments] : [],
            }
          : {
              studentId,
              customTotalFee: null,
              discount: 0,
              paidAmount: 0,
              note: '',
              payments: [],
            };

      const nextPayments = [payment, ...prev.payments].slice(0, 200);
      const paidAmount =
        Math.round(
          nextPayments.reduce(
            (sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0),
            0
          ) * 100
        ) / 100;

      const updated: StudentFeeRecord = {
        studentId,
        customTotalFee:
          planOverride && planOverride.customTotalFee !== undefined
            ? planOverride.customTotalFee
            : prev.customTotalFee ?? null,
        discount:
          planOverride && planOverride.discount !== undefined
            ? planOverride.discount
            : prev.discount ?? 0,
        note:
          planOverride && planOverride.note !== undefined
            ? sanitizeStr(planOverride.note, 200)
            : prev.note ?? '',
        paidAmount,
        payments: nextPayments,
        updatedAt: nowLabel(),
      };

      if (idx >= 0) {
        list[idx] = updated;
      } else {
        list.push(updated);
      }

      await persistStudentFeeRow(updated, list, payment);
      return updated;
    } catch (err) {
      wrapDbError('recordStudentFeePayment', err);
    }
  });
}

export async function updateStudentFeePlan(
  studentId: string,
  plan: { customTotalFee: number | null; discount: number; note: string }
): Promise<StudentFeeRecord> {
  return enqueueFeesWrite(async () => {
    try {
      const list = await listStudentFees();
      const idx = list.findIndex((r) => r.studentId === studentId);
      const prevPayments = idx >= 0 && Array.isArray(list[idx].payments) ? list[idx].payments : [];
      const paidAmount =
        Math.round(
          prevPayments.reduce(
            (sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0),
            0
          ) * 100
        ) / 100;

      const updated: StudentFeeRecord = {
        studentId,
        customTotalFee: plan.customTotalFee,
        discount: plan.discount,
        note: sanitizeStr(plan.note, 200),
        paidAmount,
        payments: prevPayments,
        updatedAt: nowLabel(),
      };

      if (idx >= 0) {
        list[idx] = updated;
      } else {
        list.push(updated);
      }

      await persistStudentFeeRow(updated, list);
      return updated;
    } catch (err) {
      wrapDbError('updateStudentFeePlan', err);
    }
  });
}

export async function deleteStudentFeePayment(
  studentId: string,
  paymentId: string
): Promise<{ record: StudentFeeRecord | null; removed: FeePaymentEntry | null }> {
  return enqueueFeesWrite(async () => {
    try {
      const list = await listStudentFees();
      const idx = list.findIndex((r) => r.studentId === studentId);
      if (idx < 0) return { record: null, removed: null };

      const prev = list[idx];
      const prevPayments = Array.isArray(prev.payments) ? prev.payments : [];
      const removed = prevPayments.find((p) => p.id === paymentId) ?? null;
      if (!removed) return { record: prev, removed: null };

      const nextPayments = prevPayments.filter((p) => p.id !== paymentId);
      const paidAmount =
        Math.round(
          nextPayments.reduce(
            (sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0),
            0
          ) * 100
        ) / 100;

      const updated: StudentFeeRecord = {
        ...prev,
        payments: nextPayments,
        paidAmount,
        updatedAt: nowLabel(),
      };
      list[idx] = updated;
      await persistStudentFeeRow(updated, list, undefined, paymentId);
      return { record: updated, removed };
    } catch (err) {
      wrapDbError('deleteStudentFeePayment', err);
    }
  });
}

// ---------- PORTAL ERP SETTINGS STORAGE (20 MODULES — SQL TABLE + STORAGE FALLBACK) ----------

const PORTAL_SETTINGS_STORAGE_PATH = 'settings/portal-settings.json';
const PORTAL_SETTINGS_ROW_ID = 'portal_settings_default';
let settingsWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueSettingsWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = settingsWriteQueue.then(task, task);
  settingsWriteQueue = next.catch(() => {});
  return next;
}

export async function getPortalSettings(
  schoolSettings?: SchoolSettings
): Promise<PortalSettingsConfig> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data: row, error: sqlErr } = await supabase
      .from('portal_settings')
      .select('config')
      .eq('id', PORTAL_SETTINGS_ROW_ID)
      .maybeSingle();

    if (!sqlErr && row && row.config && typeof row.config === 'object') {
      return mergePortalSettingsWithDefaults(
        row.config as Partial<PortalSettingsConfig>,
        schoolSettings
      );
    }

    await ensureResultPdfBucket();
    const { data, error } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .download(PORTAL_SETTINGS_STORAGE_PATH);
    if (error || !data) {
      return mergePortalSettingsWithDefaults(null, schoolSettings);
    }
    const parsed = JSON.parse(await data.text()) as Partial<PortalSettingsConfig>;
    const merged = mergePortalSettingsWithDefaults(parsed, schoolSettings);

    // Auto-migrate legacy storage JSON into portal_settings SQL table if table exists
    if (!sqlErr) {
      await supabase.from('portal_settings').upsert({
        id: PORTAL_SETTINGS_ROW_ID,
        config: merged,
        updated_by: merged.updatedBy || 'Admin',
        updated_at: merged.updatedAt || nowLabel(),
      });
    }
    return merged;
  } catch (err) {
    console.error('getPortalSettings non-fatal fallback:', err);
    return mergePortalSettingsWithDefaults(null, schoolSettings);
  }
}

export async function savePortalSettings(
  config: PortalSettingsConfig,
  updatedBy: string
): Promise<PortalSettingsConfig> {
  return enqueueSettingsWrite(async () => {
    try {
      await ensureSchoolInitialized();
      await ensureResultPdfBucket();
      const supabase = getSupabaseClient();
      const stamp = nowLabel();
      const actor = sanitizeStr(updatedBy, 80) || 'Admin';
      const stamped: PortalSettingsConfig = {
        ...config,
        updatedAt: stamp,
        updatedBy: actor,
      };

      const { error: sqlErr } = await supabase.from('portal_settings').upsert({
        id: PORTAL_SETTINGS_ROW_ID,
        config: stamped,
        updated_by: actor,
        updated_at: stamp,
      });
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('savePortalSettings SQL warning:', sqlErr);
      }

      const buf = Buffer.from(JSON.stringify(stamped), 'utf8');
      const { error } = await supabase.storage
        .from(RESULT_PDF_BUCKET)
        .upload(PORTAL_SETTINGS_STORAGE_PATH, buf, {
          contentType: 'application/json',
          upsert: true,
        });
      if (error) throw error;
      return stamped;
    } catch (err) {
      wrapDbError('savePortalSettings', err);
    }
  });
}

// ---------- CLASS-WISE SYLLABUS STORAGE (SQL TABLE + STORAGE FALLBACK) ----------

const SYLLABUS_STORAGE_PATH = 'syllabus/class-syllabus.json';
let syllabusWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueSyllabusWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = syllabusWriteQueue.then(task, task);
  syllabusWriteQueue = next.catch(() => {});
  return next;
}

const VALID_SYLLABUS_TERMS: SyllabusTerm[] = [
  'Term 1',
  'Half Yearly',
  'Term 2',
  'Final Exam',
  'Annual',
];
const VALID_SYLLABUS_STATUSES: SyllabusStatus[] = ['Pending', 'In Progress', 'Completed'];

function normalizeSyllabusItem(raw: Partial<SyllabusEntry>): SyllabusEntry {
  const term = VALID_SYLLABUS_TERMS.includes(raw.term as SyllabusTerm)
    ? (raw.term as SyllabusTerm)
    : 'Term 1';
  const status = VALID_SYLLABUS_STATUSES.includes(raw.status as SyllabusStatus)
    ? (raw.status as SyllabusStatus)
    : 'Pending';
  const periods = Number(raw.periodsRequired);
  return {
    id: sanitizeStr(raw.id, 80) || makeSafeId('syl'),
    className: normalizeClassName(raw.className),
    subject: sanitizeStr(raw.subject, 80) || 'General',
    unitNo: sanitizeStr(raw.unitNo, 40),
    chapterTitle: sanitizeStr(raw.chapterTitle, 200) || 'Untitled Chapter',
    topics: sanitizeStr(raw.topics, 2000),
    term,
    targetMonth: sanitizeStr(raw.targetMonth, 60),
    bookName: sanitizeStr(raw.bookName, 140),
    periodsRequired: Number.isFinite(periods) ? Math.max(1, Math.min(200, Math.round(periods))) : 6,
    status,
    teacherName: sanitizeStr(raw.teacherName, 100),
    remarks: sanitizeStr(raw.remarks, 500),
    session: sanitizeStr(raw.session, 30) || '2026-27',
    updatedBy: sanitizeStr(raw.updatedBy, 80) || 'Admin',
    updatedAt: sanitizeStr(raw.updatedAt, 60) || nowLabel(),
  };
}

function toDbSyllabusRow(item: SyllabusEntry) {
  return {
    id: item.id,
    class_name: item.className,
    subject: item.subject,
    unit_no: item.unitNo,
    chapter_title: item.chapterTitle,
    topics: item.topics,
    term: item.term,
    target_month: item.targetMonth,
    book_name: item.bookName,
    periods_required: item.periodsRequired,
    status: item.status,
    teacher_name: item.teacherName,
    remarks: item.remarks,
    session: item.session,
    updated_by: item.updatedBy || 'Admin',
    updated_at: item.updatedAt || nowLabel(),
  };
}

function mapDbSyllabusRow(row: Record<string, unknown>): SyllabusEntry {
  return normalizeSyllabusItem({
    id: String(row.id ?? ''),
    className: String(row.class_name ?? ''),
    subject: String(row.subject ?? ''),
    unitNo: String(row.unit_no ?? ''),
    chapterTitle: String(row.chapter_title ?? ''),
    topics: String(row.topics ?? ''),
    term: String(row.term ?? 'Term 1') as SyllabusTerm,
    targetMonth: String(row.target_month ?? ''),
    bookName: String(row.book_name ?? ''),
    periodsRequired: Number(row.periods_required ?? 6),
    status: String(row.status ?? 'Pending') as SyllabusStatus,
    teacherName: String(row.teacher_name ?? ''),
    remarks: String(row.remarks ?? ''),
    session: String(row.session ?? '2026-27'),
    updatedBy: String(row.updated_by ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  });
}

async function readSyllabusStorageArray(): Promise<SyllabusEntry[]> {
  try {
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .download(SYLLABUS_STORAGE_PATH);
    if (error || !data) return [];
    const parsed = JSON.parse(await data.text());
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object')
      .map((item) => normalizeSyllabusItem(item as Partial<SyllabusEntry>));
  } catch {
    return [];
  }
}

async function writeSyllabusStorageArray(items: SyllabusEntry[]): Promise<void> {
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const buf = Buffer.from(JSON.stringify(items), 'utf8');
  const { error } = await supabase.storage
    .from(RESULT_PDF_BUCKET)
    .upload(SYLLABUS_STORAGE_PATH, buf, {
      contentType: 'application/json',
      upsert: true,
    });
  if (error) throw error;
}

export async function listSyllabusEntries(): Promise<SyllabusEntry[]> {
  try {
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('class_syllabus')
      .select('*')
      .order('class_name', { ascending: true });

    if (!error && Array.isArray(data)) {
      if (data.length > 0) {
        return data.map((row) => mapDbSyllabusRow(row as Record<string, unknown>));
      }
      // Auto-migrate legacy storage JSON into SQL table if present
      const legacy = await readSyllabusStorageArray();
      if (legacy.length > 0) {
        await supabase.from('class_syllabus').upsert(legacy.map(toDbSyllabusRow));
      }
      return legacy;
    }

    if (error && !isMissingTableError(error)) {
      console.error('listSyllabusEntries SQL warning:', error);
    }
    return await readSyllabusStorageArray();
  } catch (err) {
    console.error('listSyllabusEntries non-fatal fallback:', err);
    return [];
  }
}

export async function upsertSyllabusEntry(entry: SyllabusEntry): Promise<SyllabusEntry> {
  return enqueueSyllabusWrite(async () => {
    try {
      await ensureSchoolInitialized();
      const normalized = normalizeSyllabusItem({ ...entry, updatedAt: nowLabel() });
      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase
        .from('class_syllabus')
        .upsert(toDbSyllabusRow(normalized));
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('upsertSyllabusEntry SQL warning:', sqlErr);
      }

      const list = await listSyllabusEntries();
      const idx = list.findIndex((i) => i.id === normalized.id);
      if (idx >= 0) {
        list[idx] = normalized;
      } else {
        list.push(normalized);
      }
      await writeSyllabusStorageArray(list);
      return normalized;
    } catch (err) {
      wrapDbError('upsertSyllabusEntry', err);
    }
  });
}

export async function upsertSyllabusEntriesBulk(
  entries: SyllabusEntry[]
): Promise<SyllabusEntry[]> {
  return enqueueSyllabusWrite(async () => {
    try {
      await ensureSchoolInitialized();
      const stamp = nowLabel();
      const normalized = entries.map((e) => normalizeSyllabusItem({ ...e, updatedAt: stamp }));
      if (normalized.length === 0) return [];

      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase
        .from('class_syllabus')
        .upsert(normalized.map(toDbSyllabusRow));
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('upsertSyllabusEntriesBulk SQL warning:', sqlErr);
      }

      const existing = await listSyllabusEntries();
      const map = new Map<string, SyllabusEntry>();
      for (const item of existing) map.set(item.id, item);
      for (const item of normalized) map.set(item.id, item);
      await writeSyllabusStorageArray(Array.from(map.values()));
      return normalized;
    } catch (err) {
      wrapDbError('upsertSyllabusEntriesBulk', err);
    }
  });
}

export async function updateSyllabusEntryStatus(
  id: string,
  status: SyllabusStatus,
  updatedBy: string
): Promise<SyllabusEntry | null> {
  return enqueueSyllabusWrite(async () => {
    try {
      await ensureSchoolInitialized();
      const list = await listSyllabusEntries();
      const idx = list.findIndex((i) => i.id === id);
      if (idx < 0) return null;

      const updated = normalizeSyllabusItem({
        ...list[idx],
        status,
        updatedBy,
        updatedAt: nowLabel(),
      });
      list[idx] = updated;

      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase
        .from('class_syllabus')
        .update({
          status: updated.status,
          updated_by: updated.updatedBy,
          updated_at: updated.updatedAt,
        })
        .eq('id', id);
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('updateSyllabusEntryStatus SQL warning:', sqlErr);
      }

      await writeSyllabusStorageArray(list);
      return updated;
    } catch (err) {
      wrapDbError('updateSyllabusEntryStatus', err);
    }
  });
}

export async function deleteSyllabusEntry(id: string): Promise<SyllabusEntry | null> {
  return enqueueSyllabusWrite(async () => {
    try {
      await ensureSchoolInitialized();
      const list = await listSyllabusEntries();
      const found = list.find((i) => i.id === id) || null;
      const remaining = list.filter((i) => i.id !== id);

      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase.from('class_syllabus').delete().eq('id', id);
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('deleteSyllabusEntry SQL warning:', sqlErr);
      }

      await writeSyllabusStorageArray(remaining);
      return found;
    } catch (err) {
      wrapDbError('deleteSyllabusEntry', err);
    }
  });
}

export async function deleteClassSyllabus(className: string): Promise<number> {
  return enqueueSyllabusWrite(async () => {
    try {
      await ensureSchoolInitialized();
      const norm = normalizeClassName(className);
      const list = await listSyllabusEntries();
      const remaining = list.filter((i) => normalizeClassName(i.className) !== norm);
      const removedCount = list.length - remaining.length;

      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase
        .from('class_syllabus')
        .delete()
        .eq('class_name', norm);
      if (sqlErr && !isMissingTableError(sqlErr)) {
        console.error('deleteClassSyllabus SQL warning:', sqlErr);
      }

      await writeSyllabusStorageArray(remaining);
      return removedCount;
    } catch (err) {
      wrapDbError('deleteClassSyllabus', err);
    }
  });
}

// ---------- USER PROFILE PHOTOS (SQL COLUMN + STORAGE FALLBACK) ----------

const PROFILE_PHOTOS_STORAGE_PATH = 'avatars/profile-photos.json';
let profilePhotoWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueProfilePhotoWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = profilePhotoWriteQueue.then(task, task);
  profilePhotoWriteQueue = next.catch(() => {});
  return next;
}

async function readProfilePhotosMap(): Promise<Record<string, string>> {
  try {
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(RESULT_PDF_BUCKET)
      .download(PROFILE_PHOTOS_STORAGE_PATH);
    if (error || !data) return {};
    const parsed = JSON.parse(await data.text());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

async function writeProfilePhotosMap(map: Record<string, string>): Promise<void> {
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const buf = Buffer.from(JSON.stringify(map), 'utf8');
  const { error } = await supabase.storage
    .from(RESULT_PDF_BUCKET)
    .upload(PROFILE_PHOTOS_STORAGE_PATH, buf, {
      contentType: 'application/json',
      upsert: true,
    });
  if (error) throw error;
}

export async function getUserProfilePhoto(userId: string): Promise<string> {
  try {
    const cleanId = sanitizeStr(userId, 80);
    if (!cleanId) return '';
    await ensureSchoolInitialized();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('users')
      .select('photo_data_url')
      .eq('id', cleanId)
      .maybeSingle();

    if (!error && data && typeof data.photo_data_url === 'string' && data.photo_data_url.trim()) {
      return data.photo_data_url.trim();
    }

    const map = await readProfilePhotosMap();
    return typeof map[cleanId] === 'string' ? map[cleanId] : '';
  } catch {
    return '';
  }
}

export async function saveUserProfilePhoto(
  userId: string,
  photoDataUrl: string
): Promise<string> {
  return enqueueProfilePhotoWrite(async () => {
    try {
      const cleanId = sanitizeStr(userId, 80);
      if (!cleanId) throw new Error('Invalid user ID.');
      const cleanUrl = photoDataUrl.trim();
      if (cleanUrl && /^data:image\//i.test(cleanUrl)) {
        throw new Error('Inline base64 images cannot be saved in Supabase. Upload via Turso media storage instead.');
      }

      await ensureSchoolInitialized();
      const supabase = getSupabaseClient();
      const { error: sqlErr } = await supabase
        .from('users')
        .update({ photo_data_url: cleanUrl, updated_at: nowLabel() })
        .eq('id', cleanId);

      // Ignore missing column error (42703 / PGRST204) if schema.sql hasn't been re-run yet
      if (
        sqlErr &&
        !isMissingTableError(sqlErr) &&
        !String(sqlErr.code || '').includes('42703') &&
        !String(sqlErr.code || '').includes('PGRST204') &&
        !/column.*photo_data_url/i.test(String(sqlErr.message || ''))
      ) {
        console.error('saveUserProfilePhoto SQL warning:', sqlErr);
      }

      const map = await readProfilePhotosMap();
      if (cleanUrl) {
        map[cleanId] = cleanUrl;
      } else {
        delete map[cleanId];
      }
      await writeProfilePhotosMap(map);
      return cleanUrl;
    } catch (err) {
      wrapDbError('saveUserProfilePhoto', err);
    }
  });
}

/**
 * Scans every entry inside Supabase Storage `avatars/profile-photos.json`,
 * migrates any inline base64 images to Turso via migrateFn, and removes raw base64.
 */
export async function migrateAndPurgeLegacyProfilePhotosMap(
  migrateFn: (userId: string, dataUrl: string) => Promise<string>
): Promise<{ migrated: number; purged: number; entries: Array<{ userId: string; url: string }> }> {
  return enqueueProfilePhotoWrite(async () => {
    const map = await readProfilePhotosMap();
    const keys = Object.keys(map);
    if (keys.length === 0) return { migrated: 0, purged: 0, entries: [] };

    let changed = false;
    let migrated = 0;
    let purged = 0;
    const entries: Array<{ userId: string; url: string }> = [];

    for (const uid of keys) {
      const val = typeof map[uid] === 'string' ? map[uid].trim() : '';
      if (!val || !/^data:image\//i.test(val)) continue;
      const nextUrl = await migrateFn(uid, val);
      if (nextUrl && nextUrl.startsWith('/api/media/')) {
        map[uid] = nextUrl;
        entries.push({ userId: uid, url: nextUrl });
        migrated += 1;
        changed = true;
      } else {
        delete map[uid];
        purged += 1;
        changed = true;
      }
    }

    if (changed) {
      await writeProfilePhotosMap(map);
    }
    return { migrated, purged, entries };
  });
}





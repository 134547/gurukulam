import crypto from 'crypto';
import { getTursoClient, isTursoConfigured } from './tursoMedia.ts';
import type {
  TeacherDocumentCategory,
  TeacherDocumentRecord,
  TeacherQualificationProfile,
} from '../types/teacherDocs.ts';

let schemaEnsured = false;

export async function ensureTeacherDocsTables(): Promise<void> {
  if (schemaEnsured) return;
  const client = getTursoClient();
  if (!client) return;
  await client.batch(
    [
      `
        CREATE TABLE IF NOT EXISTS teacher_documents (
          id TEXT PRIMARY KEY,
          teacher_id TEXT NOT NULL,
          teacher_name TEXT NOT NULL,
          owner_user_id TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          institution_or_board TEXT NOT NULL DEFAULT '',
          passing_year TEXT NOT NULL DEFAULT '',
          grade_or_percentage TEXT NOT NULL DEFAULT '',
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL DEFAULT 0,
          file_data TEXT NOT NULL DEFAULT '',
          verified INTEGER NOT NULL DEFAULT 0,
          verified_by TEXT NOT NULL DEFAULT '',
          verified_at TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          uploaded_by TEXT NOT NULL DEFAULT '',
          uploaded_by_role TEXT NOT NULL DEFAULT '',
          is_deleted INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `,
      `CREATE INDEX IF NOT EXISTS idx_teacher_docs_teacher ON teacher_documents (is_deleted, teacher_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_teacher_docs_cat ON teacher_documents (is_deleted, category)`,
      `
        CREATE TABLE IF NOT EXISTS teacher_qualification_profiles (
          teacher_id TEXT PRIMARY KEY,
          highest_qualification TEXT NOT NULL DEFAULT '',
          degree_details TEXT NOT NULL DEFAULT '',
          pg_details TEXT NOT NULL DEFAULT '',
          teaching_cert_details TEXT NOT NULL DEFAULT '',
          experience_years TEXT NOT NULL DEFAULT '',
          classes_taught TEXT NOT NULL DEFAULT '',
          subjects_taught TEXT NOT NULL DEFAULT '',
          specialization TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          updated_by TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        )
      `,
    ],
    'write'
  );
  schemaEnsured = true;
}

export function generateTeacherDocId(): string {
  return `tdoc_${crypto.randomBytes(9).toString('base64url')}`;
}

function rowToDocRecord(row: Record<string, unknown>): TeacherDocumentRecord {
  return {
    id: String(row.id || ''),
    teacherId: String(row.teacher_id || ''),
    teacherName: String(row.teacher_name || ''),
    ownerUserId: String(row.owner_user_id || ''),
    category: String(row.category || 'Other Certificate / Document') as TeacherDocumentCategory,
    title: String(row.title || ''),
    institutionOrBoard: String(row.institution_or_board || ''),
    passingYear: String(row.passing_year || ''),
    gradeOrPercentage: String(row.grade_or_percentage || ''),
    fileName: String(row.file_name || ''),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    fileSize: Number(row.file_size || 0),
    verified: Number(row.verified || 0) === 1,
    verifiedBy: String(row.verified_by || ''),
    verifiedAt: String(row.verified_at || ''),
    notes: String(row.notes || ''),
    uploadedBy: String(row.uploaded_by || ''),
    uploadedByRole: String(row.uploaded_by_role || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function rowToQualification(row: Record<string, unknown>): TeacherQualificationProfile {
  return {
    teacherId: String(row.teacher_id || ''),
    highestQualification: String(row.highest_qualification || ''),
    degreeDetails: String(row.degree_details || ''),
    pgDetails: String(row.pg_details || ''),
    teachingCertDetails: String(row.teaching_cert_details || ''),
    experienceYears: String(row.experience_years || ''),
    classesTaught: String(row.classes_taught || ''),
    subjectsTaught: String(row.subjects_taught || ''),
    specialization: String(row.specialization || ''),
    notes: String(row.notes || ''),
    updatedBy: String(row.updated_by || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export async function listTeacherDocumentsFromTurso(opts?: {
  teacherId?: string;
}): Promise<TeacherDocumentRecord[]> {
  if (!isTursoConfigured()) return [];
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) return [];

  // Never load file_data in list queries (keeps Turso reads fast and light)
  if (opts?.teacherId) {
    const res = await client.execute({
      sql: `
        SELECT id, teacher_id, teacher_name, owner_user_id, category, title,
               institution_or_board, passing_year, grade_or_percentage,
               file_name, mime_type, file_size, verified, verified_by, verified_at,
               notes, uploaded_by, uploaded_by_role, created_at, updated_at
        FROM teacher_documents
        WHERE is_deleted = 0 AND teacher_id = ?
        ORDER BY created_at DESC
      `,
      args: [opts.teacherId],
    });
    return res.rows.map((r) => rowToDocRecord(r as unknown as Record<string, unknown>));
  }

  const res = await client.execute({
    sql: `
      SELECT id, teacher_id, teacher_name, owner_user_id, category, title,
             institution_or_board, passing_year, grade_or_percentage,
             file_name, mime_type, file_size, verified, verified_by, verified_at,
             notes, uploaded_by, uploaded_by_role, created_at, updated_at
      FROM teacher_documents
      WHERE is_deleted = 0
      ORDER BY created_at DESC
      LIMIT 500
    `,
    args: [],
  });
  return res.rows.map((r) => rowToDocRecord(r as unknown as Record<string, unknown>));
}

export async function getTeacherDocumentMetaFromTurso(
  id: string
): Promise<TeacherDocumentRecord | null> {
  if (!isTursoConfigured()) return null;
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) return null;
  const res = await client.execute({
    sql: `
      SELECT id, teacher_id, teacher_name, owner_user_id, category, title,
             institution_or_board, passing_year, grade_or_percentage,
             file_name, mime_type, file_size, verified, verified_by, verified_at,
             notes, uploaded_by, uploaded_by_role, created_at, updated_at
      FROM teacher_documents
      WHERE id = ? AND is_deleted = 0
      LIMIT 1
    `,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  return rowToDocRecord(res.rows[0] as unknown as Record<string, unknown>);
}

export async function getTeacherDocumentWithFileFromTurso(
  id: string
): Promise<(TeacherDocumentRecord & { fileData: string }) | null> {
  if (!isTursoConfigured()) return null;
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) return null;
  const res = await client.execute({
    sql: `
      SELECT id, teacher_id, teacher_name, owner_user_id, category, title,
             institution_or_board, passing_year, grade_or_percentage,
             file_name, mime_type, file_size, file_data, verified, verified_by, verified_at,
             notes, uploaded_by, uploaded_by_role, created_at, updated_at
      FROM teacher_documents
      WHERE id = ? AND is_deleted = 0
      LIMIT 1
    `,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  const raw = res.rows[0] as unknown as Record<string, unknown>;
  return {
    ...rowToDocRecord(raw),
    fileData: String(raw.file_data || ''),
  };
}

export async function insertTeacherDocumentInTurso(
  record: TeacherDocumentRecord & { fileData: string }
): Promise<TeacherDocumentRecord> {
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) throw new Error('Turso database is not configured.');
  await client.execute({
    sql: `
      INSERT INTO teacher_documents (
        id, teacher_id, teacher_name, owner_user_id, category, title,
        institution_or_board, passing_year, grade_or_percentage,
        file_name, mime_type, file_size, file_data,
        verified, verified_by, verified_at, notes,
        uploaded_by, uploaded_by_role, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', '', ?, ?, ?, 0, ?, ?)
    `,
    args: [
      record.id,
      record.teacherId,
      record.teacherName,
      record.ownerUserId,
      record.category,
      record.title,
      record.institutionOrBoard,
      record.passingYear,
      record.gradeOrPercentage,
      record.fileName,
      record.mimeType,
      record.fileSize,
      record.fileData,
      record.notes,
      record.uploadedBy,
      record.uploadedByRole,
      record.createdAt,
      record.updatedAt,
    ],
  });
  const { fileData: _ignore, ...meta } = record;
  return meta;
}

export async function setTeacherDocumentVerifiedInTurso(
  id: string,
  verified: boolean,
  verifiedBy: string
): Promise<TeacherDocumentRecord | null> {
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) throw new Error('Turso database is not configured.');
  const nowIso = new Date().toISOString();
  await client.execute({
    sql: `
      UPDATE teacher_documents
      SET verified = ?, verified_by = ?, verified_at = ?, updated_at = ?
      WHERE id = ? AND is_deleted = 0
    `,
    args: [verified ? 1 : 0, verified ? verifiedBy : '', verified ? nowIso : '', nowIso, id],
  });
  return getTeacherDocumentMetaFromTurso(id);
}

export async function softDeleteTeacherDocumentInTurso(id: string): Promise<boolean> {
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) throw new Error('Turso database is not configured.');
  const nowIso = new Date().toISOString();
  const res = await client.execute({
    sql: `UPDATE teacher_documents SET is_deleted = 1, file_data = '', updated_at = ? WHERE id = ? AND is_deleted = 0`,
    args: [nowIso, id],
  });
  return Number(res.rowsAffected || 0) > 0;
}

export async function listTeacherQualificationsFromTurso(): Promise<
  Record<string, TeacherQualificationProfile>
> {
  if (!isTursoConfigured()) return {};
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) return {};
  const res = await client.execute({
    sql: `
      SELECT teacher_id, highest_qualification, degree_details, pg_details,
             teaching_cert_details, experience_years, classes_taught,
             subjects_taught, specialization, notes, updated_by, updated_at
      FROM teacher_qualification_profiles
    `,
    args: [],
  });
  const map: Record<string, TeacherQualificationProfile> = {};
  for (const r of res.rows) {
    const q = rowToQualification(r as unknown as Record<string, unknown>);
    if (q.teacherId) map[q.teacherId] = q;
  }
  return map;
}

export async function upsertTeacherQualificationInTurso(
  profile: TeacherQualificationProfile
): Promise<TeacherQualificationProfile> {
  await ensureTeacherDocsTables();
  const client = getTursoClient();
  if (!client) throw new Error('Turso database is not configured.');
  await client.execute({
    sql: `
      INSERT INTO teacher_qualification_profiles (
        teacher_id, highest_qualification, degree_details, pg_details,
        teaching_cert_details, experience_years, classes_taught,
        subjects_taught, specialization, notes, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(teacher_id) DO UPDATE SET
        highest_qualification = excluded.highest_qualification,
        degree_details = excluded.degree_details,
        pg_details = excluded.pg_details,
        teaching_cert_details = excluded.teaching_cert_details,
        experience_years = excluded.experience_years,
        classes_taught = excluded.classes_taught,
        subjects_taught = excluded.subjects_taught,
        specialization = excluded.specialization,
        notes = excluded.notes,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `,
    args: [
      profile.teacherId,
      profile.highestQualification,
      profile.degreeDetails,
      profile.pgDetails,
      profile.teachingCertDetails,
      profile.experienceYears,
      profile.classesTaught,
      profile.subjectsTaught,
      profile.specialization,
      profile.notes,
      profile.updatedBy,
      profile.updatedAt,
    ],
  });
  return profile;
}

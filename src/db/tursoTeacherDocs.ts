import crypto from 'crypto';
import { createClient, type Client } from '@libsql/client';
import { getTursoClient, isTursoConfigured } from './tursoMedia.ts';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import type {
  TeacherDocumentCategory,
  TeacherDocumentRecord,
  TeacherQualificationProfile,
} from '../types/teacherDocs.ts';

const SUPABASE_DOCS_META_PATH = 'teacher-docs/metadata.json';
const SUPABASE_QUALS_PATH = 'teacher-docs/qualifications.json';
const SUPABASE_FILE_PREFIX = 'teacher-docs/files/';

let cachedDedicatedClient: Client | null = null;
let cachedDedicatedKey = '';
let schemaEnsuredForKey = '';
let supabaseQueue: Promise<unknown> = Promise.resolve();

function cleanEnvSecret(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getTeacherDocsTursoConfig(): {
  url: string;
  authToken: string;
  configured: boolean;
} {
  const url = cleanEnvSecret(process.env.TEACHER_DOCS_TURSO_DATABASE_URL);
  const authToken = cleanEnvSecret(process.env.TEACHER_DOCS_TURSO_AUTH_TOKEN);
  const validUrl =
    url.startsWith('libsql://') || url.startsWith('https://') || url.startsWith('http://');
  return {
    url,
    authToken,
    configured: Boolean(validUrl && (authToken || url.startsWith('http://127.0.0.1'))),
  };
}

export function isDedicatedTeacherDocsTursoConfigured(): boolean {
  return getTeacherDocsTursoConfig().configured;
}

function getDedicatedTeacherDocsTursoClient(): Client | null {
  const cfg = getTeacherDocsTursoConfig();
  if (!cfg.configured) return null;
  const key = `${cfg.url}::${cfg.authToken.slice(0, 8)}`;
  if (!cachedDedicatedClient || cachedDedicatedKey !== key) {
    cachedDedicatedClient = createClient({
      url: cfg.url,
      authToken: cfg.authToken || undefined,
    });
    cachedDedicatedKey = key;
    schemaEnsuredForKey = '';
  }
  return cachedDedicatedClient;
}

function getActiveDocsTursoClient(): { client: Client; key: string } | null {
  const dedicated = getDedicatedTeacherDocsTursoClient();
  if (dedicated) {
    return { client: dedicated, key: `dedicated:${cachedDedicatedKey}` };
  }
  if (isTursoConfigured()) {
    const primary = getTursoClient();
    if (primary) return { client: primary, key: 'primary' };
  }
  return null;
}

function enqueueSupabase<T>(task: () => Promise<T>): Promise<T> {
  const next = supabaseQueue.then(task, task);
  supabaseQueue = next.catch(() => {});
  return next;
}

export function getTeacherDocsStorageBackend(): 'teacher_docs_turso' | 'turso' | 'supabase' | 'none' {
  if (isDedicatedTeacherDocsTursoConfigured()) return 'teacher_docs_turso';
  if (isTursoConfigured()) return 'turso';
  if (isSupabaseConfigured()) return 'supabase';
  return 'none';
}

export function isTeacherDocsStorageReady(): boolean {
  return getTeacherDocsStorageBackend() !== 'none';
}

export async function ensureTeacherDocsTables(): Promise<void> {
  const active = getActiveDocsTursoClient();
  if (!active) return;
  if (schemaEnsuredForKey === active.key) return;
  const { client, key } = active;
  try {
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
    schemaEnsuredForKey = key;
  } catch (err) {
    schemaEnsuredForKey = '';
    throw err;
  }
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

// ---------- Private Supabase Storage Fallback (only used when Turso env is unavailable) ----------

async function readSupabaseJson<T>(storagePath: string, fallback: T): Promise<T> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(storagePath);
  if (error || !data) return fallback;
  const text = await data.text();
  if (!text.trim()) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

async function writeSupabaseJson(storagePath: string, value: unknown): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const buf = Buffer.from(JSON.stringify(value), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(storagePath, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

function safeDocFilePath(id: string): string {
  if (!/^tdoc_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
    throw new Error('Invalid document ID.');
  }
  return `${SUPABASE_FILE_PREFIX}${id}.json`;
}

async function listDocsSupabase(teacherId?: string): Promise<TeacherDocumentRecord[]> {
  const rows = await readSupabaseJson<Array<TeacherDocumentRecord & { isDeleted?: boolean }>>(
    SUPABASE_DOCS_META_PATH,
    []
  );
  const active = rows
    .filter((r) => !r.isDeleted && (!teacherId || r.teacherId === teacherId))
    .map(({ isDeleted: _ignore, ...meta }) => meta);
  return active.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 500);
}

async function listQualsSupabase(): Promise<Record<string, TeacherQualificationProfile>> {
  return readSupabaseJson<Record<string, TeacherQualificationProfile>>(SUPABASE_QUALS_PATH, {});
}

// ---------- Public Repository API (Turso primary, private Supabase Storage automatic fallback) ----------

export async function listTeacherDocumentsFromTurso(opts?: {
  teacherId?: string;
}): Promise<TeacherDocumentRecord[]> {
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
    } catch (err) {
      schemaEnsuredForKey = '';
      console.warn('Turso listTeacherDocuments warning:', err instanceof Error ? err.message : err);
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return listDocsSupabase(opts?.teacherId);
  }
  return [];
}

export async function getTeacherDocumentMetaFromTurso(
  id: string
): Promise<TeacherDocumentRecord | null> {
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
      if (res.rows.length > 0) {
        return rowToDocRecord(res.rows[0] as unknown as Record<string, unknown>);
      }
      if (!isSupabaseConfigured()) return null;
    } catch (err) {
      schemaEnsuredForKey = '';
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    const docs = await listDocsSupabase();
    return docs.find((d) => d.id === id) || null;
  }
  return null;
}

export async function getTeacherDocumentWithFileFromTurso(
  id: string
): Promise<(TeacherDocumentRecord & { fileData: string }) | null> {
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
      if (res.rows.length > 0) {
        const raw = res.rows[0] as unknown as Record<string, unknown>;
        return {
          ...rowToDocRecord(raw),
          fileData: String(raw.file_data || ''),
        };
      }
      if (!isSupabaseConfigured()) return null;
    } catch (err) {
      schemaEnsuredForKey = '';
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    const docs = await listDocsSupabase();
    const meta = docs.find((d) => d.id === id);
    if (!meta) return null;
    const filePayload = await readSupabaseJson<{ fileData?: string } | null>(
      safeDocFilePath(id),
      null
    );
    if (!filePayload?.fileData) return null;
    return { ...meta, fileData: filePayload.fileData };
  }
  return null;
}

export async function insertTeacherDocumentInTurso(
  record: TeacherDocumentRecord & { fileData: string }
): Promise<TeacherDocumentRecord> {
  const { fileData, ...meta } = record;
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
          fileData,
          record.notes,
          record.uploadedBy,
          record.uploadedByRole,
          record.createdAt,
          record.updatedAt,
        ],
      });
      return meta;
    } catch (err) {
      schemaEnsuredForKey = '';
      console.warn('Turso insertTeacherDocument fallback:', err instanceof Error ? err.message : err);
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return enqueueSupabase(async () => {
      await writeSupabaseJson(safeDocFilePath(record.id), { fileData });
      const rows = await readSupabaseJson<Array<TeacherDocumentRecord & { isDeleted?: boolean }>>(
        SUPABASE_DOCS_META_PATH,
        []
      );
      rows.unshift({ ...meta, isDeleted: false });
      await writeSupabaseJson(SUPABASE_DOCS_META_PATH, rows);
      return meta;
    });
  }
  throw new Error('Document storage is not configured on the server.');
}

export async function setTeacherDocumentVerifiedInTurso(
  id: string,
  verified: boolean,
  verifiedBy: string
): Promise<TeacherDocumentRecord | null> {
  const nowIso = new Date().toISOString();
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
      const res = await client.execute({
        sql: `
          UPDATE teacher_documents
          SET verified = ?, verified_by = ?, verified_at = ?, updated_at = ?
          WHERE id = ? AND is_deleted = 0
        `,
        args: [verified ? 1 : 0, verified ? verifiedBy : '', verified ? nowIso : '', nowIso, id],
      });
      if (Number(res.rowsAffected || 0) > 0) {
        return getTeacherDocumentMetaFromTurso(id);
      }
      if (!isSupabaseConfigured()) return null;
    } catch (err) {
      schemaEnsuredForKey = '';
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return enqueueSupabase(async () => {
      const rows = await readSupabaseJson<Array<TeacherDocumentRecord & { isDeleted?: boolean }>>(
        SUPABASE_DOCS_META_PATH,
        []
      );
      const idx = rows.findIndex((r) => r.id === id && !r.isDeleted);
      if (idx === -1) return null;
      rows[idx] = {
        ...rows[idx],
        verified,
        verifiedBy: verified ? verifiedBy : '',
        verifiedAt: verified ? nowIso : '',
        updatedAt: nowIso,
      };
      await writeSupabaseJson(SUPABASE_DOCS_META_PATH, rows);
      const { isDeleted: _ignore, ...meta } = rows[idx];
      return meta;
    });
  }
  throw new Error('Document storage is not configured on the server.');
}

export async function softDeleteTeacherDocumentInTurso(id: string): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
      const res = await client.execute({
        sql: `UPDATE teacher_documents SET is_deleted = 1, file_data = '', updated_at = ? WHERE id = ? AND is_deleted = 0`,
        args: [nowIso, id],
      });
      if (Number(res.rowsAffected || 0) > 0) return true;
      if (!isSupabaseConfigured()) return false;
    } catch (err) {
      schemaEnsuredForKey = '';
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return enqueueSupabase(async () => {
      const rows = await readSupabaseJson<Array<TeacherDocumentRecord & { isDeleted?: boolean }>>(
        SUPABASE_DOCS_META_PATH,
        []
      );
      const idx = rows.findIndex((r) => r.id === id && !r.isDeleted);
      if (idx === -1) return false;
      rows[idx] = { ...rows[idx], isDeleted: true, updatedAt: nowIso };
      await writeSupabaseJson(SUPABASE_DOCS_META_PATH, rows);
      try {
        const supabase = getSupabaseClient();
        await supabase.storage.from(RESULT_PDF_BUCKET).remove([safeDocFilePath(id)]);
      } catch {
        // ignore cleanup failure
      }
      return true;
    });
  }
  throw new Error('Document storage is not configured on the server.');
}

export async function listTeacherQualificationsFromTurso(): Promise<
  Record<string, TeacherQualificationProfile>
> {
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
    } catch (err) {
      schemaEnsuredForKey = '';
      console.warn('Turso listTeacherQualifications warning:', err instanceof Error ? err.message : err);
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return listQualsSupabase();
  }
  return {};
}

export async function upsertTeacherQualificationInTurso(
  profile: TeacherQualificationProfile
): Promise<TeacherQualificationProfile> {
  const client = getActiveDocsTursoClient()?.client || null;
  if (client) {
    try {
      await ensureTeacherDocsTables();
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
    } catch (err) {
      schemaEnsuredForKey = '';
      console.warn('Turso upsertTeacherQualification fallback:', err instanceof Error ? err.message : err);
      if (!isSupabaseConfigured()) throw err;
    }
  }
  if (isSupabaseConfigured()) {
    return enqueueSupabase(async () => {
      const map = await listQualsSupabase();
      map[profile.teacherId] = profile;
      await writeSupabaseJson(SUPABASE_QUALS_PATH, map);
      return profile;
    });
  }
  throw new Error('Document storage is not configured on the server.');
}

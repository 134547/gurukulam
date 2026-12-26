import crypto from 'crypto';
import type { StudentRecord } from '../types/school.ts';
import {
  DEFAULT_ONLINE_ADMISSION_CONFIG,
  type OnlineAdmissionModuleData,
  type OnlineAdmissionRecord,
} from '../types/onlineAdmission.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';
import { getTursoClient, isTursoConfigured, type MediaCategory } from './tursoMedia.ts';

let dataTablesInitPromise: Promise<void> | null = null;
let dataTablesReady = false;

export async function ensureTursoDataTables(): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  if (dataTablesReady) return true;
  if (!dataTablesInitPromise) {
    dataTablesInitPromise = (async () => {
      await client.execute(`
        CREATE TABLE IF NOT EXISTS students (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL DEFAULT '',
          admission_no TEXT NOT NULL DEFAULT '',
          roll_no TEXT NOT NULL DEFAULT '',
          name TEXT NOT NULL,
          class_name TEXT NOT NULL DEFAULT '',
          section TEXT NOT NULL DEFAULT 'A',
          father_name TEXT NOT NULL DEFAULT '',
          mother_name TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          gender TEXT NOT NULL DEFAULT '',
          session TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Active',
          photo_url TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      // Safely add photo_url if upgrading an existing students table
      try {
        await client.execute(`ALTER TABLE students ADD COLUMN photo_url TEXT NOT NULL DEFAULT ''`);
      } catch {
        // column already exists
      }
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_students_adm_no ON students(admission_no)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_students_class ON students(class_name)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_students_status ON students(status)`);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS online_admission_config (
          id TEXT PRIMARY KEY,
          is_open INTEGER NOT NULL DEFAULT 0,
          session_label TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL,
          next_seq INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        )
      `);
      try {
        await client.execute(`ALTER TABLE online_admission_config ADD COLUMN next_seq INTEGER NOT NULL DEFAULT 1`);
      } catch {
        // column already exists
      }

      await client.execute(`
        CREATE TABLE IF NOT EXISTS online_admissions (
          id TEXT PRIMARY KEY,
          reg_no TEXT NOT NULL,
          admission_year INTEGER NOT NULL,
          admission_serial_no INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'Pending',
          admission_type TEXT NOT NULL DEFAULT 'School',
          session TEXT NOT NULL DEFAULT '',
          class_applying TEXT NOT NULL DEFAULT '',
          student_name TEXT NOT NULL,
          dob TEXT NOT NULL DEFAULT '',
          gender TEXT NOT NULL DEFAULT '',
          father_name TEXT NOT NULL DEFAULT '',
          mother_name TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          student_photo_url TEXT NOT NULL DEFAULT '',
          father_photo_url TEXT NOT NULL DEFAULT '',
          mother_photo_url TEXT NOT NULL DEFAULT '',
          student_aadhaar_url TEXT NOT NULL DEFAULT '',
          father_aadhaar_url TEXT NOT NULL DEFAULT '',
          mother_aadhaar_url TEXT NOT NULL DEFAULT '',
          enrolled_student_id TEXT NOT NULL DEFAULT '',
          enrolled_admission_no TEXT NOT NULL DEFAULT '',
          payload_json TEXT NOT NULL,
          submitted_at_iso TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_oa_reg_no ON online_admissions(reg_no)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_oa_status ON online_admissions(status)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_oa_year ON online_admissions(admission_year)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_oa_phone ON online_admissions(phone)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_turso_oa_class ON online_admissions(class_applying)`);

      // Lightweight ImageKit URL catalog table (NO base64 stored — only ImageKit URLs)
      await client.execute(`
        CREATE TABLE IF NOT EXISTS media_assets (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL,
          owner_ref TEXT NOT NULL DEFAULT '',
          file_name TEXT NOT NULL DEFAULT '',
          imagekit_url TEXT NOT NULL,
          is_private INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_media_assets_category ON media_assets(category)`);
      await client.execute(`CREATE INDEX IF NOT EXISTS idx_media_assets_owner_ref ON media_assets(owner_ref)`);

      // Per-category views for quick browsing in Turso Studio
      const assetViews: Array<[string, MediaCategory]> = [
        ['v_ik_profile_photos', 'profile'],
        ['v_ik_staff_photos', 'staff'],
        ['v_ik_teacher_photos', 'teacher'],
        ['v_ik_student_photos', 'student'],
        ['v_ik_id_card_assets', 'id_card'],
        ['v_ik_hostel_photos', 'hostel_photo'],
        ['v_ik_hostel_documents', 'hostel_document'],
        ['v_ik_admission_photos', 'admission_photo'],
        ['v_ik_admission_aadhaar', 'admission_aadhaar'],
        ['v_ik_site_assets', 'site_asset'],
      ];
      for (const [viewName, cat] of assetViews) {
        await client.execute(`
          CREATE VIEW IF NOT EXISTS ${viewName} AS
          SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at
          FROM media_assets
          WHERE category = '${cat}'
        `);
      }

      dataTablesReady = true;
    })().catch((err) => {
      dataTablesInitPromise = null;
      throw err;
    });
  }
  await dataTablesInitPromise;
  return true;
}

export async function recordMediaAssetInTurso(entry: {
  category: MediaCategory;
  ownerRef?: string;
  fileName?: string;
  imagekitUrl: string;
  isPrivate?: boolean;
}): Promise<void> {
  const client = getTursoClient();
  if (!client || !entry.imagekitUrl) return;
  await ensureTursoDataTables();
  const id = `ast_${crypto.randomBytes(10).toString('hex')}`;
  const now = new Date().toISOString();
  await client.execute({
    sql: `
      INSERT INTO media_assets (id, category, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      entry.category,
      (entry.ownerRef || '').slice(0, 140),
      (entry.fileName || '').slice(0, 160),
      entry.imagekitUrl.slice(0, 800),
      entry.isPrivate ? 1 : 0,
      now,
      now,
    ],
  });
}

export async function findMediaAssetUrlInTurso(
  category: MediaCategory,
  ownerRef: string
): Promise<string> {
  const client = getTursoClient();
  if (!client || !ownerRef) return '';
  await ensureTursoDataTables();
  const res = await client.execute({
    sql: `SELECT imagekit_url FROM media_assets WHERE category = ? AND owner_ref = ? LIMIT 1`,
    args: [category, ownerRef.slice(0, 140)],
  });
  return res.rows[0]?.imagekit_url ? String(res.rows[0].imagekit_url) : '';
}

function mapTursoStudentRow(row: Record<string, unknown>): StudentRecord {
  const rec: StudentRecord = {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || ''),
    name: String(row.name || ''),
    className: String(row.class_name || ''),
    section: String(row.section || 'A'),
    rollNo: String(row.roll_no || ''),
    admissionNo: String(row.admission_no || ''),
    fatherName: String(row.father_name || ''),
    motherName: String(row.mother_name || ''),
    phone: String(row.phone || ''),
    gender: (String(row.gender || 'Male') as StudentRecord['gender']),
    session: String(row.session || ''),
    status: (String(row.status || 'Active') as StudentRecord['status']),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
  if (typeof row.photo_url === 'string' && row.photo_url.trim()) {
    (rec as StudentRecord & { photoDataUrl?: string }).photoDataUrl = row.photo_url.trim();
  }
  return rec;
}

export async function getTursoStudentsCount(): Promise<number> {
  const client = getTursoClient();
  if (!client) return 0;
  await ensureTursoDataTables();
  const res = await client.execute(`SELECT COUNT(*) AS cnt FROM students`);
  return Number(res.rows[0]?.cnt || 0);
}

export async function listStudentsFromTurso(): Promise<StudentRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureTursoDataTables();
  const res = await client.execute(
    `SELECT id, owner_id, admission_no, roll_no, name, class_name, section, father_name, mother_name, phone, gender, session, status, photo_url, created_at, updated_at FROM students ORDER BY id DESC`
  );
  return res.rows.map((r) => mapTursoStudentRow(r as unknown as Record<string, unknown>));
}

export async function getStudentByIdFromTurso(id: string): Promise<StudentRecord | null> {
  const client = getTursoClient();
  if (!client || !id) return null;
  await ensureTursoDataTables();
  const res = await client.execute({
    sql: `SELECT id, owner_id, admission_no, roll_no, name, class_name, section, father_name, mother_name, phone, gender, session, status, photo_url, created_at, updated_at FROM students WHERE id = ? LIMIT 1`,
    args: [String(id)],
  });
  const row = res.rows[0];
  return row ? mapTursoStudentRow(row as unknown as Record<string, unknown>) : null;
}

export async function upsertStudentInTurso(record: StudentRecord): Promise<void> {
  const client = getTursoClient();
  if (!client) return;
  await ensureTursoDataTables();
  const now = new Date().toISOString();
  const photoUrl = String((record as StudentRecord & { photoDataUrl?: string }).photoDataUrl || '');
  const safePhotoUrl = /^data:image\//i.test(photoUrl) ? '' : photoUrl;
  await client.execute({
    sql: `
      INSERT INTO students
        (id, owner_id, admission_no, roll_no, name, class_name, section, father_name, mother_name, phone, gender, session, status, photo_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        owner_id = excluded.owner_id,
        admission_no = excluded.admission_no,
        roll_no = excluded.roll_no,
        name = excluded.name,
        class_name = excluded.class_name,
        section = excluded.section,
        father_name = excluded.father_name,
        mother_name = excluded.mother_name,
        phone = excluded.phone,
        gender = excluded.gender,
        session = excluded.session,
        status = excluded.status,
        photo_url = CASE WHEN excluded.photo_url != '' THEN excluded.photo_url ELSE students.photo_url END,
        updated_at = excluded.updated_at
    `,
    args: [
      String(record.id || ''),
      String(record.ownerId || ''),
      String(record.admissionNo || ''),
      String(record.rollNo || ''),
      String(record.name || ''),
      String(record.className || ''),
      String(record.section || 'A'),
      String(record.fatherName || ''),
      String(record.motherName || ''),
      String(record.phone || ''),
      String(record.gender || ''),
      String(record.session || ''),
      String(record.status || 'Active'),
      safePhotoUrl,
      String(record.createdAt || now),
      String(record.updatedAt || now),
    ],
  });
}

export async function setStudentPhotoUrlInTurso(id: string, photoUrl: string): Promise<void> {
  const client = getTursoClient();
  if (!client || !id) return;
  await ensureTursoDataTables();
  const safePhotoUrl = /^data:image\//i.test(photoUrl) ? '' : String(photoUrl || '').trim();
  await client.execute({
    sql: `UPDATE students SET photo_url = ?, updated_at = ? WHERE id = ?`,
    args: [safePhotoUrl, new Date().toISOString(), String(id)],
  });
}

export async function upsertStudentsBulkInTurso(records: StudentRecord[]): Promise<number> {
  const client = getTursoClient();
  if (!client || records.length === 0) return 0;
  await ensureTursoDataTables();
  const now = new Date().toISOString();
  const chunkSize = 80;
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    await client.batch(
      chunk.map((r) => {
        const photoUrl = String((r as StudentRecord & { photoDataUrl?: string }).photoDataUrl || '');
        const safePhotoUrl = /^data:image\//i.test(photoUrl) ? '' : photoUrl;
        return {
          sql: `
            INSERT INTO students
              (id, owner_id, admission_no, roll_no, name, class_name, section, father_name, mother_name, phone, gender, session, status, photo_url, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              owner_id = excluded.owner_id,
              admission_no = excluded.admission_no,
              roll_no = excluded.roll_no,
              name = excluded.name,
              class_name = excluded.class_name,
              section = excluded.section,
              father_name = excluded.father_name,
              mother_name = excluded.mother_name,
              phone = excluded.phone,
              gender = excluded.gender,
              session = excluded.session,
              status = excluded.status,
              photo_url = CASE WHEN excluded.photo_url != '' THEN excluded.photo_url ELSE students.photo_url END,
              updated_at = excluded.updated_at
          `,
          args: [
            String(r.id || ''),
            String(r.ownerId || ''),
            String(r.admissionNo || ''),
            String(r.rollNo || ''),
            String(r.name || ''),
            String(r.className || ''),
            String(r.section || 'A'),
            String(r.fatherName || ''),
            String(r.motherName || ''),
            String(r.phone || ''),
            String(r.gender || ''),
            String(r.session || ''),
            String(r.status || 'Active'),
            safePhotoUrl,
            String(r.createdAt || now),
            String(r.updatedAt || now),
          ],
        };
      }),
      'write'
    );
  }
  return records.length;
}

export async function updateStudentRollNumbersInTurso(
  updates: Array<{ id: string; rollNo: string }>,
  updatedAt: string
): Promise<void> {
  const client = getTursoClient();
  if (!client || updates.length === 0) return;
  await ensureTursoDataTables();
  const chunkSize = 80;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    await client.batch(
      chunk.map((u) => ({
        sql: `UPDATE students SET roll_no = ?, updated_at = ? WHERE id = ?`,
        args: [String(u.rollNo || ''), updatedAt, String(u.id || '')],
      })),
      'write'
    );
  }
}

export async function deleteStudentFromTurso(id: string): Promise<void> {
  const client = getTursoClient();
  if (!client || !id) return;
  await ensureTursoDataTables();
  await client.execute({
    sql: `DELETE FROM students WHERE id = ?`,
    args: [String(id)],
  });
}

export async function deleteStudentsByIdsFromTurso(
  ids: string[],
  allowedClassName?: string
): Promise<number> {
  const client = getTursoClient();
  if (!client || ids.length === 0) return 0;
  await ensureTursoDataTables();
  const cleanIds = Array.from(new Set(ids.map((x) => String(x || '').trim()).filter(Boolean)));
  if (!cleanIds.length) return 0;
  const results = await client.batch(
    cleanIds.map((id) =>
      allowedClassName
        ? {
            sql: `DELETE FROM students WHERE id = ? AND LOWER(class_name) = LOWER(?)`,
            args: [id, allowedClassName],
          }
        : {
            sql: `DELETE FROM students WHERE id = ?`,
            args: [id],
          }
    ),
    'write'
  );
  return results.reduce((sum, r) => sum + Number(r.rowsAffected || 0), 0);
}

export async function deleteAllStudentsFromTurso(className?: string): Promise<number> {
  const client = getTursoClient();
  if (!client) return 0;
  await ensureTursoDataTables();
  if (className && className.toUpperCase() !== 'ALL') {
    const res = await client.execute({
      sql: `DELETE FROM students WHERE LOWER(class_name) = LOWER(?)`,
      args: [className],
    });
    return Number(res.rowsAffected || 0);
  }
  const res = await client.execute(`DELETE FROM students`);
  return Number(res.rowsAffected || 0);
}

function buildOnlineAdmissionUpsertStatement(rec: OnlineAdmissionRecord, now: string) {
  const encryptedPayload = JSON.stringify(encryptJsonAtRest(rec));
  return {
    sql: `
      INSERT INTO online_admissions (
        id, reg_no, admission_year, admission_serial_no, status, admission_type, session,
        class_applying, student_name, dob, gender, father_name, mother_name, phone, email,
        student_photo_url, father_photo_url, mother_photo_url,
        student_aadhaar_url, father_aadhaar_url, mother_aadhaar_url,
        enrolled_student_id, enrolled_admission_no, payload_json, submitted_at_iso, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        reg_no = excluded.reg_no,
        admission_year = excluded.admission_year,
        admission_serial_no = excluded.admission_serial_no,
        status = excluded.status,
        admission_type = excluded.admission_type,
        session = excluded.session,
        class_applying = excluded.class_applying,
        student_name = excluded.student_name,
        dob = excluded.dob,
        gender = excluded.gender,
        father_name = excluded.father_name,
        mother_name = excluded.mother_name,
        phone = excluded.phone,
        email = excluded.email,
        student_photo_url = excluded.student_photo_url,
        father_photo_url = excluded.father_photo_url,
        mother_photo_url = excluded.mother_photo_url,
        student_aadhaar_url = excluded.student_aadhaar_url,
        father_aadhaar_url = excluded.father_aadhaar_url,
        mother_aadhaar_url = excluded.mother_aadhaar_url,
        enrolled_student_id = excluded.enrolled_student_id,
        enrolled_admission_no = excluded.enrolled_admission_no,
        payload_json = excluded.payload_json,
        submitted_at_iso = excluded.submitted_at_iso,
        updated_at = excluded.updated_at
    `,
    args: [
      String(rec.id || ''),
      String(rec.regNo || ''),
      Number(rec.admissionYear || new Date().getFullYear()),
      Number(rec.admissionSerialNo || 0),
      String(rec.status || 'Pending'),
      String(rec.admissionType || 'School'),
      String(rec.session || ''),
      String(rec.classApplying || ''),
      String(rec.studentName || ''),
      String(rec.dob || ''),
      String(rec.gender || ''),
      String(rec.fatherName || ''),
      String(rec.motherName || ''),
      String(rec.phone || ''),
      String(rec.email || ''),
      String(rec.studentPhotoDataUrl || ''),
      String(rec.fatherPhotoDataUrl || ''),
      String(rec.motherPhotoDataUrl || ''),
      String(rec.studentAadhaarCardDataUrl || ''),
      String(rec.fatherAadhaarCardDataUrl || ''),
      String(rec.motherAadhaarCardDataUrl || ''),
      String(rec.enrolledStudentId || ''),
      String(rec.enrolledAdmissionNo || ''),
      encryptedPayload,
      String(rec.submittedAtIso || now),
      String(rec.submittedAtIso || now),
      now,
    ],
  };
}

export async function readOnlineAdmissionStateFromTurso(): Promise<OnlineAdmissionModuleData | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureTursoDataTables();

  const [cfgRes, appsRes] = await Promise.all([
    client.execute(
      `SELECT is_open, session_label, config_json, next_seq FROM online_admission_config WHERE id = 'default' LIMIT 1`
    ),
    client.execute(
      `SELECT id, reg_no, admission_year, admission_serial_no, status, admission_type, session, class_applying, student_name, dob, gender, father_name, mother_name, phone, email, student_photo_url, father_photo_url, mother_photo_url, student_aadhaar_url, father_aadhaar_url, mother_aadhaar_url, enrolled_student_id, enrolled_admission_no, payload_json, submitted_at_iso FROM online_admissions ORDER BY submitted_at_iso DESC`
    ),
  ]);

  if (cfgRes.rows.length === 0 && appsRes.rows.length === 0) {
    return null;
  }

  let parsedCfg: Partial<OnlineAdmissionModuleData['config']> = {};
  if (cfgRes.rows[0]?.config_json) {
    try {
      parsedCfg = JSON.parse(String(cfgRes.rows[0].config_json)) as Partial<OnlineAdmissionModuleData['config']>;
    } catch {
      parsedCfg = {};
    }
  }
  const config = {
    ...DEFAULT_ONLINE_ADMISSION_CONFIG,
    ...parsedCfg,
    isOpen:
      cfgRes.rows[0] !== undefined
        ? Number(cfgRes.rows[0].is_open || 0) === 1
        : DEFAULT_ONLINE_ADMISSION_CONFIG.isOpen,
  };

  const applications: OnlineAdmissionRecord[] = appsRes.rows.map((row) => {
    let payload: Partial<OnlineAdmissionRecord> = {};
    try {
      const parsedRaw = JSON.parse(String(row.payload_json || '{}'));
      payload = decryptJsonAtRest<Partial<OnlineAdmissionRecord>>(parsedRaw, {});
    } catch {
      payload = {};
    }
    return {
      ...payload,
      id: String(row.id || payload.id || ''),
      regNo: String(row.reg_no || payload.regNo || ''),
      admissionYear: Number(row.admission_year || payload.admissionYear || new Date().getFullYear()),
      admissionSerialNo: Number(row.admission_serial_no || payload.admissionSerialNo || 0),
      status: String(row.status || payload.status || 'Pending') as OnlineAdmissionRecord['status'],
      admissionType: String(row.admission_type || payload.admissionType || 'School') as OnlineAdmissionRecord['admissionType'],
      session: String(row.session || payload.session || ''),
      classApplying: String(row.class_applying || payload.classApplying || ''),
      studentName: String(row.student_name || payload.studentName || ''),
      dob: String(row.dob || payload.dob || ''),
      gender: String(row.gender || payload.gender || 'Male') as OnlineAdmissionRecord['gender'],
      fatherName: String(row.father_name || payload.fatherName || ''),
      motherName: String(row.mother_name || payload.motherName || ''),
      phone: String(row.phone || payload.phone || ''),
      email: String(row.email || payload.email || '') || undefined,
      studentPhotoDataUrl: String(row.student_photo_url || payload.studentPhotoDataUrl || '') || undefined,
      fatherPhotoDataUrl: String(row.father_photo_url || payload.fatherPhotoDataUrl || '') || undefined,
      motherPhotoDataUrl: String(row.mother_photo_url || payload.motherPhotoDataUrl || '') || undefined,
      studentAadhaarCardDataUrl: String(row.student_aadhaar_url || payload.studentAadhaarCardDataUrl || '') || undefined,
      fatherAadhaarCardDataUrl: String(row.father_aadhaar_url || payload.fatherAadhaarCardDataUrl || '') || undefined,
      motherAadhaarCardDataUrl: String(row.mother_aadhaar_url || payload.motherAadhaarCardDataUrl || '') || undefined,
      enrolledStudentId: String(row.enrolled_student_id || payload.enrolledStudentId || '') || undefined,
      enrolledAdmissionNo: String(row.enrolled_admission_no || payload.enrolledAdmissionNo || '') || undefined,
      submittedAtIso: String(row.submitted_at_iso || payload.submittedAtIso || ''),
    } as OnlineAdmissionRecord;
  });

  const nextSeqRaw = Number(cfgRes.rows[0]?.next_seq || 0);
  return {
    config,
    applications,
    nextSeq: nextSeqRaw >= 1 ? nextSeqRaw : applications.length + 1,
  };
}

export async function syncOnlineAdmissionStateToTurso(
  data: OnlineAdmissionModuleData
): Promise<{ syncedApplications: number }> {
  const client = getTursoClient();
  if (!client) return { syncedApplications: 0 };
  await ensureTursoDataTables();
  const now = new Date().toISOString();

  await client.execute({
    sql: `
      INSERT INTO online_admission_config (id, is_open, session_label, config_json, next_seq, updated_at)
      VALUES ('default', ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        is_open = excluded.is_open,
        session_label = excluded.session_label,
        config_json = excluded.config_json,
        next_seq = excluded.next_seq,
        updated_at = excluded.updated_at
    `,
    args: [
      data.config.isOpen ? 1 : 0,
      String(data.config.sessionLabel || ''),
      JSON.stringify(data.config),
      Number(data.nextSeq || data.applications.length + 1),
      now,
    ],
  });

  const apps = Array.isArray(data.applications) ? data.applications : [];
  const currentIds = new Set(apps.map((a) => String(a.id || '')).filter(Boolean));

  const chunkSize = 40;
  for (let i = 0; i < apps.length; i += chunkSize) {
    const chunk = apps.slice(i, i + chunkSize);
    await client.batch(
      chunk.map((rec) => buildOnlineAdmissionUpsertStatement(rec, now)),
      'write'
    );
  }

  const existingRows = await client.execute(`SELECT id FROM online_admissions`);
  const staleIds = existingRows.rows
    .map((r) => String(r.id || ''))
    .filter((id) => id && !currentIds.has(id));
  if (staleIds.length > 0) {
    await client.batch(
      staleIds.map((id) => ({
        sql: `DELETE FROM online_admissions WHERE id = ?`,
        args: [id],
      })),
      'write'
    );
  }

  return { syncedApplications: apps.length };
}

export async function upsertSingleOnlineAdmissionToTurso(
  record: OnlineAdmissionRecord,
  config: OnlineAdmissionModuleData['config'],
  nextSeq: number
): Promise<void> {
  const client = getTursoClient();
  if (!client) return;
  await ensureTursoDataTables();
  const now = new Date().toISOString();
  await client.batch(
    [
      {
        sql: `
          INSERT INTO online_admission_config (id, is_open, session_label, config_json, next_seq, updated_at)
          VALUES ('default', ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            is_open = excluded.is_open,
            session_label = excluded.session_label,
            config_json = excluded.config_json,
            next_seq = CASE WHEN excluded.next_seq > online_admission_config.next_seq THEN excluded.next_seq ELSE online_admission_config.next_seq END,
            updated_at = excluded.updated_at
        `,
        args: [
          config.isOpen ? 1 : 0,
          String(config.sessionLabel || ''),
          JSON.stringify(config),
          Number(nextSeq || 1),
          now,
        ],
      },
      buildOnlineAdmissionUpsertStatement(record, now),
    ],
    'write'
  );
}

export async function updateSingleOnlineAdmissionRowInTurso(
  record: OnlineAdmissionRecord
): Promise<void> {
  const client = getTursoClient();
  if (!client) return;
  await ensureTursoDataTables();
  const now = new Date().toISOString();
  await client.execute(buildOnlineAdmissionUpsertStatement(record, now));
}

export async function getTursoDataTablesStatus(): Promise<{
  configured: boolean;
  tablesReady: boolean;
  studentsCount: number;
  onlineAdmissionsCount: number;
  mediaAssetsCount: number;
  admissionConfigOpen: boolean;
  sessionLabel: string;
  tables: string[];
  views: string[];
  error?: string;
}> {
  if (!isTursoConfigured()) {
    return {
      configured: false,
      tablesReady: false,
      studentsCount: 0,
      onlineAdmissionsCount: 0,
      mediaAssetsCount: 0,
      admissionConfigOpen: false,
      sessionLabel: '',
      tables: [],
      views: [],
    };
  }
  try {
    await ensureTursoDataTables();
    const client = getTursoClient()!;
    const [stuRes, oaRes, maRes, cfgRes, objRes] = await Promise.all([
      client.execute(`SELECT COUNT(*) AS cnt FROM students`),
      client.execute(`SELECT COUNT(*) AS cnt FROM online_admissions`),
      client.execute(`SELECT COUNT(*) AS cnt FROM media_assets`),
      client.execute(`SELECT is_open, session_label FROM online_admission_config WHERE id = 'default' LIMIT 1`),
      client.execute(
        `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name`
      ),
    ]);
    const tables: string[] = [];
    const views: string[] = [];
    for (const r of objRes.rows) {
      const name = String(r.name || '');
      if (r.type === 'table') tables.push(name);
      if (r.type === 'view') views.push(name);
    }
    return {
      configured: true,
      tablesReady: true,
      studentsCount: Number(stuRes.rows[0]?.cnt || 0),
      onlineAdmissionsCount: Number(oaRes.rows[0]?.cnt || 0),
      mediaAssetsCount: Number(maRes.rows[0]?.cnt || 0),
      admissionConfigOpen: Number(cfgRes.rows[0]?.is_open || 0) === 1,
      sessionLabel: String(cfgRes.rows[0]?.session_label || ''),
      tables,
      views,
    };
  } catch (err) {
    return {
      configured: true,
      tablesReady: false,
      studentsCount: 0,
      onlineAdmissionsCount: 0,
      mediaAssetsCount: 0,
      admissionConfigOpen: false,
      sessionLabel: '',
      tables: [],
      views: [],
      error: err instanceof Error ? err.message : 'Unable to query Turso data tables.',
    };
  }
}

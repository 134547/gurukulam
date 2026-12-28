import crypto from 'crypto';
import { getTursoClient, isTursoConfigured } from './tursoMedia.ts';
import type {
  SchoolVideoRecord,
  VideoCategory,
  VideoScope,
  VideoSourceType,
} from '../types/videos.ts';

let schemaEnsured = false;

export async function ensureSchoolVideosTable(): Promise<void> {
  if (schemaEnsured) return;
  const client = getTursoClient();
  if (!client) return;
  await client.batch(
    [
      `
        CREATE TABLE IF NOT EXISTS school_videos (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          scope TEXT NOT NULL DEFAULT 'all',
          class_name TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'General',
          source_type TEXT NOT NULL DEFAULT 'link',
          video_url TEXT NOT NULL,
          embed_url TEXT NOT NULL DEFAULT '',
          thumbnail_url TEXT NOT NULL DEFAULT '',
          storage_file_id TEXT NOT NULL DEFAULT '',
          file_size INTEGER NOT NULL DEFAULT 0,
          mime_type TEXT NOT NULL DEFAULT '',
          is_public INTEGER NOT NULL DEFAULT 0,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          uploaded_by TEXT NOT NULL DEFAULT '',
          uploaded_by_id TEXT NOT NULL DEFAULT '',
          uploaded_by_role TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `,
      `CREATE INDEX IF NOT EXISTS idx_school_videos_scope_class ON school_videos (is_deleted, scope, class_name)`,
      `CREATE INDEX IF NOT EXISTS idx_school_videos_public ON school_videos (is_deleted, is_public, scope, created_at DESC)`,
    ],
    'write'
  );
  schemaEnsured = true;
}

function rowToVideoRecord(row: Record<string, unknown>): SchoolVideoRecord {
  const scopeRaw = String(row.scope || 'all');
  const sourceRaw = String(row.source_type || 'link');
  return {
    id: String(row.id || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    scope: scopeRaw === 'class' ? 'class' : 'all',
    className: String(row.class_name || ''),
    subject: String(row.subject || ''),
    category: String(row.category || 'General') as VideoCategory,
    sourceType:
      sourceRaw === 'imagekit' || sourceRaw === 'youtube' ? sourceRaw : ('link' as VideoSourceType),
    videoUrl: String(row.video_url || ''),
    embedUrl: String(row.embed_url || ''),
    thumbnailUrl: String(row.thumbnail_url || ''),
    storageFileId: String(row.storage_file_id || '') || undefined,
    fileSize: Number(row.file_size || 0) || undefined,
    mimeType: String(row.mime_type || '') || undefined,
    isPublic: Number(row.is_public || 0) === 1,
    uploadedBy: String(row.uploaded_by || ''),
    uploadedById: String(row.uploaded_by_id || '') || undefined,
    uploadedByRole: String(row.uploaded_by_role || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function generateVideoId(): string {
  return `vid_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

export async function listSchoolVideosFromTurso(filters?: {
  scope?: VideoScope;
  className?: string;
  category?: string;
  search?: string;
  publicOnly?: boolean;
  limit?: number;
}): Promise<SchoolVideoRecord[]> {
  if (!isTursoConfigured()) return [];
  const client = getTursoClient();
  if (!client) return [];
  await ensureSchoolVideosTable();

  const where: string[] = ['is_deleted = 0'];
  const args: Array<string | number> = [];

  if (filters?.publicOnly) {
    where.push(`is_public = 1`);
    where.push(`scope = 'all'`);
  }
  if (filters?.scope === 'all' || filters?.scope === 'class') {
    where.push('scope = ?');
    args.push(filters.scope);
  }
  if (filters?.className?.trim()) {
    where.push('LOWER(class_name) = LOWER(?)');
    args.push(filters.className.trim());
  }
  if (filters?.category?.trim() && filters.category !== 'ALL') {
    where.push('category = ?');
    args.push(filters.category.trim());
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(class_name) LIKE ?)');
    args.push(q, q, q, q);
  }

  const limit = Math.max(1, Math.min(200, Number(filters?.limit || 120)));
  args.push(limit);

  const res = await client.execute({
    sql: `
      SELECT id, title, description, scope, class_name, subject, category, source_type,
             video_url, embed_url, thumbnail_url, storage_file_id, file_size, mime_type,
             is_public, uploaded_by, uploaded_by_id, uploaded_by_role, created_at, updated_at
      FROM school_videos
      WHERE ${where.join(' AND ')}
      ORDER BY created_at DESC
      LIMIT ?
    `,
    args,
  });

  return res.rows.map((r) => rowToVideoRecord(r as unknown as Record<string, unknown>));
}

export async function getSchoolVideoByIdFromTurso(id: string): Promise<SchoolVideoRecord | null> {
  if (!isTursoConfigured()) return null;
  const client = getTursoClient();
  if (!client) return null;
  await ensureSchoolVideosTable();

  const res = await client.execute({
    sql: `
      SELECT id, title, description, scope, class_name, subject, category, source_type,
             video_url, embed_url, thumbnail_url, storage_file_id, file_size, mime_type,
             is_public, uploaded_by, uploaded_by_id, uploaded_by_role, created_at, updated_at
      FROM school_videos
      WHERE id = ? AND is_deleted = 0
      LIMIT 1
    `,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  return rowToVideoRecord(res.rows[0] as unknown as Record<string, unknown>);
}

export async function createSchoolVideoInTurso(record: SchoolVideoRecord): Promise<SchoolVideoRecord> {
  const client = getTursoClient();
  if (!client) throw new Error('Turso database is not configured.');
  await ensureSchoolVideosTable();

  await client.execute({
    sql: `
      INSERT INTO school_videos (
        id, title, description, scope, class_name, subject, category, source_type,
        video_url, embed_url, thumbnail_url, storage_file_id, file_size, mime_type,
        is_public, is_deleted, uploaded_by, uploaded_by_id, uploaded_by_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
    `,
    args: [
      record.id,
      record.title,
      record.description,
      record.scope,
      record.className,
      record.subject,
      record.category,
      record.sourceType,
      record.videoUrl,
      record.embedUrl,
      record.thumbnailUrl,
      record.storageFileId || '',
      record.fileSize || 0,
      record.mimeType || '',
      record.isPublic ? 1 : 0,
      record.uploadedBy,
      record.uploadedById || '',
      record.uploadedByRole,
      record.createdAt,
      record.updatedAt,
    ],
  });
  return record;
}

export async function updateSchoolVideoInTurso(
  id: string,
  patch: Partial<
    Pick<
      SchoolVideoRecord,
      'title' | 'description' | 'scope' | 'className' | 'subject' | 'category' | 'isPublic' | 'updatedAt'
    >
  >
): Promise<SchoolVideoRecord | null> {
  const existing = await getSchoolVideoByIdFromTurso(id);
  if (!existing) return null;
  const client = getTursoClient();
  if (!client) return null;

  const next: SchoolVideoRecord = {
    ...existing,
    ...patch,
    className: (patch.scope ?? existing.scope) === 'all' ? '' : patch.className ?? existing.className,
    isPublic: (patch.scope ?? existing.scope) === 'class' ? false : Boolean(patch.isPublic ?? existing.isPublic),
    updatedAt: patch.updatedAt || new Date().toISOString(),
  };

  await client.execute({
    sql: `
      UPDATE school_videos
      SET title = ?, description = ?, scope = ?, class_name = ?, subject = ?,
          category = ?, is_public = ?, updated_at = ?
      WHERE id = ? AND is_deleted = 0
    `,
    args: [
      next.title,
      next.description,
      next.scope,
      next.className,
      next.subject,
      next.category,
      next.isPublic ? 1 : 0,
      next.updatedAt,
      id,
    ],
  });
  return next;
}

export async function softDeleteSchoolVideoInTurso(id: string): Promise<SchoolVideoRecord | null> {
  const existing = await getSchoolVideoByIdFromTurso(id);
  if (!existing) return null;
  const client = getTursoClient();
  if (!client) return null;

  await client.execute({
    sql: `UPDATE school_videos SET is_deleted = 1, updated_at = ? WHERE id = ?`,
    args: [new Date().toISOString(), id],
  });
  return existing;
}

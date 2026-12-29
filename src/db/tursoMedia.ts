import crypto from 'crypto';
import { createClient, type Client } from '@libsql/client';
import {
  isImageKitConfigured,
  isImageKitUrl,
  uploadImageToImageKitWithMetadata,
} from './imagekitMedia.ts';

export type MediaCategory =
  | 'profile'
  | 'staff'
  | 'teacher'
  | 'student'
  | 'id_card'
  | 'hostel_photo'
  | 'hostel_document'
  | 'admission_photo'
  | 'admission_aadhaar'
  | 'site_asset'
  | 'other';

export interface TursoImageRecord {
  id: string;
  category: MediaCategory;
  ownerRef: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBuffer: Buffer;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TursoMigrationLogEntry {
  id: string;
  runAt: string;
  actor: string;
  migratedCount: number;
  skippedCount: number;
  siteAssetsSynced: number;
  errorCount: number;
  notes: string;
}

const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ['image/jpeg', 'image/jpeg'],
  ['image/jpg', 'image/jpeg'],
  ['image/png', 'image/png'],
  ['image/webp', 'image/webp'],
  ['image/gif', 'image/gif'],
]);

const CATEGORY_VIEWS: Array<{ name: string; category: MediaCategory }> = [
  { name: 'v_profile_photos', category: 'profile' },
  { name: 'v_staff_photos', category: 'staff' },
  { name: 'v_teacher_photos', category: 'teacher' },
  { name: 'v_student_photos', category: 'student' },
  { name: 'v_id_card_assets', category: 'id_card' },
  { name: 'v_hostel_photos', category: 'hostel_photo' },
  { name: 'v_hostel_documents', category: 'hostel_document' },
  { name: 'v_admission_photos', category: 'admission_photo' },
  { name: 'v_admission_aadhaar_docs', category: 'admission_aadhaar' },
  { name: 'v_site_assets', category: 'site_asset' },
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB binary cap per image
const MEDIA_URL_PREFIX = '/api/media/';
const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

let cachedClient: Client | null = null;
let cachedConfigKey = '';
let schemaInitPromise: Promise<void> | null = null;
let schemaReady = false;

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

export function getTursoConfig(): { url: string; authToken: string; configured: boolean } {
  const url = cleanEnvSecret(
    process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || process.env.TURSO_URL
  );
  const authToken = cleanEnvSecret(
    process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN
  );
  const validUrl =
    url.startsWith('libsql://') || url.startsWith('https://') || url.startsWith('http://');
  return {
    url,
    authToken,
    configured: Boolean(validUrl && (authToken || url.startsWith('http://127.0.0.1'))),
  };
}

export function isTursoConfigured(): boolean {
  return getTursoConfig().configured;
}

export function isTursoMediaUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith(MEDIA_URL_PREFIX)) return false;
  const id = trimmed.slice(MEDIA_URL_PREFIX.length);
  return SAFE_MEDIA_ID_RE.test(id);
}

export function isAllowedMediaUrl(value: unknown): boolean {
  return isImageKitUrl(value) || isTursoMediaUrl(value);
}

export function getTursoClient(): Client | null {
  const cfg = getTursoConfig();
  if (!cfg.configured) return null;
  const key = `${cfg.url}::${cfg.authToken.slice(0, 8)}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient = createClient({
      url: cfg.url,
      authToken: cfg.authToken || undefined,
    });
    cachedConfigKey = key;
    schemaInitPromise = null;
    schemaReady = false;
  }
  return cachedClient;
}

export async function ensureTursoSchema(): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  if (schemaReady) return true;
  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      await client.execute(`
        CREATE TABLE IF NOT EXISTS media_images (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL,
          owner_ref TEXT,
          file_name TEXT,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          data_base64 TEXT NOT NULL,
          is_private INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await client.execute(
        `CREATE INDEX IF NOT EXISTS idx_media_category ON media_images(category)`
      );
      await client.execute(
        `CREATE INDEX IF NOT EXISTS idx_media_owner_ref ON media_images(owner_ref)`
      );
      await client.execute(`
        CREATE TABLE IF NOT EXISTS media_migration_logs (
          id TEXT PRIMARY KEY,
          run_at TEXT NOT NULL,
          actor TEXT NOT NULL,
          migrated_count INTEGER NOT NULL DEFAULT 0,
          skipped_count INTEGER NOT NULL DEFAULT 0,
          site_assets_synced INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          notes TEXT
        )
      `);
      await client.execute(
        `CREATE INDEX IF NOT EXISTS idx_media_mig_run_at ON media_migration_logs(run_at)`
      );
      for (const v of CATEGORY_VIEWS) {
        await client.execute(`
          CREATE VIEW IF NOT EXISTS ${v.name} AS
          SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
          FROM media_images
          WHERE category = '${v.category}'
        `);
      }
      schemaReady = true;
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  await schemaInitPromise;
  return true;
}

function parseImageDataUrl(raw: string): { mimeType: string; base64: string; sizeBytes: number } | null {
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const normalizedMime = ALLOWED_IMAGE_MIME.get(match[1].toLowerCase());
  if (!normalizedMime) return null;
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64) return null;
  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > MAX_IMAGE_BYTES) return null;
  return { mimeType: normalizedMime, base64: cleanBase64, sizeBytes: approxBytes };
}

export interface SavedTursoImageMeta {
  id: string;
  url: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  fileFormat: string;
  storageProvider: 'turso';
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * Stores an image directly inside Turso's `media_images` table and returns its
 * `/api/media/<id>` URL served by Express. Used automatically whenever ImageKit
 * is not configured or fails transiently while Turso is available.
 */
export async function saveImageDirectToTurso(
  rawDataUrl: string,
  options: {
    category: MediaCategory;
    ownerRef?: string;
    fileName?: string;
    isPrivate?: boolean;
  }
): Promise<SavedTursoImageMeta> {
  const client = getTursoClient();
  if (!client) {
    throw new Error('Turso database is not configured. Please add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Settings -> Secrets.');
  }
  const parsed = parseImageDataUrl(rawDataUrl);
  if (!parsed) {
    throw new Error('Invalid image format or file exceeds 5 MB limit.');
  }
  // Keep Turso HTTP statements compact and fast
  if (parsed.sizeBytes > 2_500_000) {
    throw new Error('Image is too large for Turso storage (max 2.5 MB). Please upload a smaller or compressed photo.');
  }

  try {
    await ensureTursoSchema();
  } catch (err) {
    schemaReady = false;
    schemaInitPromise = null;
    throw err;
  }

  const ext = MIME_TO_EXT[parsed.mimeType] || 'jpg';
  const id = `med_${crypto.randomBytes(10).toString('hex')}`;
  const originalFileName = (options.fileName || `${options.category}.${ext}`).slice(0, 180);
  const safeBase =
    (options.fileName || options.category)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || options.category;
  const finalName = `${safeBase}_${id.slice(-6)}.${ext}`;
  const now = new Date().toISOString();

  await client.execute({
    sql: `
      INSERT INTO media_images (
        id, category, owner_ref, file_name, mime_type, size_bytes,
        data_base64, is_private, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      options.category,
      (options.ownerRef || '').slice(0, 140),
      finalName,
      parsed.mimeType,
      parsed.sizeBytes,
      parsed.base64,
      options.isPrivate ? 1 : 0,
      now,
      now,
    ],
  });

  return {
    id,
    url: `${MEDIA_URL_PREFIX}${id}`,
    fileName: finalName,
    originalFileName,
    fileSize: parsed.sizeBytes,
    mimeType: parsed.mimeType,
    fileFormat: ext,
    storageProvider: 'turso',
  };
}

/**
 * Saves all newly uploaded images to ImageKit when configured (primary CDN),
 * and seamlessly falls back to Turso `media_images` (`/api/media/<id>`) when
 * ImageKit is not configured in the current environment or rejects transiently.
 */
export async function persistImageToTurso(
  rawValue: string | undefined | null,
  options: {
    category: MediaCategory;
    ownerRef?: string;
    fileName?: string;
    isPrivate?: boolean;
  }
): Promise<string> {
  if (!rawValue || typeof rawValue !== 'string') return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  if (isImageKitUrl(trimmed) || isTursoMediaUrl(trimmed)) return trimmed;

  const parsed = parseImageDataUrl(trimmed);
  if (!parsed) {
    if (trimmed.startsWith('data:')) {
      throw new Error('Invalid image format or file exceeds 5 MB limit.');
    }
    return '';
  }

  const normalizedDataUrl = `data:${parsed.mimeType};base64,${parsed.base64}`;
  let finalUrl = '';
  let uploadedMeta: {
    url: string;
    fileId: string;
    fileName: string;
    originalFileName: string;
    fileSize: number;
    mimeType: string;
    fileFormat: string;
    width: number;
    height: number;
    thumbnailUrl: string;
    storageProvider: string;
  } | null = null;

  // 1st priority: ImageKit CDN
  if (isImageKitConfigured()) {
    try {
      const ik = await uploadImageToImageKitWithMetadata(normalizedDataUrl, options);
      finalUrl = ik.url;
      uploadedMeta = ik;
    } catch (ikErr) {
      if (!isTursoConfigured()) {
        throw ikErr;
      }
      console.warn(
        'ImageKit upload failed, falling back to Turso media_images:',
        ikErr instanceof Error ? ikErr.message : ikErr
      );
    }
  }

  // 2nd priority: Direct Turso media_images storage (`/api/media/<id>`)
  if (!finalUrl) {
    if (!isTursoConfigured()) {
      throw new Error(
        'No image storage is configured yet. Please add ImageKit keys or Turso credentials in Settings -> Secrets.'
      );
    }
    const savedTurso = await saveImageDirectToTurso(normalizedDataUrl, options);
    finalUrl = savedTurso.url;
    uploadedMeta = {
      url: savedTurso.url,
      fileId: savedTurso.id,
      fileName: savedTurso.fileName,
      originalFileName: savedTurso.originalFileName,
      fileSize: savedTurso.fileSize,
      mimeType: savedTurso.mimeType,
      fileFormat: savedTurso.fileFormat,
      width: 0,
      height: 0,
      thumbnailUrl: savedTurso.url,
      storageProvider: 'turso',
    };
  }

  if (isTursoConfigured() && uploadedMeta) {
    if (uploadedMeta.storageProvider === 'imagekit') {
      try {
        const m = await import('./tursoTables.ts');
        await m.recordMediaAssetInTurso({
          category: options.category,
          ownerRef: options.ownerRef,
          fileName: options.fileName || uploadedMeta.originalFileName,
          imagekitUrl: finalUrl,
          isPrivate: options.isPrivate,
        });
      } catch (err) {
        console.warn('Turso media_assets record warning:', err instanceof Error ? err.message : err);
      }
    }
    try {
      const [im, types] = await Promise.all([
        import('./tursoImageManager.ts'),
        import('../types/imageManagement.ts'),
      ]);
      await im.registerImageAssetInTurso({
        imageUrl: uploadedMeta.url,
        fileName: uploadedMeta.fileName,
        originalFileName: uploadedMeta.originalFileName,
        fileSize: uploadedMeta.fileSize,
        mimeType: uploadedMeta.mimeType,
        fileFormat: uploadedMeta.fileFormat,
        width: uploadedMeta.width,
        height: uploadedMeta.height,
        storageProvider: uploadedMeta.storageProvider,
        storageFileId: uploadedMeta.fileId,
        thumbnailUrl: uploadedMeta.thumbnailUrl,
        uploadedBy: options.ownerRef || 'Portal User',
        uploadedByRole: 'portal',
        categoryId: types.mapLegacyMediaCategoryToCategoryId(options.category),
        description: `Uploaded from ${options.category}`,
        altText: uploadedMeta.originalFileName,
        usage: options.ownerRef
          ? { moduleName: options.category, recordId: options.ownerRef, usageType: 'primary' }
          : undefined,
      });
    } catch (err) {
      console.warn('Turso image_assets record warning:', err instanceof Error ? err.message : err);
    }
  }
  return finalUrl;
}

export async function logTursoMigration(entry: {
  actor: string;
  migratedCount: number;
  skippedCount: number;
  siteAssetsSynced: number;
  errorCount: number;
  notes?: string;
}): Promise<void> {
  const client = getTursoClient();
  if (!client) return;
  await ensureTursoSchema();
  const id = `mig_${crypto.randomBytes(8).toString('hex')}`;
  await client.execute({
    sql: `
      INSERT INTO media_migration_logs
        (id, run_at, actor, migrated_count, skipped_count, site_assets_synced, error_count, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      new Date().toISOString(),
      entry.actor.slice(0, 120),
      Math.max(0, entry.migratedCount),
      Math.max(0, entry.skippedCount),
      Math.max(0, entry.siteAssetsSynced),
      Math.max(0, entry.errorCount),
      (entry.notes || '').slice(0, 500),
    ],
  });
}

export async function getImageFromTurso(id: string): Promise<TursoImageRecord | null> {
  const cleanId = (id || '').trim();
  if (!SAFE_MEDIA_ID_RE.test(cleanId)) return null;
  const client = getTursoClient();
  if (!client) return null;
  await ensureTursoSchema();

  const res = await client.execute({
    sql: `
      SELECT id, category, owner_ref, file_name, mime_type, size_bytes, data_base64, is_private, created_at, updated_at
      FROM media_images
      WHERE id = ?
      LIMIT 1
    `,
    args: [cleanId],
  });
  const row = res.rows[0];
  if (!row) return null;
  const mime = ALLOWED_IMAGE_MIME.get(String(row.mime_type || '').toLowerCase()) || 'image/jpeg';
  const dataBase64 = String(row.data_base64 || '');
  if (!dataBase64) return null;

  return {
    id: String(row.id),
    category: String(row.category || 'other') as MediaCategory,
    ownerRef: String(row.owner_ref || ''),
    fileName: String(row.file_name || ''),
    mimeType: mime,
    sizeBytes: Number(row.size_bytes || 0),
    dataBuffer: Buffer.from(dataBase64, 'base64'),
    isPrivate: Number(row.is_private || 0) === 1,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export async function getTursoMediaStatus(): Promise<{
  configured: boolean;
  tableReady: boolean;
  totalImages: number;
  totalBytes: number;
  byCategory: Record<string, number>;
  tables: string[];
  views: string[];
  recentMigrations: TursoMigrationLogEntry[];
  error?: string;
}> {
  if (!isTursoConfigured()) {
    return {
      configured: false,
      tableReady: false,
      totalImages: 0,
      totalBytes: 0,
      byCategory: {},
      tables: [],
      views: [],
      recentMigrations: [],
    };
  }
  try {
    await ensureTursoSchema();
    const client = getTursoClient()!;
    const [totals, grouped, objectsRes, logsRes] = await Promise.all([
      client.execute(`SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS total_bytes FROM media_images`),
      client.execute(`SELECT category, COUNT(*) AS cnt FROM media_images GROUP BY category`),
      client.execute(
        `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name`
      ),
      client.execute(
        `SELECT id, run_at, actor, migrated_count, skipped_count, site_assets_synced, error_count, notes FROM media_migration_logs ORDER BY run_at DESC LIMIT 5`
      ),
    ]);
    const totalImages = Number(totals.rows[0]?.cnt || 0);
    const totalBytes = Number(totals.rows[0]?.total_bytes || 0);
    const byCategory: Record<string, number> = {};
    for (const row of grouped.rows) {
      byCategory[String(row.category || 'other')] = Number(row.cnt || 0);
    }
    const tables: string[] = [];
    const views: string[] = [];
    for (const row of objectsRes.rows) {
      const name = String(row.name || '');
      if (row.type === 'table') tables.push(name);
      if (row.type === 'view') views.push(name);
    }
    const recentMigrations: TursoMigrationLogEntry[] = logsRes.rows.map((row) => ({
      id: String(row.id || ''),
      runAt: String(row.run_at || ''),
      actor: String(row.actor || ''),
      migratedCount: Number(row.migrated_count || 0),
      skippedCount: Number(row.skipped_count || 0),
      siteAssetsSynced: Number(row.site_assets_synced || 0),
      errorCount: Number(row.error_count || 0),
      notes: String(row.notes || ''),
    }));
    return {
      configured: true,
      tableReady: true,
      totalImages,
      totalBytes,
      byCategory,
      tables,
      views,
      recentMigrations,
    };
  } catch (err) {
    return {
      configured: true,
      tableReady: false,
      totalImages: 0,
      totalBytes: 0,
      byCategory: {},
      tables: [],
      views: [],
      recentMigrations: [],
      error: err instanceof Error ? err.message : 'Unable to reach Turso database.',
    };
  }
}

import crypto from 'crypto';
import type { Client } from '@libsql/client';
import { getTursoClient, isTursoConfigured } from './tursoMedia.ts';
import { buildImageKitThumbnailUrl, isImageKitUrl } from './imagekitMedia.ts';
import {
  DEFAULT_IMAGE_CATEGORIES,
  HOSTEL_CATEGORY_IDS,
  mapLegacyMediaCategoryToCategoryId,
  slugifyCategoryId,
  type ImageAssetRecord,
  type ImageCategoryRecord,
  type ImageListResponse,
  type ImageManagementStats,
  type ImageUploadLogRecord,
  type ImageUsageRecord,
} from '../types/imageManagement.ts';

let initPromise: Promise<void> | null = null;
let ready = false;

function requireClient(): Client {
  const client = getTursoClient();
  if (!client) {
    throw new Error('Turso Cloud Database is not configured (set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN).');
  }
  return client;
}

export async function ensureTursoImageManagementSchema(): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  if (ready) return true;
  if (!initPromise) {
    initPromise = (async () => {
      await client.execute(`
        CREATE TABLE IF NOT EXISTS image_categories (
          id TEXT PRIMARY KEY,
          category_name TEXT NOT NULL UNIQUE,
          description TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        )
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS image_assets (
          id TEXT PRIMARY KEY,
          image_url TEXT NOT NULL,
          file_name TEXT NOT NULL DEFAULT '',
          original_file_name TEXT NOT NULL DEFAULT '',
          file_size INTEGER NOT NULL DEFAULT 0,
          mime_type TEXT NOT NULL DEFAULT '',
          file_format TEXT NOT NULL DEFAULT '',
          width INTEGER NOT NULL DEFAULT 0,
          height INTEGER NOT NULL DEFAULT 0,
          storage_provider TEXT NOT NULL DEFAULT 'imagekit',
          storage_file_id TEXT NOT NULL DEFAULT '',
          thumbnail_url TEXT NOT NULL DEFAULT '',
          uploaded_by TEXT NOT NULL DEFAULT '',
          uploaded_by_role TEXT NOT NULL DEFAULT '',
          category_id TEXT NOT NULL DEFAULT 'cat_other_images',
          description TEXT NOT NULL DEFAULT '',
          alt_text TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (category_id) REFERENCES image_categories(id)
        )
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS image_usage (
          id TEXT PRIMARY KEY,
          image_id TEXT NOT NULL,
          module_name TEXT NOT NULL,
          record_id TEXT NOT NULL DEFAULT '',
          usage_type TEXT NOT NULL DEFAULT 'primary',
          created_at TEXT NOT NULL,
          FOREIGN KEY (image_id) REFERENCES image_assets(id)
        )
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS image_upload_logs (
          id TEXT PRIMARY KEY,
          image_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          action TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);

      // Performance & search indexes
      const indexes = [
        `CREATE INDEX IF NOT EXISTS idx_img_assets_url ON image_assets(image_url)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_category ON image_assets(category_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_file_name ON image_assets(file_name)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_uploaded_by ON image_assets(uploaded_by)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_created_at ON image_assets(created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_active_deleted ON image_assets(is_active, is_deleted)`,
        `CREATE INDEX IF NOT EXISTS idx_img_assets_storage_file_id ON image_assets(storage_file_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_usage_image_id ON image_usage(image_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_usage_module ON image_usage(module_name)`,
        `CREATE INDEX IF NOT EXISTS idx_img_usage_record ON image_usage(record_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_logs_image_id ON image_upload_logs(image_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_logs_user_id ON image_upload_logs(user_id)`,
        `CREATE INDEX IF NOT EXISTS idx_img_logs_created_at ON image_upload_logs(created_at DESC)`,
      ];
      for (const ddl of indexes) {
        await client.execute(ddl);
      }

      // Idempotently seed all 14 standard categories
      const now = new Date().toISOString();
      await client.batch(
        DEFAULT_IMAGE_CATEGORIES.map((cat) => ({
          sql: `
            INSERT OR IGNORE INTO image_categories (id, category_name, description, created_at)
            VALUES (?, ?, ?, ?)
          `,
          args: [cat.id, cat.categoryName, cat.description, now],
        })),
        'write'
      );

      ready = true;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return true;
}

function mapAssetRow(row: Record<string, unknown>): ImageAssetRecord {
  return {
    id: String(row.id || ''),
    imageUrl: String(row.image_url || ''),
    fileName: String(row.file_name || ''),
    originalFileName: String(row.original_file_name || ''),
    fileSize: Number(row.file_size || 0),
    mimeType: String(row.mime_type || ''),
    fileFormat: String(row.file_format || ''),
    width: Number(row.width || 0),
    height: Number(row.height || 0),
    storageProvider: String(row.storage_provider || 'imagekit'),
    storageFileId: String(row.storage_file_id || ''),
    thumbnailUrl: String(row.thumbnail_url || row.image_url || ''),
    uploadedBy: String(row.uploaded_by || ''),
    uploadedByRole: String(row.uploaded_by_role || ''),
    categoryId: String(row.category_id || 'cat_other_images'),
    categoryName: row.category_name ? String(row.category_name) : undefined,
    description: String(row.description || ''),
    altText: String(row.alt_text || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
    isActive: Number(row.is_active ?? 1) === 1,
    isDeleted: Number(row.is_deleted ?? 0) === 1,
    usageCount: row.usage_count !== undefined ? Number(row.usage_count || 0) : 0,
  };
}

function mapUsageRow(row: Record<string, unknown>): ImageUsageRecord {
  return {
    id: String(row.id || ''),
    imageId: String(row.image_id || ''),
    moduleName: String(row.module_name || ''),
    recordId: String(row.record_id || ''),
    usageType: String(row.usage_type || 'primary'),
    createdAt: String(row.created_at || ''),
  };
}

export async function listImageCategoriesFromTurso(options?: {
  hostelScopedOnly?: boolean;
}): Promise<ImageCategoryRecord[]> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const res = await client.execute(`
    SELECT
      c.id,
      c.category_name,
      c.description,
      c.created_at,
      COUNT(CASE WHEN a.is_deleted = 0 THEN 1 END) AS image_count
    FROM image_categories c
    LEFT JOIN image_assets a ON a.category_id = c.id
    GROUP BY c.id
    ORDER BY c.category_name ASC
  `);
  const list = res.rows.map((r) => ({
    id: String(r.id || ''),
    categoryName: String(r.category_name || ''),
    description: String(r.description || ''),
    createdAt: String(r.created_at || ''),
    imageCount: Number(r.image_count || 0),
  }));
  if (options?.hostelScopedOnly) {
    return list.filter((c) => HOSTEL_CATEGORY_IDS.has(c.id));
  }
  return list;
}

export async function createImageCategoryInTurso(input: {
  categoryName: string;
  description?: string;
}): Promise<ImageCategoryRecord> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const cleanName = String(input.categoryName || '').trim().slice(0, 64);
  if (cleanName.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }
  const id = slugifyCategoryId(cleanName);
  if (!id) throw new Error('Invalid category name.');

  const existing = await client.execute({
    sql: `SELECT id, category_name FROM image_categories WHERE LOWER(category_name) = LOWER(?) OR id = ? LIMIT 1`,
    args: [cleanName, id],
  });
  if (existing.rows.length > 0) {
    throw new Error(`Category "${cleanName}" already exists.`);
  }

  const now = new Date().toISOString();
  const desc = String(input.description || '').trim().slice(0, 240);
  await client.execute({
    sql: `INSERT INTO image_categories (id, category_name, description, created_at) VALUES (?, ?, ?, ?)`,
    args: [id, cleanName, desc, now],
  });
  return { id, categoryName: cleanName, description: desc, createdAt: now, imageCount: 0 };
}

export async function registerImageAssetInTurso(input: {
  imageUrl: string;
  fileName: string;
  originalFileName?: string;
  fileSize?: number;
  mimeType?: string;
  fileFormat?: string;
  width?: number;
  height?: number;
  storageProvider?: string;
  storageFileId?: string;
  thumbnailUrl?: string;
  uploadedBy: string;
  uploadedByRole: string;
  categoryId: string;
  description?: string;
  altText?: string;
  usage?: {
    moduleName: string;
    recordId?: string;
    usageType?: string;
  };
}): Promise<{ asset: ImageAssetRecord; duplicate: boolean }> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();

  const safeUrl = String(input.imageUrl || '').trim();
  if (!safeUrl || (!safeUrl.startsWith('https://') && !safeUrl.startsWith('/api/media/'))) {
    throw new Error('A valid HTTPS or /api/media/ image URL is required.');
  }

  // Prevent duplicate active image records for the exact same URL
  const existing = await client.execute({
    sql: `
      SELECT a.*, c.category_name,
        (SELECT COUNT(*) FROM image_usage u WHERE u.image_id = a.id) AS usage_count
      FROM image_assets a
      LEFT JOIN image_categories c ON c.id = a.category_id
      WHERE a.image_url = ? AND a.is_deleted = 0
      LIMIT 1
    `,
    args: [safeUrl],
  });

  const now = new Date().toISOString();
  if (existing.rows.length > 0) {
    const existingAsset = mapAssetRow(existing.rows[0] as unknown as Record<string, unknown>);
    if (input.usage?.moduleName) {
      await addImageUsageLinkInTurso({
        imageId: existingAsset.id,
        moduleName: input.usage.moduleName,
        recordId: input.usage.recordId || '',
        usageType: input.usage.usageType || 'primary',
      });
    }
    return { asset: existingAsset, duplicate: true };
  }

  // Ensure category exists; fallback to cat_other_images safely
  const catCheck = await client.execute({
    sql: `SELECT id, category_name FROM image_categories WHERE id = ? LIMIT 1`,
    args: [input.categoryId || 'cat_other_images'],
  });
  const finalCategoryId = catCheck.rows[0]?.id ? String(catCheck.rows[0].id) : 'cat_other_images';
  const finalCategoryName = catCheck.rows[0]?.category_name
    ? String(catCheck.rows[0].category_name)
    : 'Other Images';

  const id = `img_${crypto.randomBytes(10).toString('hex')}`;
  const thumb =
    input.thumbnailUrl && input.thumbnailUrl.trim()
      ? input.thumbnailUrl.trim()
      : isImageKitUrl(safeUrl)
        ? buildImageKitThumbnailUrl(safeUrl, 320, 240)
        : safeUrl;

  const stmts = [
    {
      sql: `
        INSERT INTO image_assets (
          id, image_url, file_name, original_file_name, file_size, mime_type, file_format,
          width, height, storage_provider, storage_file_id, thumbnail_url,
          uploaded_by, uploaded_by_role, category_id, description, alt_text,
          created_at, updated_at, is_active, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
      `,
      args: [
        id,
        safeUrl.slice(0, 1000),
        String(input.fileName || 'image').slice(0, 180),
        String(input.originalFileName || input.fileName || 'image').slice(0, 180),
        Math.max(0, Math.round(Number(input.fileSize || 0))),
        String(input.mimeType || '').slice(0, 64),
        String(input.fileFormat || '').slice(0, 16),
        Math.max(0, Math.round(Number(input.width || 0))),
        Math.max(0, Math.round(Number(input.height || 0))),
        String(input.storageProvider || 'imagekit').slice(0, 32),
        String(input.storageFileId || '').slice(0, 140),
        thumb.slice(0, 1000),
        String(input.uploadedBy || 'System').slice(0, 120),
        String(input.uploadedByRole || 'system').slice(0, 64),
        finalCategoryId,
        String(input.description || '').slice(0, 500),
        String(input.altText || input.fileName || '').slice(0, 200),
        now,
        now,
      ],
    },
    {
      sql: `
        INSERT INTO image_upload_logs (id, image_id, user_id, action, created_at)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [
        `ilog_${crypto.randomBytes(8).toString('hex')}`,
        id,
        String(input.uploadedBy || 'System').slice(0, 120),
        'uploaded',
        now,
      ],
    },
  ];

  if (input.usage?.moduleName) {
    stmts.push({
      sql: `
        INSERT INTO image_usage (id, image_id, module_name, record_id, usage_type, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      args: [
        `iuse_${crypto.randomBytes(8).toString('hex')}`,
        id,
        String(input.usage.moduleName).slice(0, 80),
        String(input.usage.recordId || '').slice(0, 120),
        String(input.usage.usageType || 'primary').slice(0, 40),
        now,
      ],
    });
  }

  try {
    await client.batch(stmts, 'write');
  } catch (batchErr) {
    ready = false;
    initPromise = null;
    // Retry inserting the core image_assets record alone if optional log/usage caused a constraint error
    const errMsg = batchErr instanceof Error ? batchErr.message : '';
    if (/no such table|FOREIGN KEY|UNIQUE/i.test(errMsg)) {
      await ensureTursoImageManagementSchema();
      await client.execute(stmts[0]);
    } else {
      throw batchErr;
    }
  }

  return {
    duplicate: false,
    asset: {
      id,
      imageUrl: safeUrl,
      fileName: String(input.fileName || 'image').slice(0, 180),
      originalFileName: String(input.originalFileName || input.fileName || 'image').slice(0, 180),
      fileSize: Math.max(0, Math.round(Number(input.fileSize || 0))),
      mimeType: String(input.mimeType || ''),
      fileFormat: String(input.fileFormat || ''),
      width: Math.max(0, Math.round(Number(input.width || 0))),
      height: Math.max(0, Math.round(Number(input.height || 0))),
      storageProvider: String(input.storageProvider || 'imagekit'),
      storageFileId: String(input.storageFileId || ''),
      thumbnailUrl: thumb,
      uploadedBy: String(input.uploadedBy || 'System'),
      uploadedByRole: String(input.uploadedByRole || 'system'),
      categoryId: finalCategoryId,
      categoryName: finalCategoryName,
      description: String(input.description || ''),
      altText: String(input.altText || input.fileName || ''),
      createdAt: now,
      updatedAt: now,
      isActive: true,
      isDeleted: false,
      usageCount: input.usage?.moduleName ? 1 : 0,
    },
  };
}

export async function addImageUsageLinkInTurso(input: {
  imageId: string;
  moduleName: string;
  recordId?: string;
  usageType?: string;
}): Promise<ImageUsageRecord> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const cleanModule = String(input.moduleName || '').trim().slice(0, 80);
  const cleanRecord = String(input.recordId || '').trim().slice(0, 120);
  const cleanType = String(input.usageType || 'primary').trim().slice(0, 40) || 'primary';
  if (!cleanModule) throw new Error('moduleName is required.');

  const dup = await client.execute({
    sql: `SELECT * FROM image_usage WHERE image_id = ? AND module_name = ? AND record_id = ? AND usage_type = ? LIMIT 1`,
    args: [input.imageId, cleanModule, cleanRecord, cleanType],
  });
  if (dup.rows.length > 0) {
    return mapUsageRow(dup.rows[0] as unknown as Record<string, unknown>);
  }

  const id = `iuse_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  await client.execute({
    sql: `INSERT INTO image_usage (id, image_id, module_name, record_id, usage_type, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    args: [id, input.imageId, cleanModule, cleanRecord, cleanType, now],
  });
  return {
    id,
    imageId: input.imageId,
    moduleName: cleanModule,
    recordId: cleanRecord,
    usageType: cleanType,
    createdAt: now,
  };
}

export async function removeImageUsageLinkInTurso(
  imageId: string,
  usageId: string,
  actorName: string
): Promise<void> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const now = new Date().toISOString();
  await client.batch(
    [
      {
        sql: `DELETE FROM image_usage WHERE id = ? AND image_id = ?`,
        args: [usageId, imageId],
      },
      {
        sql: `INSERT INTO image_upload_logs (id, image_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)`,
        args: [`ilog_${crypto.randomBytes(8).toString('hex')}`, imageId, actorName.slice(0, 120), 'usage_removed', now],
      },
    ],
    'write'
  );
}

export async function listImageAssetsFromTurso(params: {
  search?: string;
  categoryId?: string;
  uploadedBy?: string;
  dateFrom?: string;
  dateTo?: string;
  includeDeleted?: boolean;
  hostelScopedOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ImageListResponse> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();

  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const pageSize = Math.max(1, Math.min(60, Math.floor(Number(params.pageSize) || 18)));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const args: Array<string | number> = [];

  if (!params.includeDeleted) {
    whereClauses.push(`a.is_deleted = 0`);
  }
  if (params.hostelScopedOnly) {
    const placeholders = Array.from(HOSTEL_CATEGORY_IDS).map(() => '?').join(', ');
    whereClauses.push(`a.category_id IN (${placeholders})`);
    args.push(...Array.from(HOSTEL_CATEGORY_IDS));
  }
  if (params.categoryId && params.categoryId !== 'ALL') {
    whereClauses.push(`a.category_id = ?`);
    args.push(params.categoryId.trim());
  }
  if (params.uploadedBy && params.uploadedBy.trim()) {
    whereClauses.push(`LOWER(a.uploaded_by) LIKE ?`);
    args.push(`%${params.uploadedBy.trim().toLowerCase()}%`);
  }
  if (params.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)) {
    whereClauses.push(`substr(a.created_at, 1, 10) >= ?`);
    args.push(params.dateFrom);
  }
  if (params.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
    whereClauses.push(`substr(a.created_at, 1, 10) <= ?`);
    args.push(params.dateTo);
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim().toLowerCase()}%`;
    whereClauses.push(
      `(LOWER(a.file_name) LIKE ? OR LOWER(a.original_file_name) LIKE ? OR LOWER(a.description) LIKE ? OR LOWER(a.alt_text) LIKE ? OR LOWER(a.uploaded_by) LIKE ? OR LOWER(COALESCE(c.category_name, '')) LIKE ?)`
    );
    args.push(q, q, q, q, q, q);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRes, itemsRes] = await Promise.all([
    client.execute({
      sql: `
        SELECT COUNT(*) AS cnt
        FROM image_assets a
        LEFT JOIN image_categories c ON c.id = a.category_id
        ${whereSql}
      `,
      args,
    }),
    client.execute({
      sql: `
        SELECT a.*, c.category_name,
          (SELECT COUNT(*) FROM image_usage u WHERE u.image_id = a.id) AS usage_count
        FROM image_assets a
        LEFT JOIN image_categories c ON c.id = a.category_id
        ${whereSql}
        ORDER BY a.created_at DESC
        LIMIT ? OFFSET ?
      `,
      args: [...args, pageSize, offset],
    }),
  ]);

  const total = Number(countRes.rows[0]?.cnt || 0);
  const items = itemsRes.rows.map((r) => mapAssetRow(r as unknown as Record<string, unknown>));

  if (items.length > 0) {
    const idPlaceholders = items.map(() => '?').join(', ');
    const usageRes = await client.execute({
      sql: `SELECT * FROM image_usage WHERE image_id IN (${idPlaceholders}) ORDER BY created_at DESC`,
      args: items.map((i) => i.id),
    });
    const usageMap = new Map<string, ImageUsageRecord[]>();
    for (const u of usageRes.rows) {
      const rec = mapUsageRow(u as unknown as Record<string, unknown>);
      const arr = usageMap.get(rec.imageId) || [];
      arr.push(rec);
      usageMap.set(rec.imageId, arr);
    }
    for (const item of items) {
      item.usages = usageMap.get(item.id) || [];
      item.usageCount = item.usages.length;
    }
  }

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getImageAssetByIdFromTurso(id: string): Promise<ImageAssetRecord | null> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const res = await client.execute({
    sql: `
      SELECT a.*, c.category_name
      FROM image_assets a
      LEFT JOIN image_categories c ON c.id = a.category_id
      WHERE a.id = ?
      LIMIT 1
    `,
    args: [id],
  });
  if (!res.rows[0]) return null;
  const asset = mapAssetRow(res.rows[0] as unknown as Record<string, unknown>);
  const usageRes = await client.execute({
    sql: `SELECT * FROM image_usage WHERE image_id = ? ORDER BY created_at DESC`,
    args: [id],
  });
  asset.usages = usageRes.rows.map((u) => mapUsageRow(u as unknown as Record<string, unknown>));
  asset.usageCount = asset.usages.length;
  return asset;
}

export async function updateImageAssetMetadataInTurso(input: {
  id: string;
  fileName?: string;
  categoryId?: string;
  description?: string;
  altText?: string;
  isActive?: boolean;
  actorName: string;
}): Promise<ImageAssetRecord> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const existing = await getImageAssetByIdFromTurso(input.id);
  if (!existing || existing.isDeleted) {
    throw new Error('Image asset not found.');
  }
  const now = new Date().toISOString();
  let nextCategoryId = existing.categoryId;
  if (input.categoryId) {
    const check = await client.execute({
      sql: `SELECT id FROM image_categories WHERE id = ? LIMIT 1`,
      args: [input.categoryId],
    });
    if (check.rows[0]?.id) nextCategoryId = String(check.rows[0].id);
  }

  await client.batch(
    [
      {
        sql: `
          UPDATE image_assets
          SET file_name = ?, category_id = ?, description = ?, alt_text = ?, is_active = ?, updated_at = ?
          WHERE id = ?
        `,
        args: [
          (input.fileName ?? existing.fileName).trim().slice(0, 180) || existing.fileName,
          nextCategoryId,
          (input.description ?? existing.description).trim().slice(0, 500),
          (input.altText ?? existing.altText).trim().slice(0, 200),
          input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
          now,
          input.id,
        ],
      },
      {
        sql: `INSERT INTO image_upload_logs (id, image_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)`,
        args: [`ilog_${crypto.randomBytes(8).toString('hex')}`, input.id, input.actorName.slice(0, 120), 'updated_metadata', now],
      },
    ],
    'write'
  );

  return (await getImageAssetByIdFromTurso(input.id))!;
}

export async function replaceImageAssetFileInTurso(input: {
  id: string;
  imageUrl: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  fileFormat: string;
  width: number;
  height: number;
  storageFileId: string;
  thumbnailUrl: string;
  actorName: string;
}): Promise<ImageAssetRecord> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const existing = await getImageAssetByIdFromTurso(input.id);
  if (!existing || existing.isDeleted) {
    throw new Error('Image asset not found.');
  }
  const now = new Date().toISOString();
  await client.batch(
    [
      {
        sql: `
          UPDATE image_assets
          SET image_url = ?, file_name = ?, original_file_name = ?, file_size = ?,
              mime_type = ?, file_format = ?, width = ?, height = ?,
              storage_file_id = ?, thumbnail_url = ?, updated_at = ?
          WHERE id = ?
        `,
        args: [
          input.imageUrl.slice(0, 1000),
          input.fileName.slice(0, 180),
          input.originalFileName.slice(0, 180),
          Math.max(0, Math.round(input.fileSize || 0)),
          input.mimeType.slice(0, 64),
          input.fileFormat.slice(0, 16),
          Math.max(0, Math.round(input.width || 0)),
          Math.max(0, Math.round(input.height || 0)),
          input.storageFileId.slice(0, 140),
          input.thumbnailUrl.slice(0, 1000),
          now,
          input.id,
        ],
      },
      {
        sql: `INSERT INTO image_upload_logs (id, image_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)`,
        args: [`ilog_${crypto.randomBytes(8).toString('hex')}`, input.id, input.actorName.slice(0, 120), 'replaced', now],
      },
    ],
    'write'
  );
  return (await getImageAssetByIdFromTurso(input.id))!;
}

export async function softDeleteImageAssetInTurso(input: {
  id: string;
  actorName: string;
}): Promise<{ ok: true }> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const existing = await getImageAssetByIdFromTurso(input.id);
  if (!existing || existing.isDeleted) {
    throw new Error('Image asset not found.');
  }

  // Accidental deletion protection: block if referenced by any module
  if (existing.usages && existing.usages.length > 0) {
    const modules = Array.from(new Set(existing.usages.map((u) => u.moduleName))).join(', ');
    throw new Error(
      `Deletion blocked: this image is currently used in ${existing.usages.length} place(s) (${modules}). Remove those usage links or replace the image instead.`
    );
  }

  const now = new Date().toISOString();
  await client.batch(
    [
      {
        sql: `UPDATE image_assets SET is_deleted = 1, is_active = 0, updated_at = ? WHERE id = ?`,
        args: [now, input.id],
      },
      {
        sql: `INSERT INTO image_upload_logs (id, image_id, user_id, action, created_at) VALUES (?, ?, ?, ?, ?)`,
        args: [`ilog_${crypto.randomBytes(8).toString('hex')}`, input.id, input.actorName.slice(0, 120), 'deleted', now],
      },
    ],
    'write'
  );
  return { ok: true };
}

export async function listImageUploadLogsFromTurso(params?: {
  imageId?: string;
  limit?: number;
}): Promise<ImageUploadLogRecord[]> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const limit = Math.max(1, Math.min(200, Math.floor(Number(params?.limit) || 60)));
  const res = params?.imageId
    ? await client.execute({
        sql: `
          SELECT l.*, a.file_name
          FROM image_upload_logs l
          LEFT JOIN image_assets a ON a.id = l.image_id
          WHERE l.image_id = ?
          ORDER BY l.created_at DESC
          LIMIT ?
        `,
        args: [params.imageId, limit],
      })
    : await client.execute({
        sql: `
          SELECT l.*, a.file_name
          FROM image_upload_logs l
          LEFT JOIN image_assets a ON a.id = l.image_id
          ORDER BY l.created_at DESC
          LIMIT ?
        `,
        args: [limit],
      });

  return res.rows.map((r) => ({
    id: String(r.id || ''),
    imageId: String(r.image_id || ''),
    userId: String(r.user_id || ''),
    action: String(r.action || ''),
    createdAt: String(r.created_at || ''),
    fileName: r.file_name ? String(r.file_name) : undefined,
  }));
}

export async function getImageManagementStatsFromTurso(options?: {
  hostelScopedOnly?: boolean;
}): Promise<ImageManagementStats> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const scopeSql = options?.hostelScopedOnly
    ? `AND category_id IN (${Array.from(HOSTEL_CATEGORY_IDS).map(() => '?').join(', ')})`
    : '';
  const scopeArgs = options?.hostelScopedOnly ? Array.from(HOSTEL_CATEGORY_IDS) : [];

  const [totalsRes, inUseRes, catRes, logsRes] = await Promise.all([
    client.execute({
      sql: `
        SELECT
          COUNT(*) AS total_images,
          COALESCE(SUM(CASE WHEN is_deleted = 0 AND is_active = 1 THEN 1 ELSE 0 END), 0) AS active_images,
          COALESCE(SUM(CASE WHEN is_deleted = 1 THEN 1 ELSE 0 END), 0) AS deleted_images,
          COALESCE(SUM(CASE WHEN is_deleted = 0 THEN file_size ELSE 0 END), 0) AS total_bytes
        FROM image_assets
        WHERE 1=1 ${scopeSql}
      `,
      args: scopeArgs,
    }),
    client.execute({
      sql: `
        SELECT COUNT(DISTINCT u.image_id) AS cnt
        FROM image_usage u
        INNER JOIN image_assets a ON a.id = u.image_id
        WHERE a.is_deleted = 0 ${scopeSql.replace(/category_id/g, 'a.category_id')}
      `,
      args: scopeArgs,
    }),
    client.execute({
      sql: `
        SELECT c.id, c.category_name,
          COUNT(CASE WHEN a.is_deleted = 0 THEN 1 END) AS cnt
        FROM image_categories c
        LEFT JOIN image_assets a ON a.category_id = c.id
        ${options?.hostelScopedOnly ? `WHERE c.id IN (${Array.from(HOSTEL_CATEGORY_IDS).map(() => '?').join(', ')})` : ''}
        GROUP BY c.id
        ORDER BY cnt DESC, c.category_name ASC
      `,
      args: scopeArgs,
    }),
    client.execute(`SELECT COUNT(*) AS cnt FROM image_upload_logs`),
  ]);

  const t = totalsRes.rows[0];
  return {
    totalImages: Number(t?.total_images || 0),
    activeImages: Number(t?.active_images || 0),
    deletedImages: Number(t?.deleted_images || 0),
    inUseImages: Number(inUseRes.rows[0]?.cnt || 0),
    totalBytes: Number(t?.total_bytes || 0),
    categoriesCount: catRes.rows.length,
    totalLogs: Number(logsRes.rows[0]?.cnt || 0),
    byCategory: catRes.rows.map((r) => ({
      categoryId: String(r.id || ''),
      categoryName: String(r.category_name || ''),
      count: Number(r.cnt || 0),
    })),
  };
}

/**
 * Safely backfills existing `media_assets` URLs (ImageKit catalog) into the new
 * `image_assets` + `image_usage` + `image_upload_logs` tables without deleting or
 * modifying any legacy records.
 */
export async function backfillLegacyMediaAssetsToImageManager(actorName: string): Promise<{
  scanned: number;
  imported: number;
  skipped: number;
}> {
  if (!isTursoConfigured()) return { scanned: 0, imported: 0, skipped: 0 };
  await ensureTursoImageManagementSchema();
  const client = requireClient();

  const tableCheck = await client.execute(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='media_assets' LIMIT 1`
  );
  if (tableCheck.rows.length === 0) {
    return { scanned: 0, imported: 0, skipped: 0 };
  }

  const legacyRows = await client.execute(
    `SELECT id, category, owner_ref, file_name, imagekit_url, created_at FROM media_assets ORDER BY created_at ASC`
  );
  let imported = 0;
  let skipped = 0;

  for (const row of legacyRows.rows) {
    const url = String(row.imagekit_url || '').trim();
    if (!url) {
      skipped += 1;
      continue;
    }
    const legacyCat = String(row.category || 'other');
    const ownerRef = String(row.owner_ref || '');
    const fileName = String(row.file_name || `${legacyCat}_${String(row.id || '').slice(-6)}`);
    const result = await registerImageAssetInTurso({
      imageUrl: url,
      fileName,
      originalFileName: fileName,
      storageProvider: isImageKitUrl(url) ? 'imagekit' : 'legacy',
      thumbnailUrl: isImageKitUrl(url) ? buildImageKitThumbnailUrl(url, 320, 240) : url,
      uploadedBy: actorName || 'System Migration',
      uploadedByRole: 'migration',
      categoryId: mapLegacyMediaCategoryToCategoryId(legacyCat),
      description: `Migrated from media_assets (${legacyCat})`,
      altText: fileName,
      usage: ownerRef
        ? {
            moduleName: legacyCat,
            recordId: ownerRef,
            usageType: 'migrated',
          }
        : undefined,
    });
    if (result.duplicate) skipped += 1;
    else imported += 1;
  }

  return { scanned: legacyRows.rows.length, imported, skipped };
}

export async function exportImageManagementBackupFromTurso(): Promise<{
  exportedAt: string;
  categories: ImageCategoryRecord[];
  assets: ImageAssetRecord[];
  usages: ImageUsageRecord[];
  logs: ImageUploadLogRecord[];
}> {
  await ensureTursoImageManagementSchema();
  const client = requireClient();
  const [cats, assets, usages, logs] = await Promise.all([
    client.execute(`SELECT * FROM image_categories ORDER BY category_name ASC`),
    client.execute(`SELECT * FROM image_assets ORDER BY created_at DESC`),
    client.execute(`SELECT * FROM image_usage ORDER BY created_at DESC`),
    client.execute(`SELECT * FROM image_upload_logs ORDER BY created_at DESC LIMIT 1000`),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    categories: cats.rows.map((r) => ({
      id: String(r.id || ''),
      categoryName: String(r.category_name || ''),
      description: String(r.description || ''),
      createdAt: String(r.created_at || ''),
    })),
    assets: assets.rows.map((r) => mapAssetRow(r as unknown as Record<string, unknown>)),
    usages: usages.rows.map((r) => mapUsageRow(r as unknown as Record<string, unknown>)),
    logs: logs.rows.map((r) => ({
      id: String(r.id || ''),
      imageId: String(r.image_id || ''),
      userId: String(r.user_id || ''),
      action: String(r.action || ''),
      createdAt: String(r.created_at || ''),
    })),
  };
}

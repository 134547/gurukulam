import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import type { PermissionKey } from '../types/erp.ts';
import { isImageKitConfigured, uploadImageToImageKitWithMetadata } from '../db/imagekitMedia.ts';
import { isTursoConfigured, saveImageDirectToTurso, type MediaCategory } from '../db/tursoMedia.ts';
import {
  addImageUsageLinkInTurso,
  backfillLegacyMediaAssetsToImageManager,
  createImageCategoryInTurso,
  ensureTursoImageManagementSchema,
  exportImageManagementBackupFromTurso,
  getImageAssetByIdFromTurso,
  getImageManagementStatsFromTurso,
  listImageAssetsFromTurso,
  listImageCategoriesFromTurso,
  listImageUploadLogsFromTurso,
  registerImageAssetInTurso,
  removeImageUsageLinkInTurso,
  replaceImageAssetFileInTurso,
  softDeleteImageAssetInTurso,
  updateImageAssetMetadataInTurso,
} from '../db/tursoImageManager.ts';
import { HOSTEL_CATEGORY_IDS } from '../types/imageManagement.ts';

interface AuthedReq extends Request {
  authUser?: AuthUser;
}

function hasPerm(user: AuthUser, perm: PermissionKey): boolean {
  if (user.role === 'super_admin' || user.isDirectorOrPrincipal) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

function isFullImageAdmin(user: AuthUser): boolean {
  if (user.role === 'super_admin' || user.isDirectorOrPrincipal) return true;
  return hasPerm(user, 'manage_settings');
}

function isHostelScopedUser(user: AuthUser): boolean {
  if (isFullImageAdmin(user)) return false;
  if (hasPerm(user, 'manage_school') || hasPerm(user, 'manage_students') || hasPerm(user, 'manage_teachers')) {
    return false;
  }
  return user.department === 'Hostel Management' || hasPerm(user, 'manage_hostel');
}

function canViewImages(user: AuthUser): boolean {
  return (
    isFullImageAdmin(user) ||
    hasPerm(user, 'view') ||
    hasPerm(user, 'manage_school') ||
    hasPerm(user, 'manage_hostel') ||
    hasPerm(user, 'manage_students') ||
    hasPerm(user, 'manage_teachers') ||
    hasPerm(user, 'manage_staff') ||
    hasPerm(user, 'manage_settings')
  );
}

function canUploadOrEditImages(user: AuthUser): boolean {
  return (
    isFullImageAdmin(user) ||
    hasPerm(user, 'add') ||
    hasPerm(user, 'edit') ||
    hasPerm(user, 'manage_school') ||
    hasPerm(user, 'manage_hostel') ||
    hasPerm(user, 'manage_students') ||
    hasPerm(user, 'manage_teachers') ||
    hasPerm(user, 'manage_staff')
  );
}

function canDeleteImages(user: AuthUser): boolean {
  return isFullImageAdmin(user) || hasPerm(user, 'delete');
}

function mapCategoryIdToImageKitFolder(categoryId: string): MediaCategory {
  switch (categoryId) {
    case 'cat_student_profiles':
      return 'student';
    case 'cat_teacher_profiles':
      return 'teacher';
    case 'cat_staff_profiles':
      return 'staff';
    case 'cat_id_cards':
      return 'id_card';
    case 'cat_hostel_gallery':
    case 'cat_hostel_events':
      return 'hostel_photo';
    case 'cat_documents':
    case 'cat_certificates':
      return 'hostel_document';
    case 'cat_school_logo':
      return 'site_asset';
    default:
      return 'other';
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function validateSafeImageId(id: string): boolean {
  return /^img_[a-zA-Z0-9_-]{8,40}$/.test(id);
}

export function registerImageManagementRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
  }
): void {
  const { requireAuth, appendActivityLog, sendRouteError } = deps;

  const ensureTursoReady = (res: Response): boolean => {
    if (!isTursoConfigured()) {
      res.status(503).json({
        error: 'Turso Cloud Database is not configured. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in server Secrets.',
      });
      return false;
    }
    return true;
  };

  // GET /api/images — paginated search & filter
  app.get('/api/images', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canViewImages(user)) {
        res.status(403).json({ error: 'You do not have permission to view image assets.' });
        return;
      }
      const hostelOnly = isHostelScopedUser(user);
      const requestedCategory = sanitizeText(req.query?.categoryId, 64);
      if (hostelOnly && requestedCategory && requestedCategory !== 'ALL' && !HOSTEL_CATEGORY_IDS.has(requestedCategory)) {
        res.status(403).json({ error: 'Hostel-scoped account can only view hostel & document image categories.' });
        return;
      }

      const data = await listImageAssetsFromTurso({
        search: sanitizeText(req.query?.search, 120),
        categoryId: requestedCategory || undefined,
        uploadedBy: sanitizeText(req.query?.uploadedBy, 80),
        dateFrom: sanitizeText(req.query?.dateFrom, 16),
        dateTo: sanitizeText(req.query?.dateTo, 16),
        includeDeleted: isFullImageAdmin(user) && String(req.query?.includeDeleted || '') === '1',
        hostelScopedOnly: hostelOnly,
        page: Number(req.query?.page || 1),
        pageSize: Number(req.query?.pageSize || 18),
      });
      res.setHeader('Cache-Control', 'private, max-age=15');
      res.json(data);
    } catch (err) {
      sendRouteError(res, 'GET /api/images', err);
    }
  });

  // GET /api/images/stats
  app.get('/api/images/stats', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canViewImages(user)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const stats = await getImageManagementStatsFromTurso({
        hostelScopedOnly: isHostelScopedUser(user),
      });
      res.setHeader('Cache-Control', 'private, max-age=15');
      res.json(stats);
    } catch (err) {
      sendRouteError(res, 'GET /api/images/stats', err);
    }
  });

  // GET /api/images/categories
  app.get('/api/images/categories', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canViewImages(user)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const categories = await listImageCategoriesFromTurso({
        hostelScopedOnly: isHostelScopedUser(user),
      });
      res.setHeader('Cache-Control', 'private, max-age=30');
      res.json({ categories });
    } catch (err) {
      sendRouteError(res, 'GET /api/images/categories', err);
    }
  });

  // POST /api/images/categories
  app.post('/api/images/categories', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!isFullImageAdmin(user) && !hasPerm(user, 'manage_school')) {
        res.status(403).json({ error: 'Only Director, Principal, or School Admin can add image categories.' });
        return;
      }
      const category = await createImageCategoryInTurso({
        categoryName: sanitizeText(req.body?.categoryName, 64),
        description: sanitizeText(req.body?.description, 240),
      });
      await appendActivityLog(
        user.name,
        'Added Image Category',
        'Image Manager',
        `Created Turso image category "${category.categoryName}".`
      );
      res.status(201).json({ category });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/already exists|at least 2|Invalid category/i.test(msg)) {
        res.status(400).json({ error: msg });
        return;
      }
      sendRouteError(res, 'POST /api/images/categories', err);
    }
  });

  // GET /api/images/logs
  app.get('/api/images/logs', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canViewImages(user)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const logs = await listImageUploadLogsFromTurso({
        limit: Number(req.query?.limit || 80),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ logs });
    } catch (err) {
      sendRouteError(res, 'GET /api/images/logs', err);
    }
  });

  // GET /api/images/backup — JSON metadata export for backup & recovery
  app.get('/api/images/backup', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!isFullImageAdmin(user)) {
        res.status(403).json({ error: 'Only Director, Principal, or Super Admin can export image metadata backups.' });
        return;
      }
      const backup = await exportImageManagementBackupFromTurso();
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Disposition', `attachment; filename="turso-image-metadata-backup-${new Date().toISOString().slice(0, 10)}.json"`);
      res.json(backup);
    } catch (err) {
      sendRouteError(res, 'GET /api/images/backup', err);
    }
  });

  // POST /api/images/migrate-legacy — safe backfill from existing media_assets into image_assets
  app.post('/api/images/migrate-legacy', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!isFullImageAdmin(user)) {
        res.status(403).json({ error: 'Only Director, Principal, or Super Admin can sync existing media records.' });
        return;
      }
      await ensureTursoImageManagementSchema();
      const result = await backfillLegacyMediaAssetsToImageManager(user.name);
      await appendActivityLog(
        user.name,
        'Synced Legacy Media to Image Manager',
        'Image Manager',
        `Scanned ${result.scanned} existing URL(s), imported ${result.imported}, skipped ${result.skipped} duplicate(s).`
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, 'POST /api/images/migrate-legacy', err);
    }
  });

  // POST /api/images/upload — upload to ImageKit + store metadata/usage/log in Turso
  app.post('/api/images/upload', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canUploadOrEditImages(user)) {
        res.status(403).json({ error: 'You do not have permission to upload images.' });
        return;
      }
      const body = req.body ?? {};
      const dataUrl = String(body.dataUrl || '').trim();
      if (!dataUrl || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Please select a valid JPG, PNG, WebP, or GIF image to upload.' });
        return;
      }
      const categoryId = sanitizeText(body.categoryId || 'cat_other_images', 64) || 'cat_other_images';
      if (isHostelScopedUser(user) && !HOSTEL_CATEGORY_IDS.has(categoryId)) {
        res.status(403).json({ error: 'Hostel-scoped accounts may only upload into Hostel, Documents, or Other Images categories.' });
        return;
      }
      const fileName = sanitizeText(body.fileName || 'image', 160);
      const description = sanitizeText(body.description, 500);
      const altText = sanitizeText(body.altText || fileName, 200);
      const moduleName = sanitizeText(body.moduleName, 80);
      const recordId = sanitizeText(body.recordId, 120);
      const usageType = sanitizeText(body.usageType || 'primary', 40) || 'primary';

      const uploadOpts = {
        category: mapCategoryIdToImageKitFolder(categoryId),
        ownerRef: recordId || user.username,
        fileName,
        isPrivate: categoryId === 'cat_documents',
      };

      let uploaded: {
        url: string;
        fileName: string;
        originalFileName: string;
        fileSize: number;
        mimeType: string;
        fileFormat: string;
        width: number;
        height: number;
        storageProvider: string;
        fileId: string;
        thumbnailUrl: string;
      } | null = null;

      if (isImageKitConfigured()) {
        try {
          uploaded = await uploadImageToImageKitWithMetadata(dataUrl, uploadOpts);
        } catch (ikErr) {
          console.warn(
            'ImageKit manager upload failed, falling back to Turso:',
            ikErr instanceof Error ? ikErr.message : ikErr
          );
        }
      }
      if (!uploaded) {
        const savedTurso = await saveImageDirectToTurso(dataUrl, uploadOpts);
        uploaded = {
          url: savedTurso.url,
          fileName: savedTurso.fileName,
          originalFileName: savedTurso.originalFileName,
          fileSize: savedTurso.fileSize,
          mimeType: savedTurso.mimeType,
          fileFormat: savedTurso.fileFormat,
          width: 0,
          height: 0,
          storageProvider: 'turso',
          fileId: savedTurso.id,
          thumbnailUrl: savedTurso.url,
        };
      }

      const saved = await registerImageAssetInTurso({
        imageUrl: uploaded.url,
        fileName: uploaded.fileName,
        originalFileName: uploaded.originalFileName,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        fileFormat: uploaded.fileFormat,
        width: uploaded.width,
        height: uploaded.height,
        storageProvider: uploaded.storageProvider,
        storageFileId: uploaded.fileId,
        thumbnailUrl: uploaded.thumbnailUrl,
        uploadedBy: user.name,
        uploadedByRole: user.designation || user.role,
        categoryId,
        description,
        altText,
        usage: moduleName ? { moduleName, recordId, usageType } : undefined,
      });

      await appendActivityLog(
        user.name,
        'Uploaded Image',
        'Image Manager',
        `Uploaded "${saved.asset.originalFileName}" (${saved.asset.categoryName || categoryId}) to ImageKit & indexed in Turso.`
      ).catch(() => {});
      res.status(201).json(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/Invalid image format|exceeds 5 MB/i.test(msg)) {
        res.status(400).json({ error: msg });
        return;
      }
      if (/ImageKit/i.test(msg)) {
        res.status(502).json({ error: msg.slice(0, 260) });
        return;
      }
      sendRouteError(res, 'POST /api/images/upload', err);
    }
  });

  // PUT /api/images/:id — update metadata
  app.put('/api/images/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canUploadOrEditImages(user)) {
        res.status(403).json({ error: 'Permission denied to edit image metadata.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      if (!validateSafeImageId(id)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      const existing = await getImageAssetByIdFromTurso(id);
      if (!existing) {
        res.status(404).json({ error: 'Image asset not found.' });
        return;
      }
      if (isHostelScopedUser(user) && !HOSTEL_CATEGORY_IDS.has(existing.categoryId)) {
        res.status(403).json({ error: 'Hostel-scoped account cannot modify non-hostel images.' });
        return;
      }
      const body = req.body ?? {};
      const nextCategoryId = body.categoryId ? sanitizeText(body.categoryId, 64) : undefined;
      if (isHostelScopedUser(user) && nextCategoryId && !HOSTEL_CATEGORY_IDS.has(nextCategoryId)) {
        res.status(403).json({ error: 'Hostel-scoped account cannot move image outside hostel categories.' });
        return;
      }
      const updated = await updateImageAssetMetadataInTurso({
        id,
        fileName: body.fileName !== undefined ? sanitizeText(body.fileName, 180) : undefined,
        categoryId: nextCategoryId,
        description: body.description !== undefined ? sanitizeText(body.description, 500) : undefined,
        altText: body.altText !== undefined ? sanitizeText(body.altText, 200) : undefined,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
        actorName: user.name,
      });
      res.json({ asset: updated });
    } catch (err) {
      sendRouteError(res, 'PUT /api/images/:id', err);
    }
  });

  // POST /api/images/:id/replace — replace image file while preserving usage links
  app.post('/api/images/:id/replace', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canUploadOrEditImages(user)) {
        res.status(403).json({ error: 'Permission denied to replace images.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      if (!validateSafeImageId(id)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      const existing = await getImageAssetByIdFromTurso(id);
      if (!existing || existing.isDeleted) {
        res.status(404).json({ error: 'Image asset not found.' });
        return;
      }
      if (isHostelScopedUser(user) && !HOSTEL_CATEGORY_IDS.has(existing.categoryId)) {
        res.status(403).json({ error: 'Hostel-scoped account cannot replace non-hostel images.' });
        return;
      }
      const dataUrl = String(req.body?.dataUrl || '').trim();
      const fileName = sanitizeText(req.body?.fileName || existing.originalFileName || 'replaced', 160);
      const uploadOpts = {
        category: mapCategoryIdToImageKitFolder(existing.categoryId),
        ownerRef: id,
        fileName,
        isPrivate: existing.categoryId === 'cat_documents',
      };
      let uploaded: {
        url: string;
        fileName: string;
        originalFileName: string;
        fileSize: number;
        mimeType: string;
        fileFormat: string;
        width: number;
        height: number;
        fileId: string;
        thumbnailUrl: string;
      } | null = null;
      if (isImageKitConfigured()) {
        try {
          uploaded = await uploadImageToImageKitWithMetadata(dataUrl, uploadOpts);
        } catch (ikErr) {
          console.warn(
            'ImageKit replace upload failed, falling back to Turso:',
            ikErr instanceof Error ? ikErr.message : ikErr
          );
        }
      }
      if (!uploaded) {
        const savedTurso = await saveImageDirectToTurso(dataUrl, uploadOpts);
        uploaded = {
          url: savedTurso.url,
          fileName: savedTurso.fileName,
          originalFileName: savedTurso.originalFileName,
          fileSize: savedTurso.fileSize,
          mimeType: savedTurso.mimeType,
          fileFormat: savedTurso.fileFormat,
          width: 0,
          height: 0,
          fileId: savedTurso.id,
          thumbnailUrl: savedTurso.url,
        };
      }
      const asset = await replaceImageAssetFileInTurso({
        id,
        imageUrl: uploaded.url,
        fileName: uploaded.fileName,
        originalFileName: uploaded.originalFileName,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        fileFormat: uploaded.fileFormat,
        width: uploaded.width,
        height: uploaded.height,
        storageFileId: uploaded.fileId,
        thumbnailUrl: uploaded.thumbnailUrl,
        actorName: user.name,
      });
      await appendActivityLog(
        user.name,
        'Replaced Image Asset',
        'Image Manager',
        `Replaced image ${id} (${asset.originalFileName}) while keeping all ${asset.usageCount || 0} usage link(s).`
      );
      res.json({ asset });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/Invalid image format|exceeds 5 MB/i.test(msg)) {
        res.status(400).json({ error: msg });
        return;
      }
      sendRouteError(res, 'POST /api/images/:id/replace', err);
    }
  });

  // POST /api/images/:id/usage — link image to module/record
  app.post('/api/images/:id/usage', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canUploadOrEditImages(user)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      if (!validateSafeImageId(id)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      const usage = await addImageUsageLinkInTurso({
        imageId: id,
        moduleName: sanitizeText(req.body?.moduleName, 80),
        recordId: sanitizeText(req.body?.recordId, 120),
        usageType: sanitizeText(req.body?.usageType || 'primary', 40),
      });
      res.status(201).json({ usage });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/required/i.test(msg)) {
        res.status(400).json({ error: msg });
        return;
      }
      sendRouteError(res, 'POST /api/images/:id/usage', err);
    }
  });

  // DELETE /api/images/:id/usage/:usageId
  app.delete('/api/images/:id/usage/:usageId', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canDeleteImages(user)) {
        res.status(403).json({ error: 'Delete permission required to unlink image usage.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      const usageId = sanitizeText(req.params.usageId, 64);
      if (!validateSafeImageId(id) || !/^iuse_[a-zA-Z0-9_-]{8,40}$/.test(usageId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }
      await removeImageUsageLinkInTurso(id, usageId, user.name);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/images/:id/usage/:usageId', err);
    }
  });

  // GET /api/images/:id/logs
  app.get('/api/images/:id/logs', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canViewImages(user)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      if (!validateSafeImageId(id)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      const logs = await listImageUploadLogsFromTurso({ imageId: id, limit: 50 });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ logs });
    } catch (err) {
      sendRouteError(res, 'GET /api/images/:id/logs', err);
    }
  });

  // DELETE /api/images/:id — soft delete with usage protection
  app.delete('/api/images/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!ensureTursoReady(res)) return;
      const user = req.authUser!;
      if (!canDeleteImages(user)) {
        res.status(403).json({ error: 'Only authorized admins (Delete permission / Director / Principal) can delete images.' });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      if (!validateSafeImageId(id)) {
        res.status(400).json({ error: 'Invalid image ID.' });
        return;
      }
      await softDeleteImageAssetInTurso({ id, actorName: user.name });
      await appendActivityLog(user.name, 'Deleted Image Asset', 'Image Manager', `Soft-deleted unused image asset ${id}.`);
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/Deletion blocked/i.test(msg)) {
        res.status(409).json({ error: msg });
        return;
      }
      if (/not found/i.test(msg)) {
        res.status(404).json({ error: msg });
        return;
      }
      sendRouteError(res, 'DELETE /api/images/:id', err);
    }
  });
}

import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import type { PermissionKey } from '../types/erp.ts';
import {
  buildImageKitVideoThumbnailUrl,
  createImageKitClientUploadAuth,
  deleteImageKitFileBestEffort,
  isImageKitConfigured,
  isImageKitUrl,
} from '../db/imagekitMedia.ts';
import { isTursoConfigured } from '../db/tursoMedia.ts';
import {
  createSchoolVideoInTurso,
  generateVideoId,
  getSchoolVideoByIdFromTurso,
  listSchoolVideosFromTurso,
  softDeleteSchoolVideoInTurso,
  updateSchoolVideoInTurso,
} from '../db/tursoVideos.ts';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeThumbnailUrl,
  isSafeHttpsVideoUrl,
  parseGoogleDriveFileId,
  parseYouTubeVideoId,
  VIDEO_CATEGORIES,
  type SchoolVideoRecord,
  type VideoCategory,
  type VideoScope,
  type VideoSourceType,
} from '../types/videos.ts';

interface AuthedReq extends Request {
  authUser?: AuthUser;
}

function isSuper(user: AuthUser): boolean {
  return user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
}

function hasPerm(user: AuthUser, perm: PermissionKey): boolean {
  if (isSuper(user)) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

function canManageVideos(user: AuthUser): boolean {
  return (
    isSuper(user) ||
    user.role === 'class_admin' ||
    hasPerm(user, 'add') ||
    hasPerm(user, 'edit') ||
    hasPerm(user, 'manage_school') ||
    hasPerm(user, 'manage_students') ||
    hasPerm(user, 'manage_teachers') ||
    hasPerm(user, 'manage_hostel')
  );
}

function canUploadAllScopeVideos(user: AuthUser): boolean {
  return isSuper(user) || hasPerm(user, 'manage_school') || hasPerm(user, 'manage_hostel') || hasPerm(user, 'manage_settings');
}

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function normClass(val: string): string {
  return val.trim().replace(/\s+/g, ' ').toUpperCase();
}

function canUserAccessClass(user: AuthUser, className: string): boolean {
  if (isSuper(user) || hasPerm(user, 'manage_school')) return true;
  if (!className) return true;
  const target = normClass(className);
  const allowed = new Set<string>();
  if (user.assignedClass) allowed.add(normClass(user.assignedClass));
  if (Array.isArray(user.assignedClasses)) {
    for (const c of user.assignedClasses) {
      if (c) allowed.add(normClass(c));
    }
  }
  if (allowed.size === 0) return false;
  return allowed.has(target);
}

const VALID_CATEGORIES = new Set<string>(VIDEO_CATEGORIES);

function normalizeCategory(raw: unknown): VideoCategory {
  const s = sanitizeText(raw, 50);
  return VALID_CATEGORIES.has(s) ? (s as VideoCategory) : 'General';
}

function resolveVideoMedia(
  sourceTypeRaw: unknown,
  rawUrl: unknown,
  rawThumbnail: unknown
): { sourceType: VideoSourceType; videoUrl: string; embedUrl: string; thumbnailUrl: string } | null {
  const url = sanitizeText(rawUrl, 1000);
  if (!url) return null;

  const ytId = parseYouTubeVideoId(url);
  if (ytId) {
    return {
      sourceType: 'youtube',
      videoUrl: url,
      embedUrl: buildYouTubeEmbedUrl(ytId),
      thumbnailUrl: buildYouTubeThumbnailUrl(ytId),
    };
  }

  const driveId = parseGoogleDriveFileId(url);
  if (driveId) {
    return {
      sourceType: 'link',
      videoUrl: url,
      embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      thumbnailUrl: isImageKitUrl(rawThumbnail) ? sanitizeText(rawThumbnail, 1000) : '',
    };
  }

  if (sourceTypeRaw === 'imagekit' || isImageKitUrl(url)) {
    if (!isImageKitUrl(url)) return null;
    return {
      sourceType: 'imagekit',
      videoUrl: url,
      embedUrl: '',
      thumbnailUrl: isImageKitUrl(rawThumbnail)
        ? sanitizeText(rawThumbnail, 1000)
        : buildImageKitVideoThumbnailUrl(url),
    };
  }

  if (isSafeHttpsVideoUrl(url)) {
    return {
      sourceType: 'link',
      videoUrl: url,
      embedUrl: '',
      thumbnailUrl: isImageKitUrl(rawThumbnail) ? sanitizeText(rawThumbnail, 1000) : '',
    };
  }

  return null;
}

export function registerVideoRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
  }
): void {
  const { requireAuth, appendActivityLog, sendRouteError } = deps;

  // Public school-wide videos (for parents/homepage — NEVER returns class-restricted or private videos)
  app.get('/api/videos/public', async (_req, res) => {
    try {
      if (!isTursoConfigured()) {
        res.json({ videos: [] });
        return;
      }
      const videos = await listSchoolVideosFromTurso({ publicOnly: true, limit: 24 });
      res.json({
        videos: videos.map((v) => ({
          id: v.id,
          title: v.title,
          description: v.description,
          category: v.category,
          sourceType: v.sourceType,
          videoUrl: v.videoUrl,
          embedUrl: v.embedUrl,
          thumbnailUrl: v.thumbnailUrl,
          createdAt: v.createdAt,
        })),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/videos/public', err);
    }
  });

  // List videos for authenticated staff/teachers/admins
  app.get('/api/videos', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!isTursoConfigured()) {
        res.status(503).json({ error: 'Turso database is not configured.' });
        return;
      }
      const actor = req.authUser!;
      const scopeParam = req.query.scope === 'all' || req.query.scope === 'class' ? req.query.scope : undefined;
      const classNameParam = sanitizeText(req.query.className, 40);
      const categoryParam = sanitizeText(req.query.category, 50);
      const searchParam = sanitizeText(req.query.search, 80);

      const rawVideos = await listSchoolVideosFromTurso({
        scope: scopeParam,
        className: classNameParam || undefined,
        category: categoryParam || undefined,
        search: searchParam || undefined,
        limit: 200,
      });

      // Enforce class scope: admins see all; class-scoped users see 'all' + their allowed class(es)
      const visible = rawVideos.filter((v) => {
        if (v.scope === 'all') return true;
        return canUserAccessClass(actor, v.className);
      });

      res.json({
        videos: visible,
        imagekitConfigured: isImageKitConfigured(),
        canUploadAll: canUploadAllScopeVideos(actor),
        canManage: canManageVideos(actor),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/videos', err);
    }
  });

  // Short-lived ImageKit client-side direct upload auth signature (bypasses Vercel 4.5 MB cap)
  app.post('/api/videos/auth-upload', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageVideos(actor)) {
        res.status(403).json({ error: 'You do not have permission to upload videos.' });
        return;
      }
      const scope: VideoScope = req.body?.scope === 'class' ? 'class' : 'all';
      if (scope === 'all' && !canUploadAllScopeVideos(actor)) {
        res.status(403).json({ error: 'Only school admins can upload videos for all classes.' });
        return;
      }
      if (!isImageKitConfigured()) {
        res.status(503).json({
          error: 'ImageKit is not configured. Use YouTube/Link option or configure ImageKit secrets.',
        });
        return;
      }
      const folder = scope === 'class' ? '/svn-gurukulam/videos/classwise' : '/svn-gurukulam/videos/all';
      const auth = createImageKitClientUploadAuth(folder);
      res.json(auth);
    } catch (err) {
      sendRouteError(res, 'POST /api/videos/auth-upload', err);
    }
  });

  // Save video metadata after direct ImageKit upload OR via YouTube/HTTPS link
  app.post('/api/videos', requireAuth, async (req: AuthedReq, res) => {
    try {
      if (!isTursoConfigured()) {
        res.status(503).json({ error: 'Turso database is not configured.' });
        return;
      }
      const actor = req.authUser!;
      if (!canManageVideos(actor)) {
        res.status(403).json({ error: 'You do not have permission to upload videos.' });
        return;
      }

      const b = req.body ?? {};
      const title = sanitizeText(b.title, 140);
      if (!title || title.length < 2) {
        res.status(400).json({ error: 'Video title is required.' });
        return;
      }
      const scope: VideoScope = b.scope === 'class' ? 'class' : 'all';
      const className = scope === 'class' ? sanitizeText(b.className, 40) : '';

      if (scope === 'class' && !className) {
        res.status(400).json({ error: 'Please select a class for class-wise video.' });
        return;
      }
      if (scope === 'all' && !canUploadAllScopeVideos(actor)) {
        res.status(403).json({ error: 'Only school admins can publish videos for everyone.' });
        return;
      }
      if (scope === 'class' && !canUserAccessClass(actor, className)) {
        res.status(403).json({ error: `You do not have permission to upload videos for ${className}.` });
        return;
      }

      const media = resolveVideoMedia(b.sourceType, b.videoUrl, b.thumbnailUrl);
      if (!media) {
        res.status(400).json({
          error: 'Please provide a valid ImageKit upload, YouTube link, Google Drive video link, or HTTPS video URL.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const record: SchoolVideoRecord = {
        id: generateVideoId(),
        title,
        description: sanitizeText(b.description, 800),
        scope,
        className,
        subject: sanitizeText(b.subject, 60),
        category: normalizeCategory(b.category),
        sourceType: media.sourceType,
        videoUrl: media.videoUrl,
        embedUrl: media.embedUrl,
        thumbnailUrl: media.thumbnailUrl,
        storageFileId: sanitizeText(b.storageFileId, 80) || undefined,
        fileSize: Math.max(0, Math.round(Number(b.fileSize) || 0)) || undefined,
        mimeType: sanitizeText(b.mimeType, 80) || undefined,
        isPublic: scope === 'all' ? Boolean(b.isPublic) : false,
        uploadedBy: actor.name,
        uploadedById: actor.id,
        uploadedByRole: actor.role,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const saved = await createSchoolVideoInTurso(record);
      await appendActivityLog(
        actor.name,
        'Uploaded Video',
        'Videos',
        `${saved.title} (${saved.scope === 'all' ? 'All / Everyone' : saved.className})`
      ).catch(() => {});

      res.status(201).json({ video: saved });
    } catch (err) {
      sendRouteError(res, 'POST /api/videos', err);
    }
  });

  // Update video metadata (title, description, scope, class, subject, category, public flag)
  app.put('/api/videos/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeText(req.params.id, 60);
      if (!/^vid_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
        res.status(400).json({ error: 'Invalid video ID.' });
        return;
      }
      const existing = await getSchoolVideoByIdFromTurso(id);
      if (!existing) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const isOwner = Boolean(actor.id && existing.uploadedById && actor.id === existing.uploadedById);
      if (!isSuper(actor) && !isOwner && !hasPerm(actor, 'manage_school')) {
        res.status(403).json({ error: 'You do not have permission to edit this video.' });
        return;
      }

      const b = req.body ?? {};
      const nextScope: VideoScope =
        b.scope === 'class' || b.scope === 'all' ? b.scope : existing.scope;
      const nextClassName =
        nextScope === 'class' ? sanitizeText(b.className ?? existing.className, 40) : '';

      if (nextScope === 'class' && !nextClassName) {
        res.status(400).json({ error: 'Please select a class for class-wise video.' });
        return;
      }
      if (nextScope === 'all' && !canUploadAllScopeVideos(actor)) {
        res.status(403).json({ error: 'Only school admins can publish videos for everyone.' });
        return;
      }

      const nextTitle = b.title !== undefined ? sanitizeText(b.title, 140) : existing.title;
      if (!nextTitle || nextTitle.length < 2) {
        res.status(400).json({ error: 'Video title is required.' });
        return;
      }

      const updated = await updateSchoolVideoInTurso(id, {
        title: nextTitle,
        description:
          b.description !== undefined ? sanitizeText(b.description, 800) : existing.description,
        scope: nextScope,
        className: nextClassName,
        subject: b.subject !== undefined ? sanitizeText(b.subject, 60) : existing.subject,
        category: b.category !== undefined ? normalizeCategory(b.category) : existing.category,
        isPublic: nextScope === 'all' && b.isPublic !== undefined ? Boolean(b.isPublic) : nextScope === 'all' ? existing.isPublic : false,
        updatedAt: new Date().toISOString(),
      });

      await appendActivityLog(
        actor.name,
        'Updated Video',
        'Videos',
        `${updated?.title || nextTitle} (${nextScope === 'all' ? 'All' : nextClassName})`
      ).catch(() => {});

      res.json({ video: updated });
    } catch (err) {
      sendRouteError(res, 'PUT /api/videos/:id', err);
    }
  });

  // Delete video (soft-delete in Turso + best-effort ImageKit file cleanup)
  app.delete('/api/videos/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeText(req.params.id, 60);
      if (!/^vid_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
        res.status(400).json({ error: 'Invalid video ID.' });
        return;
      }
      const existing = await getSchoolVideoByIdFromTurso(id);
      if (!existing) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const isOwner = Boolean(actor.id && existing.uploadedById && actor.id === existing.uploadedById);
      if (!isSuper(actor) && !isOwner && !hasPerm(actor, 'delete') && !hasPerm(actor, 'manage_school')) {
        res.status(403).json({ error: 'You do not have permission to delete this video.' });
        return;
      }
      const removed = await softDeleteSchoolVideoInTurso(id);
      if (removed?.storageFileId) {
        void deleteImageKitFileBestEffort(removed.storageFileId);
      }
      await appendActivityLog(
        actor.name,
        'Deleted Video',
        'Videos',
        `${existing.title} (${existing.scope === 'all' ? 'All' : existing.className})`
      ).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/videos/:id', err);
    }
  });
}

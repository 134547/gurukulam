import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import type { PermissionKey } from '../types/erp.ts';
import {
  isImageKitConfigured,
  isImageKitUrl,
  uploadImageToImageKitWithMetadata,
} from '../db/imagekitMedia.ts';
import { isTursoConfigured } from '../db/tursoMedia.ts';
import {
  createGalleryAlbum,
  createWebsitePost,
  createWhatsAppGroup,
  deleteGalleryAlbum,
  deleteWebsitePost,
  deleteWhatsAppGroup,
  getPostShareQueue,
  getPublicPostBySlug,
  getPublicWebsiteFeed,
  getWebsiteBlob,
  getWebsiteHubOverview,
  getWebsitePostById,
  isBlobAttachedToPublishedContent,
  listAllShareHistory,
  listGalleryAlbums,
  listWebsitePosts,
  listWhatsAppGroups,
  saveWebsiteBlob,
  syncPostGroupSelectionsAndQueue,
  updateGalleryAlbum,
  updateShareHistoryStatus,
  updateWebsitePost,
  updateWhatsAppGroup,
} from '../db/tursoWebsiteHub.ts';
import {
  POST_CATEGORIES,
  WHATSAPP_GROUP_CATEGORIES,
  type PostCategory,
  type PostStatus,
  type WhatsAppGroupCategory,
  type WhatsAppShareStatus,
  type WhatsAppDispatchGroupResult,
} from '../types/websiteHub.ts';
import {
  dispatchMessageToWhatsAppGroup,
  getWhatsAppGatewayPublicStatus,
  isValidWhatsAppGroupJid,
} from './whatsappGroupService.ts';

interface AuthedReq extends Request {
  authUser?: AuthUser;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 8 * 1024 * 1024;

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_SERVE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
const VALID_POST_CATS = new Set<string>(POST_CATEGORIES);
const VALID_GROUP_CATS = new Set<string>(WHATSAPP_GROUP_CATEGORIES);
const VALID_STATUSES = new Set<PostStatus>(['Draft', 'Published', 'Unpublished']);
const VALID_SHARE_STATUSES = new Set<WhatsAppShareStatus>(['Pending', 'Shared', 'Failed']);

function isSuper(user: AuthUser): boolean {
  return user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
}

function hasPerm(user: AuthUser, perm: PermissionKey): boolean {
  if (isSuper(user)) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

function canManagePosts(user: AuthUser): boolean {
  return (
    isSuper(user) ||
    user.role === 'class_admin' ||
    hasPerm(user, 'manage_school') ||
    hasPerm(user, 'manage_settings') ||
    hasPerm(user, 'add') ||
    hasPerm(user, 'edit')
  );
}

function canManageWhatsAppGroups(user: AuthUser): boolean {
  return isSuper(user) || hasPerm(user, 'manage_school') || hasPerm(user, 'manage_settings');
}

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeFileName(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? fallback)
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function isValidWhatsAppInviteLink(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'chat.whatsapp.com' &&
      parsed.pathname.length > 5 &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

function isAllowedAttachmentUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (/^\/api\/website\/files\/[a-zA-Z0-9_-]{4,80}$/.test(s)) return true;
  return isImageKitUrl(s);
}

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function verifyMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/gif') {
    const head = buf.subarray(0, 4).toString('ascii');
    return head === 'GIF8';
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function buildPublicBaseUrl(req: Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = protoHeader === 'https' ? 'https' : req.protocol || 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  // Safe host sanity check
  const safeHost = /^[a-zA-Z0-9.:-]+$/.test(host) ? host : 'localhost:3000';
  return `${proto}://${safeHost}`;
}

function sanitizeIncomingAttachments(raw: unknown): Array<{
  kind: 'image' | 'pdf';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  caption?: string;
  storageProvider?: 'imagekit' | 'turso';
}> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{
    kind: 'image' | 'pdf';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    url: string;
    caption?: string;
    storageProvider?: 'imagekit' | 'turso';
  }> = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isAllowedAttachmentUrl(obj.url)) continue;
    const kind = obj.kind === 'pdf' ? 'pdf' : 'image';
    const rawMime = sanitizeText(obj.mimeType, 60).toLowerCase();
    const mimeType = ALLOWED_SERVE_MIMES.has(rawMime)
      ? rawMime
      : kind === 'pdf'
      ? 'application/pdf'
      : 'image/jpeg';
    out.push({
      kind,
      fileName: sanitizeFileName(obj.fileName, kind === 'pdf' ? 'document.pdf' : 'photo.jpg'),
      mimeType,
      sizeBytes: Math.max(0, Math.min(MAX_PDF_BYTES, Math.round(Number(obj.sizeBytes) || 0))),
      url: String(obj.url).trim(),
      caption: sanitizeText(obj.caption, 200) || undefined,
      storageProvider: obj.storageProvider === 'imagekit' ? 'imagekit' : 'turso',
    });
  }
  return out;
}

export function registerWebsiteHubRoutes(
  app: Express,
  deps: {
    requireAuth: (req: Request, res: Response, next: NextFunction) => void;
    appendActivityLog: (actor: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
    isRequestAuthenticated?: (req: Request) => boolean;
    getSchoolName?: () => Promise<string>;
  }
): void {
  const { requireAuth, appendActivityLog, sendRouteError } = deps;

  const getSchoolTitle = async () => {
    try {
      return (await deps.getSchoolName?.()) || 'SVN Gurukulam';
    } catch {
      return 'SVN Gurukulam';
    }
  };

  // ---------- PUBLIC ENDPOINTS (NO WhatsApp links, NO drafts, NO group IDs) ----------

  app.get('/api/public/website/feed', async (_req, res) => {
    try {
      if (!isTursoConfigured()) {
        res.json({
          notices: [],
          homework: [],
          exams: [],
          holidays: [],
          announcements: [],
          gallery: [],
          totalPublished: 0,
        });
        return;
      }
      const feed = await getPublicWebsiteFeed();
      res.json(feed);
    } catch (err) {
      sendRouteError(res, 'GET /api/public/website/feed', err);
    }
  });

  app.get('/api/public/website/posts/:slug', async (req, res) => {
    try {
      const slug = sanitizeText(req.params.slug, 100);
      if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug)) {
        res.status(400).json({ error: 'Invalid post link.' });
        return;
      }
      const post = await getPublicPostBySlug(slug);
      if (!post) {
        res.status(404).json({ error: 'Post not found or unpublished.' });
        return;
      }
      res.json({ post });
    } catch (err) {
      sendRouteError(res, 'GET /api/public/website/posts/:slug', err);
    }
  });

  app.get('/api/public/website/gallery/:slug', async (req, res) => {
    try {
      const slug = sanitizeText(req.params.slug, 100);
      if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug)) {
        res.status(400).json({ error: 'Invalid gallery link.' });
        return;
      }
      const albums = await listGalleryAlbums(true);
      const album = albums.find((a) => a.slug === slug);
      if (!album) {
        res.status(404).json({ error: 'Album not found or unpublished.' });
        return;
      }
      res.json({ album });
    } catch (err) {
      sendRouteError(res, 'GET /api/public/website/gallery/:slug', err);
    }
  });

  // Safe file streamer for PDFs & fallback images attached to published posts (or authenticated admins)
  app.get('/api/website/files/:id', async (req, res) => {
    try {
      const id = sanitizeText(req.params.id, 80);
      if (!/^[a-zA-Z0-9_-]{4,80}$/.test(id)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }
      const authed = deps.isRequestAuthenticated ? deps.isRequestAuthenticated(req) : false;
      if (!authed) {
        const isPublic = await isBlobAttachedToPublishedContent(id);
        if (!isPublic) {
          res.status(404).json({ error: 'File not found.' });
          return;
        }
      }
      const blob = await getWebsiteBlob(id);
      if (!blob) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      const safeMime = ALLOWED_SERVE_MIMES.has(blob.mimeType)
        ? blob.mimeType
        : 'application/octet-stream';
      const safeName = sanitizeFileName(blob.fileName, 'attachment');
      const buf = Buffer.from(blob.dataBase64, 'base64');
      res.setHeader('Content-Type', safeMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      res.send(buf);
    } catch (err) {
      sendRouteError(res, 'GET /api/website/files/:id', err);
    }
  });

  // ---------- ADMIN OVERVIEW ----------

  app.get('/api/website/overview', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const overview = await getWebsiteHubOverview();
      res.json({ overview });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/overview', err);
    }
  });

  // ---------- ADMIN FILE UPLOAD (Images -> ImageKit or Turso; PDFs -> Turso) ----------

  app.post('/api/website/uploads', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'You do not have permission to upload files.' });
        return;
      }
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
      const rawName = sanitizeFileName(req.body?.fileName, 'attachment');
      const match = dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Invalid file format. Upload JPG, PNG, WebP, GIF, or PDF.' });
        return;
      }
      let mime = match[1].toLowerCase();
      if (mime === 'image/jpg') mime = 'image/jpeg';
      const isImage = ALLOWED_IMAGE_MIMES.has(mime);
      const isPdf = mime === 'application/pdf';
      if (!isImage && !isPdf) {
        res.status(400).json({ error: 'Only JPG, PNG, WebP, GIF images and PDF documents are allowed.' });
        return;
      }

      const cleanB64 = match[2].replace(/\s+/g, '');
      const buf = Buffer.from(cleanB64, 'base64');
      const maxSize = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
      if (buf.length <= 0 || buf.length > maxSize) {
        res.status(400).json({
          error: isPdf
            ? 'PDF must be smaller than 8 MB.'
            : 'Image must be smaller than 5 MB.',
        });
        return;
      }
      if (!verifyMagicBytes(buf, mime)) {
        res.status(400).json({ error: 'File content does not match its declared type.' });
        return;
      }

      if (isImage && isImageKitConfigured()) {
        try {
          const uploaded = await uploadImageToImageKitWithMetadata(dataUrl, {
            category: 'site_asset',
            fileName: rawName,
          });
          res.status(201).json({
            file: {
              kind: 'image',
              fileName: rawName,
              mimeType: mime,
              sizeBytes: uploaded.fileSize || buf.length,
              url: uploaded.url,
              storageProvider: 'imagekit',
            },
          });
          return;
        } catch {
          // Graceful fallback to Turso blob storage if ImageKit upload fails transiently
        }
      }

      const blobId = await saveWebsiteBlob({
        fileName: rawName,
        mimeType: mime,
        sizeBytes: buf.length,
        base64: cleanB64,
      });
      res.status(201).json({
        file: {
          kind: isPdf ? 'pdf' : 'image',
          fileName: rawName,
          mimeType: mime,
          sizeBytes: buf.length,
          url: `/api/website/files/${blobId}`,
          storageProvider: 'turso',
        },
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/uploads', err);
    }
  });

  // ---------- WHATSAPP GROUPS (PRIVATE ADMIN ONLY!) ----------

  app.get('/api/website/whatsapp-groups', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManageWhatsAppGroups(user) && !canManagePosts(user)) {
        res.status(403).json({ error: 'Admin permission required to view WhatsApp groups.' });
        return;
      }
      const groups = await listWhatsAppGroups();
      // Only full admins see raw invite links; standard teachers see group names/categories only for manual selection
      const showLinks = canManageWhatsAppGroups(user);
      const safeGroups = showLinks
        ? groups
        : groups.map((g) => ({ ...g, inviteLink: '' }));
      res.json({ groups: safeGroups, canManageGroups: showLinks });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/whatsapp-groups', err);
    }
  });

  app.post('/api/website/whatsapp-groups', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManageWhatsAppGroups(user)) {
        res.status(403).json({ error: 'Only authorized administrators can add WhatsApp groups.' });
        return;
      }
      const name = sanitizeText(req.body?.name, 120);
      const rawCat = sanitizeText(req.body?.category, 60);
      const category = (VALID_GROUP_CATS.has(rawCat) ? rawCat : 'Other Groups') as WhatsAppGroupCategory;
      const subLabel = sanitizeText(req.body?.subLabel, 60);
      const inviteLink = sanitizeText(req.body?.inviteLink, 300);
      const groupJid = sanitizeText(req.body?.groupJid, 60);
      const isActive = req.body?.isActive !== false;
      const sortOrder = Number(req.body?.sortOrder ?? 100);

      if (!name) {
        res.status(400).json({ error: 'Group name is required.' });
        return;
      }
      if (!inviteLink || !isValidWhatsAppInviteLink(inviteLink)) {
        res.status(400).json({
          error: 'Please enter a valid WhatsApp invite link starting with https://chat.whatsapp.com/',
        });
        return;
      }
      if (groupJid && !isValidWhatsAppGroupJid(groupJid)) {
        res.status(400).json({
          error: 'Invalid WhatsApp Group ID format (expected digits@g.us, e.g. 120363012345678@g.us).',
        });
        return;
      }
      const group = await createWhatsAppGroup({
        name,
        category,
        subLabel,
        inviteLink,
        groupJid,
        isActive,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 100,
      });
      await appendActivityLog(user.name, 'Added WhatsApp Group', 'Website Hub', `${name} (${category})`);
      res.status(201).json({ group });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/whatsapp-groups', err);
    }
  });

  app.patch('/api/website/whatsapp-groups/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManageWhatsAppGroups(user)) {
        res.status(403).json({ error: 'Only authorized administrators can edit WhatsApp groups.' });
        return;
      }
      const id = sanitizeText(req.params.id, 80);
      const patch: Parameters<typeof updateWhatsAppGroup>[1] = {};
      if (req.body?.name !== undefined) {
        const name = sanitizeText(req.body.name, 120);
        if (!name) {
          res.status(400).json({ error: 'Group name cannot be empty.' });
          return;
        }
        patch.name = name;
      }
      if (req.body?.category !== undefined) {
        const rawCat = sanitizeText(req.body.category, 60);
        if (VALID_GROUP_CATS.has(rawCat)) patch.category = rawCat as WhatsAppGroupCategory;
      }
      if (req.body?.subLabel !== undefined) patch.subLabel = sanitizeText(req.body.subLabel, 60);
      if (req.body?.inviteLink !== undefined) {
        const link = sanitizeText(req.body.inviteLink, 300);
        if (!isValidWhatsAppInviteLink(link)) {
          res.status(400).json({
            error: 'Invite link must start with https://chat.whatsapp.com/',
          });
          return;
        }
        patch.inviteLink = link;
      }
      if (req.body?.groupJid !== undefined) {
        const jid = sanitizeText(req.body.groupJid, 60);
        if (jid && !isValidWhatsAppGroupJid(jid)) {
          res.status(400).json({
            error: 'Invalid WhatsApp Group ID format (expected digits@g.us).',
          });
          return;
        }
        patch.groupJid = jid;
      }
      if (req.body?.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
      if (req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) {
        patch.sortOrder = Number(req.body.sortOrder);
      }

      const group = await updateWhatsAppGroup(id, patch);
      if (!group) {
        res.status(404).json({ error: 'WhatsApp group not found.' });
        return;
      }
      await appendActivityLog(user.name, 'Updated WhatsApp Group', 'Website Hub', group.name);
      res.json({ group });
    } catch (err) {
      sendRouteError(res, 'PATCH /api/website/whatsapp-groups/:id', err);
    }
  });

  app.delete('/api/website/whatsapp-groups/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManageWhatsAppGroups(user)) {
        res.status(403).json({ error: 'Only authorized administrators can delete WhatsApp groups.' });
        return;
      }
      const ok = await deleteWhatsAppGroup(sanitizeText(req.params.id, 80));
      if (!ok) {
        res.status(404).json({ error: 'WhatsApp group not found.' });
        return;
      }
      await appendActivityLog(user.name, 'Deleted WhatsApp Group', 'Website Hub', req.params.id);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/website/whatsapp-groups/:id', err);
    }
  });

  // ---------- POSTS (Notices, Homework, Exam Updates, Holidays) ----------

  app.get('/api/website/posts', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const posts = await listWebsitePosts({
        category: sanitizeText(req.query.category, 60) || 'ALL',
        status: sanitizeText(req.query.status, 30) || 'ALL',
        className: sanitizeText(req.query.className, 40) || 'ALL',
        search: sanitizeText(req.query.search, 120),
        includeGroups: true,
      });
      res.json({ posts });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/posts', err);
    }
  });

  app.post('/api/website/posts', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'You do not have permission to create posts.' });
        return;
      }
      const rawCat = sanitizeText(req.body?.category, 60);
      const category = (VALID_POST_CATS.has(rawCat) ? rawCat : 'General Notice') as PostCategory;
      const title = sanitizeText(req.body?.title, 180);
      const description = sanitizeText(req.body?.description, 8000);
      const className = sanitizeText(req.body?.className, 50);
      const subject = sanitizeText(req.body?.subject, 80);
      const eventDate = isValidIsoDate(String(req.body?.eventDate || ''))
        ? String(req.body.eventDate)
        : '';
      const publishDate = isValidIsoDate(String(req.body?.publishDate || ''))
        ? String(req.body.publishDate)
        : todayIso();
      const rawStatus = sanitizeText(req.body?.status, 30) as PostStatus;
      const status: PostStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'Published';
      const attachments = sanitizeIncomingAttachments(req.body?.attachments);
      // Strictly manual group selection — never auto-select any group based on class!
      const selectedGroupIds: string[] = Array.isArray(req.body?.selectedGroupIds)
        ? Array.from(
            new Set(
              req.body.selectedGroupIds
                .map((g: unknown) => sanitizeText(g, 80))
                .filter(Boolean)
                .slice(0, 100)
            )
          )
        : [];

      if (!title) {
        res.status(400).json({ error: 'Post title is required.' });
        return;
      }

      const schoolName = await getSchoolTitle();
      const baseUrl = buildPublicBaseUrl(req);
      const post = await createWebsitePost({
        category,
        title,
        description,
        className,
        subject,
        eventDate,
        publishDate,
        status,
        attachments,
        selectedGroupIds,
        authorId: user.id,
        authorName: user.name,
        schoolName,
        buildPostUrl: (slug) => `${baseUrl}/post/${encodeURIComponent(slug)}`,
      });
      let shareQueue =
        selectedGroupIds.length > 0 ? await getPostShareQueue(post.id) : [];
      const postUrl = `${baseUrl}/post/${encodeURIComponent(post.slug)}`;
      const dispatchResults: WhatsAppDispatchGroupResult[] = [];

      // Attempt real server-side WhatsApp Group dispatch if requested & published
      if (req.body?.autoSendWhatsApp === true && status === 'Published' && shareQueue.length > 0) {
        for (const item of shareQueue) {
          const outcome = await dispatchMessageToWhatsAppGroup({
            groupName: item.groupName,
            groupCategory: item.groupCategory,
            groupInviteLink: item.groupInviteLink,
            groupJid: item.groupJid,
            message: item.sharedMessage,
            postTitle: post.title,
            postCategory: post.category,
            postUrl,
            attachments: post.attachments,
          });
          await updateShareHistoryStatus({
            id: item.id,
            status: outcome.status,
            note: outcome.detail,
            updatedBy: user.name,
          });
          dispatchResults.push({
            shareId: item.id,
            groupId: item.groupId,
            groupName: item.groupName,
            status: outcome.status,
            detail: outcome.detail,
          });
        }
        shareQueue = await getPostShareQueue(post.id);
      }

      const showLinks = canManageWhatsAppGroups(user);
      const sentCount = dispatchResults.filter((d) => d.status === 'Shared').length;
      await appendActivityLog(
        user.name,
        `Created ${category}`,
        'Website Hub',
        `${title} (${status})${selectedGroupIds.length ? ` · ${selectedGroupIds.length} WA group(s) queued${sentCount ? `, ${sentCount} auto-sent` : ''}` : ''}`
      );
      res.status(201).json({
        post,
        postUrl,
        shareQueue: showLinks
          ? shareQueue
          : shareQueue.map((q) => ({ ...q, groupInviteLink: undefined, groupJid: undefined })),
        dispatchResults,
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/posts', err);
    }
  });

  app.patch('/api/website/posts/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'You do not have permission to edit posts.' });
        return;
      }
      const id = sanitizeText(req.params.id, 80);
      const patch: Parameters<typeof updateWebsitePost>[1] = {};
      if (req.body?.category !== undefined) {
        const rawCat = sanitizeText(req.body.category, 60);
        if (VALID_POST_CATS.has(rawCat)) patch.category = rawCat as PostCategory;
      }
      if (req.body?.title !== undefined) {
        const title = sanitizeText(req.body.title, 180);
        if (!title) {
          res.status(400).json({ error: 'Post title cannot be empty.' });
          return;
        }
        patch.title = title;
      }
      if (req.body?.description !== undefined) patch.description = sanitizeText(req.body.description, 8000);
      if (req.body?.className !== undefined) patch.className = sanitizeText(req.body.className, 50);
      if (req.body?.subject !== undefined) patch.subject = sanitizeText(req.body.subject, 80);
      if (req.body?.eventDate !== undefined) {
        patch.eventDate = isValidIsoDate(String(req.body.eventDate || ''))
          ? String(req.body.eventDate)
          : '';
      }
      if (req.body?.publishDate !== undefined && isValidIsoDate(String(req.body.publishDate || ''))) {
        patch.publishDate = String(req.body.publishDate);
      }
      if (req.body?.status !== undefined) {
        const st = sanitizeText(req.body.status, 30) as PostStatus;
        if (VALID_STATUSES.has(st)) patch.status = st;
      }
      if (Array.isArray(req.body?.attachments)) {
        patch.attachments = sanitizeIncomingAttachments(req.body.attachments);
      }
      if (Array.isArray(req.body?.selectedGroupIds)) {
        patch.selectedGroupIds = Array.from(
          new Set(
            req.body.selectedGroupIds
              .map((g: unknown) => sanitizeText(g, 80))
              .filter(Boolean)
              .slice(0, 100)
          )
        );
      }

      const schoolName = await getSchoolTitle();
      const baseUrl = buildPublicBaseUrl(req);
      const post = await updateWebsitePost(id, patch, {
        updatedBy: user.name,
        schoolName,
        buildPostUrl: (slug) => `${baseUrl}/post/${encodeURIComponent(slug)}`,
      });
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      await appendActivityLog(user.name, 'Updated Website Post', 'Website Hub', `${post.title} (${post.status})`);
      res.json({
        post,
        postUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
      });
    } catch (err) {
      sendRouteError(res, 'PATCH /api/website/posts/:id', err);
    }
  });

  app.delete('/api/website/posts/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'You do not have permission to delete posts.' });
        return;
      }
      const id = sanitizeText(req.params.id, 80);
      const existing = await getWebsitePostById(id);
      if (!existing) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      await deleteWebsitePost(id);
      await appendActivityLog(user.name, 'Deleted Website Post', 'Website Hub', existing.title);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/website/posts/:id', err);
    }
  });

  // ---------- SHARE QUEUE & SHARE HISTORY ----------

  app.get('/api/website/posts/:id/share-queue', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const post = await getWebsitePostById(sanitizeText(req.params.id, 80));
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      const queue = await getPostShareQueue(post.id);
      const showLinks = canManageWhatsAppGroups(user);
      const baseUrl = buildPublicBaseUrl(req);
      res.json({
        post,
        postUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
        queue: showLinks ? queue : queue.map((q) => ({ ...q, groupInviteLink: undefined })),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/posts/:id/share-queue', err);
    }
  });

  app.post('/api/website/posts/:id/share-queue/sync', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const post = await getWebsitePostById(sanitizeText(req.params.id, 80));
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      const groupIds: string[] = Array.isArray(req.body?.groupIds)
        ? Array.from(
            new Set(req.body.groupIds.map((g: unknown) => sanitizeText(g, 80)).filter(Boolean))
          )
        : [];
      const baseUrl = buildPublicBaseUrl(req);
      const schoolName = await getSchoolTitle();
      const queue = await syncPostGroupSelectionsAndQueue({
        postId: post.id,
        groupIds,
        schoolName,
        postUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
        updatedBy: user.name,
      });
      const showLinks = canManageWhatsAppGroups(user);
      res.json({
        queue: showLinks ? queue : queue.map((q) => ({ ...q, groupInviteLink: undefined })),
        postUrl: `${baseUrl}/post/${encodeURIComponent(post.slug)}`,
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/posts/:id/share-queue/sync', err);
    }
  });

  app.get('/api/website/whatsapp-gateway/status', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const groups = await listWhatsAppGroups();
      const active = groups.filter((g) => g.isActive);
      const mappedGroupsCount = active.filter((g) => Boolean(g.groupJid && g.groupJid.trim())).length;
      const status = getWhatsAppGatewayPublicStatus({
        mappedGroupsCount,
        totalActiveGroups: active.length,
      });
      res.json({ status });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/whatsapp-gateway/status', err);
    }
  });

  app.post('/api/website/posts/:id/send-whatsapp-groups', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const post = await getWebsitePostById(sanitizeText(req.params.id, 80));
      if (!post) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      const baseUrl = buildPublicBaseUrl(req);
      const postUrl = `${baseUrl}/post/${encodeURIComponent(post.slug)}`;
      const schoolName = await getSchoolTitle();

      const onlyShareId = sanitizeText(req.body?.shareId, 80);
      const overrideGroupIds: string[] | null = Array.isArray(req.body?.groupIds)
        ? Array.from(
            new Set(req.body.groupIds.map((g: unknown) => sanitizeText(g, 80)).filter(Boolean))
          )
        : null;

      let queue = overrideGroupIds
        ? await syncPostGroupSelectionsAndQueue({
            postId: post.id,
            groupIds: overrideGroupIds,
            schoolName,
            postUrl,
            updatedBy: user.name,
          })
        : await getPostShareQueue(post.id);

      const targets = onlyShareId ? queue.filter((q) => q.id === onlyShareId) : queue;
      if (targets.length === 0) {
        res.status(400).json({ error: 'No WhatsApp groups selected for this post.' });
        return;
      }

      const dispatchResults: WhatsAppDispatchGroupResult[] = [];
      for (const item of targets) {
        const outcome = await dispatchMessageToWhatsAppGroup({
          groupName: item.groupName,
          groupCategory: item.groupCategory,
          groupInviteLink: item.groupInviteLink,
          groupJid: item.groupJid,
          message: item.sharedMessage,
          postTitle: post.title,
          postCategory: post.category,
          postUrl,
          attachments: post.attachments,
        });
        await updateShareHistoryStatus({
          id: item.id,
          status: outcome.status,
          note: outcome.detail,
          updatedBy: user.name,
        });
        dispatchResults.push({
          shareId: item.id,
          groupId: item.groupId,
          groupName: item.groupName,
          status: outcome.status,
          detail: outcome.detail,
        });
      }

      queue = await getPostShareQueue(post.id);
      const showLinks = canManageWhatsAppGroups(user);
      const sentCount = dispatchResults.filter((r) => r.status === 'Shared').length;
      const failedCount = dispatchResults.filter((r) => r.status === 'Failed').length;
      const pendingCount = dispatchResults.filter((r) => r.status === 'Pending').length;
      await appendActivityLog(
        user.name,
        'Dispatched Post to WhatsApp Groups',
        'Website Hub',
        `${post.title} · Shared: ${sentCount}, Failed: ${failedCount}, Pending: ${pendingCount}`
      );
      res.json({
        results: dispatchResults,
        summary: { sentCount, failedCount, pendingCount },
        queue: showLinks
          ? queue
          : queue.map((q) => ({ ...q, groupInviteLink: undefined, groupJid: undefined })),
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/posts/:id/send-whatsapp-groups', err);
    }
  });

  app.get('/api/website/share-history', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const history = await listAllShareHistory(200);
      const showLinks = canManageWhatsAppGroups(user);
      res.json({
        history: showLinks ? history : history.map((h) => ({ ...h, groupInviteLink: undefined })),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/share-history', err);
    }
  });

  app.patch('/api/website/share-history/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const status = sanitizeText(req.body?.status, 20) as WhatsAppShareStatus;
      if (!VALID_SHARE_STATUSES.has(status)) {
        res.status(400).json({ error: 'Status must be Pending, Shared, or Failed.' });
        return;
      }
      const ok = await updateShareHistoryStatus({
        id: sanitizeText(req.params.id, 80),
        status,
        note: sanitizeText(req.body?.note, 200),
        updatedBy: user.name,
      });
      if (!ok) {
        res.status(404).json({ error: 'Share record not found.' });
        return;
      }
      res.json({ ok: true, status });
    } catch (err) {
      sendRouteError(res, 'PATCH /api/website/share-history/:id', err);
    }
  });

  // ---------- PHOTO GALLERY ----------

  app.get('/api/website/gallery', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const albums = await listGalleryAlbums(false);
      res.json({ albums });
    } catch (err) {
      sendRouteError(res, 'GET /api/website/gallery', err);
    }
  });

  app.post('/api/website/gallery', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const title = sanitizeText(req.body?.title, 150);
      if (!title) {
        res.status(400).json({ error: 'Album title is required.' });
        return;
      }
      const photos = sanitizeIncomingAttachments(req.body?.photos).filter((a) => a.kind === 'image');
      if (photos.length === 0) {
        res.status(400).json({ error: 'Please upload at least one photo to create an album.' });
        return;
      }
      const album = await createGalleryAlbum({
        title,
        description: sanitizeText(req.body?.description, 2000),
        eventDate: isValidIsoDate(String(req.body?.eventDate || ''))
          ? String(req.body.eventDate)
          : todayIso(),
        status: req.body?.status === 'Draft' ? 'Draft' : 'Published',
        photos,
        createdBy: user.name,
      });
      await appendActivityLog(
        user.name,
        'Created Gallery Album',
        'Website Hub',
        `${title} (${photos.length} photos)`
      );
      res.status(201).json({ album });
    } catch (err) {
      sendRouteError(res, 'POST /api/website/gallery', err);
    }
  });

  app.patch('/api/website/gallery/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const patch: Parameters<typeof updateGalleryAlbum>[1] = {};
      if (req.body?.title !== undefined) {
        const title = sanitizeText(req.body.title, 150);
        if (!title) {
          res.status(400).json({ error: 'Album title cannot be empty.' });
          return;
        }
        patch.title = title;
      }
      if (req.body?.description !== undefined) patch.description = sanitizeText(req.body.description, 2000);
      if (req.body?.eventDate !== undefined && isValidIsoDate(String(req.body.eventDate || ''))) {
        patch.eventDate = String(req.body.eventDate);
      }
      if (req.body?.status === 'Draft' || req.body?.status === 'Published') {
        patch.status = req.body.status;
      }
      if (Array.isArray(req.body?.photos)) {
        patch.photos = sanitizeIncomingAttachments(req.body.photos).filter((a) => a.kind === 'image');
      }
      const album = await updateGalleryAlbum(sanitizeText(req.params.id, 80), patch);
      if (!album) {
        res.status(404).json({ error: 'Album not found.' });
        return;
      }
      res.json({ album });
    } catch (err) {
      sendRouteError(res, 'PATCH /api/website/gallery/:id', err);
    }
  });

  app.delete('/api/website/gallery/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const user = req.authUser!;
      if (!canManagePosts(user)) {
        res.status(403).json({ error: 'Admin access required.' });
        return;
      }
      const ok = await deleteGalleryAlbum(sanitizeText(req.params.id, 80));
      if (!ok) {
        res.status(404).json({ error: 'Album not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/website/gallery/:id', err);
    }
  });
}

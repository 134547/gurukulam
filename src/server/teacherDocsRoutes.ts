import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser, TeacherRecord } from '../types/school.ts';
import { listTeachers } from '../db/schoolRepo.ts';
import { isTursoConfigured } from '../db/tursoMedia.ts';
import {
  generateTeacherDocId,
  getTeacherDocumentMetaFromTurso,
  getTeacherDocumentWithFileFromTurso,
  insertTeacherDocumentInTurso,
  listTeacherDocumentsFromTurso,
  listTeacherQualificationsFromTurso,
  setTeacherDocumentVerifiedInTurso,
  softDeleteTeacherDocumentInTurso,
  upsertTeacherQualificationInTurso,
} from '../db/tursoTeacherDocs.ts';
import {
  ALLOWED_TEACHER_DOC_MIME_TYPES,
  TEACHER_DOCUMENT_CATEGORIES,
  type TeacherDocumentCategory,
  type TeacherDocsOverviewPayload,
  type TeacherQualificationProfile,
  type TeacherQualificationSummaryItem,
} from '../types/teacherDocs.ts';

interface AuthedReq extends Request {
  authUser?: AuthUser;
}

const VALID_CATEGORIES = new Set<string>(TEACHER_DOCUMENT_CATEGORIES);
const VALID_MIMES = new Set<string>(ALLOWED_TEACHER_DOC_MIME_TYPES);
const MAX_BASE64_LENGTH = 3_600_000; // ~2.6 MB raw file stored safely inside Turso

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeFileName(raw: unknown): string {
  const cleaned = String(raw ?? 'document')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 80);
  return cleaned || 'document';
}

function isAdminViewer(user: AuthUser): boolean {
  return (
    user.role === 'super_admin' ||
    Boolean(user.isDirectorOrPrincipal) ||
    (Array.isArray(user.permissions) && user.permissions.includes('manage_teachers'))
  );
}

function findMatchingTeacherForUser(user: AuthUser, teachers: TeacherRecord[]): TeacherRecord | null {
  const uName = String(user.name || '').trim().toLowerCase();
  const uUser = String(user.username || '').trim().toLowerCase();
  const uClass = String(user.assignedClass || '').trim().toLowerCase();

  // Exact match by name first
  const byExactName = teachers.find((t) => t.name.trim().toLowerCase() === uName);
  if (byExactName) return byExactName;

  // Match by username inside email prefix or name
  const byUsername = teachers.find((t) => {
    const emailPrefix = String(t.email || '').split('@')[0]?.toLowerCase() || '';
    const normName = t.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return (
      (emailPrefix && emailPrefix === uUser) ||
      (normName && normName === uUser.replace(/[^a-z0-9]/g, ''))
    );
  });
  if (byUsername) return byUsername;

  // Match by assigned class if unique
  if (uClass && uClass !== 'all') {
    const sameClass = teachers.filter(
      (t) => String(t.assignedClass || '').trim().toLowerCase() === uClass
    );
    if (sameClass.length === 1) return sameClass[0];
  }

  return null;
}

function countClassesList(raw: string, fallbackAssigned: string): number {
  const src = (raw || fallbackAssigned || '').trim();
  if (!src) return 0;
  return src
    .split(/[,;/|]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

function parseDocDataUrl(raw: unknown): { mimeType: string; base64: string; byteSize: number } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_BASE64_LENGTH) return null;
  const match = trimmed.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeRaw = match[1].toLowerCase();
  const normalizedMime = mimeRaw === 'image/jpg' ? 'image/jpeg' : mimeRaw;
  if (!VALID_MIMES.has(normalizedMime)) return null;
  const base64 = match[2];
  const byteSize = Math.floor((base64.length * 3) / 4);
  if (byteSize <= 0 || byteSize > 2_700_000) return null;
  return { mimeType: normalizedMime, base64, byteSize };
}

function isPgOrAbove(qual: string): boolean {
  const q = qual.toLowerCase();
  return (
    q.includes('pg') ||
    q.includes('post grad') ||
    q.includes('m.a') ||
    q.includes('m.sc') ||
    q.includes('m.com') ||
    q.includes('m.ed') ||
    q.includes('m.phil') ||
    q.includes('ph.d') ||
    q.includes('phd') ||
    q.includes('master')
  );
}

export function registerTeacherDocsRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
  }
): void {
  const { requireAuth, appendActivityLog, sendRouteError } = deps;

  // Overview: Strictly staff/teachers/admins only (students receive 401 via requireAuth!)
  app.get('/api/teacher-documents/overview', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isTursoConfigured()) {
        res.status(503).json({ error: 'Turso database is not configured for teacher documents.' });
        return;
      }

      const isAdmin = isAdminViewer(actor);
      const [teachers, qualMap, allDocs] = await Promise.all([
        listTeachers(),
        listTeacherQualificationsFromTurso(),
        listTeacherDocumentsFromTurso(),
      ]);

      const matched = findMatchingTeacherForUser(actor, teachers);
      const matchedTeacherId = matched?.id || null;

      // Non-admin teachers see only their own profile & uploaded docs
      const visibleTeachers = isAdmin
        ? teachers
        : matched
          ? [matched]
          : [];

      const visibleDocs = isAdmin
        ? allDocs
        : allDocs.filter(
            (d) =>
              (matchedTeacherId && d.teacherId === matchedTeacherId) ||
              (d.ownerUserId && d.ownerUserId === actor.id)
          );

      const summaries: TeacherQualificationSummaryItem[] = visibleTeachers.map((t) => {
        const docsForTeacher = visibleDocs.filter((d) => d.teacherId === t.id);
        const profile = qualMap[t.id] || null;
        const qualLabel = profile?.highestQualification || t.qualification || '';
        const classesRaw = profile?.classesTaught || t.assignedClass || '';
        return {
          teacherId: t.id,
          teacherName: t.name,
          designation: t.designation,
          assignedClass: t.assignedClass,
          status: t.status,
          photoDataUrl: t.photoDataUrl || '',
          email: t.email || '',
          phone: t.phone || '',
          baseQualification: qualLabel,
          baseSpecialization: profile?.specialization || t.specialization || '',
          profile,
          documentCount: docsForTeacher.length,
          verifiedCount: docsForTeacher.filter((d) => d.verified).length,
          categoriesUploaded: Array.from(new Set(docsForTeacher.map((d) => d.category))),
          classesTaughtCount: countClassesList(classesRaw, t.assignedClass),
        };
      });

      const teachersWithDocs = summaries.filter((s) => s.documentCount > 0).length;
      const pgOrAboveCount = summaries.filter((s) => isPgOrAbove(s.baseQualification)).length;

      const payload: TeacherDocsOverviewPayload = {
        isAdmin,
        matchedTeacherId,
        summaries,
        documents: visibleDocs,
        stats: {
          totalTeachers: summaries.length,
          totalDocuments: visibleDocs.length,
          verifiedDocuments: visibleDocs.filter((d) => d.verified).length,
          teachersWithDocs,
          pgOrAboveCount,
        },
      };

      res.json(payload);
    } catch (err) {
      sendRouteError(res, 'GET /api/teacher-documents/overview', err);
    }
  });

  // Update teacher qualification & classes taught profile in Turso
  app.put('/api/teacher-documents/qualification/:teacherId', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isTursoConfigured()) {
        res.status(503).json({ error: 'Turso database is not configured.' });
        return;
      }
      const teacherId = sanitizeText(req.params.teacherId, 80);
      const teachers = await listTeachers();
      const target = teachers.find((t) => t.id === teacherId);
      if (!target) {
        res.status(404).json({ error: 'Teacher profile not found.' });
        return;
      }

      const isAdmin = isAdminViewer(actor);
      const matched = findMatchingTeacherForUser(actor, teachers);
      if (!isAdmin && (!matched || matched.id !== teacherId)) {
        res.status(403).json({ error: 'You can only update your own qualification profile.' });
        return;
      }

      const b = req.body ?? {};
      const saved: TeacherQualificationProfile = await upsertTeacherQualificationInTurso({
        teacherId,
        highestQualification: sanitizeText(b.highestQualification, 120),
        degreeDetails: sanitizeText(b.degreeDetails, 240),
        pgDetails: sanitizeText(b.pgDetails, 240),
        teachingCertDetails: sanitizeText(b.teachingCertDetails, 240),
        experienceYears: sanitizeText(b.experienceYears, 40),
        classesTaught: sanitizeText(b.classesTaught, 240),
        subjectsTaught: sanitizeText(b.subjectsTaught, 240),
        specialization: sanitizeText(b.specialization, 160),
        notes: sanitizeText(b.notes, 400),
        updatedBy: actor.name,
        updatedAt: new Date().toISOString(),
      });

      await appendActivityLog(
        actor.name,
        'Updated Teacher Qualification',
        'Teacher Docs',
        `${target.name} · ${saved.highestQualification || 'Profile updated'}`
      ).catch(() => {});

      res.json({ ok: true, profile: saved });
    } catch (err) {
      sendRouteError(res, 'PUT /api/teacher-documents/qualification/:teacherId', err);
    }
  });

  // Upload teacher document/certificate directly into Turso (strictly teachers/admins only)
  app.post('/api/teacher-documents', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isTursoConfigured()) {
        res.status(503).json({ error: 'Turso database is not configured.' });
        return;
      }

      const b = req.body ?? {};
      const isAdmin = isAdminViewer(actor);
      const teachers = await listTeachers();
      const requestedTeacherId = sanitizeText(b.teacherId, 80);
      const matched = findMatchingTeacherForUser(actor, teachers);

      let targetTeacher: TeacherRecord | null = null;
      if (isAdmin && requestedTeacherId) {
        targetTeacher = teachers.find((t) => t.id === requestedTeacherId) || null;
      } else if (matched) {
        if (requestedTeacherId && requestedTeacherId !== matched.id && !isAdmin) {
          res.status(403).json({ error: 'Teachers can only upload documents to their own profile.' });
          return;
        }
        targetTeacher = matched;
      } else if (!isAdmin) {
        // Fallback: allow teacher account to save under own user ID if not yet linked to Teachers roster
        targetTeacher = null;
      }

      if (isAdmin && requestedTeacherId && !targetTeacher) {
        res.status(404).json({ error: 'Selected teacher not found.' });
        return;
      }

      const categoryRaw = sanitizeText(b.category, 80);
      const category: TeacherDocumentCategory = VALID_CATEGORIES.has(categoryRaw)
        ? (categoryRaw as TeacherDocumentCategory)
        : 'Other Certificate / Document';

      const title = sanitizeText(b.title, 140) || category;
      const parsedFile = parseDocDataUrl(b.fileDataUrl);
      if (!parsedFile) {
        res.status(400).json({
          error: 'Please upload a valid PDF, JPG, PNG, or WebP document (max 2.5 MB).',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const doc = await insertTeacherDocumentInTurso({
        id: generateTeacherDocId(),
        teacherId: targetTeacher?.id || `staff:${actor.id}`,
        teacherName: targetTeacher?.name || actor.name,
        ownerUserId: actor.id,
        category,
        title,
        institutionOrBoard: sanitizeText(b.institutionOrBoard, 160),
        passingYear: sanitizeText(b.passingYear, 12),
        gradeOrPercentage: sanitizeText(b.gradeOrPercentage, 40),
        fileName: sanitizeFileName(b.fileName),
        mimeType: parsedFile.mimeType,
        fileSize: parsedFile.byteSize,
        fileData: parsedFile.base64,
        verified: false,
        verifiedBy: '',
        verifiedAt: '',
        notes: sanitizeText(b.notes, 320),
        uploadedBy: actor.name,
        uploadedByRole: actor.designation || actor.role,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      await appendActivityLog(
        actor.name,
        'Uploaded Teacher Document',
        'Teacher Docs',
        `${doc.teacherName} · ${doc.category}: ${doc.title} (Turso)`
      ).catch(() => {});

      res.status(201).json({ document: doc });
    } catch (err) {
      sendRouteError(res, 'POST /api/teacher-documents', err);
    }
  });

  // Download / view document file from Turso (strictly owner or admin)
  app.get('/api/teacher-documents/:id/file', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeText(req.params.id, 60);
      if (!/^tdoc_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const record = await getTeacherDocumentWithFileFromTurso(id);
      if (!record || !record.fileData) {
        res.status(404).json({ error: 'Document file not found.' });
        return;
      }

      const isAdmin = isAdminViewer(actor);
      const isOwner = record.ownerUserId === actor.id;
      if (!isAdmin && !isOwner) {
        const teachers = await listTeachers();
        const matched = findMatchingTeacherForUser(actor, teachers);
        if (!matched || matched.id !== record.teacherId) {
          res.status(403).json({ error: 'You are not authorized to view this document.' });
          return;
        }
      }

      const buf = Buffer.from(record.fileData, 'base64');
      res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${sanitizeFileName(record.fileName)}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(buf);
    } catch (err) {
      sendRouteError(res, 'GET /api/teacher-documents/:id/file', err);
    }
  });

  // Admin verify / unverify certificate
  app.post('/api/teacher-documents/:id/verify', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isAdminViewer(actor)) {
        res.status(403).json({ error: 'Only Super Admin / Principal can verify teacher certificates.' });
        return;
      }
      const id = sanitizeText(req.params.id, 60);
      if (!/^tdoc_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const verified = Boolean(req.body?.verified);
      const updated = await setTeacherDocumentVerifiedInTurso(id, verified, actor.name);
      if (!updated) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      await appendActivityLog(
        actor.name,
        verified ? 'Verified Teacher Document' : 'Unverified Teacher Document',
        'Teacher Docs',
        `${updated.teacherName} · ${updated.category}`
      ).catch(() => {});
      res.json({ document: updated });
    } catch (err) {
      sendRouteError(res, 'POST /api/teacher-documents/:id/verify', err);
    }
  });

  // Delete document (owner teacher or admin)
  app.delete('/api/teacher-documents/:id', requireAuth, async (req: AuthedReq, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeText(req.params.id, 60);
      if (!/^tdoc_[a-zA-Z0-9_-]{6,40}$/.test(id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const existing = await getTeacherDocumentMetaFromTurso(id);
      if (!existing) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const isAdmin = isAdminViewer(actor);
      const isOwner = existing.ownerUserId === actor.id;
      if (!isAdmin && !isOwner) {
        const teachers = await listTeachers();
        const matched = findMatchingTeacherForUser(actor, teachers);
        if (!matched || matched.id !== existing.teacherId) {
          res.status(403).json({ error: 'You can only delete your own uploaded documents.' });
          return;
        }
      }

      await softDeleteTeacherDocumentInTurso(id);
      await appendActivityLog(
        actor.name,
        'Deleted Teacher Document',
        'Teacher Docs',
        `${existing.teacherName} · ${existing.category}: ${existing.title}`
      ).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/teacher-documents/:id', err);
    }
  });
}

import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import type { StudentChatClassmate } from '../types/studentAuth.ts';
import { getStudentById, listClasses, listStudents } from '../db/schoolRepo.ts';
import { getIdCardData } from '../db/erpRepo.ts';
import {
  appendChatMessage,
  buildDirectConversationKey,
  buildGroupConversationKey,
  deleteChatMessageById,
  getRecentDirectPeersForStudent,
  getStudentChatSettings,
  isChatEnabledForClass,
  listClassGroupMessageCounts,
  listConversationMessages,
  normalizeChatClassKey,
  updateStudentChatSettings,
} from '../db/studentChatRepo.ts';

interface AuthedStaffReq extends Request {
  authUser?: AuthUser;
}

interface StudentAuthedReq extends Request {
  studentAuth?: {
    studentId: string;
    username: string;
    jti?: string;
    exp: number;
  };
}

function sanitizeChatText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isSuperActor(user: AuthUser): boolean {
  return user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
}

function canActorAccessClass(user: AuthUser, className: string): boolean {
  if (isSuperActor(user)) return true;
  if (Array.isArray(user.permissions) && user.permissions.includes('manage_school')) return true;
  const target = normalizeChatClassKey(className);
  if (!target) return false;
  const single = normalizeChatClassKey(user.assignedClass || '');
  if (single === 'ALL' || single === target) return true;
  if (Array.isArray(user.assignedClasses)) {
    return user.assignedClasses.some((c) => {
      const norm = normalizeChatClassKey(c);
      return norm === 'ALL' || norm === target;
    });
  }
  return false;
}

export function registerStudentChatRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedStaffReq, res: Response, next: NextFunction) => void;
    requireStudentAuth: (req: StudentAuthedReq, res: Response, next: NextFunction) => Promise<void>;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
  }
): void {
  const { requireAuth, requireStudentAuth, appendActivityLog, sendRouteError } = deps;

  // ---------- STUDENT CHAT ROUTES (STRICTLY OWN CLASS + SUPER ADMIN PERMISSION GATE) ----------

  app.get('/api/student-chat/status', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const student = await getStudentById(req.studentAuth!.studentId);
      if (!student) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }
      const settings = await getStudentChatSettings();
      const enabled = isChatEnabledForClass(settings, student.className);
      res.json({
        enabled,
        className: student.className,
        message: enabled
          ? 'Class Chat enabled hai.'
          : 'Super Admin ne abhi aapki class ke liye Chat ki permission nahi di hai.',
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-chat/status', err);
    }
  });

  app.get('/api/student-chat/classmates', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const studentId = req.studentAuth!.studentId;
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }
      const settings = await getStudentChatSettings();
      if (!isChatEnabledForClass(settings, student.className)) {
        res.status(403).json({
          error: 'Class Chat is currently disabled by Super Admin.',
          chatDisabled: true,
        });
        return;
      }

      const ownClassKey = normalizeChatClassKey(student.className);
      const [allStudents, idCards, recentByPeer] = await Promise.all([
        listStudents(),
        getIdCardData().catch(() => null),
        getRecentDirectPeersForStudent(ownClassKey, studentId),
      ]);

      // Strictly ONLY students from the exact same class; expose minimal safe fields only!
      const classmates: Array<StudentChatClassmate & { lastText?: string; lastAt?: string }> = allStudents
        .filter(
          (s) =>
            s.id !== studentId &&
            s.status !== 'Inactive' &&
            normalizeChatClassKey(s.className) === ownClassKey
        )
        .map((s) => {
          const photo = idCards?.profiles?.[`student:${s.id}`]?.photoDataUrl || s.photoDataUrl || '';
          const recent = recentByPeer[s.id];
          return {
            studentId: s.id,
            name: s.name,
            className: s.className,
            section: s.section || '',
            rollNo: s.rollNo || '',
            photoDataUrl: photo,
            ...(recent ? { lastText: recent.lastText, lastAt: recent.lastAt } : {}),
          };
        })
        .sort((a, b) => {
          if (a.lastAt && b.lastAt) return b.lastAt.localeCompare(a.lastAt);
          if (a.lastAt) return -1;
          if (b.lastAt) return 1;
          return (
            a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }) ||
            a.name.localeCompare(b.name)
          );
        });

      res.json({
        className: student.className,
        totalClassCount: classmates.length + 1,
        classmates,
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-chat/classmates', err);
    }
  });

  app.get('/api/student-chat/messages', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const studentId = req.studentAuth!.studentId;
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }
      const settings = await getStudentChatSettings();
      if (!isChatEnabledForClass(settings, student.className)) {
        res.status(403).json({
          error: 'Class Chat is currently disabled by Super Admin.',
          chatDisabled: true,
        });
        return;
      }

      const ownClassKey = normalizeChatClassKey(student.className);
      const chatType = req.query.type === 'direct' ? 'direct' : 'group';

      if (chatType === 'group') {
        const messages = await listConversationMessages(buildGroupConversationKey(ownClassKey), 150);
        res.json({ type: 'group', className: student.className, messages });
        return;
      }

      const peerId = sanitizeChatText(req.query.peerId, 120);
      if (!peerId || peerId === studentId) {
        res.status(400).json({ error: 'Valid classmate ID is required for personal message.' });
        return;
      }

      const peer = await getStudentById(peerId);
      if (!peer || peer.status === 'Inactive' || normalizeChatClassKey(peer.className) !== ownClassKey) {
        res.status(403).json({
          error: 'You can only send personal messages to students in your own class.',
        });
        return;
      }

      const convKey = buildDirectConversationKey(ownClassKey, studentId, peer.id);
      const messages = await listConversationMessages(convKey, 150);
      res.json({
        type: 'direct',
        className: student.className,
        peerId: peer.id,
        messages,
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-chat/messages', err);
    }
  });

  app.post('/api/student-chat/messages', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const studentId = req.studentAuth!.studentId;
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }
      const settings = await getStudentChatSettings();
      if (!isChatEnabledForClass(settings, student.className)) {
        res.status(403).json({
          error: 'Class Chat is currently disabled by Super Admin.',
          chatDisabled: true,
        });
        return;
      }

      const chatType = req.body?.type === 'direct' ? 'direct' : 'group';
      const text = sanitizeChatText(req.body?.text, 1000);
      if (!text) {
        res.status(400).json({ error: 'Message text cannot be empty.' });
        return;
      }

      const ownClassKey = normalizeChatClassKey(student.className);
      const idCards = await getIdCardData().catch(() => null);
      const senderPhoto = idCards?.profiles?.[`student:${studentId}`]?.photoDataUrl || student.photoDataUrl || '';

      if (chatType === 'group') {
        const message = await appendChatMessage({
          className: student.className,
          classKey: ownClassKey,
          chatType: 'group',
          conversationKey: buildGroupConversationKey(ownClassKey),
          senderId: student.id,
          senderRole: 'student',
          senderName: student.name,
          senderRollNo: student.rollNo || '',
          senderPhotoUrl: senderPhoto,
          text,
        });
        res.json({ message });
        return;
      }

      const peerId = sanitizeChatText(req.body?.peerId, 120);
      if (!peerId || peerId === studentId) {
        res.status(400).json({ error: 'Valid classmate ID is required.' });
        return;
      }

      const peer = await getStudentById(peerId);
      if (!peer || peer.status === 'Inactive' || normalizeChatClassKey(peer.className) !== ownClassKey) {
        res.status(403).json({
          error: 'Personal messages are strictly allowed only within your own class.',
        });
        return;
      }

      const message = await appendChatMessage({
        className: student.className,
        classKey: ownClassKey,
        chatType: 'direct',
        conversationKey: buildDirectConversationKey(ownClassKey, studentId, peer.id),
        senderId: student.id,
        senderRole: 'student',
        senderName: student.name,
        senderRollNo: student.rollNo || '',
        senderPhotoUrl: senderPhoto,
        recipientId: peer.id,
        recipientName: peer.name,
        text,
      });
      res.json({ message });
    } catch (err) {
      sendRouteError(res, 'POST /api/student-chat/messages', err);
    }
  });

  // ---------- SUPER ADMIN CHAT PERMISSION & CLASS TEACHER OVERSIGHT ----------

  app.get('/api/student-chat/admin/settings', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can manage Class Chat permissions.' });
        return;
      }
      const [settings, schoolClasses, students, msgCounts] = await Promise.all([
        getStudentChatSettings(),
        listClasses(),
        listStudents(),
        listClassGroupMessageCounts(),
      ]);

      const classMap = new Map<string, string>();
      for (const c of schoolClasses) {
        if (c.name) classMap.set(normalizeChatClassKey(c.name), c.name);
      }
      for (const s of students) {
        if (s.className && !classMap.has(normalizeChatClassKey(s.className))) {
          classMap.set(normalizeChatClassKey(s.className), s.className);
        }
      }
      const classes = Array.from(classMap.entries())
        .map(([key, name]) => ({
          classKey: key,
          className: name,
          enabled: isChatEnabledForClass(settings, name),
          hasOverride: Object.prototype.hasOwnProperty.call(settings.classOverrides || {}, key),
          overrideValue: settings.classOverrides?.[key] ?? null,
          messageCount: msgCounts[key] || 0,
        }))
        .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));

      res.json({ settings, classes });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-chat/admin/settings', err);
    }
  });

  app.put('/api/student-chat/admin/settings', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can change Class Chat permissions.' });
        return;
      }
      const body = req.body ?? {};
      const nextGlobal =
        typeof body.globalEnabled === 'boolean' ? body.globalEnabled : undefined;
      const nextOverrides: Record<string, boolean | null> = {};
      if (body.classOverrides && typeof body.classOverrides === 'object') {
        for (const [k, v] of Object.entries(body.classOverrides as Record<string, unknown>)) {
          const cleanKey = sanitizeChatText(k, 40);
          if (!cleanKey) continue;
          if (v === null) nextOverrides[cleanKey] = null;
          else if (typeof v === 'boolean') nextOverrides[cleanKey] = v;
        }
      }

      const settings = await updateStudentChatSettings(
        {
          globalEnabled: nextGlobal,
          classOverrides: nextOverrides,
        },
        actor.name
      );

      await appendActivityLog(
        actor.name,
        'Updated Student Chat Permissions',
        'Class Chat',
        `Global: ${settings.globalEnabled ? 'ENABLED' : 'LOCKED'}${
          Object.keys(nextOverrides).length > 0
            ? `, Class overrides updated: ${Object.keys(nextOverrides).join(', ')}`
            : ''
        }`
      ).catch(() => {});

      res.json({ ok: true, settings });
    } catch (err) {
      sendRouteError(res, 'PUT /api/student-chat/admin/settings', err);
    }
  });

  app.get('/api/student-chat/admin/messages', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      const className = sanitizeChatText(req.query.className, 50);
      if (!className) {
        res.status(400).json({ error: 'Class name is required.' });
        return;
      }
      if (!canActorAccessClass(actor, className)) {
        res.status(403).json({ error: 'You can only monitor chat for your assigned class.' });
        return;
      }
      const classKey = normalizeChatClassKey(className);
      const messages = await listConversationMessages(buildGroupConversationKey(classKey), 150);
      res.json({ className, messages });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-chat/admin/messages', err);
    }
  });

  app.post('/api/student-chat/admin/group-message', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      const className = sanitizeChatText(req.body?.className, 50);
      const text = sanitizeChatText(req.body?.text, 1000);
      if (!className || !text) {
        res.status(400).json({ error: 'Class name and message text are required.' });
        return;
      }
      if (!canActorAccessClass(actor, className)) {
        res.status(403).json({ error: 'You can only post messages to your assigned class group.' });
        return;
      }
      const classKey = normalizeChatClassKey(className);
      const message = await appendChatMessage({
        className,
        classKey,
        chatType: 'group',
        conversationKey: buildGroupConversationKey(classKey),
        senderId: actor.id,
        senderRole: 'staff',
        senderName: actor.name,
        senderLabel: isSuperActor(actor) ? 'Super Admin' : 'Class Teacher',
        senderPhotoUrl: actor.photoDataUrl || '',
        text,
      });
      res.json({ message });
    } catch (err) {
      sendRouteError(res, 'POST /api/student-chat/admin/group-message', err);
    }
  });

  app.delete('/api/student-chat/admin/messages/:id', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can delete chat messages.' });
        return;
      }
      const id = sanitizeChatText(req.params.id, 100);
      if (!id) {
        res.status(400).json({ error: 'Message ID is required.' });
        return;
      }
      const { removed } = await deleteChatMessageById(id);
      if (!removed) {
        res.status(404).json({ error: 'Chat message not found.' });
        return;
      }
      await appendActivityLog(
        actor.name,
        'Deleted Chat Message',
        'Class Chat',
        `Class ${removed.className} · By ${removed.senderName}`
      ).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/student-chat/admin/messages/:id', err);
    }
  });
}

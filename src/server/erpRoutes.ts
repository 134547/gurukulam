import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser, TeacherRecord } from '../types/school.ts';
import { clampNum, normalizeClassName, sanitizeStr, todayIsoDate } from '../types/school.ts';
import type {
  ApprovalActionType,
  ApprovalMode,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
  DepartmentScope,
  HomeworkRecord,
  HostelAllocation,
  HostelAttendanceEntry,
  HostelAttendanceRecord,
  HostelComplaintRecord,
  HostelExpenseRecord,
  HostelFeePayment,
  HostelLeaveRecord,
  HostelMealRecord,
  HostelRoom,
  HostelVisitorRecord,
  PermissionKey,
  RoleCategory,
  RoleDefinition,
  TimetableSlot,
  WeekDay,
} from '../types/erp.ts';
import {
  ALL_PERMISSION_KEYS,
  hasUserPermission,
  isSuperDesignation,
  SCHOOL_WEEK_DAYS,
} from '../types/erp.ts';
import {
  appendActivityLog,
  getStudentAttendanceById,
  getStudentById,
  getTeacherAttendanceByDateAndTeacher,
  getUserByUsername,
  hashPassword,
  listStudentAttendance,
  listTeachers,
  makeSafeId,
  nowLabel,
  upsertStudentAttendance,
  upsertTeacher,
  upsertTeacherAttendanceRecord,
} from '../db/schoolRepo.ts';
import {
  createApprovalRequest,
  createAttendanceCorrection,
  deleteCustomRoleDefinition,
  deleteHomeworkRecord,
  deleteStaffAccount,
  deleteTimetableSlot,
  generateNextEmployeeId,
  getHostelData,
  getStaffById,
  getStaffByUsername,
  listApprovalRequests,
  listApprovalRules,
  listAttendanceCorrections,
  listHomeworkRecords,
  listLoginHistory,
  listRoleDefinitions,
  listStoredStaffAccounts,
  listTimetableSlots,
  mirrorHostelAllocationToSql,
  mutateHostelData,
  recordHostelFeePaymentRepo,
  saveApprovalRules,
  saveStaffAccount,
  type StoredStaffAccount,
  toPublicStaffAccount,
  updateApprovalRequest,
  updateAttendanceCorrection,
  updateStaffPasswordHash,
  upsertHomeworkRecord,
  upsertRoleDefinition,
  upsertTimetableSlot,
} from '../db/erpRepo.ts';

export interface AuthedErpRequest extends Request {
  authUser?: AuthUser;
}

export interface ErpRoutesDeps {
  requireAuth: (req: AuthedErpRequest, res: Response, next: NextFunction) => Promise<void>;
  requireSuperAdmin: (req: AuthedErpRequest, res: Response, next: NextFunction) => void;
  requirePermission: (
    perm: PermissionKey
  ) => (req: AuthedErpRequest, res: Response, next: NextFunction) => void;
  sendRouteError: (res: Response, label: string, err: unknown) => void;
}

function sanitizeImageDataUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (s.length > 480_000) return '';
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return '';
  return s;
}

function sanitizeAmount(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(10_000_000, Math.round(n * 100) / 100);
}

function sanitizeDepartment(raw: unknown, fallback: DepartmentScope = 'School Management'): DepartmentScope {
  const s = String(raw || '').trim();
  if (s === 'School Management' || s === 'Hostel Management' || s === 'Both (School & Hostel)') {
    return s;
  }
  return fallback;
}

function sanitizeRoleCategory(raw: unknown): RoleCategory {
  const s = String(raw || '').trim();
  if (
    s === 'Management & Administration' ||
    s === 'Teaching Staff' ||
    s === 'Other Staff' ||
    s === 'Custom'
  ) {
    return s;
  }
  return 'Other Staff';
}

export function registerErpRoutes(app: Express, deps: ErpRoutesDeps): void {
  const { requireAuth, requireSuperAdmin, requirePermission, sendRouteError } = deps;

  // ========================================================================
  // 1. STAFF & USER MANAGEMENT
  // ========================================================================

  app.get('/api/staff', requireAuth, requirePermission('manage_staff'), async (_req, res) => {
    try {
      const [staff, roles, loginHistory] = await Promise.all([
        listStoredStaffAccounts(),
        listRoleDefinitions(),
        listLoginHistory(200),
      ]);
      res.json({
        staffAccounts: staff.map(toPublicStaffAccount),
        roles,
        loginHistory,
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/staff', err);
    }
  });

  app.get('/api/staff/next-id', requireAuth, requirePermission('manage_staff'), async (_req, res) => {
    try {
      const employeeId = await generateNextEmployeeId();
      res.json({ employeeId });
    } catch (err) {
      sendRouteError(res, 'GET /api/staff/next-id', err);
    }
  });

  app.post('/api/staff', requireAuth, requirePermission('manage_staff'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const fullName = sanitizeStr(String(body.fullName || ''), 120);
      if (!fullName) {
        res.status(400).json({ error: 'Full Name is required.' });
        return;
      }

      const designation = sanitizeStr(String(body.designation || 'Assistant Teacher'), 80);
      if (isSuperDesignation(designation) && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
        res.status(403).json({ error: 'Only President, Director, or Principal can create top governance accounts.' });
        return;
      }

      const hasLoginAccount = body.hasLoginAccount !== false;
      const username = hasLoginAccount
        ? sanitizeStr(String(body.username || ''), 50).toLowerCase()
        : '';
      const password = String(body.password || '');

      if (hasLoginAccount) {
        if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
          res
            .status(400)
            .json({ error: 'Username must be at least 3 characters (letters, numbers, ., _, -).' });
          return;
        }
        if (password.length < 6 || password.length > 128) {
          res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
          return;
        }
        const [existingLegacy, existingStaff] = await Promise.all([
          getUserByUsername(username),
          getStaffByUsername(username),
        ]);
        if (existingLegacy || existingStaff) {
          res.status(409).json({ error: `Username "${username}" is already in use. Please choose another.` });
          return;
        }
      }

      const employeeId =
        sanitizeStr(String(body.employeeId || ''), 40) || (await generateNextEmployeeId());
      const allStaff = await listStoredStaffAccounts();
      if (allStaff.some((s) => s.employeeId.toLowerCase() === employeeId.toLowerCase())) {
        res.status(409).json({ error: `Employee ID "${employeeId}" already exists.` });
        return;
      }

      const roles = await listRoleDefinitions();
      const matchedRole = roles.find((r) => r.name.toLowerCase() === designation.toLowerCase());
      const roleCategory = matchedRole?.category || sanitizeRoleCategory(body.roleCategory);
      const department = sanitizeDepartment(
        body.department,
        matchedRole?.department || 'School Management'
      );

      const rawClasses = Array.isArray(body.assignedClasses)
        ? body.assignedClasses
            .map((c: unknown) => normalizeClassName(String(c || '')))
            .filter(Boolean)
        : [];
      const primaryClassRaw = sanitizeStr(String(body.assignedClass || ''), 40);
      const assignedClass =
        primaryClassRaw === 'ALL'
          ? 'ALL'
          : primaryClassRaw
            ? normalizeClassName(primaryClassRaw)
            : rawClasses[0] || '';
      const assignedClasses =
        rawClasses.length > 0
          ? Array.from(new Set(rawClasses))
          : assignedClass && assignedClass !== 'ALL'
            ? [assignedClass]
            : [];

      const assignedSubjects: string[] = Array.isArray(body.assignedSubjects)
        ? Array.from(
            new Set<string>(
              body.assignedSubjects
                .map((s: unknown) => sanitizeStr(String(s || ''), 60))
                .filter((s: string): s is string => Boolean(s))
            )
          )
        : [];

      const useCustomPermissions = Boolean(body.useCustomPermissions) && !isSuperDesignation(designation);
      const customPermissions: PermissionKey[] = Array.isArray(body.customPermissions)
        ? body.customPermissions.filter((p: unknown): p is PermissionKey =>
            ALL_PERMISSION_KEYS.includes(p as PermissionKey)
          )
        : [];

      const photoDataUrl = sanitizeImageDataUrl(body.photoDataUrl);
      const stamp = nowLabel();
      const staffId = makeSafeId('stf');

      // Optionally sync teaching staff into the Teachers directory so Face Attendance & Classes work seamlessly
      let linkedTeacherId = '';
      if (roleCategory === 'Teaching Staff' || body.syncToTeachersDirectory) {
        const existingTeachers = await listTeachers();
        const already = existingTeachers.find(
          (t) => t.name.trim().toLowerCase() === fullName.toLowerCase()
        );
        if (already) {
          linkedTeacherId = already.id;
        } else {
          const tRec: TeacherRecord = {
            id: makeSafeId('tch'),
            ownerId: actor.id,
            name: fullName,
            designation,
            specialization: assignedSubjects.join(', '),
            assignedClass: assignedClass === 'ALL' ? '' : assignedClass,
            phone: sanitizeStr(String(body.mobile || ''), 30),
            email: sanitizeStr(String(body.email || ''), 120),
            qualification: sanitizeStr(String(body.qualification || ''), 100),
            photoDataUrl,
            status: body.active === false ? 'Inactive' : 'Active',
            createdAt: stamp,
            updatedAt: stamp,
          };
          await upsertTeacher(tRec);
          linkedTeacherId = tRec.id;
        }
      }

      const record: StoredStaffAccount = {
        id: staffId,
        employeeId,
        fullName,
        fatherName: sanitizeStr(String(body.fatherName || ''), 120),
        mobile: sanitizeStr(String(body.mobile || ''), 30),
        email: sanitizeStr(String(body.email || ''), 120),
        designation,
        roleCategory,
        department,
        assignedClass,
        assignedClasses,
        assignedSubjects,
        joiningDate: sanitizeStr(String(body.joiningDate || todayIsoDate()), 20) || todayIsoDate(),
        photoDataUrl,
        username,
        passwordHash: hasLoginAccount ? hashPassword(password) : '',
        hasLoginAccount,
        active: body.active !== false,
        useCustomPermissions,
        customPermissions,
        linkedTeacherId,
        createdBy: actor.name,
        createdAt: stamp,
        updatedAt: stamp,
      };

      await saveStaffAccount(record);
      await appendActivityLog(
        actor.name,
        'Created Staff Account',
        'Staff Management',
        `Added ${fullName} (${employeeId} · ${designation} · ${department})${
          hasLoginAccount ? ` with login @${username}` : ''
        }.`
      );

      res.json({ staff: toPublicStaffAccount(record) });
    } catch (err) {
      sendRouteError(res, 'POST /api/staff', err);
    }
  });

  app.put('/api/staff/:id', requireAuth, requirePermission('manage_staff'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeStr(String(req.params.id || ''), 80);
      const existing = await getStaffById(id);
      if (!existing) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }

      const body = req.body ?? {};
      const nextDesignation =
        body.designation !== undefined
          ? sanitizeStr(String(body.designation || existing.designation), 80)
          : existing.designation;

      if (
        (isSuperDesignation(existing.designation) || isSuperDesignation(nextDesignation)) &&
        !actor.isDirectorOrPrincipal &&
        actor.role !== 'super_admin'
      ) {
        res.status(403).json({ error: 'Only Director or Principal can modify Director/Principal accounts.' });
        return;
      }

      const nextHasLogin =
        body.hasLoginAccount !== undefined ? Boolean(body.hasLoginAccount) : existing.hasLoginAccount;
      const nextUsername =
        body.username !== undefined
          ? sanitizeStr(String(body.username || ''), 50).toLowerCase()
          : existing.username;

      if (nextHasLogin) {
        if (!nextUsername || nextUsername.length < 3 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
          res.status(400).json({ error: 'Valid username (3+ chars) is required for login accounts.' });
          return;
        }
        if (nextUsername !== existing.username.toLowerCase()) {
          const [legacyConflict, staffConflict] = await Promise.all([
            getUserByUsername(nextUsername),
            getStaffByUsername(nextUsername),
          ]);
          if (legacyConflict || (staffConflict && staffConflict.id !== existing.id)) {
            res.status(409).json({ error: `Username "${nextUsername}" is already taken.` });
            return;
          }
        }
      }

      let nextPasswordHash = existing.passwordHash;
      if (body.password && String(body.password).trim().length > 0) {
        const rawPass = String(body.password);
        if (rawPass.length < 6 || rawPass.length > 128) {
          res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
          return;
        }
        nextPasswordHash = hashPassword(rawPass);
      } else if (nextHasLogin && !nextPasswordHash) {
        res.status(400).json({ error: 'Please set a password to enable login for this staff account.' });
        return;
      }

      const roles = await listRoleDefinitions();
      const matchedRole = roles.find((r) => r.name.toLowerCase() === nextDesignation.toLowerCase());
      const rawClasses = Array.isArray(body.assignedClasses)
        ? body.assignedClasses
            .map((c: unknown) => normalizeClassName(String(c || '')))
            .filter(Boolean)
        : existing.assignedClasses;
      const assignedClassRaw =
        body.assignedClass !== undefined
          ? sanitizeStr(String(body.assignedClass || ''), 40)
          : existing.assignedClass;
      const assignedClass =
        assignedClassRaw === 'ALL'
          ? 'ALL'
          : assignedClassRaw
            ? normalizeClassName(assignedClassRaw)
            : rawClasses[0] || '';

      const updated: StoredStaffAccount = {
        ...existing,
        fullName:
          body.fullName !== undefined
            ? sanitizeStr(String(body.fullName || existing.fullName), 120) || existing.fullName
            : existing.fullName,
        fatherName:
          body.fatherName !== undefined
            ? sanitizeStr(String(body.fatherName || ''), 120)
            : existing.fatherName,
        mobile:
          body.mobile !== undefined ? sanitizeStr(String(body.mobile || ''), 30) : existing.mobile,
        email:
          body.email !== undefined ? sanitizeStr(String(body.email || ''), 120) : existing.email,
        designation: nextDesignation,
        roleCategory:
          body.roleCategory !== undefined
            ? sanitizeRoleCategory(body.roleCategory)
            : matchedRole?.category || existing.roleCategory,
        department:
          body.department !== undefined
            ? sanitizeDepartment(body.department, existing.department)
            : existing.department,
        assignedClass,
        assignedClasses: Array.from(new Set(rawClasses)),
        assignedSubjects: Array.isArray(body.assignedSubjects)
          ? Array.from(
              new Set(
                body.assignedSubjects
                  .map((s: unknown) => sanitizeStr(String(s || ''), 60))
                  .filter(Boolean)
              )
            )
          : existing.assignedSubjects,
        joiningDate:
          body.joiningDate !== undefined
            ? sanitizeStr(String(body.joiningDate || existing.joiningDate), 20)
            : existing.joiningDate,
        photoDataUrl:
          body.photoDataUrl !== undefined
            ? sanitizeImageDataUrl(body.photoDataUrl)
            : existing.photoDataUrl,
        username: nextHasLogin ? nextUsername : '',
        hasLoginAccount: nextHasLogin,
        passwordHash: nextPasswordHash,
        active: body.active !== undefined ? Boolean(body.active) : existing.active,
        useCustomPermissions:
          isSuperDesignation(nextDesignation)
            ? false
            : body.useCustomPermissions !== undefined
              ? Boolean(body.useCustomPermissions)
              : existing.useCustomPermissions,
        customPermissions: Array.isArray(body.customPermissions)
          ? body.customPermissions.filter((p: unknown): p is PermissionKey =>
              ALL_PERMISSION_KEYS.includes(p as PermissionKey)
            )
          : existing.customPermissions,
        updatedAt: nowLabel(),
      };

      await saveStaffAccount(updated);
      await appendActivityLog(
        actor.name,
        'Updated Staff Account',
        'Staff Management',
        `Updated ${updated.fullName} (${updated.employeeId} · ${updated.designation} · ${
          updated.active ? 'Active' : 'Inactive'
        }).`
      );
      res.json({ staff: toPublicStaffAccount(updated) });
    } catch (err) {
      sendRouteError(res, 'PUT /api/staff/:id', err);
    }
  });

  app.post(
    '/api/staff/:id/reset-password',
    requireAuth,
    requirePermission('manage_staff'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const existing = await getStaffById(id);
        if (!existing) {
          res.status(404).json({ error: 'Staff member not found.' });
          return;
        }
        if (isSuperDesignation(existing.designation) && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
          res.status(403).json({ error: 'Only Director or Principal can reset Director/Principal passwords.' });
          return;
        }
        const newPassword = String(req.body?.newPassword || '');
        if (newPassword.length < 6 || newPassword.length > 128) {
          res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
          return;
        }
        const updated = await updateStaffPasswordHash(id, hashPassword(newPassword));
        if (!updated) {
          res.status(404).json({ error: 'Staff member not found.' });
          return;
        }
        await appendActivityLog(
          actor.name,
          'Reset Staff Password',
          'Security',
          `Reset login password for ${updated.fullName} (@${updated.username || updated.employeeId}).`
        );
        res.json({ ok: true, staff: toPublicStaffAccount(updated) });
      } catch (err) {
        sendRouteError(res, 'POST /api/staff/:id/reset-password', err);
      }
    }
  );

  app.patch(
    '/api/staff/:id/status',
    requireAuth,
    requirePermission('manage_staff'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const existing = await getStaffById(id);
        if (!existing) {
          res.status(404).json({ error: 'Staff member not found.' });
          return;
        }
        if (existing.id === actor.id) {
          res.status(400).json({ error: 'You cannot deactivate your own active account.' });
          return;
        }
        const active = Boolean(req.body?.active);
        const updated: StoredStaffAccount = {
          ...existing,
          active,
          updatedAt: nowLabel(),
        };
        await saveStaffAccount(updated);
        await appendActivityLog(
          actor.name,
          active ? 'Activated Staff Account' : 'Deactivated Staff Account',
          'Staff Management',
          `${active ? 'Activated' : 'Deactivated'} ${updated.fullName} (@${updated.username || updated.employeeId}).`
        );
        res.json({ staff: toPublicStaffAccount(updated) });
      } catch (err) {
        sendRouteError(res, 'PATCH /api/staff/:id/status', err);
      }
    }
  );

  app.delete('/api/staff/:id', requireAuth, requirePermission('manage_staff'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeStr(String(req.params.id || ''), 80);
      if (id === actor.id) {
        res.status(400).json({ error: 'You cannot delete your own account.' });
        return;
      }
      const existing = await getStaffById(id);
      if (!existing) {
        res.status(404).json({ error: 'Staff account not found.' });
        return;
      }
      if (isSuperDesignation(existing.designation) && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Director or Principal can delete Director/Principal accounts.' });
        return;
      }
      await deleteStaffAccount(id);
      await appendActivityLog(
        actor.name,
        'Deleted Staff Account',
        'Staff Management',
        `Deleted ${existing.fullName} (${existing.employeeId} · ${existing.designation}).`
      );
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/staff/:id', err);
    }
  });

  // ========================================================================
  // 2. ROLES & PERMISSIONS MANAGEMENT
  // ========================================================================

  app.get('/api/roles', requireAuth, async (_req, res) => {
    try {
      const roles = await listRoleDefinitions();
      res.json({ roles });
    } catch (err) {
      sendRouteError(res, 'GET /api/roles', err);
    }
  });

  app.post('/api/roles', requireAuth, requireSuperAdmin, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const name = sanitizeStr(String(body.name || ''), 80);
      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Role name must be at least 2 characters.' });
        return;
      }
      const role: RoleDefinition = {
        id: sanitizeStr(String(body.id || ''), 80) || makeSafeId('role'),
        name,
        category: sanitizeRoleCategory(body.category || 'Custom'),
        department: sanitizeDepartment(body.department, 'School Management'),
        isSystem: Boolean(body.isSystem),
        permissions: Array.isArray(body.permissions)
          ? body.permissions.filter((p: unknown): p is PermissionKey =>
              ALL_PERMISSION_KEYS.includes(p as PermissionKey)
            )
          : ['view'],
        description: sanitizeStr(String(body.description || ''), 240),
      };
      const saved = await upsertRoleDefinition(role);
      await appendActivityLog(
        actor.name,
        'Updated Role Permissions',
        'Roles & Permissions',
        `Saved role "${saved.name}" (${saved.department}) with ${saved.permissions.length} permissions.`
      );
      res.json({ role: saved });
    } catch (err) {
      sendRouteError(res, 'POST /api/roles', err);
    }
  });

  app.delete('/api/roles/:id', requireAuth, requireSuperAdmin, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeStr(String(req.params.id || ''), 80);
      const removed = await deleteCustomRoleDefinition(id);
      if (!removed) {
        res.status(400).json({ error: 'System roles cannot be deleted or role not found.' });
        return;
      }
      await appendActivityLog(
        actor.name,
        'Deleted Custom Role',
        'Roles & Permissions',
        `Deleted custom role "${removed.name}".`
      );
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/roles/:id', err);
    }
  });

  // ========================================================================
  // 3. ATTENDANCE CORRECTION REQUESTS & ADMIN APPROVAL
  // ========================================================================

  app.get('/api/attendance-corrections', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const user = req.authUser!;
      const list = await listAttendanceCorrections();
      const canSeeAll = hasUserPermission(user, 'approve') || user.role === 'super_admin';
      res.json({
        corrections: canSeeAll ? list : list.filter((c) => c.requestedById === user.id),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/attendance-corrections', err);
    }
  });

  app.post(
    '/api/attendance-corrections',
    requireAuth,
    requirePermission('mark_attendance'),
    async (req: AuthedErpRequest, res) => {
      try {
        const user = req.authUser!;
        const body = req.body ?? {};
        const targetType = body.targetType === 'staff' ? 'staff' : 'student';
        const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.targetDate || ''))
          ? String(body.targetDate)
          : todayIsoDate();
        const targetId = sanitizeStr(String(body.targetId || ''), 120);
        const targetName = sanitizeStr(String(body.targetName || ''), 120);
        const reason = sanitizeStr(String(body.reason || ''), 300);
        const validStatuses = ['Present', 'Absent', 'Late', 'Leave'] as const;
        const currentStatus = validStatuses.includes(body.currentStatus)
          ? (body.currentStatus as (typeof validStatuses)[number])
          : 'Absent';
        const requestedStatus = validStatuses.includes(body.requestedStatus)
          ? (body.requestedStatus as (typeof validStatuses)[number])
          : 'Present';

        if (!targetId || !targetName || !reason) {
          res.status(400).json({ error: 'Target person, date, and correction reason are required.' });
          return;
        }

        const record: AttendanceCorrectionRequest = {
          id: makeSafeId('attc'),
          targetType,
          targetDate,
          targetId,
          targetName,
          className: sanitizeStr(String(body.className || ''), 60),
          section: sanitizeStr(String(body.section || 'A'), 10) || 'A',
          currentStatus,
          requestedStatus,
          reason,
          requestedBy: user.name,
          requestedById: user.id,
          requestedAt: nowLabel(),
          status: 'Pending',
        };
        await createAttendanceCorrection(record);
        await appendActivityLog(
          user.name,
          'Requested Attendance Correction',
          'Attendance',
          `Requested ${targetType} attendance change for ${targetName} (${targetDate}): ${currentStatus} → ${requestedStatus}`
        );
        res.json({ correction: record });
      } catch (err) {
        sendRouteError(res, 'POST /api/attendance-corrections', err);
      }
    }
  );

  app.post(
    '/api/attendance-corrections/:id/review',
    requireAuth,
    requirePermission('approve'),
    async (req: AuthedErpRequest, res) => {
      try {
        const approver = req.authUser!;
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const decision = req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
        const reviewNote = sanitizeStr(String(req.body?.reviewNote || ''), 240);

        const updated = await updateAttendanceCorrection(id, (prev) => ({
          ...prev,
          status: decision,
          reviewedBy: `${approver.name} (${approver.designation || 'Admin'})`,
          reviewedAt: nowLabel(),
          reviewNote,
        }));

        if (!updated) {
          res.status(404).json({ error: 'Attendance correction request not found.' });
          return;
        }

        // Automatically apply approved attendance correction to the underlying attendance sheet!
        if (decision === 'Approved') {
          if (updated.targetType === 'student' && updated.className) {
            const allSheets = await listStudentAttendance();
            const sheet = allSheets.find(
              (a) =>
                a.date === updated.targetDate &&
                normalizeClassName(a.className) === normalizeClassName(updated.className) &&
                (a.section || 'A').toUpperCase() === (updated.section || 'A').toUpperCase()
            );
            if (sheet) {
              const existingRec = await getStudentAttendanceById(sheet.id);
              if (existingRec) {
                const nextEntries = existingRec.entries.map((entry) =>
                  entry.studentId === updated.targetId
                    ? { ...entry, status: updated.requestedStatus }
                    : entry
                );
                const presentCount = nextEntries.filter((e) => e.status === 'Present').length;
                const absentCount = nextEntries.filter(
                  (e) => e.status === 'Absent' || e.status === 'Leave'
                ).length;
                const lateCount = nextEntries.filter((e) => e.status === 'Late').length;
                await upsertStudentAttendance({
                  ...existingRec,
                  entries: nextEntries,
                  presentCount,
                  absentCount,
                  lateCount,
                  totalCount: nextEntries.length,
                  editedAt: `${nowLabel()} (Approved by ${approver.name})`,
                  updatedAt: nowLabel(),
                });
              }
            }
          } else if (updated.targetType === 'staff') {
            const existingTeacherAtt = await getTeacherAttendanceByDateAndTeacher(
              updated.targetDate,
              updated.targetId
            );
            const stamp = nowLabel();
            await upsertTeacherAttendanceRecord({
              id: existingTeacherAtt?.id || makeSafeId('tatt'),
              date: updated.targetDate,
              teacherId: updated.targetId,
              teacherName: updated.targetName,
              assignedClass: updated.className || existingTeacherAtt?.assignedClass || '',
              status: updated.requestedStatus,
              verifiedByFace: existingTeacherAtt?.verifiedByFace ?? false,
              confidence: existingTeacherAtt?.confidence ?? 0,
              markedAt: existingTeacherAtt?.markedAt || stamp,
              markedBy: existingTeacherAtt?.markedBy || approver.name,
              editedAt: `${stamp} (Approved by ${approver.name})`,
            });
          }
        }

        await appendActivityLog(
          approver.name,
          `${decision} Attendance Correction`,
          'Approvals',
          `${decision} correction for ${updated.targetName} (${updated.targetDate}: ${updated.currentStatus} → ${updated.requestedStatus}).`
        );
        res.json({ correction: updated });
      } catch (err) {
        sendRouteError(res, 'POST /api/attendance-corrections/:id/review', err);
      }
    }
  );

  // ========================================================================
  // 4. UNIFIED HOSTEL MANAGEMENT (LINKED TO COMMON STUDENT DATABASE)
  // ========================================================================

  app.get('/api/hostel', requireAuth, requirePermission('manage_hostel'), async (_req, res) => {
    try {
      const hostel = await getHostelData();
      res.json({ hostel });
    } catch (err) {
      sendRouteError(res, 'GET /api/hostel', err);
    }
  });

  app.post('/api/hostel/rooms', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const roomNo = sanitizeStr(String(body.roomNo || ''), 40);
      if (!roomNo) {
        res.status(400).json({ error: 'Room number is required.' });
        return;
      }
      const room: HostelRoom = {
        id: sanitizeStr(String(body.id || ''), 80) || makeSafeId('hrm'),
        wingBlock: sanitizeStr(String(body.wingBlock || 'Main Block'), 60) || 'Main Block',
        roomNo,
        floor: sanitizeStr(String(body.floor || 'Ground Floor'), 40),
        roomType: ['Boys', 'Girls', 'Junior', 'Senior', 'Staff'].includes(String(body.roomType))
          ? (body.roomType as HostelRoom['roomType'])
          : 'Boys',
        totalBeds: clampNum(Number(body.totalBeds) || 4, 1, 60),
        monthlyFee: sanitizeAmount(body.monthlyFee),
        wardenName: sanitizeStr(String(body.wardenName || ''), 100),
        status: ['Active', 'Maintenance', 'Closed'].includes(String(body.status))
          ? (body.status as HostelRoom['status'])
          : 'Active',
        notes: sanitizeStr(String(body.notes || ''), 240),
        updatedAt: nowLabel(),
      };
      await mutateHostelData((cur) => {
        const rooms = [...cur.rooms];
        const idx = rooms.findIndex((r) => r.id === room.id);
        if (idx >= 0) rooms[idx] = room;
        else rooms.push(room);
        return { next: { ...cur, rooms }, result: room };
      });
      await appendActivityLog(
        actor.name,
        'Saved Hostel Room',
        'Hostel',
        `Saved ${room.wingBlock} · Room ${room.roomNo} (${room.totalBeds} beds, ₹${room.monthlyFee}/mo).`
      );
      res.json({ room });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/rooms', err);
    }
  });

  app.delete('/api/hostel/rooms/:id', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeStr(String(req.params.id || ''), 80);
      const removed = await mutateHostelData((cur) => {
        const found = cur.rooms.find((r) => r.id === id) ?? null;
        return {
          next: { ...cur, rooms: cur.rooms.filter((r) => r.id !== id) },
          result: found,
        };
      });
      if (!removed) {
        res.status(404).json({ error: 'Hostel room not found.' });
        return;
      }
      await appendActivityLog(actor.name, 'Deleted Hostel Room', 'Hostel', `Removed Room ${removed.roomNo}.`);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/hostel/rooms/:id', err);
    }
  });

  app.post(
    '/api/hostel/allocations',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const body = req.body ?? {};
        const studentId = sanitizeStr(String(body.studentId || ''), 120);
        if (!studentId) {
          res.status(400).json({ error: 'Select an existing student from the Common Student Database.' });
          return;
        }
        // Strictly reference existing student — NEVER duplicate student profile!
        const student = await getStudentById(studentId);
        if (!student) {
          res.status(404).json({ error: 'Student not found in Common Student Database.' });
          return;
        }

        const roomId = sanitizeStr(String(body.roomId || ''), 80);
        const currentHostel = await getHostelData();
        const room = currentHostel.rooms.find((r) => r.id === roomId);
        if (!room) {
          res.status(400).json({ error: 'Please select a valid Hostel Room.' });
          return;
        }

        const status: 'Active' | 'Vacated' = body.status === 'Vacated' ? 'Vacated' : 'Active';
        const existingForStudent = currentHostel.allocations.find(
          (a) => a.studentId === student.id && a.status === 'Active' && a.id !== body.id
        );

        if (status === 'Active') {
          const occupiedInRoom = currentHostel.allocations.filter(
            (a) => a.roomId === room.id && a.status === 'Active' && a.studentId !== student.id
          ).length;
          if (occupiedInRoom >= room.totalBeds) {
            res.status(400).json({ error: `Room ${room.roomNo} is already full (${room.totalBeds}/${room.totalBeds} beds).` });
            return;
          }
        }

        const alloc: HostelAllocation = {
          id: sanitizeStr(String(body.id || ''), 80) || existingForStudent?.id || makeSafeId('hal'),
          studentId: student.id,
          studentName: student.name,
          className: student.className,
          section: student.section,
          rollNo: student.rollNo,
          roomId: room.id,
          wingBlock: room.wingBlock,
          roomNo: room.roomNo,
          bedNo: sanitizeStr(String(body.bedNo || 'Bed 1'), 30) || 'Bed 1',
          monthlyHostelFee:
            body.monthlyHostelFee !== undefined && body.monthlyHostelFee !== ''
              ? sanitizeAmount(body.monthlyHostelFee)
              : room.monthlyFee,
          admittedOn: sanitizeStr(String(body.admittedOn || todayIsoDate()), 20) || todayIsoDate(),
          guardianPhone: sanitizeStr(String(body.guardianPhone || student.phone || ''), 30),
          status,
          vacatedOn: status === 'Vacated' ? todayIsoDate() : undefined,
          notes: sanitizeStr(String(body.notes || ''), 240),
          updatedBy: actor.name,
          updatedAt: nowLabel(),
        };

        await mutateHostelData((cur) => {
          const allocations = [...cur.allocations];
          const idx = allocations.findIndex((a) => a.id === alloc.id);
          if (idx >= 0) allocations[idx] = alloc;
          else allocations.unshift(alloc);
          return { next: { ...cur, allocations }, result: alloc };
        });
        await mirrorHostelAllocationToSql(alloc);
        await appendActivityLog(
          actor.name,
          status === 'Vacated' ? 'Vacated Hostel Student' : 'Allocated Hostel Room',
          'Hostel',
          `${student.name} (${student.className}) → ${room.wingBlock} Room ${room.roomNo} (${alloc.bedNo}) [${status}]`
        );
        res.json({ allocation: alloc });
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/allocations', err);
      }
    }
  );

  app.post(
    '/api/hostel/attendance',
    requireAuth,
    requirePermission('mark_attendance'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        if (!hasUserPermission(actor, 'manage_hostel') && !actor.isDirectorOrPrincipal) {
          res.status(403).json({ error: 'Hostel management permission is required to mark hostel attendance.' });
          return;
        }
        const body = req.body ?? {};
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ''))
          ? String(body.date)
          : todayIsoDate();
        const shift: 'Morning' | 'Night Roll Call' =
          body.shift === 'Morning' ? 'Morning' : 'Night Roll Call';
        const rawEntries: unknown[] = Array.isArray(body.entries) ? body.entries : [];
        const entries: HostelAttendanceEntry[] = rawEntries
          .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
          .map((e): HostelAttendanceEntry => ({
            studentId: sanitizeStr(String(e.studentId || ''), 120),
            studentName: sanitizeStr(String(e.studentName || ''), 120),
            roomNo: sanitizeStr(String(e.roomNo || ''), 40),
            status:
              e.status === 'Absent'
                ? 'Absent'
                : e.status === 'Leave'
                  ? 'Leave'
                  : 'Present',
          }))
          .filter((e) => Boolean(e.studentId && e.studentName));

        if (entries.length === 0) {
          res.status(400).json({ error: 'At least one hostel student entry is required.' });
          return;
        }

        const record: HostelAttendanceRecord = {
          id: `hatt_${date}_${shift.toLowerCase().replace(/\s+/g, '_')}`,
          date,
          shift,
          presentCount: entries.filter((e) => e.status === 'Present').length,
          absentCount: entries.filter((e) => e.status === 'Absent').length,
          leaveCount: entries.filter((e) => e.status === 'Leave').length,
          totalCount: entries.length,
          entries,
          markedBy: actor.name,
          markedAt: nowLabel(),
        };

        await mutateHostelData((cur) => {
          const attendance = [...cur.attendance];
          const idx = attendance.findIndex((a) => a.id === record.id);
          if (idx >= 0) {
            attendance[idx] = { ...record, editedAt: nowLabel() };
          } else {
            attendance.unshift(record);
          }
          return { next: { ...cur, attendance: attendance.slice(0, 365) }, result: record };
        });

        await appendActivityLog(
          actor.name,
          'Marked Hostel Attendance',
          'Hostel',
          `${date} (${shift}): ${record.presentCount} Present, ${record.absentCount} Absent, ${record.leaveCount} Leave.`
        );
        res.json({ attendance: record });
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/attendance', err);
      }
    }
  );

  app.post('/api/hostel/fees/payment', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_hostel') && !hasUserPermission(actor, 'manage_fees')) {
        res.status(403).json({ error: 'Hostel or Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const amount = sanitizeAmount(body.amount);
      if (amount <= 0) {
        res.status(400).json({ error: 'Payment amount must be greater than ₹0.' });
        return;
      }
      const mode = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'].includes(String(body.mode))
        ? (body.mode as HostelFeePayment['mode'])
        : 'Cash';
      const payment: HostelFeePayment = {
        id: makeSafeId('hpay'),
        amount,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ''))
          ? String(body.date)
          : todayIsoDate(),
        monthLabel: sanitizeStr(String(body.monthLabel || 'Hostel Fee'), 80) || 'Hostel Fee',
        mode,
        receiptNo: sanitizeStr(String(body.receiptNo || `HST-${Date.now().toString().slice(-5)}`), 60),
        note: sanitizeStr(String(body.note || ''), 180),
        recordedBy: actor.name,
        recordedAt: nowLabel(),
      };
      const record = await recordHostelFeePaymentRepo(
        student.id,
        sanitizeAmount(body.monthlyFee),
        payment,
        body.discount !== undefined ? sanitizeAmount(body.discount) : undefined,
        body.annualDue !== undefined ? sanitizeAmount(body.annualDue) : undefined
      );
      await appendActivityLog(
        actor.name,
        'Recorded Hostel Fee',
        'Hostel',
        `Received ₹${amount} hostel fee from ${student.name} (${payment.monthLabel}) via ${mode}.`
      );
      res.json({ record, payment });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/fees/payment', err);
    }
  });

  app.post('/api/hostel/meals', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const menu = sanitizeStr(String(body.menu || ''), 300);
      if (!menu) {
        res.status(400).json({ error: 'Meal menu description is required.' });
        return;
      }
      const meal: HostelMealRecord = {
        id: makeSafeId('hml'),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : todayIsoDate(),
        mealType: ['Breakfast', 'Lunch', 'Evening Snacks', 'Dinner'].includes(String(body.mealType))
          ? (body.mealType as HostelMealRecord['mealType'])
          : 'Lunch',
        menu,
        studentsServed: clampNum(Number(body.studentsServed) || 0, 0, 5000),
        qualityRemark: sanitizeStr(String(body.qualityRemark || 'Good'), 120),
        recordedBy: actor.name,
        recordedAt: nowLabel(),
      };
      await mutateHostelData((cur) => ({
        next: { ...cur, meals: [meal, ...cur.meals].slice(0, 300) },
        result: meal,
      }));
      await appendActivityLog(actor.name, 'Logged Hostel Meal', 'Hostel', `${meal.date} ${meal.mealType}: ${meal.menu}`);
      res.json({ meal });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/meals', err);
    }
  });

  app.post('/api/hostel/visitors', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      const visitorName = sanitizeStr(String(body.visitorName || ''), 100);
      if (!student || !visitorName) {
        res.status(400).json({ error: 'Valid student and visitor name are required.' });
        return;
      }
      const visitor: HostelVisitorRecord = {
        id: makeSafeId('hvis'),
        studentId: student.id,
        studentName: student.name,
        roomNo: sanitizeStr(String(body.roomNo || ''), 40),
        visitorName,
        relation: sanitizeStr(String(body.relation || 'Parent'), 60),
        phone: sanitizeStr(String(body.phone || ''), 30),
        idProofNo: sanitizeStr(String(body.idProofNo || ''), 60),
        visitDate: /^\d{4}-\d{2}-\d{2}$/.test(String(body.visitDate || ''))
          ? String(body.visitDate)
          : todayIsoDate(),
        inTime: sanitizeStr(String(body.inTime || '10:00'), 20),
        outTime: sanitizeStr(String(body.outTime || ''), 20),
        purpose: sanitizeStr(String(body.purpose || 'Family Visit'), 180),
        approvedBy: actor.name,
        recordedAt: nowLabel(),
      };
      await mutateHostelData((cur) => ({
        next: { ...cur, visitors: [visitor, ...cur.visitors].slice(0, 300) },
        result: visitor,
      }));
      await appendActivityLog(
        actor.name,
        'Logged Hostel Visitor',
        'Hostel',
        `${visitor.visitorName} (${visitor.relation}) visited ${student.name}.`
      );
      res.json({ visitor });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/visitors', err);
    }
  });

  app.post('/api/hostel/leaves', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(400).json({ error: 'Valid student is required.' });
        return;
      }
      const leave: HostelLeaveRecord = {
        id: sanitizeStr(String(body.id || ''), 80) || makeSafeId('hlv'),
        studentId: student.id,
        studentName: student.name,
        roomNo: sanitizeStr(String(body.roomNo || ''), 40),
        fromDate: sanitizeStr(String(body.fromDate || todayIsoDate()), 20),
        toDate: sanitizeStr(String(body.toDate || todayIsoDate()), 20),
        reason: sanitizeStr(String(body.reason || 'Home Visit'), 240),
        guardianName: sanitizeStr(String(body.guardianName || student.fatherName || ''), 100),
        guardianPhone: sanitizeStr(String(body.guardianPhone || student.phone || ''), 30),
        status: ['Pending', 'Approved', 'Returned', 'Rejected'].includes(String(body.status))
          ? (body.status as HostelLeaveRecord['status'])
          : 'Approved',
        approvedBy: actor.name,
        recordedAt: nowLabel(),
      };
      await mutateHostelData((cur) => {
        const leaves = [...cur.leaves];
        const idx = leaves.findIndex((l) => l.id === leave.id);
        if (idx >= 0) leaves[idx] = leave;
        else leaves.unshift(leave);
        return { next: { ...cur, leaves: leaves.slice(0, 300) }, result: leave };
      });
      await appendActivityLog(
        actor.name,
        'Saved Hostel Leave',
        'Hostel',
        `${student.name} leave (${leave.fromDate} to ${leave.toDate}) — ${leave.status}.`
      );
      res.json({ leave });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/leaves', err);
    }
  });

  app.post('/api/hostel/complaints', requireAuth, requirePermission('manage_hostel'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const description = sanitizeStr(String(body.description || ''), 400);
      if (!description && !body.id) {
        res.status(400).json({ error: 'Complaint description is required.' });
        return;
      }
      const status = ['Open', 'In Progress', 'Resolved'].includes(String(body.status))
        ? (body.status as HostelComplaintRecord['status'])
        : 'Open';
      const saved = await mutateHostelData((cur) => {
        const list = [...cur.complaints];
        const existingIdx = body.id ? list.findIndex((c) => c.id === body.id) : -1;
        if (existingIdx >= 0) {
          const updated: HostelComplaintRecord = {
            ...list[existingIdx],
            status,
            resolutionNote: sanitizeStr(String(body.resolutionNote ?? list[existingIdx].resolutionNote ?? ''), 300),
            resolvedBy: status === 'Resolved' ? actor.name : list[existingIdx].resolvedBy,
            resolvedAt: status === 'Resolved' ? nowLabel() : list[existingIdx].resolvedAt,
          };
          list[existingIdx] = updated;
          return { next: { ...cur, complaints: list }, result: updated };
        }
        const created: HostelComplaintRecord = {
          id: makeSafeId('hcmp'),
          studentId: sanitizeStr(String(body.studentId || ''), 120) || undefined,
          studentName: sanitizeStr(String(body.studentName || 'General Hostel'), 120),
          roomNo: sanitizeStr(String(body.roomNo || ''), 40),
          category: [
            'Food / Mess',
            'Room / Maintenance',
            'Discipline',
            'Health / Medical',
            'Other',
          ].includes(String(body.category))
            ? (body.category as HostelComplaintRecord['category'])
            : 'Other',
          description,
          priority: ['Low', 'Medium', 'High'].includes(String(body.priority))
            ? (body.priority as HostelComplaintRecord['priority'])
            : 'Medium',
          status,
          reportedBy: actor.name,
          reportedAt: nowLabel(),
        };
        return { next: { ...cur, complaints: [created, ...list].slice(0, 300) }, result: created };
      });
      await appendActivityLog(
        actor.name,
        'Updated Hostel Complaint',
        'Hostel',
        `${saved.category} (${saved.studentName}) → ${saved.status}`
      );
      res.json({ complaint: saved });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/complaints', err);
    }
  });

  app.post('/api/hostel/expenses', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_hostel') && !hasUserPermission(actor, 'manage_fees')) {
        res.status(403).json({ error: 'Hostel or Accounts permission required.' });
        return;
      }
      const body = req.body ?? {};
      const title = sanitizeStr(String(body.title || ''), 140);
      const amount = sanitizeAmount(body.amount);
      if (!title || amount <= 0) {
        res.status(400).json({ error: 'Expense title and positive amount are required.' });
        return;
      }
      const expense: HostelExpenseRecord = {
        id: makeSafeId('hexp'),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : todayIsoDate(),
        category: [
          'Groceries & Mess',
          'Electricity & Water',
          'Maintenance',
          'Staff & Misc',
          'Medical',
          'Furniture',
        ].includes(String(body.category))
          ? (body.category as HostelExpenseRecord['category'])
          : 'Groceries & Mess',
        title,
        amount,
        paymentMode: ['Cash', 'UPI', 'Bank Transfer', 'Cheque'].includes(String(body.paymentMode))
          ? (body.paymentMode as HostelExpenseRecord['paymentMode'])
          : 'Cash',
        vendor: sanitizeStr(String(body.vendor || ''), 100),
        note: sanitizeStr(String(body.note || ''), 200),
        recordedBy: actor.name,
        recordedAt: nowLabel(),
      };
      await mutateHostelData((cur) => ({
        next: { ...cur, expenses: [expense, ...cur.expenses].slice(0, 400) },
        result: expense,
      }));
      await appendActivityLog(
        actor.name,
        'Recorded Hostel Expense',
        'Hostel',
        `${expense.title} (${expense.category}) — ₹${expense.amount}`
      );
      res.json({ expense });
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/expenses', err);
    }
  });

  // ========================================================================
  // 5. APPROVAL WORKFLOW ENGINE (DIRECTOR & PRINCIPAL GOVERNANCE)
  // ========================================================================

  app.get('/api/approvals', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const user = req.authUser!;
      const [rules, requests] = await Promise.all([listApprovalRules(), listApprovalRequests()]);
      const canSeeAll = hasUserPermission(user, 'approve') || user.role === 'super_admin';
      res.json({
        rules,
        requests: canSeeAll ? requests : requests.filter((r) => r.requestedById === user.id),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/approvals', err);
    }
  });

  app.put('/api/approvals/rules', requireAuth, requireSuperAdmin, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : [];
      const validModes: ApprovalMode[] = [
        'director_only',
        'principal_only',
        'both_required',
        'auto_approved',
      ];
      const sanitized: ApprovalRule[] = rawRules
        .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r: Record<string, unknown>) => ({
          actionType: String(r.actionType || '') as ApprovalActionType,
          label: sanitizeStr(String(r.label || ''), 120),
          department: sanitizeDepartment(r.department, 'Both (School & Hostel)'),
          mode: validModes.includes(r.mode as ApprovalMode)
            ? (r.mode as ApprovalMode)
            : 'principal_only',
        }));

      const saved = await saveApprovalRules(sanitized);
      await appendActivityLog(
        actor.name,
        'Updated Approval Rules',
        'Approvals',
        `Updated approval workflow rules for ${sanitized.length} actions.`
      );
      res.json({ rules: saved });
    } catch (err) {
      sendRouteError(res, 'PUT /api/approvals/rules', err);
    }
  });

  app.post('/api/approvals', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const user = req.authUser!;
      const body = req.body ?? {};
      const rules = await listApprovalRules();
      const actionType = (String(body.actionType || 'admin_action')) as ApprovalActionType;
      const rule = rules.find((r) => r.actionType === actionType) || rules[rules.length - 1];
      const title = sanitizeStr(String(body.title || rule?.label || ''), 160);
      const details = sanitizeStr(String(body.details || ''), 500);
      if (!title || !details) {
        res.status(400).json({ error: 'Request title and details are required.' });
        return;
      }

      const requiredMode: ApprovalMode = rule?.mode || 'principal_only';
      const autoApproved = requiredMode === 'auto_approved';

      const record: ApprovalRequestRecord = {
        id: makeSafeId('apr'),
        actionType,
        title,
        department: sanitizeDepartment(body.department, rule?.department || 'School Management'),
        details,
        targetStudentId: sanitizeStr(String(body.targetStudentId || ''), 120) || undefined,
        targetRef: sanitizeStr(String(body.targetRef || ''), 120) || undefined,
        amount: body.amount !== undefined && body.amount !== '' ? sanitizeAmount(body.amount) : undefined,
        requiredMode,
        status: autoApproved ? 'Auto-Approved' : 'Pending',
        requestedById: user.id,
        requestedByName: user.name,
        requestedByDesignation: user.designation || (user.role === 'super_admin' ? 'Principal' : 'Staff'),
        requestedAt: nowLabel(),
        decisions: autoApproved
          ? [
              {
                approverId: 'system',
                approverName: 'Auto-Approval Policy',
                approverDesignation: 'System Rule',
                decision: 'Approved',
                comment: 'Auto-approved per configured routine workflow rule.',
                decidedAt: nowLabel(),
              },
            ]
          : [],
        finalizedAt: autoApproved ? nowLabel() : undefined,
      };

      await createApprovalRequest(record);
      await appendActivityLog(
        user.name,
        autoApproved ? 'Auto-Approved Request' : 'Submitted Approval Request',
        'Approvals',
        `${title} (${record.department}) — ${record.status}`
      );
      res.json({ request: record });
    } catch (err) {
      sendRouteError(res, 'POST /api/approvals', err);
    }
  });

  app.post(
    '/api/approvals/:id/decide',
    requireAuth,
    requirePermission('approve'),
    async (req: AuthedErpRequest, res) => {
      try {
        const approver = req.authUser!;
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const decision: 'Approved' | 'Rejected' =
          req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
        const comment = sanitizeStr(String(req.body?.comment || ''), 300);
        const approverDesignation =
          approver.designation || (approver.role === 'super_admin' ? 'Principal / Director' : 'Approver');

        const updated = await updateApprovalRequest(id, (prev) => {
          if (prev.status === 'Approved' || prev.status === 'Rejected' || prev.status === 'Auto-Approved') {
            return prev;
          }
          const stamp = nowLabel();
          const decisions = [
            ...prev.decisions.filter((d) => d.approverId !== approver.id),
            {
              approverId: approver.id,
              approverName: approver.name,
              approverDesignation,
              decision,
              comment,
              decidedAt: stamp,
            },
          ];

          if (decision === 'Rejected') {
            return {
              ...prev,
              decisions,
              status: 'Rejected',
              finalizedAt: stamp,
            };
          }

          if (prev.requiredMode === 'both_required') {
            const approvedList = decisions.filter((d) => d.decision === 'Approved');
            const hasPresident = approvedList.some((d) => /^president$/i.test(d.approverDesignation.trim()));
            const hasDirector = approvedList.some((d) => /director/i.test(d.approverDesignation));
            const hasPrincipal = approvedList.some((d) => /principal/i.test(d.approverDesignation));
            const uniqueApprovers = new Set(approvedList.map((d) => d.approverId)).size;
            if (hasPresident || (hasDirector && hasPrincipal) || uniqueApprovers >= 2) {
              return { ...prev, decisions, status: 'Approved', finalizedAt: stamp };
            }
            return { ...prev, decisions, status: 'Partially Approved' };
          }

          return { ...prev, decisions, status: 'Approved', finalizedAt: stamp };
        });

        if (!updated) {
          res.status(404).json({ error: 'Approval request not found.' });
          return;
        }
        await appendActivityLog(
          approver.name,
          `${decision} Request`,
          'Approvals',
          `${decision} "${updated.title}" → Status: ${updated.status}`
        );
        res.json({ request: updated });
      } catch (err) {
        sendRouteError(res, 'POST /api/approvals/:id/decide', err);
      }
    }
  );

  // ========================================================================
  // 6. HOMEWORK & TIMETABLE
  // ========================================================================

  app.get('/api/homework', requireAuth, async (_req, res) => {
    try {
      const homework = await listHomeworkRecords();
      res.json({ homework });
    } catch (err) {
      sendRouteError(res, 'GET /api/homework', err);
    }
  });

  app.post('/api/homework', requireAuth, requirePermission('add'), async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const title = sanitizeStr(String(body.title || ''), 160);
      const subject = sanitizeStr(String(body.subject || ''), 80);
      if (!title || !subject) {
        res.status(400).json({ error: 'Subject and homework title are required.' });
        return;
      }
      const record: HomeworkRecord = {
        id: sanitizeStr(String(body.id || ''), 80) || makeSafeId('hwk'),
        className: normalizeClassName(String(body.className || 'CLASS 1')),
        section: sanitizeStr(String(body.section || 'A'), 10).toUpperCase() || 'A',
        subject,
        title,
        description: sanitizeStr(String(body.description || ''), 1000),
        assignedDate: sanitizeStr(String(body.assignedDate || todayIsoDate()), 20) || todayIsoDate(),
        dueDate: sanitizeStr(String(body.dueDate || todayIsoDate()), 20) || todayIsoDate(),
        assignedBy: actor.name,
        assignedByDesignation: actor.designation || (actor.role === 'super_admin' ? 'Principal' : 'Teacher'),
        status: body.status === 'Completed' ? 'Completed' : 'Active',
        createdAt: nowLabel(),
      };
      await upsertHomeworkRecord(record);
      await appendActivityLog(
        actor.name,
        'Assigned Homework',
        'Homework',
        `${record.className} (${record.section}) · ${record.subject}: ${record.title}`
      );
      res.json({ homework: record });
    } catch (err) {
      sendRouteError(res, 'POST /api/homework', err);
    }
  });

  app.delete('/api/homework/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const id = sanitizeStr(String(req.params.id || ''), 80);
      const removed = await deleteHomeworkRecord(id);
      if (!removed) {
        res.status(404).json({ error: 'Homework item not found.' });
        return;
      }
      await appendActivityLog(actor.name, 'Deleted Homework', 'Homework', `Removed homework "${removed.title}".`);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/homework/:id', err);
    }
  });

  app.get('/api/timetable', requireAuth, async (_req, res) => {
    try {
      const timetable = await listTimetableSlots();
      res.json({ timetable });
    } catch (err) {
      sendRouteError(res, 'GET /api/timetable', err);
    }
  });

  app.post('/api/timetable', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_school') && !hasUserPermission(actor, 'manage_teachers')) {
        res.status(403).json({ error: 'School management permission is required to edit timetable.' });
        return;
      }
      const body = req.body ?? {};
      const dayOfWeek: WeekDay = SCHOOL_WEEK_DAYS.includes(body.dayOfWeek)
        ? (body.dayOfWeek as WeekDay)
        : 'Monday';
      const subject = sanitizeStr(String(body.subject || ''), 80);
      if (!subject) {
        res.status(400).json({ error: 'Subject is required for timetable slot.' });
        return;
      }
      const slot: TimetableSlot = {
        id: sanitizeStr(String(body.id || ''), 80) || makeSafeId('ttb'),
        className: normalizeClassName(String(body.className || 'CLASS 1')),
        section: sanitizeStr(String(body.section || 'A'), 10).toUpperCase() || 'A',
        dayOfWeek,
        periodNo: clampNum(Number(body.periodNo) || 1, 1, 12),
        startTime: sanitizeStr(String(body.startTime || '08:00'), 16),
        endTime: sanitizeStr(String(body.endTime || '08:45'), 16),
        subject,
        teacherName: sanitizeStr(String(body.teacherName || ''), 100),
        room: sanitizeStr(String(body.room || ''), 40),
        updatedBy: actor.name,
        updatedAt: nowLabel(),
      };
      await upsertTimetableSlot(slot);
      await appendActivityLog(
        actor.name,
        'Updated Timetable',
        'Timetable',
        `${slot.className} (${slot.section}) · ${slot.dayOfWeek} P${slot.periodNo}: ${slot.subject}`
      );
      res.json({ slot });
    } catch (err) {
      sendRouteError(res, 'POST /api/timetable', err);
    }
  });

  app.delete('/api/timetable/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_school') && !hasUserPermission(actor, 'manage_teachers')) {
        res.status(403).json({ error: 'School management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 80);
      const removed = await deleteTimetableSlot(id);
      if (!removed) {
        res.status(404).json({ error: 'Timetable slot not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/timetable/:id', err);
    }
  });
}

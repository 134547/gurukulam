import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser, StudentRecord, TeacherRecord } from '../types/school.ts';
import { clampNum, getIstTodayIso, normalizeClassName, parseDateLikeToIso, sanitizeStr, todayIsoDate } from '../types/school.ts';
import type {
  ApprovalActionType,
  ApprovalMode,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
  AutoSmsDispatchLog,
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
  HostelModuleData,
  HostelRoom,
  HostelVisitorRecord,
  PermissionKey,
  RoleCategory,
  RoleDefinition,
  TimetableSlot,
  TwilioWebhookEventRecord,
  WeekDay,
} from '../types/erp.ts';
import {
  ALL_PERMISSION_KEYS,
  hasUserPermission,
  isSuperDesignation,
  SCHOOL_WEEK_DAYS,
} from '../types/erp.ts';
import {
  DEFAULT_HOSTEL_FEE_SETTINGS,
  isValidIsoDate,
  roundMoney,
  syncHostelBillingEngine,
  type HostelFeeAdjustment,
  type HostelFeeAuditLog,
  type HostelFeeReminder,
  type HostelFeeSettings,
  type HostelPaymentAllocation,
  type HostelPaymentMethod,
  type HostelPaymentTransaction,
  type HostelStudentDocument,
  type HostelStudentProfileExtra,
} from '../types/hostelFee.ts';
import {
  DEFAULT_SCHOOL_FEE_SETTINGS,
  generateFeeCode,
  recalcSchoolFeeModule,
  roundFeeMoney,
  type SchoolExternalFeeBill,
  type SchoolExternalFeeItem,
  type SchoolFeeBillKind,
  type SchoolFeeModuleData,
  type SchoolFeeModuleSettings,
  type SchoolFeePaymentRecord,
  type SchoolMonthlyBill,
} from '../types/schoolFee.ts';
import type { FeePaymentMode } from '../types/school.ts';
import {
  appendActivityLog,
  getPortalSettings,
  getSettings,
  getStudentAttendanceById,
  getStudentById,
  getTeacherAttendanceByDateAndTeacher,
  getUserByUsername,
  hashPassword,
  listClasses,
  listClassFees,
  listExams,
  listStudentAttendance,
  listStudentFees,
  listStudents,
  listTeachers,
  makeSafeId,
  nowLabel,
  savePortalSettings,
  upsertStudent,
  upsertStudentAttendance,
  upsertTeacher,
  upsertTeacherAttendanceRecord,
} from '../db/schoolRepo.ts';
import { buildCompleteStudentFeeSummary } from '../utils/completeStudentFeeSummary.ts';
import {
  getStudentAdmissionDateMap,
  listAcademicCalendars,
  appendSmsWebhookEvent,
  listSmsWebhookEvents,
  mutateAcademicCalendars,
  mutateSmsDispatchLogs,
  createApprovalRequest,
  createAttendanceCorrection,
  deleteCustomRoleDefinition,
  deleteHomeworkRecord,
  deleteStaffAccount,
  deleteTimetableSlot,
  generateNextEmployeeId,
  getHostelData,
  getIdCardData,
  getSchoolFeeData,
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
  getOnlineAdmissionData,
  appendOnlineAdmissionRecord,
  updateSingleOnlineAdmissionRecord,
  mutateHostelData,
  mutateIdCardData,
  mutateOnlineAdmissionData,
  mutateSchoolFeeData,
  recordHostelFeePaymentRepo,
  runAutomaticHostelBilling,
  saveApprovalRules,
  saveStaffAccount,
  setStudentAdmissionDate,
  setStudentType,
  type StoredStaffAccount,
  toPublicStaffAccount,
  updateApprovalRequest,
  updateAttendanceCorrection,
  updateStaffPasswordHash,
  upsertHomeworkRecord,
  upsertRoleDefinition,
  upsertTimetableSlot,
} from '../db/erpRepo.ts';
import type { IdCardModuleData, IdCardPersonProfile, IdCardTemplateConfig } from '../types/idCard.ts';
import { sanitizeIdCardData } from '../types/idCard.ts';
import {
  CALENDAR_EVENT_CATEGORIES,
  generateDefaultCalendarSession,
  isIsoDateString,
  type AcademicCalendarEvent,
  type AcademicCalendarSession,
  type CalendarColorKey,
  type CalendarEventCategory,
  type CalendarEventScope,
  type CalendarHolidayRulePreset,
} from '../types/academicCalendar.ts';
import {
  computeAutoMonthlySmsOverview,
  renderAutoMonthlySmsTemplate,
  runAutomaticMonthlySms,
} from './autoSmsEngine.ts';
import {
  ADMISSION_DOCUMENT_OPTIONS,
  computeAdmissionFeeBreakdown,
  DEFAULT_ONLINE_ADMISSION_CONFIG,
  extractAdmissionYear,
  formatYearlyAdmissionNo,
  parseAdmissionSeqForYear,
  recalcAdmissionFeeBreakdown,
  type AdmissionCustomFeeItem,
  type AdmissionFeeLineItem,
  type AdmissionPaymentMode,
  type OnlineAdmissionConfig,
  type OnlineAdmissionRecord,
  type OnlineAdmissionStatus,
  type OnlineAdmissionType,
  type PublicAdmissionFeeCatalog,
} from '../types/onlineAdmission.ts';
import {
  cleanEnvStr,
  dispatchSmsViaGateway,
  getSmsGatewayStatus,
  normalizeSmsPhone,
} from './smsService.ts';
import {
  EMPTY_TWIML_RESPONSE,
  flattenTwilioParams,
  mapTwilioStatusToDeliveryStatus,
  maskPhoneForLog,
  parseTwilioWebhookPayload,
  shouldAdvanceTwilioStatus,
  TWILIO_WEBHOOK_PATH,
  verifyOptionalAccountSid,
  verifyTwilioWebhookRequest,
} from './twilioWebhook.ts';
import {
  computeAdmissionBillingOverview,
  runAdmissionDateAutoBilling,
} from './schoolAutoBillingEngine.ts';
import { isSupabaseConfigured } from '../db/supabaseClient.ts';
import {
  isAllowedMediaUrl,
  isTursoConfigured,
  persistImageToTurso,
} from '../db/tursoMedia.ts';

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
  if (isAllowedMediaUrl(s)) return s;
  if (s.length > 1_200_000) return '';
  const match = s.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([\s\S]+)$/i);
  if (!match) return '';
  const cleanB64 = match[2].replace(/\s+/g, '');
  if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) return '';
  return `data:${match[1].toLowerCase()};base64,${cleanB64}`;
}

function sanitizeHostelDocumentDataUrl(raw: unknown): { dataUrl: string; mimeType: string } | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s.length > 3_500_000) return null;
  const match = s.match(/^data:(image\/(?:jpeg|jpg|png)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i);
  if (!match) return null;
  return { dataUrl: s, mimeType: match[1].toLowerCase() };
}

function makeHostelAudit(
  actor: AuthUser,
  action: string,
  details: string,
  student?: { id: string; name: string }
): HostelFeeAuditLog {
  return {
    id: makeSafeId('haud'),
    action,
    studentId: student?.id,
    studentName: student?.name,
    details,
    actorName: actor.name,
    actorDesignation: actor.designation || (actor.role === 'super_admin' ? 'Admin' : 'Staff'),
    timestamp: nowLabel(),
  };
}

function sanitizePaymentMethod(raw: unknown): HostelPaymentMethod {
  const s = String(raw || '').trim();
  if (s === 'Cash' || s === 'UPI' || s === 'Bank Transfer' || s === 'Other') return s;
  return 'Cash';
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

      const rawPhotoDataUrl = sanitizeImageDataUrl(body.photoDataUrl);
      const stamp = nowLabel();
      const staffId = makeSafeId('stf');
      const photoDataUrl = rawPhotoDataUrl
        ? await persistImageToTurso(rawPhotoDataUrl, {
            category: 'staff',
            ownerRef: staffId,
            fileName: sanitizeStr(fullName || 'staff', 60),
            isPrivate: false,
          })
        : '';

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
            ? await persistImageToTurso(sanitizeImageDataUrl(body.photoDataUrl), {
                category: 'staff',
                ownerRef: existing.id,
                fileName: sanitizeStr(String(body.fullName || existing.fullName || 'staff'), 60),
                isPrivate: false,
              })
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
        await setStudentType(student.id, status === 'Active' ? 'Hostel' : 'School').catch(() => {});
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
  // 4B. ADVANCED HOSTEL FEE ENGINE, DIGITAL PROFILES, KHATA & RECEIPTS
  // ========================================================================

  app.post('/api/hostel/billing/run', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_hostel') && !hasUserPermission(actor, 'manage_fees')) {
        res.status(403).json({ error: 'Hostel or Fee permission is required.' });
        return;
      }
      const rawDate = String(req.body?.asOfDate || '').trim();
      const asOfIso = isValidIsoDate(rawDate) ? rawDate : todayIsoDate();
      const outcome = await runAutomaticHostelBilling(asOfIso, `${actor.name} (Manual Sync)`);
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/billing/run', err);
    }
  });

  app.post(
    '/api/hostel/admit',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const body = req.body ?? {};
        const mode: 'existing' | 'new' = body.mode === 'new' ? 'new' : 'existing';
        const today = todayIsoDate();
        const admittedOn = isValidIsoDate(String(body.admittedOn || ''))
          ? String(body.admittedOn)
          : today;

        // 1. Resolve or create student in the SINGLE common StudentRecord table (NO duplicate students!)
        let student: StudentRecord | null = null;
        if (mode === 'existing') {
          const studentId = sanitizeStr(String(body.studentId || ''), 120);
          if (!studentId) {
            res.status(400).json({ error: 'Please select an existing school student.' });
            return;
          }
          student = await getStudentById(studentId);
          if (!student) {
            res.status(404).json({ error: 'Selected student not found in Common Student Database.' });
            return;
          }
        } else {
          const name = sanitizeStr(String(body.studentName || ''), 120);
          const className = normalizeClassName(String(body.className || 'CLASS 1'));
          const section = sanitizeStr(String(body.section || 'A'), 10).toUpperCase() || 'A';
          const fatherName = sanitizeStr(String(body.fatherName || ''), 120);
          const motherName = sanitizeStr(String(body.motherName || ''), 120);
          const phone = sanitizeStr(String(body.phone || ''), 30);
          const admissionNo = sanitizeStr(String(body.admissionNo || ''), 40);
          if (!name) {
            res.status(400).json({ error: 'Student Full Name is required.' });
            return;
          }

          // Duplicate guard against existing Common Student Database
          const allStudents = await listStudents();
          const matchedExisting = allStudents.find(
            (s) =>
              (admissionNo && s.admissionNo && s.admissionNo.toLowerCase() === admissionNo.toLowerCase()) ||
              (s.name.trim().toLowerCase() === name.toLowerCase() &&
                normalizeClassName(s.className) === className &&
                fatherName &&
                s.fatherName.trim().toLowerCase() === fatherName.toLowerCase())
          );

          if (matchedExisting) {
            student = matchedExisting;
          } else {
            const stamp = nowLabel();
            const generatedAdm =
              admissionNo || `SVN-${new Date().getFullYear()}-${String(allStudents.length + 101).padStart(3, '0')}`;
            const classCount = allStudents.filter(
              (s) => normalizeClassName(s.className) === className && (s.section || 'A') === section
            ).length;
            const newRec: StudentRecord = {
              id: makeSafeId('stu'),
              ownerId: actor.id,
              name,
              className,
              section,
              rollNo: sanitizeStr(String(body.rollNo || String(classCount + 1)), 20),
              admissionNo: generatedAdm,
              fatherName,
              motherName,
              phone,
              gender:
                body.gender === 'Female' ? 'Female' : body.gender === 'Other' ? 'Other' : 'Male',
              session: sanitizeStr(String(body.academicYear || '2026-27'), 20) || '2026-27',
              status: 'Active',
              createdAt: stamp,
              updatedAt: stamp,
            };
            student = await upsertStudent(newRec);
          }
        }

        // 2. Validate Room / Hostel selection & active duplicate check
        const currentHostel = await getHostelData();
        const existingActive = currentHostel.allocations.find(
          (a) => a.studentId === student!.id && a.status === 'Active'
        );
        if (existingActive) {
          res.status(409).json({
            error: `${student.name} already has an active hostel admission (Room ${existingActive.roomNo}). Record Leaving first to readmit.`,
          });
          return;
        }

        const roomId = sanitizeStr(String(body.roomId || ''), 80);
        const room = currentHostel.rooms.find((r) => r.id === roomId) || null;
        if (room) {
          const occupied = currentHostel.allocations.filter(
            (a) => a.roomId === room.id && a.status === 'Active'
          ).length;
          if (occupied >= room.totalBeds) {
            res.status(400).json({
              error: `Room ${room.roomNo} is already full (${room.totalBeds}/${room.totalBeds} beds).`,
            });
            return;
          }
        }

        const feeSettings: HostelFeeSettings = {
          ...DEFAULT_HOSTEL_FEE_SETTINGS,
          ...(currentHostel.feeSettings || {}),
        };
        const monthlyHostelFee =
          body.monthlyHostelFee !== undefined && body.monthlyHostelFee !== ''
            ? sanitizeAmount(body.monthlyHostelFee)
            : room?.monthlyFee || feeSettings.defaultMonthlyFee;

        const hostelName = sanitizeStr(
          String(body.hostelName || room?.wingBlock || 'S.V.N Gurukulam Hostel'),
          80
        );
        const roomNo = sanitizeStr(String(body.roomNo || room?.roomNo || 'General'), 40);
        const bedNo = sanitizeStr(String(body.bedNo || 'Bed 1'), 30) || 'Bed 1';

        const allocation: HostelAllocation = {
          id: makeSafeId('hal'),
          studentId: student.id,
          studentName: student.name,
          className: student.className,
          section: student.section,
          rollNo: student.rollNo,
          roomId: room?.id || makeSafeId('hrm_ref'),
          hostelName,
          wingBlock: room?.wingBlock || hostelName,
          roomNo,
          bedNo,
          monthlyHostelFee,
          feeHistory: [
            {
              monthlyFee: monthlyHostelFee,
              effectiveDate: admittedOn,
              note: 'Hostel Admission Monthly Fee',
              updatedBy: actor.name,
              updatedAt: nowLabel(),
            },
          ],
          admittedOn,
          guardianPhone: sanitizeStr(String(body.parentMobile || body.guardianPhone || student.phone || ''), 30),
          status: 'Active',
          notes: sanitizeStr(String(body.notes || ''), 300),
          updatedBy: actor.name,
          updatedAt: nowLabel(),
        };

        const rawHostelPhoto = sanitizeImageDataUrl(body.photoDataUrl);
        const photoDataUrl = rawHostelPhoto
          ? await persistImageToTurso(rawHostelPhoto, {
              category: 'hostel_photo',
              ownerRef: student.id,
              fileName: sanitizeStr(student.name || 'hostel-student', 60),
              isPrivate: false,
            })
          : '';
        const initialDocRaw = body.admissionDocument;
        const parsedDoc =
          initialDocRaw && typeof initialDocRaw === 'object'
            ? sanitizeHostelDocumentDataUrl((initialDocRaw as Record<string, unknown>).dataUrl)
            : null;
        const initialDocUrl = parsedDoc
          ? parsedDoc.mimeType.startsWith('image/')
            ? await persistImageToTurso(parsedDoc.dataUrl, {
                category: 'hostel_document',
                ownerRef: student.id,
                fileName: sanitizeStr(String((initialDocRaw as Record<string, unknown>).fileName || 'admission-doc'), 100),
                isPrivate: true,
              })
            : parsedDoc.dataUrl
          : '';
        const initialDoc: HostelStudentDocument | null = parsedDoc
          ? {
              id: makeSafeId('hdoc'),
              title: sanitizeStr(String((initialDocRaw as Record<string, unknown>).title || 'Admission Form'), 100),
              category: 'Admission Document',
              fileName: sanitizeStr(String((initialDocRaw as Record<string, unknown>).fileName || 'admission-doc'), 120),
              mimeType: parsedDoc.mimeType,
              sizeBytes: Math.round((parsedDoc.dataUrl.length * 3) / 4),
              dataUrl: initialDocUrl,
              uploadedBy: actor.name,
              uploadedAt: nowLabel(),
            }
          : null;

        const initialPayAmount = sanitizeAmount(body.initialPaymentAmount);
        const initialPayMethod = sanitizePaymentMethod(body.initialPaymentMethod);
        const initialPayRef = sanitizeStr(String(body.initialPaymentRef || ''), 80);

        const result = await mutateHostelData((cur) => {
          const settingsNow: HostelFeeSettings = {
            ...DEFAULT_HOSTEL_FEE_SETTINGS,
            ...(cur.feeSettings || {}),
          };
          const allocations = [allocation, ...cur.allocations];
          const profiles = [...(cur.profiles || [])];
          const pIdx = profiles.findIndex((p) => p.studentId === student!.id);
          const existingProfile = pIdx >= 0 ? profiles[pIdx] : undefined;
          const nextProfile: HostelStudentProfileExtra = {
            ...(existingProfile || { studentId: student!.id, documents: [] }),
            studentId: student!.id,
            photoDataUrl: photoDataUrl || existingProfile?.photoDataUrl || '',
            dob: sanitizeStr(String(body.dob || existingProfile?.dob || ''), 20),
            bloodGroup: sanitizeStr(String(body.bloodGroup || existingProfile?.bloodGroup || ''), 12),
            admissionDate: sanitizeStr(String(body.schoolAdmissionDate || existingProfile?.admissionDate || admittedOn), 20),
            studentPhone: sanitizeStr(String(body.studentPhone || existingProfile?.studentPhone || ''), 30),
            address: sanitizeStr(String(body.address || existingProfile?.address || ''), 300),
            state: sanitizeStr(String(body.state || existingProfile?.state || ''), 80),
            district: sanitizeStr(String(body.district || existingProfile?.district || ''), 80),
            villageCity: sanitizeStr(String(body.villageCity || existingProfile?.villageCity || ''), 80),
            guardianName: sanitizeStr(String(body.guardianName || existingProfile?.guardianName || ''), 120),
            altPhone: sanitizeStr(String(body.altPhone || existingProfile?.altPhone || ''), 30),
            emergencyPhone: sanitizeStr(String(body.emergencyPhone || existingProfile?.emergencyPhone || ''), 30),
            parentAddress: sanitizeStr(String(body.parentAddress || existingProfile?.parentAddress || ''), 300),
            academicYear: sanitizeStr(String(body.academicYear || existingProfile?.academicYear || student!.session || '2026-27'), 20),
            documents: initialDoc
              ? [initialDoc, ...(existingProfile?.documents || [])].slice(0, 30)
              : existingProfile?.documents || [],
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          if (pIdx >= 0) profiles[pIdx] = nextProfile;
          else profiles.push(nextProfile);

          // Step A: Sync billing immediately so admission cycle installment(s) exist
          const preHostel = { ...cur, allocations, profiles, feeSettings: settingsNow };
          const preSync = syncHostelBillingEngine(preHostel, today, actor.name);
          let installments = preSync.installments;
          let payments = [...(cur.payments || [])];
          let nextSettings = { ...settingsNow };
          let initialReceipt: HostelPaymentTransaction | null = null;
          let fees = [...cur.fees];
          const auditLogs = [
            makeHostelAudit(
              actor,
              'Hostel Admission',
              `Admitted ${student!.name} (${student!.admissionNo}) to ${hostelName} Room ${roomNo} (${bedNo}) on ${admittedOn} @ ₹${monthlyHostelFee}/mo.`,
              { id: student!.id, name: student!.name }
            ),
            ...(cur.auditLogs || []),
          ];

          // Step B: Optional initial payment on admission
          if (initialPayAmount > 0) {
            const stuInsts = installments
              .filter((i) => i.studentId === student!.id && i.pendingAmount > 0)
              .sort((a, b) => a.periodStart.localeCompare(b.periodStart) || a.cycleIndex - b.cycleIndex);

            const totalDueBefore = roundMoney(stuInsts.reduce((s, i) => s + i.pendingAmount, 0));
            const totalFeeSnap = roundMoney(
              installments
                .filter((i) => i.studentId === student!.id)
                .reduce((s, i) => s + i.netAmount, 0)
            );
            const allocList: HostelPaymentAllocation[] = [];
            let rem = initialPayAmount;
            for (const inst of stuInsts) {
              if (rem <= 0) break;
              const take = roundMoney(Math.min(rem, inst.pendingAmount));
              if (take > 0) {
                allocList.push({
                  installmentId: inst.id,
                  monthLabel: inst.monthLabel,
                  amountAllocated: take,
                });
                rem = roundMoney(rem - take);
              }
            }
            if (rem > 0 && stuInsts.length > 0) {
              // Overpayment/advance allocated onto latest installment if needed
              allocList[allocList.length - 1].amountAllocated = roundMoney(
                allocList[allocList.length - 1].amountAllocated + rem
              );
            }

            const year = today.slice(0, 4);
            const seq = Math.max(1, Number(nextSettings.receiptNextNumber) || 1001);
            const receiptNo = `${nextSettings.receiptPrefix || 'SVN-HST'}-${year}-${seq}`;
            nextSettings = { ...nextSettings, receiptNextNumber: seq + 1 };

            initialReceipt = {
              id: makeSafeId('hpay'),
              receiptNo,
              studentId: student!.id,
              allocationId: allocation.id,
              studentName: student!.name,
              admissionNo: student!.admissionNo,
              className: student!.className,
              roomNo: allocation.roomNo,
              amount: initialPayAmount,
              paymentDate: admittedOn,
              method: initialPayMethod,
              transactionRef: initialPayRef,
              receivedBy: actor.name,
              receivedById: actor.id,
              notes: 'Initial Payment at Hostel Admission',
              allocations: allocList,
              totalFeeSnapshot: totalFeeSnap,
              previousOutstanding: totalDueBefore,
              remainingBalance: Math.max(0, roundMoney(totalDueBefore - initialPayAmount)),
              createdAt: nowLabel(),
            };
            payments = [initialReceipt, ...payments];

            const postSync = syncHostelBillingEngine(
              { ...preHostel, installments, payments, feeSettings: nextSettings },
              today,
              actor.name
            );
            installments = postSync.installments;

            // Mirror to legacy hostel.fees for backward compatibility
            const lfIdx = fees.findIndex((f) => f.studentId === student!.id);
            const legacyPay: HostelFeePayment = {
              id: initialReceipt.id,
              amount: initialPayAmount,
              date: admittedOn,
              monthLabel: allocList[0]?.monthLabel || 'Hostel Admission Fee',
              mode: initialPayMethod,
              receiptNo,
              note: initialReceipt.notes,
              recordedBy: actor.name,
              recordedAt: initialReceipt.createdAt,
            };
            if (lfIdx >= 0) {
              const prevLf = fees[lfIdx];
              const nextP = [legacyPay, ...prevLf.payments];
              fees[lfIdx] = {
                ...prevLf,
                monthlyFee: monthlyHostelFee,
                paidAmount: roundMoney(nextP.reduce((s, p) => s + p.amount, 0)),
                payments: nextP,
                updatedAt: nowLabel(),
              };
            } else {
              fees.push({
                studentId: student!.id,
                monthlyFee: monthlyHostelFee,
                annualDue: monthlyHostelFee * 12,
                discount: 0,
                paidAmount: initialPayAmount,
                payments: [legacyPay],
                updatedAt: nowLabel(),
              });
            }

            auditLogs.unshift(
              makeHostelAudit(
                actor,
                'Collected Initial Hostel Fee',
                `Receipt ${receiptNo}: Collected ₹${initialPayAmount} (${initialPayMethod}) from ${student!.name}.`,
                { id: student!.id, name: student!.name }
              )
            );
          }

          const nextHostel = {
            ...preHostel,
            installments,
            payments,
            fees,
            feeSettings: nextSettings,
            auditLogs: auditLogs.slice(0, 600),
          };
          return {
            next: nextHostel,
            result: { student: student!, allocation, profile: nextProfile, initialReceipt, hostel: nextHostel },
          };
        });

        await mirrorHostelAllocationToSql(allocation);
        await setStudentType(student.id, 'Hostel').catch(() => {});
        await appendActivityLog(
          actor.name,
          'Admitted Hostel Student',
          'Hostel',
          `Admitted ${student.name} (${student.className}) to ${hostelName} Room ${roomNo} (${bedNo}) from ${admittedOn} @ ₹${monthlyHostelFee}/mo.`
        );
        res.json(result);
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/admit', err);
      }
    }
  );

  app.post(
    '/api/hostel/allocations/:id/leave',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const body = req.body ?? {};
        const vacatedOn = isValidIsoDate(String(body.vacatedOn || ''))
          ? String(body.vacatedOn)
          : todayIsoDate();
        const leavingReason = sanitizeStr(String(body.leavingReason || 'Completed / Left Hostel'), 240);

        const result = await mutateHostelData((cur) => {
          const idx = cur.allocations.findIndex((a) => a.id === id);
          if (idx < 0) return { next: cur, result: null };
          const prev = cur.allocations[idx];
          const updatedAlloc: HostelAllocation = {
            ...prev,
            status: 'Vacated',
            vacatedOn,
            leavingReason,
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          const allocations = [...cur.allocations];
          allocations[idx] = updatedAlloc;

          // Re-sync billing engine so future cycles after leaving date are stopped while preserving history
          const synced = syncHostelBillingEngine({ ...cur, allocations }, todayIsoDate(), actor.name);
          const finalOutstanding = roundMoney(
            synced.installments
              .filter((i) => i.allocationId === prev.id)
              .reduce((s, i) => s + i.pendingAmount, 0)
          );
          allocations[idx] = { ...updatedAlloc, finalOutstandingOnLeave: finalOutstanding };

          const auditLogs = [
            makeHostelAudit(
              actor,
              'Recorded Hostel Leaving',
              `${prev.studentName} left Room ${prev.roomNo} on ${vacatedOn}. Final Outstanding: ₹${finalOutstanding}. Reason: ${leavingReason}`,
              { id: prev.studentId, name: prev.studentName }
            ),
            ...(cur.auditLogs || []),
          ].slice(0, 600);

          const next = {
            ...cur,
            allocations,
            installments: synced.installments,
            auditLogs,
          };
          return { next, result: { allocation: allocations[idx], finalOutstanding, hostel: next } };
        });

        if (!result) {
          res.status(404).json({ error: 'Hostel allocation not found.' });
          return;
        }
        await mirrorHostelAllocationToSql(result.allocation);
        await setStudentType(result.allocation.studentId, 'School').catch(() => {});
        await appendActivityLog(
          actor.name,
          'Recorded Hostel Leaving',
          'Hostel',
          `${result.allocation.studentName} vacated Room ${result.allocation.roomNo} on ${vacatedOn} (Final Pending: ₹${result.finalOutstanding}).`
        );
        res.json(result);
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/allocations/:id/leave', err);
      }
    }
  );

  app.post(
    '/api/hostel/allocations/:id/fee-rate',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        if (!hasUserPermission(actor, 'edit') && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
          res.status(403).json({ error: 'Edit permission is required to modify monthly hostel fee rates.' });
          return;
        }
        const id = sanitizeStr(String(req.params.id || ''), 80);
        const body = req.body ?? {};
        const monthlyFee = sanitizeAmount(body.monthlyFee);
        const effectiveDate = isValidIsoDate(String(body.effectiveDate || ''))
          ? String(body.effectiveDate)
          : todayIsoDate();
        const note = sanitizeStr(String(body.note || 'Monthly Fee Rate Updated'), 200);

        const result = await mutateHostelData((cur) => {
          const idx = cur.allocations.findIndex((a) => a.id === id);
          if (idx < 0) return { next: cur, result: null };
          const prev = cur.allocations[idx];
          const prevHistory = Array.isArray(prev.feeHistory) && prev.feeHistory.length > 0
            ? [...prev.feeHistory]
            : [
                {
                  monthlyFee: prev.monthlyHostelFee,
                  effectiveDate: prev.admittedOn,
                  note: 'Original Admission Rate',
                  updatedBy: prev.updatedBy || 'System',
                  updatedAt: prev.updatedAt || nowLabel(),
                },
              ];
          const nextHistory = [
            ...prevHistory.filter((h) => h.effectiveDate !== effectiveDate),
            {
              monthlyFee,
              effectiveDate,
              note,
              updatedBy: actor.name,
              updatedAt: nowLabel(),
            },
          ].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

          const updated: HostelAllocation = {
            ...prev,
            monthlyHostelFee: monthlyFee,
            feeHistory: nextHistory,
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          const allocations = [...cur.allocations];
          allocations[idx] = updated;

          // NOTE: Previously generated installments keep their historical baseFee intact!
          const auditLogs = [
            makeHostelAudit(
              actor,
              'Updated Student Monthly Hostel Fee',
              `Changed monthly fee for ${prev.studentName} from ₹${prev.monthlyHostelFee} to ₹${monthlyFee} effective ${effectiveDate} (past bills preserved).`,
              { id: prev.studentId, name: prev.studentName }
            ),
            ...(cur.auditLogs || []),
          ].slice(0, 600);

          const next = { ...cur, allocations, auditLogs };
          return { next, result: { allocation: updated, hostel: next } };
        });

        if (!result) {
          res.status(404).json({ error: 'Hostel allocation not found.' });
          return;
        }
        await mirrorHostelAllocationToSql(result.allocation);
        res.json(result);
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/allocations/:id/fee-rate', err);
      }
    }
  );

  app.put(
    '/api/hostel/profiles/:studentId',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        if (!hasUserPermission(actor, 'edit') && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
          res.status(403).json({ error: 'Edit permission is required to update student profiles.' });
          return;
        }
        const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
        const existingStudent = await getStudentById(studentId);
        if (!existingStudent) {
          res.status(404).json({ error: 'Student not found in Common Student Database.' });
          return;
        }
        const body = req.body ?? {};

        // Update core common student fields WITHOUT breaking school links or financial history
        const updatedStudent: StudentRecord = {
          ...existingStudent,
          name: body.name ? sanitizeStr(String(body.name), 120) : existingStudent.name,
          className: body.className ? normalizeClassName(String(body.className)) : existingStudent.className,
          section: body.section ? sanitizeStr(String(body.section), 10).toUpperCase() : existingStudent.section,
          rollNo: body.rollNo !== undefined ? sanitizeStr(String(body.rollNo), 20) : existingStudent.rollNo,
          admissionNo: body.admissionNo ? sanitizeStr(String(body.admissionNo), 40) : existingStudent.admissionNo,
          fatherName: body.fatherName !== undefined ? sanitizeStr(String(body.fatherName), 120) : existingStudent.fatherName,
          motherName: body.motherName !== undefined ? sanitizeStr(String(body.motherName), 120) : existingStudent.motherName,
          phone: body.phone !== undefined ? sanitizeStr(String(body.phone), 30) : existingStudent.phone,
          gender:
            body.gender === 'Male' || body.gender === 'Female' || body.gender === 'Other'
              ? body.gender
              : existingStudent.gender,
          session: body.academicYear ? sanitizeStr(String(body.academicYear), 20) : existingStudent.session,
          status: body.status === 'Inactive' ? 'Inactive' : body.status === 'Active' ? 'Active' : existingStudent.status,
          updatedAt: nowLabel(),
        };
        await upsertStudent(updatedStudent);

        const rawPhotoCandidate =
          body.photoDataUrl !== undefined ? sanitizeImageDataUrl(body.photoDataUrl) : undefined;
        const photoCandidate =
          rawPhotoCandidate !== undefined
            ? rawPhotoCandidate
              ? await persistImageToTurso(rawPhotoCandidate, {
                  category: 'hostel_photo',
                  ownerRef: studentId,
                  fileName: sanitizeStr(updatedStudent.name || 'hostel-student', 60),
                  isPrivate: false,
                })
              : ''
            : undefined;

        const result = await mutateHostelData((cur) => {
          const profiles = [...(cur.profiles || [])];
          const idx = profiles.findIndex((p) => p.studentId === studentId);
          const prev = idx >= 0 ? profiles[idx] : { studentId, documents: [] };
          const nextProfile: HostelStudentProfileExtra = {
            ...prev,
            studentId,
            photoDataUrl: photoCandidate !== undefined ? photoCandidate : prev.photoDataUrl,
            dob: body.dob !== undefined ? sanitizeStr(String(body.dob), 20) : prev.dob,
            bloodGroup: body.bloodGroup !== undefined ? sanitizeStr(String(body.bloodGroup), 12) : prev.bloodGroup,
            admissionDate:
              body.admissionDate !== undefined ? sanitizeStr(String(body.admissionDate), 20) : prev.admissionDate,
            studentPhone:
              body.studentPhone !== undefined ? sanitizeStr(String(body.studentPhone), 30) : prev.studentPhone,
            address: body.address !== undefined ? sanitizeStr(String(body.address), 300) : prev.address,
            state: body.state !== undefined ? sanitizeStr(String(body.state), 80) : prev.state,
            district: body.district !== undefined ? sanitizeStr(String(body.district), 80) : prev.district,
            villageCity:
              body.villageCity !== undefined ? sanitizeStr(String(body.villageCity), 80) : prev.villageCity,
            guardianName:
              body.guardianName !== undefined ? sanitizeStr(String(body.guardianName), 120) : prev.guardianName,
            altPhone: body.altPhone !== undefined ? sanitizeStr(String(body.altPhone), 30) : prev.altPhone,
            emergencyPhone:
              body.emergencyPhone !== undefined ? sanitizeStr(String(body.emergencyPhone), 30) : prev.emergencyPhone,
            parentAddress:
              body.parentAddress !== undefined ? sanitizeStr(String(body.parentAddress), 300) : prev.parentAddress,
            academicYear:
              body.academicYear !== undefined ? sanitizeStr(String(body.academicYear), 20) : prev.academicYear,
            documents: prev.documents || [],
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          if (idx >= 0) profiles[idx] = nextProfile;
          else profiles.push(nextProfile);

          // Keep allocation display name/class/guardianPhone synced
          const allocations = cur.allocations.map((a) =>
            a.studentId === studentId
              ? {
                  ...a,
                  studentName: updatedStudent.name,
                  className: updatedStudent.className,
                  section: updatedStudent.section,
                  rollNo: updatedStudent.rollNo,
                  guardianPhone: updatedStudent.phone || a.guardianPhone,
                  hostelName:
                    body.hostelName && a.status === 'Active'
                      ? sanitizeStr(String(body.hostelName), 80)
                      : a.hostelName,
                  roomNo:
                    body.roomNo && a.status === 'Active' ? sanitizeStr(String(body.roomNo), 40) : a.roomNo,
                  bedNo:
                    body.bedNo && a.status === 'Active' ? sanitizeStr(String(body.bedNo), 30) : a.bedNo,
                }
              : a
          );

          const auditLogs = [
            makeHostelAudit(
              actor,
              'Updated Student Profile',
              `Updated digital profile for ${updatedStudent.name} (${updatedStudent.admissionNo}). Financial history preserved.`,
              { id: updatedStudent.id, name: updatedStudent.name }
            ),
            ...(cur.auditLogs || []),
          ].slice(0, 600);

          const next = { ...cur, profiles, allocations, auditLogs };
          return { next, result: { student: updatedStudent, profile: nextProfile, hostel: next } };
        });

        await appendActivityLog(
          actor.name,
          'Updated Hostel Student Profile',
          'Hostel',
          `Updated profile & contact details for ${updatedStudent.name} (${updatedStudent.className}).`
        );
        res.json(result);
      } catch (err) {
        sendRouteError(res, 'PUT /api/hostel/profiles/:studentId', err);
      }
    }
  );

  app.post(
    '/api/hostel/profiles/:studentId/documents',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
        const student = await getStudentById(studentId);
        if (!student) {
          res.status(404).json({ error: 'Student not found.' });
          return;
        }
        const body = req.body ?? {};
        const parsed = sanitizeHostelDocumentDataUrl(body.dataUrl);
        if (!parsed) {
          res.status(400).json({ error: 'Only JPG, PNG, or PDF files up to 2.5 MB are allowed.' });
          return;
        }
        const validCats: HostelStudentDocument['category'][] = [
          'Photograph',
          'Admission Document',
          'Identity Document',
          'Other',
        ];
        const category = validCats.includes(body.category)
          ? (body.category as HostelStudentDocument['category'])
          : 'Other';
        const docFileName = sanitizeStr(String(body.fileName || 'document'), 120);
        const storedDocUrl = parsed.mimeType.startsWith('image/')
          ? await persistImageToTurso(parsed.dataUrl, {
              category: category === 'Photograph' ? 'hostel_photo' : 'hostel_document',
              ownerRef: studentId,
              fileName: docFileName,
              isPrivate: category !== 'Photograph',
            })
          : parsed.dataUrl;
        const doc: HostelStudentDocument = {
          id: makeSafeId('hdoc'),
          title: sanitizeStr(String(body.title || body.fileName || 'Document'), 120),
          category,
          fileName: docFileName,
          mimeType: parsed.mimeType,
          sizeBytes: Math.round((parsed.dataUrl.length * 3) / 4),
          dataUrl: storedDocUrl,
          uploadedBy: actor.name,
          uploadedAt: nowLabel(),
        };

        const result = await mutateHostelData((cur) => {
          const profiles = [...(cur.profiles || [])];
          const idx = profiles.findIndex((p) => p.studentId === studentId);
          const prev: HostelStudentProfileExtra =
            idx >= 0 ? profiles[idx] : { studentId, documents: [] };
          const updatedProfile: HostelStudentProfileExtra = {
            ...prev,
            photoDataUrl:
              category === 'Photograph' && parsed.mimeType.startsWith('image/')
                ? parsed.dataUrl
                : prev.photoDataUrl,
            documents: [doc, ...(prev.documents || [])].slice(0, 30),
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          if (idx >= 0) profiles[idx] = updatedProfile;
          else profiles.push(updatedProfile);

          const auditLogs = [
            makeHostelAudit(
              actor,
              'Uploaded Student Document',
              `Uploaded ${category} "${doc.title}" for ${student.name}.`,
              { id: student.id, name: student.name }
            ),
            ...(cur.auditLogs || []),
          ].slice(0, 600);

          const next = { ...cur, profiles, auditLogs };
          return { next, result: { document: doc, profile: updatedProfile, hostel: next } };
        });

        res.json(result);
      } catch (err) {
        sendRouteError(res, 'POST /api/hostel/profiles/:studentId/documents', err);
      }
    }
  );

  app.delete(
    '/api/hostel/profiles/:studentId/documents/:docId',
    requireAuth,
    requirePermission('manage_hostel'),
    async (req: AuthedErpRequest, res) => {
      try {
        const actor = req.authUser!;
        if (!hasUserPermission(actor, 'delete') && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
          res.status(403).json({ error: 'Delete permission is required to remove student documents.' });
          return;
        }
        const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
        const docId = sanitizeStr(String(req.params.docId || ''), 80);

        const result = await mutateHostelData((cur) => {
          const profiles = [...(cur.profiles || [])];
          const idx = profiles.findIndex((p) => p.studentId === studentId);
          if (idx < 0) return { next: cur, result: null };
          const prev = profiles[idx];
          const updatedProfile: HostelStudentProfileExtra = {
            ...prev,
            documents: (prev.documents || []).filter((d) => d.id !== docId),
            updatedBy: actor.name,
            updatedAt: nowLabel(),
          };
          profiles[idx] = updatedProfile;
          const next = { ...cur, profiles };
          return { next, result: { profile: updatedProfile, hostel: next } };
        });

        if (!result) {
          res.status(404).json({ error: 'Student profile not found.' });
          return;
        }
        res.json(result);
      } catch (err) {
        sendRouteError(res, 'DELETE /api/hostel/profiles/:studentId/documents/:docId', err);
      }
    }
  );

  app.post('/api/hostel/payments', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!hasUserPermission(actor, 'manage_hostel') && !hasUserPermission(actor, 'manage_fees')) {
        res.status(403).json({ error: 'Hostel or Fee management permission is required to collect payments.' });
        return;
      }
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found in Common Student Database.' });
        return;
      }

      const amount = sanitizeAmount(body.amount);
      if (amount <= 0) {
        res.status(400).json({ error: 'Payment amount must be greater than ₹0.' });
        return;
      }

      const paymentDate = isValidIsoDate(String(body.paymentDate || ''))
        ? String(body.paymentDate)
        : todayIsoDate();
      const method = sanitizePaymentMethod(body.method);
      const transactionRef = sanitizeStr(String(body.transactionRef || ''), 80);
      const notes = sanitizeStr(String(body.notes || ''), 240);
      const selectedInstallmentIds: string[] = Array.isArray(body.installmentIds)
        ? body.installmentIds.map((x: unknown) => sanitizeStr(String(x || ''), 120)).filter(Boolean)
        : [];

      const outcome = await mutateHostelData((cur) => {
        const today = todayIsoDate();
        const settingsNow: HostelFeeSettings = {
          ...DEFAULT_HOSTEL_FEE_SETTINGS,
          ...(cur.feeSettings || {}),
        };

        // Ensure installments are freshly synced before allocating payment
        const preSync = syncHostelBillingEngine(cur, today, actor.name);
        const allStudentInsts = preSync.installments
          .filter((i) => i.studentId === student.id)
          .sort((a, b) => a.periodStart.localeCompare(b.periodStart) || a.cycleIndex - b.cycleIndex);

        const activeOrLatestAlloc =
          cur.allocations.find((a) => a.studentId === student.id && a.status === 'Active') ||
          cur.allocations.find((a) => a.studentId === student.id);

        const totalFeeSnapshot = roundMoney(allStudentInsts.reduce((s, i) => s + i.netAmount, 0));
        const previousOutstanding = roundMoney(
          allStudentInsts.reduce((s, i) => s + i.pendingAmount, 0)
        );

        // Build target list: selected installments first (in chronological order), then remaining unpaid FIFO
        const unpaidInsts = allStudentInsts.filter((i) => i.pendingAmount > 0);
        const prioritized =
          selectedInstallmentIds.length > 0
            ? [
                ...unpaidInsts.filter((i) => selectedInstallmentIds.includes(i.id)),
                ...unpaidInsts.filter((i) => !selectedInstallmentIds.includes(i.id)),
              ]
            : unpaidInsts;

        const allocations: HostelPaymentAllocation[] = [];
        let remainingToAllocate = amount;
        for (const inst of prioritized) {
          if (remainingToAllocate <= 0) break;
          const take = roundMoney(Math.min(remainingToAllocate, inst.pendingAmount));
          if (take > 0) {
            allocations.push({
              installmentId: inst.id,
              monthLabel: inst.monthLabel,
              amountAllocated: take,
            });
            remainingToAllocate = roundMoney(remainingToAllocate - take);
          }
        }
        // If student pays advance above current due, credit onto latest installment
        if (remainingToAllocate > 0 && allStudentInsts.length > 0) {
          const latest = allStudentInsts[allStudentInsts.length - 1];
          const existingAlloc = allocations.find((a) => a.installmentId === latest.id);
          if (existingAlloc) {
            existingAlloc.amountAllocated = roundMoney(existingAlloc.amountAllocated + remainingToAllocate);
          } else {
            allocations.push({
              installmentId: latest.id,
              monthLabel: latest.monthLabel,
              amountAllocated: remainingToAllocate,
            });
          }
        }

        const seq = Math.max(1, Number(settingsNow.receiptNextNumber) || 1001);
        const receiptNo = `${settingsNow.receiptPrefix || 'SVN-HST'}-${paymentDate.slice(0, 4)}-${seq}`;
        const nextSettings: HostelFeeSettings = { ...settingsNow, receiptNextNumber: seq + 1 };

        const remainingBalance = Math.max(0, roundMoney(previousOutstanding - amount));
        const tx: HostelPaymentTransaction = {
          id: makeSafeId('hpay'),
          receiptNo,
          studentId: student.id,
          allocationId: activeOrLatestAlloc?.id || '',
          studentName: student.name,
          admissionNo: student.admissionNo,
          className: student.className,
          roomNo: activeOrLatestAlloc?.roomNo || '—',
          amount,
          paymentDate,
          method,
          transactionRef,
          receivedBy: actor.name,
          receivedById: actor.id,
          notes,
          allocations,
          totalFeeSnapshot,
          previousOutstanding,
          remainingBalance,
          createdAt: nowLabel(),
        };

        const payments = [tx, ...(cur.payments || [])];
        const postSync = syncHostelBillingEngine(
          { ...cur, installments: preSync.installments, payments, feeSettings: nextSettings },
          today,
          actor.name
        );

        // Mirror into legacy hostel.fees so legacy views/reports remain in sync
        const fees = [...cur.fees];
        const lfIdx = fees.findIndex((f) => f.studentId === student.id);
        const legacyPay: HostelFeePayment = {
          id: tx.id,
          amount: tx.amount,
          date: tx.paymentDate,
          monthLabel: allocations.map((a) => a.monthLabel.split('(')[0].trim()).join(', ') || 'Hostel Fee',
          mode: tx.method,
          receiptNo: tx.receiptNo,
          note: tx.notes,
          recordedBy: actor.name,
          recordedAt: tx.createdAt,
        };
        if (lfIdx >= 0) {
          const prevLf = fees[lfIdx];
          const nextP = [legacyPay, ...prevLf.payments].slice(0, 300);
          fees[lfIdx] = {
            ...prevLf,
            monthlyFee: activeOrLatestAlloc?.monthlyHostelFee || prevLf.monthlyFee,
            paidAmount: roundMoney(nextP.reduce((s, p) => s + p.amount, 0)),
            payments: nextP,
            updatedAt: nowLabel(),
          };
        } else {
          fees.push({
            studentId: student.id,
            monthlyFee: activeOrLatestAlloc?.monthlyHostelFee || settingsNow.defaultMonthlyFee,
            annualDue: (activeOrLatestAlloc?.monthlyHostelFee || settingsNow.defaultMonthlyFee) * 12,
            discount: 0,
            paidAmount: tx.amount,
            payments: [legacyPay],
            updatedAt: nowLabel(),
          });
        }

        const auditLogs = [
          makeHostelAudit(
            actor,
            'Collected Hostel Fee Payment',
            `Receipt ${receiptNo}: Received ₹${amount} via ${method} from ${student.name}. Previous Due: ₹${previousOutstanding} → Remaining: ₹${remainingBalance}.`,
            { id: student.id, name: student.name }
          ),
          ...(cur.auditLogs || []),
        ].slice(0, 600);

        const nextHostel = {
          ...cur,
          installments: postSync.installments,
          payments,
          fees,
          feeSettings: nextSettings,
          auditLogs,
        };
        return { next: nextHostel, result: { transaction: tx, hostel: nextHostel } };
      });

      await appendActivityLog(
        actor.name,
        'Collected Hostel Fee',
        'Hostel',
        `Receipt ${outcome.transaction.receiptNo}: ₹${amount} (${method}) from ${student.name} — Balance: ₹${outcome.transaction.remainingBalance}.`
      );
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/payments', err);
    }
  });

  app.post('/api/hostel/adjustments', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const canAdjust =
        actor.role === 'super_admin' ||
        actor.isDirectorOrPrincipal ||
        ((hasUserPermission(actor, 'manage_hostel') || hasUserPermission(actor, 'manage_fees')) &&
          hasUserPermission(actor, 'edit'));
      if (!canAdjust) {
        res.status(403).json({ error: 'Authorized edit permission is required to apply fee adjustments.' });
        return;
      }

      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const validTypes: HostelFeeAdjustment['type'][] = [
        'Discount',
        'Scholarship',
        'Late Fee Waiver',
        'Extra Charge',
        'Manual Adjustment',
      ];
      const type = validTypes.includes(body.type)
        ? (body.type as HostelFeeAdjustment['type'])
        : 'Discount';
      const rawAmt = Number(body.amount);
      if (!Number.isFinite(rawAmt) || rawAmt === 0 || Math.abs(rawAmt) > 1_000_000) {
        res.status(400).json({ error: 'Valid non-zero adjustment amount is required.' });
        return;
      }
      const reason = sanitizeStr(String(body.reason || ''), 240);
      if (!reason) {
        res.status(400).json({ error: 'Adjustment reason is required for audit trail.' });
        return;
      }

      type AdjustmentOutcome =
        | { error: string }
        | { adjustment: HostelFeeAdjustment; hostel: HostelModuleData };

      const outcome = await mutateHostelData<AdjustmentOutcome>((cur) => {
        const settingsNow = { ...DEFAULT_HOSTEL_FEE_SETTINGS, ...(cur.feeSettings || {}) };
        if (!settingsNow.allowFeeAdjustments && !actor.isDirectorOrPrincipal && actor.role !== 'super_admin') {
          return { next: cur, result: { error: 'Fee adjustments are disabled in Hostel Fee Settings.' } };
        }
        const installmentId = sanitizeStr(String(body.installmentId || ''), 120);
        const targetInst =
          (cur.installments || []).find((i) => i.id === installmentId && i.studentId === student.id) ||
          (cur.installments || [])
            .filter((i) => i.studentId === student.id)
            .sort((a, b) => b.periodStart.localeCompare(a.periodStart))[0];

        if (!targetInst) {
          return { next: cur, result: { error: 'No hostel fee installment found for this student.' } };
        }

        const adj: HostelFeeAdjustment = {
          id: makeSafeId('hadj'),
          studentId: student.id,
          allocationId: targetInst.allocationId,
          installmentId: targetInst.id,
          type,
          amount: roundMoney(rawAmt),
          reason,
          effectiveDate: isValidIsoDate(String(body.effectiveDate || ''))
            ? String(body.effectiveDate)
            : todayIsoDate(),
          createdBy: actor.name,
          createdAt: nowLabel(),
        };

        const adjustments = [adj, ...(cur.adjustments || [])];
        const synced = syncHostelBillingEngine({ ...cur, adjustments }, todayIsoDate(), actor.name);
        const auditLogs = [
          makeHostelAudit(
            actor,
            `Applied Hostel ${type}`,
            `${type} of ₹${Math.abs(adj.amount)} on ${targetInst.monthLabel} for ${student.name}. Reason: ${reason}`,
            { id: student.id, name: student.name }
          ),
          ...(cur.auditLogs || []),
        ].slice(0, 600);

        const next = { ...cur, adjustments, installments: synced.installments, auditLogs };
        return { next, result: { adjustment: adj, hostel: next } };
      });

      if ('error' in outcome) {
        res.status(400).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/adjustments', err);
    }
  });

  app.put('/api/hostel/settings', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const canConfigure =
        actor.role === 'super_admin' ||
        actor.isDirectorOrPrincipal ||
        hasUserPermission(actor, 'manage_settings') ||
        (hasUserPermission(actor, 'manage_hostel') && hasUserPermission(actor, 'edit'));
      if (!canConfigure) {
        res.status(403).json({ error: 'Admin or Hostel Settings permission is required.' });
        return;
      }

      const body = req.body ?? {};
      const outcome = await mutateHostelData((cur) => {
        const prev = { ...DEFAULT_HOSTEL_FEE_SETTINGS, ...(cur.feeSettings || {}) };
        const validMethods: HostelPaymentMethod[] = ['Cash', 'UPI', 'Bank Transfer', 'Other'];
        const enabledMethods = Array.isArray(body.enabledPaymentMethods)
          ? (body.enabledPaymentMethods.filter((m: unknown) =>
              validMethods.includes(m as HostelPaymentMethod)
            ) as HostelPaymentMethod[])
          : prev.enabledPaymentMethods;

        const nextSettings: HostelFeeSettings = {
          defaultMonthlyFee:
            body.defaultMonthlyFee !== undefined
              ? sanitizeAmount(body.defaultMonthlyFee)
              : prev.defaultMonthlyFee,
          billingMode: 'admission_date',
          autoGenerateEnabled:
            body.autoGenerateEnabled !== undefined
              ? Boolean(body.autoGenerateEnabled)
              : prev.autoGenerateEnabled,
          gracePeriodDays:
            body.gracePeriodDays !== undefined
              ? clampNum(Number(body.gracePeriodDays), 0, 60)
              : prev.gracePeriodDays,
          lateFeeEnabled:
            body.lateFeeEnabled !== undefined ? Boolean(body.lateFeeEnabled) : prev.lateFeeEnabled,
          lateFeeType: body.lateFeeType === 'per_day' ? 'per_day' : body.lateFeeType === 'fixed' ? 'fixed' : prev.lateFeeType,
          lateFeeAmount:
            body.lateFeeAmount !== undefined ? sanitizeAmount(body.lateFeeAmount) : prev.lateFeeAmount,
          discountEnabled:
            body.discountEnabled !== undefined ? Boolean(body.discountEnabled) : prev.discountEnabled,
          maxDiscountPercent:
            body.maxDiscountPercent !== undefined
              ? clampNum(Number(body.maxDiscountPercent), 0, 100)
              : prev.maxDiscountPercent,
          scholarshipEnabled:
            body.scholarshipEnabled !== undefined
              ? Boolean(body.scholarshipEnabled)
              : prev.scholarshipEnabled,
          allowFeeAdjustments:
            body.allowFeeAdjustments !== undefined
              ? Boolean(body.allowFeeAdjustments)
              : prev.allowFeeAdjustments,
          enabledPaymentMethods: enabledMethods.length > 0 ? enabledMethods : ['Cash', 'UPI'],
          receiptPrefix:
            sanitizeStr(String(body.receiptPrefix || prev.receiptPrefix || 'SVN-HST'), 24) || 'SVN-HST',
          receiptNextNumber:
            body.receiptNextNumber !== undefined
              ? Math.max(prev.receiptNextNumber, Math.floor(Number(body.receiptNextNumber) || 1001))
              : prev.receiptNextNumber,
          financialYear:
            sanitizeStr(String(body.financialYear || prev.financialYear || '2026-27'), 20) || '2026-27',
          reminderDaysBefore:
            body.reminderDaysBefore !== undefined
              ? clampNum(Number(body.reminderDaysBefore), 0, 30)
              : prev.reminderDaysBefore,
          stopBillingOnLeave:
            body.stopBillingOnLeave !== undefined
              ? Boolean(body.stopBillingOnLeave)
              : prev.stopBillingOnLeave,
          currencySymbol: sanitizeStr(String(body.currencySymbol || prev.currencySymbol || '₹'), 6) || '₹',
          currencyCode: sanitizeStr(String(body.currencyCode || prev.currencyCode || 'INR'), 8) || 'INR',
          whatsappTemplate:
            sanitizeStr(String(body.whatsappTemplate || prev.whatsappTemplate), 600) ||
            DEFAULT_HOSTEL_FEE_SETTINGS.whatsappTemplate,
          whatsappApiEnabled: false, // Only enabled when real Business API credentials are integrated
          updatedBy: actor.name,
          updatedAt: nowLabel(),
        };

        const synced = syncHostelBillingEngine(
          { ...cur, feeSettings: nextSettings },
          todayIsoDate(),
          actor.name
        );
        const auditLogs = [
          makeHostelAudit(
            actor,
            'Updated Hostel Fee Settings',
            `Default Fee: ₹${nextSettings.defaultMonthlyFee}, Grace: ${nextSettings.gracePeriodDays}d, Late Fee: ${
              nextSettings.lateFeeEnabled ? `₹${nextSettings.lateFeeAmount} (${nextSettings.lateFeeType})` : 'Off'
            }, Receipt Prefix: ${nextSettings.receiptPrefix}.`
          ),
          ...(cur.auditLogs || []),
        ].slice(0, 600);

        const next = {
          ...cur,
          feeSettings: nextSettings,
          installments: synced.installments,
          auditLogs,
        };
        return { next, result: { feeSettings: nextSettings, hostel: next } };
      });

      await appendActivityLog(
        actor.name,
        'Updated Hostel Fee Settings',
        'Hostel',
        `Updated hostel fee billing & receipt rules (FY ${outcome.feeSettings.financialYear}).`
      );
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'PUT /api/hostel/settings', err);
    }
  });

  app.post('/api/hostel/reminders', requireAuth, async (req: AuthedErpRequest, res) => {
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

      const channel: HostelFeeReminder['channel'] =
        body.channel === 'Phone Call'
          ? 'Phone Call'
          : body.channel === 'In-Person'
            ? 'In-Person'
            : 'WhatsApp Web (Manual)';

      // Honest delivery status: NEVER falsely claim API confirmation when using manual wa.me links
      const deliveryStatus: HostelFeeReminder['deliveryStatus'] =
        channel === 'WhatsApp Web (Manual)' ? 'Opened in WhatsApp (Manual Send)' : 'Logged Only';

      const reminder: HostelFeeReminder = {
        id: makeSafeId('hrem'),
        studentId: student.id,
        studentName: student.name,
        phone: sanitizeStr(String(body.phone || student.phone || ''), 30),
        channel,
        deliveryStatus,
        pendingAmount: sanitizeAmount(body.pendingAmount),
        feeMonth: sanitizeStr(String(body.feeMonth || ''), 80),
        dueDate: sanitizeStr(String(body.dueDate || todayIsoDate()), 20),
        message: sanitizeStr(String(body.message || ''), 800),
        sentBy: actor.name,
        sentAt: nowLabel(),
      };

      const outcome = await mutateHostelData((cur) => {
        const reminders = [reminder, ...(cur.reminders || [])].slice(0, 600);
        const auditLogs = [
          makeHostelAudit(
            actor,
            'Logged Fee Reminder',
            `${channel} reminder for ${student.name} (Pending: ₹${reminder.pendingAmount}) — Status: ${deliveryStatus}.`,
            { id: student.id, name: student.name }
          ),
          ...(cur.auditLogs || []),
        ].slice(0, 600);
        const next = { ...cur, reminders, auditLogs };
        return { next, result: { reminder, hostel: next } };
      });

      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/hostel/reminders', err);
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

  // =========================================================================
  // SCHOOL FEE MANAGEMENT (MONTHLY BILLS, EXTERNAL FEES, PAYMENTS, LEDGER)
  // =========================================================================

  const canManageSchoolFees = (actor: AuthUser): boolean =>
    actor.role === 'super_admin' ||
    Boolean(actor.isDirectorOrPrincipal) ||
    isSuperDesignation(actor.designation) ||
    hasUserPermission(actor, 'manage_fees');

  const ALLOWED_FEE_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];

  app.get('/api/school-fees', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const schoolFees = await getSchoolFeeData();
      res.json({ schoolFees });
    } catch (err) {
      sendRouteError(res, 'GET /api/school-fees', err);
    }
  });

  app.post('/api/school-fees/bills/generate', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const session = sanitizeStr(String(body.session || ''), 30) || DEFAULT_SCHOOL_FEE_SETTINGS.defaultSession;
      const rawMonths: string[] = Array.isArray(body.months)
        ? body.months.map((m: unknown) => sanitizeStr(String(m || ''), 30)).filter(Boolean)
        : body.month
          ? [sanitizeStr(String(body.month || ''), 30)].filter(Boolean)
          : [];
      if (rawMonths.length === 0) {
        res.status(400).json({ error: 'Please select at least one month to generate a bill.' });
        return;
      }
      const billDate = isValidIsoDate(String(body.billDate || '')) ? String(body.billDate) : todayIsoDate();
      const dueDate = isValidIsoDate(String(body.dueDate || '')) ? String(body.dueDate) : undefined;
      const notes = sanitizeStr(String(body.notes || ''), 240);
      const mode: 'single' | 'class' | 'all' =
        body.mode === 'class' ? 'class' : body.mode === 'all' ? 'all' : 'single';
      const targetClass = body.className ? normalizeClassName(String(body.className)) : '';
      const targetStudentId = sanitizeStr(String(body.studentId || ''), 120);
      const customFeeDue =
        body.feeDueOverride !== undefined && body.feeDueOverride !== null && body.feeDueOverride !== ''
          ? Number(body.feeDueOverride)
          : null;
      const combineSelectedMonths = Boolean(body.combineSelectedMonths);
      const carryForwardRequested = body.carryForwardPreviousBalance;

      const [allStudents, classFees] = await Promise.all([listStudents(), listClassFees()]);
      const classFeeMap = new Map<string, number>();
      for (const cf of classFees) {
        classFeeMap.set(normalizeClassName(cf.className), Number(cf.monthlyFee) || 0);
      }

      let targets = allStudents;
      if (mode === 'single') {
        targets = allStudents.filter((s) => s.id === targetStudentId);
        if (targets.length === 0) {
          res.status(404).json({ error: 'Selected student not found.' });
          return;
        }
      } else if (mode === 'class') {
        if (!targetClass) {
          res.status(400).json({ error: 'Please select a class for bulk bill generation.' });
          return;
        }
        targets = allStudents.filter((s) => normalizeClassName(s.className) === targetClass);
      }

      if (targets.length === 0) {
        res.status(400).json({ error: 'No matching students found for bill generation.' });
        return;
      }

      type GenerateOutcome =
        | { error: string }
        | { createdCount: number; skippedCount: number; createdBills: SchoolMonthlyBill[]; schoolFees: SchoolFeeModuleData };

      const outcome = await mutateSchoolFeeData<GenerateOutcome>((cur) => {
        const prefix = cur.settings.monthlyBillPrefix || DEFAULT_SCHOOL_FEE_SETTINGS.monthlyBillPrefix;
        const shouldCarry =
          typeof carryForwardRequested === 'boolean'
            ? carryForwardRequested
            : cur.settings.carryForwardPreviousBalance;

        const nextBills = [...cur.monthlyBills];
        const createdBills: SchoolMonthlyBill[] = [];
        let skippedCount = 0;

        for (const student of targets) {
          const normClass = normalizeClassName(student.className);
          const override = cur.settings.studentMonthlyOverrides?.[student.id];
          const baseMonthlyRate =
            override !== undefined && Number.isFinite(Number(override))
              ? Math.max(0, Number(override))
              : classFeeMap.get(normClass) || 0;

          const monthBatches: string[][] = combineSelectedMonths ? [rawMonths] : rawMonths.map((m) => [m]);

          for (const batch of monthBatches) {
            const monthLabel = batch.join(', ');
            const alreadyExists = nextBills.some(
              (b) =>
                b.studentId === student.id &&
                b.session === session &&
                (b.month.toLowerCase() === monthLabel.toLowerCase() ||
                  batch.every((m) => b.months.some((bm) => bm.toLowerCase() === m.toLowerCase())))
            );
            if (alreadyExists) {
              skippedCount += 1;
              continue;
            }

            const feeDue =
              mode === 'single' && customFeeDue !== null && Number.isFinite(customFeeDue) && customFeeDue >= 0
                ? roundFeeMoney(Math.min(10_000_000, customFeeDue))
                : roundFeeMoney(baseMonthlyRate * batch.length);

            if (feeDue <= 0 && mode !== 'single') {
              skippedCount += 1;
              continue;
            }

            // Compute unpaid previous balance snapshot for this student in this session
            let prevBal = 0;
            if (shouldCarry) {
              const existingStudentBills = nextBills.filter(
                (b) => b.studentId === student.id && b.session === session && b.remainingBalance > 0
              );
              prevBal = roundFeeMoney(existingStudentBills.reduce((s, b) => s + b.remainingBalance, 0));
            }
            const totalAmountDue = roundFeeMoney(feeDue + prevBal);

            const bill: SchoolMonthlyBill = {
              id: makeSafeId('sfb'),
              billNo: generateFeeCode(prefix, billDate),
              studentId: student.id,
              studentName: student.name,
              admissionNo: student.admissionNo || student.rollNo || '',
              className: normClass,
              session,
              month: monthLabel,
              months: [...batch],
              billDate,
              dueDate,
              feeDue,
              previousBalance: prevBal,
              totalAmountDue,
              amountPaid: 0,
              remainingBalance: totalAmountDue,
              status: totalAmountDue <= 0 ? 'Paid' : 'Pending',
              notes,
              createdBy: actor.name,
              createdAt: nowLabel(),
            };
            nextBills.unshift(bill);
            createdBills.push(bill);
          }
        }

        const next = recalcSchoolFeeModule({ ...cur, monthlyBills: nextBills });
        return {
          next,
          result: {
            createdCount: createdBills.length,
            skippedCount,
            createdBills,
            schoolFees: next,
          },
        };
      });

      if ('error' in outcome) {
        res.status(400).json({ error: outcome.error });
        return;
      }

      await appendActivityLog(
        actor.name,
        'Generated School Fee Bills',
        'Fees',
        `Created ${outcome.createdCount} bill(s) for ${rawMonths.join(', ')} (${session})`
      );
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/bills/generate', err);
    }
  });

  app.delete('/api/school-fees/bills/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      type DelBillOutcome = { error: string; status: number } | { ok: true; schoolFees: SchoolFeeModuleData };
      const outcome = await mutateSchoolFeeData<DelBillOutcome>((cur) => {
        const bill = cur.monthlyBills.find((b) => b.id === id);
        if (!bill) return { next: cur, result: { error: 'Bill not found.', status: 404 } };
        const hasConfirmed = cur.payments.some(
          (p) => p.billKind === 'monthly' && p.billId === id && p.status === 'Confirmed'
        );
        if (hasConfirmed) {
          return {
            next: cur,
            result: { error: 'Void confirmed payments on this bill before deleting it.', status: 400 },
          };
        }
        const next = recalcSchoolFeeModule({
          ...cur,
          monthlyBills: cur.monthlyBills.filter((b) => b.id !== id),
        });
        return { next, result: { ok: true, schoolFees: next } };
      });
      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'DELETE /api/school-fees/bills/:id', err);
    }
  });

  app.post('/api/school-fees/external-fees', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const items: SchoolExternalFeeItem[] = rawItems
        .map((it: Record<string, unknown>) => {
          const name = sanitizeStr(String(it?.name || ''), 100);
          const amount = roundFeeMoney(Math.max(0, Math.min(10_000_000, Number(it?.amount) || 0)));
          const quantity = Math.max(1, Math.min(100, Math.round(Number(it?.quantity) || 1)));
          return {
            id: sanitizeStr(String(it?.id || ''), 80) || makeSafeId('exti'),
            name,
            amount,
            quantity,
          };
        })
        .filter((it: SchoolExternalFeeItem) => it.name && it.amount > 0);

      if (items.length === 0) {
        res.status(400).json({ error: 'Add at least one external fee item with amount > ₹0.' });
        return;
      }

      const date = isValidIsoDate(String(body.date || '')) ? String(body.date) : todayIsoDate();
      const session = sanitizeStr(String(body.session || ''), 30) || DEFAULT_SCHOOL_FEE_SETTINGS.defaultSession;
      const notes = sanitizeStr(String(body.notes || ''), 240);
      const totalAmount = roundFeeMoney(items.reduce((s, it) => s + it.amount * (it.quantity || 1), 0));
      const itemsSummary = items.map((it) => it.name).join(', ');

      const outcome = await mutateSchoolFeeData<{ bill: SchoolExternalFeeBill; schoolFees: SchoolFeeModuleData }>((cur) => {
        const prefix = cur.settings.externalBillPrefix || DEFAULT_SCHOOL_FEE_SETTINGS.externalBillPrefix;
        const bill: SchoolExternalFeeBill = {
          id: makeSafeId('sfx'),
          billNo: generateFeeCode(prefix, date),
          studentId: student.id,
          studentName: student.name,
          admissionNo: student.admissionNo || student.rollNo || '',
          className: normalizeClassName(student.className),
          session,
          date,
          items,
          itemsSummary,
          totalAmount,
          paidAmount: 0,
          balanceAmount: totalAmount,
          status: totalAmount <= 0 ? 'Paid' : 'Pending',
          notes,
          createdBy: actor.name,
          createdAt: nowLabel(),
        };
        const next = recalcSchoolFeeModule({
          ...cur,
          externalBills: [bill, ...cur.externalBills],
        });
        return { next, result: { bill, schoolFees: next } };
      });

      await appendActivityLog(
        actor.name,
        'Created External Fee Bill',
        'Fees',
        `${outcome.bill.billNo} · ${student.name} · ${itemsSummary} (₹${totalAmount})`
      );
      res.status(201).json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/external-fees', err);
    }
  });

  app.put('/api/school-fees/external-fees/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      const body = req.body ?? {};
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const items: SchoolExternalFeeItem[] = rawItems
        .map((it: Record<string, unknown>) => {
          const name = sanitizeStr(String(it?.name || ''), 100);
          const amount = roundFeeMoney(Math.max(0, Math.min(10_000_000, Number(it?.amount) || 0)));
          const quantity = Math.max(1, Math.min(100, Math.round(Number(it?.quantity) || 1)));
          return {
            id: sanitizeStr(String(it?.id || ''), 80) || makeSafeId('exti'),
            name,
            amount,
            quantity,
          };
        })
        .filter((it: SchoolExternalFeeItem) => it.name && it.amount > 0);

      if (items.length === 0) {
        res.status(400).json({ error: 'External fee bill must have at least one item with amount > ₹0.' });
        return;
      }
      const totalAmount = roundFeeMoney(items.reduce((s, it) => s + it.amount * (it.quantity || 1), 0));
      const itemsSummary = items.map((it) => it.name).join(', ');

      type UpdateExtOutcome =
        | { error: string; status: number }
        | { bill: SchoolExternalFeeBill; schoolFees: SchoolFeeModuleData };

      const outcome = await mutateSchoolFeeData<UpdateExtOutcome>((cur) => {
        const idx = cur.externalBills.findIndex((b) => b.id === id);
        if (idx < 0) return { next: cur, result: { error: 'External fee bill not found.', status: 404 } };
        const existing = cur.externalBills[idx];
        const updated: SchoolExternalFeeBill = {
          ...existing,
          date: isValidIsoDate(String(body.date || '')) ? String(body.date) : existing.date,
          session: sanitizeStr(String(body.session || ''), 30) || existing.session,
          items,
          itemsSummary,
          totalAmount,
          notes: body.notes !== undefined ? sanitizeStr(String(body.notes || ''), 240) : existing.notes,
          updatedAt: nowLabel(),
        };
        const externalBills = [...cur.externalBills];
        externalBills[idx] = updated;
        const next = recalcSchoolFeeModule({ ...cur, externalBills });
        const finalBill = next.externalBills.find((b) => b.id === id) || updated;
        return { next, result: { bill: finalBill, schoolFees: next } };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'PUT /api/school-fees/external-fees/:id', err);
    }
  });

  app.delete('/api/school-fees/external-fees/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      type DelExtOutcome = { error: string; status: number } | { ok: true; schoolFees: SchoolFeeModuleData };
      const outcome = await mutateSchoolFeeData<DelExtOutcome>((cur) => {
        const bill = cur.externalBills.find((b) => b.id === id);
        if (!bill) return { next: cur, result: { error: 'External fee bill not found.', status: 404 } };
        const hasConfirmed = cur.payments.some(
          (p) => p.billKind === 'external' && p.billId === id && p.status === 'Confirmed'
        );
        if (hasConfirmed) {
          return {
            next: cur,
            result: { error: 'Void confirmed payments on this external bill before deleting it.', status: 400 },
          };
        }
        const next = recalcSchoolFeeModule({
          ...cur,
          externalBills: cur.externalBills.filter((b) => b.id !== id),
        });
        return { next, result: { ok: true, schoolFees: next } };
      });
      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'DELETE /api/school-fees/external-fees/:id', err);
    }
  });

  app.post('/api/school-fees/payments', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const billKind: SchoolFeeBillKind = body.billKind === 'external' ? 'external' : 'monthly';
      const billId = sanitizeStr(String(body.billId || ''), 120);
      const amount = roundFeeMoney(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
        res.status(400).json({ error: 'Please enter a valid payment amount greater than ₹0.' });
        return;
      }
      const date = isValidIsoDate(String(body.date || '')) ? String(body.date) : todayIsoDate();
      const method: FeePaymentMode = ALLOWED_FEE_MODES.includes(body.method)
        ? (body.method as FeePaymentMode)
        : 'Cash';
      if (body.verified === false) {
        res.status(400).json({ error: 'Please verify that this payment has been received before confirming.' });
        return;
      }
      const reference = sanitizeStr(String(body.reference || ''), 80);
      const notes = sanitizeStr(String(body.notes || ''), 240);
      const verifiedPayment = true;
      const studentLookup = await listStudents().catch(() => []);
      const findRoll = (studentId: string) =>
        studentLookup.find((s) => s.id === studentId)?.rollNo || '';

      type PayOutcome =
        | { error: string; status: number }
        | { payment: SchoolFeePaymentRecord; schoolFees: SchoolFeeModuleData };

      const outcome = await mutateSchoolFeeData<PayOutcome>((cur) => {
        const prefix = cur.settings.receiptPrefix || DEFAULT_SCHOOL_FEE_SETTINGS.receiptPrefix;
        if (billKind === 'monthly') {
          const bill = cur.monthlyBills.find((b) => b.id === billId);
          if (!bill) return { next: cur, result: { error: 'Monthly fee bill not found.', status: 404 } };
          if (bill.remainingBalance <= 0) {
            return { next: cur, result: { error: 'This monthly fee bill is already fully paid.', status: 400 } };
          }
          if (amount > bill.remainingBalance + 0.01) {
            return {
              next: cur,
              result: {
                error: `Payment amount (₹${amount}) exceeds remaining balance (₹${bill.remainingBalance}).`,
                status: 400,
              },
            };
          }
          const remainingAfter = roundFeeMoney(Math.max(0, bill.remainingBalance - amount));
          const payment: SchoolFeePaymentRecord = {
            id: makeSafeId('sfp'),
            receiptNo: generateFeeCode(prefix, date),
            billKind: 'monthly',
            billId: bill.id,
            billNo: bill.billNo,
            studentId: bill.studentId,
            studentName: bill.studentName,
            admissionNo: bill.admissionNo,
            rollNo: findRoll(bill.studentId),
            className: bill.className,
            session: bill.session,
            monthsLabel: bill.month,
            date,
            amount,
            remainingBalanceAfter: remainingAfter,
            verifiedPayment,
            method,
            reference,
            notes,
            status: 'Confirmed',
            recordedBy: actor.name,
            createdAt: nowLabel(),
          };
          const next = recalcSchoolFeeModule({ ...cur, payments: [payment, ...cur.payments] });
          return { next, result: { payment, schoolFees: next } };
        } else {
          const bill = cur.externalBills.find((b) => b.id === billId);
          if (!bill) return { next: cur, result: { error: 'External fee bill not found.', status: 404 } };
          if (bill.balanceAmount <= 0) {
            return { next: cur, result: { error: 'This external fee bill is already fully paid.', status: 400 } };
          }
          if (amount > bill.balanceAmount + 0.01) {
            return {
              next: cur,
              result: {
                error: `Payment amount (₹${amount}) exceeds remaining balance (₹${bill.balanceAmount}).`,
                status: 400,
              },
            };
          }
          const remainingAfter = roundFeeMoney(Math.max(0, bill.balanceAmount - amount));
          const payment: SchoolFeePaymentRecord = {
            id: makeSafeId('sfp'),
            receiptNo: generateFeeCode(prefix, date),
            billKind: 'external',
            billId: bill.id,
            billNo: bill.billNo,
            studentId: bill.studentId,
            studentName: bill.studentName,
            admissionNo: bill.admissionNo,
            rollNo: findRoll(bill.studentId),
            className: bill.className,
            session: bill.session,
            monthsLabel: bill.itemsSummary,
            date,
            amount,
            remainingBalanceAfter: remainingAfter,
            verifiedPayment,
            method,
            reference,
            notes,
            status: 'Confirmed',
            recordedBy: actor.name,
            createdAt: nowLabel(),
          };
          const next = recalcSchoolFeeModule({ ...cur, payments: [payment, ...cur.payments] });
          return { next, result: { payment, schoolFees: next } };
        }
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      await appendActivityLog(
        actor.name,
        'Recorded School Fee Payment',
        'Fees',
        `${outcome.payment.receiptNo} · ${outcome.payment.studentName} · ₹${outcome.payment.amount} (${outcome.payment.method})`
      );
      res.status(201).json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/payments', err);
    }
  });

  app.post('/api/school-fees/advance-payment', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      if (!studentId) {
        res.status(400).json({ error: 'Student ID is required.' });
        return;
      }
      const amount = roundFeeMoney(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
        res.status(400).json({ error: 'Please enter a valid payment amount greater than ₹0.' });
        return;
      }
      if (body.verified === false) {
        res.status(400).json({ error: 'Please verify that this payment has been received before confirming.' });
        return;
      }
      const rawBillTotal = Number(body.billTotalDue);
      const effectiveBillTotal =
        Number.isFinite(rawBillTotal) && rawBillTotal > 0 ? roundFeeMoney(rawBillTotal) : amount;
      const isAdvanceFull = Boolean(body.isAdvanceFull);
      const date = isValidIsoDate(String(body.date || '')) ? String(body.date) : todayIsoDate();
      const method: FeePaymentMode = ALLOWED_FEE_MODES.includes(body.method)
        ? (body.method as FeePaymentMode)
        : 'Cash';
      const reference = sanitizeStr(String(body.reference || ''), 80);
      const rawNotes = sanitizeStr(String(body.notes || ''), 240);
      const monthsArr: string[] = Array.isArray(body.months)
        ? body.months.map((m: unknown) => sanitizeStr(String(m || ''), 40)).filter(Boolean).slice(0, 12)
        : [];
      const baseMonthLabel =
        sanitizeStr(String(body.monthsLabel || ''), 100) ||
        (monthsArr.length > 0 ? monthsArr.join(', ') : 'Monthly / Advance Fee');
      const monthsLabel =
        isAdvanceFull && !/advance|full/i.test(baseMonthLabel)
          ? `${baseMonthLabel} (Advance / Full)`
          : baseMonthLabel;
      const notes =
        isAdvanceFull && !rawNotes
          ? 'Full / Advance fee payment recorded.'
          : rawNotes;

      const allStudents = await listStudents().catch(() => []);
      const student = allStudents.find((s) => s.id === studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const settings = await getSettings();
      const session = sanitizeStr(
        String(body.session || student.session || settings.defaultSession || DEFAULT_SCHOOL_FEE_SETTINGS.defaultSession),
        20
      );
      const hasExplicitBillTotal =
        body.billTotalDue !== undefined &&
        body.billTotalDue !== null &&
        String(body.billTotalDue).trim() !== '' &&
        Number.isFinite(rawBillTotal) &&
        rawBillTotal >= 0;
      const billCharge = hasExplicitBillTotal
        ? roundFeeMoney(rawBillTotal)
        : isAdvanceFull
        ? 0
        : roundFeeMoney(effectiveBillTotal);
      const remainingAfter = roundFeeMoney(Math.max(0, billCharge - amount));
      const billStatus: 'Pending' | 'Partially Paid' | 'Paid' =
        remainingAfter <= 0 ? 'Paid' : amount > 0 ? 'Partially Paid' : 'Pending';

      const [admissionDateMap, classFees, studentFees] = await Promise.all([
        getStudentAdmissionDateMap(),
        listClassFees(),
        listStudentFees(),
      ]);

      const outcome = await mutateSchoolFeeData((cur) => {
        const prefix = cur.settings.receiptPrefix || DEFAULT_SCHOOL_FEE_SETTINGS.receiptPrefix;
        const billNo = generateFeeCode(isAdvanceFull ? `${prefix}-ADV` : `${prefix}-BILL`, date);
        const receiptNo = generateFeeCode(prefix, date);
        const billId = makeSafeId('smb');
        const bill: SchoolMonthlyBill = {
          id: billId,
          billNo,
          studentId: student.id,
          studentName: student.name,
          admissionNo: student.admissionNo || '',
          className: student.className || '',
          session,
          month: monthsLabel,
          months: monthsArr.length > 0 ? monthsArr : [baseMonthLabel],
          billDate: date,
          dueDate: date,
          feeDue: billCharge,
          previousBalance: 0,
          totalAmountDue: billCharge,
          amountPaid: amount,
          remainingBalance: remainingAfter,
          status: billStatus,
          notes,
          createdBy: actor.name,
          createdAt: nowLabel(),
        };
        const tempPayment: SchoolFeePaymentRecord = {
          id: makeSafeId('sfp'),
          receiptNo,
          billKind: 'monthly',
          billId,
          billNo,
          studentId: student.id,
          studentName: student.name,
          admissionNo: student.admissionNo || '',
          rollNo: student.rollNo || '',
          className: student.className || '',
          session,
          monthsLabel,
          date,
          amount,
          remainingBalanceAfter: remainingAfter,
          verifiedPayment: true,
          method,
          reference,
          notes,
          status: 'Confirmed',
          recordedBy: actor.name,
          createdAt: nowLabel(),
        };
        const nextDraft = recalcSchoolFeeModule({
          ...cur,
          monthlyBills: [bill, ...cur.monthlyBills],
          payments: [tempPayment, ...cur.payments],
        });
        const actualSummaryAfter = buildCompleteStudentFeeSummary({
          student,
          admissionDateOverride: admissionDateMap[student.id],
          asOfIso: getIstTodayIso(),
          currentSession: session,
          classFees,
          studentFees,
          schoolFees: nextDraft,
        });
        const payment: SchoolFeePaymentRecord = {
          ...tempPayment,
          remainingBalanceAfter:
            billCharge === 0 ? actualSummaryAfter.school.remainingBalance : remainingAfter,
        };
        const next: SchoolFeeModuleData = {
          ...nextDraft,
          payments: [payment, ...cur.payments],
        };
        return { next, result: { bill, payment, schoolFees: next } };
      });

      await appendActivityLog(
        actor.name,
        isAdvanceFull ? 'Recorded Advance/Full Fee Payment' : 'Recorded Month-Wise Fee Payment',
        'Fees',
        `${outcome.payment.receiptNo} · ${student.name} (${monthsLabel}) · ₹${amount} (${method})`
      );
      res.status(201).json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/advance-payment', err);
    }
  });

  app.post('/api/school-fees/payments/:id/void', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      const reason = sanitizeStr(String(req.body?.reason || ''), 200) || 'Voided by administrator';

      type VoidOutcome =
        | { error: string; status: number }
        | { payment: SchoolFeePaymentRecord; schoolFees: SchoolFeeModuleData };

      const outcome = await mutateSchoolFeeData<VoidOutcome>((cur) => {
        const idx = cur.payments.findIndex((p) => p.id === id);
        if (idx < 0) return { next: cur, result: { error: 'Payment record not found.', status: 404 } };
        const existing = cur.payments[idx];
        if (existing.status === 'Void') {
          return { next: cur, result: { error: 'Payment is already voided.', status: 400 } };
        }
        const updated: SchoolFeePaymentRecord = {
          ...existing,
          status: 'Void',
          voidedBy: actor.name,
          voidedAt: nowLabel(),
          voidReason: reason,
        };
        const payments = [...cur.payments];
        payments[idx] = updated;
        const next = recalcSchoolFeeModule({ ...cur, payments });
        return { next, result: { payment: updated, schoolFees: next } };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      await appendActivityLog(
        actor.name,
        'Voided School Fee Payment',
        'Fees',
        `${outcome.payment.receiptNo} · ${outcome.payment.studentName} · ₹${outcome.payment.amount} (${reason})`
      );
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/payments/:id/void', err);
    }
  });

  app.put('/api/school-fees/settings', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const outcome = await mutateSchoolFeeData<{ settings: SchoolFeeModuleSettings; schoolFees: SchoolFeeModuleData }>((cur) => {
        const nextPresets = Array.isArray(body.externalFeePresets)
          ? body.externalFeePresets
              .map((p: Record<string, unknown>) => ({
                name: sanitizeStr(String(p?.name || ''), 80),
                defaultAmount: roundFeeMoney(Math.max(0, Math.min(1_000_000, Number(p?.defaultAmount) || 0))),
              }))
              .filter((p: { name: string }) => Boolean(p.name))
              .slice(0, 40)
          : cur.settings.externalFeePresets;

        const nextOverrides: Record<string, number> = { ...(cur.settings.studentMonthlyOverrides || {}) };
        if (body.studentMonthlyOverrides && typeof body.studentMonthlyOverrides === 'object') {
          for (const [sid, val] of Object.entries(body.studentMonthlyOverrides as Record<string, unknown>)) {
            const cleanSid = sanitizeStr(sid, 120);
            if (!cleanSid) continue;
            if (val === null || val === undefined || val === '') {
              delete nextOverrides[cleanSid];
            } else {
              const num = Number(val);
              if (Number.isFinite(num) && num >= 0 && num <= 1_000_000) {
                nextOverrides[cleanSid] = roundFeeMoney(num);
              }
            }
          }
        }

        const nextReminders = { ...(cur.settings.studentReminderSettings || {}) };
        if (body.studentReminderSettings && typeof body.studentReminderSettings === 'object' && !Array.isArray(body.studentReminderSettings)) {
          for (const [sid, val] of Object.entries(body.studentReminderSettings as Record<string, unknown>)) {
            const cleanSid = sanitizeStr(sid, 120);
            if (!cleanSid || !val || typeof val !== 'object') continue;
            const rawCfg = val as Record<string, unknown>;
            const enabled = typeof rawCfg.enabled === 'boolean' ? rawCfg.enabled : true;
            const rawDay = rawCfg.dayOfMonth;
            const parsedDay = rawDay === null || rawDay === undefined || rawDay === '' ? null : Math.round(Number(rawDay));
            const dayOfMonth =
              parsedDay !== null && Number.isInteger(parsedDay) && parsedDay >= 1 && parsedDay <= 28
                ? parsedDay
                : null;
            nextReminders[cleanSid] = { enabled, dayOfMonth };
          }
        }

        let nextGlobalDay = cur.settings.globalMonthlyReminderDay ?? null;
        if ('globalMonthlyReminderDay' in body) {
          const rawG = body.globalMonthlyReminderDay;
          if (rawG === null || rawG === undefined || rawG === '') {
            nextGlobalDay = null;
          } else {
            const numG = Math.round(Number(rawG));
            if (Number.isInteger(numG) && numG >= 1 && numG <= 28) {
              nextGlobalDay = numG;
            }
          }
        }

        const nextSettings: SchoolFeeModuleSettings = {
          ...cur.settings,
          defaultSession:
            sanitizeStr(String(body.defaultSession ?? cur.settings.defaultSession), 30) ||
            DEFAULT_SCHOOL_FEE_SETTINGS.defaultSession,
          monthlyBillPrefix:
            sanitizeStr(String(body.monthlyBillPrefix ?? cur.settings.monthlyBillPrefix), 12).toUpperCase() ||
            DEFAULT_SCHOOL_FEE_SETTINGS.monthlyBillPrefix,
          externalBillPrefix:
            sanitizeStr(String(body.externalBillPrefix ?? cur.settings.externalBillPrefix), 12).toUpperCase() ||
            DEFAULT_SCHOOL_FEE_SETTINGS.externalBillPrefix,
          receiptPrefix:
            sanitizeStr(String(body.receiptPrefix ?? cur.settings.receiptPrefix), 12).toUpperCase() ||
            DEFAULT_SCHOOL_FEE_SETTINGS.receiptPrefix,
          carryForwardPreviousBalance:
            typeof body.carryForwardPreviousBalance === 'boolean'
              ? body.carryForwardPreviousBalance
              : cur.settings.carryForwardPreviousBalance,
          externalFeePresets: nextPresets,
          studentMonthlyOverrides: nextOverrides,
          studentReminderSettings: nextReminders,
          globalMonthlyReminderDay: nextGlobalDay,
          autoMonthlyBillingEnabled:
            typeof body.autoMonthlyBillingEnabled === 'boolean'
              ? body.autoMonthlyBillingEnabled
              : (cur.settings.autoMonthlyBillingEnabled ?? true),
          updatedBy: actor.name,
          updatedAt: nowLabel(),
        };
        const next = { ...cur, settings: nextSettings };
        return { next, result: { settings: nextSettings, schoolFees: next } };
      });

      await appendActivityLog(actor.name, 'Updated School Fee Settings', 'Fees', 'Updated fee prefixes, session, presets, and monthly reminders');
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'PUT /api/school-fees/settings', err);
    }
  });

  app.put('/api/school-fees/student-monthly-fee/:studentId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const body = req.body ?? {};
      const hasMonthlyFeeField = Object.prototype.hasOwnProperty.call(body, 'monthlyFee');
      const rawVal = body.monthlyFee;
      const clearOverride = rawVal === null || rawVal === undefined || rawVal === '';
      const parsedVal = clearOverride ? null : roundFeeMoney(Number(rawVal));
      if (hasMonthlyFeeField && !clearOverride && (!Number.isFinite(parsedVal!) || parsedVal! < 0 || parsedVal! > 1_000_000)) {
        res.status(400).json({ error: 'Please enter a valid monthly fee amount.' });
        return;
      }

      const hasReminderEnabled = typeof body.reminderEnabled === 'boolean';
      const hasReminderDay = Object.prototype.hasOwnProperty.call(body, 'reminderDay');
      let parsedReminderDay: number | null = null;
      if (hasReminderDay) {
        const rawD = body.reminderDay;
        if (rawD === null || rawD === undefined || rawD === '') {
          parsedReminderDay = null;
        } else {
          const numD = Math.round(Number(rawD));
          if (!Number.isInteger(numD) || numD < 1 || numD > 28) {
            res.status(400).json({ error: 'Monthly reminder day must be between 1 and 28.' });
            return;
          }
          parsedReminderDay = numD;
        }
      }

      const outcome = await mutateSchoolFeeData<{ settings: SchoolFeeModuleSettings; schoolFees: SchoolFeeModuleData }>((cur) => {
        const nextOverrides = { ...(cur.settings.studentMonthlyOverrides || {}) };
        if (hasMonthlyFeeField) {
          if (clearOverride) delete nextOverrides[studentId];
          else nextOverrides[studentId] = parsedVal!;
        }

        const nextReminders = { ...(cur.settings.studentReminderSettings || {}) };
        if (hasReminderEnabled || hasReminderDay) {
          const prevCfg = nextReminders[studentId] || { enabled: true, dayOfMonth: null };
          nextReminders[studentId] = {
            enabled: hasReminderEnabled ? Boolean(body.reminderEnabled) : prevCfg.enabled,
            dayOfMonth: hasReminderDay ? parsedReminderDay : (prevCfg.dayOfMonth ?? null),
          };
        }

        const nextSettings: SchoolFeeModuleSettings = {
          ...cur.settings,
          studentMonthlyOverrides: nextOverrides,
          studentReminderSettings: nextReminders,
          updatedBy: actor.name,
          updatedAt: nowLabel(),
        };
        const next = { ...cur, settings: nextSettings };
        return { next, result: { settings: nextSettings, schoolFees: next } };
      });

      const detailsParts: string[] = [];
      if (hasMonthlyFeeField) {
        detailsParts.push(clearOverride ? 'Monthly fee reset to class default' : `₹${parsedVal}/month`);
      }
      if (hasReminderEnabled) {
        detailsParts.push(`Reminder ${body.reminderEnabled ? 'ON' : 'OFF'}`);
      }
      if (hasReminderDay) {
        detailsParts.push(parsedReminderDay ? `Every month on day ${parsedReminderDay}` : 'Admission date cycle');
      }

      await appendActivityLog(
        actor.name,
        'Updated Student Monthly Fee',
        'Fees',
        `${student.name}: ${detailsParts.join(' · ') || 'Updated'}`
      );
      res.json(outcome);
    } catch (err) {
      sendRouteError(res, 'PUT /api/school-fees/student-monthly-fee/:studentId', err);
    }
  });

  app.get('/api/school-fees/auto-billing/overview', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const overview = await computeAdmissionBillingOverview(getIstTodayIso());
      res.json(overview);
    } catch (err) {
      sendRouteError(res, 'GET /api/school-fees/auto-billing/overview', err);
    }
  });

  app.post('/api/school-fees/auto-billing/run', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const sendSms = req.body?.sendSms !== false;
      const runResult = await runAdmissionDateAutoBilling({
        asOfIso: getIstTodayIso(),
        triggerLabel: `${actor.name} (Manual Sync)`,
        forceRun: true,
        sendSms,
      });
      const overview = await computeAdmissionBillingOverview(getIstTodayIso());
      res.json({
        createdCount: runResult.createdCount,
        smsSummary: runResult.smsSummary,
        schoolFees: runResult.schoolFees,
        overview,
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/school-fees/auto-billing/run', err);
    }
  });

  app.put('/api/school-fees/student-admission-date/:studentId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
      const admissionDate = sanitizeStr(String(req.body?.admissionDate || ''), 20);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(admissionDate)) {
        res.status(400).json({ error: 'Please select a valid admission date (YYYY-MM-DD).' });
        return;
      }
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      await setStudentAdmissionDate(studentId, admissionDate);
      await appendActivityLog(
        actor.name,
        'Updated Student Admission Date',
        'Fees',
        `${student.name}: Billing cycle date set to ${admissionDate} (Day ${Number(admissionDate.slice(8, 10))} every month)`
      );
      const overview = await computeAdmissionBillingOverview(getIstTodayIso());
      res.json({ ok: true, overview });
    } catch (err) {
      sendRouteError(res, 'PUT /api/school-fees/student-admission-date/:studentId', err);
    }
  });

  app.get('/api/school-fees/student-complete-summary/:studentId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSchoolFees(actor)) {
        res.status(403).json({ error: 'Fee management permission is required.' });
        return;
      }
      const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
      if (!studentId) {
        res.status(400).json({ error: 'Student ID is required.' });
        return;
      }
      const [student, admissionDateMap, classFees, studentFees, schoolFees, hostel, settings] =
        await Promise.all([
          getStudentById(studentId),
          getStudentAdmissionDateMap(),
          listClassFees(),
          listStudentFees(),
          getSchoolFeeData(),
          getHostelData(),
          getSettings(),
        ]);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const summary = buildCompleteStudentFeeSummary({
        student,
        admissionDateOverride: admissionDateMap[student.id],
        asOfIso: getIstTodayIso(),
        currentSession: settings.defaultSession || schoolFees.settings.defaultSession || '2026-27',
        classFees,
        studentFees,
        schoolFees,
        hostel,
      });
      res.json({ summary });
    } catch (err) {
      sendRouteError(res, 'GET /api/school-fees/student-complete-summary/:studentId', err);
    }
  });

  // ========================================================================
  // 8. AUTOMATIC 1-MONTH ADMISSION FEE SMS ENGINE ROUTES
  // ========================================================================

  const canManageSmsAlerts = (actor: AuthUser) =>
    actor.role === 'super_admin' ||
    Boolean(actor.isDirectorOrPrincipal) ||
    isSuperDesignation(actor.designation) ||
    hasUserPermission(actor, 'manage_fees') ||
    hasUserPermission(actor, 'manage_hostel') ||
    hasUserPermission(actor, 'manage_settings');

  app.get('/api/sms/overview', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSmsAlerts(actor)) {
        res.status(403).json({ error: 'Fee, Hostel, or Settings permission is required.' });
        return;
      }
      const overview = await computeAutoMonthlySmsOverview(getIstTodayIso());
      res.json(overview);
    } catch (err) {
      sendRouteError(res, 'GET /api/sms/overview', err);
    }
  });

  app.post('/api/sms/switch-to-twilio', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSmsAlerts(actor)) {
        res.status(403).json({ error: 'Fee, Hostel, or Settings permission is required.' });
        return;
      }
      const schoolSettings = await getSettings();
      const portalSettings = await getPortalSettings(schoolSettings);
      const status = getSmsGatewayStatus(portalSettings.notification);
      if (!status.twilioConfigured) {
        res.status(400).json({
          error:
            'Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER) are not configured on the server.',
        });
        return;
      }
      const updated = {
        ...portalSettings,
        notification: {
          ...portalSettings.notification,
          smsEnabled: true,
          smsProvider: 'Twilio' as const,
        },
      };
      await savePortalSettings(updated, actor.name);
      await appendActivityLog(
        actor.name,
        'Switched SMS Provider to Twilio',
        'SMS Alerts',
        `Changed SMS provider from ${portalSettings.notification.smsProvider} to Twilio and enabled SMS Gateway.`
      );
      const overview = await computeAutoMonthlySmsOverview(getIstTodayIso());
      res.json({ ok: true, overview });
    } catch (err) {
      sendRouteError(res, 'POST /api/sms/switch-to-twilio', err);
    }
  });

  app.post('/api/sms/run-auto-monthly', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSmsAlerts(actor)) {
        res.status(403).json({ error: 'Fee, Hostel, or Settings permission is required.' });
        return;
      }
      const todayIst = getIstTodayIso();
      const summary = await runAutomaticMonthlySms(todayIst, 'Manual Sync', actor.name);
      const overview = await computeAutoMonthlySmsOverview(todayIst);
      if (summary.processedCount > 0) {
        await appendActivityLog(
          actor.name,
          'Ran Auto 1-Month Fee SMS Check',
          'SMS Alerts',
          `Processed ${summary.processedCount} due alert(s): ${summary.sentCount} Sent, ${summary.queuedCount} Queued, ${summary.skippedCount} Skipped, ${summary.failedCount} Failed.`
        );
      }
      res.json({ ...summary, overview });
    } catch (err) {
      sendRouteError(res, 'POST /api/sms/run-auto-monthly', err);
    }
  });

  app.post('/api/sms/send-manual', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSmsAlerts(actor)) {
        res.status(403).json({ error: 'Fee, Hostel, or Settings permission is required.' });
        return;
      }
      const body = req.body ?? {};
      const studentId = sanitizeStr(String(body.studentId || ''), 120);
      const student = await getStudentById(studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const scope: 'School' | 'Hostel' = body.scope === 'Hostel' ? 'Hostel' : 'School';
      const [schoolSettings, admissionMap] = await Promise.all([
        getSettings(),
        getStudentAdmissionDateMap(),
      ]);
      const portalSettings = await getPortalSettings(schoolSettings);
      const notification = portalSettings.notification;
      const schoolName = schoolSettings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';

      const rawPhone = sanitizeStr(String(body.phoneOverride || student.phone || ''), 30);
      const parsedPhone = normalizeSmsPhone(rawPhone);
      if (!parsedPhone.valid) {
        res.status(400).json({
          error:
            'Please enter a valid recipient phone number in international format (e.g. +919876543210) or a valid 10-digit mobile number.',
        });
        return;
      }
      const phone = parsedPhone.e164;
      const todayIst = getIstTodayIso();
      const admissionDate =
        sanitizeStr(String(body.admissionDate || ''), 20) ||
        admissionMap[student.id] ||
        parseDateLikeToIso(student.createdAt) ||
        todayIst;
      const cycleIndex = Math.max(1, Math.floor(Number(body.cycleIndex) || 1));
      const cycleCompletionDate = sanitizeStr(String(body.cycleCompletionDate || todayIst), 20);
      const dueAmount = Math.max(0, Number(body.dueAmount) || 0);

      const defaultMsg = renderAutoMonthlySmsTemplate(notification.autoMonthlySmsTemplate, {
        studentName: student.name,
        parentName: student.fatherName || student.motherName || 'Parent',
        className: normalizeClassName(student.className),
        admissionDate,
        cycleDate: cycleCompletionDate,
        monthCount: cycleIndex,
        feeType: scope === 'Hostel' ? 'Hostel Fee' : 'School Fee',
        dueAmount,
        schoolName,
        phone,
      });
      const message = sanitizeStr(String(body.message || defaultMsg), 600).trim();
      if (!message) {
        res.status(400).json({ error: 'SMS message cannot be empty.' });
        return;
      }

      const dispatch = await dispatchSmsViaGateway({
        phone,
        message,
        notification,
        studentName: student.name,
        schoolName,
      });

      const logEntry: AutoSmsDispatchLog = {
        id: makeSafeId('sms'),
        uniqueKey:
          body.cycleIndex !== undefined
            ? `${student.id}::${scope}::${cycleIndex}`
            : `manual_${student.id}_${Date.now()}`,
        studentId: student.id,
        studentName: student.name,
        className: normalizeClassName(student.className),
        fatherName: student.fatherName || '',
        phone,
        scope,
        admissionDate,
        cycleIndex,
        cycleCompletionDate,
        dueAmount,
        message,
        provider: notification.smsProvider || 'Fast2SMS',
        deliveryStatus: dispatch.deliveryStatus,
        providerMessageId: dispatch.providerMessageId,
        providerStatus: dispatch.providerStatus,
        errorDetail: dispatch.errorDetail,
        triggerType: 'Manual Send',
        triggeredBy: actor.name,
        sentAt: nowLabel(),
        sentAtIso: new Date().toISOString(),
      };

      await mutateSmsDispatchLogs((cur) => {
        const filtered = cur.filter(
          (item) => !(item.uniqueKey === logEntry.uniqueKey && item.deliveryStatus !== 'Sent')
        );
        const next = [logEntry, ...filtered].slice(0, 1000);
        return { next, result: next };
      });

      if (scope === 'Hostel') {
        await mutateHostelData((cur) => {
          const reminder: HostelFeeReminder = {
            id: makeSafeId('hrem'),
            studentId: student.id,
            studentName: student.name,
            phone,
            channel: 'Manual SMS',
            deliveryStatus:
              dispatch.deliveryStatus === 'Sent'
                ? 'SMS Sent'
                : dispatch.deliveryStatus === 'Failed'
                  ? 'SMS Failed'
                  : 'Queued (Gateway Not Configured)',
            pendingAmount: dueAmount,
            feeMonth: `Month ${cycleIndex} (${cycleCompletionDate})`,
            dueDate: cycleCompletionDate,
            message,
            sentBy: actor.name,
            sentAt: nowLabel(),
          };
          const reminders = [reminder, ...(cur.reminders || [])].slice(0, 600);
          return { next: { ...cur, reminders }, result: undefined };
        }).catch(() => {});
      }

      await appendActivityLog(
        actor.name,
        'Sent Fee Reminder SMS',
        'SMS Alerts',
        `${scope} SMS for ${student.name} (${phone || 'no phone'}) — Status: ${dispatch.deliveryStatus}`
      );
      const overview = await computeAutoMonthlySmsOverview(todayIst);
      res.json({ log: logEntry, overview });
    } catch (err) {
      sendRouteError(res, 'POST /api/sms/send-manual', err);
    }
  });

  app.post('/api/sms/send-test', requireAuth, requireSuperAdmin, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const phoneRaw = sanitizeStr(String(body.phone || ''), 30);
      const parsed = normalizeSmsPhone(phoneRaw);
      if (!parsed.valid) {
        res.status(400).json({
          error:
            'Please enter a valid international number (e.g. +919876543210) or 10-digit mobile number for Test SMS.',
        });
        return;
      }

      const schoolSettings = await getSettings();
      const portalSettings = await getPortalSettings(schoolSettings);
      const notification = portalSettings.notification;
      const schoolName = schoolSettings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';
      const todayIst = getIstTodayIso();
      const message =
        sanitizeStr(String(body.message || ''), 500) ||
        `Test SMS: ${schoolName} automatic 1-month fee SMS setup working properly (${todayIst}).`;

      const dispatch = await dispatchSmsViaGateway({
        phone: parsed.e164,
        message,
        notification,
        studentName: 'Test Recipient',
        schoolName,
      });

      const logEntry: AutoSmsDispatchLog = {
        id: makeSafeId('sms'),
        uniqueKey: `test_${Date.now()}`,
        studentId: 'test',
        studentName: 'Test SMS',
        className: 'ALL',
        phone: parsed.e164,
        scope: 'School',
        admissionDate: todayIst,
        cycleIndex: 1,
        cycleCompletionDate: todayIst,
        dueAmount: 0,
        message,
        provider: notification.smsProvider || 'Fast2SMS',
        deliveryStatus: dispatch.deliveryStatus,
        providerMessageId: dispatch.providerMessageId,
        providerStatus: dispatch.providerStatus,
        errorDetail: dispatch.errorDetail,
        triggerType: 'Test SMS',
        triggeredBy: actor.name,
        sentAt: nowLabel(),
        sentAtIso: new Date().toISOString(),
      };

      await mutateSmsDispatchLogs((cur) => {
        const next = [logEntry, ...cur].slice(0, 1000);
        return { next, result: next };
      });

      const overview = await computeAutoMonthlySmsOverview(todayIst);
      res.json({ log: logEntry, overview });
    } catch (err) {
      sendRouteError(res, 'POST /api/sms/send-test', err);
    }
  });

  // Twilio SMS Webhook: handles both Delivery Status Callbacks & Incoming SMS
  // Authenticates every POST via HMAC-SHA1 X-Twilio-Signature using TWILIO_AUTH_TOKEN.
  app.get(TWILIO_WEBHOOK_PATH, (_req, res) => {
    const authTokenConfigured = Boolean(cleanEnvStr(process.env.TWILIO_AUTH_TOKEN));
    const webhookUrlConfigured = Boolean(cleanEnvStr(process.env.SMS_WEBHOOK_URL));
    res.status(200).json({
      ok: true,
      endpoint: TWILIO_WEBHOOK_PATH,
      method: 'POST',
      provider: 'Twilio',
      signatureVerification: authTokenConfigured ? 'configured' : 'missing_twilio_auth_token',
      statusCallbackUrlConfigured: webhookUrlConfigured,
      accepts: ['status_callback', 'incoming_sms'],
      statuses: ['queued', 'accepted', 'sending', 'sent', 'delivered', 'undelivered', 'failed', 'read', 'canceled'],
    });
  });

  app.post(TWILIO_WEBHOOK_PATH, async (req, res) => {
    try {
      const authToken = cleanEnvStr(process.env.TWILIO_AUTH_TOKEN);
      if (!authToken) {
        console.warn('[Twilio Webhook] Rejected request: TWILIO_AUTH_TOKEN is not configured.');
        res.status(503).json({
          ok: false,
          error: 'Twilio webhook verification is not configured on the server.',
        });
        return;
      }

      const params = flattenTwilioParams(req.body);
      const sigCheck = verifyTwilioWebhookRequest(req, authToken, params);
      if (!sigCheck.valid) {
        console.warn(`[Twilio Webhook] Signature verification failed: ${sigCheck.reason}`);
        res.status(403).json({
          ok: false,
          error: 'Invalid or missing Twilio webhook signature.',
        });
        return;
      }

      const parsed = parseTwilioWebhookPayload(params);
      if (!parsed.ok) {
        console.warn(`[Twilio Webhook] Invalid payload rejected: ${parsed.error}`);
        res.status(400).json({ ok: false, error: parsed.error });
        return;
      }

      if (!verifyOptionalAccountSid(parsed.accountSid)) {
        console.warn('[Twilio Webhook] Rejected request: AccountSid mismatch.');
        res.status(403).json({ ok: false, error: 'Twilio AccountSid mismatch.' });
        return;
      }

      const receivedAtIso = new Date().toISOString();
      let matchedOutboundLogId: string | undefined;

      if (!isSupabaseConfigured()) {
        console.warn(
          `[Twilio Webhook] Verified ${parsed.eventKind} (${parsed.status}) sid=${parsed.messageSid} from=${maskPhoneForLog(parsed.from)} to=${maskPhoneForLog(parsed.to)} — database not configured.`
        );
        res.status(503).json({
          ok: false,
          error: 'Database storage is not configured to persist webhook events.',
        });
        return;
      }

      if (parsed.eventKind === 'status_callback') {
        await mutateSmsDispatchLogs((current) => {
          const idx = current.findIndex((item) => item.providerMessageId === parsed.messageSid);
          if (idx === -1) {
            return { next: current, result: false };
          }
          const existing = current[idx];
          matchedOutboundLogId = existing.id;

          if (!shouldAdvanceTwilioStatus(existing.providerStatus, parsed.status)) {
            return { next: current, result: false };
          }

          const mappedDelivery = mapTwilioStatusToDeliveryStatus(parsed.status);
          const errorSummary =
            mappedDelivery === 'Failed'
              ? [
                  parsed.errorCode ? `Twilio Error ${parsed.errorCode}` : '',
                  parsed.errorMessage || `Status: ${parsed.status}`,
                ]
                  .filter(Boolean)
                  .join(': ')
              : parsed.errorMessage || existing.errorDetail;

          const updated: AutoSmsDispatchLog = {
            ...existing,
            deliveryStatus: mappedDelivery,
            providerStatus: parsed.status,
            providerErrorCode: parsed.errorCode || existing.providerErrorCode,
            providerStatusUpdatedAt: receivedAtIso,
            errorDetail: mappedDelivery === 'Failed' ? errorSummary : existing.errorDetail,
          };

          const next = [...current];
          next[idx] = updated;
          return { next, result: true };
        });
      }

      const webhookEvent: TwilioWebhookEventRecord = {
        id: makeSafeId('twwh'),
        eventKind: parsed.eventKind,
        messageSid: parsed.messageSid,
        status: parsed.status,
        fromMasked: maskPhoneForLog(parsed.from),
        toMasked: maskPhoneForLog(parsed.to),
        errorCode: parsed.errorCode || undefined,
        errorMessage: parsed.errorMessage || undefined,
        numSegments: parsed.numSegments || undefined,
        body: parsed.eventKind === 'incoming_sms' ? parsed.body : undefined,
        matchedOutboundLogId,
        receivedAtIso,
      };

      await appendSmsWebhookEvent(webhookEvent);

      console.info(
        `[Twilio Webhook] ${parsed.eventKind} status=${parsed.status} sid=${parsed.messageSid} from=${webhookEvent.fromMasked} to=${webhookEvent.toMasked}${parsed.errorCode ? ` err=${parsed.errorCode}` : ''}${matchedOutboundLogId ? ` matched=${matchedOutboundLogId}` : ''}`
      );

      if (parsed.eventKind === 'incoming_sms') {
        res.status(200).type('text/xml; charset=utf-8').send(EMPTY_TWIML_RESPONSE);
        return;
      }

      res.status(200).json({
        ok: true,
        eventKind: parsed.eventKind,
        messageSid: parsed.messageSid,
        status: parsed.status,
        matchedOutboundLog: Boolean(matchedOutboundLogId),
      });
    } catch (err) {
      sendRouteError(res, `POST ${TWILIO_WEBHOOK_PATH}`, err);
    }
  });

  app.get('/api/sms/webhook-events', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageSmsAlerts(actor)) {
        res.status(403).json({ error: 'Fee, Hostel, or Settings permission is required.' });
        return;
      }
      const events = await listSmsWebhookEvents(200);
      res.json({ events });
    } catch (err) {
      sendRouteError(res, 'GET /api/sms/webhook-events', err);
    }
  });

  // ---------- ANNUAL SCHOOL ACADEMIC CALENDAR ----------

  const canManageAcademicCalendar = (user: AuthUser): boolean =>
    user.role === 'super_admin' ||
    Boolean(user.isDirectorOrPrincipal) ||
    isSuperDesignation(user.designation) ||
    hasUserPermission(user, 'manage_school') ||
    hasUserPermission(user, 'manage_exams') ||
    hasUserPermission(user, 'manage_hostel') ||
    hasUserPermission(user, 'manage_settings');

  const VALID_COLORS: CalendarColorKey[] = ['red', 'blue', 'yellow', 'green', 'orange', 'purple', 'grey'];
  const VALID_SCOPES: CalendarEventScope[] = ['Common', 'School', 'Hostel'];
  const VALID_PRESETS: CalendarHolidayRulePreset[] = [
    'sunday_only',
    'sunday_and_2nd_4th_sat',
    'saturday_sunday',
    'custom',
  ];

  app.get('/api/academic-calendar', requireAuth, async (_req: AuthedErpRequest, res) => {
    try {
      const sessions = await listAcademicCalendars();
      res.json({ sessions });
    } catch (err) {
      sendRouteError(res, 'GET /api/academic-calendar', err);
    }
  });

  app.post('/api/academic-calendar/session', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can create or configure academic calendars.' });
        return;
      }

      const body = req.body ?? {};
      const startYear = Math.min(2100, Math.max(2020, Math.round(Number(body.startYear) || 2027)));
      const startMonth = Math.min(12, Math.max(1, Math.round(Number(body.startMonth) || 4)));
      const endYear = startMonth === 1 ? startYear : startYear + 1;
      const sessionLabel =
        sanitizeStr(String(body.sessionLabel || ''), 30) || `${startYear}-${endYear}`;
      const templateMode = body.templateMode === 'blank' ? 'blank' : body.templateMode === 'clone' ? 'clone' : 'standard';
      const cloneFromSessionId = sanitizeStr(String(body.cloneFromSessionId || ''), 80);

      const schoolSettings = await getSettings();
      const baseSession = generateDefaultCalendarSession({
        sessionLabel,
        startYear,
        startMonth,
        schoolTitle:
          sanitizeStr(String(body.schoolTitle || ''), 120) ||
          'S.V.N GURUKULAM RESIDENTIAL SCHOOL',
      });

      const created = await mutateAcademicCalendars((current) => {
        if (
          current.some(
            (s) =>
              s.id === baseSession.id ||
              s.sessionLabel.trim().toLowerCase() === sessionLabel.trim().toLowerCase()
          )
        ) {
          throw new Error(`DUPLICATE_SESSION::Calendar for session ${sessionLabel} already exists.`);
        }

        let events = baseSession.events;
        if (templateMode === 'blank') {
          events = [];
        } else if (templateMode === 'clone' && cloneFromSessionId) {
          const source = current.find((s) => s.id === cloneFromSessionId);
          if (source) {
            const yearDelta = startYear - source.startYear;
            events = source.events.map((ev, idx) => {
              const shiftIso = (iso: string) => {
                const [y, m, d] = iso.split('-').map(Number);
                if (!y || !m || !d) return iso;
                return `${String(y + yearDelta).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              };
              return {
                ...ev,
                id: `cal_${startYear}_${idx}_${makeSafeId('ev')}`,
                startDate: shiftIso(ev.startDate),
                endDate: shiftIso(ev.endDate),
              };
            });
          }
        }

        const nextSession: AcademicCalendarSession = {
          ...baseSession,
          schoolTitle:
            sanitizeStr(String(body.schoolTitle || ''), 120) ||
            baseSession.schoolTitle ||
            schoolSettings.schoolName ||
            'S.V.N GURUKULAM RESIDENTIAL SCHOOL',
          events,
          createdAt: nowLabel(),
          updatedAt: nowLabel(),
        };

        const next = [...current, nextSession].sort((a, b) => a.startYear - b.startYear);
        return { next, result: { session: nextSession, sessions: next } };
      });

      await appendActivityLog(
        actor.name,
        'Created Academic Calendar Session',
        'Academic Calendar',
        `Generated ${sessionLabel} (${templateMode}) calendar without altering prior sessions.`
      );
      res.json(created);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('DUPLICATE_SESSION::')) {
        res.status(409).json({ error: err.message.replace('DUPLICATE_SESSION::', '') });
        return;
      }
      sendRouteError(res, 'POST /api/academic-calendar/session', err);
    }
  });

  app.put('/api/academic-calendar/session/:sessionId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can update calendar settings.' });
        return;
      }
      const sessionId = sanitizeStr(String(req.params.sessionId || ''), 80);
      const body = req.body ?? {};

      const updated = await mutateAcademicCalendars((current) => {
        const idx = current.findIndex((s) => s.id === sessionId);
        if (idx === -1) {
          throw new Error('NOT_FOUND::Academic calendar session not found.');
        }
        const prev = current[idx];
        const nextPreset = VALID_PRESETS.includes(body.holidayRulePreset)
          ? (body.holidayRulePreset as CalendarHolidayRulePreset)
          : prev.holidayRulePreset;
        const nextWeeklyDays: number[] = Array.isArray(body.weeklyHolidayDays)
          ? Array.from(
              new Set<number>(
                (body.weeklyHolidayDays as unknown[])
                  .map((d) => Number(d))
                  .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
              )
            )
          : prev.weeklyHolidayDays;

        const nextSession: AcademicCalendarSession = {
          ...prev,
          sessionLabel: sanitizeStr(String(body.sessionLabel ?? prev.sessionLabel), 40) || prev.sessionLabel,
          startMonth:
            body.startMonth !== undefined
              ? Math.min(12, Math.max(1, Math.round(Number(body.startMonth) || prev.startMonth)))
              : prev.startMonth,
          schoolTitle:
            sanitizeStr(String(body.schoolTitle ?? prev.schoolTitle), 140) || prev.schoolTitle,
          reportTitle:
            sanitizeStr(String(body.reportTitle ?? prev.reportTitle), 120) || prev.reportTitle,
          headerNote:
            body.headerNote !== undefined
              ? sanitizeStr(String(body.headerNote), 500)
              : prev.headerNote,
          weekStartsOn: body.weekStartsOn === 'monday' ? 'monday' : body.weekStartsOn === 'sunday' ? 'sunday' : prev.weekStartsOn,
          holidayRulePreset: nextPreset,
          weeklyHolidayDays: nextWeeklyDays.length > 0 ? nextWeeklyDays : [0],
          secondSaturdayHoliday:
            body.secondSaturdayHoliday !== undefined
              ? Boolean(body.secondSaturdayHoliday)
              : prev.secondSaturdayHoliday,
          fourthSaturdayHoliday:
            body.fourthSaturdayHoliday !== undefined
              ? Boolean(body.fourthSaturdayHoliday)
              : prev.fourthSaturdayHoliday,
          semester1Start: isIsoDateString(body.semester1Start) ? body.semester1Start : prev.semester1Start,
          semester1End: isIsoDateString(body.semester1End) ? body.semester1End : prev.semester1End,
          semester2Start: isIsoDateString(body.semester2Start) ? body.semester2Start : prev.semester2Start,
          semester2End: isIsoDateString(body.semester2End) ? body.semester2End : prev.semester2End,
          updatedAt: nowLabel(),
        };

        const next = current.map((item, i) => (i === idx ? nextSession : item));
        return { next, result: { session: nextSession, sessions: next } };
      });

      await appendActivityLog(
        actor.name,
        'Updated Calendar Configuration',
        'Academic Calendar',
        `Updated configuration & semester dates for session ${updated.session.sessionLabel}.`
      );
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('NOT_FOUND::')) {
        res.status(404).json({ error: err.message.replace('NOT_FOUND::', '') });
        return;
      }
      sendRouteError(res, 'PUT /api/academic-calendar/session/:sessionId', err);
    }
  });

  app.delete('/api/academic-calendar/session/:sessionId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can delete calendar sessions.' });
        return;
      }
      const sessionId = sanitizeStr(String(req.params.sessionId || ''), 80);
      const outcome = await mutateAcademicCalendars((current) => {
        if (current.length <= 1) {
          throw new Error('LAST_SESSION::At least one academic calendar session must remain.');
        }
        const exists = current.some((s) => s.id === sessionId);
        if (!exists) {
          throw new Error('NOT_FOUND::Calendar session not found.');
        }
        const next = current.filter((s) => s.id !== sessionId);
        return { next, result: { sessions: next } };
      });
      res.json(outcome);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('LAST_SESSION::')) {
        res.status(400).json({ error: err.message.replace('LAST_SESSION::', '') });
        return;
      }
      if (err instanceof Error && err.message.startsWith('NOT_FOUND::')) {
        res.status(404).json({ error: err.message.replace('NOT_FOUND::', '') });
        return;
      }
      sendRouteError(res, 'DELETE /api/academic-calendar/session/:sessionId', err);
    }
  });

  app.post('/api/academic-calendar/session/:sessionId/event', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can add or edit calendar events.' });
        return;
      }
      const sessionId = sanitizeStr(String(req.params.sessionId || ''), 80);
      const body = req.body ?? {};
      const title = sanitizeStr(String(body.title || ''), 140);
      const startDate = String(body.startDate || '').trim();
      const endDateRaw = String(body.endDate || startDate).trim();
      const endDate = endDateRaw < startDate ? startDate : endDateRaw;

      if (!title) {
        res.status(400).json({ error: 'Event title is required.' });
        return;
      }
      if (!isIsoDateString(startDate) || !isIsoDateString(endDate)) {
        res.status(400).json({ error: 'Valid Start Date and End Date (YYYY-MM-DD) are required.' });
        return;
      }

      const allowedCategories = new Set(CALENDAR_EVENT_CATEGORIES.map((c) => c.category));
      const category = allowedCategories.has(body.category)
        ? (body.category as CalendarEventCategory)
        : 'Special School Event';
      const colorKey = VALID_COLORS.includes(body.colorKey)
        ? (body.colorKey as CalendarColorKey)
        : 'green';
      const scope = VALID_SCOPES.includes(body.scope)
        ? (body.scope as CalendarEventScope)
        : 'Common';
      const customHexRaw = sanitizeStr(String(body.customHex || ''), 20);
      const customHex = /^#[0-9a-fA-F]{6}$/.test(customHexRaw) ? customHexRaw : undefined;
      const existingId = sanitizeStr(String(body.id || ''), 80);

      const saved = await mutateAcademicCalendars((current) => {
        const idx = current.findIndex((s) => s.id === sessionId);
        if (idx === -1) {
          throw new Error('NOT_FOUND::Academic calendar session not found.');
        }
        const session = current[idx];
        const eventId = existingId || makeSafeId('calev');
        const nextEvent: AcademicCalendarEvent = {
          id: eventId,
          title,
          startDate,
          endDate,
          category,
          colorKey,
          customHex,
          scope,
          description: sanitizeStr(String(body.description || ''), 360),
          isVacation:
            body.isVacation !== undefined
              ? Boolean(body.isVacation)
              : category === 'Summer Vacation' || category === 'Winter Vacation',
          isNonWorkingHoliday:
            body.isNonWorkingHoliday !== undefined
              ? Boolean(body.isNonWorkingHoliday)
              : colorKey === 'red' || colorKey === 'blue' || colorKey === 'yellow',
          updatedAt: nowLabel(),
          createdAt: nowLabel(),
        };

        const existingIndex = session.events.findIndex((e) => e.id === eventId);
        const nextEvents =
          existingIndex >= 0
            ? session.events.map((e, i) => (i === existingIndex ? { ...e, ...nextEvent } : e))
            : [...session.events, nextEvent];
        nextEvents.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));

        const nextSession: AcademicCalendarSession = {
          ...session,
          events: nextEvents,
          updatedAt: nowLabel(),
        };
        const next = current.map((s, i) => (i === idx ? nextSession : s));
        return { next, result: { event: nextEvent, session: nextSession, sessions: next } };
      });

      await appendActivityLog(
        actor.name,
        existingId ? 'Updated Calendar Event' : 'Added Calendar Event',
        'Academic Calendar',
        `${title} (${startDate}${endDate !== startDate ? ` to ${endDate}` : ''}) [${scope}]`
      );
      res.json(saved);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('NOT_FOUND::')) {
        res.status(404).json({ error: err.message.replace('NOT_FOUND::', '') });
        return;
      }
      sendRouteError(res, 'POST /api/academic-calendar/session/:sessionId/event', err);
    }
  });

  app.delete('/api/academic-calendar/session/:sessionId/event/:eventId', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can delete calendar events.' });
        return;
      }
      const sessionId = sanitizeStr(String(req.params.sessionId || ''), 80);
      const eventId = sanitizeStr(String(req.params.eventId || ''), 80);

      const outcome = await mutateAcademicCalendars((current) => {
        const idx = current.findIndex((s) => s.id === sessionId);
        if (idx === -1) {
          throw new Error('NOT_FOUND::Academic calendar session not found.');
        }
        const session = current[idx];
        const target = session.events.find((e) => e.id === eventId);
        if (!target) {
          throw new Error('NOT_FOUND::Calendar event not found.');
        }
        const nextSession: AcademicCalendarSession = {
          ...session,
          events: session.events.filter((e) => e.id !== eventId),
          updatedAt: nowLabel(),
        };
        const next = current.map((s, i) => (i === idx ? nextSession : s));
        return { next, result: { removedTitle: target.title, session: nextSession, sessions: next } };
      });

      await appendActivityLog(
        actor.name,
        'Deleted Calendar Event',
        'Academic Calendar',
        `Removed "${outcome.removedTitle}" from session ${outcome.session.sessionLabel}.`
      );
      res.json({ session: outcome.session, sessions: outcome.sessions });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('NOT_FOUND::')) {
        res.status(404).json({ error: err.message.replace('NOT_FOUND::', '') });
        return;
      }
      sendRouteError(res, 'DELETE /api/academic-calendar/session/:sessionId/event/:eventId', err);
    }
  });

  app.post('/api/academic-calendar/session/:sessionId/sync-exams', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAcademicCalendar(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can sync examination schedules.' });
        return;
      }
      const sessionId = sanitizeStr(String(req.params.sessionId || ''), 80);
      const examsList = await listExams();

      const synced = await mutateAcademicCalendars((current) => {
        const idx = current.findIndex((s) => s.id === sessionId);
        if (idx === -1) {
          throw new Error('NOT_FOUND::Academic calendar session not found.');
        }
        const session = current[idx];
        const sessionNorm = session.sessionLabel.replace(/\s+/g, '');
        const matchingExams = examsList.filter((ex) => {
          const d = String(ex.examDate || '').trim();
          if (!isIsoDateString(d)) return false;
          const exYear = Number(d.slice(0, 4));
          const exSess = String(ex.session || '').replace(/\s+/g, '');
          return (
            exSess === sessionNorm ||
            exSess.startsWith(String(session.startYear)) ||
            exYear === session.startYear ||
            exYear === session.startYear + 1
          );
        });

        let addedCount = 0;
        const nextEvents = [...session.events];
        for (const ex of matchingExams) {
          const syncId = `exam_sync_${ex.id}`;
          const exists = nextEvents.some(
            (ev) =>
              ev.id === syncId ||
              (ev.title.toLowerCase() === ex.name.trim().toLowerCase() && ev.startDate === ex.examDate)
          );
          if (!exists) {
            addedCount += 1;
            nextEvents.push({
              id: syncId,
              title: ex.name,
              startDate: ex.examDate,
              endDate: ex.examDate,
              category: 'Examination Dates',
              colorKey: 'orange',
              scope: 'School',
              description: `Synced from Examination Schedule (${ex.classesScope || 'All Classes'})`,
              isVacation: false,
              isNonWorkingHoliday: false,
              createdAt: nowLabel(),
              updatedAt: nowLabel(),
            });
          }
        }
        nextEvents.sort((a, b) => a.startDate.localeCompare(b.startDate));
        const nextSession: AcademicCalendarSession = {
          ...session,
          events: nextEvents,
          updatedAt: nowLabel(),
        };
        const next = current.map((s, i) => (i === idx ? nextSession : s));
        return { next, result: { addedCount, session: nextSession, sessions: next } };
      });

      res.json(synced);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('NOT_FOUND::')) {
        res.status(404).json({ error: err.message.replace('NOT_FOUND::', '') });
        return;
      }
      sendRouteError(res, 'POST /api/academic-calendar/session/:sessionId/sync-exams', err);
    }
  });

  // ============================================================================
  // STUDENT & TEACHER ID CARDS STUDIO ENDPOINTS
  // ============================================================================

  const canManageIdCards = (user: AuthUser): boolean =>
    user.role === 'super_admin' ||
    Boolean(user.isDirectorOrPrincipal) ||
    isSuperDesignation(user.designation) ||
    hasUserPermission(user, 'manage_students') ||
    hasUserPermission(user, 'manage_teachers') ||
    hasUserPermission(user, 'manage_school') ||
    hasUserPermission(user, 'manage_exams') ||
    hasUserPermission(user, 'manage_hostel');

  app.get('/api/id-cards', requireAuth, async (_req: AuthedErpRequest, res) => {
    try {
      const data = await getIdCardData();
      res.json(data);
    } catch (err) {
      sendRouteError(res, 'GET /api/id-cards', err);
    }
  });

  app.put('/api/id-cards/config', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageIdCards(actor)) {
        res.status(403).json({ error: 'Only authorized administrators can update ID card template settings.' });
        return;
      }
      const body = req.body ?? {};
      const rawPrincipalSig =
        body.principalSignatureDataUrl !== undefined
          ? body.principalSignatureDataUrl === ''
            ? ''
            : sanitizeImageDataUrl(body.principalSignatureDataUrl)
          : undefined;
      const principalSig =
        rawPrincipalSig !== undefined
          ? rawPrincipalSig
            ? await persistImageToTurso(rawPrincipalSig, {
                category: 'id_card',
                ownerRef: 'config:principal-signature',
                fileName: 'principal-signature',
                isPrivate: false,
              })
            : ''
          : undefined;

      const updated = await mutateIdCardData((current) => {
        const mergedConfig: IdCardTemplateConfig = {
          ...current.config,
          ...body,
          principalSignatureDataUrl:
            principalSig !== undefined ? principalSig : current.config.principalSignatureDataUrl,
        };
        const next: IdCardModuleData = sanitizeIdCardData({
          config: mergedConfig,
          profiles: current.profiles,
        });
        return { next, result: next };
      });

      await appendActivityLog(
        actor.name,
        'Updated ID Card Template',
        'ID Cards',
        `Updated school header, contact, and layout configuration for Student & Teacher ID Cards.`
      );
      res.json(updated);
    } catch (err) {
      sendRouteError(res, 'PUT /api/id-cards/config', err);
    }
  });

  app.put('/api/id-cards/profile/:profileKey', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageIdCards(actor)) {
        res.status(403).json({ error: 'Only authorized staff can update ID card profiles.' });
        return;
      }
      const profileKey = sanitizeStr(String(req.params.profileKey || ''), 120);
      if (!profileKey || (!profileKey.startsWith('student:') && !profileKey.startsWith('teacher:'))) {
        res.status(400).json({ error: 'Invalid ID card profile key.' });
        return;
      }
      const body = req.body ?? {};
      const rawPhotoCandidate =
        body.photoDataUrl !== undefined
          ? body.photoDataUrl === ''
            ? ''
            : sanitizeImageDataUrl(body.photoDataUrl)
          : undefined;
      const photoCandidate =
        rawPhotoCandidate !== undefined
          ? rawPhotoCandidate
            ? await persistImageToTurso(rawPhotoCandidate, {
                category: 'id_card',
                ownerRef: profileKey,
                fileName: profileKey.replace(/[^a-zA-Z0-9_-]/g, '_'),
                isPrivate: false,
              })
            : ''
          : undefined;

      const saved = await mutateIdCardData((current) => {
        const prev = current.profiles[profileKey] || { key: profileKey };
        const nextProfile: IdCardPersonProfile = {
          ...prev,
          key: profileKey,
          photoDataUrl: photoCandidate !== undefined ? photoCandidate : prev.photoDataUrl,
          dob: body.dob !== undefined ? sanitizeStr(String(body.dob), 30) : prev.dob,
          address: body.address !== undefined ? sanitizeStr(String(body.address), 220) : prev.address,
          bloodGroup:
            body.bloodGroup !== undefined ? sanitizeStr(String(body.bloodGroup), 12) : prev.bloodGroup,
          employeeCode:
            body.employeeCode !== undefined ? sanitizeStr(String(body.employeeCode), 30) : prev.employeeCode,
          customPhone:
            body.customPhone !== undefined ? sanitizeStr(String(body.customPhone), 30) : prev.customPhone,
          updatedAt: nowLabel(),
        };
        const next: IdCardModuleData = sanitizeIdCardData({
          config: current.config,
          profiles: {
            ...current.profiles,
            [profileKey]: nextProfile,
          },
        });
        return { next, result: { profile: nextProfile, data: next } };
      });

      // Also sync uploaded teacher photo into Teachers directory if photo was updated
      if (profileKey.startsWith('teacher:') && photoCandidate !== undefined) {
        const teacherId = profileKey.slice('teacher:'.length);
        try {
          const allTeachers = await listTeachers();
          const matched = allTeachers.find((t) => t.id === teacherId);
          if (matched) {
            await upsertTeacher({ ...matched, photoDataUrl: photoCandidate });
          }
        } catch {
          // non-blocking photo mirror
        }
      }

      await appendActivityLog(
        actor.name,
        'Updated ID Card Profile',
        'ID Cards',
        `Updated photo/profile details for ${profileKey}.`
      );
      res.json(saved);
    } catch (err) {
      sendRouteError(res, 'PUT /api/id-cards/profile/:profileKey', err);
    }
  });

  // ========================================================================
  // 11. ONLINE ADMISSION PORTAL & PARENT'S IDENTITY CARD ROUTES
  // ========================================================================

  const canManageAdmissions = (actor: AuthUser) =>
    actor.role === 'super_admin' ||
    Boolean(actor.isDirectorOrPrincipal) ||
    isSuperDesignation(actor.designation) ||
    hasUserPermission(actor, 'manage_students') ||
    hasUserPermission(actor, 'manage_school');

  const isSuperAdmissionAdmin = (actor: AuthUser) =>
    actor.role === 'super_admin' ||
    Boolean(actor.isDirectorOrPrincipal) ||
    isSuperDesignation(actor.designation);

  const admissionSubmitHits = new Map<string, number[]>();
  const admissionTrackHits = new Map<string, number[]>();

  function allowRateLimitedHit(bucket: Map<string, number[]>, ip: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (bucket.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      bucket.set(ip, recent);
      return false;
    }
    recent.push(now);
    bucket.set(ip, recent);
    if (bucket.size > 500) {
      for (const [k, list] of bucket.entries()) {
        if (!list.some((t) => now - t < windowMs)) bucket.delete(k);
      }
    }
    return true;
  }

  function formatRegNo(year: string, seq: number): string {
    return formatYearlyAdmissionNo(year, seq);
  }

  function computeNextSerialForYear(
    year: string,
    applications: OnlineAdmissionRecord[],
    studentsList: StudentRecord[]
  ): number {
    let maxSeq = 0;
    let studentYearCount = 0;
    for (const appRec of applications) {
      const parsed = parseAdmissionSeqForYear(appRec.regNo, year);
      if (parsed > maxSeq) maxSeq = parsed;
      if (appRec.admissionYear === Number(year) && (appRec.admissionSerialNo || 0) > maxSeq) {
        maxSeq = appRec.admissionSerialNo || 0;
      }
    }
    for (const stu of studentsList) {
      const parsed = parseAdmissionSeqForYear(stu.admissionNo, year);
      if (parsed > maxSeq) maxSeq = parsed;
      if (stu.admissionDate && stu.admissionDate.startsWith(`${year}-`)) {
        studentYearCount += 1;
      }
    }
    return Math.max(maxSeq, studentYearCount) + 1;
  }

  async function buildPublicAdmissionFeeCatalog(
    config: OnlineAdmissionConfig
  ): Promise<PublicAdmissionFeeCatalog> {
    const [classFeesRaw, hostelRaw, schoolFeeRaw] = await Promise.all([
      listClassFees().catch(() => []),
      getHostelData().catch(() => null),
      getSchoolFeeData().catch(() => null),
    ]);
    const hostelMonthlyFee = Number(
      hostelRaw?.feeSettings?.defaultMonthlyFee ?? DEFAULT_HOSTEL_FEE_SETTINGS.defaultMonthlyFee ?? 3000
    );
    const externalItems = (
      schoolFeeRaw?.settings?.externalFeePresets &&
      schoolFeeRaw.settings.externalFeePresets.length > 0
        ? schoolFeeRaw.settings.externalFeePresets
        : DEFAULT_SCHOOL_FEE_SETTINGS.externalFeePresets
    ).map((item) => ({
      name: sanitizeStr(String(item.name || ''), 60),
      defaultAmount: Math.max(0, Number(item.defaultAmount) || 0),
    }));

    const customAdmissionItems: AdmissionCustomFeeItem[] = Array.isArray(config.customAdmissionItems)
      ? config.customAdmissionItems
          .filter((item) => item && typeof item === 'object' && String(item.label || '').trim())
          .slice(0, 20)
          .map((item) => ({
            label: sanitizeStr(String(item.label || ''), 80).trim(),
            amount: Math.max(0, Math.min(500000, Math.round(Number(item.amount) || 0))),
            frequency:
              item.frequency === 'Monthly'
                ? 'Monthly'
                : item.frequency === 'Annual'
                  ? 'Annual'
                  : 'One-Time',
            applyTo:
              item.applyTo === 'School Only' || item.applyTo === 'Hostel + School'
                ? item.applyTo
                : 'All',
            note: sanitizeStr(String(item.note || ''), 120).trim() || undefined,
          }))
      : [];

    return {
      schoolAdmissionFee: Math.max(0, Number(config.schoolAdmissionFee ?? 0) || 0),
      hostelAdmissionFee: Math.max(
        0,
        Number(config.hostelAdmissionFee ?? DEFAULT_ONLINE_ADMISSION_CONFIG.hostelAdmissionFee ?? 4850) || 0
      ),
      hostelMonthlyFee: Math.max(0, hostelMonthlyFee || 0),
      transportMonthlyFee: Math.max(0, Number(config.transportMonthlyFee ?? 0) || 0),
      feeNote:
        config.feeNote?.trim() ||
        DEFAULT_ONLINE_ADMISSION_CONFIG.feeNote ||
        '',
      customAdmissionItems,
      classFees: classFeesRaw.map((cf) => ({
        className: cf.className,
        monthlyFee: Math.max(0, Number(cf.monthlyFee) || 0),
        annualFee: Math.max(0, Number(cf.annualFee) || 0),
        totalFee: Math.max(0, Number(cf.totalFee) || 0),
      })),
      externalItems,
    };
  }

  function sanitizeAdmissionPhoto(raw: unknown): string {
    const s = sanitizeImageDataUrl(raw);
    if (!s || s.length > 900_000) return '';
    return s;
  }

  app.get('/api/online-admission/public-config', async (_req, res) => {
    try {
      const [admData, classesList, studentsList, modulePerms] = await Promise.all([
        getOnlineAdmissionData(),
        listClasses().catch(() => []),
        listStudents().catch(() => []),
        import('../db/modulePermissionsRepo.ts').then((m) => m.getModulePermissions()).catch(() => null),
      ]);
      const moduleEnabled = modulePerms ? modulePerms.permissions.onlineAdmission : true;
      const feeCatalog = await buildPublicAdmissionFeeCatalog(admData.config);
      const classNames = classesList
        .slice()
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
        .map((c) => c.name)
        .filter(Boolean);
      const fallbackClasses = [
        'Nursery',
        'LKG',
        'UKG',
        'Class 1',
        'Class 2',
        'Class 3',
        'Class 4',
        'Class 5',
        'Class 6',
        'Class 7',
        'Class 8',
        'Class 9',
        'Class 10',
      ];
      const admissionYear = extractAdmissionYear(admData.config.sessionLabel, getIstTodayIso());
      const nextSerial = computeNextSerialForYear(admissionYear, admData.applications, studentsList);
      res.json({
        config: {
          ...admData.config,
          isOpen: moduleEnabled && admData.config.isOpen,
        },
        moduleEnabled,
        classes: classNames.length > 0 ? classNames : fallbackClasses,
        feeCatalog,
        nextAdmissionNoPreview: formatRegNo(admissionYear, nextSerial),
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/online-admission/public-config', err);
    }
  });

  app.post('/api/online-admission/submit', async (req, res) => {
    try {
      const clientIp = String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
      if (!allowRateLimitedHit(admissionSubmitHits, clientIp, 12, 10 * 60 * 1000)) {
        res.status(429).json({
          error: 'Too many admission submissions from this device. Please try again after a few minutes.',
        });
        return;
      }

      const modulePerms = await import('../db/modulePermissionsRepo.ts')
        .then((m) => m.getModulePermissions())
        .catch(() => null);
      if (modulePerms && !modulePerms.permissions.onlineAdmission) {
        res.status(403).json({
          error: 'Online admission module is currently turned OFF by Super Admin.',
        });
        return;
      }

      const currentData = await getOnlineAdmissionData();
      if (!currentData.config.isOpen) {
        res.status(403).json({
          error:
            currentData.config.closedMessage ||
            'Online admission is currently closed by the school administration.',
        });
        return;
      }

      const b = req.body ?? {};
      const studentName = sanitizeStr(String(b.studentName || ''), 120).trim();
      const fatherName = sanitizeStr(String(b.fatherName || ''), 120).trim();
      const motherName = sanitizeStr(String(b.motherName || ''), 120).trim();
      const classApplying = normalizeClassName(sanitizeStr(String(b.classApplying || ''), 40));
      const dob = sanitizeStr(String(b.dob || ''), 20);
      const genderRaw = sanitizeStr(String(b.gender || ''), 20);
      const gender: 'Male' | 'Female' | 'Other' =
        genderRaw === 'Female' ? 'Female' : genderRaw === 'Other' ? 'Other' : 'Male';
      const admissionType: OnlineAdmissionType =
        b.admissionType === 'Hostel + School' ? 'Hostel + School' : 'School Only';
      const transportRequired = Boolean(b.transportRequired);
      const rawPhone = sanitizeStr(String(b.phone || ''), 30);
      const parsedPhone = normalizeSmsPhone(rawPhone);
      const permanentAddress = sanitizeStr(String(b.permanentAddress || ''), 280).trim();
      const declarationAccepted = Boolean(b.declarationAccepted);

      if (!studentName || studentName.length < 2) {
        res.status(400).json({ error: 'Student full name is required.' });
        return;
      }
      if (!fatherName || fatherName.length < 2) {
        res.status(400).json({ error: "Father's name is required." });
        return;
      }
      if (!motherName || motherName.length < 2) {
        res.status(400).json({ error: "Mother's name is required." });
        return;
      }
      if (!classApplying) {
        res.status(400).json({ error: 'Please select the class applying for.' });
        return;
      }
      if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
        res.status(400).json({ error: 'Please provide a valid Date of Birth.' });
        return;
      }
      if (!parsedPhone.valid) {
        res.status(400).json({
          error: 'Please enter a valid 10-digit mobile number or international (+E.164) number.',
        });
        return;
      }
      if (!permanentAddress || permanentAddress.length < 4) {
        res.status(400).json({ error: 'Permanent address is required.' });
        return;
      }
      if (!declarationAccepted) {
        res.status(400).json({ error: 'Please accept the parent/guardian declaration before submitting.' });
        return;
      }

      const altPhoneRaw = sanitizeStr(String(b.altPhone || ''), 30);
      const altPhoneParsed = altPhoneRaw ? normalizeSmsPhone(altPhoneRaw) : null;
      const emergencyPhoneRaw = sanitizeStr(String(b.emergencyContactPhone || ''), 30);
      const emergencyPhoneParsed = emergencyPhoneRaw ? normalizeSmsPhone(emergencyPhoneRaw) : null;
      const emailRaw = sanitizeStr(String(b.email || ''), 120).trim();
      if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
        res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
        return;
      }

      const aadhaarDigits = String(b.aadhaarNo || '').replace(/\D/g, '').slice(0, 12);
      const fatherAadhaarDigits = String(b.fatherAadhaar || '').replace(/\D/g, '').slice(0, 12);
      const motherAadhaarDigits = String(b.motherAadhaar || '').replace(/\D/g, '').slice(0, 12);
      const pinDigits = String(b.pinCode || '').replace(/\D/g, '').slice(0, 6);
      const allowedDocs = new Set<string>(ADMISSION_DOCUMENT_OPTIONS);
      const documentsChecklist = Array.isArray(b.documentsChecklist)
        ? b.documentsChecklist
            .map((item: unknown) => sanitizeStr(String(item || ''), 80))
            .filter((item: string) => allowedDocs.has(item))
        : [];
      const todayIso = getIstTodayIso();
      const admissionYear = extractAdmissionYear(currentData.config.sessionLabel, todayIso);

      // Compute fee breakdown strictly on the server from real school/hostel fee settings
      const [feeCatalog, studentsList] = await Promise.all([
        buildPublicAdmissionFeeCatalog(currentData.config),
        listStudents().catch(() => []),
      ]);
      const feeSnapshot = computeAdmissionFeeBreakdown(
        feeCatalog,
        classApplying,
        admissionType,
        transportRequired
      );

      const preAdmId = makeSafeId('oadm');
      const photoWarnings: string[] = [];
      const safeUploadPhoto = async (
        raw: unknown,
        category: 'admission_photo' | 'admission_aadhaar',
        ownerSuffix: string,
        fileName: string,
        label: string,
        isPrivate: boolean
      ): Promise<string> => {
        const cleaned = sanitizeAdmissionPhoto(raw);
        if (!cleaned) return '';
        try {
          return await persistImageToTurso(cleaned, {
            category,
            ownerRef: `${preAdmId}:${ownerSuffix}`,
            fileName,
            isPrivate,
          });
        } catch (uploadErr) {
          console.warn(`Online admission photo upload warning (${label}):`, uploadErr);
          photoWarnings.push(label);
          return '';
        }
      };

      const [
        studentPhotoUrl,
        fatherPhotoUrl,
        motherPhotoUrl,
        studentAadhaarUrl,
        fatherAadhaarUrl,
        motherAadhaarUrl,
      ] = await Promise.all([
        safeUploadPhoto(b.studentPhotoDataUrl, 'admission_photo', 'student', 'student-photo', 'Student Photo', false),
        safeUploadPhoto(b.fatherPhotoDataUrl, 'admission_photo', 'father', 'father-photo', "Father's Photo", false),
        safeUploadPhoto(b.motherPhotoDataUrl, 'admission_photo', 'mother', 'mother-photo', "Mother's Photo", false),
        safeUploadPhoto(b.studentAadhaarCardDataUrl, 'admission_aadhaar', 'student-aadhaar', 'student-aadhaar', 'Student Aadhaar', true),
        safeUploadPhoto(b.fatherAadhaarCardDataUrl, 'admission_aadhaar', 'father-aadhaar', 'father-aadhaar', "Father's Aadhaar", true),
        safeUploadPhoto(b.motherAadhaarCardDataUrl, 'admission_aadhaar', 'mother-aadhaar', 'mother-aadhaar', "Mother's Aadhaar", true),
      ]);

      const saved = await appendOnlineAdmissionRecord((cur) => {
        const serialNo = computeNextSerialForYear(admissionYear, cur.applications, studentsList);
        const regNo = formatRegNo(admissionYear, serialNo);
        const record: OnlineAdmissionRecord = {
          id: preAdmId,
          regNo,
          admissionYear: Number(admissionYear),
          admissionSerialNo: serialNo,
          status: 'Pending',
          admissionType,
          session: sanitizeStr(String(b.session || cur.config.sessionLabel || '2026-27'), 30),
          classApplying,
          previousSchool: sanitizeStr(String(b.previousSchool || ''), 140) || undefined,
          previousClass: sanitizeStr(String(b.previousClass || ''), 40) || undefined,
          previousPercentage: sanitizeStr(String(b.previousPercentage || ''), 20) || undefined,
          previousResultStatus: sanitizeStr(String(b.previousResultStatus || ''), 30) || undefined,
          tcNo: sanitizeStr(String(b.tcNo || ''), 60) || undefined,
          penNo: sanitizeStr(String(b.penNo || ''), 40) || undefined,
          birthCertNo: sanitizeStr(String(b.birthCertNo || ''), 60) || undefined,

          studentName,
          dob,
          gender,
          bloodGroup: sanitizeStr(String(b.bloodGroup || ''), 10) || undefined,
          category: sanitizeStr(String(b.category || ''), 30) || undefined,
          caste: sanitizeStr(String(b.caste || ''), 60) || undefined,
          religion: sanitizeStr(String(b.religion || ''), 40) || undefined,
          motherTongue: sanitizeStr(String(b.motherTongue || ''), 40) || undefined,
          aadhaarNo: aadhaarDigits || undefined,
          nationality: sanitizeStr(String(b.nationality || 'Indian'), 40) || 'Indian',
          identificationMark: sanitizeStr(String(b.identificationMark || ''), 120) || undefined,
          medicalConditions: sanitizeStr(String(b.medicalConditions || ''), 200) || undefined,

          fatherName,
          fatherOccupation: sanitizeStr(String(b.fatherOccupation || ''), 80) || undefined,
          fatherEducation: sanitizeStr(String(b.fatherEducation || ''), 60) || undefined,
          fatherAadhaar: fatherAadhaarDigits || undefined,
          motherName,
          motherOccupation: sanitizeStr(String(b.motherOccupation || ''), 80) || undefined,
          motherEducation: sanitizeStr(String(b.motherEducation || ''), 60) || undefined,
          motherAadhaar: motherAadhaarDigits || undefined,
          annualFamilyIncome: sanitizeStr(String(b.annualFamilyIncome || ''), 40) || undefined,
          guardianName: sanitizeStr(String(b.guardianName || ''), 100) || undefined,
          guardianRelation: sanitizeStr(String(b.guardianRelation || ''), 60) || undefined,
          siblingInfo: sanitizeStr(String(b.siblingInfo || ''), 160) || undefined,

          phone: parsedPhone.digits10 || parsedPhone.e164,
          altPhone: altPhoneParsed?.valid ? altPhoneParsed.digits10 || altPhoneParsed.e164 : undefined,
          emergencyContactName: sanitizeStr(String(b.emergencyContactName || ''), 100) || undefined,
          emergencyContactPhone: emergencyPhoneParsed?.valid
            ? emergencyPhoneParsed.digits10 || emergencyPhoneParsed.e164
            : undefined,
          email: emailRaw || undefined,

          transportRequired,
          transportPickupPoint: transportRequired
            ? sanitizeStr(String(b.transportPickupPoint || ''), 120) || undefined
            : undefined,
          documentsChecklist: documentsChecklist.length > 0 ? documentsChecklist : undefined,

          permanentAddress,
          villageCity: sanitizeStr(String(b.villageCity || ''), 80) || undefined,
          postOffice: sanitizeStr(String(b.postOffice || ''), 80) || undefined,
          district: sanitizeStr(String(b.district || ''), 80) || undefined,
          state: sanitizeStr(String(b.state || 'Jharkhand'), 60) || undefined,
          pinCode: pinDigits || undefined,
          currentAddress: sanitizeStr(String(b.currentAddress || ''), 280) || undefined,

          studentPhotoDataUrl: studentPhotoUrl || undefined,
          fatherPhotoDataUrl: fatherPhotoUrl || undefined,
          motherPhotoDataUrl: motherPhotoUrl || undefined,

          studentAadhaarCardDataUrl: studentAadhaarUrl || undefined,
          fatherAadhaarCardDataUrl: fatherAadhaarUrl || undefined,
          motherAadhaarCardDataUrl: motherAadhaarUrl || undefined,

          feeSnapshot,

          declarationAccepted: true,
          admissionDate: todayIso,
          submittedAt: nowLabel(),
          submittedAtIso: new Date().toISOString(),
        };

        return { record, nextSeq: serialNo + 1 };
      });

      await appendActivityLog(
        studentName,
        'Submitted Online Admission Form',
        'Online Admissions',
        `Reg No: ${saved.application.regNo} • Class: ${saved.application.classApplying} (${saved.application.admissionType})${
          photoWarnings.length ? ` • Pending photo upload: ${photoWarnings.join(', ')}` : ''
        }`
      ).catch(() => {});

      res.status(201).json({
        ...saved,
        ...(photoWarnings.length > 0
          ? {
              warning: `Form submitted successfully! Note: ${photoWarnings.join(', ')} could not be uploaded right now — please bring copies during verification.`,
            }
          : {}),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMISSION_CLOSED') {
        res.status(403).json({
          error: 'Online admission is currently closed by the school administration.',
        });
        return;
      }
      sendRouteError(res, 'POST /api/online-admission/submit', err);
    }
  });

  app.get('/api/online-admission/track', async (req, res) => {
    try {
      const clientIp = String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
      if (!allowRateLimitedHit(admissionTrackHits, clientIp, 30, 5 * 60 * 1000)) {
        res.status(429).json({ error: 'Too many lookup attempts. Please wait a minute and retry.' });
        return;
      }

      const regNoQuery = sanitizeStr(String(req.query.regNo || ''), 40).trim().toUpperCase();
      const phoneQuery = normalizeSmsPhone(sanitizeStr(String(req.query.phone || ''), 30));
      if (!regNoQuery || !phoneQuery.valid) {
        res.status(400).json({
          error: 'Enter both your Admission / Reg. No. (e.g. 15/2026) and registered mobile number.',
        });
        return;
      }

      const admData = await getOnlineAdmissionData();
      const matched = admData.applications.find((appRec) => {
        const recPhone = normalizeSmsPhone(appRec.phone);
        const phoneMatch =
          (recPhone.valid && recPhone.e164 === phoneQuery.e164) ||
          (recPhone.valid && phoneQuery.digits10 && recPhone.digits10 === phoneQuery.digits10);
        return appRec.regNo.toUpperCase() === regNoQuery && phoneMatch;
      });

      if (!matched) {
        res.status(404).json({
          error: 'No admission form matched this Registration No. and Mobile Number.',
        });
        return;
      }

      res.json({ config: admData.config, application: matched });
    } catch (err) {
      sendRouteError(res, 'GET /api/online-admission/track', err);
    }
  });

  app.get('/api/online-admission/admin/list', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAdmissions(actor)) {
        res.status(403).json({ error: 'Student or School management permission is required.' });
        return;
      }
      const data = await getOnlineAdmissionData();
      const feeCatalog = await buildPublicAdmissionFeeCatalog(data.config);
      res.json({ config: data.config, applications: data.applications, feeCatalog });
    } catch (err) {
      sendRouteError(res, 'GET /api/online-admission/admin/list', err);
    }
  });

  app.put('/api/online-admission/admin/config', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperAdmissionAdmin(actor)) {
        res.status(403).json({
          error: 'Only Super Admin can open/close online admissions or update admission form settings.',
        });
        return;
      }
      const b = req.body ?? {};
      const updated = await mutateOnlineAdmissionData((cur) => {
        const nextConfig: OnlineAdmissionConfig = {
          isOpen: b.isOpen !== undefined ? Boolean(b.isOpen) : cur.config.isOpen,
          sessionLabel:
            sanitizeStr(String(b.sessionLabel ?? cur.config.sessionLabel), 30) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.sessionLabel,
          schoolTitle:
            sanitizeStr(String(b.schoolTitle ?? cur.config.schoolTitle), 140) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.schoolTitle,
          schoolAddress:
            sanitizeStr(String(b.schoolAddress ?? cur.config.schoolAddress), 220) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.schoolAddress,
          contactNumbers:
            sanitizeStr(String(b.contactNumbers ?? cur.config.contactNumbers), 120) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.contactNumbers,
          email:
            sanitizeStr(String(b.email ?? cur.config.email), 120) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.email,
          noticeBanner:
            sanitizeStr(String(b.noticeBanner ?? cur.config.noticeBanner), 400) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.noticeBanner,
          closedMessage:
            sanitizeStr(String(b.closedMessage ?? cur.config.closedMessage), 400) ||
            DEFAULT_ONLINE_ADMISSION_CONFIG.closedMessage,
          schoolAdmissionFee:
            b.schoolAdmissionFee !== undefined
              ? Math.max(0, Math.min(100000, Number(b.schoolAdmissionFee) || 0))
              : cur.config.schoolAdmissionFee ?? DEFAULT_ONLINE_ADMISSION_CONFIG.schoolAdmissionFee ?? 0,
          hostelAdmissionFee:
            b.hostelAdmissionFee !== undefined
              ? Math.max(0, Math.min(100000, Number(b.hostelAdmissionFee) || 0))
              : cur.config.hostelAdmissionFee ?? DEFAULT_ONLINE_ADMISSION_CONFIG.hostelAdmissionFee ?? 4850,
          transportMonthlyFee:
            b.transportMonthlyFee !== undefined
              ? Math.max(0, Math.min(50000, Number(b.transportMonthlyFee) || 0))
              : cur.config.transportMonthlyFee ?? DEFAULT_ONLINE_ADMISSION_CONFIG.transportMonthlyFee ?? 0,
          customAdmissionItems:
            b.customAdmissionItems !== undefined && Array.isArray(b.customAdmissionItems)
              ? b.customAdmissionItems
                  .filter((item: unknown) => item && typeof item === 'object')
                  .slice(0, 20)
                  .map((rawItem: Record<string, unknown>) => ({
                    label: sanitizeStr(String(rawItem.label || ''), 80).trim(),
                    amount: Math.max(0, Math.min(500000, Math.round(Number(rawItem.amount) || 0))),
                    frequency:
                      rawItem.frequency === 'Monthly'
                        ? ('Monthly' as const)
                        : rawItem.frequency === 'Annual'
                          ? ('Annual' as const)
                          : ('One-Time' as const),
                    applyTo:
                      rawItem.applyTo === 'School Only' || rawItem.applyTo === 'Hostel + School'
                        ? rawItem.applyTo
                        : ('All' as const),
                    note: sanitizeStr(String(rawItem.note || ''), 120).trim() || undefined,
                  }))
                  .filter((item: AdmissionCustomFeeItem) => item.label.length > 0)
              : cur.config.customAdmissionItems ?? [],
          feeNote:
            b.feeNote !== undefined
              ? sanitizeStr(String(b.feeNote || ''), 300)
              : cur.config.feeNote ?? DEFAULT_ONLINE_ADMISSION_CONFIG.feeNote,
          updatedAt: nowLabel(),
          updatedBy: actor.name,
        };
        return {
          next: { ...cur, config: nextConfig },
          result: nextConfig,
        };
      });

      await appendActivityLog(
        actor.name,
        updated.isOpen ? 'Opened Online Admissions' : 'Closed Online Admissions',
        'Online Admissions',
        `Online admission status set to ${updated.isOpen ? 'OPEN' : 'CLOSED'} (Session ${updated.sessionLabel}).`
      );
      const feeCatalog = await buildPublicAdmissionFeeCatalog(updated);
      res.json({ config: updated, feeCatalog });
    } catch (err) {
      sendRouteError(res, 'PUT /api/online-admission/admin/config', err);
    }
  });

  app.put('/api/online-admission/admin/:id/fee', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAdmissions(actor)) {
        res.status(403).json({ error: 'Student or School management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      const b = req.body ?? {};
      const allowedModes = new Set<AdmissionPaymentMode>([
        'Cash',
        'UPI',
        'Bank Transfer',
        'Cheque',
        'Card',
        'Other',
      ]);

      const rawMandatory = Array.isArray(b.mandatoryItems) ? b.mandatoryItems : null;
      if (!rawMandatory || rawMandatory.length === 0) {
        res.status(400).json({ error: 'At least one admission fee item is required.' });
        return;
      }

      const mandatoryItems: AdmissionFeeLineItem[] = rawMandatory
        .slice(0, 30)
        .filter((item: unknown) => item && typeof item === 'object')
        .map((item: Record<string, unknown>) => ({
          label: sanitizeStr(String(item.label || ''), 100).trim(),
          amount: Math.max(0, Math.min(500000, Math.round(Number(item.amount) || 0))),
          frequency:
            item.frequency === 'Monthly'
              ? ('Monthly' as const)
              : item.frequency === 'Annual'
                ? ('Annual' as const)
                : ('One-Time' as const),
          note: sanitizeStr(String(item.note || ''), 140).trim() || undefined,
        }))
        .filter((item: AdmissionFeeLineItem) => item.label.length > 0);

      if (mandatoryItems.length === 0) {
        res.status(400).json({ error: 'Please provide valid fee item labels.' });
        return;
      }

      const optionalItems: AdmissionFeeLineItem[] = Array.isArray(b.optionalItems)
        ? b.optionalItems
            .slice(0, 30)
            .filter((item: unknown) => item && typeof item === 'object')
            .map((item: Record<string, unknown>) => ({
              label: sanitizeStr(String(item.label || ''), 100).trim(),
              amount: Math.max(0, Math.min(500000, Math.round(Number(item.amount) || 0))),
              frequency: 'Optional' as const,
              note: sanitizeStr(String(item.note || ''), 140).trim() || undefined,
            }))
            .filter((item: AdmissionFeeLineItem) => item.label.length > 0)
        : [];

      const discountAmount = Math.max(0, Math.min(500000, Math.round(Number(b.discountAmount) || 0)));
      const discountReason = sanitizeStr(String(b.discountReason || ''), 160).trim() || undefined;
      const paidAtAdmission = Math.max(0, Math.min(500000, Math.round(Number(b.paidAtAdmission) || 0)));
      const rawMode = sanitizeStr(String(b.paymentMode || ''), 30) as AdmissionPaymentMode;
      const paymentMode = allowedModes.has(rawMode) ? rawMode : undefined;
      const rawPayDate = sanitizeStr(String(b.paymentDate || ''), 20).trim();
      const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(rawPayDate) ? rawPayDate : undefined;
      const receiptNo = sanitizeStr(String(b.receiptNo || ''), 60).trim() || undefined;
      const feeNote = sanitizeStr(String(b.feeNote || ''), 400).trim() || undefined;

      const updatedRecord = await updateSingleOnlineAdmissionRecord(id, (prev) => {
        const base = prev.feeSnapshot;
        const transportRequired =
          b.transportRequired !== undefined
            ? Boolean(b.transportRequired)
            : Boolean(base?.transportRequired ?? prev.transportRequired);
        const admissionType: OnlineAdmissionType =
          b.admissionType === 'Hostel + School' || b.admissionType === 'School Only'
            ? b.admissionType
            : base?.admissionType || prev.admissionType;

        const nextSnapshot = recalcAdmissionFeeBreakdown({
          className: base?.className || prev.classApplying,
          admissionType,
          transportRequired,
          schoolAdmissionFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.schoolAdmissionFee ?? base?.schoolAdmissionFee ?? 0) || 0))
          ),
          schoolMonthlyFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.schoolMonthlyFee ?? base?.schoolMonthlyFee ?? 0) || 0))
          ),
          schoolAnnualFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.schoolAnnualFee ?? base?.schoolAnnualFee ?? 0) || 0))
          ),
          hostelAdmissionFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.hostelAdmissionFee ?? base?.hostelAdmissionFee ?? 0) || 0))
          ),
          hostelMonthlyFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.hostelMonthlyFee ?? base?.hostelMonthlyFee ?? 0) || 0))
          ),
          transportMonthlyFee: Math.max(
            0,
            Math.min(500000, Math.round(Number(b.transportMonthlyFee ?? base?.transportMonthlyFee ?? 0) || 0))
          ),
          mandatoryItems,
          optionalItems,
          discountAmount,
          discountReason,
          paidAtAdmission,
          paymentMode,
          paymentDate,
          receiptNo,
          feeNote,
          isCustomEdited: true,
          editedBy: actor.name,
          editedAt: nowLabel(),
        });

        return {
          ...prev,
          admissionType,
          transportRequired,
          feeSnapshot: nextSnapshot,
        };
      });

      await appendActivityLog(
        actor.name,
        'Updated Admission Fee',
        'Online Admissions',
        `${updatedRecord.studentName} (${updatedRecord.regNo}) — Payable: ₹${updatedRecord.feeSnapshot?.totalPayableAtAdmission ?? 0}, Paid: ₹${updatedRecord.feeSnapshot?.paidAtAdmission ?? 0}, Due: ₹${updatedRecord.feeSnapshot?.balanceDue ?? 0}`
      );

      res.json({ application: updatedRecord });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }
      sendRouteError(res, 'PUT /api/online-admission/admin/:id/fee', err);
    }
  });

  app.post('/api/online-admission/admin/:id/review', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!canManageAdmissions(actor)) {
        res.status(403).json({ error: 'Student or School management permission is required.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      const b = req.body ?? {};
      const action = sanitizeStr(String(b.action || ''), 20);
      if (action !== 'approve' && action !== 'reject' && action !== 'pending') {
        res.status(400).json({ error: 'Action must be approve, reject, or pending.' });
        return;
      }
      const adminRemarks = sanitizeStr(String(b.adminRemarks || ''), 300);
      const requestedAdmissionDate = sanitizeStr(String(b.admissionDate || ''), 20);
      const requestedAdmissionType: OnlineAdmissionType | undefined =
        b.admissionType === 'Hostel + School' || b.admissionType === 'School Only'
          ? b.admissionType
          : undefined;
      const requestedRoomId = sanitizeStr(String(b.roomId || ''), 80);

      const admData = await getOnlineAdmissionData();
      const target = admData.applications.find((a) => a.id === id);
      if (!target) {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }

      const finalAdmissionType: OnlineAdmissionType = requestedAdmissionType || target.admissionType;
      const nextStatus: OnlineAdmissionStatus =
        action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : 'Pending';
      const resolvedAdmDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedAdmissionDate)
        ? requestedAdmissionDate
        : target.admissionDate || getIstTodayIso();

      if (action === 'approve' && finalAdmissionType === 'Hostel + School' && requestedRoomId) {
        const curHostel = await getHostelData();
        const targetRoom = curHostel.rooms.find((r) => r.id === requestedRoomId);
        if (!targetRoom) {
          res.status(400).json({ error: 'Selected Hostel Room was not found.' });
          return;
        }
        const occupied = curHostel.allocations.filter(
          (a) => a.roomId === targetRoom.id && a.status === 'Active'
        ).length;
        if (occupied >= targetRoom.totalBeds) {
          res.status(400).json({
            error: `Room ${targetRoom.roomNo} is already full (${targetRoom.totalBeds}/${targetRoom.totalBeds} beds).`,
          });
          return;
        }
      }

      let enrolledStudentId = target.enrolledStudentId;
      let enrolledAdmissionNo = target.enrolledAdmissionNo;

      // Enroll student into the main Students directory when approved (once only)
      if (action === 'approve' && !enrolledStudentId) {
        const allStudents = await listStudents();
        const sameClass = allStudents.filter(
          (s) => normalizeClassName(s.className) === normalizeClassName(target.classApplying)
        );
        const maxRoll = sameClass.reduce((max, s) => {
          const n = parseInt(String(s.rollNo || '').replace(/\D/g, ''), 10);
          return Number.isFinite(n) && n > max ? n : max;
        }, 0);
        const newStudentId = makeSafeId('stu');
        const admissionNo = target.regNo;
        const resolvedStudentType: 'School' | 'Hostel' =
          finalAdmissionType === 'Hostel + School' ? 'Hostel' : 'School';

        const studentRecord: StudentRecord = {
          id: newStudentId,
          ownerId: actor.id || 'super_admin',
          name: target.studentName,
          className: normalizeClassName(target.classApplying),
          section: 'A',
          rollNo: String(maxRoll + 1),
          admissionNo,
          fatherName: target.fatherName,
          motherName: target.motherName,
          phone: target.phone,
          gender: target.gender,
          session: target.session || admData.config.sessionLabel || '2026-27',
          status: 'Active',
          studentType: resolvedStudentType,
          admissionDate: resolvedAdmDate,
          photoDataUrl: target.studentPhotoDataUrl || '',
          createdAt: nowLabel(),
          updatedAt: nowLabel(),
        };

        await upsertStudent(studentRecord);
        await setStudentAdmissionDate(newStudentId, resolvedAdmDate).catch(() => {});
        await setStudentType(newStudentId, resolvedStudentType).catch(() => {});

        if (resolvedStudentType === 'Hostel' && requestedRoomId) {
          let createdAlloc: HostelAllocation | null = null;
          await mutateHostelData((cur) => {
            const room = cur.rooms.find((r) => r.id === requestedRoomId);
            if (!room) return { next: cur, result: null };
            const alloc: HostelAllocation = {
              id: makeSafeId('hal'),
              studentId: newStudentId,
              studentName: studentRecord.name,
              className: studentRecord.className,
              section: studentRecord.section,
              rollNo: studentRecord.rollNo,
              roomId: room.id,
              wingBlock: room.wingBlock,
              roomNo: room.roomNo,
              bedNo: 'Bed 1',
              monthlyHostelFee: target.feeSnapshot?.hostelMonthlyFee || room.monthlyFee,
              admittedOn: resolvedAdmDate,
              guardianPhone: studentRecord.phone || '',
              status: 'Active',
              notes: `Auto-allocated on Online Admission approval (${target.regNo})`,
              updatedBy: actor.name,
              updatedAt: nowLabel(),
            };
            const allocations = [alloc, ...cur.allocations];
            const synced = syncHostelBillingEngine({ ...cur, allocations }, getIstTodayIso(), actor.name);
            createdAlloc = alloc;
            return {
              next: { ...cur, allocations, installments: synced.installments },
              result: alloc,
            };
          });
          if (createdAlloc) {
            await mirrorHostelAllocationToSql(createdAlloc).catch(() => {});
          }
        }

        if (target.studentPhotoDataUrl) {
          await mutateIdCardData((curCards) => {
            const profileKey = `student:${newStudentId}`;
            const prev = curCards.profiles[profileKey] || { key: profileKey };
            const nextProfiles = {
              ...curCards.profiles,
              [profileKey]: {
                ...prev,
                key: profileKey,
                photoDataUrl: target.studentPhotoDataUrl,
                dob: target.dob,
                bloodGroup: target.bloodGroup || prev.bloodGroup,
                address: target.permanentAddress || prev.address,
                updatedAt: nowLabel(),
              },
            };
            const next = sanitizeIdCardData({ config: curCards.config, profiles: nextProfiles });
            return { next, result: next };
          }).catch(() => {});
        }

        enrolledStudentId = newStudentId;
        enrolledAdmissionNo = admissionNo;
      }

      const updatedRecord = await mutateOnlineAdmissionData((cur) => {
        const idx = cur.applications.findIndex((a) => a.id === id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const prev = cur.applications[idx];
        const nextRec: OnlineAdmissionRecord = {
          ...prev,
          admissionType: finalAdmissionType,
          status: nextStatus,
          admissionDate: resolvedAdmDate,
          adminRemarks: adminRemarks || prev.adminRemarks,
          reviewedBy: actor.name,
          reviewedAt: nowLabel(),
          enrolledStudentId,
          enrolledAdmissionNo,
        };
        const nextApps = [...cur.applications];
        nextApps[idx] = nextRec;
        return {
          next: { ...cur, applications: nextApps },
          result: nextRec,
        };
      });

      await appendActivityLog(
        actor.name,
        `${nextStatus} Online Admission`,
        'Online Admissions',
        `${updatedRecord.studentName} (${updatedRecord.regNo}) — ${nextStatus} (${updatedRecord.admissionType})${
          enrolledAdmissionNo ? ` • Enrolled Adm#: ${enrolledAdmissionNo}` : ''
        }`
      );

      res.json({ application: updatedRecord });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }
      sendRouteError(res, 'POST /api/online-admission/admin/:id/review', err);
    }
  });

  app.delete('/api/online-admission/admin/:id', requireAuth, async (req: AuthedErpRequest, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperAdmissionAdmin(actor)) {
        res.status(403).json({ error: 'Only Super Admin can delete admission applications.' });
        return;
      }
      const id = sanitizeStr(String(req.params.id || ''), 120);
      const removed = await mutateOnlineAdmissionData((cur) => {
        const target = cur.applications.find((a) => a.id === id);
        if (!target) return { next: cur, result: null };
        return {
          next: { ...cur, applications: cur.applications.filter((a) => a.id !== id) },
          result: target,
        };
      });
      if (!removed) {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }
      await appendActivityLog(
        actor.name,
        'Deleted Online Admission',
        'Online Admissions',
        `Deleted application ${removed.regNo} (${removed.studentName}).`
      );
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/online-admission/admin/:id', err);
    }
  });

}

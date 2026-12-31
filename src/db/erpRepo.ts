import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  makeSafeId,
  nowLabel,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import {
  readOnlineAdmissionStateFromTurso,
  syncOnlineAdmissionStateToTurso,
  updateSingleOnlineAdmissionRowInTurso,
  upsertSingleOnlineAdmissionToTurso,
} from './tursoTables.ts';
import { isTursoConfigured } from './tursoMedia.ts';
import type {
  ApprovalActionType,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
  AutoSmsDispatchLog,
  DepartmentScope,
  ErpBootstrapPayload,
  HomeworkRecord,
  HostelAllocation,
  HostelAttendanceRecord,
  HostelComplaintRecord,
  HostelExpenseRecord,
  HostelFeePayment,
  HostelFeeRecord,
  HostelLeaveRecord,
  HostelMealRecord,
  HostelModuleData,
  HostelRoom,
  HostelVisitorRecord,
  LoginHistoryRecord,
  PermissionKey,
  RoleDefinition,
  StaffAccountRecord,
  TimetableSlot,
  TwilioWebhookEventRecord,
} from '../types/erp.ts';
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_APPROVAL_RULES,
  isSuperDesignation,
  PRESET_ROLE_DEFINITIONS,
} from '../types/erp.ts';
import { sanitizeStr, todayIsoDate } from '../types/school.ts';
import {
  DEFAULT_HOSTEL_FEE_SETTINGS,
  syncHostelBillingEngine,
} from '../types/hostelFee.ts';
import {
  DEFAULT_SCHOOL_FEE_SETTINGS,
  recalcSchoolFeeModule,
  type SchoolFeeModuleData,
} from '../types/schoolFee.ts';
import {
  buildDefaultAcademicCalendars,
  type AcademicCalendarSession,
} from '../types/academicCalendar.ts';
import {
  createDefaultIdCardModuleData,
  sanitizeIdCardData,
  type IdCardModuleData,
} from '../types/idCard.ts';
import {
  createDefaultOnlineAdmissionData,
  DEFAULT_ONLINE_ADMISSION_CONFIG,
  type OnlineAdmissionModuleData,
  type OnlineAdmissionRecord,
} from '../types/onlineAdmission.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';

export interface StoredStaffAccount extends StaffAccountRecord {
  passwordHash: string;
}

const ERP_PREFIX = 'erp';
const PATHS = {
  staff: `${ERP_PREFIX}/staff-accounts.json`,
  roles: `${ERP_PREFIX}/role-definitions.json`,
  loginHistory: `${ERP_PREFIX}/login-history.json`,
  attendanceCorrections: `${ERP_PREFIX}/attendance-corrections.json`,
  hostel: `${ERP_PREFIX}/hostel-data.json`,
  schoolFees: `${ERP_PREFIX}/school-fees-data.json`,
  approvalRules: `${ERP_PREFIX}/approval-rules.json`,
  approvalRequests: `${ERP_PREFIX}/approval-requests.json`,
  homework: `${ERP_PREFIX}/homework.json`,
  timetable: `${ERP_PREFIX}/timetable.json`,
  studentAdmissionDates: `${ERP_PREFIX}/student-admission-dates.json`,
  studentTypes: `${ERP_PREFIX}/student-types.json`,
  smsDispatchLogs: `${ERP_PREFIX}/sms-dispatch-logs.json`,
  smsWebhookEvents: `${ERP_PREFIX}/sms-webhook-events.json`,
  academicCalendars: `${ERP_PREFIX}/academic-calendars.json`,
  idCards: `${ERP_PREFIX}/id-cards.json`,
  onlineAdmissions: `${ERP_PREFIX}/online-admissions.json`,
} as const;

const writeQueues = new Map<string, Promise<unknown>>();

function enqueueWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
  const prev = writeQueues.get(key) ?? Promise.resolve();
  const next = prev.then(task, task);
  writeQueues.set(
    key,
    next.catch(() => {})
  );
  return next;
}

const ENCRYPTED_STORAGE_PATHS = new Set<string>([
  PATHS.onlineAdmissions,
  PATHS.smsDispatchLogs,
  PATHS.smsWebhookEvents,
  PATHS.loginHistory,
]);

async function readJsonFromStorage<T>(storagePath: string, fallback: T): Promise<T> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(storagePath);
    if (error || !data) return fallback;
    const text = await data.text();
    if (!text.trim()) return fallback;
    const parsed = JSON.parse(text) as unknown;
    if (ENCRYPTED_STORAGE_PATHS.has(storagePath)) {
      return decryptJsonAtRest<T>(parsed, fallback);
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

async function writeJsonToStorage<T>(storagePath: string, payload: T): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const toStore = ENCRYPTED_STORAGE_PATHS.has(storagePath) ? encryptJsonAtRest(payload) : payload;
  const buf = Buffer.from(JSON.stringify(toStore), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(storagePath, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

function isMissingTableOrCol(error: unknown): boolean {
  const pgErr = error as { code?: string; message?: string } | null;
  const code = String(pgErr?.code || '');
  const msg = String(pgErr?.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    /does not exist|Could not find the table|Could not find the.*column/i.test(msg)
  );
}

// ---------- SANITIZED PUBLIC PROJECTION ----------

export function toPublicStaffAccount(staff: StoredStaffAccount): StaffAccountRecord {
  const { passwordHash: _omitted, ...publicFields } = staff;
  return publicFields;
}

// ---------- ROLE DEFINITIONS & PERMISSIONS ----------

function mergePresetRoles(stored: RoleDefinition[]): RoleDefinition[] {
  const byName = new Map<string, RoleDefinition>();
  for (const preset of PRESET_ROLE_DEFINITIONS) {
    byName.set(preset.name.toLowerCase(), { ...preset });
  }
  for (const item of stored) {
    if (!item || !item.name) continue;
    const key = item.name.toLowerCase();
    const preset = byName.get(key);
    const validPerms = Array.isArray(item.permissions)
      ? item.permissions.filter((p): p is PermissionKey =>
          ALL_PERMISSION_KEYS.includes(p as PermissionKey)
        )
      : preset?.permissions || ['view'];
    byName.set(key, {
      id: item.id || preset?.id || makeSafeId('role'),
      name: sanitizeStr(item.name, 80),
      category: item.category || preset?.category || 'Custom',
      department: item.department || preset?.department || 'School Management',
      isSystem: Boolean(preset?.isSystem),
      isSuperRole: Boolean(preset?.isSuperRole || isSuperDesignation(item.name)),
      permissions:
        preset?.isSuperRole || isSuperDesignation(item.name)
          ? [...ALL_PERMISSION_KEYS]
          : Array.from(new Set(validPerms)),
      description: sanitizeStr(item.description || preset?.description || '', 240),
      updatedAt: item.updatedAt,
    });
  }
  return Array.from(byName.values());
}

export async function listRoleDefinitions(): Promise<RoleDefinition[]> {
  const stored = await readJsonFromStorage<RoleDefinition[]>(PATHS.roles, []);
  return mergePresetRoles(Array.isArray(stored) ? stored : []);
}

export async function upsertRoleDefinition(role: RoleDefinition): Promise<RoleDefinition> {
  return enqueueWrite('roles', async () => {
    const roles = await listRoleDefinitions();
    const isSuper = isSuperDesignation(role.name);
    const normalized: RoleDefinition = {
      id: role.id || makeSafeId('role'),
      name: sanitizeStr(role.name, 80),
      category: role.category || 'Custom',
      department: role.department || 'School Management',
      isSystem: Boolean(role.isSystem),
      isSuperRole: isSuper,
      permissions: isSuper
        ? [...ALL_PERMISSION_KEYS]
        : Array.from(
            new Set(
              (role.permissions || []).filter((p): p is PermissionKey =>
                ALL_PERMISSION_KEYS.includes(p as PermissionKey)
              )
            )
          ),
      description: sanitizeStr(role.description || '', 240),
      updatedAt: nowLabel(),
    };

    const idx = roles.findIndex(
      (r) => r.id === normalized.id || r.name.toLowerCase() === normalized.name.toLowerCase()
    );
    if (idx >= 0) {
      roles[idx] = { ...roles[idx], ...normalized, isSystem: roles[idx].isSystem };
    } else {
      roles.push(normalized);
    }

    const supabase = getSupabaseClient();
    const { error: sqlErr } = await supabase.from('role_permissions').upsert({
      id: normalized.id,
      name: normalized.name,
      category: normalized.category,
      department: normalized.department,
      is_system: normalized.isSystem,
      permissions: normalized.permissions,
      description: normalized.description || '',
      updated_at: normalized.updatedAt || nowLabel(),
    });
    if (sqlErr && !isMissingTableOrCol(sqlErr)) {
      console.error('upsertRoleDefinition SQL warning:', sqlErr);
    }

    await writeJsonToStorage(PATHS.roles, roles);
    return normalized;
  });
}

export async function deleteCustomRoleDefinition(roleId: string): Promise<RoleDefinition | null> {
  return enqueueWrite('roles', async () => {
    const roles = await listRoleDefinitions();
    const target = roles.find((r) => r.id === roleId);
    if (!target || target.isSystem) return null;
    const remaining = roles.filter((r) => r.id !== roleId);

    const supabase = getSupabaseClient();
    const { error: sqlErr } = await supabase.from('role_permissions').delete().eq('id', roleId);
    if (sqlErr && !isMissingTableOrCol(sqlErr)) {
      console.error('deleteCustomRoleDefinition SQL warning:', sqlErr);
    }

    await writeJsonToStorage(PATHS.roles, remaining);
    return target;
  });
}

export async function resolveEffectivePermissionsForStaff(
  staff: Pick<StaffAccountRecord, 'designation' | 'useCustomPermissions' | 'customPermissions'>
): Promise<PermissionKey[]> {
  if (isSuperDesignation(staff.designation)) {
    return [...ALL_PERMISSION_KEYS];
  }
  if (staff.useCustomPermissions) {
    return Array.from(
      new Set(
        (staff.customPermissions || []).filter((p): p is PermissionKey =>
          ALL_PERMISSION_KEYS.includes(p as PermissionKey)
        )
      )
    );
  }
  const roles = await listRoleDefinitions();
  const matched = roles.find(
    (r) => r.name.toLowerCase() === (staff.designation || '').trim().toLowerCase()
  );
  return matched ? [...matched.permissions] : ['view'];
}

// ---------- STAFF ACCOUNTS ----------

export async function listStoredStaffAccounts(): Promise<StoredStaffAccount[]> {
  const list = await readJsonFromStorage<StoredStaffAccount[]>(PATHS.staff, []);
  return Array.isArray(list) ? list : [];
}

const LEGACY_FEE_CONTROLLER_PASSWORD_HASH =
  '5ba6832ec69f5e3a85d7689ad321d269:528689600c0017fa31b6957749fcf1613c157819bf0f595fbfaaf8f3469f542860070fb2306928f999924fdbb5adeeedd3d1b8c149e2dbdecab5050e35d3fb01';

const DEFAULT_FEE_CONTROLLER_PASSWORD_HASH =
  'be0620b015382729f8ec58303db5773c:1e486d1b6d9c6532736192b5bdbd974a8f605778076cfb8a0c861d58b538d529ab89cec2d58ca83af2b21fd693c43258fdf53b93f087a035fdb10ef4bca814fa';

export function getFeeControllerUsername(): string {
  return (
    (process.env.FEE_ADMIN_USERNAME && process.env.FEE_ADMIN_USERNAME.trim().toLowerCase()) ||
    'dilshad1345'
  );
}

export async function ensureFeeControllerAccount(): Promise<StoredStaffAccount> {
  return enqueueWrite('staff', async () => {
    const feeUsername = getFeeControllerUsername();
    const list = await listStoredStaffAccounts();
    const existing =
      list.find((s) => s.id === 'fee_controller_dilshad') ??
      list.find((s) => s.username.toLowerCase() === feeUsername);
    if (existing) {
      const envUsername = process.env.FEE_ADMIN_USERNAME?.trim().toLowerCase();
      const collision = list.some(
        (s) => s.id !== existing.id && s.username.toLowerCase() === feeUsername
      );
      const shouldSyncUsername =
        existing.id === 'fee_controller_dilshad' &&
        !collision &&
        existing.username.toLowerCase() !== feeUsername &&
        (Boolean(envUsername) || existing.username.toLowerCase() === 'dilshad');
      const shouldUpgradeHash =
        existing.id === 'fee_controller_dilshad' &&
        !process.env.FEE_ADMIN_PASSWORD?.trim() &&
        existing.passwordHash === LEGACY_FEE_CONTROLLER_PASSWORD_HASH;
      if (shouldSyncUsername || shouldUpgradeHash) {
        const updated: StoredStaffAccount = {
          ...existing,
          username: shouldSyncUsername ? feeUsername : existing.username,
          passwordHash: shouldUpgradeHash
            ? DEFAULT_FEE_CONTROLLER_PASSWORD_HASH
            : existing.passwordHash,
          hasLoginAccount: true,
          updatedAt: nowLabel(),
        };
        const nextList = list.map((s) => (s.id === existing.id ? updated : s));
        await writeJsonToStorage(PATHS.staff, nextList);
        await mirrorStaffRowToSql(updated);
        return updated;
      }
      return existing;
    }
    const created: StoredStaffAccount = {
      id: 'fee_controller_dilshad',
      employeeId: 'FEE-001',
      fullName: 'Dilshad',
      fatherName: '',
      mobile: '',
      email: '',
      designation: 'Fee Controller',
      roleCategory: 'Management & Administration',
      department: 'Both (School & Hostel)',
      assignedClass: 'ALL',
      assignedClasses: [],
      assignedSubjects: [],
      joiningDate: todayIsoDate(),
      username: feeUsername,
      passwordHash: DEFAULT_FEE_CONTROLLER_PASSWORD_HASH,
      hasLoginAccount: true,
      active: true,
      useCustomPermissions: true,
      customPermissions: [
        'view',
        'add',
        'edit',
        'delete',
        'download_reports',
        'export_data',
        'manage_students',
        'manage_fees',
        'manage_reports',
      ],
      createdBy: 'System',
      createdAt: nowLabel(),
      updatedAt: nowLabel(),
    };
    list.unshift(created);
    await writeJsonToStorage(PATHS.staff, list);
    await mirrorStaffRowToSql(created);
    return created;
  });
}

export async function getStaffById(id: string): Promise<StoredStaffAccount | null> {
  const list = await listStoredStaffAccounts();
  return list.find((s) => s.id === id) ?? null;
}

export async function getStaffByUsername(username: string): Promise<StoredStaffAccount | null> {
  const norm = username.trim().toLowerCase();
  if (!norm) return null;
  const list = await listStoredStaffAccounts();
  return list.find((s) => s.username.toLowerCase() === norm && s.hasLoginAccount) ?? null;
}

export async function generateNextEmployeeId(): Promise<string> {
  const list = await listStoredStaffAccounts();
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of list) {
    const m = String(s.employeeId || '').match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `EMP-${year}-${String(maxNum + 1).padStart(3, '0')}`;
}

async function mirrorStaffRowToSql(record: StoredStaffAccount): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('staff_accounts').upsert({
      id: record.id,
      employee_id: record.employeeId,
      full_name: record.fullName,
      father_name: record.fatherName,
      mobile: record.mobile,
      email: record.email,
      designation: record.designation,
      role_category: record.roleCategory,
      department: record.department,
      assigned_class: record.assignedClass,
      assigned_classes: record.assignedClasses,
      assigned_subjects: record.assignedSubjects,
      joining_date: record.joiningDate,
      photo_data_url:
        record.photoDataUrl && !/^data:image\//i.test(record.photoDataUrl.trim())
          ? record.photoDataUrl.trim()
          : '',
      username: record.username,
      password_hash: record.passwordHash,
      has_login_account: record.hasLoginAccount,
      active: record.active,
      use_custom_permissions: record.useCustomPermissions,
      custom_permissions: record.customPermissions,
      linked_teacher_id: record.linkedTeacherId || '',
      last_login_at: record.lastLoginAt || '',
      created_by: record.createdBy,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    });
    if (error && !isMissingTableOrCol(error)) {
      console.error('mirrorStaffRowToSql warning:', error);
    }
  } catch {
    // Non-fatal mirror
  }
}

export async function saveStaffAccount(record: StoredStaffAccount): Promise<StoredStaffAccount> {
  return enqueueWrite('staff', async () => {
    const list = await listStoredStaffAccounts();
    const idx = list.findIndex((s) => s.id === record.id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    await writeJsonToStorage(PATHS.staff, list);
    await mirrorStaffRowToSql(record);
    return record;
  });
}

export async function updateStaffLastLogin(staffId: string, stamp: string): Promise<void> {
  await enqueueWrite('staff', async () => {
    const list = await listStoredStaffAccounts();
    const idx = list.findIndex((s) => s.id === staffId);
    if (idx < 0) return;
    list[idx] = { ...list[idx], lastLoginAt: stamp };
    await writeJsonToStorage(PATHS.staff, list);
    await mirrorStaffRowToSql(list[idx]);
  });
}

export async function updateStaffPasswordHash(
  staffId: string,
  passwordHash: string
): Promise<StoredStaffAccount | null> {
  return enqueueWrite('staff', async () => {
    const list = await listStoredStaffAccounts();
    const idx = list.findIndex((s) => s.id === staffId);
    if (idx < 0) return null;
    list[idx] = {
      ...list[idx],
      passwordHash,
      hasLoginAccount: true,
      updatedAt: nowLabel(),
    };
    await writeJsonToStorage(PATHS.staff, list);
    await mirrorStaffRowToSql(list[idx]);
    return list[idx];
  });
}

export async function updateStaffProfilePhoto(
  staffId: string,
  photoDataUrl: string
): Promise<void> {
  await enqueueWrite('staff', async () => {
    const list = await listStoredStaffAccounts();
    const idx = list.findIndex((s) => s.id === staffId);
    if (idx < 0) return;
    list[idx] = { ...list[idx], photoDataUrl, updatedAt: nowLabel() };
    await writeJsonToStorage(PATHS.staff, list);
    await mirrorStaffRowToSql(list[idx]);
  });
}

export async function deleteStaffAccount(staffId: string): Promise<StoredStaffAccount | null> {
  return enqueueWrite('staff', async () => {
    const list = await listStoredStaffAccounts();
    const found = list.find((s) => s.id === staffId) ?? null;
    if (!found) return null;
    const remaining = list.filter((s) => s.id !== staffId);
    await writeJsonToStorage(PATHS.staff, remaining);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('staff_accounts').delete().eq('id', staffId);
      if (error && !isMissingTableOrCol(error)) {
        console.error('deleteStaffAccount SQL warning:', error);
      }
    } catch {
      // Non-fatal
    }
    return found;
  });
}

// ---------- LOGIN HISTORY ----------

export async function listLoginHistory(limit = 200): Promise<LoginHistoryRecord[]> {
  const list = await readJsonFromStorage<LoginHistoryRecord[]>(PATHS.loginHistory, []);
  return (Array.isArray(list) ? list : []).slice(0, limit);
}

export async function appendLoginHistory(
  entry: Omit<LoginHistoryRecord, 'id' | 'timestamp' | 'isoTimestamp'>
): Promise<LoginHistoryRecord> {
  return enqueueWrite('loginHistory', async () => {
    const list = await listLoginHistory(500);
    const full: LoginHistoryRecord = {
      ...entry,
      id: makeSafeId('lgn'),
      timestamp: nowLabel(),
      isoTimestamp: new Date().toISOString(),
    };
    const next = [full, ...list].slice(0, 500);
    await writeJsonToStorage(PATHS.loginHistory, next);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('login_history').insert({
        id: full.id,
        user_id: full.userId,
        username: full.username,
        full_name: full.fullName,
        designation: full.designation,
        department: full.department,
        status: full.status,
        timestamp_label: full.timestamp,
        iso_timestamp: full.isoTimestamp,
        user_agent: full.userAgent || '',
      });
      if (error && !isMissingTableOrCol(error)) {
        console.error('appendLoginHistory SQL warning:', error);
      }
    } catch {
      // Non-fatal
    }
    return full;
  });
}

// ---------- ATTENDANCE CORRECTION REQUESTS ----------

export async function listAttendanceCorrections(): Promise<AttendanceCorrectionRequest[]> {
  const list = await readJsonFromStorage<AttendanceCorrectionRequest[]>(
    PATHS.attendanceCorrections,
    []
  );
  return Array.isArray(list) ? list : [];
}

export async function createAttendanceCorrection(
  req: AttendanceCorrectionRequest
): Promise<AttendanceCorrectionRequest> {
  return enqueueWrite('attendanceCorrections', async () => {
    const list = await listAttendanceCorrections();
    const next = [req, ...list].slice(0, 500);
    await writeJsonToStorage(PATHS.attendanceCorrections, next);
    return req;
  });
}

export async function updateAttendanceCorrection(
  id: string,
  updater: (prev: AttendanceCorrectionRequest) => AttendanceCorrectionRequest
): Promise<AttendanceCorrectionRequest | null> {
  return enqueueWrite('attendanceCorrections', async () => {
    const list = await listAttendanceCorrections();
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    list[idx] = updater(list[idx]);
    await writeJsonToStorage(PATHS.attendanceCorrections, list);
    return list[idx];
  });
}

// ---------- HOSTEL MANAGEMENT (LINKED TO COMMON STUDENT DATABASE) ----------

export function createEmptyHostelData(): HostelModuleData {
  return {
    rooms: [],
    allocations: [],
    attendance: [],
    fees: [],
    meals: [],
    visitors: [],
    leaves: [],
    complaints: [],
    expenses: [],
    profiles: [],
    installments: [],
    payments: [],
    adjustments: [],
    reminders: [],
    auditLogs: [],
    feeSettings: { ...DEFAULT_HOSTEL_FEE_SETTINGS },
  };
}

async function readRawHostelData(): Promise<HostelModuleData> {
  const raw = await readJsonFromStorage<Partial<HostelModuleData>>(PATHS.hostel, {});
  const empty = createEmptyHostelData();
  return {
    rooms: Array.isArray(raw.rooms) ? raw.rooms : empty.rooms,
    allocations: Array.isArray(raw.allocations) ? raw.allocations : empty.allocations,
    attendance: Array.isArray(raw.attendance) ? raw.attendance : empty.attendance,
    fees: Array.isArray(raw.fees) ? raw.fees : empty.fees,
    meals: Array.isArray(raw.meals) ? raw.meals : empty.meals,
    visitors: Array.isArray(raw.visitors) ? raw.visitors : empty.visitors,
    leaves: Array.isArray(raw.leaves) ? raw.leaves : empty.leaves,
    complaints: Array.isArray(raw.complaints) ? raw.complaints : empty.complaints,
    expenses: Array.isArray(raw.expenses) ? raw.expenses : empty.expenses,
    profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
    installments: Array.isArray(raw.installments) ? raw.installments : [],
    payments: Array.isArray(raw.payments) ? raw.payments : [],
    adjustments: Array.isArray(raw.adjustments) ? raw.adjustments : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    feeSettings: {
      ...DEFAULT_HOSTEL_FEE_SETTINGS,
      ...(raw.feeSettings || {}),
    },
  };
}

export async function getHostelData(): Promise<HostelModuleData> {
  const data = await readRawHostelData();
  const today = todayIsoDate();
  const synced = syncHostelBillingEngine(data, today, 'Auto Billing Engine');
  const nextData: HostelModuleData = {
    ...data,
    installments: synced.installments,
  };
  if (synced.newlyGeneratedCount > 0) {
    // Persist newly generated monthly cycles asynchronously so reads stay fast & durable
    void runAutomaticHostelBilling(today, 'Auto Billing Engine').catch(() => {});
  }
  return nextData;
}

export async function mutateHostelData<T>(
  mutator: (current: HostelModuleData) => { next: HostelModuleData; result: T }
): Promise<T> {
  return enqueueWrite('hostel', async () => {
    const current = await readRawHostelData();
    const { next, result } = mutator(current);
    await writeJsonToStorage(PATHS.hostel, next);
    return result;
  });
}

export async function runAutomaticHostelBilling(
  asOfDateIso = todayIsoDate(),
  triggeredBy = 'Scheduled Billing Job'
): Promise<{ hostel: HostelModuleData; newlyGeneratedCount: number; changed: boolean }> {
  return enqueueWrite('hostel', async () => {
    const current = await readRawHostelData();
    const synced = syncHostelBillingEngine(current, asOfDateIso, triggeredBy);
    let auditLogs = Array.isArray(current.auditLogs) ? [...current.auditLogs] : [];
    if (synced.newlyGeneratedCount > 0) {
      auditLogs = [
        {
          id: makeSafeId('haud'),
          action: 'Auto-Generated Monthly Installments',
          details: `Generated ${synced.newlyGeneratedCount} monthly hostel fee installment(s) up to ${asOfDateIso}.`,
          actorName: triggeredBy,
          actorDesignation: 'System Billing Engine',
          timestamp: nowLabel(),
        },
        ...auditLogs,
      ].slice(0, 600);
    }
    const next: HostelModuleData = {
      ...current,
      installments: synced.installments,
      auditLogs,
    };
    if (synced.changed || synced.newlyGeneratedCount > 0) {
      await writeJsonToStorage(PATHS.hostel, next);
    }
    return {
      hostel: next,
      newlyGeneratedCount: synced.newlyGeneratedCount,
      changed: synced.changed,
    };
  });
}

let billingSchedulerStarted = false;
export function startHostelBillingScheduler(): void {
  if (billingSchedulerStarted) return;
  billingSchedulerStarted = true;
  // Run once shortly after server startup
  const bootTimer = setTimeout(() => {
    void runAutomaticHostelBilling(todayIsoDate(), 'Auto Startup Billing').catch((err) => {
      console.error('Hostel startup billing warning:', err);
    });
  }, 5000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  // Re-run automatically every 30 minutes even when no browser is open
  const interval = setInterval(() => {
    void runAutomaticHostelBilling(todayIsoDate(), 'Scheduled Background Billing').catch((err) => {
      console.error('Hostel scheduled billing warning:', err);
    });
  }, 30 * 60 * 1000);
  if (typeof interval.unref === 'function') interval.unref();
}

export async function mirrorHostelAllocationToSql(alloc: HostelAllocation): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('hostel_allocations').upsert({
      id: alloc.id,
      student_id: alloc.studentId,
      student_name: alloc.studentName,
      class_name: alloc.className,
      wing_block: alloc.wingBlock,
      room_no: alloc.roomNo,
      bed_no: alloc.bedNo,
      monthly_hostel_fee: alloc.monthlyHostelFee,
      status: alloc.status,
      admitted_on: alloc.admittedOn,
      updated_at: alloc.updatedAt,
    });
    if (error && !isMissingTableOrCol(error)) {
      console.error('mirrorHostelAllocationToSql warning:', error);
    }
  } catch {
    // Non-fatal
  }
}

export async function recordHostelFeePaymentRepo(
  studentId: string,
  monthlyFee: number,
  payment: HostelFeePayment,
  discount?: number,
  annualDue?: number
): Promise<HostelFeeRecord> {
  return mutateHostelData((current) => {
    const fees = [...current.fees];
    const idx = fees.findIndex((f) => f.studentId === studentId);
    const prev: HostelFeeRecord =
      idx >= 0
        ? { ...fees[idx], payments: [...fees[idx].payments] }
        : {
            studentId,
            monthlyFee,
            annualDue: annualDue ?? monthlyFee * 12,
            discount: discount ?? 0,
            paidAmount: 0,
            payments: [],
            updatedAt: nowLabel(),
          };

    const nextPayments = [payment, ...prev.payments].slice(0, 200);
    const paidAmount =
      Math.round(nextPayments.reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0) * 100) /
      100;

    const updated: HostelFeeRecord = {
      studentId,
      monthlyFee: monthlyFee || prev.monthlyFee,
      annualDue: annualDue !== undefined ? annualDue : prev.annualDue,
      discount: discount !== undefined ? discount : prev.discount,
      paidAmount,
      payments: nextPayments,
      updatedAt: nowLabel(),
    };
    if (idx >= 0) fees[idx] = updated;
    else fees.push(updated);

    return { next: { ...current, fees }, result: updated };
  });
}

// ---------- APPROVAL RULES & WORKFLOW ----------

export async function listApprovalRules(): Promise<ApprovalRule[]> {
  const stored = await readJsonFromStorage<ApprovalRule[]>(PATHS.approvalRules, []);
  const map = new Map<ApprovalActionType, ApprovalRule>();
  for (const r of DEFAULT_APPROVAL_RULES) {
    map.set(r.actionType, { ...r });
  }
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (item && item.actionType && map.has(item.actionType)) {
        map.set(item.actionType, {
          ...map.get(item.actionType)!,
          ...item,
        });
      }
    }
  }
  return Array.from(map.values());
}

export async function saveApprovalRules(rules: ApprovalRule[]): Promise<ApprovalRule[]> {
  return enqueueWrite('approvalRules', async () => {
    const stamp = nowLabel();
    const existing = await listApprovalRules();
    const map = new Map<ApprovalActionType, ApprovalRule>();
    for (const r of existing) map.set(r.actionType, r);
    for (const r of rules) {
      if (map.has(r.actionType)) {
        map.set(r.actionType, {
          ...map.get(r.actionType)!,
          mode: r.mode,
          department: (r.department || map.get(r.actionType)!.department) as DepartmentScope,
          updatedAt: stamp,
        });
      }
    }
    const merged = Array.from(map.values());
    await writeJsonToStorage(PATHS.approvalRules, merged);
    return merged;
  });
}

export async function listApprovalRequests(): Promise<ApprovalRequestRecord[]> {
  const list = await readJsonFromStorage<ApprovalRequestRecord[]>(PATHS.approvalRequests, []);
  return Array.isArray(list) ? list : [];
}

export async function createApprovalRequest(
  record: ApprovalRequestRecord
): Promise<ApprovalRequestRecord> {
  return enqueueWrite('approvalRequests', async () => {
    const list = await listApprovalRequests();
    const next = [record, ...list].slice(0, 500);
    await writeJsonToStorage(PATHS.approvalRequests, next);
    return record;
  });
}

export async function updateApprovalRequest(
  id: string,
  updater: (prev: ApprovalRequestRecord) => ApprovalRequestRecord
): Promise<ApprovalRequestRecord | null> {
  return enqueueWrite('approvalRequests', async () => {
    const list = await listApprovalRequests();
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    list[idx] = updater(list[idx]);
    await writeJsonToStorage(PATHS.approvalRequests, list);
    return list[idx];
  });
}

// ---------- HOMEWORK & TIMETABLE ----------

export async function listHomeworkRecords(): Promise<HomeworkRecord[]> {
  const list = await readJsonFromStorage<HomeworkRecord[]>(PATHS.homework, []);
  return Array.isArray(list) ? list : [];
}

export async function upsertHomeworkRecord(record: HomeworkRecord): Promise<HomeworkRecord> {
  return enqueueWrite('homework', async () => {
    const list = await listHomeworkRecords();
    const idx = list.findIndex((h) => h.id === record.id);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    await writeJsonToStorage(PATHS.homework, list.slice(0, 500));
    return record;
  });
}

export async function deleteHomeworkRecord(id: string): Promise<HomeworkRecord | null> {
  return enqueueWrite('homework', async () => {
    const list = await listHomeworkRecords();
    const found = list.find((h) => h.id === id) ?? null;
    if (!found) return null;
    await writeJsonToStorage(
      PATHS.homework,
      list.filter((h) => h.id !== id)
    );
    return found;
  });
}

export async function listTimetableSlots(): Promise<TimetableSlot[]> {
  const list = await readJsonFromStorage<TimetableSlot[]>(PATHS.timetable, []);
  return Array.isArray(list) ? list : [];
}

export async function upsertTimetableSlot(slot: TimetableSlot): Promise<TimetableSlot> {
  return enqueueWrite('timetable', async () => {
    const list = await listTimetableSlots();
    const idx = list.findIndex((t) => t.id === slot.id);
    if (idx >= 0) list[idx] = slot;
    else list.push(slot);
    await writeJsonToStorage(PATHS.timetable, list);
    return slot;
  });
}

export async function deleteTimetableSlot(id: string): Promise<TimetableSlot | null> {
  return enqueueWrite('timetable', async () => {
    const list = await listTimetableSlots();
    const found = list.find((t) => t.id === id) ?? null;
    if (!found) return null;
    await writeJsonToStorage(
      PATHS.timetable,
      list.filter((t) => t.id !== id)
    );
    return found;
  });
}

// ---------- SCHOOL FEE MODULE (MONTHLY BILLS, EXTERNAL FEES, PAYMENTS, COMBINED LEDGER) ----------

export function createEmptySchoolFeeData(): SchoolFeeModuleData {
  return {
    monthlyBills: [],
    externalBills: [],
    payments: [],
    settings: {
      ...DEFAULT_SCHOOL_FEE_SETTINGS,
      externalFeePresets: [...DEFAULT_SCHOOL_FEE_SETTINGS.externalFeePresets],
      studentMonthlyOverrides: {},
      studentReminderSettings: {},
      globalMonthlyReminderDay: null,
    },
  };
}

export async function getSchoolFeeData(): Promise<SchoolFeeModuleData> {
  const empty = createEmptySchoolFeeData();
  const raw = await readJsonFromStorage<Partial<SchoolFeeModuleData>>(PATHS.schoolFees, empty);
  const rawGlobalDay = Number(raw.settings?.globalMonthlyReminderDay);
  const globalMonthlyReminderDay =
    raw.settings?.globalMonthlyReminderDay !== null &&
    raw.settings?.globalMonthlyReminderDay !== undefined &&
    Number.isInteger(rawGlobalDay) &&
    rawGlobalDay >= 1 &&
    rawGlobalDay <= 28
      ? rawGlobalDay
      : null;

  const hydrated: SchoolFeeModuleData = {
    monthlyBills: Array.isArray(raw.monthlyBills) ? raw.monthlyBills : [],
    externalBills: Array.isArray(raw.externalBills) ? raw.externalBills : [],
    payments: Array.isArray(raw.payments) ? raw.payments : [],
    settings: {
      ...DEFAULT_SCHOOL_FEE_SETTINGS,
      ...(raw.settings || {}),
      externalFeePresets: Array.isArray(raw.settings?.externalFeePresets)
        ? raw.settings.externalFeePresets
        : [...DEFAULT_SCHOOL_FEE_SETTINGS.externalFeePresets],
      studentMonthlyOverrides:
        raw.settings?.studentMonthlyOverrides && typeof raw.settings.studentMonthlyOverrides === 'object'
          ? raw.settings.studentMonthlyOverrides
          : {},
      studentReminderSettings:
        raw.settings?.studentReminderSettings &&
        typeof raw.settings.studentReminderSettings === 'object' &&
        !Array.isArray(raw.settings.studentReminderSettings)
          ? raw.settings.studentReminderSettings
          : {},
      globalMonthlyReminderDay,
      autoMonthlyBillingEnabled:
        typeof raw.settings?.autoMonthlyBillingEnabled === 'boolean'
          ? raw.settings.autoMonthlyBillingEnabled
          : true,
    },
  };
  return recalcSchoolFeeModule(hydrated);
}

export async function mutateSchoolFeeData<T>(
  updater: (current: SchoolFeeModuleData) => { next: SchoolFeeModuleData; result: T }
): Promise<T> {
  return enqueueWrite('schoolFees', async () => {
    const current = await getSchoolFeeData();
    const { next, result } = updater(current);
    const recalculated = recalcSchoolFeeModule(next);
    await writeJsonToStorage(PATHS.schoolFees, recalculated);
    return result;
  });
}

// ---------- STUDENT ADMISSION DATES (SIDE MAP FOR SAFE ZERO-MIGRATION STORAGE) ----------

export async function getStudentAdmissionDateMap(): Promise<Record<string, string>> {
  const raw = await readJsonFromStorage<Record<string, string>>(PATHS.studentAdmissionDates, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
      clean[k] = v.trim();
    }
  }
  return clean;
}

export async function setStudentAdmissionDate(
  studentId: string,
  admissionDate: string
): Promise<void> {
  if (!studentId || !/^\d{4}-\d{2}-\d{2}$/.test(admissionDate)) return;
  await enqueueWrite('studentAdmissionDates', async () => {
    const map = await getStudentAdmissionDateMap();
    if (map[studentId] === admissionDate) return;
    map[studentId] = admissionDate;
    await writeJsonToStorage(PATHS.studentAdmissionDates, map);
  });
}

export async function setBulkStudentAdmissionDates(
  entries: Array<{ studentId: string; admissionDate: string }>
): Promise<void> {
  const valid = entries.filter(
    (e) => e.studentId && /^\d{4}-\d{2}-\d{2}$/.test(e.admissionDate)
  );
  if (valid.length === 0) return;
  await enqueueWrite('studentAdmissionDates', async () => {
    const map = await getStudentAdmissionDateMap();
    let changed = false;
    for (const entry of valid) {
      if (map[entry.studentId] !== entry.admissionDate) {
        map[entry.studentId] = entry.admissionDate;
        changed = true;
      }
    }
    if (changed) {
      await writeJsonToStorage(PATHS.studentAdmissionDates, map);
    }
  });
}

export async function deleteStudentAdmissionDate(studentId: string): Promise<void> {
  if (!studentId) return;
  await enqueueWrite('studentAdmissionDates', async () => {
    const map = await getStudentAdmissionDateMap();
    if (!(studentId in map)) return;
    delete map[studentId];
    await writeJsonToStorage(PATHS.studentAdmissionDates, map);
  });
}

// ---------- STUDENT TYPES (SCHOOL VS HOSTEL SIDE MAP — ZERO MIGRATION) ----------

export async function getStudentTypeMap(): Promise<Record<string, 'School' | 'Hostel'>> {
  const raw = await readJsonFromStorage<Record<string, string>>(PATHS.studentTypes, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, 'School' | 'Hostel'> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === 'Hostel' || v === 'School') {
      clean[k] = v;
    }
  }
  return clean;
}

export async function setStudentType(
  studentId: string,
  studentType: 'School' | 'Hostel'
): Promise<void> {
  if (!studentId || (studentType !== 'School' && studentType !== 'Hostel')) return;
  await enqueueWrite('studentTypes', async () => {
    const map = await getStudentTypeMap();
    if (map[studentId] === studentType) return;
    map[studentId] = studentType;
    await writeJsonToStorage(PATHS.studentTypes, map);
  });
}

export async function deleteStudentType(studentId: string): Promise<void> {
  if (!studentId) return;
  await enqueueWrite('studentTypes', async () => {
    const map = await getStudentTypeMap();
    if (!(studentId in map)) return;
    delete map[studentId];
    await writeJsonToStorage(PATHS.studentTypes, map);
  });
}

export async function deleteBulkStudentTypes(studentIds: string[]): Promise<void> {
  const ids = studentIds.filter(Boolean);
  if (ids.length === 0) return;
  await enqueueWrite('studentTypes', async () => {
    const map = await getStudentTypeMap();
    let changed = false;
    for (const id of ids) {
      if (id in map) {
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      await writeJsonToStorage(PATHS.studentTypes, map);
    }
  });
}

// ---------- AUTO MONTHLY SMS DISPATCH LOGS ----------

export async function listSmsDispatchLogs(limit = 500): Promise<AutoSmsDispatchLog[]> {
  const raw = await readJsonFromStorage<AutoSmsDispatchLog[]>(PATHS.smsDispatchLogs, []);
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(0, limit);
}

export async function mutateSmsDispatchLogs<T>(
  mutator: (current: AutoSmsDispatchLog[]) => { next: AutoSmsDispatchLog[]; result: T }
): Promise<T> {
  return enqueueWrite('smsDispatchLogs', async () => {
    const current = await listSmsDispatchLogs(1000);
    const { next, result } = mutator(current);
    await writeJsonToStorage(PATHS.smsDispatchLogs, next.slice(0, 1000));
    return result;
  });
}

export async function listSmsWebhookEvents(limit = 200): Promise<TwilioWebhookEventRecord[]> {
  const raw = await readJsonFromStorage<TwilioWebhookEventRecord[]>(PATHS.smsWebhookEvents, []);
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(0, limit);
}

export async function appendSmsWebhookEvent(
  event: TwilioWebhookEventRecord
): Promise<TwilioWebhookEventRecord[]> {
  return enqueueWrite('smsWebhookEvents', async () => {
    const current = await listSmsWebhookEvents(500);
    const next = [event, ...current].slice(0, 500);
    await writeJsonToStorage(PATHS.smsWebhookEvents, next);
    return next;
  });
}

// ---------- ANNUAL ACADEMIC CALENDARS ----------

export async function listAcademicCalendars(): Promise<AcademicCalendarSession[]> {
  const raw = await readJsonFromStorage<AcademicCalendarSession[] | null>(
    PATHS.academicCalendars,
    null
  );
  if (!Array.isArray(raw) || raw.length === 0) {
    const seeded = buildDefaultAcademicCalendars();
    await writeJsonToStorage(PATHS.academicCalendars, seeded).catch(() => {});
    return seeded;
  }
  return raw;
}

export async function mutateAcademicCalendars<T>(
  mutator: (current: AcademicCalendarSession[]) => {
    next: AcademicCalendarSession[];
    result: T;
  }
): Promise<T> {
  return enqueueWrite('academicCalendars', async () => {
    const current = await listAcademicCalendars();
    const { next, result } = mutator(current);
    await writeJsonToStorage(PATHS.academicCalendars, next);
    return result;
  });
}

// ---------- STUDENT & TEACHER ID CARDS ----------

export async function getIdCardData(): Promise<IdCardModuleData> {
  const raw = await readJsonFromStorage<unknown>(PATHS.idCards, null);
  if (!raw) {
    const defaults = createDefaultIdCardModuleData();
    await writeJsonToStorage(PATHS.idCards, defaults).catch(() => {});
    return defaults;
  }
  return sanitizeIdCardData(raw);
}

export async function mutateIdCardData<T>(
  mutator: (current: IdCardModuleData) => {
    next: IdCardModuleData;
    result: T;
  }
): Promise<T> {
  return enqueueWrite('idCards', async () => {
    const current = await getIdCardData();
    const { next, result } = mutator(current);
    const clean = sanitizeIdCardData(next);
    await writeJsonToStorage(PATHS.idCards, clean);
    return result;
  });
}

// ---------- COMBINED ERP BOOTSTRAP HELPER ----------

export async function loadErpBootstrap(options: {
  includeStaff: boolean;
  includeRoles: boolean;
  includeLoginHistory: boolean;
  includeHostel: boolean;
  includeApprovals: boolean;
  includeSchoolFees?: boolean;
  userId: string;
}): Promise<ErpBootstrapPayload> {
  const [
    staffRaw,
    roles,
    loginHistory,
    attendanceCorrections,
    hostel,
    schoolFees,
    approvalRules,
    approvalRequests,
    homework,
    timetable,
    academicCalendars,
    idCards,
  ] = await Promise.all([
    options.includeStaff ? listStoredStaffAccounts() : Promise.resolve([]),
    options.includeRoles ? listRoleDefinitions() : Promise.resolve([]),
    options.includeLoginHistory ? listLoginHistory(200) : Promise.resolve([]),
    listAttendanceCorrections(),
    options.includeHostel ? getHostelData() : Promise.resolve(createEmptyHostelData()),
    options.includeSchoolFees !== false ? getSchoolFeeData() : Promise.resolve(createEmptySchoolFeeData()),
    listApprovalRules(),
    listApprovalRequests(),
    listHomeworkRecords(),
    listTimetableSlots(),
    listAcademicCalendars(),
    getIdCardData(),
  ]);

  return {
    staffAccounts: staffRaw.map(toPublicStaffAccount),
    roles,
    loginHistory,
    attendanceCorrections: options.includeApprovals
      ? attendanceCorrections
      : attendanceCorrections.filter((c) => c.requestedById === options.userId),
    hostel,
    schoolFees,
    approvalRules,
    approvalRequests: options.includeApprovals
      ? approvalRequests
      : approvalRequests.filter((r) => r.requestedById === options.userId),
    homework,
    timetable,
    academicCalendars,
    idCards,
  };
}

// ---------- ONLINE ADMISSIONS & PARENT ID CARD ----------

function normalizeOnlineAdmissionData(raw: unknown): OnlineAdmissionModuleData {
  const def = createDefaultOnlineAdmissionData();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<OnlineAdmissionModuleData>;
  const rawCfg: Partial<OnlineAdmissionModuleData['config']> =
    obj.config && typeof obj.config === 'object' ? obj.config : {};
  const applications = Array.isArray(obj.applications) ? obj.applications : [];
  const nextSeq =
    typeof obj.nextSeq === 'number' && Number.isFinite(obj.nextSeq) && obj.nextSeq >= 1
      ? Math.floor(obj.nextSeq)
      : applications.length + 1;
  return {
    config: {
      ...DEFAULT_ONLINE_ADMISSION_CONFIG,
      ...rawCfg,
      isOpen: rawCfg.isOpen !== undefined ? Boolean(rawCfg.isOpen) : DEFAULT_ONLINE_ADMISSION_CONFIG.isOpen,
    },
    applications,
    nextSeq,
  };
}

export async function readLegacySupabaseOnlineAdmissionsOnce(): Promise<OnlineAdmissionModuleData | null> {
  try {
    const raw = await readJsonFromStorage<OnlineAdmissionModuleData | null>(
      PATHS.onlineAdmissions,
      null
    );
    if (!raw) return null;
    return normalizeOnlineAdmissionData(raw);
  } catch {
    return null;
  }
}

export async function getOnlineAdmissionData(): Promise<OnlineAdmissionModuleData> {
  if (isTursoConfigured()) {
    const tursoState = await readOnlineAdmissionStateFromTurso();
    if (tursoState) return normalizeOnlineAdmissionData(tursoState);
    // One-time bootstrap: if Turso is completely empty, copy legacy Supabase JSON once
    const legacy = await readLegacySupabaseOnlineAdmissionsOnce();
    if (legacy) {
      await syncOnlineAdmissionStateToTurso(legacy);
      return legacy;
    }
    return createDefaultOnlineAdmissionData();
  }
  const raw = await readJsonFromStorage<OnlineAdmissionModuleData | null>(
    PATHS.onlineAdmissions,
    null
  );
  return normalizeOnlineAdmissionData(raw);
}

export async function mutateOnlineAdmissionData<T>(
  updater: (
    current: OnlineAdmissionModuleData
  ) => { next: OnlineAdmissionModuleData; result: T } | Promise<{ next: OnlineAdmissionModuleData; result: T }>
): Promise<T> {
  return enqueueWrite('onlineAdmissions', async () => {
    const current = await getOnlineAdmissionData();
    const { next, result } = await updater(current);
    const normalized = normalizeOnlineAdmissionData(next);
    if (isTursoConfigured()) {
      await syncOnlineAdmissionStateToTurso(normalized);
      return result;
    }
    await writeJsonToStorage(PATHS.onlineAdmissions, normalized);
    return result;
  });
}

export async function appendOnlineAdmissionRecord(
  buildRecord: (
    current: OnlineAdmissionModuleData
  ) => { record: OnlineAdmissionRecord; nextSeq: number } | Promise<{ record: OnlineAdmissionRecord; nextSeq: number }>
): Promise<{ config: OnlineAdmissionModuleData['config']; application: OnlineAdmissionRecord }> {
  return enqueueWrite('onlineAdmissions', async () => {
    const current = await getOnlineAdmissionData();
    if (!current.config.isOpen) {
      throw new Error('ADMISSION_CLOSED');
    }
    const { record, nextSeq } = await buildRecord(current);
    if (isTursoConfigured()) {
      await upsertSingleOnlineAdmissionToTurso(record, current.config, nextSeq);
      return { config: current.config, application: record };
    }
    const nextApps = [record, ...current.applications].slice(0, 2000);
    const normalized = normalizeOnlineAdmissionData({
      config: current.config,
      applications: nextApps,
      nextSeq,
    });
    await writeJsonToStorage(PATHS.onlineAdmissions, normalized);
    return { config: normalized.config, application: record };
  });
}

export async function updateSingleOnlineAdmissionRecord(
  id: string,
  updater: (prev: OnlineAdmissionRecord, cur: OnlineAdmissionModuleData) => OnlineAdmissionRecord
): Promise<OnlineAdmissionRecord> {
  return enqueueWrite('onlineAdmissions', async () => {
    const current = await getOnlineAdmissionData();
    const idx = current.applications.findIndex((a) => a.id === id);
    if (idx === -1) {
      throw new Error('NOT_FOUND');
    }
    const nextRec = updater(current.applications[idx], current);
    if (isTursoConfigured()) {
      await updateSingleOnlineAdmissionRowInTurso(nextRec);
      return nextRec;
    }
    const nextApps = [...current.applications];
    nextApps[idx] = nextRec;
    const normalized = normalizeOnlineAdmissionData({
      ...current,
      applications: nextApps,
    });
    await writeJsonToStorage(PATHS.onlineAdmissions, normalized);
    return nextRec;
  });
}

export type {
  HostelRoom,
  HostelAllocation,
  HostelAttendanceRecord,
  HostelFeeRecord,
  HostelFeePayment,
  HostelMealRecord,
  HostelVisitorRecord,
  HostelLeaveRecord,
  HostelComplaintRecord,
  HostelExpenseRecord,
};

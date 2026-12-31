import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  AttendanceRecord,
  AuthUser,
  ClassAdminAccount,
  ClassFeeConfig,
  ExaminationRecord,
  FeePaymentEntry,
  FeePaymentMode,
  ResultCardRecord,
  SchoolClass,
  StudentFeeRecord,
  StudentRecord,
  SubjectConfig,
  SubjectMark,
  SyllabusEntry,
  SyllabusStatus,
  SyllabusTerm,
  TeacherAttendanceRecord,
  TeacherRecord,
  UploadedResultPdfRecord,
  UserRole,
} from '../types/school.ts';
import {
  clampNum,
  computeResultTotals,
  DEFAULT_SCHOOL_SETTINGS,
  DEFAULT_SUBJECT_NAMES,
  evaluateAttendanceWindows,
  getClassSubjectConfigs,
  getIstTodayIso,
  getSubjectPassMarks,
  normalizeClassName,
  parseDateLikeToIso,
  sanitizeAttendanceWindows,
  sanitizeStr,
  todayIsoDate,
} from '../types/school.ts';
import type { PortalSettingsConfig, SettingsModuleKey } from '../types/portalSettings.ts';
import {
  createDefaultPortalSettings,
  mergePortalSettingsWithDefaults,
  PORTAL_SETTINGS_MODULES,
  SENSITIVE_SETTINGS_MODULES,
} from '../types/portalSettings.ts';
import type { StoredClassAdmin } from '../db/schoolRepo.ts';
import {
  appendActivityLog,
  createClassAdminRecord,
  DEFAULT_SUPER_ADMIN_NAME,
  DEFAULT_SUPER_ADMIN_USERNAME,
  defaultExamsList,
  defaultSettingsRecord,
  deleteAllStudents,
  deleteClassAdminRecord,
  deleteClassById,
  deleteClassSyllabus,
  deleteExamById,
  deleteResultById,
  deleteStudentAttendanceById,
  deleteStudentById,
  deleteStudentFeePayment,
  deleteStudentsByIds,
  deleteSyllabusEntry,
  deleteTeacherAttendanceById,
  deleteTeacherById,
  deleteUploadedPdfRecord,
  getClassById,
  getExamById,
  getPortalSettings,
  getResultById,
  getSettings,
  getStudentAttendanceById,
  getStudentById,
  getSuperAdmin,
  getTeacherAttendanceByDateAndTeacher,
  getTeacherAttendanceById,
  getTeacherById,
  getUploadedPdfFile,
  getUserById,
  getUserByUsername,
  getUserProfilePhoto,
  hashPassword,
  insertClassesIfEmpty,
  insertResultsBulk,
  insertStudentsBulk,
  insertTeacherAttendanceRecord,
  listActivityLogs,
  listClassAdmins,
  listClassFees,
  listClasses,
  listExams,
  listResults,
  listStudentAttendance,
  listStudentFees,
  listStudents,
  listSyllabusEntries,
  listTeacherAttendance,
  listTeachers,
  listUploadedPdfRecords,
  makeSafeId,
  nowLabel,
  recalculateRollNumbersByMarks,
  recordStudentFeePayment,
  resetSchoolRecords,
  savePortalSettings,
  saveSettings,
  saveUploadedPdfRecord,
  saveUserProfilePhoto,
  updateClassAdminRecord,
  updateStudentFeePlan,
  updateSuperAdmin,
  updateSyllabusEntryStatus,
  updateTeacherAttendanceStatus,
  updateUserPassword,
  upsertClass,
  upsertClassFees,
  upsertExam,
  upsertResult,
  upsertStudent,
  upsertStudentAttendance,
  upsertSyllabusEntriesBulk,
  upsertSyllabusEntry,
  upsertTeacher,
  upsertTeacherAttendanceRecord,
  verifyPasswordHash,
} from '../db/schoolRepo.ts';
import { isSupabaseConfigured, SupabaseConfigError } from '../db/supabaseClient.ts';
import type { HostelAllocation, PermissionKey } from '../types/erp.ts';
import {
  ALL_PERMISSION_KEYS,
  hasUserPermission,
  isSuperDesignation,
} from '../types/erp.ts';
import { syncHostelBillingEngine } from '../types/hostelFee.ts';
import {
  appendLoginHistory,
  deleteBulkStudentTypes,
  deleteStudentAdmissionDate,
  deleteStudentType,
  ensureFeeControllerAccount,
  getFeeControllerUsername,
  getHostelData,
  getOnlineAdmissionData,
  getStaffById,
  getStaffByUsername,
  getStudentAdmissionDateMap,
  getStudentTypeMap,
  listStoredStaffAccounts,
  loadErpBootstrap,
  mirrorHostelAllocationToSql,
  mutateHostelData,
  mutateIdCardData,
  resolveEffectivePermissionsForStaff,
  setBulkStudentAdmissionDates,
  setStudentAdmissionDate,
  setStudentType,
  updateStaffLastLogin,
  updateStaffPasswordHash,
  updateStaffProfilePhoto,
} from '../db/erpRepo.ts';
import {
  buildOfficerDirectoryEntries,
  isOfficerId,
} from '../utils/officerHelpers.ts';
import { sanitizeIdCardData } from '../types/idCard.ts';
import { registerErpRoutes } from './erpRoutes.ts';
import { getModulePermissions } from '../db/modulePermissionsRepo.ts';
import { isEncryptionConfigured } from './cryptoUtil.ts';
import {
  checkLoginLockout,
  clearLoginFailures,
  createRateLimiter,
  isTokenRevoked,
  recordLoginFailure,
  revokeTokenJti,
  securityHeadersMiddleware,
} from './securityMiddleware.ts';
import {
  getImageFromTurso,
  getTursoMediaStatus,
  isAllowedMediaUrl,
  isTursoConfigured,
  isTursoMediaUrl,
  persistImageToTurso,
} from '../db/tursoMedia.ts';
import {
  fetchImageKitInlineData,
  getImageKitStatus,
  isImageKitConfigured,
  isImageKitUrl,
} from '../db/imagekitMedia.ts';
import { getTursoDataTablesStatus, setStudentPhotoUrlInTurso } from '../db/tursoTables.ts';
import {
  migrateAllImagesToImageKit,
  syncStudentsAndAdmissionsToTurso,
} from './tursoMigrationService.ts';
import {
  attachBiometricMetaToTeachers,
  getBiometricBootstrap,
  getMonthlyTestComparison,
  getMonthlyTestWithMarks,
  getTeacherOwnBiometricAttendance,
  ingestBiometricPunches,
  overrideDailyStaffAttendance,
  retryFailedBiometricPunches,
  saveMonthlyTestAndMarks,
  saveTeacherBiometricMappings,
  setMonthlyTestFinalized,
  updateBiometricConfig,
} from '../db/biometricAndTestsRepo.ts';
import {
  normalizeHHMM,
  type MonthlyTestDay,
  type StaffAttendanceSource,
  type StaffDailyStatus,
  type SubjectTestMarkValue,
} from '../types/biometricAndTests.ts';
import { registerImageManagementRoutes } from './imageManagementRoutes.ts';
import { registerVideoRoutes } from './videoRoutes.ts';
import { registerStudentAuthRoutes } from './studentAuthRoutes.ts';
import { registerTeacherDocsRoutes } from './teacherDocsRoutes.ts';
import { registerModulePermissionsRoutes } from './modulePermissionsRoutes.ts';
import { registerWebsiteHubRoutes } from './websiteHubRoutes.ts';
import { isDedicatedTeacherDocsTursoConfigured } from '../db/tursoTeacherDocs.ts';

interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authTokenPayload?: TokenPayload;
}

const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

function constantTimeCompareStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface TokenPayload {
  sub: string;
  jti?: string;
  role: UserRole;
  username: string;
  accountType?: 'primary_super_admin' | 'staff' | 'class_admin' | 'fee_controller' | 'student';
  loginMode?: 'school' | 'fee';
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp' | 'jti'>): string {
  const full: TokenPayload = {
    ...payload,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!constantTimeCompareStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toPublicClassAdmin(admin: StoredClassAdmin): ClassAdminAccount {
  return {
    id: admin.id,
    username: admin.username,
    name: admin.name,
    assignedClass: admin.assignedClass,
    classTeacherName: admin.classTeacherName,
    active: admin.active,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}

async function hasConfiguredSuperAdminPassword(): Promise<boolean> {
  const superAdmin = await getSuperAdmin();
  return Boolean(superAdmin.passwordHash || process.env.SUPER_ADMIN_PASSWORD?.trim());
}

const LEGACY_CLASS_ADMIN_PERMISSIONS: PermissionKey[] = [
  'view',
  'add',
  'edit',
  'download_reports',
  'mark_attendance',
  'manage_students',
  'manage_exams',
];

async function resolveUserFromToken(tokenPayload: TokenPayload): Promise<AuthUser | null> {
  if (tokenPayload.accountType === 'student') return null;
  if (tokenPayload.accountType === 'staff' || tokenPayload.accountType === 'fee_controller') {
    let staff = await getStaffById(tokenPayload.sub);
    if (!staff && tokenPayload.accountType === 'fee_controller') {
      staff = await ensureFeeControllerAccount();
    }
    if (!staff || !staff.active || !staff.hasLoginAccount) return null;
    const isSuper = isSuperDesignation(staff.designation);
    const isFeeController =
      tokenPayload.accountType === 'fee_controller' ||
      staff.id === 'fee_controller_dilshad' ||
      staff.designation === 'Fee Controller';
    const permissions = await resolveEffectivePermissionsForStaff(staff);
    const photoDataUrl = staff.photoDataUrl || (await getUserProfilePhoto(staff.id));
    return {
      id: staff.id,
      username: staff.username,
      name: staff.fullName,
      role: isSuper ? 'super_admin' : 'class_admin',
      assignedClass: isSuper || isFeeController ? 'ALL' : staff.assignedClass || 'ALL',
      classTeacherName: staff.fullName,
      photoDataUrl,
      employeeId: staff.employeeId,
      designation: staff.designation,
      department: staff.department,
      assignedClasses: staff.assignedClasses,
      assignedSubjects: staff.assignedSubjects,
      permissions,
      isDirectorOrPrincipal: isSuper,
      accountType: isFeeController ? 'fee_controller' : 'staff',
      loginMode: isFeeController ? 'fee' : tokenPayload.loginMode ?? 'school',
    };
  }

  const row = await getUserById(tokenPayload.sub);
  if (!row || !row.active) return null;
  const photoDataUrl = await getUserProfilePhoto(row.id);
  if (tokenPayload.role === 'super_admin' && row.role === 'super_admin') {
    return {
      id: row.id,
      username: row.username,
      name: row.name,
      role: 'super_admin',
      assignedClass: 'ALL',
      classTeacherName: row.name,
      photoDataUrl,
      designation: 'Principal / Super Admin',
      department: 'Both (School & Hostel)',
      permissions: [...ALL_PERMISSION_KEYS],
      isDirectorOrPrincipal: true,
      accountType: 'primary_super_admin',
      loginMode: tokenPayload.loginMode ?? 'school',
    };
  }
  if (tokenPayload.role === 'class_admin' && row.role === 'class_admin') {
    return {
      id: row.id,
      username: row.username,
      name: row.name,
      role: 'class_admin',
      assignedClass: row.assignedClass,
      classTeacherName: row.classTeacherName,
      photoDataUrl,
      designation: 'Class Teacher',
      department: 'School Management',
      assignedClasses: row.assignedClass ? [row.assignedClass] : [],
      permissions: [...LEGACY_CLASS_ADMIN_PERMISSIONS],
      isDirectorOrPrincipal: false,
      accountType: 'class_admin',
      loginMode: tokenPayload.loginMode ?? 'school',
    };
  }
  return null;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    if (isTokenRevoked(payload.jti)) {
      res.status(401).json({ error: 'You have been signed out. Please sign in again.' });
      return;
    }
    const user = await resolveUserFromToken(payload);
    if (!user) {
      res.status(401).json({ error: 'Account is inactive or no longer exists.' });
      return;
    }
    req.authUser = user;
    req.authTokenPayload = payload;
    next();
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Unable to verify session right now. Please try again.' });
  }
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || (req.authUser.role !== 'super_admin' && !req.authUser.isDirectorOrPrincipal)) {
    res.status(403).json({ error: 'Director / Principal Super Admin access is required for this action.' });
    return;
  }
  next();
}

function requirePermission(perm: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !hasUserPermission(req.authUser, perm)) {
      res.status(403).json({
        error: `Permission denied: "${perm.replace(/_/g, ' ')}" permission is required.`,
      });
      return;
    }
    next();
  };
}

function isClassAllowedForUser(user: AuthUser, targetClass: string): boolean {
  if (user.role === 'super_admin' || user.isDirectorOrPrincipal) return true;
  if (
    user.assignedClass === 'ALL' &&
    (hasUserPermission(user, 'manage_students') ||
      hasUserPermission(user, 'manage_school') ||
      hasUserPermission(user, 'manage_exams'))
  ) {
    return true;
  }
  const normTarget = normalizeClassName(targetClass);
  if (Array.isArray(user.assignedClasses) && user.assignedClasses.length > 0) {
    return user.assignedClasses.some((c) => normalizeClassName(c) === normTarget);
  }
  return normalizeClassName(user.assignedClass) === normTarget;
}

function getGeminiClient(): GoogleGenAI | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  const apiKey = candidates
    .map((v) => v?.trim() || '')
    .find((v) => v.length > 0 && v !== 'MY_GEMINI_API_KEY');
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

const GEMINI_EXTRACTION_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;

function isTransientGeminiError(err: unknown): boolean {
  const status = Number((err as { status?: unknown; code?: unknown })?.status ?? (err as { code?: unknown })?.code ?? 0);
  const msg = String((err as { message?: unknown })?.message ?? err ?? '');
  if (status === 503 || status === 500 || status === 502 || status === 504 || status === 429) {
    return true;
  }
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|temporarily|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    msg
  );
}

function isAuthOrQuotaGeminiError(err: unknown): { status: number; message: string } | null {
  const code = Number((err as { status?: unknown; code?: unknown })?.status ?? (err as { code?: unknown })?.code ?? 0);
  const msg = String((err as { message?: unknown })?.message ?? '');
  if (code === 401 || code === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: 403,
      message: 'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
    };
  }
  return null;
}

async function generateContentResilient(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  let lastErr: unknown = null;
  for (const model of GEMINI_EXTRACTION_MODELS) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await ai.models.generateContent({
          ...params,
          model,
        });
      } catch (err) {
        lastErr = err;
        const status = Number((err as { status?: unknown })?.status ?? 0);
        // On 503 UNAVAILABLE ("high demand"), immediately try the fallback model
        if (status === 503 && model !== GEMINI_EXTRACTION_MODELS[GEMINI_EXTRACTION_MODELS.length - 1]) {
          break;
        }
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        if (attempt < 1) {
          await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
        }
      }
    }
  }
  throw lastErr;
}

function parseJsonObjectSafe(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned || '{}') as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Could not parse JSON response from document extractor.');
  }
}

function parseNumericField(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const str = String(val ?? '').trim();
  if (!str) return 0;
  const match = str.match(/-?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : 0;
}

function canonicalSubjectKey(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const compact = clean.replace(/\s+/g, '');
  const aliases: Record<string, string> = {
    eng: 'english',
    english: 'english',
    hin: 'hindi',
    hindi: 'hindi',
    math: 'maths',
    maths: 'maths',
    mathematics: 'maths',
    skt: 'sanskrit',
    sans: 'sanskrit',
    sanskrit: 'sanskrit',
    sci: 'science',
    science: 'science',
    sst: 'socialscience',
    social: 'socialscience',
    socialscience: 'socialscience',
    socialstudies: 'socialscience',
    comp: 'computer',
    computer: 'computer',
    computerscience: 'computer',
    gk: 'gk',
    generalknowledge: 'gk',
    evs: 'evs',
    environmentalstudies: 'evs',
    pt: 'pt',
    pe: 'pt',
    physicaltraining: 'pt',
    physicaleducation: 'pt',
    art: 'art',
    drawing: 'art',
    artcraft: 'art',
    urdu: 'urdu',
  };
  return aliases[compact] || compact;
}

function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const trimmed = String(dataUrl || '').trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const cleanData = match[2].replace(/\s+/g, '');
  if (!cleanData) return null;
  return { mimeType, data: cleanData };
}

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function sendRouteError(res: Response, label: string, err: unknown): void {
  if (res.headersSent) return;
  if (err instanceof SupabaseConfigError) {
    res.status(503).json({ error: err.message });
    return;
  }
  const errObj = err as { status?: number; statusCode?: number; message?: string; name?: string } | null;
  const msg = String(errObj?.message || '');
  const status = Number(errObj?.status || errObj?.statusCode || 0);
  if (status === 413 || /payload too large|entity\.too\.large|exceeded the maximum allowed size|SQLITE_TOOBIG|too big/i.test(msg)) {
    res.status(413).json({
      error: 'Uploaded file or data exceeds the maximum allowed size. Please upload a smaller file.',
    });
    return;
  }
  console.error(`Route error (${label}):`, err);
  if (/Invalid image format|exceeds 5 MB|A valid HTTPS or \/api\/media\/ image URL/i.test(msg)) {
    res.status(400).json({ error: msg.slice(0, 220) });
    return;
  }
  if (/ImageKit is not configured/i.test(msg)) {
    res.status(503).json({ error: msg.slice(0, 260) });
    return;
  }
  if (/ImageKit authentication failed/i.test(msg)) {
    res.status(502).json({ error: msg.slice(0, 260) });
    return;
  }
  if (/ImageKit upload/i.test(msg)) {
    res.status(502).json({ error: msg.slice(0, 260) });
    return;
  }
  if (/timed out|AbortError|TimeoutError|ETIMEDOUT/i.test(msg) || /TimeoutError|AbortError/i.test(String(errObj?.name || ''))) {
    res.status(504).json({ error: 'Upload or database request timed out. Please try a smaller file or retry.' });
    return;
  }
  if (/Turso|libsql|HRANA|SERVER_ERROR|SQLITE_/i.test(msg)) {
    if (/401|403|unauthorized|forbidden|invalid token|jwt/i.test(msg)) {
      res.status(502).json({
        error: 'Turso database authentication failed. Please check TURSO_AUTH_TOKEN / TEACHER_DOCS_TURSO_AUTH_TOKEN in Settings -> Secrets.',
      });
      return;
    }
    res.status(502).json({
      error: 'Turso database error while saving data. Please check Turso connection/limits and retry.',
    });
    return;
  }
  if (/fetch failed|ECONNRESET|ENOTFOUND|EAI_AGAIN/i.test(msg)) {
    res.status(502).json({
      error: 'Network error while connecting to cloud storage/database. Please try again.',
    });
    return;
  }
  res.status(500).json({
    error: /supabase|database|storage|bucket/i.test(msg)
      ? 'Database or storage request failed. Please try again in a moment.'
      : 'Server error while processing the request. Please try again.',
  });
}

export const apiApp = express();
const app = apiApp;
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));

const globalApiRateLimiter = createRateLimiter({
  name: 'api-global',
  windowMs: 60 * 1000,
  max: 240,
  message: 'Too many requests in a short time. Please wait a moment and try again.',
  skip: (req) =>
    req.path === '/health' ||
    req.path === '/api/health' ||
    req.path === '/sms/twilio/webhook' ||
    req.path === '/api/sms/twilio/webhook',
});

const authRateLimiter = createRateLimiter({
  name: 'auth-strict',
  windowMs: 5 * 60 * 1000,
  max: 15,
  message: 'Too many sign-in attempts from this network. Please wait a few minutes before trying again.',
});

const biometricSyncRateLimiter = createRateLimiter({
  name: 'biometric-sync',
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many biometric sync requests. Please wait a moment and try again.',
});

app.use('/api', globalApiRateLimiter);

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    status: 'healthy',
    uptimeSec: Math.round(process.uptime()),
    dbConfigured: isSupabaseConfigured(),
    tursoConfigured: isTursoConfigured(),
    teacherDocsTursoConfigured: isDedicatedTeacherDocsTursoConfigured(),
    imagekitConfigured: isImageKitConfigured(),
    encryptionConfigured: isEncryptionConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// ---------- PUBLIC LANDING ROUTES (NO PII / NO AUTH SECRETS) ----------

app.get('/api/public/overview', async (_req, res) => {
  try {
    const defaultClassNames = [
      'NURSERY',
      'CLASS L.K.G',
      'CLASS U.K.G',
      'CLASS 1',
      'CLASS 2',
      'CLASS 3',
      'CLASS 4',
      'CLASS 5',
      'CLASS 6',
      'CLASS 7',
      'CLASS 8',
      'CLASS 9',
      'CLASS 10',
    ];

    if (!isSupabaseConfigured()) {
      const defSettings = defaultSettingsRecord();
      const defExams = defaultExamsList();
      res.json({
        settings: {
          schoolName: defSettings.schoolName,
          shortName: defSettings.shortName,
          motto: defSettings.motto,
          affiliationNo: defSettings.affiliationNo,
          address: defSettings.address,
          defaultSession: defSettings.defaultSession,
          defaultExam: defSettings.defaultExam,
          passPercentage: defSettings.passPercentage,
        },
        stats: {
          totalStudents: 0,
          totalTeachers: 0,
          totalClasses: defaultClassNames.length,
          totalResults: 0,
          passRate: 100,
        },
        classes: defaultClassNames,
        exams: defExams.map((ex) => ({
          id: ex.id,
          name: ex.name,
          session: ex.session,
          examDate: ex.examDate,
          classesScope: ex.classesScope,
          status: ex.status,
        })),
        onlineAdmissionOpen: false,
        studentLoginEnabled: true,
      });
      return;
    }

    const [
      settings,
      classesList,
      studentsList,
      teachersList,
      resultsList,
      examsList,
      admData,
      modulePerms,
    ] = await Promise.all([
      getSettings(),
      listClasses(),
      listStudents(),
      listTeachers(),
      listResults(),
      listExams(),
      getOnlineAdmissionData().catch(() => null),
      getModulePermissions().catch(() => null),
    ]);

    const totalStudents = Math.max(studentsList.length, resultsList.length);
    const totalTeachers = teachersList.length;
    const classNames = classesList.length > 0 ? classesList.map((c) => c.name) : defaultClassNames;
    const passedCount = resultsList.filter((r) => r.status === 'Pass').length;
    const passRate =
      resultsList.length > 0 ? Math.round((passedCount / resultsList.length) * 100) : 100;

    res.json({
      settings: {
        schoolName: settings.schoolName,
        shortName: settings.shortName,
        motto: settings.motto,
        affiliationNo: settings.affiliationNo,
        address: settings.address,
        defaultSession: settings.defaultSession,
        defaultExam: settings.defaultExam,
        passPercentage: settings.passPercentage,
      },
      stats: {
        totalStudents,
        totalTeachers,
        totalClasses: classNames.length,
        totalResults: resultsList.length,
        passRate,
      },
      classes: classNames,
      exams: examsList.map((ex) => ({
        id: ex.id,
        name: ex.name,
        session: ex.session,
        examDate: ex.examDate,
        classesScope: ex.classesScope,
        status: ex.status,
      })),
      onlineAdmissionOpen:
        (modulePerms?.permissions.onlineAdmission ?? true) && Boolean(admData?.config?.isOpen),
      studentLoginEnabled: (modulePerms?.permissions.studentLogin ?? true) !== false,
    });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      const defSettings = defaultSettingsRecord();
      const defExams = defaultExamsList();
      res.json({
        settings: {
          schoolName: defSettings.schoolName,
          shortName: defSettings.shortName,
          motto: defSettings.motto,
          affiliationNo: defSettings.affiliationNo,
          address: defSettings.address,
          defaultSession: defSettings.defaultSession,
          defaultExam: defSettings.defaultExam,
          passPercentage: defSettings.passPercentage,
        },
        stats: {
          totalStudents: 0,
          totalTeachers: 0,
          totalClasses: 13,
          totalResults: 0,
          passRate: 100,
        },
        classes: [
          'NURSERY',
          'CLASS L.K.G',
          'CLASS U.K.G',
          'CLASS 1',
          'CLASS 2',
          'CLASS 3',
          'CLASS 4',
          'CLASS 5',
          'CLASS 6',
          'CLASS 7',
          'CLASS 8',
          'CLASS 9',
          'CLASS 10',
        ],
        exams: defExams.map((ex) => ({
          id: ex.id,
          name: ex.name,
          session: ex.session,
          examDate: ex.examDate,
          classesScope: ex.classesScope,
          status: ex.status,
        })),
      });
      return;
    }
    sendRouteError(res, 'GET /api/public/overview', err);
  }
});

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', async (_req, res) => {
  try {
    const [superAdmin, settings, modulePerms] = await Promise.all([
      getSuperAdmin(),
      getSettings(),
      getModulePermissions().catch(() => null),
    ]);
    const needsSetup = !(superAdmin.passwordHash || process.env.SUPER_ADMIN_PASSWORD?.trim());
    res.json({
      needsSuperAdminSetup: needsSetup,
      defaultUsername: needsSetup ? superAdmin.username : '',
      defaultName: needsSetup ? superAdmin.name : '',
      schoolName: settings.schoolName,
      studentLoginEnabled: (modulePerms?.permissions.studentLogin ?? true) !== false,
    });
  } catch (err) {
    sendRouteError(res, 'GET /api/auth/status', err);
  }
});

app.post('/api/auth/setup-super-admin', authRateLimiter, async (req, res) => {
  try {
    if (await hasConfiguredSuperAdminPassword()) {
      res.status(403).json({ error: 'Super Admin account is already configured.' });
      return;
    }
    const username = sanitizeStr(
      String(req.body?.username || DEFAULT_SUPER_ADMIN_USERNAME),
      50
    ).toLowerCase();
    const name = sanitizeStr(String(req.body?.name || DEFAULT_SUPER_ADMIN_NAME), 100);
    const password = String(req.body?.password || '');

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const updated = await updateSuperAdmin({
      id: 'super_admin_primary',
      username,
      name: name || DEFAULT_SUPER_ADMIN_NAME,
      passwordHash: hashPassword(password),
      updatedAt: nowLabel(),
    });
    await appendActivityLog(
      updated.name,
      'Super Admin Setup',
      'Security',
      `Super Admin account (${username}) initialized.`
    );

    const photoDataUrl = await getUserProfilePhoto(updated.id);
    const user: AuthUser = {
      id: updated.id,
      username: updated.username,
      name: updated.name,
      role: 'super_admin',
      assignedClass: 'ALL',
      classTeacherName: updated.name,
      photoDataUrl,
      designation: 'Principal / Super Admin',
      department: 'Both (School & Hostel)',
      permissions: [...ALL_PERMISSION_KEYS],
      isDirectorOrPrincipal: true,
      accountType: 'primary_super_admin',
    };
    const token = signToken({
      sub: user.id,
      role: 'super_admin',
      username: user.username,
      accountType: 'primary_super_admin',
    });
    res.json({ token, user });
  } catch (err) {
    sendRouteError(res, 'POST /api/auth/setup-super-admin', err);
  }
});

async function handleAuthLogin(
  req: Request,
  res: Response,
  portalMode: 'school' | 'fee'
): Promise<void> {
  const username = sanitizeStr(String(req.body?.username || ''), 50).toLowerCase();
  const password = String(req.body?.password || '');
  const ua = sanitizeStr(String(req.headers['user-agent'] || ''), 120);

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const lockout = checkLoginLockout(req, username);
  if (lockout.locked) {
    res.setHeader('Retry-After', String(lockout.retryAfterSec));
    res.status(429).json({
      error: `Too many failed sign-in attempts for this account. Please wait ${lockout.retryAfterSec} second(s) and try again.`,
      retryAfterSec: lockout.retryAfterSec,
    });
    return;
  }

  const feeControllerUsername = getFeeControllerUsername();
  const isFeeControllerUsername = username === feeControllerUsername;

  if (portalMode === 'fee' || isFeeControllerUsername) {
    await ensureFeeControllerAccount();
  }

  const superSetupDone = await hasConfiguredSuperAdminPassword();
  if (!superSetupDone && !isFeeControllerUsername) {
    res.status(400).json({
      error:
        portalMode === 'fee'
          ? 'Use Fee Controller credentials or complete first-time Super Admin setup first.'
          : 'Please complete first-time Super Admin setup first.',
    });
    return;
  }

  // 1. Primary Super Admin (when Super Admin password is configured)
  const superAdmin = await getSuperAdmin();
  if (superSetupDone && username === superAdmin.username.toLowerCase()) {
    let valid = false;
    if (superAdmin.passwordHash) {
      valid = verifyPasswordHash(password, superAdmin.passwordHash);
    } else if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
      valid = constantTimeCompareStr(password, process.env.SUPER_ADMIN_PASSWORD.trim());
    }
    if (!valid) {
      recordLoginFailure(req, username);
      void appendLoginHistory({
        userId: superAdmin.id,
        username,
        fullName: superAdmin.name,
        designation: 'Principal / Super Admin',
        department: 'Both (School & Hostel)',
        status: 'Failed',
        userAgent: ua,
      });
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    clearLoginFailures(req, username);
    const photoDataUrl = await getUserProfilePhoto(superAdmin.id);
    const user: AuthUser = {
      id: superAdmin.id,
      username: superAdmin.username,
      name: superAdmin.name,
      role: 'super_admin',
      assignedClass: 'ALL',
      classTeacherName: superAdmin.name,
      photoDataUrl,
      designation: 'Principal / Super Admin',
      department: 'Both (School & Hostel)',
      permissions: [...ALL_PERMISSION_KEYS],
      isDirectorOrPrincipal: true,
      accountType: 'primary_super_admin',
      loginMode: portalMode,
    };
    const token = signToken({
      sub: user.id,
      role: 'super_admin',
      username: user.username,
      accountType: 'primary_super_admin',
      loginMode: portalMode,
    });
    await Promise.all([
      appendActivityLog(
        user.name,
        portalMode === 'fee' ? 'Signed In (Fee Portal)' : 'Signed In',
        'Auth',
        `Super Admin (${user.username}) signed in.`
      ),
      appendLoginHistory({
        userId: user.id,
        username: user.username,
        fullName: user.name,
        designation: 'Principal / Super Admin',
        department: 'Both (School & Hostel)',
        status: 'Success',
        userAgent: ua,
      }),
    ]);
    res.json({ token, user });
    return;
  }

  // 2. Unified Staff & Fee Controller Accounts
  const staff = await getStaffByUsername(username);
  if (staff) {
    if (!staff.active) {
      await appendLoginHistory({
        userId: staff.id,
        username: staff.username,
        fullName: staff.fullName,
        designation: staff.designation,
        department: staff.department,
        status: 'Blocked (Inactive)',
        userAgent: ua,
      });
      res.status(403).json({
        error: 'This account has been deactivated. Please contact the Director or Principal.',
      });
      return;
    }

    const envFeePassword =
      (staff.id === 'fee_controller_dilshad' || isFeeControllerUsername) &&
      process.env.FEE_ADMIN_PASSWORD?.trim()
        ? process.env.FEE_ADMIN_PASSWORD.trim()
        : '';
    const valid = envFeePassword
      ? constantTimeCompareStr(password, envFeePassword)
      : Boolean(staff.passwordHash && verifyPasswordHash(password, staff.passwordHash));

    if (!valid) {
      recordLoginFailure(req, username);
      void appendLoginHistory({
        userId: staff.id,
        username: staff.username,
        fullName: staff.fullName,
        designation: staff.designation,
        department: staff.department,
        status: 'Failed',
        userAgent: ua,
      });
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    clearLoginFailures(req, username);

    const isSuper = isSuperDesignation(staff.designation);
    const isFeeController =
      staff.id === 'fee_controller_dilshad' ||
      staff.designation === 'Fee Controller' ||
      isFeeControllerUsername;
    const permissions = await resolveEffectivePermissionsForStaff(staff);

    if (portalMode === 'fee' && !isSuper && !isFeeController && !permissions.includes('manage_fees')) {
      res.status(403).json({
        error: 'Fee management permission is required to access the Fee Dashboard.',
      });
      return;
    }

    const photoDataUrl = staff.photoDataUrl || (await getUserProfilePhoto(staff.id));
    const accountType: AuthUser['accountType'] = isFeeController ? 'fee_controller' : 'staff';
    const effectiveLoginMode: 'school' | 'fee' = isFeeController ? 'fee' : portalMode;

    const user: AuthUser = {
      id: staff.id,
      username: staff.username,
      name: staff.fullName,
      role: isSuper ? 'super_admin' : 'class_admin',
      assignedClass: isSuper || isFeeController ? 'ALL' : staff.assignedClass || 'ALL',
      classTeacherName: staff.fullName,
      photoDataUrl,
      employeeId: staff.employeeId,
      designation: staff.designation,
      department: staff.department,
      assignedClasses: staff.assignedClasses,
      assignedSubjects: staff.assignedSubjects,
      permissions,
      isDirectorOrPrincipal: isSuper,
      accountType,
      loginMode: effectiveLoginMode,
    };
    const token = signToken({
      sub: user.id,
      role: user.role,
      username: user.username,
      accountType,
      loginMode: effectiveLoginMode,
    });
    const stamp = nowLabel();
    await Promise.all([
      updateStaffLastLogin(staff.id, stamp),
      appendActivityLog(
        user.name,
        effectiveLoginMode === 'fee' ? 'Signed In (Fee Portal)' : 'Signed In',
        'Auth',
        `${staff.designation} (${user.username} · ${staff.department}) signed in.`
      ),
      appendLoginHistory({
        userId: user.id,
        username: user.username,
        fullName: staff.fullName,
        designation: staff.designation,
        department: staff.department,
        status: 'Success',
        userAgent: ua,
      }),
    ]);
    res.json({ token, user });
    return;
  }

  // 3. Legacy Class Admin Accounts (School portal only)
  const row = await getUserByUsername(username);
  if (!row || row.role !== 'class_admin') {
    recordLoginFailure(req, username);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }
  if (!row.active) {
    await appendLoginHistory({
      userId: row.id,
      username: row.username,
      fullName: row.classTeacherName || row.name,
      designation: 'Class Teacher',
      department: 'School Management',
      status: 'Blocked (Inactive)',
      userAgent: ua,
    });
    res.status(403).json({ error: 'This account is deactivated. Contact the Principal or Director.' });
    return;
  }
  if (!verifyPasswordHash(password, row.passwordHash)) {
    recordLoginFailure(req, username);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }
  clearLoginFailures(req, username);
  if (portalMode === 'fee') {
    res.status(403).json({
      error: 'Fee management permission is required to access the Fee Dashboard.',
    });
    return;
  }

  const photoDataUrl = await getUserProfilePhoto(row.id);
  const user: AuthUser = {
    id: row.id,
    username: row.username,
    name: row.name,
    role: 'class_admin',
    assignedClass: row.assignedClass,
    classTeacherName: row.classTeacherName,
    photoDataUrl,
    designation: 'Class Teacher',
    department: 'School Management',
    assignedClasses: row.assignedClass ? [row.assignedClass] : [],
    permissions: [...LEGACY_CLASS_ADMIN_PERMISSIONS],
    isDirectorOrPrincipal: false,
    accountType: 'class_admin',
    loginMode: 'school',
  };
  const token = signToken({
    sub: user.id,
    role: 'class_admin',
    username: user.username,
    accountType: 'class_admin',
    loginMode: 'school',
  });
  await Promise.all([
    appendActivityLog(
      user.classTeacherName || user.name,
      'Signed In',
      'Auth',
      `Class Admin (${user.username} - ${user.assignedClass}) signed in.`
    ),
    appendLoginHistory({
      userId: user.id,
      username: user.username,
      fullName: user.classTeacherName || user.name,
      designation: 'Class Teacher',
      department: 'School Management',
      status: 'Success',
      userAgent: ua,
    }),
  ]);
  res.json({ token, user });
}

app.post('/api/auth/login', authRateLimiter, async (req, res) => {
  try {
    await handleAuthLogin(req, res, 'school');
  } catch (err) {
    sendRouteError(res, 'POST /api/auth/login', err);
  }
});

app.post('/api/auth/fee-login', authRateLimiter, async (req, res) => {
  try {
    await handleAuthLogin(req, res, 'fee');
  } catch (err) {
    sendRouteError(res, 'POST /api/auth/fee-login', err);
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
  try {
    revokeTokenJti(req.authTokenPayload?.jti, req.authTokenPayload?.exp || 0);
    if (req.authUser) {
      void appendActivityLog(
        req.authUser.name,
        'Signed Out',
        'Auth',
        `${req.authUser.designation || req.authUser.role} (${req.authUser.username}) signed out.`
      );
    }
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'POST /api/auth/logout', err);
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }

    if (user.accountType === 'staff' || user.accountType === 'fee_controller') {
      const staff = await getStaffById(user.id);
      if (!staff) {
        res.status(404).json({ error: 'Staff profile not found.' });
        return;
      }
      if (user.accountType === 'fee_controller' && process.env.FEE_ADMIN_PASSWORD?.trim()) {
        res.status(400).json({
          error:
            'Fee Controller password is managed by the FEE_ADMIN_PASSWORD server secret. Update it in Settings → Secrets.',
        });
        return;
      }
      if (!staff.passwordHash || !verifyPasswordHash(currentPassword, staff.passwordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await updateStaffPasswordHash(staff.id, hashPassword(newPassword));
      await appendActivityLog(
        user.name,
        'Changed Password',
        'Profile',
        `${staff.designation} (${user.username}) updated their password.`
      );
      res.json({ ok: true });
      return;
    }

    if (user.role === 'super_admin') {
      const superAdmin = await getSuperAdmin();
      let valid = false;
      if (superAdmin.passwordHash) {
        valid = verifyPasswordHash(currentPassword, superAdmin.passwordHash);
      } else if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
        valid = constantTimeCompareStr(currentPassword, process.env.SUPER_ADMIN_PASSWORD.trim());
      }
      if (!valid) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await updateUserPassword(superAdmin.id, hashPassword(newPassword), nowLabel());
      await appendActivityLog(
        user.name,
        'Changed Password',
        'Profile',
        'Super Admin updated account password.'
      );
      res.json({ ok: true });
      return;
    }

    const row = await getUserById(user.id);
    if (!row || row.role !== 'class_admin') {
      res.status(404).json({ error: 'Admin profile not found.' });
      return;
    }
    if (!verifyPasswordHash(currentPassword, row.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    await updateUserPassword(row.id, hashPassword(newPassword), nowLabel());
    await appendActivityLog(
      user.classTeacherName || user.name,
      'Changed Password',
      'Profile',
      `Class Admin (${user.username}) updated their password.`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'POST /api/auth/change-password', err);
  }
});

app.put('/api/auth/profile-photo', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const rawPhoto = typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';

    if (rawPhoto !== '') {
      const isExistingMediaUrl = isAllowedMediaUrl(rawPhoto);
      if (!isExistingMediaUrl) {
        if (rawPhoto.length > 3_500_000) {
          res.status(400).json({ error: 'Profile image is too large. Please choose a smaller photo (under 2.5 MB).' });
          return;
        }
        if (!parseImageDataUrl(rawPhoto)) {
          res.status(400).json({ error: 'Invalid image format. Please upload a JPG, PNG, WebP, or GIF photo.' });
          return;
        }
      }
    }

    const storedPhotoValue = rawPhoto
      ? await persistImageToTurso(rawPhoto, {
          category: 'profile',
          ownerRef: user.id,
          fileName: `profile-${user.username}`,
          isPrivate: false,
        })
      : '';
    const savedPhoto = await saveUserProfilePhoto(user.id, storedPhotoValue);
    if (user.accountType === 'staff' || user.accountType === 'fee_controller') {
      await updateStaffProfilePhoto(user.id, savedPhoto);
    }
    await appendActivityLog(
      user.classTeacherName || user.name,
      savedPhoto ? 'Updated Profile Photo' : 'Removed Profile Photo',
      'Profile',
      savedPhoto
        ? `${user.username} updated their profile photo.`
        : `${user.username} removed their profile photo.`
    );
    res.json({ ok: true, photoDataUrl: savedPhoto });
  } catch (err) {
    sendRouteError(res, 'PUT /api/auth/profile-photo', err);
  }
});

// ---------- CLASS ADMINS (SUPER ADMIN ONLY) ----------

app.get('/api/admins', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const admins = await listClassAdmins();
    res.json({ classAdmins: admins.map(toPublicClassAdmin) });
  } catch (err) {
    sendRouteError(res, 'GET /api/admins', err);
  }
});

app.post('/api/admins', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const username = sanitizeStr(String(req.body?.username || ''), 50).toLowerCase();
    const password = String(req.body?.password || '');
    const classTeacherName = sanitizeStr(
      String(req.body?.classTeacherName || req.body?.name || ''),
      100
    );
    const assignedClass = normalizeClassName(String(req.body?.assignedClass || 'CLASS 1'));

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      res
        .status(400)
        .json({ error: 'Username must be at least 3 chars (letters, numbers, ., _, -).' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    if (!classTeacherName) {
      res.status(400).json({ error: 'Class Teacher Name is required.' });
      return;
    }

    const existing = await getUserByUsername(username);
    if (existing) {
      res.status(409).json({ error: `Username "${username}" is already in use.` });
      return;
    }

    const ts = nowLabel();
    const record: StoredClassAdmin = {
      id: makeSafeId('adm'),
      username,
      name: classTeacherName,
      assignedClass,
      classTeacherName,
      active: true,
      passwordHash: hashPassword(password),
      createdAt: ts,
      updatedAt: ts,
    };
    await createClassAdminRecord(record);
    await appendActivityLog(
      req.authUser!.name,
      'Created Class Admin',
      'Super Admin',
      `Assigned ${classTeacherName} (${username}) as Admin for ${assignedClass}.`
    );
    res.json({ admin: toPublicClassAdmin(record) });
  } catch (err) {
    sendRouteError(res, 'POST /api/admins', err);
  }
});

app.put('/api/admins/:id', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const existingRow = await getUserById(id);
    if (!existingRow || existingRow.role !== 'class_admin') {
      res.status(404).json({ error: 'Class Admin not found.' });
      return;
    }

    const nextUsername =
      req.body?.username !== undefined
        ? sanitizeStr(String(req.body.username), 50).toLowerCase()
        : existingRow.username;
    if (!nextUsername || nextUsername.length < 3 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
      res
        .status(400)
        .json({ error: 'Username must be at least 3 chars (letters, numbers, ., _, -).' });
      return;
    }
    if (nextUsername !== existingRow.username.toLowerCase()) {
      const conflict = await getUserByUsername(nextUsername);
      if (conflict && conflict.id !== existingRow.id) {
        res.status(409).json({ error: `Username "${nextUsername}" is already in use.` });
        return;
      }
    }

    const classTeacherName = sanitizeStr(
      String(req.body?.classTeacherName ?? existingRow.classTeacherName),
      100
    );
    const assignedClass = normalizeClassName(
      String(req.body?.assignedClass ?? existingRow.assignedClass)
    );
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : existingRow.active;
    const newPassword = req.body?.password ? String(req.body.password) : '';

    if (newPassword && (newPassword.length < 6 || newPassword.length > 128)) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const updated: StoredClassAdmin = {
      id: existingRow.id,
      username: nextUsername,
      name: classTeacherName || existingRow.name,
      classTeacherName: classTeacherName || existingRow.classTeacherName,
      assignedClass,
      active,
      passwordHash: newPassword ? hashPassword(newPassword) : existingRow.passwordHash,
      createdAt: existingRow.createdAt,
      updatedAt: nowLabel(),
    };
    await updateClassAdminRecord(updated);
    await appendActivityLog(
      req.authUser!.name,
      'Updated Class Admin',
      'Super Admin',
      `Updated Class Admin @${updated.username} (${assignedClass}).`
    );
    res.json({ admin: toPublicClassAdmin(updated) });
  } catch (err) {
    sendRouteError(res, 'PUT /api/admins/:id', err);
  }
});

app.delete('/api/admins/:id', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await getUserById(id);
    if (!target || target.role !== 'class_admin') {
      res.status(404).json({ error: 'Class Admin not found.' });
      return;
    }
    await deleteClassAdminRecord(id);
    await appendActivityLog(
      req.authUser!.name,
      'Removed Class Admin',
      'Super Admin',
      `Deleted Class Admin ${target.username} (${target.assignedClass}).`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/admins/:id', err);
  }
});

// ---------- BOOTSTRAP ----------

app.get('/api/school/bootstrap', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const isSuper = user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
    const canSeeAllStudents =
      isSuper ||
      hasUserPermission(user, 'manage_hostel') ||
      hasUserPermission(user, 'manage_fees') ||
      hasUserPermission(user, 'manage_reports') ||
      (user.assignedClass === 'ALL' && hasUserPermission(user, 'manage_students'));
    const canManageFees = isSuper || hasUserPermission(user, 'manage_fees');
    const canManageHostel = isSuper || hasUserPermission(user, 'manage_hostel');
    const canManageStaff = isSuper || hasUserPermission(user, 'manage_staff');
    const canApprove = isSuper || hasUserPermission(user, 'approve');
    const assignedNorm = normalizeClassName(user.assignedClass);
    const assignedClassesNorm = (user.assignedClasses || []).map((c) => normalizeClassName(c));

    const [
      settings,
      classesList,
      allStudents,
      teachersList,
      teacherAttendanceList,
      examsList,
      allResults,
      attendanceList,
      logsList,
      classAdminsList,
      classFeesList,
      studentFeesList,
      allSyllabusList,
      erpPayload,
      admissionDateMap,
      studentTypeMap,
    ] = await Promise.all([
      getSettings(),
      listClasses(),
      listStudents(),
      listTeachers().then(attachBiometricMetaToTeachers),
      listTeacherAttendance(),
      listExams(),
      listResults(),
      listStudentAttendance(),
      listActivityLogs(200),
      isSuper ? listClassAdmins() : Promise.resolve([]),
      canManageFees ? listClassFees() : Promise.resolve([]),
      canManageFees ? listStudentFees() : Promise.resolve([]),
      listSyllabusEntries(),
      loadErpBootstrap({
        includeStaff: canManageStaff || isSuper,
        includeRoles: true,
        includeLoginHistory: canManageStaff || isSuper,
        includeHostel: canManageHostel || isSuper || hasUserPermission(user, 'manage_fees'),
        includeApprovals: canApprove || isSuper,
        includeSchoolFees: canManageFees || isSuper,
        userId: user.id,
      }),
      getStudentAdmissionDateMap(),
      getStudentTypeMap(),
    ]);

    const rawPortalSettings = await getPortalSettings(settings);
    const resultCreationEnabled = rawPortalSettings.examination?.resultCreationEnabled ?? true;
    const attendanceWindows = sanitizeAttendanceWindows(rawPortalSettings.attendance?.attendanceWindows);
    const settingsWithFlags = {
      ...settings,
      resultCreationEnabled,
      attendanceWindows,
    };
    const portalSettingsForUser = isSuper
      ? rawPortalSettings
      : redactSensitivePortalSettings(rawPortalSettings);

    const matchesAssigned = (className: string) => {
      const norm = normalizeClassName(className);
      if (assignedClassesNorm.length > 0) return assignedClassesNorm.includes(norm);
      return norm === assignedNorm;
    };

    const hostelProfileDates = new Map<string, string>();
    const hostelProfilePhotos = new Map<string, string>();
    for (const prof of erpPayload.hostel?.profiles || []) {
      if (!prof.studentId) continue;
      if (prof.admissionDate && /^\d{4}-\d{2}-\d{2}$/.test(prof.admissionDate)) {
        hostelProfileDates.set(prof.studentId, prof.admissionDate);
      }
      if (prof.photoDataUrl && prof.photoDataUrl.trim()) {
        hostelProfilePhotos.set(prof.studentId, prof.photoDataUrl.trim());
      }
    }
    const activeHostelStudentSet = new Set<string>(
      (erpPayload.hostel?.allocations || [])
        .filter((a) => a.status === 'Active' && a.studentId)
        .map((a) => a.studentId)
    );
    const idCardProfiles = erpPayload.idCards?.profiles || {};
    const hydratedStudents = allStudents.map((s) => {
      const cardProf = idCardProfiles[`student:${s.id}`];
      const resolvedPhoto =
        (s.photoDataUrl && s.photoDataUrl.trim()) ||
        (cardProf?.photoDataUrl && cardProf.photoDataUrl.trim()) ||
        hostelProfilePhotos.get(s.id) ||
        undefined;
      const resolvedType: 'School' | 'Hostel' =
        studentTypeMap[s.id] === 'Hostel' || activeHostelStudentSet.has(s.id)
          ? 'Hostel'
          : 'School';
      return {
        ...s,
        studentType: resolvedType,
        photoDataUrl: resolvedPhoto,
        dob: cardProf?.dob || s.dob || undefined,
        bloodGroup: cardProf?.bloodGroup || s.bloodGroup || undefined,
        address: cardProf?.address || s.address || undefined,
        admissionDate:
          admissionDateMap[s.id] ||
          hostelProfileDates.get(s.id) ||
          parseDateLikeToIso(s.createdAt) ||
          undefined,
      };
    });

    const scopedStudents = canSeeAllStudents
      ? hydratedStudents
      : hydratedStudents.filter((s) => matchesAssigned(s.className));
    const scopedResults =
      isSuper || (user.assignedClass === 'ALL' && hasUserPermission(user, 'manage_exams'))
        ? allResults
        : allResults.filter((r) => matchesAssigned(r.className));
    const scopedSyllabus =
      isSuper || (user.assignedClass === 'ALL' && hasUserPermission(user, 'manage_school'))
        ? allSyllabusList
        : allSyllabusList.filter((s) => matchesAssigned(s.className));

    const attendanceRoster = allStudents.map((s) => ({
      id: s.id,
      name: s.name,
      className: s.className,
      section: s.section,
      rollNo: s.rollNo,
    }));

    res.json({
      settings: settingsWithFlags,
      classes: classesList,
      students: scopedStudents,
      attendanceRoster,
      teachers: teachersList,
      teacherAttendance: teacherAttendanceList,
      exams: examsList,
      results: scopedResults,
      attendance: attendanceList,
      logs: isSuper || hasUserPermission(user, 'manage_reports')
        ? logsList
        : logsList.filter((l) => l.actorName === user.name || l.actorName === user.classTeacherName),
      classAdmins: isSuper ? classAdminsList.map(toPublicClassAdmin) : [],
      classFees: canManageFees ? classFeesList : [],
      studentFees: canManageFees ? studentFeesList : [],
      syllabus: scopedSyllabus,
      portalSettings: portalSettingsForUser,
      erp: erpPayload,
    });
  } catch (err) {
    sendRouteError(res, 'GET /api/school/bootstrap', err);
  }
});

// ---------- SETTINGS ----------

app.put('/api/settings', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const current = await getSettings();
    const data = req.body ?? {};
    const startTime = /^\d{2}:\d{2}$/.test(String(data.attendanceStartTime || ''))
      ? String(data.attendanceStartTime)
      : current.attendanceStartTime;
    const endTime = /^\d{2}:\d{2}$/.test(String(data.attendanceEndTime || ''))
      ? String(data.attendanceEndTime)
      : current.attendanceEndTime;

    const updated = await saveSettings({
      ...current,
      schoolName: sanitizeStr(data.schoolName, 150) || DEFAULT_SCHOOL_SETTINGS.schoolName,
      shortName: sanitizeStr(data.shortName, 60) || DEFAULT_SCHOOL_SETTINGS.shortName,
      motto: sanitizeStr(data.motto, 120),
      affiliationNo: sanitizeStr(data.affiliationNo, 60),
      address: sanitizeStr(data.address, 240),
      defaultSession: sanitizeStr(data.defaultSession, 30) || '2026-27',
      defaultExam: sanitizeStr(data.defaultExam, 120) || 'HALF YEARLY EXAMINATION',
      passPercentage: clampNum(Number(data.passPercentage), 0, 100),
      attendanceStartTime: startTime,
      attendanceEndTime: endTime,
      attendanceTimeEnabled:
        data.attendanceTimeEnabled !== undefined
          ? Boolean(data.attendanceTimeEnabled)
          : current.attendanceTimeEnabled,
      updatedAt: nowLabel(),
    });
    const currentPortal = await getPortalSettings(updated);
    const resultCreationEnabled =
      data.resultCreationEnabled !== undefined
        ? Boolean(data.resultCreationEnabled)
        : currentPortal.examination?.resultCreationEnabled ?? true;
    const nextAttendanceWindows =
      data.attendanceWindows !== undefined
        ? sanitizeAttendanceWindows(data.attendanceWindows)
        : sanitizeAttendanceWindows(currentPortal.attendance?.attendanceWindows);

    const shouldUpdatePortal =
      (data.resultCreationEnabled !== undefined &&
        resultCreationEnabled !== (currentPortal.examination?.resultCreationEnabled ?? true)) ||
      data.attendanceWindows !== undefined ||
      data.attendanceTimeEnabled !== undefined ||
      data.attendanceStartTime !== undefined ||
      data.attendanceEndTime !== undefined;

    if (shouldUpdatePortal) {
      await savePortalSettings(
        {
          ...currentPortal,
          attendance: {
            ...currentPortal.attendance,
            attendanceStartTime: updated.attendanceStartTime,
            attendanceEndTime: updated.attendanceEndTime,
            attendanceTimeEnabled: updated.attendanceTimeEnabled,
            attendanceWindows: nextAttendanceWindows,
          },
          examination: {
            ...currentPortal.examination,
            resultCreationEnabled,
          },
        },
        req.authUser!.name
      );
    }

    await appendActivityLog(
      req.authUser!.name,
      'Updated Settings',
      'Super Admin',
      `Saved school settings, attendance timings (${nextAttendanceWindows
        .filter((w) => w.enabled)
        .map((w) => `${w.label} ${w.startTime}-${w.endTime}`)
        .join(', ') || 'Always Open'}), Create Result: ${resultCreationEnabled ? 'ON' : 'OFF'}.`
    );
    res.json({
      settings: {
        ...updated,
        resultCreationEnabled,
        attendanceWindows: nextAttendanceWindows,
      },
    });
  } catch (err) {
    sendRouteError(res, 'PUT /api/settings', err);
  }
});

app.put(
  '/api/settings/result-creation',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const enabled = Boolean(req.body?.enabled);
      const schoolSettings = await getSettings();
      const currentPortal = await getPortalSettings(schoolSettings);
      await savePortalSettings(
        {
          ...currentPortal,
          examination: {
            ...currentPortal.examination,
            resultCreationEnabled: enabled,
          },
        },
        req.authUser!.name
      );
      await appendActivityLog(
        req.authUser!.name,
        enabled ? 'Enabled Create Result' : 'Disabled Create Result',
        'Super Admin',
        `Super Admin turned Create Result ${enabled ? 'ON (result creation allowed)' : 'OFF (result creation locked)'}.`
      );
      res.json({ resultCreationEnabled: enabled });
    } catch (err) {
      sendRouteError(res, 'PUT /api/settings/result-creation', err);
    }
  }
);

// ---------- CLASSES ----------

app.post('/api/classes', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const data = req.body ?? {};
    const existingId = data.id ? String(data.id) : null;
    const id = existingId || makeSafeId('cls');
    const prev = existingId ? await getClassById(existingId) : null;
    const rawSections: unknown[] = Array.isArray(data.sections) ? data.sections : ['A'];
    const sections = rawSections.slice(0, 10).map((s) => sanitizeStr(String(s), 10) || 'A');
    const rawSubjects: unknown[] = Array.isArray(data.defaultSubjects)
      ? data.defaultSubjects
      : DEFAULT_SUBJECT_NAMES.slice(0, 11);
    const defaultSubjects = rawSubjects
      .slice(0, 25)
      .map((s) => sanitizeStr(String(s), 60))
      .filter(Boolean);

    const record: SchoolClass = {
      id,
      ownerId: req.authUser!.id,
      name: normalizeClassName(String(data.name || 'CLASS 1')),
      order: clampNum(Number(data.order), 0, 100),
      sections: sections.length > 0 ? sections : ['A'],
      defaultSubjects: prev?.hasFixedSubjects ? prev.defaultSubjects : defaultSubjects,
      subjectConfigs: prev?.hasFixedSubjects ? prev.subjectConfigs : undefined,
      hasFixedSubjects: prev?.hasFixedSubjects ?? false,
      classTeacher: sanitizeStr(data.classTeacher, 100),
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    const saved = await upsertClass(record);
    await appendActivityLog(
      req.authUser!.name,
      existingId ? 'Updated Class' : 'Created Class',
      'Classes',
      `${existingId ? 'Updated' : 'Added'} class ${saved.name}`
    );
    res.json({ schoolClass: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/classes', err);
  }
});

// ---------- CLASS-WISE FIXED SUBJECTS & MARKS (SUPER ADMIN ONLY) ----------

app.put('/api/subjects/class', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const data = req.body ?? {};
    const targetClass = normalizeClassName(String(data.className || ''));
    if (!targetClass) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }

    const rawSubjects: unknown[] = Array.isArray(data.subjects) ? data.subjects : [];
    const seen = new Set<string>();
    const cleanConfigs: SubjectConfig[] = [];

    for (const raw of rawSubjects.slice(0, 25)) {
      const s = (raw ?? {}) as Record<string, unknown>;
      const name = sanitizeStr(String(s.name || ''), 80);
      if (!name) continue;
      const dedupeKey = name.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const maxMarks = Math.round(clampNum(Number(s.maxMarks), 1, 1000) * 100) / 100;
      const rawPass = Number(s.passMarks);
      const passMarks = Number.isFinite(rawPass)
        ? Math.round(clampNum(rawPass, 0, maxMarks) * 100) / 100
        : getSubjectPassMarks(maxMarks, 33);

      cleanConfigs.push({ name, maxMarks, passMarks });
    }

    if (cleanConfigs.length === 0) {
      res.status(400).json({ error: 'Please add at least 1 subject with valid marks.' });
      return;
    }

    const copyTargetsRaw: unknown[] = Array.isArray(data.copyToClasses) ? data.copyToClasses : [];
    const targetSet = new Set<string>([targetClass]);
    for (const c of copyTargetsRaw) {
      const norm = normalizeClassName(String(c || ''));
      if (norm) targetSet.add(norm);
    }

    const existingClasses = await listClasses();
    const ts = nowLabel();
    const updatedClasses: SchoolClass[] = [];

    for (const clsName of targetSet) {
      const existing = existingClasses.find(
        (c) => normalizeClassName(c.name) === clsName
      );
      const numMatch = clsName.match(/\d+/);
      const defaultOrder =
        clsName === 'NURSERY'
          ? 0
          : clsName === 'CLASS L.K.G'
            ? 1
            : clsName === 'CLASS U.K.G'
              ? 2
              : numMatch
                ? Number(numMatch[0]) + 2
                : existingClasses.length;

      const record: SchoolClass = {
        id: existing?.id || makeSafeId('cls'),
        ownerId: existing?.ownerId || req.authUser!.id,
        name: clsName,
        order: existing?.order ?? defaultOrder,
        sections: existing?.sections && existing.sections.length > 0 ? existing.sections : ['A'],
        defaultSubjects: cleanConfigs.map((s) => s.name),
        subjectConfigs: cleanConfigs,
        hasFixedSubjects: true,
        classTeacher: existing?.classTeacher ?? '',
        createdAt: existing?.createdAt ?? ts,
        updatedAt: ts,
      };
      const saved = await upsertClass(record);
      updatedClasses.push(saved);
    }

    await appendActivityLog(
      req.authUser!.name,
      'Updated Class Subjects',
      'Subjects',
      `Set ${cleanConfigs.length} fixed subject(s) for ${Array.from(targetSet).join(', ')}.`
    );

    res.json({ updatedClasses });
  } catch (err) {
    sendRouteError(res, 'PUT /api/subjects/class', err);
  }
});

app.delete('/api/classes/:id', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await getClassById(id);
    await deleteClassById(id);
    if (target) {
      await appendActivityLog(
        req.authUser!.name,
        'Deleted Class',
        'Classes',
        `Removed class ${target.name}`
      );
    }
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/classes/:id', err);
  }
});

// ---------- STUDENTS ----------

app.post('/api/students', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const data = req.body ?? {};
    const existingId = data.id ? String(data.id) : null;
    const targetClass = normalizeClassName(
      String(data.className || user.assignedClass || 'CLASS 1')
    );

    if (!isClassAllowedForUser(user, targetClass)) {
      res.status(403).json({
        error: `You can only manage students in your assigned class (${user.assignedClass}).`,
      });
      return;
    }

    const prev = existingId ? await getStudentById(existingId) : null;
    if (prev && !isClassAllowedForUser(user, prev.className)) {
      res.status(403).json({ error: 'Cannot edit a student from another class.' });
      return;
    }

    const settings = await getSettings();
    const id = existingId || makeSafeId('stu');

    let photoDataUrl = prev?.photoDataUrl ?? '';
    let photoExplicitlyCleared = false;
    if (typeof data.photoDataUrl === 'string') {
      if (data.photoDataUrl === '') {
        photoDataUrl = '';
        photoExplicitlyCleared = true;
      } else if (isAllowedMediaUrl(data.photoDataUrl)) {
        photoDataUrl = data.photoDataUrl.trim();
      } else {
        const parsed = parseImageDataUrl(data.photoDataUrl);
        if (!parsed || data.photoDataUrl.length > 2_500_000) {
          res
            .status(400)
            .json({ error: 'Student photo must be a valid JPEG, PNG, or WebP image under 2MB.' });
          return;
        }
        photoDataUrl = await persistImageToTurso(data.photoDataUrl, {
          category: 'student',
          ownerRef: id,
          fileName: sanitizeStr(data.name || 'student', 60),
          isPrivate: false,
        });
      }
    }

    const dobRaw = data.dob !== undefined ? sanitizeStr(String(data.dob || ''), 20) : undefined;
    const bloodGroupRaw =
      data.bloodGroup !== undefined ? sanitizeStr(String(data.bloodGroup || ''), 12) : undefined;
    const addressRaw =
      data.address !== undefined ? sanitizeStr(String(data.address || ''), 260) : undefined;

    const record: StudentRecord = {
      id,
      ownerId: user.id,
      name: sanitizeStr(data.name, 120),
      className: targetClass,
      section: sanitizeStr(data.section, 10).toUpperCase() || 'A',
      rollNo: sanitizeStr(data.rollNo, 20) || '01',
      admissionNo: sanitizeStr(data.admissionNo, 40),
      fatherName: sanitizeStr(data.fatherName, 120),
      motherName: sanitizeStr(data.motherName, 120),
      phone: sanitizeStr(data.phone, 25),
      gender: data.gender === 'Female' || data.gender === 'Other' ? data.gender : 'Male',
      session: sanitizeStr(data.session, 30) || settings.defaultSession || '2026-27',
      status: data.status === 'Inactive' ? 'Inactive' : 'Active',
      photoDataUrl,
      dob: dobRaw && /^\d{4}-\d{2}-\d{2}$/.test(dobRaw) ? dobRaw : undefined,
      bloodGroup: bloodGroupRaw || undefined,
      address: addressRaw || undefined,
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    if (!record.name) {
      res.status(400).json({ error: 'Student name is required.' });
      return;
    }

    const rawAdmissionDate = String(data.admissionDate || '').trim();
    const resolvedAdmissionDate = /^\d{4}-\d{2}-\d{2}$/.test(rawAdmissionDate)
      ? rawAdmissionDate
      : existingId
        ? (await getStudentAdmissionDateMap())[id] || parseDateLikeToIso(prev?.createdAt) || getIstTodayIso()
        : getIstTodayIso();

    const requestedStudentType: 'School' | 'Hostel' | undefined =
      data.studentType === 'Hostel' || data.studentType === 'School'
        ? data.studentType
        : undefined;
    const requestedHostelRoomId = sanitizeStr(String(data.hostelRoomId || ''), 80);
    const requestedHostelBedNo = sanitizeStr(String(data.hostelBedNo || 'Bed 1'), 30) || 'Bed 1';
    const requestedHostelMonthlyFee =
      data.hostelMonthlyFee !== undefined && data.hostelMonthlyFee !== '' && Number(data.hostelMonthlyFee) >= 0
        ? Math.round(Number(data.hostelMonthlyFee) || 0)
        : undefined;

    if (requestedStudentType === 'Hostel' && requestedHostelRoomId) {
      const curHostel = await getHostelData();
      const targetRoom = curHostel.rooms.find((r) => r.id === requestedHostelRoomId);
      if (!targetRoom) {
        res.status(400).json({ error: 'Selected Hostel Room was not found.' });
        return;
      }
      const occupied = curHostel.allocations.filter(
        (a) => a.roomId === targetRoom.id && a.status === 'Active' && a.studentId !== id
      ).length;
      if (occupied >= targetRoom.totalBeds) {
        res.status(400).json({
          error: `Room ${targetRoom.roomNo} is already full (${targetRoom.totalBeds}/${targetRoom.totalBeds} beds).`,
        });
        return;
      }
    }

    const saved = await upsertStudent(record);
    if (photoExplicitlyCleared && isTursoConfigured()) {
      await setStudentPhotoUrlInTurso(saved.id, '');
    }
    await setStudentAdmissionDate(saved.id, resolvedAdmissionDate);

    let resolvedStudentType: 'School' | 'Hostel' | undefined = requestedStudentType;
    if (requestedStudentType) {
      await setStudentType(saved.id, requestedStudentType);
      const todayIso = getIstTodayIso();
      if (requestedStudentType === 'Hostel' && requestedHostelRoomId) {
        let savedAlloc: HostelAllocation | null = null;
        await mutateHostelData((cur) => {
          const room = cur.rooms.find((r) => r.id === requestedHostelRoomId);
          if (!room) return { next: cur, result: null };
          const existingIdx = cur.allocations.findIndex(
            (a) => a.studentId === saved.id && a.status === 'Active'
          );
          const existing = existingIdx >= 0 ? cur.allocations[existingIdx] : undefined;
          const alloc: HostelAllocation = {
            id: existing?.id || makeSafeId('hal'),
            studentId: saved.id,
            studentName: saved.name,
            className: saved.className,
            section: saved.section,
            rollNo: saved.rollNo,
            roomId: room.id,
            wingBlock: room.wingBlock,
            roomNo: room.roomNo,
            bedNo: requestedHostelBedNo || existing?.bedNo || 'Bed 1',
            monthlyHostelFee:
              requestedHostelMonthlyFee !== undefined
                ? requestedHostelMonthlyFee
                : existing?.monthlyHostelFee ?? room.monthlyFee,
            admittedOn: existing?.admittedOn || resolvedAdmissionDate || todayIso,
            guardianPhone: saved.phone || existing?.guardianPhone || '',
            status: 'Active',
            notes: existing?.notes || 'Updated via Students Directory',
            updatedBy: user.name,
            updatedAt: nowLabel(),
          };
          const allocations = [...cur.allocations];
          if (existingIdx >= 0) allocations[existingIdx] = alloc;
          else allocations.unshift(alloc);
          const synced = syncHostelBillingEngine({ ...cur, allocations }, todayIso, user.name);
          savedAlloc = alloc;
          return {
            next: { ...cur, allocations, installments: synced.installments },
            result: alloc,
          };
        });
        if (savedAlloc) {
          await mirrorHostelAllocationToSql(savedAlloc).catch(() => {});
        }
      } else if (requestedStudentType === 'School') {
        const vacatedAllocs: HostelAllocation[] = [];
        await mutateHostelData((cur) => {
          let changed = false;
          const allocations = cur.allocations.map((a) => {
            if (a.studentId === saved.id && a.status === 'Active') {
              changed = true;
              const updated: HostelAllocation = {
                ...a,
                status: 'Vacated',
                vacatedOn: todayIso,
                leavingReason: 'Switched to School (Day Scholar) via Students Directory',
                updatedBy: user.name,
                updatedAt: nowLabel(),
              };
              vacatedAllocs.push(updated);
              return updated;
            }
            return a;
          });
          if (!changed) return { next: cur, result: null };
          const synced = syncHostelBillingEngine({ ...cur, allocations }, todayIso, user.name);
          return {
            next: { ...cur, allocations, installments: synced.installments },
            result: allocations,
          };
        });
        for (const v of vacatedAllocs) {
          await mirrorHostelAllocationToSql(v).catch(() => {});
        }
      }
    } else {
      const existingTypes = await getStudentTypeMap();
      resolvedStudentType = existingTypes[saved.id];
    }

    // Sync profile photo & extra fields with ID Cards profile store (non-destructive)
    if (
      typeof data.photoDataUrl === 'string' ||
      dobRaw !== undefined ||
      bloodGroupRaw !== undefined ||
      addressRaw !== undefined
    ) {
      await mutateIdCardData((curCards) => {
        const profileKey = `student:${saved.id}`;
        const prevProf = curCards.profiles[profileKey] || { key: profileKey };
        const nextProf = {
          ...prevProf,
          key: profileKey,
          photoDataUrl: photoExplicitlyCleared
            ? ''
            : photoDataUrl || prevProf.photoDataUrl || '',
          dob: dobRaw !== undefined ? (dobRaw && /^\d{4}-\d{2}-\d{2}$/.test(dobRaw) ? dobRaw : '') : prevProf.dob,
          bloodGroup: bloodGroupRaw !== undefined ? bloodGroupRaw : prevProf.bloodGroup,
          address: addressRaw !== undefined ? addressRaw : prevProf.address,
          updatedAt: nowLabel(),
        };
        const next = sanitizeIdCardData({
          config: curCards.config,
          profiles: { ...curCards.profiles, [profileKey]: nextProf },
        });
        return { next, result: next };
      }).catch(() => {});
    }

    await appendActivityLog(
      user.name,
      existingId ? 'Updated Student' : 'Added Student',
      'Students',
      `${existingId ? 'Updated' : 'Enrolled'} ${saved.name} (${saved.className})${
        resolvedStudentType ? ` [${resolvedStudentType}]` : ''
      }`
    );
    res.json({
      student: {
        ...saved,
        studentType: resolvedStudentType || 'School',
        photoDataUrl: photoExplicitlyCleared ? '' : photoDataUrl,
        dob: record.dob,
        bloodGroup: record.bloodGroup,
        address: record.address,
        admissionDate: resolvedAdmissionDate,
      },
    });
  } catch (err) {
    sendRouteError(res, 'POST /api/students', err);
  }
});

app.post('/api/students/:id/photo', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = String(req.params.id || '').trim();
    const target = await getStudentById(id);
    if (!target) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!isClassAllowedForUser(user, target.className)) {
      res.status(403).json({ error: 'Cannot update photo for a student from another class.' });
      return;
    }

    const rawPhoto = typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';
    let photoUrl = '';
    if (rawPhoto !== '') {
      if (isAllowedMediaUrl(rawPhoto)) {
        photoUrl = rawPhoto;
      } else {
        const parsed = parseImageDataUrl(rawPhoto);
        if (!parsed || rawPhoto.length > 2_500_000) {
          res
            .status(400)
            .json({ error: 'Student photo must be a valid JPEG, PNG, or WebP image under 2MB.' });
          return;
        }
        photoUrl = await persistImageToTurso(rawPhoto, {
          category: 'student',
          ownerRef: id,
          fileName: sanitizeStr(target.name || 'student', 60),
          isPrivate: false,
        });
      }
    }

    if (isTursoConfigured()) {
      await setStudentPhotoUrlInTurso(id, photoUrl);
    }
    await mutateIdCardData((curCards) => {
      const profileKey = `student:${id}`;
      const prevProf = curCards.profiles[profileKey] || { key: profileKey };
      const next = sanitizeIdCardData({
        config: curCards.config,
        profiles: {
          ...curCards.profiles,
          [profileKey]: {
            ...prevProf,
            key: profileKey,
            photoDataUrl: photoUrl,
            updatedAt: nowLabel(),
          },
        },
      });
      return { next, result: next };
    }).catch(() => {});

    await appendActivityLog(
      user.name,
      photoUrl ? 'Updated Student Photo' : 'Removed Student Photo',
      'Students',
      `Updated profile photo for ${target.name} (${target.className})`
    );
    res.json({ ok: true, photoDataUrl: photoUrl });
  } catch (err) {
    sendRouteError(res, 'POST /api/students/:id/photo', err);
  }
});

app.post('/api/students/bulk', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const items: unknown[] = Array.isArray(req.body?.students) ? req.body.students : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'No student rows provided to import.' });
      return;
    }

    const settings = await getSettings();
    const imported: StudentRecord[] = [];
    let skippedOtherClass = 0;

    for (const raw of items.slice(0, 1500)) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const name = sanitizeStr(String(item.name || ''), 120);
      if (!name) continue;

      const detectedClass = normalizeClassName(
        String(item.className || (user.role === 'class_admin' ? user.assignedClass : 'CLASS 1'))
      );
      if (!isClassAllowedForUser(user, detectedClass)) {
        skippedOtherClass += 1;
        continue;
      }

      const genderRaw = String(item.gender || '').toLowerCase();
      const gender: 'Male' | 'Female' | 'Other' = genderRaw.startsWith('f')
        ? 'Female'
        : genderRaw.startsWith('o')
          ? 'Other'
          : 'Male';

      imported.push({
        id: makeSafeId('stu'),
        ownerId: user.id,
        name,
        className: detectedClass,
        section: sanitizeStr(String(item.section || 'A'), 10).toUpperCase() || 'A',
        rollNo: sanitizeStr(
          String(item.rollNo || String(imported.length + 1).padStart(2, '0')),
          20
        ),
        admissionNo: sanitizeStr(String(item.admissionNo || ''), 40),
        fatherName: sanitizeStr(String(item.fatherName || ''), 120),
        motherName: sanitizeStr(String(item.motherName || ''), 120),
        phone: sanitizeStr(String(item.phone || ''), 25),
        gender,
        session: sanitizeStr(String(item.session || settings.defaultSession || '2026-27'), 30),
        status: 'Active',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      });
    }

    if (imported.length === 0) {
      res.status(400).json({
        error:
          skippedOtherClass > 0
            ? `All ${skippedOtherClass} students belonged to other classes outside your assigned class (${user.assignedClass}).`
            : 'No valid student records found to import.',
      });
      return;
    }

    const admissionEntries: Array<{ studentId: string; admissionDate: string }> = [];
    for (const s of imported) {
      admissionEntries.push({ studentId: s.id, admissionDate: getIstTodayIso() });
    }
    await insertStudentsBulk(imported);
    await setBulkStudentAdmissionDates(admissionEntries);
    await appendActivityLog(
      user.name,
      'Bulk Imported Students',
      'Students',
      `Imported ${imported.length} students across ${new Set(imported.map((s) => s.className)).size} class(es).`
    );
    res.json({ importedCount: imported.length, skippedOtherClass, students: imported });
  } catch (err) {
    sendRouteError(res, 'POST /api/students/bulk', err);
  }
});

app.post('/api/students/bulk-delete', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const deleteAll = Boolean(req.body?.deleteAll);
    const requestedClassRaw = req.body?.className ? String(req.body.className).trim() : '';

    if (deleteAll) {
      let targetClass: string | undefined;
      if (user.role === 'class_admin' && !isClassAllowedForUser(user, 'ALL')) {
        if (
          requestedClassRaw &&
          requestedClassRaw.toUpperCase() !== 'ALL' &&
          !isClassAllowedForUser(user, normalizeClassName(requestedClassRaw))
        ) {
          res.status(403).json({
            error: `You can only delete students in your assigned class (${user.assignedClass}).`,
          });
          return;
        }
        targetClass = user.assignedClass;
      } else if (requestedClassRaw && requestedClassRaw.toUpperCase() !== 'ALL') {
        targetClass = normalizeClassName(requestedClassRaw);
      }

      const deletedCount = await deleteAllStudents(targetClass);
      await appendActivityLog(
        user.name,
        'Deleted All Students',
        'Students',
        `Deleted ${deletedCount} student(s)${targetClass ? ` in ${targetClass}` : ' across all classes'}.`
      );
      res.json({ ok: true, deletedCount });
      return;
    }

    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const cleanIds = rawIds
      .slice(0, 20_000)
      .map((x) => sanitizeStr(String(x || ''), 128))
      .filter(Boolean);

    if (cleanIds.length === 0) {
      res.status(400).json({ error: 'No students selected for deletion.' });
      return;
    }

    const allowedClass =
      user.role === 'class_admin' && !isClassAllowedForUser(user, 'ALL')
        ? user.assignedClass
        : undefined;
    const deletedCount = await deleteStudentsByIds(cleanIds, allowedClass);
    await deleteBulkStudentTypes(cleanIds).catch(() => {});
    if (cleanIds.length > 0) {
      const idSet = new Set(cleanIds);
      const vacatedAllocs: HostelAllocation[] = [];
      const todayIso = getIstTodayIso();
      await mutateHostelData((cur) => {
        let changed = false;
        const allocations = cur.allocations.map((a) => {
          if (idSet.has(a.studentId) && a.status === 'Active') {
            changed = true;
            const upd: HostelAllocation = {
              ...a,
              status: 'Vacated',
              vacatedOn: todayIso,
              leavingReason: 'Student deleted from directory',
              updatedBy: user.name,
              updatedAt: nowLabel(),
            };
            vacatedAllocs.push(upd);
            return upd;
          }
          return a;
        });
        if (!changed) return { next: cur, result: null };
        const synced = syncHostelBillingEngine({ ...cur, allocations }, todayIso, user.name);
        return { next: { ...cur, allocations, installments: synced.installments }, result: allocations };
      }).catch(() => {});
      for (const v of vacatedAllocs) {
        await mirrorHostelAllocationToSql(v).catch(() => {});
      }
    }
    await appendActivityLog(
      user.name,
      'Bulk Deleted Students',
      'Students',
      `Deleted ${deletedCount} selected student(s)${allowedClass ? ` in ${allowedClass}` : ''}.`
    );
    res.json({ ok: true, deletedCount });
  } catch (err) {
    sendRouteError(res, 'POST /api/students/bulk-delete', err);
  }
});

app.delete('/api/students/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = String(req.params.id);
    const target = await getStudentById(id);
    if (!target) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!isClassAllowedForUser(user, target.className)) {
      res.status(403).json({ error: 'Cannot delete a student from another class.' });
      return;
    }
    await deleteStudentById(id);
    await deleteStudentAdmissionDate(id);
    await deleteStudentType(id).catch(() => {});
    const vacatedAllocs: HostelAllocation[] = [];
    const todayIso = getIstTodayIso();
    await mutateHostelData((cur) => {
      let changed = false;
      const allocations = cur.allocations.map((a) => {
        if (a.studentId === id && a.status === 'Active') {
          changed = true;
          const upd: HostelAllocation = {
            ...a,
            status: 'Vacated',
            vacatedOn: todayIso,
            leavingReason: 'Student deleted from directory',
            updatedBy: user.name,
            updatedAt: nowLabel(),
          };
          vacatedAllocs.push(upd);
          return upd;
        }
        return a;
      });
      if (!changed) return { next: cur, result: null };
      const synced = syncHostelBillingEngine({ ...cur, allocations }, todayIso, user.name);
      return { next: { ...cur, allocations, installments: synced.installments }, result: allocations };
    }).catch(() => {});
    for (const v of vacatedAllocs) {
      await mirrorHostelAllocationToSql(v).catch(() => {});
    }
    await appendActivityLog(
      user.name,
      'Deleted Student',
      'Students',
      `Removed student ${target.name} (${target.className})`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/students/:id', err);
  }
});

// ---------- TEACHERS (SUPER ADMIN ONLY FOR WRITE + PHOTO) ----------

app.post('/api/teachers', requireAuth, requirePermission('manage_teachers'), async (req: AuthedRequest, res) => {
  try {
    const data = req.body ?? {};
    const existingId = data.id ? String(data.id) : null;
    const prev = existingId ? await getTeacherById(existingId) : null;
    const id = existingId || makeSafeId('tch');

    let photoDataUrl = prev?.photoDataUrl ?? '';
    if (typeof data.photoDataUrl === 'string') {
      if (data.photoDataUrl === '') {
        photoDataUrl = '';
      } else if (isAllowedMediaUrl(data.photoDataUrl)) {
        photoDataUrl = data.photoDataUrl.trim();
      } else {
        const parsed = parseImageDataUrl(data.photoDataUrl);
        if (!parsed || data.photoDataUrl.length > 2_500_000) {
          res
            .status(400)
            .json({ error: 'Teacher photo must be a valid JPEG, PNG, or WebP image under 2MB.' });
          return;
        }
        photoDataUrl = await persistImageToTurso(data.photoDataUrl, {
          category: 'teacher',
          ownerRef: id,
          fileName: sanitizeStr(data.name || 'teacher', 60),
          isPrivate: false,
        });
      }
    }

    const record: TeacherRecord = {
      id,
      ownerId: req.authUser!.id,
      name: sanitizeStr(data.name, 120),
      designation: sanitizeStr(data.designation, 80) || 'Assistant Teacher',
      specialization: sanitizeStr(data.specialization, 120),
      assignedClass: data.assignedClass ? normalizeClassName(String(data.assignedClass)) : '',
      phone: sanitizeStr(data.phone, 25),
      email: sanitizeStr(data.email, 150),
      qualification: sanitizeStr(data.qualification, 100),
      photoDataUrl,
      teacherShiftStart: data.teacherShiftStart
        ? normalizeHHMM(String(data.teacherShiftStart), prev?.teacherShiftStart || '08:30')
        : prev?.teacherShiftStart || '08:30',
      teacherShiftEnd: data.teacherShiftEnd
        ? normalizeHHMM(String(data.teacherShiftEnd), prev?.teacherShiftEnd || '15:00')
        : prev?.teacherShiftEnd || '15:00',
      biometricEnrollId:
        data.biometricEnrollId !== undefined
          ? sanitizeStr(String(data.biometricEnrollId), 40)
          : prev?.biometricEnrollId || '',
      status: data.status === 'On Leave' || data.status === 'Inactive' ? data.status : 'Active',
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    if (!record.name) {
      res.status(400).json({ error: 'Teacher name is required.' });
      return;
    }

    const saved = await upsertTeacher(record);
    await saveTeacherBiometricMappings([
      {
        teacherId: saved.id,
        enrollId: record.biometricEnrollId || '',
        shiftStart: record.teacherShiftStart || '08:30',
        shiftEnd: record.teacherShiftEnd || '15:00',
      },
    ]);
    await appendActivityLog(
      req.authUser!.name,
      existingId ? 'Updated Teacher' : 'Added Teacher',
      'Teachers',
      `${existingId ? 'Updated' : 'Registered'} teacher ${saved.name}${photoDataUrl ? ' (with verified photo)' : ''}`
    );
    res.json({ teacher: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/teachers', err);
  }
});

app.delete('/api/teachers/:id', requireAuth, requirePermission('manage_teachers'), async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await getTeacherById(id);
    await deleteTeacherById(id);
    if (target) {
      await appendActivityLog(
        req.authUser!.name,
        'Deleted Teacher',
        'Teachers',
        `Removed teacher ${target.name}`
      );
    }
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/teachers/:id', err);
  }
});

// ---------- EXAMS ----------

app.post('/api/exams', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const data = req.body ?? {};
    const existingId = data.id ? String(data.id) : null;
    const prev = existingId ? await getExamById(existingId) : null;
    const id = existingId || makeSafeId('exm');
    const settings = await getSettings();

    const record: ExaminationRecord = {
      id,
      ownerId: req.authUser!.id,
      name: sanitizeStr(data.name, 140),
      session: sanitizeStr(data.session, 30) || settings.defaultSession || '2026-27',
      examDate: sanitizeStr(data.examDate, 20) || '2027-03-15',
      classesScope: sanitizeStr(data.classesScope, 100) || 'All Classes',
      status: data.status === 'Ongoing' || data.status === 'Completed' ? data.status : 'Upcoming',
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    if (!record.name) {
      res.status(400).json({ error: 'Exam name is required.' });
      return;
    }

    const saved = await upsertExam(record);
    await appendActivityLog(
      req.authUser!.name,
      existingId ? 'Updated Examination' : 'Scheduled Examination',
      'Examinations',
      `${existingId ? 'Updated' : 'Scheduled'} ${saved.name}`
    );
    res.json({ exam: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/exams', err);
  }
});

app.delete('/api/exams/:id', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await getExamById(id);
    await deleteExamById(id);
    if (target) {
      await appendActivityLog(
        req.authUser!.name,
        'Deleted Examination',
        'Examinations',
        `Deleted exam ${target.name}`
      );
    }
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/exams/:id', err);
  }
});

// ---------- RESULTS ----------

app.post('/api/results', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const data = req.body ?? {};
    const existingId = data.id ? String(data.id) : null;
    const targetClass = normalizeClassName(
      String(data.className || user.assignedClass || 'CLASS 1')
    );

    if (!isClassAllowedForUser(user, targetClass)) {
      res.status(403).json({
        error: `You can only create or edit results for your assigned class (${user.assignedClass}).`,
      });
      return;
    }

    const prev = existingId ? await getResultById(existingId) : null;
    if (prev && !isClassAllowedForUser(user, prev.className)) {
      res.status(403).json({ error: 'Cannot edit a result from another class.' });
      return;
    }

    const [settings, allClasses] = await Promise.all([getSettings(), listClasses()]);
    const portalSettings = await getPortalSettings(settings);
    const resultCreationEnabled = portalSettings.examination?.resultCreationEnabled ?? true;

    if (!existingId && !resultCreationEnabled) {
      res.status(403).json({
        error:
          'Create Result abhi OFF hai. Naya result banane ke liye Super Admin ko ise ON karna hoga.',
      });
      return;
    }

    const id = existingId || makeSafeId('res');
    const rawSubjects: unknown[] = Array.isArray(data.subjects) ? data.subjects : [];
    const matchedClass = allClasses.find((c) => normalizeClassName(c.name) === targetClass);

    let cleanSubjects: SubjectMark[] = [];

    if (
      matchedClass?.hasFixedSubjects &&
      Array.isArray(matchedClass.subjectConfigs) &&
      matchedClass.subjectConfigs.length > 0
    ) {
      // Strictly enforce Super Admin fixed subjects, Max Marks, and Pass Marks for this class
      const incomingParsed = rawSubjects.slice(0, 25).map((raw) => {
        const s = (raw ?? {}) as Record<string, unknown>;
        return {
          name: sanitizeStr(String(s.name || ''), 80),
          obtainedMarks: clampNum(Number(s.obtainedMarks), 0, 1000),
          remarks: sanitizeStr(String(s.remarks || ''), 120),
        };
      });

      cleanSubjects = matchedClass.subjectConfigs.map((cfg, idx) => {
        const byName = incomingParsed.find(
          (inc) => inc.name.trim().toLowerCase() === cfg.name.trim().toLowerCase()
        );
        const fallback = incomingParsed[idx];
        const source = byName ?? (fallback && !fallback.name ? fallback : undefined);
        const rawObt = source ? source.obtainedMarks : 0;
        const clampedObt = Math.round(clampNum(rawObt, 0, cfg.maxMarks) * 100) / 100;
        return {
          name: cfg.name,
          maxMarks: cfg.maxMarks,
          passMarks: cfg.passMarks,
          obtainedMarks: clampedObt,
          remarks: source ? source.remarks : '',
        };
      });
    } else {
      cleanSubjects = rawSubjects
        .slice(0, 25)
        .map((raw) => {
          const s = (raw ?? {}) as Record<string, unknown>;
          const maxMarks = clampNum(Number(s.maxMarks), 0, 1000);
          const rawPass = s.passMarks !== undefined && s.passMarks !== null ? Number(s.passMarks) : undefined;
          const passMarks =
            rawPass !== undefined && Number.isFinite(rawPass)
              ? clampNum(rawPass, 0, maxMarks)
              : undefined;
          return {
            name: sanitizeStr(String(s.name || ''), 80) || 'Subject',
            maxMarks,
            passMarks,
            obtainedMarks: clampNum(Number(s.obtainedMarks), 0, maxMarks > 0 ? maxMarks : 1000),
            remarks: sanitizeStr(String(s.remarks || ''), 120),
          };
        })
        .filter((s) => s.name.length > 0);
    }

    if (cleanSubjects.length === 0) {
      cleanSubjects.push({ name: 'English', maxMarks: 100, obtainedMarks: 0, remarks: '' });
    }

    const computed = computeResultTotals(cleanSubjects, settings.passPercentage);

    const record: ResultCardRecord = {
      id,
      ownerId: user.id,
      studentId: sanitizeStr(data.studentId, 128),
      studentName: sanitizeStr(data.studentName, 120),
      className: targetClass,
      section: sanitizeStr(data.section, 10).toUpperCase() || 'A',
      admissionNo: sanitizeStr(data.admissionNo, 40),
      rollNo: sanitizeStr(data.rollNo, 20) || '01',
      fatherName: sanitizeStr(data.fatherName, 120),
      motherName: sanitizeStr(data.motherName, 120),
      session: sanitizeStr(data.session, 30) || settings.defaultSession || '2026-27',
      examName: sanitizeStr(data.examName, 140) || settings.defaultExam || 'HALF YEARLY EXAMINATION',
      subjects: cleanSubjects,
      totalMax: computed.totalMax,
      totalObtained: computed.totalObtained,
      percentage: computed.percentage,
      grade: computed.grade,
      status: computed.status,
      heightFeet: sanitizeStr(data.heightFeet, 20),
      weightKg: sanitizeStr(data.weightKg, 20),
      uniform: sanitizeStr(data.uniform, 40),
      hair: sanitizeStr(data.hair, 40),
      nail: sanitizeStr(data.nail, 40),
      shoes: sanitizeStr(data.shoes, 40),
      attendance: sanitizeStr(data.attendance, 40),
      homeWork: sanitizeStr(data.homeWork, 40),
      handWriting: sanitizeStr(data.handWriting, 40),
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    if (!record.studentName) {
      res.status(400).json({ error: 'Student name is required.' });
      return;
    }

    const saved = await upsertResult(record);

    // Automatically re-rank Roll Nos by total marks for this class + exam + session
    const recalc = await recalculateRollNumbersByMarks({
      className: saved.className,
      examName: saved.examName,
      session: saved.session,
    });
    const finalResult: ResultCardRecord = {
      ...saved,
      rollNo: recalc.rollMap[saved.id] || saved.rollNo,
    };

    await appendActivityLog(
      user.name,
      existingId ? 'Updated Result Card' : 'Created Result Card',
      'Results',
      `${existingId ? 'Updated' : 'Created'} result for ${finalResult.studentName} (${finalResult.className} · Auto Roll ${finalResult.rollNo} · ${finalResult.grade} ${finalResult.status})`
    );
    res.json({ result: finalResult });
  } catch (err) {
    sendRouteError(res, 'POST /api/results', err);
  }
});

app.post('/api/results/recalculate-rolls', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const reqClass = req.body?.className ? normalizeClassName(String(req.body.className)) : undefined;
    const targetClass = user.role === 'super_admin' ? reqClass : user.assignedClass;

    const summary = await recalculateRollNumbersByMarks(
      targetClass ? { className: targetClass } : undefined
    );

    await appendActivityLog(
      user.name,
      'Recalculated Roll Numbers',
      'Results',
      `Updated Roll Nos by marks (${summary.updatedResults} results, ${summary.updatedStudents} students${targetClass ? ` in ${targetClass}` : ' across all classes'}).`
    );

    res.json({
      ok: true,
      updatedResults: summary.updatedResults,
      updatedStudents: summary.updatedStudents,
    });
  } catch (err) {
    sendRouteError(res, 'POST /api/results/recalculate-rolls', err);
  }
});

app.delete('/api/results/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = String(req.params.id);
    const target = await getResultById(id);
    if (!target) {
      res.status(404).json({ error: 'Result not found.' });
      return;
    }
    if (!isClassAllowedForUser(user, target.className)) {
      res.status(403).json({ error: 'Cannot delete a result from another class.' });
      return;
    }
    await deleteResultById(id);
    await recalculateRollNumbersByMarks({
      className: target.className,
      examName: target.examName,
      session: target.session,
    });
    await appendActivityLog(
      user.name,
      'Deleted Result Card',
      'Results',
      `Deleted result card of ${target.studentName}`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/results/:id', err);
  }
});

// ---------- CLASS STUDENT ATTENDANCE ----------

app.post('/api/attendance', requireAuth, requirePermission('mark_attendance'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const data = req.body ?? {};
    const isEdit = Boolean(data.isEdit);
    const date = sanitizeStr(String(data.date || todayIsoDate()), 10);
    const className = normalizeClassName(String(data.className || 'CLASS 1'));
    const section = sanitizeStr(String(data.section || 'A'), 10).toUpperCase() || 'A';

    const settings = await getSettings();
    const isSuper =
      user.role === 'super_admin' ||
      Boolean(user.isDirectorOrPrincipal) ||
      isSuperDesignation(user.designation);
    if (!isSuper) {
      const portalSettings = await getPortalSettings(settings);
      const windowCheck = evaluateAttendanceWindows(
        portalSettings.attendance?.attendanceWindows,
        settings.attendanceTimeEnabled,
        settings.attendanceStartTime,
        settings.attendanceEndTime
      );
      if (!windowCheck.open) {
        res.status(403).json({
          error: `Attendance is currently CLOSED. Allowed timings (IST): ${windowCheck.summaryText} (Current time: ${windowCheck.currentTime12h}).`,
        });
        return;
      }
    }

    const safeClass = className.replace(/[^a-zA-Z0-9]/g, '_');
    const safeSec = section.replace(/[^a-zA-Z0-9]/g, '_');
    const id = `att_${date}_${safeClass}_${safeSec}`;
    const prev = await getStudentAttendanceById(id);

    if (prev && !isEdit) {
      res.status(409).json({
        error: `Attendance for ${className} (${section}) on ${date} is already marked. Use the Edit option to modify.`,
      });
      return;
    }

    const rawEntries: unknown[] = Array.isArray(data.entries) ? data.entries : [];
    const cleanEntries = rawEntries.slice(0, 150).map((raw) => {
      const e = (raw ?? {}) as Record<string, unknown>;
      const st = e.status === 'Absent' || e.status === 'Late' ? e.status : 'Present';
      return {
        studentId: sanitizeStr(String(e.studentId || 'stu'), 128),
        studentName: sanitizeStr(String(e.studentName || 'Student'), 120),
        rollNo: sanitizeStr(String(e.rollNo || '01'), 20),
        status: st as 'Present' | 'Absent' | 'Late',
      };
    });

    const presentCount = cleanEntries.filter((e) => e.status === 'Present').length;
    const absentCount = cleanEntries.filter((e) => e.status === 'Absent').length;
    const lateCount = cleanEntries.filter((e) => e.status === 'Late').length;

    const record: AttendanceRecord = {
      id,
      ownerId: user.id,
      date,
      className,
      section,
      presentCount,
      absentCount,
      lateCount,
      totalCount: cleanEntries.length,
      entries: cleanEntries,
      markedBy: prev?.markedBy ?? user.name,
      editedAt: prev ? nowLabel() : undefined,
      createdAt: prev?.createdAt ?? nowLabel(),
      updatedAt: nowLabel(),
    };

    const saved = await upsertStudentAttendance(record);
    await appendActivityLog(
      user.name,
      prev ? 'Edited Attendance' : 'Saved Attendance',
      'Attendance',
      `${prev ? 'Edited' : 'Marked'} ${saved.className}-${saved.section} (${saved.date}): ${presentCount}/${cleanEntries.length} Present`
    );
    res.json({ record: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/attendance', err);
  }
});

app.delete('/api/attendance/:id', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await getStudentAttendanceById(id);
    if (!target) {
      res.status(404).json({ error: 'Attendance sheet not found.' });
      return;
    }
    await deleteStudentAttendanceById(id);
    await appendActivityLog(
      req.authUser!.name,
      'Deleted Attendance Sheet',
      'Attendance',
      `Deleted student attendance for ${target.className}-${target.section} (${target.date})`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/attendance/:id', err);
  }
});

// ---------- TEACHER & OFFICER FACE VERIFICATION ATTENDANCE ----------

async function resolveAttendanceTarget(targetId: string): Promise<{
  id: string;
  name: string;
  assignedClass: string;
  photoDataUrl: string;
  isOfficer: boolean;
} | null> {
  if (!targetId) return null;
  if (isOfficerId(targetId)) {
    const [staffAccounts, classAdmins, superAdmin] = await Promise.all([
      listStoredStaffAccounts().catch(() => []),
      listClassAdmins().catch(() => []),
      getSuperAdmin().catch(() => null),
    ]);
    let superPhoto = '';
    if (superAdmin?.id) {
      superPhoto = await getUserProfilePhoto(superAdmin.id).catch(() => '');
    }
    const officers = buildOfficerDirectoryEntries({
      staffAccounts,
      classAdmins,
      primarySuperAdmin: superAdmin
        ? {
            id: superAdmin.id,
            username: superAdmin.username,
            name: superAdmin.name,
            designation: 'Super Admin',
            photoDataUrl: superPhoto,
          }
        : null,
    });
    const officer = officers.find((o) => o.id === targetId);
    if (!officer) return null;
    return {
      id: officer.id,
      name: officer.name,
      assignedClass: officer.designation,
      photoDataUrl: officer.photoDataUrl,
      isOfficer: true,
    };
  }

  const teacher = await getTeacherById(targetId);
  if (!teacher) return null;
  return {
    id: teacher.id,
    name: teacher.name,
    assignedClass: teacher.assignedClass,
    photoDataUrl: teacher.photoDataUrl || '',
    isOfficer: false,
  };
}

function makeAttendanceRecordId(date: string, targetId: string): string {
  const safeTarget = targetId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `tatt_${date}_${safeTarget}`;
}

app.post('/api/verify-teacher-face', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const teacherId = sanitizeStr(String(req.body?.teacherId || ''), 128);
    const capturedImageBase64 = String(req.body?.capturedImageBase64 || '');
    const date = todayIsoDate();

    const settings = await getSettings();
    const isSuper =
      user.role === 'super_admin' ||
      Boolean(user.isDirectorOrPrincipal) ||
      isSuperDesignation(user.designation);
    if (!isSuper) {
      const portalSettings = await getPortalSettings(settings);
      const windowCheck = evaluateAttendanceWindows(
        portalSettings.attendance?.attendanceWindows,
        settings.attendanceTimeEnabled,
        settings.attendanceStartTime,
        settings.attendanceEndTime
      );
      if (!windowCheck.open) {
        res.status(403).json({
          error: `Attendance is currently CLOSED. Allowed timings (IST): ${windowCheck.summaryText} (Current time: ${windowCheck.currentTime12h}).`,
        });
        return;
      }
    }

    const teacher = await resolveAttendanceTarget(teacherId);
    if (!teacher) {
      res.status(404).json({
        error: isOfficerId(teacherId)
          ? 'Selected officer not found.'
          : 'Selected teacher not found.',
      });
      return;
    }
    if (!teacher.photoDataUrl) {
      res.status(400).json({
        error: teacher.isOfficer
          ? 'Super Admin has not uploaded a registered reference photo for this officer yet.'
          : 'Super Admin has not uploaded a registered reference photo for this teacher yet.',
      });
      return;
    }

    const existing = await getTeacherAttendanceByDateAndTeacher(date, teacher.id);
    if (existing) {
      res.status(409).json({
        error: `${teacher.name}'s attendance is already marked for today (${existing.markedAt}). Use the Edit option to update.`,
        record: existing,
      });
      return;
    }

    let refImg = parseImageDataUrl(teacher.photoDataUrl);
    if (!refImg && isImageKitUrl(teacher.photoDataUrl)) {
      refImg = await fetchImageKitInlineData(teacher.photoDataUrl);
    }
    if (!refImg && isTursoMediaUrl(teacher.photoDataUrl)) {
      const mediaId = teacher.photoDataUrl.slice('/api/media/'.length);
      const tursoImg = await getImageFromTurso(mediaId);
      if (tursoImg) {
        refImg = {
          mimeType: tursoImg.mimeType,
          data: tursoImg.dataBuffer.toString('base64'),
        };
      }
    }
    const liveImg = parseImageDataUrl(capturedImageBase64);
    if (!refImg || !liveImg || capturedImageBase64.length > 5_000_000) {
      res
        .status(400)
        .json({ error: 'Invalid camera capture image. Please recapture and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Secrets to enable face verification.',
      });
      return;
    }

    let parsed: { matched?: boolean; confidence?: number; reason?: string };
    try {
      const response = await generateContentResilient(ai, {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  'You are a strict school staff attendance face verification system. ' +
                  'Image 1 is the official reference portrait of the teacher uploaded by the Super Admin. ' +
                  'Image 2 is the live webcam photo captured right now for attendance. ' +
                  'Compare the facial features of the person in Image 1 and Image 2 carefully. ' +
                  'Return JSON with: matched (boolean, true ONLY if both images clearly show the same real human face, false if different person, no face, obscured face, or photo of a screen), ' +
                  'confidence (integer 0 to 100), and reason (short 1-sentence explanation).',
              },
              { inlineData: { mimeType: refImg.mimeType, data: refImg.data } },
              { inlineData: { mimeType: liveImg.mimeType, data: liveImg.data } },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matched: { type: Type.BOOLEAN },
              confidence: { type: Type.INTEGER },
              reason: { type: Type.STRING },
            },
            required: ['matched', 'confidence', 'reason'],
          },
        },
      });
      parsed = parseJsonObjectSafe(response.text || '{}') as {
        matched?: boolean;
        confidence?: number;
        reason?: string;
      };
    } catch (err) {
      console.error('Face verification error:', err);
      res.status(502).json({
        error: 'Face verification failed. Please ensure clear lighting and try again.',
      });
      return;
    }

    const matched = Boolean(parsed.matched);
    const confidence = clampNum(Number(parsed.confidence) || 0, 0, 100);
    const reason =
      sanitizeStr(parsed.reason || '', 200) ||
      (matched ? 'Face matched successfully.' : 'Face did not match.');

    if (!matched || confidence < 60) {
      res.json({ verified: false, confidence, reason });
      return;
    }

    const record: TeacherAttendanceRecord = {
      id: makeAttendanceRecordId(date, teacher.id),
      date,
      teacherId: teacher.id,
      teacherName: teacher.name,
      assignedClass: teacher.assignedClass,
      status: 'Present',
      verifiedByFace: true,
      confidence,
      markedAt: nowLabel(),
      markedBy: user.name,
    };
    await insertTeacherAttendanceRecord(record);
    await appendActivityLog(
      user.name,
      teacher.isOfficer ? 'Officer Face Attendance' : 'Teacher Face Attendance',
      'Attendance',
      `Verified ${teacher.name} via face scan (${confidence}% match) and marked Present.`
    );
    res.json({ verified: true, confidence, reason, record });
  } catch (err) {
    sendRouteError(res, 'POST /api/verify-teacher-face', err);
  }
});

app.put('/api/teacher-attendance/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = String(req.params.id);
    const existing = await getTeacherAttendanceById(id);
    if (!existing) {
      res.status(404).json({ error: 'Teacher attendance record not found.' });
      return;
    }
    const statusRaw = String(req.body?.status || 'Present');
    const status: 'Present' | 'Absent' | 'Late' =
      statusRaw === 'Absent' || statusRaw === 'Late' ? statusRaw : 'Present';

    const updated = await updateTeacherAttendanceStatus(id, status, nowLabel());
    if (!updated) {
      res.status(404).json({ error: 'Teacher attendance record not found.' });
      return;
    }
    await appendActivityLog(
      user.name,
      'Edited Teacher Attendance',
      'Attendance',
      `Updated ${updated.teacherName} (${updated.date}) to ${status}.`
    );
    res.json({ record: updated });
  } catch (err) {
    sendRouteError(res, 'PUT /api/teacher-attendance/:id', err);
  }
});

app.post('/api/teacher-attendance', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const teacherId = sanitizeStr(String(req.body?.teacherId || ''), 128);
    const date = sanitizeStr(String(req.body?.date || todayIsoDate()), 10);
    const statusRaw = String(req.body?.status || 'Present');
    const status: 'Present' | 'Absent' | 'Late' =
      statusRaw === 'Absent' || statusRaw === 'Late' ? statusRaw : 'Present';

    const isSuper =
      user.role === 'super_admin' ||
      Boolean(user.isDirectorOrPrincipal) ||
      isSuperDesignation(user.designation);
    if (!isSuper) {
      const settings = await getSettings();
      const portalSettings = await getPortalSettings(settings);
      const windowCheck = evaluateAttendanceWindows(
        portalSettings.attendance?.attendanceWindows,
        settings.attendanceTimeEnabled,
        settings.attendanceStartTime,
        settings.attendanceEndTime
      );
      if (!windowCheck.open) {
        res.status(403).json({
          error: `Attendance is currently CLOSED. Allowed timings (IST): ${windowCheck.summaryText} (Current time: ${windowCheck.currentTime12h}).`,
        });
        return;
      }
    }

    const teacher = await resolveAttendanceTarget(teacherId);
    if (!teacher) {
      res.status(404).json({
        error: isOfficerId(teacherId) ? 'Officer not found.' : 'Teacher not found.',
      });
      return;
    }

    const id = makeAttendanceRecordId(date, teacher.id);
    const existing =
      (await getTeacherAttendanceById(id)) ||
      (await getTeacherAttendanceByDateAndTeacher(date, teacher.id));
    const record: TeacherAttendanceRecord = {
      id: existing?.id || id,
      date,
      teacherId: teacher.id,
      teacherName: teacher.name,
      assignedClass: teacher.assignedClass,
      status,
      verifiedByFace: existing?.verifiedByFace ?? false,
      confidence: existing?.confidence,
      markedAt: existing?.markedAt ?? nowLabel(),
      markedBy: existing?.markedBy ?? user.name,
      editedAt: existing ? nowLabel() : undefined,
    };

    const saved = await upsertTeacherAttendanceRecord(record);
    await appendActivityLog(
      user.name,
      teacher.isOfficer
        ? existing
          ? 'Updated Officer Attendance'
          : 'Marked Officer Attendance'
        : existing
          ? 'Updated Teacher Attendance'
          : 'Marked Teacher Attendance',
      'Attendance',
      `Marked ${teacher.name} as ${status} for ${date}.`
    );
    res.json({ record: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/teacher-attendance', err);
  }
});

app.delete(
  '/api/teacher-attendance/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await getTeacherAttendanceById(id);
      if (!existing) {
        res.status(404).json({ error: 'Teacher attendance record not found.' });
        return;
      }
      await deleteTeacherAttendanceById(id);
      await appendActivityLog(
        req.authUser!.name,
        'Deleted Teacher Attendance',
        'Attendance',
        `Deleted teacher attendance record for ${existing.teacherName} (${existing.date}).`
      );
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/teacher-attendance/:id', err);
    }
  }
);

// ---------- PDF / IMAGE STUDENT EXTRACTION ----------

app.post('/api/extract-students', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rawMime = String(req.body?.mimeType || '').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Data = String(req.body?.base64Data || '');
    const fileName = sanitizeStr(String(req.body?.fileName || ''), 120);
    const allowedMimes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/csv',
      'text/plain',
    ];

    if (!allowedMimes.includes(mimeType) || !base64Data || base64Data.length > 13_500_000) {
      res.status(400).json({
        error: 'Please upload a valid Excel, CSV, PDF, PNG, JPG, or WebP file under 10MB.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Secrets to extract students from PDF/Images.',
      });
      return;
    }

    const isTextDoc = mimeType === 'text/csv' || mimeType === 'text/plain';
    const textBody = isTextDoc
      ? Buffer.from(base64Data, 'base64').toString('utf8').slice(0, 120_000)
      : '';

    const promptText =
      `Extract ALL student records from this school document (file name: "${fileName || 'uploaded_file'}"). ` +
      'The document may be a table, admission register, attendance list, scanned sheet, multi-class spreadsheet, or handwritten list, and headers may be in English or Hindi. ' +
      'The document may contain students from multiple different classes mixed together, separated by sheet names, or grouped under class headings. ' +
      'Automatically detect the class name for every student (e.g. NURSERY, CLASS L.K.G, CLASS U.K.G, CLASS 1, CLASS 2, ..., CLASS 10) ' +
      'and fill all available fields: name, className, section (default A), rollNo, admissionNo, fatherName, motherName, phone, gender (Male/Female/Other). ' +
      'Do NOT skip any student row. Return ONLY a clean JSON array of student objects.';

    const parts = isTextDoc
      ? [{ text: `${promptText}\n\nDOCUMENT CONTENT:\n${textBody}` }]
      : [{ text: promptText }, { inlineData: { mimeType, data: base64Data } }];

    const response = await generateContentResilient(ai, {
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              className: { type: Type.STRING },
              section: { type: Type.STRING },
              rollNo: { type: Type.STRING },
              admissionNo: { type: Type.STRING },
              fatherName: { type: Type.STRING },
              motherName: { type: Type.STRING },
              phone: { type: Type.STRING },
              gender: { type: Type.STRING },
            },
            required: ['name', 'className'],
          },
        },
      },
    });

    const rawText = String(response.text || '[]')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const rawParsed = JSON.parse(rawText || '[]') as unknown;
    const list: Array<Record<string, unknown>> = Array.isArray(rawParsed)
      ? (rawParsed as Array<Record<string, unknown>>)
      : rawParsed &&
          typeof rawParsed === 'object' &&
          Array.isArray((rawParsed as { students?: unknown }).students)
        ? ((rawParsed as { students: Array<Record<string, unknown>> }).students)
        : [];

    const normalized = list
      .filter((r) => String(r?.name || '').trim().length > 0)
      .map((r, idx) => ({
        name: sanitizeStr(String(r.name || ''), 120),
        className: normalizeClassName(String(r.className || 'CLASS 1')),
        section: sanitizeStr(String(r.section || 'A'), 10).toUpperCase() || 'A',
        rollNo: sanitizeStr(String(r.rollNo || String(idx + 1).padStart(2, '0')), 20),
        admissionNo: sanitizeStr(String(r.admissionNo || ''), 40),
        fatherName: sanitizeStr(String(r.fatherName || ''), 120),
        motherName: sanitizeStr(String(r.motherName || ''), 120),
        phone: sanitizeStr(String(r.phone || ''), 25),
        gender: String(r.gender || '').toLowerCase().startsWith('f')
          ? ('Female' as const)
          : String(r.gender || '').toLowerCase().startsWith('o')
            ? ('Other' as const)
            : ('Male' as const),
      }));

    res.json({ students: normalized });
  } catch (err) {
    console.error('Student extraction error:', err);
    res.status(502).json({ error: 'Could not extract student details from the uploaded file.' });
  }
});

// ---------- PDF / IMAGE / FILE MARKS EXTRACTION ----------

app.post('/api/extract-marks', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rawMime = String(req.body?.mimeType || '').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Data = String(req.body?.base64Data || '');
    const fileName = sanitizeStr(String(req.body?.fileName || ''), 120);
    const studentName = sanitizeStr(String(req.body?.studentName || ''), 120);
    const rollNo = sanitizeStr(String(req.body?.rollNo || ''), 25);
    const rawSubjects = Array.isArray(req.body?.targetSubjects)
      ? (req.body.targetSubjects as unknown[])
          .map((s) => sanitizeStr(String(s || ''), 80))
          .filter(Boolean)
          .slice(0, 30)
      : [];

    const allowedMimes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/csv',
      'text/plain',
    ];

    if (!allowedMimes.includes(mimeType) || !base64Data || base64Data.length > 13_500_000) {
      res.status(400).json({
        error: 'Please upload a valid Excel, CSV, PDF, PNG, JPG, or WebP file under 10MB.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Use Excel/CSV upload or configure GEMINI_API_KEY in Secrets for PDF/Image marksheets.',
      });
      return;
    }

    const isTextDoc = mimeType === 'text/csv' || mimeType === 'text/plain';
    const textBody = isTextDoc
      ? Buffer.from(base64Data, 'base64').toString('utf8').slice(0, 120_000)
      : '';

    const subjectHint =
      rawSubjects.length > 0
        ? `Target subjects on this report card are: ${rawSubjects.join(', ')}. Map synonyms/abbreviations (e.g. Eng->English, Hin->Hindi, Math->Maths, Skt->Sanskrit, Sci->Science, S.St/Social->Social Science, Comp->Computer, GK->G.K, EVS->E.V.S, Drawing->Art, PT/PE->P.T) to the closest target subject name when matching. `
        : '';

    const studentHint =
      studentName || rollNo
        ? `If this document contains multiple students (like a class marks register), extract ONLY the marks for student "${studentName || 'Unknown'}" (Roll No: "${rollNo || 'Unknown'}"). If it is a single-student marksheet, extract all subjects shown. `
        : 'If this document contains a single student marksheet, extract all subject marks shown. If it has multiple students, extract the first student row. ';

    const promptText =
      `Extract subject-wise marks from this school marksheet/register (file: "${fileName || 'marks_file'}"). ` +
      subjectHint +
      studentHint +
      'ONLY include subjects that have an explicit numeric obtained mark in the document. ' +
      'Do NOT guess or invent marks for missing, blank, or absent subjects — simply omit them. ' +
      'Include maxMarks ONLY if explicitly stated in the document (otherwise set maxMarks to 0). ' +
      'Return clean JSON with marks array.';

    const parts = isTextDoc
      ? [{ text: `${promptText}\n\nDOCUMENT CONTENT:\n${textBody}` }]
      : [{ text: promptText }, { inlineData: { mimeType, data: base64Data } }];

    const response = await generateContentResilient(ai, {
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchedStudentName: { type: Type.STRING },
            marks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  subject: { type: Type.STRING },
                  obtainedMarks: { type: Type.NUMBER },
                  maxMarks: { type: Type.NUMBER },
                },
                required: ['subject', 'obtainedMarks'],
              },
            },
          },
          required: ['marks'],
        },
      },
    });

    const rawText = String(response.text || '{}')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(rawText || '{}') as {
      matchedStudentName?: unknown;
      marks?: Array<Record<string, unknown>>;
    };

    const rawList = Array.isArray(parsed?.marks) ? parsed.marks : [];
    const normalized = rawList
      .filter((item) => {
        const name = sanitizeStr(String(item?.subject || ''), 80);
        const obt = Number(item?.obtainedMarks);
        return name.length > 0 && Number.isFinite(obt) && obt >= 0;
      })
      .map((item) => {
        const maxNum = Number(item?.maxMarks);
        const obtNum = clampNum(Number(item.obtainedMarks), 0, 1000);
        return {
          subject: sanitizeStr(String(item.subject || ''), 80),
          obtainedMarks: Math.round(obtNum * 100) / 100,
          maxMarks:
            Number.isFinite(maxNum) && maxNum > 0 && maxNum <= 1000
              ? Math.round(maxNum * 100) / 100
              : undefined,
        };
      });

    res.json({
      matchedStudentName: sanitizeStr(String(parsed?.matchedStudentName || ''), 120),
      marks: normalized,
    });
  } catch (err) {
    console.error('Marks extraction error:', err);
    res.status(502).json({ error: 'Could not extract marks from the uploaded file.' });
  }
});

// ---------- SUPER ADMIN RESULT PDF UPLOAD & AUTO-SAVE ARCHIVE ----------

const SAFE_PDF_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

app.get('/api/uploaded-pdfs', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const records = await listUploadedPdfRecords();
    res.json({ records });
  } catch (err) {
    sendRouteError(res, 'GET /api/uploaded-pdfs', err);
  }
});

app.get('/api/uploaded-pdfs/:id/file', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!SAFE_PDF_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid PDF record ID.' });
      return;
    }
    const found = await getUploadedPdfFile(id);
    if (!found) {
      res.status(404).json({ error: 'Uploaded PDF file not found.' });
      return;
    }
    const safeDownloadName = found.record.fileName.replace(/[^a-zA-Z0-9._ -]/g, '_');
    const safeMime = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(
      found.record.mimeType
    )
      ? found.record.mimeType
      : 'application/pdf';

    res.setHeader('Content-Type', safeMime);
    res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(found.buffer);
  } catch (err) {
    sendRouteError(res, 'GET /api/uploaded-pdfs/:id/file', err);
  }
});

app.post(
  '/api/uploaded-pdfs/process',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthedRequest, res) => {
    const fileName =
      sanitizeStr(String(req.body?.fileName || 'report_card.pdf'), 140) || 'report_card.pdf';
    try {
      const rawMime = String(req.body?.mimeType || '').toLowerCase();
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const base64Data = String(req.body?.base64Data || '').trim();

      const allowedMimes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
      if (!allowedMimes.includes(mimeType) || !base64Data || base64Data.length > 13_500_000) {
        res.status(400).json({
          error: 'Please upload a valid Report Card PDF or image (PNG/JPG/WebP) under 10MB.',
        });
        return;
      }

      const currentSettings = await getSettings();
      const currentPortalSettings = await getPortalSettings(currentSettings);
      if ((currentPortalSettings.examination?.resultCreationEnabled ?? true) === false) {
        res.status(403).json({
          error:
            'Create Result abhi OFF hai. Result PDF upload se naya result banane ke liye Super Admin ko ise ON karna hoga.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Secrets to auto-extract Report Card PDFs.',
        });
        return;
      }

      const promptText =
        `You are extracting a complete official school Report Card / Progress Report (file: "${fileName}") for Swami Vivekanand Gurukulam Residential School. ` +
        'Extract EVERY available field accurately as structured JSON. If any field on the card is blank or missing, return an empty string "" (or 0 for blank marks) rather than skipping the rest of the card:\n' +
        '1. Student Details: studentName, className (e.g. "CLASS 1", "NURSERY", "CLASS L.K.G", "CLASS U.K.G", "CLASS 10"...), section (e.g. "A"), rollNo, admissionNo, fatherName, motherName, phone (if printed), session (e.g. "2026-27"), gender ("Male", "Female", or "Other" if inferable else "Male").\n' +
        '2. Exam Name: examName from the report card heading (e.g. "SECOND TERMINAL EXAMINATION", "HALF YEARLY EXAMINATION", "FINAL YEAR EXAMINATION", without the trailing session year).\n' +
        '3. Subject Marks Table: For EVERY named subject row in the marks table (even if obtainedMarks is blank/0 on a partial card), extract name (exact subject name such as English, Hindi, Maths, Sanskrit, Science, Social Science, Computer, G.K, E.V.S, Art, P.T), maxMarks (number, e.g. 100 or 50), obtainedMarks (number, 0 if blank), and remarks (string, empty if blank). Do NOT include empty numbered rows or the Total Marks row.\n' +
        '4. Student Physical Details, Cleanliness & Discipline: heightFeet (e.g. 5\'3"), weightKg (e.g. 46), uniform, hair, nail, shoes, attendance, homeWork, handWriting.\n' +
        'Return ONLY clean JSON matching the schema.';

      let response;
      try {
        response = await generateContentResilient(ai, {
          contents: [
            {
              role: 'user',
              parts: [{ text: promptText }, { inlineData: { mimeType, data: base64Data } }],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                studentName: { type: Type.STRING },
                className: { type: Type.STRING },
                section: { type: Type.STRING },
                rollNo: { type: Type.STRING },
                admissionNo: { type: Type.STRING },
                fatherName: { type: Type.STRING },
                motherName: { type: Type.STRING },
                phone: { type: Type.STRING },
                session: { type: Type.STRING },
                examName: { type: Type.STRING },
                gender: { type: Type.STRING },
                subjects: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      maxMarks: { type: Type.NUMBER },
                      obtainedMarks: { type: Type.NUMBER },
                      remarks: { type: Type.STRING },
                    },
                    required: ['name', 'maxMarks', 'obtainedMarks'],
                  },
                },
                heightFeet: { type: Type.STRING },
                weightKg: { type: Type.STRING },
                uniform: { type: Type.STRING },
                hair: { type: Type.STRING },
                nail: { type: Type.STRING },
                shoes: { type: Type.STRING },
                attendance: { type: Type.STRING },
                homeWork: { type: Type.STRING },
                handWriting: { type: Type.STRING },
              },
              required: ['studentName', 'subjects'],
            },
          },
        });
      } catch (aiErr) {
        const authErr = isAuthOrQuotaGeminiError(aiErr);
        if (authErr) {
          res.status(authErr.status).json({ error: authErr.message });
          return;
        }
        throw aiErr;
      }

      const parsed = parseJsonObjectSafe(String(response.text || '{}'));

      const settings = await getSettings();
      const studentName = sanitizeStr(String(parsed.studentName || ''), 120);
      if (!studentName) {
        res.status(422).json({
          error: `Could not detect Student Name in "${fileName}". Please upload a clear Report Card PDF.`,
        });
        return;
      }

      const rawClassStr = sanitizeStr(String(parsed.className || ''), 50);
      const extractedClassName = rawClassStr ? normalizeClassName(rawClassStr) : '';
      const extractedSection = sanitizeStr(String(parsed.section || ''), 10)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 4);
      const extractedRollNo = sanitizeStr(String(parsed.rollNo || ''), 20);
      const extractedAdmissionNo = sanitizeStr(String(parsed.admissionNo || ''), 40);
      const extractedFatherName = sanitizeStr(String(parsed.fatherName || ''), 120);
      const extractedMotherName = sanitizeStr(String(parsed.motherName || ''), 120);
      const extractedPhone = sanitizeStr(String(parsed.phone || ''), 25);
      const extractedSession = sanitizeStr(String(parsed.session || ''), 30);
      const rawExam = sanitizeStr(String(parsed.examName || ''), 140)
        .replace(/^FOR\s+/i, '')
        .replace(/\s+20\d{2}\s*[-–]\s*\d{2,4}$/i, '')
        .trim();
      const examName =
        (rawExam ? rawExam.toUpperCase() : '') ||
        settings.defaultExam ||
        'HALF YEARLY EXAMINATION';

      const genderRaw = String(parsed.gender || '').toLowerCase();
      const extractedGender: 'Male' | 'Female' | 'Other' = genderRaw.startsWith('f')
        ? 'Female'
        : genderRaw.startsWith('o')
          ? 'Other'
          : 'Male';

      const rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
      const extractedSubjects: SubjectMark[] = rawSubjects
        .slice(0, 25)
        .map((item) => {
          const s = (item ?? {}) as Record<string, unknown>;
          const subName = sanitizeStr(String(s.name || ''), 80);
          const rawMax = parseNumericField(s.maxMarks);
          const rawObt = parseNumericField(s.obtainedMarks);
          const maxNum = clampNum(rawMax > 0 ? rawMax : rawObt > 0 ? 100 : 100, 0, 1000);
          const obtNum = clampNum(rawObt, 0, maxNum > 0 ? maxNum : 1000);
          const rawRemark = sanitizeStr(String(s.remarks || ''), 120);
          const cleanedRemark = /^(pass|fail)$/i.test(rawRemark) ? '' : rawRemark;
          return {
            name: subName,
            maxMarks: Math.round(maxNum * 100) / 100,
            obtainedMarks: Math.round(obtNum * 100) / 100,
            remarks: cleanedRemark,
          };
        })
        .filter(
          (s) =>
            s.name.length > 0 &&
            !/^(total|grand total|percentage|result|s\.?\s*no\.?|subject)$/i.test(s.name)
        );

      const ts = nowLabel();
      const user = req.authUser!;

      // Clean physical measurement & co-scholastic labels
      const cleanHeightFeet = sanitizeStr(String(parsed.heightFeet || ''), 20)
        .replace(/\s*(feet|ft\.?)$/i, '')
        .trim();
      const cleanWeightKg = sanitizeStr(String(parsed.weightKg || ''), 20)
        .replace(/\s*(kgs?|kilograms?)\.?$/i, '')
        .trim();
      const extractedUniform = sanitizeStr(String(parsed.uniform || ''), 40);
      const extractedHair = sanitizeStr(String(parsed.hair || ''), 40);
      const extractedNail = sanitizeStr(String(parsed.nail || ''), 40);
      const extractedShoes = sanitizeStr(String(parsed.shoes || ''), 40);
      const extractedAttendance = sanitizeStr(String(parsed.attendance || ''), 40);
      const extractedHomeWork = sanitizeStr(String(parsed.homeWork || ''), 40);
      const extractedHandWriting = sanitizeStr(String(parsed.handWriting || ''), 40);

      // Load existing records so we can SMART-MERGE (fill all missing fields without wiping existing ones)
      const [existingClasses, existingExams, existingStudents, existingResults] = await Promise.all([
        listClasses(),
        listExams(),
        listStudents(),
        listResults(),
      ]);

      const normAdm = extractedAdmissionNo.trim().toLowerCase();
      const normName = studentName.trim().toLowerCase().replace(/\s+/g, ' ');
      const normFather = extractedFatherName.trim().toLowerCase().replace(/\s+/g, ' ');
      const targetClassHint = extractedClassName || 'CLASS 1';

      // Match existing Student (by Admission No., or by same Class + same Full Name + compatible Father Name)
      const matchedStudent = existingStudents.find((s) => {
        if (normAdm && s.admissionNo.trim().toLowerCase() === normAdm) return true;
        if (extractedClassName && normalizeClassName(s.className) !== extractedClassName) return false;
        const sName = s.name.trim().toLowerCase().replace(/\s+/g, ' ');
        if (sName !== normName) return false;
        const sFather = s.fatherName.trim().toLowerCase().replace(/\s+/g, ' ');
        if (normFather && sFather && normFather !== sFather) return false;
        return true;
      });

      const finalClassName = extractedClassName || matchedStudent?.className || targetClassHint;
      const finalSection = extractedSection || matchedStudent?.section || 'A';
      const finalRollNo = extractedRollNo || matchedStudent?.rollNo || '01';
      const finalSession =
        extractedSession || matchedStudent?.session || settings.defaultSession || '2026-27';

      // 0. Ensure Class and Examination exist in DB
      const hasClass = existingClasses.some((c) => normalizeClassName(c.name) === finalClassName);
      if (!hasClass) {
        const classNumMatch = finalClassName.match(/\d+/);
        const classOrder = classNumMatch
          ? Number(classNumMatch[0]) + 2
          : existingClasses.length;
        const createdClass: SchoolClass = {
          id: makeSafeId('cls'),
          ownerId: user.id,
          name: finalClassName,
          order: classOrder,
          sections: [finalSection],
          defaultSubjects:
            extractedSubjects.length > 0
              ? extractedSubjects.map((s) => s.name)
              : [...DEFAULT_SUBJECT_NAMES],
          classTeacher: '',
          createdAt: ts,
          updatedAt: ts,
        };
        await upsertClass(createdClass);
        existingClasses.push(createdClass);
      }

      const hasExam = existingExams.some(
        (ex) =>
          ex.name.trim().toUpperCase() === examName.trim().toUpperCase() &&
          ex.session.trim().toLowerCase() === finalSession.trim().toLowerCase()
      );
      if (!hasExam) {
        await upsertExam({
          id: makeSafeId('exm'),
          ownerId: user.id,
          name: examName,
          session: finalSession,
          examDate: todayIsoDate(),
          classesScope: 'All Classes',
          status: 'Completed',
          createdAt: ts,
          updatedAt: ts,
        });
      }

      // 1. Smart-merge Student record: fill everything from card, keep existing values if card is blank
      const studentAction: 'created' | 'updated' = matchedStudent ? 'updated' : 'created';
      const studentRecord: StudentRecord = {
        id: matchedStudent?.id || makeSafeId('stu'),
        ownerId: matchedStudent?.ownerId || user.id,
        name: studentName || matchedStudent?.name || '',
        className: finalClassName,
        section: finalSection,
        rollNo: finalRollNo,
        admissionNo: extractedAdmissionNo || matchedStudent?.admissionNo || '',
        fatherName: extractedFatherName || matchedStudent?.fatherName || '',
        motherName: extractedMotherName || matchedStudent?.motherName || '',
        phone: extractedPhone || matchedStudent?.phone || '',
        gender: matchedStudent?.gender || extractedGender,
        session: finalSession,
        status: 'Active',
        createdAt: matchedStudent?.createdAt ?? ts,
        updatedAt: ts,
      };
      const savedStudent = await upsertStudent(studentRecord);

      // 2. Smart-merge Result Card: fill missing marks/fields from card without erasing already-filled data
      const matchedResult = existingResults.find((r) => {
        const sameExam = r.examName.trim().toUpperCase() === examName.trim().toUpperCase();
        const sameSession = r.session.trim().toLowerCase() === finalSession.trim().toLowerCase();
        if (!sameExam || !sameSession) return false;
        if (r.studentId && r.studentId === savedStudent.id) return true;
        if (normalizeClassName(r.className) !== finalClassName) return false;
        const rName = r.studentName.trim().toLowerCase().replace(/\s+/g, ' ');
        const rFather = r.fatherName.trim().toLowerCase().replace(/\s+/g, ' ');
        if (normAdm && r.admissionNo.trim().toLowerCase() === normAdm) return true;
        if (rName === normName && (!normFather || !rFather || normFather === rFather)) {
          return true;
        }
        return false;
      });

      const classSubjectMeta = getClassSubjectConfigs(
        finalClassName,
        existingClasses,
        settings.passPercentage
      );
      const pdfSubByKey = new Map<string, SubjectMark>();
      for (const s of extractedSubjects) {
        const k = canonicalSubjectKey(s.name);
        if (k && !pdfSubByKey.has(k)) pdfSubByKey.set(k, s);
      }
      const existingSubByKey = new Map<string, SubjectMark>();
      for (const s of matchedResult?.subjects ?? []) {
        const k = canonicalSubjectKey(s.name);
        if (k && !existingSubByKey.has(k)) existingSubByKey.set(k, s);
      }

      let mergedSubjects: SubjectMark[];
      if (classSubjectMeta.isFixed) {
        // Respect Super Admin fixed class subjects & max/pass marks while merging PDF + existing marks
        mergedSubjects = classSubjectMeta.configs.map((cfg) => {
          const k = canonicalSubjectKey(cfg.name);
          const fromPdf = pdfSubByKey.get(k);
          const fromPrev = existingSubByKey.get(k);
          const rawObt =
            fromPdf && fromPdf.obtainedMarks > 0
              ? fromPdf.obtainedMarks
              : fromPrev && fromPrev.obtainedMarks > 0
                ? fromPrev.obtainedMarks
                : fromPdf?.obtainedMarks ?? fromPrev?.obtainedMarks ?? 0;
          const clampedObt = cfg.maxMarks > 0 ? Math.min(cfg.maxMarks, Math.max(0, rawObt)) : rawObt;
          return {
            name: cfg.name,
            maxMarks: cfg.maxMarks,
            passMarks: cfg.passMarks,
            obtainedMarks: Math.round(clampedObt * 100) / 100,
            remarks: fromPdf?.remarks || fromPrev?.remarks || '',
          };
        });
      } else if (matchedResult && matchedResult.subjects.length > 0) {
        // Smart merge into existing result subjects + append any new subjects from PDF
        const usedPdfKeys = new Set<string>();
        const updatedExisting = matchedResult.subjects.map((prevSub) => {
          const k = canonicalSubjectKey(prevSub.name);
          const fromPdf = pdfSubByKey.get(k);
          if (!fromPdf) return { ...prevSub };
          usedPdfKeys.add(k);
          const nextMax = prevSub.maxMarks > 0 ? prevSub.maxMarks : fromPdf.maxMarks || 100;
          const nextObt =
            fromPdf.obtainedMarks > 0
              ? Math.min(nextMax, fromPdf.obtainedMarks)
              : prevSub.obtainedMarks;
          return {
            ...prevSub,
            maxMarks: nextMax,
            obtainedMarks: Math.round(nextObt * 100) / 100,
            remarks: fromPdf.remarks || prevSub.remarks || '',
          };
        });
        const newFromPdf = extractedSubjects.filter(
          (s) => !usedPdfKeys.has(canonicalSubjectKey(s.name))
        );
        mergedSubjects = [...updatedExisting, ...newFromPdf].slice(0, 25);
      } else if (extractedSubjects.length > 0) {
        mergedSubjects = extractedSubjects;
      } else {
        // Fallback for a blank/detail-only report card PDF so it still saves cleanly
        mergedSubjects = classSubjectMeta.configs.map((cfg) => ({
          name: cfg.name,
          maxMarks: cfg.maxMarks,
          passMarks: cfg.passMarks,
          obtainedMarks: 0,
          remarks: '',
        }));
      }

      const computed = computeResultTotals(mergedSubjects, settings.passPercentage);
      const resultAction: 'created' | 'updated' = matchedResult ? 'updated' : 'created';
      const resultRecord: ResultCardRecord = {
        id: matchedResult?.id || makeSafeId('res'),
        ownerId: matchedResult?.ownerId || user.id,
        studentId: savedStudent.id,
        studentName: savedStudent.name,
        className: savedStudent.className,
        section: savedStudent.section,
        admissionNo: savedStudent.admissionNo,
        rollNo: savedStudent.rollNo,
        fatherName: savedStudent.fatherName,
        motherName: savedStudent.motherName,
        session: finalSession,
        examName,
        subjects: mergedSubjects,
        totalMax: computed.totalMax,
        totalObtained: computed.totalObtained,
        percentage: computed.percentage,
        grade: computed.grade,
        status: computed.status,
        heightFeet: cleanHeightFeet || matchedResult?.heightFeet || '',
        weightKg: cleanWeightKg || matchedResult?.weightKg || '',
        uniform: extractedUniform || matchedResult?.uniform || '',
        hair: extractedHair || matchedResult?.hair || '',
        nail: extractedNail || matchedResult?.nail || '',
        shoes: extractedShoes || matchedResult?.shoes || '',
        attendance: extractedAttendance || matchedResult?.attendance || '',
        homeWork: extractedHomeWork || matchedResult?.homeWork || '',
        handWriting: extractedHandWriting || matchedResult?.handWriting || '',
        createdAt: matchedResult?.createdAt ?? ts,
        updatedAt: ts,
      };
      const savedResult = await upsertResult(resultRecord);

      // Auto-recalculate class Roll Nos by total marks
      const rollRecalc = await recalculateRollNumbersByMarks({
        className: savedResult.className,
        examName: savedResult.examName,
        session: savedResult.session,
      });
      const rankedRollNo = rollRecalc.rollMap[savedResult.id] || savedResult.rollNo;
      const finalSavedResult: ResultCardRecord = { ...savedResult, rollNo: rankedRollNo };
      const finalSavedStudent: StudentRecord = { ...savedStudent, rollNo: rankedRollNo };

      // 3. Persist the original uploaded PDF & metadata in Supabase Storage
      const fileBuffer = Buffer.from(base64Data, 'base64');
      const pdfRecord: UploadedResultPdfRecord = {
        id: makeSafeId('pdf'),
        fileName,
        mimeType,
        fileSize: fileBuffer.length,
        uploadedAt: ts,
        uploadedBy: user.name,
        studentId: finalSavedStudent.id,
        studentName: finalSavedStudent.name,
        className: finalSavedStudent.className,
        section: finalSavedStudent.section,
        rollNo: rankedRollNo,
        admissionNo: finalSavedStudent.admissionNo,
        fatherName: finalSavedStudent.fatherName,
        motherName: finalSavedStudent.motherName,
        examName: finalSavedResult.examName,
        session: finalSavedResult.session,
        resultId: finalSavedResult.id,
        totalObtained: finalSavedResult.totalObtained,
        totalMax: finalSavedResult.totalMax,
        percentage: finalSavedResult.percentage,
        grade: finalSavedResult.grade,
        status: finalSavedResult.status,
        subjectsCount: mergedSubjects.length,
      };
      await saveUploadedPdfRecord(pdfRecord, fileBuffer);

      await appendActivityLog(
        user.name,
        'Uploaded Result PDF',
        'Upload',
        `Auto-imported ${finalSavedStudent.name} (${finalSavedStudent.className}, Auto Roll ${rankedRollNo}) — ${finalSavedResult.totalObtained}/${finalSavedResult.totalMax} (${finalSavedResult.percentage}% · ${finalSavedResult.grade}) from ${fileName}.`
      );

      res.json({
        record: pdfRecord,
        student: finalSavedStudent,
        result: finalSavedResult,
        studentAction,
        resultAction,
      });
    } catch (err) {
      if (err instanceof SupabaseConfigError) {
        res.status(503).json({ error: err.message });
        return;
      }
      const authErr = isAuthOrQuotaGeminiError(err);
      if (authErr) {
        res.status(authErr.status).json({ error: authErr.message });
        return;
      }
      console.error('Result PDF process error:', err);
      const errDetail = err instanceof Error ? err.message : '';
      res.status(502).json({
        error:
          errDetail && /storage|bucket|supabase/i.test(errDetail)
            ? `Extracted "${fileName}", but Supabase storage failed: ${errDetail}`
            : `Could not process "${fileName}". Please try again in a moment.`,
      });
    }
  }
);

app.delete(
  '/api/uploaded-pdfs/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      if (!SAFE_PDF_ID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid PDF record ID.' });
        return;
      }
      const deleted = await deleteUploadedPdfRecord(id);
      if (deleted) {
        await appendActivityLog(
          req.authUser!.name,
          'Deleted Uploaded PDF',
          'Upload',
          `Removed stored PDF ${deleted.fileName} (${deleted.studentName}).`
        );
      }
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/uploaded-pdfs/:id', err);
    }
  }
);

// ---------- SAMPLE SEED / RESET ----------

app.post('/api/admin/seed-sample', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const settings = await getSettings();
    const sampleClasses: SchoolClass[] = [
      { name: 'NURSERY', order: 0 },
      { name: 'CLASS L.K.G', order: 1 },
      { name: 'CLASS U.K.G', order: 2 },
      { name: 'CLASS 1', order: 3 },
      { name: 'CLASS 3', order: 5 },
      { name: 'CLASS 5', order: 7 },
    ].map((cls) => ({
      id: makeSafeId('cls'),
      ownerId: req.authUser!.id,
      name: cls.name,
      order: cls.order,
      sections: ['A', 'B'],
      defaultSubjects: DEFAULT_SUBJECT_NAMES.slice(0, 8),
      classTeacher: '',
      createdAt: nowLabel(),
      updatedAt: nowLabel(),
    }));

    const sampleDefs = [
      {
        rollNo: '01',
        name: 'TAIBA PARWEEN',
        className: 'CLASS 1',
        section: 'A',
        fatherName: 'Md. Shamim Ansari',
        motherName: 'Rukhsar Khatoon',
        marks: [98, 99, 100, 98, 99, 98, 99, 99],
      },
      {
        rollNo: '02',
        name: 'NIKHAT PARWEEN',
        className: 'CLASS 1',
        section: 'A',
        fatherName: 'Md. Rashid Alam',
        motherName: 'Shabnam Parween',
        marks: [88, 86, 90, 84, 87, 85, 86, 87],
      },
      {
        rollNo: '03',
        name: 'SANAYA NAAZ',
        className: 'CLASS 1',
        section: 'A',
        fatherName: 'Imran Khan',
        motherName: 'Farhana Naaz',
        marks: [76, 75, 78, 72, 76, 74, 78, 77],
      },
      {
        rollNo: '04',
        name: 'AARUSHI KHATOON',
        className: 'CLASS 1',
        section: 'A',
        fatherName: 'Aftab Alam',
        motherName: 'Nagma Khatoon',
        marks: [64, 68, 62, 67, 60, 68, 65, 66],
      },
      {
        rollNo: '05',
        name: 'ROHAN KUMAR',
        className: 'CLASS 1',
        section: 'A',
        fatherName: 'Rajesh Kumar',
        motherName: 'Sunita Devi',
        marks: [42, 30, 50, 44, 48, 52, 46, 40],
      },
      {
        rollNo: '01',
        name: 'Habiba Anjum',
        className: 'CLASS 3',
        section: 'B',
        fatherName: 'Salman Ansari',
        motherName: 'Saira Bano',
        marks: [94, 93, 95, 92, 95, 94, 94, 95],
      },
      {
        rollNo: '02',
        name: 'Aditya Kumar',
        className: 'CLASS 3',
        section: 'B',
        fatherName: 'Manoj Prasad',
        motherName: 'Kiran Devi',
        marks: [75, 72, 76, 70, 74, 73, 75, 74],
      },
      {
        rollNo: '03',
        name: 'Sahanwaj Ansari',
        className: 'CLASS 3',
        section: 'B',
        fatherName: 'Nizamuddin Ansari',
        motherName: 'Yasmin Khatoon',
        marks: [85, 88, 90, 82, 86, 84, 88, 89],
      },
    ];

    const subNames = [
      'English',
      'Hindi',
      'Maths',
      'Sanskrit',
      'Science',
      'Social Science',
      'Computer',
      'G.K',
    ];
    const newStudents: StudentRecord[] = [];
    const newResults: ResultCardRecord[] = [];

    sampleDefs.forEach((rec, i) => {
      const stuId = makeSafeId('stu');
      const admNo = `SVG-2026-${String(i + 1).padStart(3, '0')}`;
      newStudents.push({
        id: stuId,
        ownerId: req.authUser!.id,
        name: rec.name,
        className: rec.className,
        section: rec.section,
        rollNo: rec.rollNo,
        admissionNo: admNo,
        fatherName: rec.fatherName,
        motherName: rec.motherName,
        phone: '',
        gender:
          rec.name === 'ROHAN KUMAR' ||
          rec.name === 'Aditya Kumar' ||
          rec.name === 'Sahanwaj Ansari'
            ? 'Male'
            : 'Female',
        session: settings.defaultSession || '2026-27',
        status: 'Active',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      });

      const subjects: SubjectMark[] = subNames.map((subName, idx) => ({
        name: subName,
        maxMarks: 100,
        obtainedMarks: rec.marks[idx] ?? 80,
        remarks: '',
      }));
      const totals = computeResultTotals(subjects, settings.passPercentage);
      newResults.push({
        id: makeSafeId('res'),
        ownerId: req.authUser!.id,
        studentId: stuId,
        studentName: rec.name,
        className: rec.className,
        section: rec.section,
        admissionNo: admNo,
        rollNo: rec.rollNo,
        fatherName: rec.fatherName,
        motherName: rec.motherName,
        session: settings.defaultSession || '2026-27',
        examName:
          i % 3 === 0
            ? 'MIDDLE EXAMINATION'
            : i % 3 === 1
              ? 'HALF YEARLY EXAMINATION'
              : 'FINAL YEAR EXAMINATION',
        subjects,
        totalMax: totals.totalMax,
        totalObtained: totals.totalObtained,
        percentage: totals.percentage,
        grade: totals.grade,
        status: totals.status,
        heightFeet: '4.2',
        weightKg: '28',
        uniform: 'Neat',
        hair: 'Tidy',
        nail: 'Clean',
        shoes: 'Polished',
        attendance: '94%',
        homeWork: 'Regular',
        handWriting: 'Very Good',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      });
    });

    await insertClassesIfEmpty(sampleClasses);
    await insertStudentsBulk(newStudents);
    await insertResultsBulk(newResults);
    await recalculateRollNumbersByMarks();
    await saveSettings({ ...settings, seeded: true, updatedAt: nowLabel() });
    await appendActivityLog(
      req.authUser!.name,
      'Loaded Sample Data',
      'Super Admin',
      'Loaded starter classes, 8 students, and 8 results.'
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'POST /api/admin/seed-sample', err);
  }
});

app.post('/api/admin/reset-data', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    await resetSchoolRecords();
    await appendActivityLog(
      req.authUser!.name,
      'Reset School Data',
      'Super Admin',
      'Cleared all student, teacher, attendance, and result records.'
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'POST /api/admin/reset-data', err);
  }
});

// ---------- SUPER ADMIN FEES MANAGEMENT ----------

const ALLOWED_FEE_MODES: readonly FeePaymentMode[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Cheque',
  'Other',
];

function sanitizeFeeAmount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(10_000_000, Math.round(num * 100) / 100);
}

app.put('/api/fees/class', requireAuth, requirePermission('manage_fees'), async (req: AuthedRequest, res) => {
  try {
    const body = req.body ?? {};
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [body];
    if (rawItems.length === 0 || rawItems.length > 50) {
      res.status(400).json({ error: 'Provide between 1 and 50 class fee entries.' });
      return;
    }

    const sanitized: ClassFeeConfig[] = [];
    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const className = normalizeClassName(String(obj.className || ''));
      if (!className) continue;
      const monthlyFee = sanitizeFeeAmount(obj.monthlyFee);
      const annualFee = sanitizeFeeAmount(obj.annualFee);
      const rawTotal = obj.totalFee;
      const totalFee =
        rawTotal !== undefined && rawTotal !== null && rawTotal !== ''
          ? sanitizeFeeAmount(rawTotal)
          : Math.min(10_000_000, Math.round((monthlyFee * 12 + annualFee) * 100) / 100);
      sanitized.push({
        className,
        monthlyFee,
        annualFee,
        totalFee,
        notes: sanitizeStr(String(obj.notes ?? ''), 180),
      });
    }

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'Valid class name is required.' });
      return;
    }

    const classFees = await upsertClassFees(sanitized);
    await appendActivityLog(
      req.authUser!.name,
      'Updated Class Fees',
      'Fees',
      sanitized.length === 1
        ? `Set ${sanitized[0].className} fee: ₹${sanitized[0].monthlyFee}/mo, Total ₹${sanitized[0].totalFee}`
        : `Updated fee structure for ${sanitized.length} classes`
    );
    res.json({ classFees });
  } catch (err) {
    sendRouteError(res, 'PUT /api/fees/class', err);
  }
});

app.post('/api/fees/payment', requireAuth, requirePermission('manage_fees'), async (req: AuthedRequest, res) => {
  try {
    const body = req.body ?? {};
    const studentId = sanitizeStr(String(body.studentId || ''), 120);
    if (!studentId) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }

    if (body.verified === false) {
      res.status(400).json({
        error: 'Please verify that this payment has been received before confirming.',
      });
      return;
    }

    const student = await getStudentById(studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const amount = sanitizeFeeAmount(body.amount);
    if (amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than ₹0.' });
      return;
    }

    const rawMode = String(body.mode || 'Cash');
    const mode: FeePaymentMode = (ALLOWED_FEE_MODES as readonly string[]).includes(rawMode)
      ? (rawMode as FeePaymentMode)
      : 'Cash';

    const rawDate = String(body.date || '');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIsoDate();

    const dateStamp = date.replace(/-/g, '').slice(2);
    const randSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const rawReceiptNo = sanitizeStr(String(body.receiptNo || ''), 60);
    const receiptNo = rawReceiptNo || `SVN-FEE-${dateStamp}-${randSuffix}`;
    const reference = sanitizeStr(String(body.reference || ''), 80);

    const planOverride: { customTotalFee?: number | null; discount?: number; note?: string } = {};
    if (body.customTotalFee !== undefined) {
      planOverride.customTotalFee =
        body.customTotalFee === null || body.customTotalFee === ''
          ? null
          : sanitizeFeeAmount(body.customTotalFee);
    }
    if (body.discount !== undefined) {
      planOverride.discount = sanitizeFeeAmount(body.discount);
    }
    if (body.planNote !== undefined) {
      planOverride.note = sanitizeStr(String(body.planNote || ''), 200);
    }

    // Compute authoritative balance after payment using DB class/student fee records
    const [allClassFees, allStudentFees] = await Promise.all([
      listClassFees(),
      listStudentFees(),
    ]);
    const classCfg = allClassFees.find(
      (c) => normalizeClassName(c.className) === normalizeClassName(student.className)
    );
    const existingFeeRecord = allStudentFees.find((r) => r.studentId === student.id);
    const effectiveCustomTotal =
      planOverride.customTotalFee !== undefined
        ? planOverride.customTotalFee
        : existingFeeRecord?.customTotalFee ?? null;
    const effectiveDiscount =
      planOverride.discount !== undefined
        ? planOverride.discount
        : existingFeeRecord?.discount ?? 0;
    const baseTotal =
      effectiveCustomTotal !== null && effectiveCustomTotal !== undefined
        ? effectiveCustomTotal
        : classCfg?.totalFee ?? 0;
    const netTotal = Math.max(0, Math.round((baseTotal - effectiveDiscount) * 100) / 100);
    const previousPaid = existingFeeRecord?.paidAmount ?? 0;
    const remainingBalanceAfter = Math.max(
      0,
      Math.round((netTotal - (previousPaid + amount)) * 100) / 100
    );

    const payment: FeePaymentEntry = {
      id: makeSafeId('feepay'),
      amount,
      date,
      monthLabel: sanitizeStr(String(body.monthLabel || 'Tuition Fee'), 80) || 'Tuition Fee',
      mode,
      receiptNo,
      reference,
      rollNo: student.rollNo || '',
      remainingBalanceAfter,
      verified: true,
      note: sanitizeStr(String(body.note || ''), 180),
      recordedBy: req.authUser!.name,
      recordedAt: nowLabel(),
    };

    const record: StudentFeeRecord = await recordStudentFeePayment(
      student.id,
      payment,
      Object.keys(planOverride).length > 0 ? planOverride : undefined
    );

    await appendActivityLog(
      req.authUser!.name,
      'Recorded Fee Payment',
      'Fees',
      `Verified & received ₹${amount} from ${student.name} (${student.className}) via ${mode} — Receipt ${receiptNo}, Remaining ₹${remainingBalanceAfter}`
    );
    res.json({ record, payment });
  } catch (err) {
    sendRouteError(res, 'POST /api/fees/payment', err);
  }
});

app.put('/api/fees/student/:studentId', requireAuth, requirePermission('manage_fees'), async (req: AuthedRequest, res) => {
  try {
    const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
    if (!studentId) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }

    const student = await getStudentById(studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const body = req.body ?? {};
    const customTotalFee =
      body.customTotalFee === null || body.customTotalFee === undefined || body.customTotalFee === ''
        ? null
        : sanitizeFeeAmount(body.customTotalFee);
    const discount = sanitizeFeeAmount(body.discount);
    const note = sanitizeStr(String(body.note || ''), 200);

    const record = await updateStudentFeePlan(student.id, {
      customTotalFee,
      discount,
      note,
    });

    await appendActivityLog(
      req.authUser!.name,
      'Updated Student Fee Plan',
      'Fees',
      `Updated fee plan for ${student.name} (${student.className}) — Discount ₹${discount}${
        customTotalFee !== null ? `, Custom Fee ₹${customTotalFee}` : ''
      }`
    );
    res.json({ record });
  } catch (err) {
    sendRouteError(res, 'PUT /api/fees/student/:studentId', err);
  }
});

app.delete(
  '/api/fees/payment/:studentId/:paymentId',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const studentId = sanitizeStr(String(req.params.studentId || ''), 120);
      const paymentId = sanitizeStr(String(req.params.paymentId || ''), 120);
      if (!studentId || !paymentId) {
        res.status(400).json({ error: 'Student ID and payment ID are required.' });
        return;
      }

      const student = await getStudentById(studentId);
      const { record, removed } = await deleteStudentFeePayment(studentId, paymentId);
      if (!removed) {
        res.status(404).json({ error: 'Fee payment entry not found.' });
        return;
      }

      await appendActivityLog(
        req.authUser!.name,
        'Deleted Fee Payment',
        'Fees',
        `Removed ₹${removed.amount} payment (${removed.receiptNo || removed.monthLabel}) for ${student?.name || studentId}`
      );
      res.json({ ok: true, record });
    } catch (err) {
      sendRouteError(res, 'DELETE /api/fees/payment/:studentId/:paymentId', err);
    }
  }
);

// ---------- 20-MODULE PORTAL ERP SETTINGS (RBAC-PROTECTED) ----------

const VALID_SETTINGS_MODULE_KEYS = new Set<string>(PORTAL_SETTINGS_MODULES.map((m) => m.key));
const SENSITIVE_MODULE_SET = new Set<string>(SENSITIVE_SETTINGS_MODULES);

function redactSensitivePortalSettings(cfg: PortalSettingsConfig): PortalSettingsConfig {
  return {
    ...cfg,
    attendance: {
      ...cfg.attendance,
      biometricEndpointUrl: '',
    },
    feesPayment: {
      ...cfg.feesPayment,
      merchantId: '',
      upiVpaId: '',
    },
    notification: {
      ...cfg.notification,
      dltEntityId: '',
      dltTemplateId: '',
      smtpHost: '',
      whatsappBusinessNumber: '',
    },
  };
}

function validateModulePayload(
  moduleKey: SettingsModuleKey,
  data: Record<string, unknown>
): string | null {
  if (moduleKey === 'general') {
    const schoolName = sanitizeStr(String(data.schoolName || ''), 150);
    if (!schoolName) return 'School name is required.';
  }
  if (moduleKey === 'academic') {
    const session = sanitizeStr(String(data.activeSession || ''), 30);
    if (!session) return 'Active academic session is required.';
    const minAtt = Number(data.minAttendanceForPromotion);
    if (!Number.isFinite(minAtt) || minAtt < 0 || minAtt > 100) {
      return 'Minimum attendance percentage must be between 0 and 100.';
    }
  }
  if (moduleKey === 'attendance') {
    const start = String(data.attendanceStartTime || '');
    const end = String(data.attendanceEndTime || '');
    if (start && !/^\d{2}:\d{2}$/.test(start)) return 'Invalid attendance start time format.';
    if (end && !/^\d{2}:\d{2}$/.test(end)) return 'Invalid attendance end time format.';
    if (data.attendanceWindows !== undefined) {
      if (!Array.isArray(data.attendanceWindows) || data.attendanceWindows.length === 0) {
        return 'At least one attendance time slot is required.';
      }
      for (const slot of data.attendanceWindows as Array<Record<string, unknown>>) {
        const s = String(slot?.startTime || '');
        const e = String(slot?.endTime || '');
        if (!/^\d{2}:\d{2}$/.test(s) || !/^\d{2}:\d{2}$/.test(e)) {
          return 'Every attendance slot must have valid HH:MM start and end times.';
        }
      }
    }
  }
  if (moduleKey === 'examination') {
    const passPct = Number(data.passPercentage);
    if (!Number.isFinite(passPct) || passPct < 0 || passPct > 100) {
      return 'Passing percentage must be between 0 and 100.';
    }
    const ut = Number(data.unitTestWeightage ?? 0);
    const hy = Number(data.halfYearlyWeightage ?? 0);
    const fin = Number(data.finalExamWeightage ?? 0);
    if (Number.isFinite(ut) && Number.isFinite(hy) && Number.isFinite(fin)) {
      if (Math.round(ut + hy + fin) !== 100) {
        return 'Exam weightage (Unit Test + Half Yearly + Final) must total exactly 100%.';
      }
    }
  }
  if (moduleKey === 'securityPrivacy') {
    const minLen = Number(data.minPasswordLength);
    if (!Number.isFinite(minLen) || minLen < 6 || minLen > 32) {
      return 'Minimum password length must be between 6 and 32 characters.';
    }
    const timeout = Number(data.sessionTimeoutMinutes);
    if (!Number.isFinite(timeout) || timeout < 5 || timeout > 1440) {
      return 'Session timeout must be between 5 and 1440 minutes.';
    }
  }
  if (moduleKey === 'notification') {
    const validProviders = ['MSG91', 'Fast2SMS', 'Textlocal', 'Twilio', 'Custom Webhook'];
    if (data.smsProvider && !validProviders.includes(String(data.smsProvider))) {
      return 'Invalid SMS provider selected.';
    }
    const validScopes = ['both', 'school', 'hostel'];
    if (data.autoMonthlySmsScope && !validScopes.includes(String(data.autoMonthlySmsScope))) {
      return 'Invalid automatic SMS scope selected.';
    }
  }
  return null;
}

app.put('/api/portal-settings', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const isSuper =
      user.role === 'super_admin' ||
      Boolean(user.isDirectorOrPrincipal) ||
      isSuperDesignation(user.designation);
    const body = req.body ?? {};
    const moduleKey = String(body.moduleKey || '');

    const currentSchoolSettings = await getSettings();
    const currentPortal = await getPortalSettings(currentSchoolSettings);

    if (moduleKey === 'all') {
      if (!isSuper) {
        res.status(403).json({ error: 'Only Principal / Super Admin can bulk-save all settings.' });
        return;
      }
      if (!body.settings || typeof body.settings !== 'object') {
        res.status(400).json({ error: 'Valid settings object is required.' });
        return;
      }
      const merged = mergePortalSettingsWithDefaults(
        body.settings as Partial<PortalSettingsConfig>,
        undefined
      );
      const genErr = validateModulePayload('general', merged.general as unknown as Record<string, unknown>);
      if (genErr) {
        res.status(400).json({ error: genErr });
        return;
      }
      const examErr = validateModulePayload(
        'examination',
        merged.examination as unknown as Record<string, unknown>
      );
      if (examErr) {
        res.status(400).json({ error: examErr });
        return;
      }

      const syncedSchool = await saveSettings({
        ...currentSchoolSettings,
        schoolName: sanitizeStr(merged.general.schoolName, 150) || DEFAULT_SCHOOL_SETTINGS.schoolName,
        shortName: sanitizeStr(merged.general.shortName, 60) || DEFAULT_SCHOOL_SETTINGS.shortName,
        motto: sanitizeStr(merged.general.motto, 120),
        affiliationNo: sanitizeStr(merged.general.affiliationNo, 60),
        address: sanitizeStr(merged.general.address, 240),
        defaultSession: sanitizeStr(merged.academic.activeSession, 30) || '2026-27',
        defaultExam: sanitizeStr(merged.examination.defaultExam, 120) || 'HALF YEARLY EXAMINATION',
        passPercentage: clampNum(Number(merged.examination.passPercentage), 0, 100),
        attendanceStartTime: /^\d{2}:\d{2}$/.test(merged.attendance.attendanceStartTime)
          ? merged.attendance.attendanceStartTime
          : currentSchoolSettings.attendanceStartTime,
        attendanceEndTime: /^\d{2}:\d{2}$/.test(merged.attendance.attendanceEndTime)
          ? merged.attendance.attendanceEndTime
          : currentSchoolSettings.attendanceEndTime,
        attendanceTimeEnabled: Boolean(merged.attendance.attendanceTimeEnabled),
        updatedAt: nowLabel(),
      });

      const savedPortal = await savePortalSettings(merged, user.name);
      await appendActivityLog(
        user.name,
        'Saved Portal Settings',
        'Settings',
        'Saved updates across School Portal Settings.'
      );
      res.json({
        portalSettings: savedPortal,
        settings: {
          ...syncedSchool,
          resultCreationEnabled: savedPortal.examination?.resultCreationEnabled ?? true,
          attendanceWindows: sanitizeAttendanceWindows(savedPortal.attendance?.attendanceWindows),
        },
      });
      return;
    }

    if (!VALID_SETTINGS_MODULE_KEYS.has(moduleKey)) {
      res.status(400).json({ error: 'Invalid settings module key.' });
      return;
    }

    const typedKey = moduleKey as SettingsModuleKey;

    if (!isSuper) {
      const allowedEditable = new Set<string>(currentPortal.userRole.teacherEditableModules || []);
      if (SENSITIVE_MODULE_SET.has(typedKey) || !allowedEditable.has(typedKey)) {
        res.status(403).json({
          error:
            'Permission denied. Only authorized Administrators / Principal can modify this settings module.',
        });
        return;
      }
    }

    const sectionData = body.data;
    if (!sectionData || typeof sectionData !== 'object') {
      res.status(400).json({ error: 'Settings module payload is required.' });
      return;
    }

    const validationError = validateModulePayload(typedKey, sectionData as Record<string, unknown>);
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const nextCandidate: Partial<PortalSettingsConfig> = {
      ...currentPortal,
      [typedKey]: {
        ...(currentPortal[typedKey] as Record<string, unknown>),
        ...(sectionData as Record<string, unknown>),
      },
    };

    // Enforce that non-sensitive modules only are ever granted in teacherEditableModules
    if (typedKey === 'userRole' && nextCandidate.userRole) {
      nextCandidate.userRole.teacherEditableModules = (
        nextCandidate.userRole.teacherEditableModules || []
      ).filter((k) => VALID_SETTINGS_MODULE_KEYS.has(k) && !SENSITIVE_MODULE_SET.has(k));
      nextCandidate.userRole.teacherViewableModules = (
        nextCandidate.userRole.teacherViewableModules || []
      ).filter((k) => VALID_SETTINGS_MODULE_KEYS.has(k));
    }

    const merged = mergePortalSettingsWithDefaults(nextCandidate, undefined);

    let syncedSchool = currentSchoolSettings;
    if (isSuper && (typedKey === 'general' || typedKey === 'academic' || typedKey === 'attendance' || typedKey === 'examination')) {
      syncedSchool = await saveSettings({
        ...currentSchoolSettings,
        schoolName:
          typedKey === 'general'
            ? sanitizeStr(merged.general.schoolName, 150) || DEFAULT_SCHOOL_SETTINGS.schoolName
            : currentSchoolSettings.schoolName,
        shortName:
          typedKey === 'general'
            ? sanitizeStr(merged.general.shortName, 60) || DEFAULT_SCHOOL_SETTINGS.shortName
            : currentSchoolSettings.shortName,
        motto:
          typedKey === 'general'
            ? sanitizeStr(merged.general.motto, 120)
            : currentSchoolSettings.motto,
        affiliationNo:
          typedKey === 'general'
            ? sanitizeStr(merged.general.affiliationNo, 60)
            : currentSchoolSettings.affiliationNo,
        address:
          typedKey === 'general'
            ? sanitizeStr(merged.general.address, 240)
            : currentSchoolSettings.address,
        defaultSession:
          typedKey === 'academic'
            ? sanitizeStr(merged.academic.activeSession, 30) || '2026-27'
            : currentSchoolSettings.defaultSession,
        defaultExam:
          typedKey === 'examination'
            ? sanitizeStr(merged.examination.defaultExam, 120) || 'HALF YEARLY EXAMINATION'
            : currentSchoolSettings.defaultExam,
        passPercentage:
          typedKey === 'examination'
            ? clampNum(Number(merged.examination.passPercentage), 0, 100)
            : currentSchoolSettings.passPercentage,
        attendanceStartTime:
          typedKey === 'attendance' && /^\d{2}:\d{2}$/.test(merged.attendance.attendanceStartTime)
            ? merged.attendance.attendanceStartTime
            : currentSchoolSettings.attendanceStartTime,
        attendanceEndTime:
          typedKey === 'attendance' && /^\d{2}:\d{2}$/.test(merged.attendance.attendanceEndTime)
            ? merged.attendance.attendanceEndTime
            : currentSchoolSettings.attendanceEndTime,
        attendanceTimeEnabled:
          typedKey === 'attendance'
            ? Boolean(merged.attendance.attendanceTimeEnabled)
            : currentSchoolSettings.attendanceTimeEnabled,
        updatedAt: nowLabel(),
      });
    }

    const savedPortal = await savePortalSettings(merged, user.name);
    const meta = PORTAL_SETTINGS_MODULES.find((m) => m.key === typedKey);
    await appendActivityLog(
      user.name,
      'Updated Settings Module',
      'Settings',
      `Updated ${meta ? `${meta.number}. ${meta.title}` : typedKey}`
    );

    res.json({
      portalSettings: isSuper ? savedPortal : redactSensitivePortalSettings(savedPortal),
      settings: {
        ...syncedSchool,
        resultCreationEnabled: savedPortal.examination?.resultCreationEnabled ?? true,
        attendanceWindows: sanitizeAttendanceWindows(savedPortal.attendance?.attendanceWindows),
      },
    });
  } catch (err) {
    sendRouteError(res, 'PUT /api/portal-settings', err);
  }
});

app.post('/api/portal-settings/reset', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const moduleKey = String(req.body?.moduleKey || 'all');
    const currentSchoolSettings = await getSettings();
    const defaults = createDefaultPortalSettings(currentSchoolSettings);

    if (moduleKey === 'all') {
      const saved = await savePortalSettings(defaults, user.name);
      await appendActivityLog(
        user.name,
        'Reset All Settings',
        'Settings',
        'Reset all 20 Portal Settings modules to factory defaults.'
      );
      res.json({ portalSettings: saved });
      return;
    }

    if (!VALID_SETTINGS_MODULE_KEYS.has(moduleKey)) {
      res.status(400).json({ error: 'Invalid settings module key.' });
      return;
    }

    const typedKey = moduleKey as SettingsModuleKey;
    const currentPortal = await getPortalSettings(currentSchoolSettings);
    const updated: PortalSettingsConfig = {
      ...currentPortal,
      [typedKey]: defaults[typedKey],
    };
    const saved = await savePortalSettings(updated, user.name);
    const meta = PORTAL_SETTINGS_MODULES.find((m) => m.key === typedKey);
    await appendActivityLog(
      user.name,
      'Reset Settings Module',
      'Settings',
      `Reset ${meta ? `${meta.number}. ${meta.title}` : typedKey} to defaults.`
    );
    res.json({ portalSettings: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/portal-settings/reset', err);
  }
});

app.get('/api/portal-settings/backup', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const [
      settings,
      classesList,
      studentsList,
      teachersList,
      teacherAttendanceList,
      examsList,
      resultsList,
      attendanceList,
      classFeesList,
      studentFeesList,
      syllabusList,
    ] = await Promise.all([
      getSettings(),
      listClasses(),
      listStudents(),
      listTeachers(),
      listTeacherAttendance(),
      listExams(),
      listResults(),
      listStudentAttendance(),
      listClassFees(),
      listStudentFees(),
      listSyllabusEntries(),
    ]);

    const currentPortal = await getPortalSettings(settings);
    const backupTimestamp = nowLabel();
    const updatedPortal: PortalSettingsConfig = {
      ...currentPortal,
      backupRecovery: {
        ...currentPortal.backupRecovery,
        lastBackupAt: backupTimestamp,
      },
    };
    await savePortalSettings(updatedPortal, user.name);
    await appendActivityLog(
      user.name,
      'Downloaded School Backup',
      'Backup & Recovery',
      `Exported full school snapshot (${studentsList.length} students, ${resultsList.length} results, ${classesList.length} classes).`
    );

    res.json({
      exportedAt: new Date().toISOString(),
      exportedBy: user.name,
      schoolName: settings.schoolName,
      session: settings.defaultSession,
      settings,
      portalSettings: updatedPortal,
      classes: classesList,
      students: studentsList,
      teachers: teachersList,
      teacherAttendance: teacherAttendanceList,
      exams: examsList,
      results: resultsList,
      attendance: attendanceList,
      classFees: classFeesList,
      studentFees: studentFeesList,
      syllabus: syllabusList,
    });
  } catch (err) {
    sendRouteError(res, 'GET /api/portal-settings/backup', err);
  }
});

// ---------- CLASS-WISE ACADEMIC SYLLABUS ----------

const VALID_SYL_TERMS = new Set<SyllabusTerm>([
  'Term 1',
  'Half Yearly',
  'Term 2',
  'Final Exam',
  'Annual',
]);
const VALID_SYL_STATUS = new Set<SyllabusStatus>(['Pending', 'In Progress', 'Completed']);

app.post('/api/syllabus', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const body = (req.body || {}) as Partial<SyllabusEntry>;
    const className = normalizeClassName(body.className);
    if (!className) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    if (!isClassAllowedForUser(user, className)) {
      res.status(403).json({
        error: `You can only manage syllabus for your assigned class (${user.assignedClass}).`,
      });
      return;
    }

    const subject = sanitizeStr(body.subject, 80);
    const chapterTitle = sanitizeStr(body.chapterTitle, 200);
    if (!subject) {
      res.status(400).json({ error: 'Subject name is required.' });
      return;
    }
    if (!chapterTitle) {
      res.status(400).json({ error: 'Chapter / Unit title is required.' });
      return;
    }

    const term: SyllabusTerm = VALID_SYL_TERMS.has(body.term as SyllabusTerm)
      ? (body.term as SyllabusTerm)
      : 'Term 1';
    const status: SyllabusStatus = VALID_SYL_STATUS.has(body.status as SyllabusStatus)
      ? (body.status as SyllabusStatus)
      : 'Pending';

    const settings = await getSettings();
    const isEdit = Boolean(body.id && sanitizeStr(body.id, 80));
    const entry: SyllabusEntry = {
      id: isEdit ? sanitizeStr(body.id, 80) : makeSafeId('syl'),
      className,
      subject,
      unitNo: sanitizeStr(body.unitNo, 40),
      chapterTitle,
      topics: sanitizeStr(body.topics, 2000),
      term,
      targetMonth: sanitizeStr(body.targetMonth, 60),
      bookName: sanitizeStr(body.bookName, 140),
      periodsRequired: clampNum(Number(body.periodsRequired ?? 6), 1, 200),
      status,
      teacherName: sanitizeStr(body.teacherName, 100),
      remarks: sanitizeStr(body.remarks, 500),
      session: sanitizeStr(body.session, 30) || settings.defaultSession || '2026-27',
      updatedBy: user.name,
      updatedAt: nowLabel(),
    };

    const saved = await upsertSyllabusEntry(entry);
    await appendActivityLog(
      user.name,
      isEdit ? 'Updated Syllabus Chapter' : 'Added Syllabus Chapter',
      'Syllabus',
      `${saved.className} · ${saved.subject}: ${saved.unitNo ? `${saved.unitNo} - ` : ''}${saved.chapterTitle} (${saved.term})`
    );
    res.json({ entry: saved });
  } catch (err) {
    sendRouteError(res, 'POST /api/syllabus', err);
  }
});

app.post('/api/syllabus/bulk', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const rawItems = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'At least one syllabus chapter is required.' });
      return;
    }
    if (rawItems.length > 250) {
      res.status(400).json({ error: 'Maximum 250 syllabus chapters can be saved at once.' });
      return;
    }

    const settings = await getSettings();
    const prepared: SyllabusEntry[] = [];
    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<SyllabusEntry>;
      const className = normalizeClassName(item.className);
      if (!isClassAllowedForUser(user, className)) {
        res.status(403).json({
          error: `Permission denied for ${className}.`,
        });
        return;
      }
      const subject = sanitizeStr(item.subject, 80);
      const chapterTitle = sanitizeStr(item.chapterTitle, 200);
      if (!subject || !chapterTitle) continue;
      prepared.push({
        id: sanitizeStr(item.id, 80) || makeSafeId('syl'),
        className,
        subject,
        unitNo: sanitizeStr(item.unitNo, 40),
        chapterTitle,
        topics: sanitizeStr(item.topics, 2000),
        term: VALID_SYL_TERMS.has(item.term as SyllabusTerm)
          ? (item.term as SyllabusTerm)
          : 'Term 1',
        targetMonth: sanitizeStr(item.targetMonth, 60),
        bookName: sanitizeStr(item.bookName, 140),
        periodsRequired: clampNum(Number(item.periodsRequired ?? 6), 1, 200),
        status: VALID_SYL_STATUS.has(item.status as SyllabusStatus)
          ? (item.status as SyllabusStatus)
          : 'Pending',
        teacherName: sanitizeStr(item.teacherName, 100),
        remarks: sanitizeStr(item.remarks, 500),
        session: sanitizeStr(item.session, 30) || settings.defaultSession || '2026-27',
        updatedBy: user.name,
        updatedAt: nowLabel(),
      });
    }

    if (prepared.length === 0) {
      res.status(400).json({ error: 'No valid syllabus chapters found to save.' });
      return;
    }

    const saved = await upsertSyllabusEntriesBulk(prepared);
    const affectedClasses = Array.from(new Set(saved.map((s) => s.className))).join(', ');
    await appendActivityLog(
      user.name,
      'Saved Bulk Class Syllabus',
      'Syllabus',
      `Added/updated ${saved.length} chapters for ${affectedClasses}.`
    );
    res.json({ entries: saved, count: saved.length });
  } catch (err) {
    sendRouteError(res, 'POST /api/syllabus/bulk', err);
  }
});

app.patch('/api/syllabus/:id/status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = sanitizeStr(req.params.id, 80);
    const status = String(req.body?.status || '') as SyllabusStatus;
    if (!VALID_SYL_STATUS.has(status)) {
      res.status(400).json({ error: 'Invalid status. Use Pending, In Progress, or Completed.' });
      return;
    }

    const all = await listSyllabusEntries();
    const existing = all.find((i) => i.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Syllabus chapter not found.' });
      return;
    }
    if (!isClassAllowedForUser(user, existing.className)) {
      res.status(403).json({ error: 'Permission denied for this class syllabus.' });
      return;
    }

    const updated = await updateSyllabusEntryStatus(id, status, user.name);
    await appendActivityLog(
      user.name,
      'Updated Syllabus Status',
      'Syllabus',
      `${existing.className} · ${existing.subject} · ${existing.chapterTitle} → ${status}`
    );
    res.json({ entry: updated });
  } catch (err) {
    sendRouteError(res, 'PATCH /api/syllabus/:id/status', err);
  }
});

app.delete('/api/syllabus/class/:className', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const className = normalizeClassName(safeDecodeUriComponent(req.params.className || ''));
    const deletedCount = await deleteClassSyllabus(className);
    await appendActivityLog(
      user.name,
      'Cleared Class Syllabus',
      'Syllabus',
      `Removed ${deletedCount} syllabus chapters for ${className}.`
    );
    res.json({ ok: true, deletedCount });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/syllabus/class/:className', err);
  }
});

app.delete('/api/syllabus/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const id = sanitizeStr(req.params.id, 80);
    const all = await listSyllabusEntries();
    const existing = all.find((i) => i.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Syllabus chapter not found.' });
      return;
    }
    if (!isClassAllowedForUser(user, existing.className)) {
      res.status(403).json({ error: 'Permission denied for this class syllabus.' });
      return;
    }
    await deleteSyllabusEntry(id);
    await appendActivityLog(
      user.name,
      'Deleted Syllabus Chapter',
      'Syllabus',
      `Removed ${existing.className} · ${existing.subject}: ${existing.chapterTitle}`
    );
    res.json({ ok: true });
  } catch (err) {
    sendRouteError(res, 'DELETE /api/syllabus/:id', err);
  }
});

registerErpRoutes(app, {
  requireAuth,
  requireSuperAdmin,
  requirePermission,
  sendRouteError,
});

registerImageManagementRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
});

registerVideoRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
});

registerStudentAuthRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
  signStudentToken: (studentId, username) =>
    signToken({
      sub: studentId,
      role: 'class_admin',
      username,
      accountType: 'student',
    }),
  verifyStudentToken: (token) => {
    const parsed = verifyToken(token);
    if (!parsed || parsed.accountType !== 'student') return null;
    return {
      sub: parsed.sub,
      jti: parsed.jti,
      username: parsed.username,
      exp: parsed.exp,
      accountType: 'student',
    };
  },
  persistImageToTurso: (rawDataUrl, opts) => persistImageToTurso(rawDataUrl, opts),
  parseImageDataUrl,
  isAllowedMediaUrl,
});

registerTeacherDocsRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
});

registerModulePermissionsRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
});

registerWebsiteHubRoutes(app, {
  requireAuth,
  appendActivityLog,
  sendRouteError,
  isRequestAuthenticated: (req) => {
    const raw = String(req.headers.authorization || '');
    const m = raw.match(/^Bearer\s+(.+)$/i);
    if (!m) return false;
    const parsed = verifyToken(m[1].trim());
    return Boolean(parsed && parsed.accountType !== 'student');
  },
  getSchoolName: async () => {
    const s = await getSettings();
    return s.schoolName || 'SVN Gurukulam';
  },
});

// ---------- IMAGEKIT + TURSO DATA STORAGE ROUTES ----------

app.get('/api/storage/status', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const [imagekit, tursoData, legacyMedia] = await Promise.all([
      getImageKitStatus(),
      getTursoDataTablesStatus(),
      getTursoMediaStatus().catch(() => ({ totalImages: 0, totalBytes: 0 })),
    ]);
    const hasEnv = (name: string) => Boolean((process.env[name] || '').trim());
    const secrets = {
      geminiApiKey: hasEnv('GEMINI_API_KEY') || hasEnv('GOOGLE_API_KEY') || hasEnv('API_KEY'),
      appUrl: hasEnv('APP_URL'),
      supabaseUrl: hasEnv('SUPABASE_URL'),
      supabaseServiceRoleKey: hasEnv('SUPABASE_SERVICE_ROLE_KEY') || hasEnv('SUPABASE_SECRET_KEY'),
      tursoDatabaseUrl: hasEnv('TURSO_DATABASE_URL'),
      tursoAuthToken: hasEnv('TURSO_AUTH_TOKEN'),
      teacherDocsTursoDatabaseUrl: hasEnv('TEACHER_DOCS_TURSO_DATABASE_URL'),
      teacherDocsTursoAuthToken: hasEnv('TEACHER_DOCS_TURSO_AUTH_TOKEN'),
      imagekitPublicKey: hasEnv('IMAGEKIT_PUBLIC_KEY'),
      imagekitPrivateKey: hasEnv('IMAGEKIT_PRIVATE_KEY'),
      imagekitUrlEndpoint: hasEnv('IMAGEKIT_URL_ENDPOINT'),
      dataEncryptionKey: hasEnv('DATA_ENCRYPTION_KEY'),
      sessionSecret: hasEnv('SESSION_SECRET'),
      superAdminPassword: hasEnv('SUPER_ADMIN_PASSWORD'),
      feeAdminUsername: hasEnv('FEE_ADMIN_USERNAME'),
      feeAdminPassword: hasEnv('FEE_ADMIN_PASSWORD'),
      twilioConfigured:
        hasEnv('TWILIO_ACCOUNT_SID') && hasEnv('TWILIO_AUTH_TOKEN') && hasEnv('TWILIO_FROM_NUMBER'),
      smsWebhookConfigured: hasEnv('SMS_WEBHOOK_URL') || hasEnv('SMS_API_KEY'),
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      imagekit,
      tursoData,
      legacyMediaCount: legacyMedia.totalImages || 0,
      legacyMediaBytes: legacyMedia.totalBytes || 0,
      secrets,
    });
  } catch (err) {
    sendRouteError(res, 'GET /api/storage/status', err);
  }
});

app.post('/api/storage/turso/sync', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    if (!isTursoConfigured()) {
      res.status(400).json({
        error: 'TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are not configured in server secrets yet.',
      });
      return;
    }
    const actor = req.authUser!;
    const result = await syncStudentsAndAdmissionsToTurso(actor.name);
    await appendActivityLog(
      actor.name,
      'Verified Students & Online Admissions in Turso',
      'Storage',
      `Verified ${result.studentsSynced} student(s) and ${result.onlineAdmissionsSynced} online admission(s) in Turso.`
    );
    res.json(result);
  } catch (err) {
    sendRouteError(res, 'POST /api/storage/turso/sync', err);
  }
});

app.post('/api/storage/imagekit/migrate', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    if (!isImageKitConfigured()) {
      res.status(400).json({
        error: 'IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, and IMAGEKIT_URL_ENDPOINT are not configured yet.',
      });
      return;
    }
    const actor = req.authUser!;
    const result = await migrateAllImagesToImageKit(actor.name);
    const warnSuffix = result.errorCount > 0 ? `, ${result.errorCount} warning(s)` : '';
    await appendActivityLog(
      actor.name,
      'Migrated Photos to ImageKit',
      'Storage',
      `Migrated ${result.migratedCount} photo(s) and ${result.siteAssetsSynced} branding asset(s) to ImageKit (${result.skippedCount} skipped${warnSuffix}).`
    );
    res.json(result);
  } catch (err) {
    sendRouteError(res, 'POST /api/storage/imagekit/migrate', err);
  }
});

// ---------- LEGACY TURSO MEDIA READ ROUTE (for un-migrated /api/media/:id links) ----------

app.get('/api/media/:id', async (req, res) => {
  try {
    const mediaId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }
    if (!isTursoConfigured()) {
      res.status(503).json({ error: 'Image storage service is not configured.' });
      return;
    }
    const image = await getImageFromTurso(mediaId);
    if (!image) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Content-Length', String(image.dataBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (image.isPrivate) {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const payload = token ? verifyToken(token) : null;
      if (!payload || isTokenRevoked(payload.jti)) {
        res.status(401).json({ error: 'Authentication required to view private document.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
    } else {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    res.status(200).end(image.dataBuffer);
  } catch (err) {
    console.error('GET /api/media/:id error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to load image.' });
    }
  }
});

// ---------- BIOMETRIC STAFF ATTENDANCE (ZKTeco LX50) ----------

function canManageBiometric(user: AuthUser): boolean {
  return (
    user.role === 'super_admin' ||
    Boolean(user.isDirectorOrPrincipal) ||
    hasUserPermission(user, 'mark_attendance') ||
    hasUserPermission(user, 'manage_teachers') ||
    hasUserPermission(user, 'manage_staff')
  );
}

app.get('/api/biometric/status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canManageBiometric(req.authUser!)) {
      res.status(403).json({ error: 'Staff attendance permission required.' });
      return;
    }
    const dateFilter = req.query?.date ? sanitizeStr(String(req.query.date), 16) : undefined;
    const payload = await getBiometricBootstrap(dateFilter);
    res.json(payload);
  } catch (err) {
    sendRouteError(res, 'GET /api/biometric/status', err);
  }
});

app.get('/api/biometric/my-attendance', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const records = await getTeacherOwnBiometricAttendance({
      teacherName: req.authUser!.classTeacherName || req.authUser!.name,
    });
    res.json({ records });
  } catch (err) {
    sendRouteError(res, 'GET /api/biometric/my-attendance', err);
  }
});

app.put('/api/biometric/config', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canManageBiometric(req.authUser!)) {
      res.status(403).json({ error: 'Staff attendance permission required.' });
      return;
    }
    const body = req.body ?? {};
    const config = await updateBiometricConfig({
      deviceName: body.deviceName,
      deviceModel: body.deviceModel,
      connectionMode: body.connectionMode,
      graceMinutes: body.graceMinutes,
      defaultShiftStart: body.defaultShiftStart,
      defaultShiftEnd: body.defaultShiftEnd,
    });
    res.json({ config });
  } catch (err) {
    sendRouteError(res, 'PUT /api/biometric/config', err);
  }
});

app.put('/api/biometric/mappings', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canManageBiometric(req.authUser!)) {
      res.status(403).json({ error: 'Staff attendance permission required.' });
      return;
    }
    const mappings = Array.isArray(req.body?.mappings) ? req.body.mappings : [];
    if (mappings.length === 0) {
      res.status(400).json({ error: 'Provide at least one teacher mapping entry.' });
      return;
    }
    const schedules = await saveTeacherBiometricMappings(mappings, req.authUser!.name);
    await appendActivityLog(
      req.authUser!.name,
      'Updated Biometric Schedules',
      'Staff Attendance',
      `Updated biometric enroll IDs & individual schedules for ${mappings.length} staff profile(s).`
    );
    res.json({ ok: true, schedules });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update biometric mappings.';
    if (/Duplicate Biometric Enroll ID/i.test(msg)) {
      res.status(400).json({ error: msg });
      return;
    }
    sendRouteError(res, 'PUT /api/biometric/mappings', err);
  }
});

app.post('/api/biometric/retry-failed', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canManageBiometric(req.authUser!)) {
      res.status(403).json({ error: 'Staff attendance permission required.' });
      return;
    }
    const result = await retryFailedBiometricPunches(req.authUser!.name);
    await appendActivityLog(
      req.authUser!.name,
      'Retried Failed Biometric Punches',
      'Staff Attendance',
      result.historyEntry.notes
    );
    res.json(result);
  } catch (err) {
    sendRouteError(res, 'POST /api/biometric/retry-failed', err);
  }
});

// Accepts EITHER authenticated portal session OR X-Biometric-Sync-Key matching BIOMETRIC_SYNC_SECRET
app.post('/api/biometric/sync', biometricSyncRateLimiter, async (req: AuthedRequest, res) => {
  try {
    let syncedBy = '';
    const bridgeKey = String(req.headers['x-biometric-sync-key'] || '').trim();
    const expectedSecret = String(process.env.BIOMETRIC_SYNC_SECRET || '').trim();

    if (bridgeKey && expectedSecret && constantTimeCompareStr(bridgeKey, expectedSecret)) {
      syncedBy = 'ZKTeco LX50 Local Bridge';
    } else {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const payload = token ? verifyToken(token) : null;
      if (!payload || isTokenRevoked(payload.jti)) {
        res.status(401).json({
          error:
            'Unauthorized. Sign in to the portal or pass a valid X-Biometric-Sync-Key matching BIOMETRIC_SYNC_SECRET.',
        });
        return;
      }
      const user = await resolveUserFromToken(payload);
      if (!user || !canManageBiometric(user)) {
        res.status(403).json({ error: 'Staff attendance permission required for biometric sync.' });
        return;
      }
      syncedBy = user.name;
    }

    const body = req.body ?? {};
    const rawText = typeof body.rawText === 'string' ? body.rawText.slice(0, 2_000_000) : '';
    const punches = Array.isArray(body.punches) ? body.punches.slice(0, 5000) : [];
    const fileName = sanitizeStr(String(body.fileName || ''), 120);
    const syncMode: 'USB Upload' | 'API Bridge' | 'Manual Sync' =
      body.syncMode === 'API Bridge' || syncedBy === 'ZKTeco LX50 Local Bridge'
        ? 'API Bridge'
        : body.syncMode === 'Manual Sync'
          ? 'Manual Sync'
          : 'USB Upload';

    if (!rawText.trim() && punches.length === 0) {
      res.status(400).json({ error: 'No biometric attendance log text or punches provided.' });
      return;
    }

    const result = await ingestBiometricPunches({
      syncMode,
      fileName,
      rawText,
      structuredPunches: punches,
      deviceModel: sanitizeStr(String(body.deviceModel || 'ZKTeco LX50'), 80),
      syncedBy,
    });

    await appendActivityLog(
      syncedBy,
      'Biometric Attendance Sync',
      'Staff Attendance',
      `${syncMode}: ${result.historyEntry.parsedPunches} punch(es) parsed, ${result.historyEntry.matchedPunches} matched (${result.historyEntry.status}).`
    );

    res.json(result);
  } catch (err) {
    sendRouteError(res, 'POST /api/biometric/sync', err);
  }
});

app.post('/api/biometric/override', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!canManageBiometric(req.authUser!)) {
      res.status(403).json({ error: 'Staff attendance permission required.' });
      return;
    }
    const body = req.body ?? {};
    const attendanceDate = sanitizeStr(String(body.attendanceDate || ''), 16);
    const teacherId = sanitizeStr(String(body.teacherId || ''), 80);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate) || !teacherId) {
      res.status(400).json({ error: 'Valid attendanceDate (YYYY-MM-DD) and teacherId are required.' });
      return;
    }
    const record = await overrideDailyStaffAttendance({
      attendanceDate,
      teacherId,
      checkInTime: String(body.checkInTime || ''),
      checkOutTime: String(body.checkOutTime || ''),
      status: body.status as StaffDailyStatus | undefined,
      source: (body.source as StaffAttendanceSource | undefined) || 'Manual',
      overrideReason: sanitizeStr(String(body.overrideReason || 'Admin manual adjustment'), 240),
      actorName: req.authUser!.name,
    });
    await appendActivityLog(
      req.authUser!.name,
      'Overrode Biometric Record',
      'Staff Attendance',
      `${record.teacherName} on ${record.attendanceDate}: ${record.checkInTime || '—'} - ${record.checkOutTime || '—'} (${record.status}).`
    );
    res.json({ record });
  } catch (err) {
    sendRouteError(res, 'POST /api/biometric/override', err);
  }
});

// ---------- BI-MONTHLY STUDENT TEST REPORTS (1st & 15th, MAX 20 MARKS) ----------

function canEditMonthlyTests(user: AuthUser, targetClassName: string): boolean {
  if (
    user.role === 'super_admin' ||
    Boolean(user.isDirectorOrPrincipal) ||
    hasUserPermission(user, 'manage_exams') ||
    hasUserPermission(user, 'manage_school')
  ) {
    return true;
  }
  if (user.role === 'class_admin') {
    const normTarget = normalizeClassName(targetClassName);
    const assigned = (user.assignedClasses || []).map(normalizeClassName);
    return (
      normalizeClassName(user.assignedClass) === normTarget ||
      assigned.includes(normTarget)
    );
  }
  return false;
}

app.get('/api/monthly-tests', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const session = sanitizeStr(String(req.query?.session || '2026-27'), 20);
    const monthKey = sanitizeStr(String(req.query?.monthKey || todayIsoDate().slice(0, 7)), 10);
    const testDay: MonthlyTestDay = String(req.query?.testDay) === '15' ? '15' : '1';
    const className = sanitizeStr(String(req.query?.className || ''), 60);
    const section = sanitizeStr(String(req.query?.section || 'A'), 10).toUpperCase();

    if (!/^\d{4}-\d{2}$/.test(monthKey) || !className) {
      res.status(400).json({ error: 'Valid monthKey (YYYY-MM) and className are required.' });
      return;
    }

    const payload = await getMonthlyTestWithMarks({
      session,
      monthKey,
      testDay,
      className,
      section,
    });
    res.json(payload);
  } catch (err) {
    sendRouteError(res, 'GET /api/monthly-tests', err);
  }
});

app.post('/api/monthly-tests/save', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = req.body ?? {};
    const className = sanitizeStr(String(body.className || ''), 60);
    if (!className) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    if (!canEditMonthlyTests(req.authUser!, className)) {
      res.status(403).json({ error: 'You do not have permission to edit monthly test marks for this class.' });
      return;
    }

    const session = sanitizeStr(String(body.session || '2026-27'), 20);
    const monthKey = sanitizeStr(String(body.monthKey || ''), 10);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      res.status(400).json({ error: 'Valid monthKey (YYYY-MM) is required.' });
      return;
    }
    const testDay: MonthlyTestDay = String(body.testDay) === '15' ? '15' : '1';
    const section = sanitizeStr(String(body.section || 'A'), 10).toUpperCase();
    const subjects = Array.isArray(body.subjects) ? body.subjects.map((s: unknown) => String(s)) : [];
    const rows = Array.isArray(body.rows)
      ? (body.rows as Array<{
          studentId: string;
          studentName: string;
          admissionNo?: string;
          rollNo: string;
          teacherRemarks?: string;
          subjectMarks: Record<string, SubjectTestMarkValue>;
        }>)
      : [];

    const canBypassFinalized =
      req.authUser!.role === 'super_admin' || Boolean(req.authUser!.isDirectorOrPrincipal);

    const saved = await saveMonthlyTestAndMarks({
      session,
      monthKey,
      testDay,
      customTestDate: body.customTestDate ? String(body.customTestDate) : undefined,
      className,
      section,
      subjects,
      rows,
      actorName: req.authUser!.name,
      canBypassFinalized,
    });

    await appendActivityLog(
      req.authUser!.name,
      'Saved Monthly Test Marks',
      'Examinations',
      `${className}-${section} · ${monthKey} (${testDay === '1' ? '1 Tarik' : '15 Tarik'}): ${saved.marks.length} student(s) saved.`
    );

    res.json(saved);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/finalized|Invalid mark|Please select/i.test(msg)) {
      res.status(400).json({ error: msg });
      return;
    }
    sendRouteError(res, 'POST /api/monthly-tests/save', err);
  }
});

app.post('/api/monthly-tests/finalize', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const isApprover =
      req.authUser!.role === 'super_admin' ||
      Boolean(req.authUser!.isDirectorOrPrincipal) ||
      hasUserPermission(req.authUser!, 'approve') ||
      hasUserPermission(req.authUser!, 'manage_exams');
    if (!isApprover) {
      res.status(403).json({ error: 'Only Principal, Director, or Exam Controller can finalize or reopen tests.' });
      return;
    }
    const testId = sanitizeStr(String(req.body?.testId || ''), 120);
    const finalize = Boolean(req.body?.finalize);
    if (!testId) {
      res.status(400).json({ error: 'testId is required.' });
      return;
    }
    const test = await setMonthlyTestFinalized({
      testId,
      finalize,
      actorName: req.authUser!.name,
    });
    await appendActivityLog(
      req.authUser!.name,
      finalize ? 'Finalized Monthly Test' : 'Reopened Monthly Test',
      'Examinations',
      `${test.className}-${test.section} · ${test.monthKey} (${test.testDay} Tarik)`
    );
    res.json({ test });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/Cannot finalize|Save the monthly test/i.test(msg)) {
      res.status(400).json({ error: msg });
      return;
    }
    sendRouteError(res, 'POST /api/monthly-tests/finalize', err);
  }
});

app.get('/api/monthly-tests/compare', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const session = sanitizeStr(String(req.query?.session || '2026-27'), 20);
    const monthKey = sanitizeStr(String(req.query?.monthKey || todayIsoDate().slice(0, 7)), 10);
    const className = sanitizeStr(String(req.query?.className || ''), 60);
    const section = sanitizeStr(String(req.query?.section || 'A'), 10).toUpperCase();
    if (!/^\d{4}-\d{2}$/.test(monthKey) || !className) {
      res.status(400).json({ error: 'Valid monthKey (YYYY-MM) and className are required.' });
      return;
    }
    const result = await getMonthlyTestComparison({ session, monthKey, className, section });
    res.json(result);
  } catch (err) {
    sendRouteError(res, 'GET /api/monthly-tests/compare', err);
  }
});

// Catch unknown API endpoints with JSON 404 instead of SPA HTML
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global JSON error handler for all /api routes & middleware (never return Express HTML stack traces)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const errObj = err as {
    type?: string;
    status?: number;
    statusCode?: number;
    name?: string;
  } | null;
  const status = Number(errObj?.status || errObj?.statusCode || 0);
  if (
    errObj?.type === 'entity.too.large' ||
    errObj?.name === 'PayloadTooLargeError' ||
    status === 413
  ) {
    res.status(413).json({
      error: 'Uploaded file or request is too large (max 15MB). Please reduce the size and try again.',
    });
    return;
  }
  if (err instanceof SyntaxError || errObj?.type === 'entity.parse.failed' || status === 400) {
    res.status(400).json({ error: 'Invalid request data format.' });
    return;
  }
  if (err instanceof SupabaseConfigError) {
    res.status(503).json({ error: err.message });
    return;
  }
  console.error('Unhandled API middleware error:', err);
  res.status(status >= 400 && status < 600 ? status : 500).json({
    error: 'Unexpected server error while processing your request. Please try again.',
  });
});

export default apiApp;

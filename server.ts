import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  ActivityLogRecord,
  AttendanceRecord,
  AuthUser,
  clampNum,
  ClassAdminAccount,
  computeResultTotals,
  DEFAULT_SCHOOL_SETTINGS,
  DEFAULT_SUBJECT_NAMES,
  ExaminationRecord,
  isWithinAttendanceWindow,
  normalizeClassName,
  ResultCardRecord,
  sanitizeStr,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  SubjectMark,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
  UserRole,
} from './src/types/school.ts';

interface StoredSuperAdmin {
  id: string;
  username: string;
  name: string;
  passwordHash: string;
  updatedAt: string;
}

interface StoredClassAdmin extends ClassAdminAccount {
  passwordHash: string;
}

interface ServerDatabase {
  superAdmin: StoredSuperAdmin;
  classAdmins: StoredClassAdmin[];
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  logs: ActivityLogRecord[];
}

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'school-db.json');
const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

const DEFAULT_SUPER_ADMIN_USERNAME =
  (process.env.SUPER_ADMIN_USERNAME && process.env.SUPER_ADMIN_USERNAME.trim().toLowerCase()) ||
  'shamshad';
const DEFAULT_SUPER_ADMIN_NAME = 'Shamshad Ansari';

function makeSafeId(prefix: string): string {
  const rand = crypto.randomBytes(5).toString('hex');
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

function nowLabel(): string {
  return new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function constantTimeCompareStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  username: string;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = {
    ...payload,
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

function createInitialDb(): ServerDatabase {
  const envPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
  return {
    superAdmin: {
      id: 'super_admin_primary',
      username: DEFAULT_SUPER_ADMIN_USERNAME,
      name: DEFAULT_SUPER_ADMIN_NAME,
      passwordHash: envPass ? hashPassword(envPass) : '',
      updatedAt: nowLabel(),
    },
    classAdmins: [],
    settings: {
      id: 'settings_default',
      ownerId: 'super_admin_primary',
      ...DEFAULT_SCHOOL_SETTINGS,
      createdAt: nowLabel(),
      updatedAt: nowLabel(),
    },
    classes: [],
    students: [],
    teachers: [],
    teacherAttendance: [],
    exams: [
      {
        id: 'exm_middle_exam',
        ownerId: 'super_admin_primary',
        name: 'Middle Examination',
        session: '2026-27',
        examDate: '2026-08-15',
        classesScope: 'All Classes',
        status: 'Upcoming',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      },
      {
        id: 'exm_half_yearly',
        ownerId: 'super_admin_primary',
        name: 'Half Yearly Examination',
        session: '2026-27',
        examDate: '2026-10-15',
        classesScope: 'All Classes',
        status: 'Upcoming',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      },
      {
        id: 'exm_final_year',
        ownerId: 'super_admin_primary',
        name: 'Final Year Examination',
        session: '2026-27',
        examDate: '2027-03-15',
        classesScope: 'All Classes',
        status: 'Upcoming',
        createdAt: nowLabel(),
        updatedAt: nowLabel(),
      },
    ],
    results: [],
    attendance: [],
    logs: [],
  };
}

function loadDb(): ServerDatabase {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const fresh = createInitialDb();
      saveDb(fresh);
      return fresh;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerDatabase>;
    const base = createInitialDb();
    const loadedExams =
      Array.isArray(parsed.exams) && parsed.exams.length > 0 ? [...parsed.exams] : base.exams;
    if (
      loadedExams.length === 2 &&
      loadedExams.some((e) => e.id === 'exm_half_yearly') &&
      loadedExams.some((e) => e.id === 'exm_final_year') &&
      !loadedExams.some((e) => /middle/i.test(e.name))
    ) {
      loadedExams.unshift(base.exams[0]);
    }
    return {
      superAdmin: { ...base.superAdmin, ...(parsed.superAdmin ?? {}) },
      classAdmins: Array.isArray(parsed.classAdmins) ? parsed.classAdmins : [],
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      classes: Array.isArray(parsed.classes) ? parsed.classes : [],
      students: Array.isArray(parsed.students) ? parsed.students : [],
      teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
      teacherAttendance: Array.isArray(parsed.teacherAttendance) ? parsed.teacherAttendance : [],
      exams: loadedExams,
      results: Array.isArray(parsed.results) ? parsed.results : [],
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch (err) {
    console.error('Failed to read school-db.json, initializing fresh database:', err);
    return createInitialDb();
  }
}

function saveDb(dbToSave: ServerDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dbToSave, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

let db: ServerDatabase = loadDb();

function appendLog(actorName: string, action: string, module: string, details: string): void {
  const entry: ActivityLogRecord = {
    id: makeSafeId('log'),
    ownerId: 'system',
    actorName: sanitizeStr(actorName, 80) || 'Admin',
    action: sanitizeStr(action, 80) || 'Updated',
    module: sanitizeStr(module, 40) || 'System',
    details: sanitizeStr(details, 300) || 'Action recorded',
    createdAt: nowLabel(),
  };
  db.logs = [entry, ...db.logs].slice(0, 200);
}

function hasConfiguredSuperAdminPassword(): boolean {
  return Boolean(db.superAdmin.passwordHash || process.env.SUPER_ADMIN_PASSWORD?.trim());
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

function resolveUserFromToken(tokenPayload: TokenPayload): AuthUser | null {
  if (tokenPayload.role === 'super_admin' && tokenPayload.sub === db.superAdmin.id) {
    return {
      id: db.superAdmin.id,
      username: db.superAdmin.username,
      name: db.superAdmin.name,
      role: 'super_admin',
      assignedClass: 'ALL',
      classTeacherName: db.superAdmin.name,
    };
  }
  if (tokenPayload.role === 'class_admin') {
    const admin = db.classAdmins.find((a) => a.id === tokenPayload.sub && a.active);
    if (!admin) return null;
    return {
      id: admin.id,
      username: admin.username,
      name: admin.name,
      role: 'class_admin',
      assignedClass: admin.assignedClass,
      classTeacherName: admin.classTeacherName,
    };
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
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
  const user = resolveUserFromToken(payload);
  if (!user) {
    res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin access is required for this action.' });
    return;
  }
  next();
}

function isClassAllowedForUser(user: AuthUser, targetClass: string): boolean {
  if (user.role === 'super_admin') return true;
  return normalizeClassName(user.assignedClass) === normalizeClassName(targetClass);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[2] };
}

const app = express();
app.use(express.json({ limit: '15mb' }));

// ---------- PUBLIC LANDING ROUTES (NO PII / NO AUTH SECRETS) ----------

app.get('/api/public/overview', (_req, res) => {
  const totalStudents = Math.max(db.students.length, db.results.length);
  const totalTeachers = db.teachers.length;
  const classNames =
    db.classes.length > 0
      ? [...db.classes].sort((a, b) => a.order - b.order).map((c) => c.name)
      : [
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
  const passedCount = db.results.filter((r) => r.status === 'Pass').length;
  const passRate =
    db.results.length > 0 ? Math.round((passedCount / db.results.length) * 100) : 100;

  res.json({
    settings: {
      schoolName: db.settings.schoolName,
      shortName: db.settings.shortName,
      motto: db.settings.motto,
      affiliationNo: db.settings.affiliationNo,
      address: db.settings.address,
      defaultSession: db.settings.defaultSession,
      defaultExam: db.settings.defaultExam,
      passPercentage: db.settings.passPercentage,
    },
    stats: {
      totalStudents,
      totalTeachers,
      totalClasses: classNames.length,
      totalResults: db.results.length,
      passRate,
    },
    classes: classNames,
    exams: db.exams.map((ex) => ({
      id: ex.id,
      name: ex.name,
      session: ex.session,
      examDate: ex.examDate,
      classesScope: ex.classesScope,
      status: ex.status,
    })),
  });
});

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', (_req, res) => {
  const needsSetup = !hasConfiguredSuperAdminPassword();
  res.json({
    needsSuperAdminSetup: needsSetup,
    defaultUsername: needsSetup ? db.superAdmin.username : '',
    defaultName: needsSetup ? db.superAdmin.name : '',
    schoolName: db.settings.schoolName,
  });
});

app.post('/api/auth/setup-super-admin', (req, res) => {
  if (hasConfiguredSuperAdminPassword()) {
    res.status(403).json({ error: 'Super Admin account is already configured.' });
    return;
  }
  const username = sanitizeStr(String(req.body?.username || DEFAULT_SUPER_ADMIN_USERNAME), 50).toLowerCase();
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

  db.superAdmin = {
    id: 'super_admin_primary',
    username,
    name: name || DEFAULT_SUPER_ADMIN_NAME,
    passwordHash: hashPassword(password),
    updatedAt: nowLabel(),
  };
  appendLog(db.superAdmin.name, 'Super Admin Setup', 'Security', `Super Admin account (${username}) initialized.`);
  saveDb(db);

  const user: AuthUser = {
    id: db.superAdmin.id,
    username: db.superAdmin.username,
    name: db.superAdmin.name,
    role: 'super_admin',
    assignedClass: 'ALL',
    classTeacherName: db.superAdmin.name,
  };
  const token = signToken({ sub: user.id, role: 'super_admin', username: user.username });
  res.json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  if (!hasConfiguredSuperAdminPassword()) {
    res.status(400).json({ error: 'Please complete first-time Super Admin setup first.' });
    return;
  }
  const username = sanitizeStr(String(req.body?.username || ''), 50).toLowerCase();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  if (username === db.superAdmin.username.toLowerCase()) {
    let valid = false;
    if (db.superAdmin.passwordHash) {
      valid = verifyPasswordHash(password, db.superAdmin.passwordHash);
    } else if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
      valid = constantTimeCompareStr(password, process.env.SUPER_ADMIN_PASSWORD.trim());
    }
    if (!valid) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    const user: AuthUser = {
      id: db.superAdmin.id,
      username: db.superAdmin.username,
      name: db.superAdmin.name,
      role: 'super_admin',
      assignedClass: 'ALL',
      classTeacherName: db.superAdmin.name,
    };
    const token = signToken({ sub: user.id, role: 'super_admin', username: user.username });
    appendLog(user.name, 'Signed In', 'Auth', `Super Admin (${user.username}) signed in.`);
    saveDb(db);
    res.json({ token, user });
    return;
  }

  const admin = db.classAdmins.find((a) => a.username.toLowerCase() === username);
  if (!admin || !admin.active || !verifyPasswordHash(password, admin.passwordHash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  const user: AuthUser = {
    id: admin.id,
    username: admin.username,
    name: admin.name,
    role: 'class_admin',
    assignedClass: admin.assignedClass,
    classTeacherName: admin.classTeacherName,
  };
  const token = signToken({ sub: user.id, role: 'class_admin', username: user.username });
  appendLog(
    user.classTeacherName || user.name,
    'Signed In',
    'Auth',
    `Class Admin (${user.username} - ${user.assignedClass}) signed in.`
  );
  saveDb(db);
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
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

  if (user.role === 'super_admin') {
    let valid = false;
    if (db.superAdmin.passwordHash) {
      valid = verifyPasswordHash(currentPassword, db.superAdmin.passwordHash);
    } else if (process.env.SUPER_ADMIN_PASSWORD?.trim()) {
      valid = constantTimeCompareStr(currentPassword, process.env.SUPER_ADMIN_PASSWORD.trim());
    }
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.superAdmin.passwordHash = hashPassword(newPassword);
    db.superAdmin.updatedAt = nowLabel();
    appendLog(user.name, 'Changed Password', 'Profile', 'Super Admin updated account password.');
    saveDb(db);
    res.json({ ok: true });
    return;
  }

  const idx = db.classAdmins.findIndex((a) => a.id === user.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Admin profile not found.' });
    return;
  }
  if (!verifyPasswordHash(currentPassword, db.classAdmins[idx].passwordHash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.classAdmins[idx].passwordHash = hashPassword(newPassword);
  db.classAdmins[idx].updatedAt = nowLabel();
  appendLog(
    user.classTeacherName || user.name,
    'Changed Password',
    'Profile',
    `Class Admin (${user.username}) updated their password.`
  );
  saveDb(db);
  res.json({ ok: true });
});

// ---------- CLASS ADMINS (SUPER ADMIN ONLY) ----------

app.get('/api/admins', requireAuth, requireSuperAdmin, (_req, res) => {
  res.json({ classAdmins: db.classAdmins.map(toPublicClassAdmin) });
});

app.post('/api/admins', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const username = sanitizeStr(String(req.body?.username || ''), 50).toLowerCase();
  const password = String(req.body?.password || '');
  const classTeacherName = sanitizeStr(String(req.body?.classTeacherName || req.body?.name || ''), 100);
  const assignedClass = normalizeClassName(String(req.body?.assignedClass || 'CLASS 1'));

  if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Username must be at least 3 chars (letters, numbers, ., _, -).' });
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
  if (
    username === db.superAdmin.username.toLowerCase() ||
    db.classAdmins.some((a) => a.username.toLowerCase() === username)
  ) {
    res.status(409).json({ error: `Username "${username}" is already in use.` });
    return;
  }

  const record: StoredClassAdmin = {
    id: makeSafeId('adm'),
    username,
    name: classTeacherName,
    assignedClass,
    classTeacherName,
    active: true,
    passwordHash: hashPassword(password),
    createdAt: nowLabel(),
    updatedAt: nowLabel(),
  };
  db.classAdmins = [record, ...db.classAdmins];
  appendLog(
    req.authUser!.name,
    'Created Class Admin',
    'Super Admin',
    `Assigned ${classTeacherName} (${username}) as Admin for ${assignedClass}.`
  );
  saveDb(db);
  res.json({ admin: toPublicClassAdmin(record) });
});

app.put('/api/admins/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const idx = db.classAdmins.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Class Admin not found.' });
    return;
  }
  const existing = db.classAdmins[idx];
  const nextUsername =
    req.body?.username !== undefined
      ? sanitizeStr(String(req.body.username), 50).toLowerCase()
      : existing.username;
  if (!nextUsername || nextUsername.length < 3 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
    res
      .status(400)
      .json({ error: 'Username must be at least 3 chars (letters, numbers, ., _, -).' });
    return;
  }
  if (
    nextUsername !== existing.username.toLowerCase() &&
    (nextUsername === db.superAdmin.username.toLowerCase() ||
      db.classAdmins.some((a) => a.id !== existing.id && a.username.toLowerCase() === nextUsername))
  ) {
    res.status(409).json({ error: `Username "${nextUsername}" is already in use.` });
    return;
  }

  const classTeacherName = sanitizeStr(
    String(req.body?.classTeacherName ?? existing.classTeacherName),
    100
  );
  const assignedClass = normalizeClassName(String(req.body?.assignedClass ?? existing.assignedClass));
  const active = req.body?.active !== undefined ? Boolean(req.body.active) : existing.active;
  const newPassword = req.body?.password ? String(req.body.password) : '';

  if (newPassword && (newPassword.length < 6 || newPassword.length > 128)) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  db.classAdmins[idx] = {
    ...existing,
    username: nextUsername,
    name: classTeacherName || existing.name,
    classTeacherName: classTeacherName || existing.classTeacherName,
    assignedClass,
    active,
    passwordHash: newPassword ? hashPassword(newPassword) : existing.passwordHash,
    updatedAt: nowLabel(),
  };
  appendLog(
    req.authUser!.name,
    'Updated Class Admin',
    'Super Admin',
    `Updated Class Admin @${db.classAdmins[idx].username} (${assignedClass}).`
  );
  saveDb(db);
  res.json({ admin: toPublicClassAdmin(db.classAdmins[idx]) });
});

app.delete('/api/admins/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const target = db.classAdmins.find((a) => a.id === id);
  if (!target) {
    res.status(404).json({ error: 'Class Admin not found.' });
    return;
  }
  db.classAdmins = db.classAdmins.filter((a) => a.id !== id);
  appendLog(
    req.authUser!.name,
    'Removed Class Admin',
    'Super Admin',
    `Deleted Class Admin ${target.username} (${target.assignedClass}).`
  );
  saveDb(db);
  res.json({ ok: true });
});

// ---------- BOOTSTRAP ----------

app.get('/api/school/bootstrap', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isSuper = user.role === 'super_admin';
  const assignedNorm = normalizeClassName(user.assignedClass);

  const scopedStudents = isSuper
    ? db.students
    : db.students.filter((s) => normalizeClassName(s.className) === assignedNorm);
  const scopedResults = isSuper
    ? db.results
    : db.results.filter((r) => normalizeClassName(r.className) === assignedNorm);

  const attendanceRoster = db.students.map((s) => ({
    id: s.id,
    name: s.name,
    className: s.className,
    section: s.section,
    rollNo: s.rollNo,
  }));

  res.json({
    settings: db.settings,
    classes: db.classes,
    students: scopedStudents,
    attendanceRoster,
    teachers: db.teachers,
    teacherAttendance: db.teacherAttendance,
    exams: db.exams,
    results: scopedResults,
    attendance: db.attendance,
    logs: isSuper
      ? db.logs
      : db.logs.filter((l) => l.actorName === user.name || l.actorName === user.classTeacherName),
    classAdmins: isSuper ? db.classAdmins.map(toPublicClassAdmin) : [],
  });
});

// ---------- SETTINGS ----------

app.put('/api/settings', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const data = req.body ?? {};
  const startTime = /^\d{2}:\d{2}$/.test(String(data.attendanceStartTime || ''))
    ? String(data.attendanceStartTime)
    : db.settings.attendanceStartTime;
  const endTime = /^\d{2}:\d{2}$/.test(String(data.attendanceEndTime || ''))
    ? String(data.attendanceEndTime)
    : db.settings.attendanceEndTime;

  db.settings = {
    ...db.settings,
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
        : db.settings.attendanceTimeEnabled,
    updatedAt: nowLabel(),
  };
  appendLog(
    req.authUser!.name,
    'Updated Settings',
    'Super Admin',
    `Saved school settings & attendance window (${startTime} - ${endTime}).`
  );
  saveDb(db);
  res.json({ settings: db.settings });
});

// ---------- CLASSES ----------

app.post('/api/classes', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const data = req.body ?? {};
  const existingId = data.id ? String(data.id) : null;
  const id = existingId || makeSafeId('cls');
  const prev = existingId ? db.classes.find((c) => c.id === existingId) : undefined;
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
    defaultSubjects,
    classTeacher: sanitizeStr(data.classTeacher, 100),
    createdAt: prev?.createdAt ?? nowLabel(),
    updatedAt: nowLabel(),
  };

  db.classes = existingId
    ? db.classes.map((c) => (c.id === id ? record : c))
    : [...db.classes, record];
  db.classes.sort((a, b) => a.order - b.order);
  appendLog(
    req.authUser!.name,
    existingId ? 'Updated Class' : 'Created Class',
    'Classes',
    `${existingId ? 'Updated' : 'Added'} class ${record.name}`
  );
  saveDb(db);
  res.json({ schoolClass: record });
});

app.delete('/api/classes/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const target = db.classes.find((c) => c.id === req.params.id);
  db.classes = db.classes.filter((c) => c.id !== req.params.id);
  if (target) {
    appendLog(req.authUser!.name, 'Deleted Class', 'Classes', `Removed class ${target.name}`);
  }
  saveDb(db);
  res.json({ ok: true });
});

// ---------- STUDENTS ----------

app.post('/api/students', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const data = req.body ?? {};
  const existingId = data.id ? String(data.id) : null;
  const targetClass = normalizeClassName(String(data.className || user.assignedClass || 'CLASS 1'));

  if (!isClassAllowedForUser(user, targetClass)) {
    res.status(403).json({
      error: `You can only manage students in your assigned class (${user.assignedClass}).`,
    });
    return;
  }

  const prev = existingId ? db.students.find((s) => s.id === existingId) : undefined;
  if (prev && !isClassAllowedForUser(user, prev.className)) {
    res.status(403).json({ error: 'Cannot edit a student from another class.' });
    return;
  }

  const id = existingId || makeSafeId('stu');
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
    session: sanitizeStr(data.session, 30) || db.settings.defaultSession || '2026-27',
    status: data.status === 'Inactive' ? 'Inactive' : 'Active',
    createdAt: prev?.createdAt ?? nowLabel(),
    updatedAt: nowLabel(),
  };

  if (!record.name) {
    res.status(400).json({ error: 'Student name is required.' });
    return;
  }

  db.students = existingId
    ? db.students.map((s) => (s.id === id ? record : s))
    : [record, ...db.students];

  appendLog(
    user.name,
    existingId ? 'Updated Student' : 'Added Student',
    'Students',
    `${existingId ? 'Updated' : 'Enrolled'} ${record.name} (${record.className})`
  );
  saveDb(db);
  res.json({ student: record });
});

app.post('/api/students/bulk', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const items: unknown[] = Array.isArray(req.body?.students) ? req.body.students : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'No student rows provided to import.' });
    return;
  }

  const imported: StudentRecord[] = [];
  let skippedOtherClass = 0;

  for (const raw of items.slice(0, 500)) {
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
      rollNo: sanitizeStr(String(item.rollNo || String(imported.length + 1).padStart(2, '0')), 20),
      admissionNo: sanitizeStr(String(item.admissionNo || ''), 40),
      fatherName: sanitizeStr(String(item.fatherName || ''), 120),
      motherName: sanitizeStr(String(item.motherName || ''), 120),
      phone: sanitizeStr(String(item.phone || ''), 25),
      gender,
      session: sanitizeStr(String(item.session || db.settings.defaultSession || '2026-27'), 30),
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

  db.students = [...imported, ...db.students];
  appendLog(
    user.name,
    'Bulk Imported Students',
    'Students',
    `Imported ${imported.length} students across ${new Set(imported.map((s) => s.className)).size} class(es).`
  );
  saveDb(db);
  res.json({ importedCount: imported.length, skippedOtherClass, students: imported });
});

app.delete('/api/students/:id', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const target = db.students.find((s) => s.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (!isClassAllowedForUser(user, target.className)) {
    res.status(403).json({ error: 'Cannot delete a student from another class.' });
    return;
  }
  db.students = db.students.filter((s) => s.id !== req.params.id);
  appendLog(user.name, 'Deleted Student', 'Students', `Removed student ${target.name} (${target.className})`);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- TEACHERS (SUPER ADMIN ONLY FOR WRITE + PHOTO) ----------

app.post('/api/teachers', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const data = req.body ?? {};
  const existingId = data.id ? String(data.id) : null;
  const prev = existingId ? db.teachers.find((t) => t.id === existingId) : undefined;
  const id = existingId || makeSafeId('tch');

  let photoDataUrl = prev?.photoDataUrl ?? '';
  if (typeof data.photoDataUrl === 'string') {
    if (data.photoDataUrl === '') {
      photoDataUrl = '';
    } else {
      const parsed = parseImageDataUrl(data.photoDataUrl);
      if (!parsed || data.photoDataUrl.length > 2_500_000) {
        res.status(400).json({ error: 'Teacher photo must be a valid JPEG, PNG, or WebP image under 2MB.' });
        return;
      }
      photoDataUrl = data.photoDataUrl;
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
    status: data.status === 'On Leave' || data.status === 'Inactive' ? data.status : 'Active',
    createdAt: prev?.createdAt ?? nowLabel(),
    updatedAt: nowLabel(),
  };

  if (!record.name) {
    res.status(400).json({ error: 'Teacher name is required.' });
    return;
  }

  db.teachers = existingId
    ? db.teachers.map((t) => (t.id === id ? record : t))
    : [record, ...db.teachers];

  appendLog(
    req.authUser!.name,
    existingId ? 'Updated Teacher' : 'Added Teacher',
    'Teachers',
    `${existingId ? 'Updated' : 'Registered'} teacher ${record.name}${photoDataUrl ? ' (with verified photo)' : ''}`
  );
  saveDb(db);
  res.json({ teacher: record });
});

app.delete('/api/teachers/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const target = db.teachers.find((t) => t.id === req.params.id);
  db.teachers = db.teachers.filter((t) => t.id !== req.params.id);
  if (target) {
    appendLog(req.authUser!.name, 'Deleted Teacher', 'Teachers', `Removed teacher ${target.name}`);
  }
  saveDb(db);
  res.json({ ok: true });
});

// ---------- EXAMS ----------

app.post('/api/exams', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const data = req.body ?? {};
  const existingId = data.id ? String(data.id) : null;
  const prev = existingId ? db.exams.find((e) => e.id === existingId) : undefined;
  const id = existingId || makeSafeId('exm');

  const record: ExaminationRecord = {
    id,
    ownerId: req.authUser!.id,
    name: sanitizeStr(data.name, 140),
    session: sanitizeStr(data.session, 30) || db.settings.defaultSession || '2026-27',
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

  db.exams = existingId ? db.exams.map((e) => (e.id === id ? record : e)) : [...db.exams, record];
  db.exams.sort((a, b) => a.examDate.localeCompare(b.examDate));
  appendLog(
    req.authUser!.name,
    existingId ? 'Updated Examination' : 'Scheduled Examination',
    'Examinations',
    `${existingId ? 'Updated' : 'Scheduled'} ${record.name}`
  );
  saveDb(db);
  res.json({ exam: record });
});

app.delete('/api/exams/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const target = db.exams.find((e) => e.id === req.params.id);
  db.exams = db.exams.filter((e) => e.id !== req.params.id);
  if (target) {
    appendLog(req.authUser!.name, 'Deleted Examination', 'Examinations', `Deleted exam ${target.name}`);
  }
  saveDb(db);
  res.json({ ok: true });
});

// ---------- RESULTS ----------

app.post('/api/results', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const data = req.body ?? {};
  const existingId = data.id ? String(data.id) : null;
  const targetClass = normalizeClassName(String(data.className || user.assignedClass || 'CLASS 1'));

  if (!isClassAllowedForUser(user, targetClass)) {
    res.status(403).json({
      error: `You can only create or edit results for your assigned class (${user.assignedClass}).`,
    });
    return;
  }

  const prev = existingId ? db.results.find((r) => r.id === existingId) : undefined;
  if (prev && !isClassAllowedForUser(user, prev.className)) {
    res.status(403).json({ error: 'Cannot edit a result from another class.' });
    return;
  }

  const id = existingId || makeSafeId('res');
  const rawSubjects: unknown[] = Array.isArray(data.subjects) ? data.subjects : [];
  const cleanSubjects: SubjectMark[] = rawSubjects
    .slice(0, 25)
    .map((raw) => {
      const s = (raw ?? {}) as Record<string, unknown>;
      return {
        name: sanitizeStr(String(s.name || ''), 80) || 'Subject',
        maxMarks: clampNum(Number(s.maxMarks), 0, 1000),
        obtainedMarks: clampNum(Number(s.obtainedMarks), 0, 1000),
        remarks: sanitizeStr(String(s.remarks || ''), 120),
      };
    })
    .filter((s) => s.name.length > 0);

  if (cleanSubjects.length === 0) {
    cleanSubjects.push({ name: 'English', maxMarks: 100, obtainedMarks: 0, remarks: '' });
  }

  const computed = computeResultTotals(cleanSubjects, db.settings.passPercentage);

  const saved: ResultCardRecord = {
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
    session: sanitizeStr(data.session, 30) || db.settings.defaultSession || '2026-27',
    examName: sanitizeStr(data.examName, 140) || db.settings.defaultExam || 'HALF YEARLY EXAMINATION',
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

  if (!saved.studentName) {
    res.status(400).json({ error: 'Student name is required.' });
    return;
  }

  db.results = existingId ? db.results.map((r) => (r.id === id ? saved : r)) : [saved, ...db.results];
  appendLog(
    user.name,
    existingId ? 'Updated Result Card' : 'Created Result Card',
    'Results',
    `${existingId ? 'Updated' : 'Created'} result for ${saved.studentName} (${saved.className} - ${saved.grade} ${saved.status})`
  );
  saveDb(db);
  res.json({ result: saved });
});

app.delete('/api/results/:id', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const target = db.results.find((r) => r.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Result not found.' });
    return;
  }
  if (!isClassAllowedForUser(user, target.className)) {
    res.status(403).json({ error: 'Cannot delete a result from another class.' });
    return;
  }
  db.results = db.results.filter((r) => r.id !== req.params.id);
  appendLog(user.name, 'Deleted Result Card', 'Results', `Deleted result card of ${target.studentName}`);
  saveDb(db);
  res.json({ ok: true });
});

// ---------- CLASS STUDENT ATTENDANCE ----------

app.post('/api/attendance', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const data = req.body ?? {};
  const isEdit = Boolean(data.isEdit);
  const date = sanitizeStr(String(data.date || todayIsoDate()), 10);
  const className = normalizeClassName(String(data.className || 'CLASS 1'));
  const section = sanitizeStr(String(data.section || 'A'), 10).toUpperCase() || 'A';

  if (!isEdit || user.role !== 'super_admin') {
    const windowCheck = isWithinAttendanceWindow(
      db.settings.attendanceStartTime,
      db.settings.attendanceEndTime,
      db.settings.attendanceTimeEnabled
    );
    if (!windowCheck.open) {
      res.status(403).json({
        error: `Attendance is currently CLOSED. Allowed window is ${db.settings.attendanceStartTime} to ${db.settings.attendanceEndTime} (current time ${windowCheck.currentTime}).`,
      });
      return;
    }
  }

  const safeClass = className.replace(/[^a-zA-Z0-9]/g, '_');
  const safeSec = section.replace(/[^a-zA-Z0-9]/g, '_');
  const id = `att_${date}_${safeClass}_${safeSec}`;
  const prev = db.attendance.find((a) => a.id === id);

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

  db.attendance = prev
    ? db.attendance.map((a) => (a.id === id ? record : a))
    : [record, ...db.attendance];
  db.attendance.sort((a, b) => b.date.localeCompare(a.date));

  appendLog(
    user.name,
    prev ? 'Edited Attendance' : 'Saved Attendance',
    'Attendance',
    `${prev ? 'Edited' : 'Marked'} ${record.className}-${record.section} (${record.date}): ${presentCount}/${cleanEntries.length} Present`
  );
  saveDb(db);
  res.json({ record });
});

// ---------- TEACHER FACE VERIFICATION ATTENDANCE ----------

app.post('/api/verify-teacher-face', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const teacherId = sanitizeStr(String(req.body?.teacherId || ''), 128);
  const capturedImageBase64 = String(req.body?.capturedImageBase64 || '');
  const date = todayIsoDate();

  const windowCheck = isWithinAttendanceWindow(
    db.settings.attendanceStartTime,
    db.settings.attendanceEndTime,
    db.settings.attendanceTimeEnabled
  );
  if (!windowCheck.open) {
    res.status(403).json({
      error: `Attendance time is OFF. Allowed window: ${db.settings.attendanceStartTime} - ${db.settings.attendanceEndTime} (now ${windowCheck.currentTime}).`,
    });
    return;
  }

  const teacher = db.teachers.find((t) => t.id === teacherId);
  if (!teacher) {
    res.status(404).json({ error: 'Selected teacher not found.' });
    return;
  }
  if (!teacher.photoDataUrl) {
    res.status(400).json({
      error: 'Super Admin has not uploaded a registered reference photo for this teacher yet.',
    });
    return;
  }

  const existing = db.teacherAttendance.find((a) => a.date === date && a.teacherId === teacher.id);
  if (existing) {
    res.status(409).json({
      error: `${teacher.name}'s attendance is already marked for today (${existing.markedAt}). Use the Edit option to update.`,
      record: existing,
    });
    return;
  }

  const refImg = parseImageDataUrl(teacher.photoDataUrl);
  const liveImg = parseImageDataUrl(capturedImageBase64);
  if (!refImg || !liveImg || capturedImageBase64.length > 5_000_000) {
    res.status(400).json({ error: 'Invalid camera capture image. Please recapture and try again.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Secrets to enable face verification.',
    });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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

    const parsed = JSON.parse(response.text || '{}') as {
      matched?: boolean;
      confidence?: number;
      reason?: string;
    };
    const matched = Boolean(parsed.matched);
    const confidence = clampNum(Number(parsed.confidence) || 0, 0, 100);
    const reason = sanitizeStr(parsed.reason || '', 200) || (matched ? 'Face matched successfully.' : 'Face did not match.');

    if (!matched || confidence < 60) {
      res.json({ verified: false, confidence, reason });
      return;
    }

    const record: TeacherAttendanceRecord = {
      id: `tatt_${date}_${teacher.id}`,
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
    db.teacherAttendance = [record, ...db.teacherAttendance];
    appendLog(
      user.name,
      'Teacher Face Attendance',
      'Attendance',
      `Verified ${teacher.name} via face scan (${confidence}% match) and marked Present.`
    );
    saveDb(db);
    res.json({ verified: true, confidence, reason, record });
  } catch (err) {
    console.error('Face verification error:', err);
    res.status(502).json({ error: 'Face verification failed. Please ensure clear lighting and try again.' });
  }
});

app.put('/api/teacher-attendance/:id', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const idx = db.teacherAttendance.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Teacher attendance record not found.' });
    return;
  }
  const statusRaw = String(req.body?.status || 'Present');
  const status: 'Present' | 'Absent' | 'Late' =
    statusRaw === 'Absent' || statusRaw === 'Late' ? statusRaw : 'Present';

  db.teacherAttendance[idx] = {
    ...db.teacherAttendance[idx],
    status,
    editedAt: nowLabel(),
  };
  appendLog(
    user.name,
    'Edited Teacher Attendance',
    'Attendance',
    `Updated ${db.teacherAttendance[idx].teacherName} (${db.teacherAttendance[idx].date}) to ${status}.`
  );
  saveDb(db);
  res.json({ record: db.teacherAttendance[idx] });
});

// ---------- PDF / IMAGE STUDENT EXTRACTION ----------

app.post('/api/extract-students', requireAuth, async (req: AuthedRequest, res) => {
  const mimeType = String(req.body?.mimeType || '');
  const base64Data = String(req.body?.base64Data || '');
  const allowedMimes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

  if (!allowedMimes.includes(mimeType) || !base64Data || base64Data.length > 13_500_000) {
    res.status(400).json({
      error: 'Please upload a valid PDF, PNG, JPG, or WebP file under 10MB.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Secrets to extract students from PDF/Images.',
    });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text:
                'Extract ALL student records from this school document (PDF or image). ' +
                'The document may contain students from multiple different classes mixed together or grouped under class headings. ' +
                'Automatically detect the class name for every student (e.g. NURSERY, CLASS L.K.G, CLASS U.K.G, CLASS 1, CLASS 2, ..., CLASS 10) ' +
                'and fill all available fields: name, className, section (default A), rollNo, admissionNo, fatherName, motherName, phone, gender (Male/Female/Other). ' +
                'Return a clean JSON array of student objects.',
            },
            { inlineData: { mimeType, data: base64Data } },
          ],
        },
      ],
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

    const parsed = JSON.parse(response.text || '[]') as Array<Record<string, unknown>>;
    const normalized = (Array.isArray(parsed) ? parsed : [])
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

// ---------- SAMPLE SEED / RESET ----------

app.post('/api/admin/seed-sample', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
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
    { rollNo: '01', name: 'TAIBA PARWEEN', className: 'CLASS 1', section: 'A', fatherName: 'Md. Shamim Ansari', motherName: 'Rukhsar Khatoon', marks: [98, 99, 100, 98, 99, 98, 99, 99] },
    { rollNo: '02', name: 'NIKHAT PARWEEN', className: 'CLASS 1', section: 'A', fatherName: 'Md. Rashid Alam', motherName: 'Shabnam Parween', marks: [88, 86, 90, 84, 87, 85, 86, 87] },
    { rollNo: '03', name: 'SANAYA NAAZ', className: 'CLASS 1', section: 'A', fatherName: 'Imran Khan', motherName: 'Farhana Naaz', marks: [76, 75, 78, 72, 76, 74, 78, 77] },
    { rollNo: '04', name: 'AARUSHI KHATOON', className: 'CLASS 1', section: 'A', fatherName: 'Aftab Alam', motherName: 'Nagma Khatoon', marks: [64, 68, 62, 67, 60, 68, 65, 66] },
    { rollNo: '05', name: 'ROHAN KUMAR', className: 'CLASS 1', section: 'A', fatherName: 'Rajesh Kumar', motherName: 'Sunita Devi', marks: [42, 30, 50, 44, 48, 52, 46, 40] },
    { rollNo: '01', name: 'Habiba Anjum', className: 'CLASS 3', section: 'B', fatherName: 'Salman Ansari', motherName: 'Saira Bano', marks: [94, 93, 95, 92, 95, 94, 94, 95] },
    { rollNo: '02', name: 'Aditya Kumar', className: 'CLASS 3', section: 'B', fatherName: 'Manoj Prasad', motherName: 'Kiran Devi', marks: [75, 72, 76, 70, 74, 73, 75, 74] },
    { rollNo: '03', name: 'Sahanwaj Ansari', className: 'CLASS 3', section: 'B', fatherName: 'Nizamuddin Ansari', motherName: 'Yasmin Khatoon', marks: [85, 88, 90, 82, 86, 84, 88, 89] },
  ];

  const subNames = ['English', 'Hindi', 'Maths', 'Sanskrit', 'Science', 'Social Science', 'Computer', 'G.K'];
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
      gender: rec.name === 'ROHAN KUMAR' || rec.name === 'Aditya Kumar' || rec.name === 'Sahanwaj Ansari' ? 'Male' : 'Female',
      session: db.settings.defaultSession || '2026-27',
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
    const totals = computeResultTotals(subjects, db.settings.passPercentage);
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
      session: db.settings.defaultSession || '2026-27',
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

  if (db.classes.length === 0) db.classes = sampleClasses;
  db.students = [...newStudents, ...db.students];
  db.results = [...newResults, ...db.results];
  db.settings.seeded = true;
  db.settings.updatedAt = nowLabel();
  appendLog(req.authUser!.name, 'Loaded Sample Data', 'Super Admin', 'Loaded starter classes, 8 students, and 8 results.');
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/reset-data', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
  const preservedSuper = db.superAdmin;
  const preservedAdmins = db.classAdmins;
  db = createInitialDb();
  db.superAdmin = preservedSuper;
  db.classAdmins = preservedAdmins;
  appendLog(req.authUser!.name, 'Reset School Data', 'Super Admin', 'Cleared all student, teacher, attendance, and result records.');
  saveDb(db);
  res.json({ ok: true });
});

// ================= STATIC / VITE MIDDLEWARE =================

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SV Gurukulam Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

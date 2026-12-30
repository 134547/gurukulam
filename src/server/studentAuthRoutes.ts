import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser, ResultCardRecord, StudentRecord } from '../types/school.ts';
import type {
  StudentAccountDirectoryEntry,
  StudentAchievementItem,
  StudentAttendanceLogItem,
  StudentAuthUser,
  StudentPortalFeeSummary,
  StudentPortalPayload,
} from '../types/studentAuth.ts';
import { buildDefaultStudentPassword, extractStudentFirstName } from '../types/studentAuth.ts';
import {
  getSettings,
  getStudentById,
  getUploadedPdfFile,
  listClassFees,
  listResults,
  listStudentAttendance,
  listStudentFees,
  listStudents,
  listUploadedPdfRecords,
  nowLabel,
  verifyPasswordHash,
} from '../db/schoolRepo.ts';
import { getStudentChatSettings, isChatEnabledForClass } from '../db/studentChatRepo.ts';
import { getModulePermissions } from '../db/modulePermissionsRepo.ts';
import { registerStudentChatRoutes } from './studentChatRoutes.ts';
import {
  getHostelData,
  getIdCardData,
  listAcademicCalendars,
  listHomeworkRecords,
  listTimetableSlots,
  mutateIdCardData,
} from '../db/erpRepo.ts';
import { isTursoConfigured } from '../db/tursoMedia.ts';
import { setStudentPhotoUrlInTurso } from '../db/tursoTables.ts';
import { listSchoolVideosFromTurso } from '../db/tursoVideos.ts';
import {
  decryptStoredStudentPassword,
  getStoredStudentAccountById,
  listStoredStudentAccounts,
  recordStudentLoginTimestamp,
  setStudentAccountPassword,
  syncStudentAccountsWithRoster,
  updateStudentProfileOverrides,
  type StoredStudentAccount,
} from '../db/studentAuthRepo.ts';
import {
  checkLoginLockout,
  clearLoginFailures,
  createRateLimiter,
  isTokenRevoked,
  recordLoginFailure,
  revokeTokenJti,
} from './securityMiddleware.ts';

const studentLoginRateLimiter = createRateLimiter({
  name: 'student-auth-strict',
  windowMs: 5 * 60 * 1000,
  max: 20,
  message: 'Too many student sign-in attempts from this network. Please wait a few minutes and try again.',
});
import { sanitizeIdCardData } from '../types/idCard.ts';
import type { AcademicCalendarEvent } from '../types/academicCalendar.ts';

interface AuthedStaffReq extends Request {
  authUser?: AuthUser;
}

interface StudentTokenClaims {
  sub: string;
  jti?: string;
  username: string;
  exp: number;
  accountType: 'student';
}

interface StudentAuthedReq extends Request {
  studentAuth?: {
    studentId: string;
    username: string;
    jti?: string;
    exp: number;
  };
}

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeClassKey(val: string): string {
  return String(val || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function normalizeLoginUsername(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isSuperActor(user: AuthUser): boolean {
  return user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
}

function getActorAllowedClasses(user: AuthUser): 'ALL' | string[] {
  if (isSuperActor(user)) return 'ALL';
  const list = new Set<string>();
  const single = String(user.assignedClass || '').trim();
  if (single && normalizeClassKey(single) !== 'ALL') {
    list.add(single);
  }
  if (Array.isArray(user.assignedClasses)) {
    for (const c of user.assignedClasses) {
      const cleaned = String(c || '').trim();
      if (cleaned && normalizeClassKey(cleaned) === 'ALL') return 'ALL';
      if (cleaned) list.add(cleaned);
    }
  }
  if (Array.isArray(user.permissions) && user.permissions.includes('manage_school')) {
    return 'ALL';
  }
  if (single && normalizeClassKey(single) === 'ALL' && Array.isArray(user.permissions) && user.permissions.includes('manage_students')) {
    return 'ALL';
  }
  return Array.from(list);
}

function canActorAccessStudentUsers(user: AuthUser): boolean {
  const scope = getActorAllowedClasses(user);
  if (scope === 'ALL') return true;
  if (scope.length > 0) return true;
  return (
    user.role === 'class_admin' ||
    (Array.isArray(user.permissions) && user.permissions.includes('manage_students'))
  );
}

function canActorAccessClass(user: AuthUser, className: string): boolean {
  const scope = getActorAllowedClasses(user);
  if (scope === 'ALL') return true;
  if (scope.length === 0) return false;
  const target = normalizeClassKey(className);
  return scope.some((c) => normalizeClassKey(c) === target);
}

function mergeStudentProfile(
  base: StudentRecord,
  account: StoredStudentAccount | null,
  idCardPhoto: string
): StudentRecord {
  const ov = account?.profileOverrides;
  const resolvedPhoto = idCardPhoto || base.photoDataUrl || '';
  return {
    ...base,
    phone: ov?.phone !== undefined ? ov.phone : base.phone,
    bloodGroup: ov?.bloodGroup !== undefined ? ov.bloodGroup : base.bloodGroup,
    address: ov?.address !== undefined ? ov.address : base.address,
    dob: ov?.dob !== undefined ? ov.dob : base.dob,
    photoDataUrl: resolvedPhoto,
  };
}

function toStudentAuthUser(student: StudentRecord, account: StoredStudentAccount): StudentAuthUser {
  return {
    studentId: student.id,
    username: account.username,
    name: student.name,
    className: student.className,
    section: student.section,
    rollNo: student.rollNo,
    admissionNo: student.admissionNo,
    photoDataUrl: student.photoDataUrl || '',
    accountType: 'student',
    isCustomPassword: Boolean(account.isCustomPassword),
  };
}

function matchesStudentResult(res: ResultCardRecord, stu: StudentRecord): boolean {
  if (res.studentId && res.studentId === stu.id) return true;
  const resAdm = String(res.admissionNo || '').trim().toUpperCase();
  const stuAdm = String(stu.admissionNo || '').trim().toUpperCase();
  if (resAdm && stuAdm && resAdm === stuAdm) return true;
  const sameClass = normalizeClassKey(res.className) === normalizeClassKey(stu.className);
  const sameName = String(res.studentName || '').trim().toLowerCase() === String(stu.name || '').trim().toLowerCase();
  const sameRoll = String(res.rollNo || '').trim() !== '' && String(res.rollNo || '').trim() === String(stu.rollNo || '').trim();
  return sameClass && sameName && sameRoll;
}

function matchesUploadedPdfForStudent(
  pdf: {
    studentId?: string;
    resultId?: string;
    admissionNo?: string;
    className?: string;
    studentName?: string;
    rollNo?: string;
  },
  stu: StudentRecord,
  stuResultIds: Set<string>
): boolean {
  if (pdf.studentId && pdf.studentId === stu.id) return true;
  if (pdf.resultId && stuResultIds.has(pdf.resultId)) return true;
  const pdfAdm = String(pdf.admissionNo || '').trim().toUpperCase();
  const stuAdm = String(stu.admissionNo || '').trim().toUpperCase();
  if (pdfAdm && stuAdm && pdfAdm === stuAdm) return true;
  const sameClass = normalizeClassKey(pdf.className || '') === normalizeClassKey(stu.className);
  const sameName =
    String(pdf.studentName || '').trim().toLowerCase() === String(stu.name || '').trim().toLowerCase();
  const sameRoll =
    String(pdf.rollNo || '').trim() !== '' &&
    String(pdf.rollNo || '').trim() === String(stu.rollNo || '').trim();
  return sameClass && sameName && sameRoll;
}

function computeAchievements(
  student: StudentRecord,
  studentResults: ResultCardRecord[],
  allResults: ResultCardRecord[],
  attendancePct: number,
  attendanceTotal: number
): StudentAchievementItem[] {
  const items: StudentAchievementItem[] = [];

  for (const r of studentResults) {
    const peers = allResults.filter(
      (p) =>
        normalizeClassKey(p.className) === normalizeClassKey(r.className) &&
        String(p.examName || '').trim().toLowerCase() === String(r.examName || '').trim().toLowerCase() &&
        String(p.session || '').trim().toLowerCase() === String(r.session || '').trim().toLowerCase()
    );
    const sorted = [...peers].sort((a, b) => (b.percentage || 0) - (a.percentage || 0));
    const rankIdx = sorted.findIndex((p) => p.id === r.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : 0;

    if (rank === 1 && peers.length >= 2) {
      items.push({
        id: `rank1_${r.id}`,
        title: `1st Rank · ${r.examName}`,
        subtitle: `Top scorer in Class ${student.className} (${r.session})`,
        badge: 'Gold',
        metric: `${Number(r.percentage || 0).toFixed(1)}%`,
      });
    } else if (rank === 2 && peers.length >= 2) {
      items.push({
        id: `rank2_${r.id}`,
        title: `2nd Rank · ${r.examName}`,
        subtitle: `Second highest scorer in Class ${student.className} (${r.session})`,
        badge: 'Silver',
        metric: `${Number(r.percentage || 0).toFixed(1)}%`,
      });
    } else if (rank === 3 && peers.length >= 3) {
      items.push({
        id: `rank3_${r.id}`,
        title: `3rd Rank · ${r.examName}`,
        subtitle: `Third highest scorer in Class ${student.className} (${r.session})`,
        badge: 'Bronze',
        metric: `${Number(r.percentage || 0).toFixed(1)}%`,
      });
    }

    if (Number(r.percentage || 0) >= 85) {
      items.push({
        id: `distinction_${r.id}`,
        title: `Distinction Scholar · ${r.examName}`,
        subtitle: `Scored ${Number(r.percentage).toFixed(1)}% (Grade ${r.grade}) in ${r.session}`,
        badge: 'Merit',
        metric: `Grade ${r.grade}`,
      });
    } else if (r.status === 'Pass') {
      items.push({
        id: `pass_${r.id}`,
        title: `Exam Cleared · ${r.examName}`,
        subtitle: `Passed successfully with ${Number(r.percentage || 0).toFixed(1)}% (${r.session})`,
        badge: 'Certificate',
        metric: `${r.totalObtained}/${r.totalMax}`,
      });
    }
  }

  if (attendanceTotal >= 5 && attendancePct >= 95) {
    items.push({
      id: 'att_star',
      title: 'Outstanding Attendance Star',
      subtitle: `Maintained ${attendancePct.toFixed(1)}% attendance across ${attendanceTotal} recorded school days.`,
      badge: 'Attendance',
      metric: `${attendancePct.toFixed(0)}%`,
    });
  } else if (attendanceTotal >= 5 && attendancePct >= 85) {
    items.push({
      id: 'att_regular',
      title: 'Regular Attendance Award',
      subtitle: `Strong regularity with ${attendancePct.toFixed(1)}% attendance across ${attendanceTotal} recorded days.`,
      badge: 'Attendance',
      metric: `${attendancePct.toFixed(0)}%`,
    });
  }

  return items;
}

export function registerStudentAuthRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedStaffReq, res: Response, next: NextFunction) => void;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
    signStudentToken: (studentId: string, username: string) => string;
    verifyStudentToken: (token: string) => StudentTokenClaims | null;
    persistImageToTurso: (
      rawDataUrl: string,
      opts: { category: 'student'; ownerRef: string; fileName: string; isPrivate: boolean }
    ) => Promise<string>;
    parseImageDataUrl: (dataUrl: string) => { mimeType: string; data: string } | null;
    isAllowedMediaUrl: (url: string) => boolean;
  }
): void {
  const {
    requireAuth,
    appendActivityLog,
    sendRouteError,
    signStudentToken,
    verifyStudentToken,
    persistImageToTurso,
    parseImageDataUrl,
    isAllowedMediaUrl,
  } = deps;

  async function requireStudentAuth(
    req: StudentAuthedReq,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Student sign-in required.' });
        return;
      }
      const token = header.slice('Bearer '.length).trim();
      const claims = verifyStudentToken(token);
      if (!claims || claims.accountType !== 'student' || !claims.sub) {
        res.status(401).json({ error: 'Student session expired or invalid. Please sign in again.' });
        return;
      }
      if (isTokenRevoked(claims.jti)) {
        res.status(401).json({ error: 'You have been signed out. Please sign in again.' });
        return;
      }
      const account = await getStoredStudentAccountById(claims.sub);
      if (!account || !account.active) {
        res.status(401).json({ error: 'Student account is inactive or unavailable.' });
        return;
      }
      req.studentAuth = {
        studentId: account.studentId,
        username: account.username,
        jti: claims.jti,
        exp: claims.exp,
      };
      next();
    } catch (err) {
      sendRouteError(res, 'requireStudentAuth', err);
    }
  }

  // ---------- PUBLIC STUDENT LOGIN ----------

  app.post('/api/student-auth/login', studentLoginRateLimiter, async (req, res) => {
    try {
      const modulePerms = await getModulePermissions().catch(() => null);
      if (modulePerms && modulePerms.permissions.studentLogin === false) {
        res.status(403).json({
          error: 'Student Login is currently turned OFF by Super Admin. Please contact the school office.',
        });
        return;
      }
      const rawUsername = sanitizeText(req.body?.username, 80);
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const normUser = normalizeLoginUsername(rawUsername);
      if (!normUser || !rawPassword) {
        res.status(400).json({ error: 'Please enter your username and password.' });
        return;
      }

      const lockKey = `student:${normUser}`;
      const lock = checkLoginLockout(req, lockKey);
      if (lock.locked) {
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${lock.retryAfterSec} seconds and try again.`,
        });
        return;
      }

      const students = await listStudents();
      let accounts = await listStoredStudentAccounts();

      // Auto-sync missing logins AND migrate any old full-name default logins to first-name rule seamlessly
      const needsSync =
        students.length > 0 &&
        students.some((s) => {
          const acc = accounts[s.id];
          if (!acc) return true;
          if (!acc.isCustomPassword) {
            const fullConcat = String(s.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const firstOnly = extractStudentFirstName(s.name);
            if (acc.username.toLowerCase() === fullConcat && fullConcat.length > firstOnly.length) {
              return true;
            }
          }
          return false;
        });
      if (needsSync) {
        const synced = await syncStudentAccountsWithRoster(students);
        accounts = synced.accounts;
      }

      // Match by exact normalized username OR exact normalized full name (so "Rahul Kumar" or "rahulkumar" works)
      let matchedAccount: StoredStudentAccount | null = null;
      let matchedStudent: StudentRecord | null = null;

      for (const acc of Object.values(accounts)) {
        if (acc?.username && normalizeLoginUsername(acc.username) === normUser) {
          const stu = students.find((s) => s.id === acc.studentId) || null;
          if (stu) {
            matchedAccount = acc;
            matchedStudent = stu;
            break;
          }
        }
      }

      if (!matchedAccount || !matchedStudent) {
        const byName = students.filter(
          (s) => normalizeLoginUsername(s.name) === normUser && accounts[s.id]
        );
        if (byName.length === 1) {
          matchedStudent = byName[0];
          matchedAccount = accounts[matchedStudent.id];
        }
      }

      if (
        !matchedAccount ||
        !matchedStudent ||
        !matchedAccount.active ||
        matchedStudent.status === 'Inactive'
      ) {
        recordLoginFailure(req, lockKey);
        res.status(401).json({ error: 'Invalid student username or password.' });
        return;
      }

      const enteredTrimmed = rawPassword.trim();
      const ok =
        verifyPasswordHash(rawPassword, matchedAccount.passwordHash) ||
        verifyPasswordHash(enteredTrimmed, matchedAccount.passwordHash) ||
        (!matchedAccount.isCustomPassword &&
          verifyPasswordHash(enteredTrimmed.toLowerCase(), matchedAccount.passwordHash));

      if (!ok) {
        recordLoginFailure(req, lockKey);
        res.status(401).json({ error: 'Invalid student username or password.' });
        return;
      }

      clearLoginFailures(req, lockKey);
      void recordStudentLoginTimestamp(matchedStudent.id);

      const idCards = await getIdCardData().catch(() => null);
      const idPhoto = idCards?.profiles?.[`student:${matchedStudent.id}`]?.photoDataUrl || '';
      const merged = mergeStudentProfile(matchedStudent, matchedAccount, idPhoto);

      const token = signStudentToken(matchedStudent.id, matchedAccount.username);
      res.json({
        token,
        student: toStudentAuthUser(merged, matchedAccount),
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/student-auth/login', err);
    }
  });

  app.post('/api/student-auth/logout', requireStudentAuth, (req: StudentAuthedReq, res) => {
    if (req.studentAuth?.jti) {
      revokeTokenJti(req.studentAuth.jti, req.studentAuth.exp);
    }
    res.json({ ok: true });
  });

  // ---------- STUDENT PORTAL (STRICTLY OWN DATA ONLY) ----------

  app.get('/api/student-portal/me', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const studentId = req.studentAuth!.studentId;
      const [
        baseStudent,
        account,
        settings,
        allAttendance,
        allResults,
        classFees,
        studentFees,
        hostelData,
        idCards,
        allHomework,
        allTimetable,
        calendars,
        tursoVideos,
        allUploadedPdfs,
        chatSettings,
        modulePerms,
      ] = await Promise.all([
        getStudentById(studentId),
        getStoredStudentAccountById(studentId),
        getSettings(),
        listStudentAttendance(),
        listResults(),
        listClassFees(),
        listStudentFees(),
        getHostelData().catch(() => null),
        getIdCardData().catch(() => null),
        listHomeworkRecords().catch(() => []),
        listTimetableSlots().catch(() => []),
        listAcademicCalendars().catch(() => []),
        isTursoConfigured() ? listSchoolVideosFromTurso({ limit: 150 }).catch(() => []) : Promise.resolve([]),
        listUploadedPdfRecords().catch(() => []),
        getStudentChatSettings(),
        getModulePermissions(),
      ]);

      if (!baseStudent || !account) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }

      const idPhoto = idCards?.profiles?.[`student:${studentId}`]?.photoDataUrl || '';
      const mergedProfile = mergeStudentProfile(baseStudent, account, idPhoto);

      // Attendance strictly for this student
      const attLogs: StudentAttendanceLogItem[] = [];
      let present = 0;
      let absent = 0;
      let late = 0;
      let leave = 0;
      for (const rec of allAttendance) {
        const entry = Array.isArray(rec.entries)
          ? rec.entries.find((e) => e.studentId === studentId)
          : undefined;
        if (!entry) continue;
        attLogs.push({ date: rec.date, status: entry.status });
        if (entry.status === 'Present') present += 1;
        else if (entry.status === 'Absent') absent += 1;
        else if (entry.status === 'Late') late += 1;
        else if (entry.status === 'Leave') leave += 1;
      }
      attLogs.sort((a, b) => b.date.localeCompare(a.date));
      const attTotal = present + absent + late + leave;
      const attPct = attTotal > 0 ? Math.round(((present + late) / attTotal) * 1000) / 10 : 0;

      // Results strictly for this student
      const studentResults = allResults
        .filter((r) => matchesStudentResult(r, baseStudent))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

      // Achievements strictly derived from real results & attendance
      const achievements = computeAchievements(
        mergedProfile,
        studentResults,
        allResults,
        attPct,
        attTotal
      );

      // Videos: all-school + this student's own class ONLY
      const stuClassNorm = normalizeClassKey(baseStudent.className);
      const videos = tursoVideos
        .filter((v) => v.scope === 'all' || normalizeClassKey(v.className) === stuClassNorm)
        .map((v) => ({
          id: v.id,
          title: v.title,
          description: v.description,
          scope: v.scope,
          className: v.className,
          subject: v.subject,
          category: v.category,
          sourceType: v.sourceType,
          videoUrl: v.videoUrl,
          embedUrl: v.embedUrl,
          thumbnailUrl: v.thumbnailUrl,
          uploadedBy: v.uploadedBy,
          createdAt: v.createdAt,
        }));

      // Homework & timetable strictly for this student's class
      const homework = allHomework
        .filter((h) => normalizeClassKey(h.className) === stuClassNorm)
        .sort((a, b) => String(b.assignedDate || '').localeCompare(String(a.assignedDate || '')))
        .slice(0, 40);

      const timetable = allTimetable
        .filter((t) => normalizeClassKey(t.className) === stuClassNorm)
        .sort((a, b) => (a.periodNo || 0) - (b.periodNo || 0));

      // Upcoming academic calendar events
      const todayIso = new Date().toISOString().slice(0, 10);
      const allCalEvents: AcademicCalendarEvent[] = calendars.flatMap((c) => c.events || []);
      const upcomingEvents = allCalEvents
        .filter((e) => (e.endDate || e.startDate) >= todayIso)
        .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')))
        .slice(0, 15);

      // Read-only school + hostel fee summary for this student
      const classFeeCfg = classFees.find(
        (cf) => normalizeClassKey(cf.className) === stuClassNorm
      );
      const stuFeeRec = studentFees.find((sf) => sf.studentId === studentId);
      const monthlyFee = Number(classFeeCfg?.monthlyFee || 0);
      const annualFee = Number(classFeeCfg?.annualFee || 0);
      const baseTotal = Number(stuFeeRec?.customTotalFee ?? classFeeCfg?.totalFee ?? 0);
      const discount = Number(stuFeeRec?.discount || 0);
      const totalFee = Math.max(0, baseTotal - discount);
      const paidAmount = Number(stuFeeRec?.paidAmount || 0);
      const dueAmount = Math.max(0, totalFee - paidAmount);
      const feeStatus = totalFee === 0 ? 'Not Configured' : dueAmount === 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';

      const hostelAlloc = hostelData?.allocations?.find(
        (a) => a.studentId === studentId && a.status === 'Active'
      );
      const hostelFeeRec = hostelData?.fees?.find((f) => f.studentId === studentId);
      const hostelDue = hostelFeeRec
        ? Math.max(0, Number(hostelFeeRec.annualDue || 0) - Number(hostelFeeRec.discount || 0) - Number(hostelFeeRec.paidAmount || 0))
        : undefined;

      const fees: StudentPortalFeeSummary = {
        monthlyFee,
        annualFee,
        totalFee,
        paidAmount,
        dueAmount,
        status: feeStatus,
        hostelAllocated: Boolean(hostelAlloc),
        hostelRoom: hostelAlloc ? `${hostelAlloc.wingBlock ? `${hostelAlloc.wingBlock} · ` : ''}Room ${hostelAlloc.roomNo}` : undefined,
        hostelFeeDue: hostelDue,
        payments: (stuFeeRec?.payments || [])
          .slice()
          .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
          .slice(0, 20)
          .map((p) => ({
            date: p.date,
            amount: p.amount,
            mode: p.mode,
            receiptNo: p.receiptNo,
            note: p.note,
          })),
      };

      const studentResultIds = new Set(studentResults.map((r) => r.id));
      const uploadedResultPdfs = allUploadedPdfs
        .filter((p) => matchesUploadedPdfForStudent(p, baseStudent, studentResultIds))
        .map((p) => ({
          id: p.id,
          fileName: p.fileName,
          mimeType: p.mimeType,
          fileSize: p.fileSize,
          uploadedAt: p.uploadedAt,
          uploadedBy: p.uploadedBy,
          examName: p.examName,
          session: p.session,
          resultId: p.resultId,
          totalObtained: p.totalObtained,
          totalMax: p.totalMax,
          percentage: p.percentage,
          grade: p.grade,
          status: p.status,
        }))
        .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));

      const chatEnabled =
        Boolean(modulePerms.permissions.chat) &&
        isChatEnabledForClass(chatSettings, baseStudent.className);

      const resultsTabEnabled = Boolean(modulePerms.permissions.results);
      const resultsPublished = Boolean(
        resultsTabEnabled && modulePerms.studentResultPublished
      );
      const visibleResults = resultsPublished ? studentResults : [];
      const visibleUploadedPdfs = resultsPublished ? uploadedResultPdfs : [];

      const payload: StudentPortalPayload = {
        profile: {
          ...mergedProfile,
          username: account.username,
          isCustomPassword: Boolean(account.isCustomPassword),
          lastLoginAt: account.lastLoginAt,
          passwordUpdatedAt: account.passwordUpdatedAt,
        },
        schoolSettings: {
          schoolName: settings.schoolName,
          shortName: settings.shortName,
          motto: settings.motto,
          address: settings.address,
          defaultSession: settings.defaultSession,
          defaultExam: settings.defaultExam,
          affiliationNo: settings.affiliationNo,
          passPercentage: settings.passPercentage,
        },
        attendance: {
          present,
          absent,
          late,
          leave,
          total: attTotal,
          percentage: attPct,
          recent: attLogs.slice(0, 45),
        },
        results: visibleResults,
        uploadedResultPdfs: visibleUploadedPdfs,
        resultsPublished,
        resultsTabEnabled,
        chatEnabled,
        achievements,
        videos,
        homework,
        timetable,
        upcomingEvents,
        fees,
      };

      res.json(payload);
    } catch (err) {
      sendRouteError(res, 'GET /api/student-portal/me', err);
    }
  });

  // Update student's own safe profile fields (text -> Supabase, photo -> Turso / ImageKit)
  app.put('/api/student-portal/profile', requireStudentAuth, async (req: StudentAuthedReq, res) => {
    try {
      const studentId = req.studentAuth!.studentId;
      const baseStudent = await getStudentById(studentId);
      if (!baseStudent) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const b = req.body ?? {};
      const overrides: {
        phone?: string;
        bloodGroup?: string;
        address?: string;
        dob?: string;
      } = {};

      if (b.phone !== undefined) overrides.phone = sanitizeText(b.phone, 24);
      if (b.bloodGroup !== undefined) overrides.bloodGroup = sanitizeText(b.bloodGroup, 10).toUpperCase();
      if (b.address !== undefined) overrides.address = sanitizeText(b.address, 260);
      if (b.dob !== undefined) {
        const dobRaw = sanitizeText(b.dob, 15);
        overrides.dob = dobRaw === '' || /^\d{4}-\d{2}-\d{2}$/.test(dobRaw) ? dobRaw : '';
      }

      // Photo goes strictly to ImageKit + Turso (never inline base64 into Supabase)
      let photoUrl: string | undefined;
      if (b.photoDataUrl !== undefined) {
        const rawPhoto = typeof b.photoDataUrl === 'string' ? b.photoDataUrl.trim() : '';
        if (rawPhoto === '') {
          photoUrl = '';
        } else if (isAllowedMediaUrl(rawPhoto)) {
          photoUrl = rawPhoto;
        } else {
          const parsed = parseImageDataUrl(rawPhoto);
          if (!parsed || rawPhoto.length > 2_500_000) {
            res.status(400).json({ error: 'Photo must be a valid JPEG, PNG, or WebP image under 2MB.' });
            return;
          }
          photoUrl = await persistImageToTurso(rawPhoto, {
            category: 'student',
            ownerRef: studentId,
            fileName: sanitizeText(baseStudent.name || 'student', 60),
            isPrivate: false,
          });
        }
        if (isTursoConfigured()) {
          await setStudentPhotoUrlInTurso(studentId, photoUrl || '');
        }
      }

      // Save editable profile fields in Supabase (encrypted at rest)
      const updatedAccount = await updateStudentProfileOverrides(studentId, overrides);

      // Sync ID card profile in Supabase (photo URL + safe details)
      await mutateIdCardData((curCards) => {
        const profileKey = `student:${studentId}`;
        const prevProf = curCards.profiles[profileKey] || { key: profileKey };
        const next = sanitizeIdCardData({
          config: curCards.config,
          profiles: {
            ...curCards.profiles,
            [profileKey]: {
              ...prevProf,
              key: profileKey,
              ...(photoUrl !== undefined ? { photoDataUrl: photoUrl } : {}),
              ...(overrides.bloodGroup !== undefined ? { bloodGroup: overrides.bloodGroup } : {}),
              ...(overrides.address !== undefined ? { address: overrides.address } : {}),
              ...(overrides.dob !== undefined ? { dob: overrides.dob } : {}),
              updatedAt: nowLabel(),
            },
          },
        });
        return { next, result: next };
      }).catch(() => {});

      const latestCards = await getIdCardData().catch(() => null);
      const idPhoto =
        photoUrl !== undefined
          ? photoUrl
          : latestCards?.profiles?.[`student:${studentId}`]?.photoDataUrl || '';

      const merged = mergeStudentProfile(baseStudent, updatedAccount, idPhoto);

      await appendActivityLog(
        baseStudent.name,
        'Student Updated Own Profile',
        'Student Portal',
        `Class ${baseStudent.className} · ${photoUrl !== undefined ? 'Photo + details' : 'Profile details'}`
      ).catch(() => {});

      res.json({
        ok: true,
        student: updatedAccount ? toStudentAuthUser(merged, updatedAccount) : undefined,
        profile: {
          ...merged,
          username: updatedAccount?.username || req.studentAuth!.username,
          isCustomPassword: Boolean(updatedAccount?.isCustomPassword),
          lastLoginAt: updatedAccount?.lastLoginAt,
          passwordUpdatedAt: updatedAccount?.passwordUpdatedAt,
        },
      });
    } catch (err) {
      sendRouteError(res, 'PUT /api/student-portal/profile', err);
    }
  });

  // Change own password (persisted in Supabase)
  app.post(
    '/api/student-portal/change-password',
    requireStudentAuth,
    async (req: StudentAuthedReq, res) => {
      try {
        const studentId = req.studentAuth!.studentId;
        const currentPassword =
          typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

        if (!currentPassword || !newPassword) {
          res.status(400).json({ error: 'Please enter both current and new password.' });
          return;
        }
        const trimmedNew = newPassword.trim();
        if (trimmedNew.length < 4 || trimmedNew.length > 100) {
          res.status(400).json({ error: 'New password must be between 4 and 100 characters.' });
          return;
        }

        const account = await getStoredStudentAccountById(studentId);
        if (!account) {
          res.status(404).json({ error: 'Student account not found.' });
          return;
        }

        const currentOk =
          verifyPasswordHash(currentPassword, account.passwordHash) ||
          verifyPasswordHash(currentPassword.trim(), account.passwordHash) ||
          (!account.isCustomPassword &&
            verifyPasswordHash(currentPassword.trim().toLowerCase(), account.passwordHash));

        if (!currentOk) {
          res.status(400).json({ error: 'Current password is incorrect.' });
          return;
        }

        const updated = await setStudentAccountPassword(studentId, trimmedNew, true);
        if (!updated) {
          res.status(404).json({ error: 'Unable to update password.' });
          return;
        }

        await appendActivityLog(
          account.username,
          'Student Changed Password',
          'Student Portal',
          `Student account ${account.username} updated password.`
        ).catch(() => {});

        res.json({
          ok: true,
          isCustomPassword: true,
          passwordUpdatedAt: updated.passwordUpdatedAt,
        });
      } catch (err) {
        sendRouteError(res, 'POST /api/student-portal/change-password', err);
      }
    }
  );

  // ---------- CLASS TEACHER & SUPER ADMIN "USER" DIRECTORY ----------

  app.get('/api/student-auth/directory', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!canActorAccessStudentUsers(actor)) {
        res.status(403).json({
          error: 'Only Super Admin or assigned Class Teachers can view student login credentials.',
        });
        return;
      }

      const [students, idCards] = await Promise.all([
        listStudents(),
        getIdCardData().catch(() => null),
      ]);

      // Auto-sync missing student accounts into Supabase
      const { accounts, created, updated } = await syncStudentAccountsWithRoster(students);

      const allowedScope = getActorAllowedClasses(actor);
      const classFilterRaw = sanitizeText(req.query.className, 40);
      const searchRaw = sanitizeText(req.query.search, 80).toLowerCase();

      const visibleStudents = students.filter((s) => {
        if (allowedScope !== 'ALL') {
          const targetNorm = normalizeClassKey(s.className);
          if (!allowedScope.some((c) => normalizeClassKey(c) === targetNorm)) {
            return false;
          }
        }
        if (classFilterRaw && classFilterRaw !== 'ALL') {
          if (normalizeClassKey(s.className) !== normalizeClassKey(classFilterRaw)) {
            return false;
          }
        }
        if (searchRaw) {
          const acc = accounts[s.id];
          const hay = [
            s.name,
            s.admissionNo,
            s.rollNo,
            s.className,
            s.fatherName,
            acc?.username || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchRaw)) return false;
        }
        return true;
      });

      const entries: StudentAccountDirectoryEntry[] = [];
      for (const s of visibleStudents) {
        const acc = accounts[s.id];
        if (!acc) continue;
        const idPhoto = idCards?.profiles?.[`student:${s.id}`]?.photoDataUrl || '';
        const merged = mergeStudentProfile(s, acc, idPhoto);
        const defaultPassword = buildDefaultStudentPassword(s.name, s.admissionNo);
        entries.push({
          studentId: s.id,
          name: s.name,
          className: s.className,
          section: s.section,
          rollNo: s.rollNo,
          admissionNo: s.admissionNo,
          fatherName: s.fatherName,
          phone: merged.phone,
          photoDataUrl: merged.photoDataUrl || '',
          status: s.status,
          username: acc.username,
          password: decryptStoredStudentPassword(acc, s),
          defaultPassword,
          isCustomPassword: Boolean(acc.isCustomPassword),
          active: Boolean(acc.active),
          lastLoginAt: acc.lastLoginAt,
          passwordUpdatedAt: acc.passwordUpdatedAt,
        });
      }
      entries.sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }) || a.name.localeCompare(b.name);
      });

      const availableClasses =
        allowedScope === 'ALL'
          ? Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort((a, b) =>
              a.localeCompare(b, undefined, { numeric: true })
            )
          : allowedScope;

      res.json({
        entries,
        availableClasses,
        scope: allowedScope === 'ALL' ? 'ALL' : 'CLASS',
        syncedCreated: created,
        syncedUpdated: updated,
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/student-auth/directory', err);
    }
  });

  app.post('/api/student-auth/sync', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!canActorAccessStudentUsers(actor)) {
        res.status(403).json({ error: 'Not authorized to sync student accounts.' });
        return;
      }
      const students = await listStudents();
      const result = await syncStudentAccountsWithRoster(students);
      await appendActivityLog(
        actor.name,
        'Synced Student Logins',
        'Student Users',
        `Created: ${result.created}, Updated: ${result.updated}, Total: ${students.length}`
      ).catch(() => {});
      res.json({
        ok: true,
        totalStudents: students.length,
        created: result.created,
        updated: result.updated,
      });
    } catch (err) {
      sendRouteError(res, 'POST /api/student-auth/sync', err);
    }
  });

  app.post(
    '/api/student-auth/:studentId/reset-password',
    requireAuth,
    async (req: AuthedStaffReq, res) => {
      try {
        const actor = req.authUser!;
        const studentId = sanitizeText(req.params.studentId, 80);
        const student = await getStudentById(studentId);
        if (!student) {
          res.status(404).json({ error: 'Student not found.' });
          return;
        }
        if (!canActorAccessClass(actor, student.className)) {
          res.status(403).json({
            error: 'You can only manage login passwords for students in your assigned class.',
          });
          return;
        }

        const customPwdRaw =
          typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
        const isCustom = customPwdRaw.length > 0;
        const targetPassword = isCustom
          ? customPwdRaw
          : buildDefaultStudentPassword(student.name, student.admissionNo);

        if (isCustom && (targetPassword.length < 4 || targetPassword.length > 100)) {
          res.status(400).json({ error: 'Custom password must be between 4 and 100 characters.' });
          return;
        }

        // Ensure account exists first
        const students = await listStudents();
        await syncStudentAccountsWithRoster(students);

        const updated = await setStudentAccountPassword(studentId, targetPassword, isCustom);
        if (!updated) {
          res.status(404).json({ error: 'Student login account not found.' });
          return;
        }

        await appendActivityLog(
          actor.name,
          isCustom ? 'Set Student Password' : 'Reset Student Password',
          'Student Users',
          `${student.name} (${student.className})`
        ).catch(() => {});

        res.json({
          ok: true,
          studentId,
          username: updated.username,
          password: targetPassword,
          isCustomPassword: isCustom,
          passwordUpdatedAt: updated.passwordUpdatedAt,
        });
      } catch (err) {
        sendRouteError(res, 'POST /api/student-auth/:studentId/reset-password', err);
      }
    }
  );

  // Stream student's OWN uploaded marksheet PDF/image (strict ownership check)
  app.get(
    '/api/student-portal/result-pdfs/:id/file',
    requireStudentAuth,
    async (req: StudentAuthedReq, res) => {
      try {
        const id = sanitizeText(req.params.id, 80);
        if (!/^[a-zA-Z0-9_-]{4,80}$/.test(id)) {
          res.status(400).json({ error: 'Invalid marksheet file ID.' });
          return;
        }
        const studentId = req.studentAuth!.studentId;
        const [student, allResults, found, modulePerms] = await Promise.all([
          getStudentById(studentId),
          listResults(),
          getUploadedPdfFile(id),
          getModulePermissions(),
        ]);
        if (!modulePerms.permissions.results || !modulePerms.studentResultPublished) {
          res.status(403).json({
            error: 'Result abhi publish nahi hua hai. Super Admin ya Teacher ke button ON karne par dikhega.',
          });
          return;
        }
        if (!student || !found) {
          res.status(404).json({ error: 'Marksheet file not found.' });
          return;
        }
        const ownResultIds = new Set(
          allResults.filter((r) => matchesStudentResult(r, student)).map((r) => r.id)
        );
        if (!matchesUploadedPdfForStudent(found.record, student, ownResultIds)) {
          res.status(403).json({ error: 'You can only view your own uploaded marksheet.' });
          return;
        }
        const safeName = String(found.record.fileName || 'marksheet.pdf').replace(
          /[^a-zA-Z0-9._ -]/g,
          '_'
        );
        const safeMime = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(
          found.record.mimeType
        )
          ? found.record.mimeType
          : 'application/pdf';
        res.setHeader('Content-Type', safeMime);
        res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(found.buffer);
      } catch (err) {
        sendRouteError(res, 'GET /api/student-portal/result-pdfs/:id/file', err);
      }
    }
  );

  // Mount Class Group & Personal Chat routes (gated by Super Admin permission)
  registerStudentChatRoutes(app, {
    requireAuth,
    requireStudentAuth,
    appendActivityLog,
    sendRouteError,
  });
}

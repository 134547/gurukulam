import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  listTeachers,
  makeSafeId,
  nowLabel,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import {
  ALL_DAYS_OF_WEEK,
  type AttendanceAuditEntry,
  type BiometricBootstrapPayload,
  type BiometricDeviceConfig,
  type BiometricLogRecord,
  type BiometricSyncHistoryRecord,
  buildTestComparisonData,
  computeStudentMonthlyTestTotals,
  type DayOfWeekShort,
  DEFAULT_BIOMETRIC_CONFIG,
  DEFAULT_WORKING_DAYS,
  evaluateDailyStaffStatus,
  formatMonthLabel,
  MAX_MONTHLY_TEST_MARK,
  type MonthlyTestDay,
  type MonthlyTestMarkRecord,
  type MonthlyTestRecord,
  normalizeHHMM,
  parseBiometricLogText,
  parseTimeToMinutes,
  type ParsedBiometricPunch,
  type StaffAttendanceDailyRecord,
  type StaffAttendanceSource,
  type StaffDailyStatus,
  type SubjectTestMarkValue,
  type TeacherScheduleConfig,
} from '../types/biometricAndTests.ts';
import { normalizeClassName, sanitizeStr, type TeacherRecord } from '../types/school.ts';

const BIOMETRIC_PATH = 'erp/biometric-attendance.json';
const MONTHLY_TESTS_PATH = 'erp/monthly-tests.json';

interface BiometricStoreShape {
  config: BiometricDeviceConfig;
  schedules: Record<string, TeacherScheduleConfig>;
  logs: BiometricLogRecord[];
  dailyRecords: StaffAttendanceDailyRecord[];
  syncHistory: BiometricSyncHistoryRecord[];
  auditLogs: AttendanceAuditEntry[];
}

interface MonthlyTestsStoreShape {
  tests: MonthlyTestRecord[];
  marks: MonthlyTestMarkRecord[];
}

const queues = new Map<string, Promise<unknown>>();
function enqueue<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(key, next.catch(() => {}));
  return next;
}

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  const code = String(e?.code || '');
  const msg = String(e?.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    /does not exist|Could not find the table|Could not find the.*column/i.test(msg)
  );
}

async function readJson<T>(storagePath: string, fallback: T): Promise<T> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(storagePath);
    if (error || !data) return fallback;
    const text = await data.text();
    if (!text.trim()) return fallback;
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(storagePath: string, payload: T): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(storagePath, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

async function loadBiometricStore(): Promise<BiometricStoreShape> {
  const raw = await readJson<Partial<BiometricStoreShape> & { teacherMeta?: Record<string, { enrollId?: string; shiftStart?: string; shiftEnd?: string }> }>(
    BIOMETRIC_PATH,
    {}
  );
  const config: BiometricDeviceConfig = {
    ...DEFAULT_BIOMETRIC_CONFIG,
    ...(raw.config || {}),
  };
  const schedules: Record<string, TeacherScheduleConfig> = {};

  // Migrate legacy teacherMeta shape smoothly if present
  if (raw.teacherMeta && typeof raw.teacherMeta === 'object') {
    for (const [tid, m] of Object.entries(raw.teacherMeta)) {
      schedules[tid] = {
        teacherId: tid,
        teacherName: '',
        enrollId: sanitizeStr(m.enrollId || '', 40),
        workingDays: [...DEFAULT_WORKING_DAYS],
        shiftStart: normalizeHHMM(m.shiftStart || config.defaultShiftStart, config.defaultShiftStart),
        shiftEnd: normalizeHHMM(m.shiftEnd || config.defaultShiftEnd, config.defaultShiftEnd),
        graceMinutes: config.graceMinutes,
        lateThresholdMinutes: config.graceMinutes,
        earlyDepartureMinutes: 0,
        breakMinutes: 0,
      };
    }
  }
  if (raw.schedules && typeof raw.schedules === 'object') {
    for (const [tid, s] of Object.entries(raw.schedules)) {
      schedules[tid] = {
        teacherId: tid,
        teacherName: sanitizeStr(s.teacherName || '', 120),
        enrollId: sanitizeStr(s.enrollId || '', 40),
        workingDays: Array.isArray(s.workingDays) && s.workingDays.length > 0
          ? s.workingDays.filter((d): d is DayOfWeekShort => ALL_DAYS_OF_WEEK.includes(d as DayOfWeekShort))
          : [...DEFAULT_WORKING_DAYS],
        shiftStart: normalizeHHMM(s.shiftStart || config.defaultShiftStart, config.defaultShiftStart),
        shiftEnd: normalizeHHMM(s.shiftEnd || config.defaultShiftEnd, config.defaultShiftEnd),
        graceMinutes: Math.max(0, Math.min(120, Math.round(Number(s.graceMinutes ?? config.graceMinutes) || 0))),
        lateThresholdMinutes: Math.max(0, Math.min(180, Math.round(Number(s.lateThresholdMinutes ?? s.graceMinutes ?? config.graceMinutes) || 0))),
        earlyDepartureMinutes: Math.max(0, Math.min(120, Math.round(Number(s.earlyDepartureMinutes) || 0))),
        breakMinutes: Math.max(0, Math.min(180, Math.round(Number(s.breakMinutes) || 0))),
      };
    }
  }

  const logs = (Array.isArray(raw.logs) ? raw.logs : []).map((l) => ({
    ...l,
    syncStatus: l.syncStatus || (l.teacherId ? 'synced' : 'failed'),
    errorMessage: l.errorMessage || (l.teacherId ? '' : 'Enroll ID not mapped to any teacher profile'),
  })) as BiometricLogRecord[];

  const failedCount = logs.filter((l) => l.syncStatus === 'failed').length;
  const pendingCount = logs.filter((l) => l.syncStatus === 'pending').length;

  config.totalReceived = logs.length;
  config.failedCount = failedCount;
  config.pendingCount = pendingCount;

  return {
    config,
    schedules,
    logs,
    dailyRecords: Array.isArray(raw.dailyRecords) ? raw.dailyRecords : [],
    syncHistory: Array.isArray(raw.syncHistory) ? raw.syncHistory : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
  };
}

async function saveBiometricStore(store: BiometricStoreShape): Promise<void> {
  store.config.totalReceived = store.logs.length;
  store.config.failedCount = store.logs.filter((l) => l.syncStatus === 'failed').length;
  store.config.pendingCount = store.logs.filter((l) => l.syncStatus === 'pending').length;

  const bounded: BiometricStoreShape = {
    ...store,
    logs: store.logs.slice(-5000),
    syncHistory: store.syncHistory.slice(0, 150),
    dailyRecords: store.dailyRecords.slice(0, 6000),
    auditLogs: store.auditLogs.slice(0, 300),
  };
  await writeJson(BIOMETRIC_PATH, bounded);
}

async function loadMonthlyTestsStore(): Promise<MonthlyTestsStoreShape> {
  const raw = await readJson<Partial<MonthlyTestsStoreShape>>(MONTHLY_TESTS_PATH, {});
  return {
    tests: Array.isArray(raw.tests) ? raw.tests : [],
    marks: Array.isArray(raw.marks) ? raw.marks : [],
  };
}

export async function attachBiometricMetaToTeachers(
  teachers: TeacherRecord[]
): Promise<TeacherRecord[]> {
  const store = await loadBiometricStore();
  return teachers.map((t) => {
    const s = store.schedules[t.id];
    return {
      ...t,
      biometricEnrollId: t.biometricEnrollId || s?.enrollId || '',
      teacherShiftStart: t.teacherShiftStart || s?.shiftStart || store.config.defaultShiftStart,
      teacherShiftEnd: t.teacherShiftEnd || s?.shiftEnd || store.config.defaultShiftEnd,
    };
  });
}

function getEffectiveSchedule(
  teacher: TeacherRecord,
  store: BiometricStoreShape
): TeacherScheduleConfig {
  const s = store.schedules[teacher.id];
  return {
    teacherId: teacher.id,
    teacherName: teacher.name,
    enrollId: sanitizeStr(s?.enrollId || teacher.biometricEnrollId || '', 40),
    workingDays:
      s?.workingDays && s.workingDays.length > 0 ? s.workingDays : [...DEFAULT_WORKING_DAYS],
    shiftStart: normalizeHHMM(
      s?.shiftStart || teacher.teacherShiftStart || store.config.defaultShiftStart,
      store.config.defaultShiftStart
    ),
    shiftEnd: normalizeHHMM(
      s?.shiftEnd || teacher.teacherShiftEnd || store.config.defaultShiftEnd,
      store.config.defaultShiftEnd
    ),
    graceMinutes: s?.graceMinutes ?? store.config.graceMinutes,
    lateThresholdMinutes: s?.lateThresholdMinutes ?? s?.graceMinutes ?? store.config.graceMinutes,
    earlyDepartureMinutes: s?.earlyDepartureMinutes ?? 0,
    breakMinutes: s?.breakMinutes ?? 0,
  };
}

async function tryMirrorDeviceConfigSql(config: BiometricDeviceConfig): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('biometric_device_config').upsert(
      {
        id: 'zkteco_lx50_primary',
        device_model: config.deviceModel,
        device_name: config.deviceName,
        connection_mode: config.connectionMode,
        status: config.status,
        grace_minutes: config.graceMinutes,
        default_shift_start: config.defaultShiftStart,
        default_shift_end: config.defaultShiftEnd,
        total_received: config.totalReceived,
        pending_count: config.pendingCount,
        failed_count: config.failedCount,
        last_synced_at: config.lastSyncedAt,
        last_synced_by: config.lastSyncedBy,
        last_error: config.lastError,
        updated_at: nowLabel(),
      },
      { onConflict: 'id' }
    );
    if (error && !isMissingSchemaError(error)) {
      console.warn('biometric_device_config SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('biometric_device_config mirror err:', err);
  }
}

async function tryMirrorScheduleSql(sched: TeacherScheduleConfig, actorName: string): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    await supabase.from('teachers').update({
      biometric_enroll_id: sched.enrollId,
      teacher_shift_start: sched.shiftStart,
      teacher_shift_end: sched.shiftEnd,
      teacher_working_days: sched.workingDays,
      teacher_grace_minutes: sched.graceMinutes,
      teacher_late_threshold: sched.lateThresholdMinutes,
      teacher_early_departure_minutes: sched.earlyDepartureMinutes,
      teacher_break_minutes: sched.breakMinutes,
    }).eq('id', sched.teacherId);

    const { error } = await supabase.from('staff_schedules').upsert(
      {
        teacher_id: sched.teacherId,
        teacher_name: sched.teacherName,
        biometric_enroll_id: sched.enrollId,
        working_days: sched.workingDays,
        expected_arrival: sched.shiftStart,
        expected_departure: sched.shiftEnd,
        grace_minutes: sched.graceMinutes,
        late_threshold_minutes: sched.lateThresholdMinutes,
        early_departure_minutes: sched.earlyDepartureMinutes,
        break_minutes: sched.breakMinutes,
        updated_by: actorName,
        updated_at: nowLabel(),
      },
      { onConflict: 'teacher_id' }
    );
    if (error && !isMissingSchemaError(error)) {
      console.warn('staff_schedules SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('staff_schedules mirror err:', err);
  }
}

async function tryMirrorBiometricLogsSql(logs: BiometricLogRecord[]): Promise<void> {
  if (logs.length === 0) return;
  try {
    const supabase = getSupabaseClient();
    const rows = logs.map((l) => ({
      id: l.id,
      device_model: l.deviceModel,
      enroll_id: l.enrollId,
      teacher_id: l.teacherId,
      teacher_name: l.teacherName,
      punch_timestamp: l.punchTimestamp,
      punch_date: l.punchDate,
      punch_time: l.punchTime,
      verify_mode: l.verifyMode,
      punch_state: l.punchState,
      source: l.source,
      sync_batch_id: l.syncBatchId,
      sync_status: l.syncStatus,
      error_message: l.errorMessage,
      raw_line: l.rawLine || '',
      created_at: l.createdAt,
    }));
    const { error } = await supabase.from('biometric_logs').upsert(rows, { onConflict: 'id' });
    if (error && !isMissingSchemaError(error)) {
      console.warn('biometric_logs SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('biometric_logs mirror err:', err);
  }
}

async function tryMirrorDailyRecordsSql(records: StaffAttendanceDailyRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    const supabase = getSupabaseClient();
    const rows = records.map((r) => ({
      id: r.id,
      attendance_date: r.attendanceDate,
      teacher_id: r.teacherId,
      teacher_name: r.teacherName,
      enroll_id: r.enrollId,
      scheduled_start: r.scheduledStart,
      scheduled_end: r.scheduledEnd,
      grace_minutes: r.graceMinutes,
      break_minutes: r.breakMinutes,
      check_in_time: r.checkInTime,
      check_out_time: r.checkOutTime,
      working_minutes: r.workingMinutes,
      working_hours: r.workingHours,
      punch_count: r.punchCount,
      is_late: r.isLate,
      is_early_departure: r.isEarlyDeparture,
      is_missing_in: r.isMissingIn,
      is_missing_out: r.isMissingOut,
      is_complete: r.isComplete,
      source: r.source,
      status: r.status,
      is_overridden: r.isOverridden,
      override_reason: r.overrideReason,
      override_by: r.overrideBy,
      updated_at: r.updatedAt,
    }));
    const { error } = await supabase
      .from('staff_attendance_daily')
      .upsert(rows, { onConflict: 'id' });
    if (error && !isMissingSchemaError(error)) {
      console.warn('staff_attendance_daily SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('staff_attendance_daily mirror err:', err);
  }
}

async function tryMirrorSyncHistorySql(entry: BiometricSyncHistoryRecord): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('biometric_sync_history').upsert(
      {
        id: entry.id,
        device_model: entry.deviceModel,
        sync_mode: entry.syncMode,
        file_name: entry.fileName,
        total_lines: entry.totalLines,
        parsed_punches: entry.parsedPunches,
        matched_punches: entry.matchedPunches,
        failed_punches: entry.failedPunches,
        unmatched_enroll_ids: entry.unmatchedEnrollIds,
        affected_dates: entry.affectedDates,
        status: entry.status,
        notes: entry.notes,
        synced_by: entry.syncedBy,
        synced_at: entry.syncedAt,
      },
      { onConflict: 'id' }
    );
    if (error && !isMissingSchemaError(error)) {
      console.warn('biometric_sync_history SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('biometric_sync_history mirror err:', err);
  }
}

async function tryMirrorAuditSql(entry: AttendanceAuditEntry): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    await supabase.from('attendance_audit_logs').upsert(
      {
        id: entry.id,
        module: 'Staff Attendance',
        record_id: entry.recordId,
        action: entry.action,
        before_json: { summary: entry.beforeSummary },
        after_json: { summary: entry.afterSummary },
        reason: entry.reason,
        actor_name: entry.actorName,
        created_at: entry.createdAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // non-blocking mirror
  }
}

function recomputeDailyForPairs(
  store: BiometricStoreShape,
  affectedPairs: Map<string, { date: string; teacher: TeacherRecord; sched: TeacherScheduleConfig }>,
  createdAt: string
): StaffAttendanceDailyRecord[] {
  const dailyMap = new Map<string, StaffAttendanceDailyRecord>();
  for (const r of store.dailyRecords) {
    dailyMap.set(`${r.attendanceDate}__${r.teacherId}`, r);
  }

  const updated: StaffAttendanceDailyRecord[] = [];
  for (const { date, teacher, sched } of affectedPairs.values()) {
    const key = `${date}__${teacher.id}`;
    const existing = dailyMap.get(key);
    // Preserve manual admin overrides — never silently overwrite original overrides
    if (existing?.isOverridden) {
      updated.push(existing);
      continue;
    }

    const teacherPunches = store.logs
      .filter(
        (l) =>
          l.punchDate === date &&
          (l.teacherId === teacher.id ||
            (sched.enrollId && l.enrollId.toLowerCase() === sched.enrollId.toLowerCase()))
      )
      .map((l) => ({ ...l, mins: parseTimeToMinutes(l.punchTime) ?? -1 }))
      .filter((l) => l.mins >= 0)
      .sort((a, b) => a.mins - b.mins);

    let checkInTime = '';
    let checkOutTime = '';

    if (teacherPunches.length === 1) {
      const only = teacherPunches[0];
      const schedMid =
        ((parseTimeToMinutes(sched.shiftStart) ?? 510) +
          (parseTimeToMinutes(sched.shiftEnd) ?? 900)) /
        2;
      if (only.punchState === 'Out' || (only.punchState === 'Auto' && only.mins > schedMid)) {
        checkOutTime = only.punchTime.slice(0, 5);
      } else {
        checkInTime = only.punchTime.slice(0, 5);
      }
    } else if (teacherPunches.length >= 2) {
      const first = teacherPunches[0];
      const last = teacherPunches[teacherPunches.length - 1];
      checkInTime = first.punchTime.slice(0, 5);
      if (last.mins - first.mins >= 2) {
        checkOutTime = last.punchTime.slice(0, 5);
      }
    }

    const ev = evaluateDailyStaffStatus({
      checkInTime,
      checkOutTime,
      scheduledStart: sched.shiftStart,
      scheduledEnd: sched.shiftEnd,
      graceMinutes: sched.graceMinutes,
      lateThresholdMinutes: sched.lateThresholdMinutes,
      earlyDepartureMinutes: sched.earlyDepartureMinutes,
      breakMinutes: sched.breakMinutes,
    });

    const row: StaffAttendanceDailyRecord = {
      id: key,
      attendanceDate: date,
      teacherId: teacher.id,
      teacherName: teacher.name,
      enrollId: sched.enrollId,
      scheduledStart: sched.shiftStart,
      scheduledEnd: sched.shiftEnd,
      graceMinutes: sched.graceMinutes,
      breakMinutes: sched.breakMinutes,
      checkInTime,
      checkOutTime,
      workingMinutes: ev.workingMinutes,
      workingHours: ev.workingHours,
      punchCount: ev.punchCount,
      isLate: ev.isLate,
      isEarlyDeparture: ev.isEarlyDeparture,
      isMissingIn: ev.isMissingIn,
      isMissingOut: ev.isMissingOut,
      isComplete: ev.isComplete,
      source: 'Biometric',
      status: ev.status,
      isOverridden: false,
      overrideReason: '',
      overrideBy: '',
      originalCheckIn: checkInTime,
      originalCheckOut: checkOutTime,
      updatedAt: createdAt,
    };
    dailyMap.set(key, row);
    updated.push(row);
  }

  store.dailyRecords = Array.from(dailyMap.values()).sort((a, b) =>
    b.attendanceDate.localeCompare(a.attendanceDate)
  );
  return updated;
}

export async function getBiometricBootstrap(dateFilter?: string): Promise<BiometricBootstrapPayload> {
  const [store, teachers] = await Promise.all([loadBiometricStore(), listTeachers()]);
  const schedules: Record<string, TeacherScheduleConfig> = {};
  for (const t of teachers) {
    schedules[t.id] = getEffectiveSchedule(t, store);
  }

  const dailyFiltered = dateFilter
    ? store.dailyRecords.filter((r) => r.attendanceDate === dateFilter)
    : store.dailyRecords;

  const sortedDaily = [...dailyFiltered].sort((a, b) => {
    if (a.attendanceDate !== b.attendanceDate) {
      return b.attendanceDate.localeCompare(a.attendanceDate);
    }
    return a.teacherName.localeCompare(b.teacherName);
  });

  return {
    config: store.config,
    schedules,
    dailyRecords: sortedDaily.slice(0, 1000),
    syncHistory: store.syncHistory.slice(0, 50),
    recentLogs: [...store.logs].slice(-120).reverse(),
    auditLogs: store.auditLogs.slice(0, 80),
  };
}

export async function getTeacherOwnBiometricAttendance(params: {
  teacherName: string;
  email?: string;
  phone?: string;
}): Promise<StaffAttendanceDailyRecord[]> {
  const [store, teachers] = await Promise.all([loadBiometricStore(), listTeachers()]);
  const normName = params.teacherName.trim().toLowerCase();
  const normEmail = (params.email || '').trim().toLowerCase();
  const matched = teachers.find(
    (t) =>
      (normEmail && t.email.trim().toLowerCase() === normEmail) ||
      t.name.trim().toLowerCase() === normName
  );
  if (!matched) return [];
  return store.dailyRecords
    .filter((r) => r.teacherId === matched.id)
    .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate))
    .slice(0, 120);
}

export async function updateBiometricConfig(
  patch: Partial<
    Pick<
      BiometricDeviceConfig,
      'deviceName' | 'deviceModel' | 'connectionMode' | 'graceMinutes' | 'defaultShiftStart' | 'defaultShiftEnd'
    >
  >
): Promise<BiometricDeviceConfig> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    store.config = {
      ...store.config,
      deviceName:
        sanitizeStr(patch.deviceName || store.config.deviceName, 100) ||
        'School Main Gate Biometric (LX50)',
      deviceModel: sanitizeStr(patch.deviceModel || store.config.deviceModel, 80) || 'ZKTeco LX50',
      connectionMode:
        sanitizeStr(patch.connectionMode || store.config.connectionMode, 100) ||
        'USB Flash Drive / Local Computer Sync (SSR Firmware)',
      graceMinutes:
        patch.graceMinutes !== undefined
          ? Math.max(0, Math.min(120, Math.round(Number(patch.graceMinutes) || 0)))
          : store.config.graceMinutes,
      defaultShiftStart: normalizeHHMM(
        patch.defaultShiftStart || store.config.defaultShiftStart,
        store.config.defaultShiftStart
      ),
      defaultShiftEnd: normalizeHHMM(
        patch.defaultShiftEnd || store.config.defaultShiftEnd,
        store.config.defaultShiftEnd
      ),
    };
    await saveBiometricStore(store);
    await tryMirrorDeviceConfigSql(store.config);
    return store.config;
  });
}

export async function saveTeacherBiometricMappings(
  mappings: Array<{
    teacherId: string;
    teacherName?: string;
    enrollId?: string;
    workingDays?: DayOfWeekShort[];
    shiftStart?: string;
    shiftEnd?: string;
    graceMinutes?: number;
    lateThresholdMinutes?: number;
    earlyDepartureMinutes?: number;
    breakMinutes?: number;
  }>,
  actorName = 'Admin'
): Promise<Record<string, TeacherScheduleConfig>> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    const teachers = await listTeachers();
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));

    // Build proposed enroll ID map to prevent duplicate mappings!
    const nextEnrollByTeacher = new Map<string, string>();
    for (const t of teachers) {
      const existing = store.schedules[t.id];
      nextEnrollByTeacher.set(t.id, (existing?.enrollId || t.biometricEnrollId || '').trim().toLowerCase());
    }
    for (const item of mappings) {
      if (item.enrollId !== undefined) {
        nextEnrollByTeacher.set(item.teacherId, sanitizeStr(item.enrollId, 40).toLowerCase());
      }
    }

    const seenEnroll = new Map<string, string>();
    for (const [tid, eid] of nextEnrollByTeacher.entries()) {
      if (!eid) continue;
      if (seenEnroll.has(eid)) {
        const nameA = teacherMap.get(seenEnroll.get(eid)!)?.name || seenEnroll.get(eid);
        const nameB = teacherMap.get(tid)?.name || tid;
        throw new Error(
          `Duplicate Biometric Enroll ID "${eid}" cannot be assigned to both ${nameA} and ${nameB}.`
        );
      }
      seenEnroll.set(eid, tid);
    }

    for (const item of mappings) {
      const teacherId = sanitizeStr(item.teacherId, 80);
      if (!teacherId) continue;
      const teacher = teacherMap.get(teacherId);
      const prev = teacher
        ? getEffectiveSchedule(teacher, store)
        : store.schedules[teacherId] || {
            teacherId,
            teacherName: sanitizeStr(item.teacherName || '', 120),
            enrollId: '',
            workingDays: [...DEFAULT_WORKING_DAYS],
            shiftStart: store.config.defaultShiftStart,
            shiftEnd: store.config.defaultShiftEnd,
            graceMinutes: store.config.graceMinutes,
            lateThresholdMinutes: store.config.graceMinutes,
            earlyDepartureMinutes: 0,
            breakMinutes: 0,
          };

      const next: TeacherScheduleConfig = {
        teacherId,
        teacherName: teacher?.name || prev.teacherName,
        enrollId: item.enrollId !== undefined ? sanitizeStr(item.enrollId, 40) : prev.enrollId,
        workingDays:
          Array.isArray(item.workingDays) && item.workingDays.length > 0
            ? item.workingDays.filter((d): d is DayOfWeekShort => ALL_DAYS_OF_WEEK.includes(d))
            : prev.workingDays,
        shiftStart:
          item.shiftStart !== undefined
            ? normalizeHHMM(item.shiftStart, prev.shiftStart)
            : prev.shiftStart,
        shiftEnd:
          item.shiftEnd !== undefined
            ? normalizeHHMM(item.shiftEnd, prev.shiftEnd)
            : prev.shiftEnd,
        graceMinutes:
          item.graceMinutes !== undefined
            ? Math.max(0, Math.min(120, Math.round(Number(item.graceMinutes) || 0)))
            : prev.graceMinutes,
        lateThresholdMinutes:
          item.lateThresholdMinutes !== undefined
            ? Math.max(0, Math.min(180, Math.round(Number(item.lateThresholdMinutes) || 0)))
            : prev.lateThresholdMinutes,
        earlyDepartureMinutes:
          item.earlyDepartureMinutes !== undefined
            ? Math.max(0, Math.min(120, Math.round(Number(item.earlyDepartureMinutes) || 0)))
            : prev.earlyDepartureMinutes,
        breakMinutes:
          item.breakMinutes !== undefined
            ? Math.max(0, Math.min(180, Math.round(Number(item.breakMinutes) || 0)))
            : prev.breakMinutes,
      };
      store.schedules[teacherId] = next;
      await tryMirrorScheduleSql(next, actorName);
    }

    await saveBiometricStore(store);
    return store.schedules;
  });
}

export async function ingestBiometricPunches(params: {
  syncMode: 'USB Upload' | 'API Bridge' | 'Manual Sync';
  fileName?: string;
  rawText?: string;
  structuredPunches?: Array<{
    enrollId?: string;
    enroll_id?: string;
    user_id?: string;
    timestamp?: string;
    punchDate?: string;
    punchTime?: string;
    verifyMode?: string;
    punchState?: string;
  }>;
  deviceModel?: string;
  syncedBy: string;
}): Promise<{
  historyEntry: BiometricSyncHistoryRecord;
  config: BiometricDeviceConfig;
  affectedRecords: StaffAttendanceDailyRecord[];
}> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    const rawTeachers = await listTeachers();

    const teacherByEnroll = new Map<string, { teacher: TeacherRecord; sched: TeacherScheduleConfig }>();
    for (const t of rawTeachers) {
      const sched = getEffectiveSchedule(t, store);
      if (sched.enrollId) {
        teacherByEnroll.set(sched.enrollId.toLowerCase(), { teacher: t, sched });
      }
    }

    let totalLines = 0;
    let parsedPunches: ParsedBiometricPunch[] = [];

    if (params.rawText && params.rawText.trim()) {
      const parsed = parseBiometricLogText(params.rawText);
      totalLines = parsed.totalLines;
      parsedPunches = parsed.punches;
    }

    if (Array.isArray(params.structuredPunches) && params.structuredPunches.length > 0) {
      const lines = params.structuredPunches
        .map((p) => {
          const eid = sanitizeStr(String(p.enrollId || p.enroll_id || p.user_id || ''), 40);
          if (!eid) return '';
          if (p.timestamp)
            return `${eid}\t${sanitizeStr(String(p.timestamp), 40)}\t${p.punchState || 'auto'}\t${p.verifyMode || '1'}`;
          if (p.punchDate && p.punchTime)
            return `${eid}\t${sanitizeStr(String(p.punchDate), 16)} ${sanitizeStr(String(p.punchTime), 16)}\t${p.punchState || 'auto'}\t${p.verifyMode || '1'}`;
          return '';
        })
        .filter(Boolean);
      const parsed = parseBiometricLogText(lines.join('\n'));
      totalLines += lines.length;
      parsedPunches = parsedPunches.concat(parsed.punches);
    }

    const batchId = makeSafeId('bio_batch');
    const createdAt = nowLabel();
    const deviceModel = sanitizeStr(
      params.deviceModel || store.config.deviceModel || 'ZKTeco LX50',
      80
    );

    const existingKeys = new Set(
      store.logs.map((l) => `${l.enrollId.toLowerCase()}__${l.punchTimestamp}`)
    );

    const newLogs: BiometricLogRecord[] = [];
    const unmatchedSet = new Set<string>();
    const affectedDatesSet = new Set<string>();
    const affectedPairs = new Map<
      string,
      { date: string; teacher: TeacherRecord; sched: TeacherScheduleConfig }
    >();
    let matchedCount = 0;
    let failedCount = 0;

    for (const p of parsedPunches) {
      const hit = teacherByEnroll.get(p.enrollId.toLowerCase());
      if (hit) {
        matchedCount += 1;
        affectedDatesSet.add(p.punchDate);
        affectedPairs.set(`${p.punchDate}__${hit.teacher.id}`, {
          date: p.punchDate,
          teacher: hit.teacher,
          sched: hit.sched,
        });
      } else {
        failedCount += 1;
        unmatchedSet.add(p.enrollId);
      }

      const dedupKey = `${p.enrollId.toLowerCase()}__${p.punchTimestamp}`;
      if (existingKeys.has(dedupKey)) continue;
      existingKeys.add(dedupKey);

      newLogs.push({
        id: makeSafeId('biolog'),
        deviceModel,
        enrollId: p.enrollId,
        teacherId: hit?.teacher.id || '',
        teacherName: hit?.teacher.name || '',
        punchTimestamp: p.punchTimestamp,
        punchDate: p.punchDate,
        punchTime: p.punchTime,
        verifyMode: p.verifyMode,
        punchState: p.punchState,
        source: 'Biometric',
        syncBatchId: batchId,
        syncStatus: hit ? 'synced' : 'failed',
        errorMessage: hit ? '' : `Enroll ID "${p.enrollId}" is not mapped to any teacher.`,
        rawLine: p.rawLine,
        createdAt,
      });
    }

    store.logs.push(...newLogs);
    const updatedDailyRows = recomputeDailyForPairs(store, affectedPairs, createdAt);

    const status: BiometricSyncHistoryRecord['status'] =
      parsedPunches.length === 0
        ? 'Failed'
        : unmatchedSet.size > 0
          ? 'Partial'
          : 'Success';

    const historyEntry: BiometricSyncHistoryRecord = {
      id: batchId,
      deviceModel,
      syncMode: params.syncMode,
      fileName: sanitizeStr(params.fileName || '', 120),
      totalLines,
      parsedPunches: parsedPunches.length,
      matchedPunches: matchedCount,
      failedPunches: failedCount,
      unmatchedEnrollIds: Array.from(unmatchedSet).slice(0, 50),
      affectedDates: Array.from(affectedDatesSet).sort(),
      status,
      notes:
        parsedPunches.length === 0
          ? 'No valid punch lines found. Check ZKTeco LX50 .xls/.xlsx/.dat/.csv/.txt export.'
          : `${newLogs.length} new punch(es) stored, ${updatedDailyRows.length} daily record(s) calculated${failedCount > 0 ? `, ${failedCount} unmapped` : ''}.`,
      syncedBy: sanitizeStr(params.syncedBy || 'Admin', 100),
      syncedAt: createdAt,
    };

    store.syncHistory.unshift(historyEntry);

    if (parsedPunches.length === 0) {
      store.config.status = 'Error';
      store.config.lastError = historyEntry.notes;
    } else {
      store.config.status = 'Connected';
      store.config.lastSyncedAt = createdAt;
      store.config.lastSyncedBy = historyEntry.syncedBy;
      store.config.lastBatchCount = newLogs.length;
      store.config.lastError = unmatchedSet.size > 0 ? `${unmatchedSet.size} unmapped enroll ID(s)` : '';
    }

    await saveBiometricStore(store);
    await Promise.all([
      tryMirrorDeviceConfigSql(store.config),
      tryMirrorBiometricLogsSql(newLogs),
      tryMirrorDailyRecordsSql(updatedDailyRows),
      tryMirrorSyncHistorySql(historyEntry),
    ]);

    return { historyEntry, config: store.config, affectedRecords: updatedDailyRows };
  });
}

export async function retryFailedBiometricPunches(actorName: string): Promise<{
  historyEntry: BiometricSyncHistoryRecord;
  config: BiometricDeviceConfig;
  affectedRecords: StaffAttendanceDailyRecord[];
}> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    const rawTeachers = await listTeachers();
    const teacherByEnroll = new Map<string, { teacher: TeacherRecord; sched: TeacherScheduleConfig }>();
    for (const t of rawTeachers) {
      const sched = getEffectiveSchedule(t, store);
      if (sched.enrollId) {
        teacherByEnroll.set(sched.enrollId.toLowerCase(), { teacher: t, sched });
      }
    }

    const failedLogs = store.logs.filter((l) => l.syncStatus === 'failed' || l.syncStatus === 'pending');
    const createdAt = nowLabel();
    const batchId = makeSafeId('bio_retry');
    const affectedDates = new Set<string>();
    const unmatchedSet = new Set<string>();
    const affectedPairs = new Map<
      string,
      { date: string; teacher: TeacherRecord; sched: TeacherScheduleConfig }
    >();
    const changedLogs: BiometricLogRecord[] = [];
    let matchedCount = 0;
    let remainingFailed = 0;

    for (const log of failedLogs) {
      const hit = teacherByEnroll.get(log.enrollId.toLowerCase());
      if (hit) {
        log.teacherId = hit.teacher.id;
        log.teacherName = hit.teacher.name;
        log.syncStatus = 'synced';
        log.errorMessage = '';
        changedLogs.push(log);
        matchedCount += 1;
        affectedDates.add(log.punchDate);
        affectedPairs.set(`${log.punchDate}__${hit.teacher.id}`, {
          date: log.punchDate,
          teacher: hit.teacher,
          sched: hit.sched,
        });
      } else {
        remainingFailed += 1;
        unmatchedSet.add(log.enrollId);
      }
    }

    const updatedDailyRows = recomputeDailyForPairs(store, affectedPairs, createdAt);

    const historyEntry: BiometricSyncHistoryRecord = {
      id: batchId,
      deviceModel: store.config.deviceModel,
      syncMode: 'Retry Failed',
      fileName: 'Retry Queue',
      totalLines: failedLogs.length,
      parsedPunches: failedLogs.length,
      matchedPunches: matchedCount,
      failedPunches: remainingFailed,
      unmatchedEnrollIds: Array.from(unmatchedSet).slice(0, 50),
      affectedDates: Array.from(affectedDates).sort(),
      status: failedLogs.length === 0 ? 'Success' : remainingFailed === 0 ? 'Success' : matchedCount > 0 ? 'Partial' : 'Failed',
      notes:
        failedLogs.length === 0
          ? 'No pending or failed punches left in queue.'
          : `Retried ${failedLogs.length} record(s): ${matchedCount} recovered, ${remainingFailed} still unmapped.`,
      syncedBy: sanitizeStr(actorName, 100),
      syncedAt: createdAt,
    };

    store.syncHistory.unshift(historyEntry);
    if (matchedCount > 0) {
      store.config.lastSyncedAt = createdAt;
      store.config.lastSyncedBy = historyEntry.syncedBy;
    }
    store.config.lastError = remainingFailed > 0 ? `${remainingFailed} unmapped record(s)` : '';

    await saveBiometricStore(store);
    await Promise.all([
      tryMirrorDeviceConfigSql(store.config),
      tryMirrorBiometricLogsSql(changedLogs),
      tryMirrorDailyRecordsSql(updatedDailyRows),
      tryMirrorSyncHistorySql(historyEntry),
    ]);

    return { historyEntry, config: store.config, affectedRecords: updatedDailyRows };
  });
}

export async function overrideDailyStaffAttendance(params: {
  attendanceDate: string;
  teacherId: string;
  checkInTime: string;
  checkOutTime: string;
  status?: StaffDailyStatus;
  source?: StaffAttendanceSource;
  overrideReason: string;
  actorName: string;
}): Promise<StaffAttendanceDailyRecord> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    const teachers = await listTeachers();
    const teacher = teachers.find((t) => t.id === params.teacherId);
    if (!teacher) throw new Error('Teacher not found.');

    const sched = getEffectiveSchedule(teacher, store);
    const id = `${params.attendanceDate}__${teacher.id}`;
    const prev = store.dailyRecords.find((r) => r.id === id);

    const checkIn = params.checkInTime ? normalizeHHMM(params.checkInTime, '') : '';
    const checkOut = params.checkOutTime ? normalizeHHMM(params.checkOutTime, '') : '';
    const ev = evaluateDailyStaffStatus({
      checkInTime: checkIn,
      checkOutTime: checkOut,
      scheduledStart: sched.shiftStart,
      scheduledEnd: sched.shiftEnd,
      graceMinutes: sched.graceMinutes,
      lateThresholdMinutes: sched.lateThresholdMinutes,
      earlyDepartureMinutes: sched.earlyDepartureMinutes,
      breakMinutes: sched.breakMinutes,
    });

    const allowedStatuses: StaffDailyStatus[] = [
      'Complete Attendance',
      'Present',
      'Late',
      'Early Departure',
      'Late & Early Departure',
      'Missing IN',
      'Missing OUT',
      'Absent',
      'Leave',
    ];
    const finalStatus: StaffDailyStatus =
      params.status && allowedStatuses.includes(params.status) ? params.status : ev.status;

    const stamp = nowLabel();
    const updatedRow: StaffAttendanceDailyRecord = {
      id,
      attendanceDate: params.attendanceDate,
      teacherId: teacher.id,
      teacherName: teacher.name,
      enrollId: sched.enrollId,
      scheduledStart: sched.shiftStart,
      scheduledEnd: sched.shiftEnd,
      graceMinutes: sched.graceMinutes,
      breakMinutes: sched.breakMinutes,
      checkInTime: checkIn,
      checkOutTime: checkOut,
      workingMinutes: ev.workingMinutes,
      workingHours: ev.workingHours,
      punchCount: ev.punchCount,
      isLate: ev.isLate,
      isEarlyDeparture: ev.isEarlyDeparture,
      isMissingIn: ev.isMissingIn,
      isMissingOut: ev.isMissingOut,
      isComplete: ev.isComplete,
      source: params.source || 'Manual',
      status: finalStatus,
      isOverridden: true,
      overrideReason: sanitizeStr(params.overrideReason, 240),
      overrideBy: sanitizeStr(params.actorName, 100),
      originalCheckIn: prev?.originalCheckIn ?? prev?.checkInTime ?? '',
      originalCheckOut: prev?.originalCheckOut ?? prev?.checkOutTime ?? '',
      updatedAt: stamp,
    };

    const auditEntry: AttendanceAuditEntry = {
      id: makeSafeId('baudit'),
      recordId: id,
      teacherName: teacher.name,
      attendanceDate: params.attendanceDate,
      action: prev ? 'Manual Override' : 'Manual Entry',
      beforeSummary: prev
        ? `${prev.checkInTime || '—'} / ${prev.checkOutTime || '—'} (${prev.status})`
        : 'No previous record',
      afterSummary: `${checkIn || '—'} / ${checkOut || '—'} (${finalStatus})`,
      reason: updatedRow.overrideReason,
      actorName: updatedRow.overrideBy,
      createdAt: stamp,
    };

    store.dailyRecords = [
      updatedRow,
      ...store.dailyRecords.filter((r) => r.id !== id),
    ].sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));
    store.auditLogs.unshift(auditEntry);

    await saveBiometricStore(store);
    await Promise.all([tryMirrorDailyRecordsSql([updatedRow]), tryMirrorAuditSql(auditEntry)]);
    return updatedRow;
  });
}

// ============================================================================
// MONTHLY TESTS & MARKS MANAGEMENT (1st & 15th, MAX 20 MARKS, COMPARISON)
// ============================================================================

async function tryMirrorMonthlyTestSql(
  test: MonthlyTestRecord,
  marks: MonthlyTestMarkRecord[]
): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error: testErr } = await supabase.from('monthly_tests').upsert(
      {
        id: test.id,
        session: test.session,
        month_key: test.monthKey,
        test_day: test.testDay,
        test_date: test.testDate,
        class_name: test.className,
        section: test.section,
        subjects: test.subjects,
        max_marks_per_subject: test.maxMarksPerSubject,
        total_max_marks: test.totalMaxMarks,
        title: test.title,
        is_finalized: test.isFinalized,
        finalized_by: test.finalizedBy,
        finalized_at: test.finalizedAt,
        updated_by: test.updatedBy,
        created_at: test.createdAt,
        updated_at: test.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (testErr) {
      if (!isMissingSchemaError(testErr)) {
        console.warn('monthly_tests SQL mirror skipped:', testErr.message);
      }
      return;
    }
    if (marks.length > 0) {
      const rows = marks.map((m) => ({
        id: m.id,
        test_id: test.id,
        student_id: m.studentId,
        student_name: m.studentName,
        admission_no: m.admissionNo,
        roll_no: m.rollNo,
        class_name: m.className,
        section: m.section,
        subject_marks: m.subjectMarks,
        total_obtained: m.totalObtained,
        total_max: m.totalMax,
        percentage: m.percentage,
        grade: m.grade,
        remarks: m.remarks,
        teacher_remarks: m.teacherRemarks,
        absent_subjects_count: m.absentSubjectsCount,
        incomplete_subjects_count: m.incompleteSubjectsCount,
        updated_by: m.updatedBy,
        updated_at: m.updatedAt,
      }));
      const { error: markErr } = await supabase
        .from('monthly_test_marks')
        .upsert(rows, { onConflict: 'id' });
      if (markErr && !isMissingSchemaError(markErr)) {
        console.warn('monthly_test_marks SQL mirror skipped:', markErr.message);
      }
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) console.warn('monthly_tests mirror err:', err);
  }
}

export async function getMonthlyTestWithMarks(params: {
  session: string;
  monthKey: string;
  testDay: MonthlyTestDay;
  className: string;
  section: string;
}): Promise<{
  test: MonthlyTestRecord | null;
  marks: MonthlyTestMarkRecord[];
  allTestsSummary: Array<{
    id: string;
    session: string;
    monthKey: string;
    testDay: MonthlyTestDay;
    testDate: string;
    className: string;
    section: string;
    studentsCount: number;
    subjectsCount: number;
    isFinalized: boolean;
    updatedAt: string;
  }>;
}> {
  const store = await loadMonthlyTestsStore();
  const normClass = normalizeClassName(params.className);
  const normSection = sanitizeStr(params.section || 'A', 10).toUpperCase();
  const match = store.tests.find(
    (t) =>
      t.session === params.session &&
      t.monthKey === params.monthKey &&
      t.testDay === params.testDay &&
      normalizeClassName(t.className) === normClass &&
      t.section.toUpperCase() === normSection
  );

  const marks = match
    ? store.marks
        .filter((m) => m.testId === match.id)
        .map((m) => ({
          ...m,
          admissionNo: m.admissionNo || '',
          teacherRemarks: m.teacherRemarks || '',
          incompleteSubjectsCount: m.incompleteSubjectsCount ?? 0,
        }))
    : [];

  const summary = [...store.tests]
    .sort((a, b) => b.testDate.localeCompare(a.testDate))
    .slice(0, 80)
    .map((t) => ({
      id: t.id,
      session: t.session,
      monthKey: t.monthKey,
      testDay: t.testDay,
      testDate: t.testDate,
      className: t.className,
      section: t.section,
      studentsCount: store.marks.filter((m) => m.testId === t.id).length,
      subjectsCount: t.subjects.length,
      isFinalized: Boolean(t.isFinalized),
      updatedAt: t.updatedAt,
    }));

  return {
    test: match
      ? {
          ...match,
          isFinalized: Boolean(match.isFinalized),
          finalizedBy: match.finalizedBy || '',
          finalizedAt: match.finalizedAt || '',
        }
      : null,
    marks,
    allTestsSummary: summary,
  };
}

export async function saveMonthlyTestAndMarks(params: {
  session: string;
  monthKey: string;
  testDay: MonthlyTestDay;
  customTestDate?: string;
  className: string;
  section: string;
  subjects: string[];
  rows: Array<{
    studentId: string;
    studentName: string;
    admissionNo?: string;
    rollNo: string;
    teacherRemarks?: string;
    subjectMarks: Record<string, SubjectTestMarkValue>;
  }>;
  actorName: string;
  canBypassFinalized?: boolean;
}): Promise<{ test: MonthlyTestRecord; marks: MonthlyTestMarkRecord[] }> {
  return enqueue('monthly_tests', async () => {
    const store = await loadMonthlyTestsStore();
    const normSession = sanitizeStr(params.session, 20);
    const normMonth = sanitizeStr(params.monthKey, 10);
    const testDay: MonthlyTestDay = params.testDay === '15' ? '15' : '1';
    const defaultDate = `${normMonth}-${testDay === '1' ? '01' : '15'}`;
    const testDate =
      params.customTestDate && /^\d{4}-\d{2}-\d{2}$/.test(params.customTestDate)
        ? params.customTestDate
        : defaultDate;
    const normClass = normalizeClassName(params.className);
    const normSection = sanitizeStr(params.section || 'A', 10).toUpperCase();

    const subjects = Array.from(
      new Set(params.subjects.map((s) => sanitizeStr(s, 60)).filter(Boolean))
    );
    if (subjects.length === 0) {
      throw new Error('Please select at least one subject for this test.');
    }

    const existing = store.tests.find(
      (t) =>
        t.session === normSession &&
        t.monthKey === normMonth &&
        t.testDay === testDay &&
        normalizeClassName(t.className) === normClass &&
        t.section.toUpperCase() === normSection
    );

    if (existing?.isFinalized && !params.canBypassFinalized) {
      throw new Error('This test has been finalized. Ask the Principal or Director to reopen it before editing.');
    }

    const now = nowLabel();
    const testId =
      existing?.id ||
      `mt_${normSession.replace(/[^a-z0-9]/gi, '')}_${normMonth.replace(/[^0-9]/g, '')}_d${testDay}_${normClass.replace(/[^a-z0-9]/gi, '')}_${normSection.replace(/[^a-z0-9]/gi, '')}`;

    const testRecord: MonthlyTestRecord = {
      id: testId,
      session: normSession,
      monthKey: normMonth,
      testDay,
      testDate,
      className: normClass,
      section: normSection,
      subjects,
      maxMarksPerSubject: MAX_MONTHLY_TEST_MARK,
      totalMaxMarks: subjects.length * MAX_MONTHLY_TEST_MARK,
      title: `${formatMonthLabel(normMonth)} — ${testDay === '1' ? '1st Test (1 Tarik)' : '2nd Test (15 Tarik)'}`,
      isFinalized: Boolean(existing?.isFinalized),
      finalizedBy: existing?.finalizedBy || '',
      finalizedAt: existing?.finalizedAt || '',
      updatedBy: sanitizeStr(params.actorName, 100),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const nextMarks: MonthlyTestMarkRecord[] = [];
    for (const row of params.rows) {
      const studentId = sanitizeStr(row.studentId, 80);
      const studentName = sanitizeStr(row.studentName, 120);
      if (!studentId || !studentName) continue;

      const cleanSubjectMarks: Record<string, SubjectTestMarkValue> = {};
      for (const subj of subjects) {
        const raw = row.subjectMarks?.[subj];
        if (raw === 'AB' || (typeof raw === 'string' && raw.trim().toUpperCase() === 'AB')) {
          cleanSubjectMarks[subj] = 'AB';
        } else if (raw === '' || raw === null || raw === undefined) {
          cleanSubjectMarks[subj] = '';
        } else {
          const num = Number(raw);
          if (!Number.isFinite(num) || num < 0 || num > MAX_MONTHLY_TEST_MARK) {
            throw new Error(
              `Invalid mark for ${studentName} (${subj}). Marks must be between 0 and ${MAX_MONTHLY_TEST_MARK}, or "AB".`
            );
          }
          cleanSubjectMarks[subj] = Math.round(num * 10) / 10;
        }
      }

      const totals = computeStudentMonthlyTestTotals(subjects, cleanSubjectMarks, MAX_MONTHLY_TEST_MARK);
      nextMarks.push({
        id: `${testId}__${studentId}`,
        testId,
        studentId,
        studentName,
        admissionNo: sanitizeStr(row.admissionNo || '', 40),
        rollNo: sanitizeStr(row.rollNo || '', 20),
        className: normClass,
        section: normSection,
        subjectMarks: cleanSubjectMarks,
        totalObtained: totals.totalObtained,
        totalMax: totals.totalMax,
        percentage: totals.percentage,
        grade: totals.grade,
        remarks: totals.remarks,
        teacherRemarks: sanitizeStr(row.teacherRemarks || '', 200),
        absentSubjectsCount: totals.absentSubjectsCount,
        incompleteSubjectsCount: totals.incompleteSubjectsCount,
        updatedBy: sanitizeStr(params.actorName, 100),
        updatedAt: now,
      });
    }

    store.tests = [testRecord, ...store.tests.filter((t) => t.id !== testId)];
    store.marks = [...store.marks.filter((m) => m.testId !== testId), ...nextMarks];

    await writeJson(MONTHLY_TESTS_PATH, store);
    await tryMirrorMonthlyTestSql(testRecord, nextMarks);

    return { test: testRecord, marks: nextMarks };
  });
}

export async function setMonthlyTestFinalized(params: {
  testId: string;
  finalize: boolean;
  actorName: string;
}): Promise<MonthlyTestRecord> {
  return enqueue('monthly_tests', async () => {
    const store = await loadMonthlyTestsStore();
    const test = store.tests.find((t) => t.id === params.testId);
    if (!test) throw new Error('Save the monthly test marks first before finalizing.');

    const marks = store.marks.filter((m) => m.testId === test.id);
    if (params.finalize) {
      if (marks.length === 0) {
        throw new Error('Cannot finalize an empty test with no student marks.');
      }
      const incompleteCount = marks.reduce((sum, m) => {
        let missing = 0;
        for (const subj of test.subjects) {
          const val = m.subjectMarks?.[subj];
          if (val === '' || val === null || val === undefined) missing += 1;
        }
        return sum + missing;
      }, 0);
      if (incompleteCount > 0) {
        throw new Error(
          `Cannot finalize test: ${incompleteCount} mark cell(s) are still blank. Enter marks (0–20) or mark "AB" for every student.`
        );
      }
    }

    const now = nowLabel();
    const updated: MonthlyTestRecord = {
      ...test,
      isFinalized: params.finalize,
      finalizedBy: params.finalize ? sanitizeStr(params.actorName, 100) : '',
      finalizedAt: params.finalize ? now : '',
      updatedBy: sanitizeStr(params.actorName, 100),
      updatedAt: now,
    };
    store.tests = store.tests.map((t) => (t.id === updated.id ? updated : t));
    await writeJson(MONTHLY_TESTS_PATH, store);
    await tryMirrorMonthlyTestSql(updated, marks);
    return updated;
  });
}

export async function getMonthlyTestComparison(params: {
  session: string;
  monthKey: string;
  className: string;
  section: string;
}) {
  const store = await loadMonthlyTestsStore();
  const normClass = normalizeClassName(params.className);
  const normSec = sanitizeStr(params.section || 'A', 10).toUpperCase();

  const test1 =
    store.tests.find(
      (t) =>
        t.session === params.session &&
        t.monthKey === params.monthKey &&
        t.testDay === '1' &&
        normalizeClassName(t.className) === normClass &&
        t.section.toUpperCase() === normSec
    ) || null;
  const test2 =
    store.tests.find(
      (t) =>
        t.session === params.session &&
        t.monthKey === params.monthKey &&
        t.testDay === '15' &&
        normalizeClassName(t.className) === normClass &&
        t.section.toUpperCase() === normSec
    ) || null;

  const marks1 = test1 ? store.marks.filter((m) => m.testId === test1.id) : [];
  const marks2 = test2 ? store.marks.filter((m) => m.testId === test2.id) : [];
  const subjects = Array.from(new Set([...(test1?.subjects || []), ...(test2?.subjects || [])]));

  return {
    test1,
    test2,
    subjects,
    ...buildTestComparisonData({ test1, marks1, test2, marks2, subjects }),
  };
}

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
  type BiometricBootstrapPayload,
  type BiometricDeviceConfig,
  type BiometricLogRecord,
  type BiometricSyncHistoryRecord,
  computeStudentMonthlyTestTotals,
  DEFAULT_BIOMETRIC_CONFIG,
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
} from '../types/biometricAndTests.ts';
import { normalizeClassName, sanitizeStr, type TeacherRecord } from '../types/school.ts';

const BIOMETRIC_PATH = 'erp/biometric-attendance.json';
const MONTHLY_TESTS_PATH = 'erp/monthly-tests.json';

interface TeacherBiometricMeta {
  enrollId: string;
  shiftStart: string;
  shiftEnd: string;
}

interface BiometricStoreShape {
  config: BiometricDeviceConfig;
  teacherMeta: Record<string, TeacherBiometricMeta>;
  logs: BiometricLogRecord[];
  dailyRecords: StaffAttendanceDailyRecord[];
  syncHistory: BiometricSyncHistoryRecord[];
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

function emptyBiometricStore(): BiometricStoreShape {
  return {
    config: { ...DEFAULT_BIOMETRIC_CONFIG },
    teacherMeta: {},
    logs: [],
    dailyRecords: [],
    syncHistory: [],
  };
}

function emptyMonthlyTestsStore(): MonthlyTestsStoreShape {
  return {
    tests: [],
    marks: [],
  };
}

async function loadBiometricStore(): Promise<BiometricStoreShape> {
  const raw = await readJson<Partial<BiometricStoreShape>>(BIOMETRIC_PATH, {});
  return {
    config: { ...DEFAULT_BIOMETRIC_CONFIG, ...(raw.config || {}) },
    teacherMeta: raw.teacherMeta && typeof raw.teacherMeta === 'object' ? { ...raw.teacherMeta } : {},
    logs: Array.isArray(raw.logs) ? raw.logs : [],
    dailyRecords: Array.isArray(raw.dailyRecords) ? raw.dailyRecords : [],
    syncHistory: Array.isArray(raw.syncHistory) ? raw.syncHistory : [],
  };
}

async function saveBiometricStore(store: BiometricStoreShape): Promise<void> {
  // Keep recent logs bounded in JSON snapshot to stay compact (full log still mirrored to SQL table)
  const bounded: BiometricStoreShape = {
    ...store,
    logs: store.logs.slice(-4000),
    syncHistory: store.syncHistory.slice(0, 120),
    dailyRecords: store.dailyRecords.slice(0, 5000),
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

// Helper to merge teacher biometric metadata from BOTH teachers SQL columns & JSON fallback
export async function getTeacherBiometricMetaMap(): Promise<Record<string, TeacherBiometricMeta>> {
  const store = await loadBiometricStore();
  return store.teacherMeta;
}

export async function attachBiometricMetaToTeachers(
  teachers: TeacherRecord[]
): Promise<TeacherRecord[]> {
  const store = await loadBiometricStore();
  return teachers.map((t) => {
    const meta = store.teacherMeta[t.id];
    return {
      ...t,
      biometricEnrollId: t.biometricEnrollId || meta?.enrollId || '',
      teacherShiftStart: t.teacherShiftStart || meta?.shiftStart || store.config.defaultShiftStart,
      teacherShiftEnd: t.teacherShiftEnd || meta?.shiftEnd || store.config.defaultShiftEnd,
    };
  });
}

async function tryMirrorTeacherBiometricCols(
  teacherId: string,
  meta: TeacherBiometricMeta
): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('teachers')
      .update({
        biometric_enroll_id: meta.enrollId,
        teacher_shift_start: meta.shiftStart,
        teacher_shift_end: meta.shiftEnd,
      })
      .eq('id', teacherId);
    if (error && !isMissingSchemaError(error)) {
      console.warn('Teacher biometric column mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.warn('Teacher biometric column mirror error:', err);
    }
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
      raw_line: l.rawLine || '',
      created_at: l.createdAt,
    }));
    const { error } = await supabase.from('biometric_logs').upsert(rows, { onConflict: 'id' });
    if (error && !isMissingSchemaError(error)) {
      console.warn('biometric_logs SQL mirror skipped:', error.message);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.warn('biometric_logs SQL mirror error:', err);
    }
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
      check_in_time: r.checkInTime,
      check_out_time: r.checkOutTime,
      working_minutes: r.workingMinutes,
      working_hours: r.workingHours,
      punch_count: r.punchCount,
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
    if (!isMissingSchemaError(err)) {
      console.warn('staff_attendance_daily SQL mirror error:', err);
    }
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
    if (!isMissingSchemaError(err)) {
      console.warn('biometric_sync_history SQL mirror error:', err);
    }
  }
}

export async function getBiometricBootstrap(dateFilter?: string): Promise<BiometricBootstrapPayload> {
  const store = await loadBiometricStore();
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
    dailyRecords: sortedDaily.slice(0, 500),
    syncHistory: store.syncHistory.slice(0, 40),
    recentLogs: [...store.logs].slice(-80).reverse(),
  };
}

export async function updateBiometricConfig(
  patch: Partial<Pick<BiometricDeviceConfig, 'deviceModel' | 'connectionMode' | 'graceMinutes' | 'defaultShiftStart' | 'defaultShiftEnd'>>
): Promise<BiometricDeviceConfig> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    store.config = {
      ...store.config,
      deviceModel: sanitizeStr(patch.deviceModel || store.config.deviceModel, 80) || 'ZKTeco LX50',
      connectionMode:
        sanitizeStr(patch.connectionMode || store.config.connectionMode, 80) ||
        'USB / Local Computer Sync',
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
    return store.config;
  });
}

export async function saveTeacherBiometricMappings(
  mappings: Array<{
    teacherId: string;
    enrollId?: string;
    shiftStart?: string;
    shiftEnd?: string;
  }>
): Promise<Record<string, TeacherBiometricMeta>> {
  return enqueue('biometric', async () => {
    const store = await loadBiometricStore();
    for (const item of mappings) {
      const teacherId = sanitizeStr(item.teacherId, 80);
      if (!teacherId) continue;
      const prev = store.teacherMeta[teacherId] || {
        enrollId: '',
        shiftStart: store.config.defaultShiftStart,
        shiftEnd: store.config.defaultShiftEnd,
      };
      const next: TeacherBiometricMeta = {
        enrollId:
          item.enrollId !== undefined ? sanitizeStr(item.enrollId, 40) : prev.enrollId,
        shiftStart:
          item.shiftStart !== undefined
            ? normalizeHHMM(item.shiftStart, prev.shiftStart)
            : prev.shiftStart,
        shiftEnd:
          item.shiftEnd !== undefined
            ? normalizeHHMM(item.shiftEnd, prev.shiftEnd)
            : prev.shiftEnd,
      };
      store.teacherMeta[teacherId] = next;
      await tryMirrorTeacherBiometricCols(teacherId, next);
    }
    await saveBiometricStore(store);
    return store.teacherMeta;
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
    const teachers = rawTeachers.map((t) => {
      const meta = store.teacherMeta[t.id];
      return {
        ...t,
        biometricEnrollId: sanitizeStr(t.biometricEnrollId || meta?.enrollId || '', 40),
        teacherShiftStart: normalizeHHMM(
          t.teacherShiftStart || meta?.shiftStart || store.config.defaultShiftStart,
          store.config.defaultShiftStart
        ),
        teacherShiftEnd: normalizeHHMM(
          t.teacherShiftEnd || meta?.shiftEnd || store.config.defaultShiftEnd,
          store.config.defaultShiftEnd
        ),
      };
    });

    const teacherByEnroll = new Map<string, (typeof teachers)[number]>();
    for (const t of teachers) {
      if (t.biometricEnrollId) {
        teacherByEnroll.set(t.biometricEnrollId.toLowerCase(), t);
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
          if (p.timestamp) return `${eid}\t${sanitizeStr(String(p.timestamp), 40)}\t${p.punchState || 'auto'}\t${p.verifyMode || '1'}`;
          if (p.punchDate && p.punchTime) return `${eid}\t${sanitizeStr(String(p.punchDate), 16)} ${sanitizeStr(String(p.punchTime), 16)}\t${p.punchState || 'auto'}\t${p.verifyMode || '1'}`;
          return '';
        })
        .filter(Boolean);
      const parsed = parseBiometricLogText(lines.join('\n'));
      totalLines += lines.length;
      parsedPunches = parsedPunches.concat(parsed.punches);
    }

    const batchId = makeSafeId('bio_batch');
    const createdAt = nowLabel();
    const deviceModel = sanitizeStr(params.deviceModel || store.config.deviceModel || 'ZKTeco LX50', 80);

    const existingKeys = new Set(
      store.logs.map((l) => `${l.enrollId.toLowerCase()}__${l.punchTimestamp}`)
    );

    const newLogs: BiometricLogRecord[] = [];
    const unmatchedSet = new Set<string>();
    const affectedDatesSet = new Set<string>();
    const affectedPairs = new Map<string, { date: string; teacher: (typeof teachers)[number] }>();
    let matchedCount = 0;

    for (const p of parsedPunches) {
      const matchedTeacher = teacherByEnroll.get(p.enrollId.toLowerCase());
      if (matchedTeacher) {
        matchedCount += 1;
        affectedDatesSet.add(p.punchDate);
        affectedPairs.set(`${p.punchDate}__${matchedTeacher.id}`, {
          date: p.punchDate,
          teacher: matchedTeacher,
        });
      } else {
        unmatchedSet.add(p.enrollId);
      }

      const dedupKey = `${p.enrollId.toLowerCase()}__${p.punchTimestamp}`;
      if (existingKeys.has(dedupKey)) continue;
      existingKeys.add(dedupKey);

      newLogs.push({
        id: makeSafeId('biolog'),
        deviceModel,
        enrollId: p.enrollId,
        teacherId: matchedTeacher?.id || '',
        teacherName: matchedTeacher?.name || '',
        punchTimestamp: p.punchTimestamp,
        punchDate: p.punchDate,
        punchTime: p.punchTime,
        verifyMode: p.verifyMode,
        punchState: p.punchState,
        source: 'Biometric',
        syncBatchId: batchId,
        rawLine: p.rawLine,
        createdAt,
      });
    }

    store.logs.push(...newLogs);

    // Recompute dual-time daily records for every affected (date, teacher)
    const dailyMap = new Map<string, StaffAttendanceDailyRecord>();
    for (const r of store.dailyRecords) {
      dailyMap.set(`${r.attendanceDate}__${r.teacherId}`, r);
    }

    const updatedDailyRows: StaffAttendanceDailyRecord[] = [];
    for (const { date, teacher } of affectedPairs.values()) {
      const key = `${date}__${teacher.id}`;
      const existingDaily = dailyMap.get(key);
      // Do not clobber manual admin overrides automatically
      if (existingDaily?.isOverridden) {
        updatedDailyRows.push(existingDaily);
        continue;
      }

      const teacherPunches = store.logs
        .filter(
          (l) =>
            l.punchDate === date &&
            (l.teacherId === teacher.id ||
              (teacher.biometricEnrollId &&
                l.enrollId.toLowerCase() === teacher.biometricEnrollId.toLowerCase()))
        )
        .map((l) => ({
          ...l,
          mins: parseTimeToMinutes(l.punchTime) ?? -1,
        }))
        .filter((l) => l.mins >= 0)
        .sort((a, b) => a.mins - b.mins);

      let checkInTime = '';
      let checkOutTime = '';

      if (teacherPunches.length === 1) {
        const only = teacherPunches[0];
        if (only.punchState === 'Out') {
          checkOutTime = only.punchTime.slice(0, 5);
        } else {
          checkInTime = only.punchTime.slice(0, 5);
        }
      } else if (teacherPunches.length >= 2) {
        const first = teacherPunches[0];
        const last = teacherPunches[teacherPunches.length - 1];
        checkInTime = first.punchTime.slice(0, 5);
        // Treat duplicate bounce punches within 1 minute as a single punch
        if (last.mins - first.mins >= 2) {
          checkOutTime = last.punchTime.slice(0, 5);
        }
      }

      const evaluated = evaluateDailyStaffStatus({
        checkInTime,
        checkOutTime,
        scheduledStart: teacher.teacherShiftStart,
        scheduledEnd: teacher.teacherShiftEnd,
        graceMinutes: store.config.graceMinutes,
      });

      const nextRow: StaffAttendanceDailyRecord = {
        id: key,
        attendanceDate: date,
        teacherId: teacher.id,
        teacherName: teacher.name,
        enrollId: teacher.biometricEnrollId,
        scheduledStart: teacher.teacherShiftStart,
        scheduledEnd: teacher.teacherShiftEnd,
        graceMinutes: store.config.graceMinutes,
        checkInTime,
        checkOutTime,
        workingMinutes: evaluated.workingMinutes,
        workingHours: evaluated.workingHours,
        punchCount: evaluated.punchCount,
        source: 'Biometric',
        status: evaluated.status,
        isOverridden: false,
        overrideReason: '',
        overrideBy: '',
        updatedAt: createdAt,
      };
      dailyMap.set(key, nextRow);
      updatedDailyRows.push(nextRow);
    }

    store.dailyRecords = Array.from(dailyMap.values()).sort((a, b) =>
      b.attendanceDate.localeCompare(a.attendanceDate)
    );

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
      unmatchedEnrollIds: Array.from(unmatchedSet).slice(0, 50),
      affectedDates: Array.from(affectedDatesSet).sort(),
      status,
      notes:
        parsedPunches.length === 0
          ? 'No valid punch lines found. Check ZKTeco .dat/.csv/.txt format.'
          : `${newLogs.length} new punch(es) stored, ${updatedDailyRows.length} daily staff record(s) recalculated.`,
      syncedBy: sanitizeStr(params.syncedBy || 'Admin', 100),
      syncedAt: createdAt,
    };

    store.syncHistory.unshift(historyEntry);
    if (parsedPunches.length > 0) {
      store.config = {
        ...store.config,
        deviceModel,
        status: 'Connected',
        lastSyncedAt: createdAt,
        lastSyncedBy: historyEntry.syncedBy,
        lastBatchCount: newLogs.length,
      };
    }

    await saveBiometricStore(store);
    await Promise.all([
      tryMirrorBiometricLogsSql(newLogs),
      tryMirrorDailyRecordsSql(updatedDailyRows),
      tryMirrorSyncHistorySql(historyEntry),
    ]);

    return {
      historyEntry,
      config: store.config,
      affectedRecords: updatedDailyRows,
    };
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
    if (!teacher) {
      throw new Error('Teacher not found.');
    }
    const meta = store.teacherMeta[teacher.id];
    const schedStart = normalizeHHMM(
      teacher.teacherShiftStart || meta?.shiftStart || store.config.defaultShiftStart,
      store.config.defaultShiftStart
    );
    const schedEnd = normalizeHHMM(
      teacher.teacherShiftEnd || meta?.shiftEnd || store.config.defaultShiftEnd,
      store.config.defaultShiftEnd
    );
    const checkIn = params.checkInTime ? normalizeHHMM(params.checkInTime, '') : '';
    const checkOut = params.checkOutTime ? normalizeHHMM(params.checkOutTime, '') : '';
    const evaluated = evaluateDailyStaffStatus({
      checkInTime: checkIn,
      checkOutTime: checkOut,
      scheduledStart: schedStart,
      scheduledEnd: schedEnd,
      graceMinutes: store.config.graceMinutes,
    });

    const allowedStatuses: StaffDailyStatus[] = [
      'Present',
      'Late',
      'Early Exit',
      'Late & Early Exit',
      'Half Day / Missing Punch',
      'Absent',
      'Leave',
    ];
    const finalStatus: StaffDailyStatus =
      params.status && allowedStatuses.includes(params.status)
        ? params.status
        : evaluated.status;

    const id = `${params.attendanceDate}__${teacher.id}`;
    const updatedRow: StaffAttendanceDailyRecord = {
      id,
      attendanceDate: params.attendanceDate,
      teacherId: teacher.id,
      teacherName: teacher.name,
      enrollId: teacher.biometricEnrollId || meta?.enrollId || '',
      scheduledStart: schedStart,
      scheduledEnd: schedEnd,
      graceMinutes: store.config.graceMinutes,
      checkInTime: checkIn,
      checkOutTime: checkOut,
      workingMinutes: evaluated.workingMinutes,
      workingHours: evaluated.workingHours,
      punchCount: evaluated.punchCount,
      source: params.source || 'Manual',
      status: finalStatus,
      isOverridden: true,
      overrideReason: sanitizeStr(params.overrideReason, 240),
      overrideBy: sanitizeStr(params.actorName, 100),
      updatedAt: nowLabel(),
    };

    const next = store.dailyRecords.filter((r) => r.id !== id);
    next.unshift(updatedRow);
    store.dailyRecords = next.sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));

    await saveBiometricStore(store);
    await tryMirrorDailyRecordsSql([updatedRow]);
    return updatedRow;
  });
}

// ============================================================================
// BI-MONTHLY STUDENT TEST REPORTS (1st & 15th, MAX 20 MARKS)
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
        roll_no: m.rollNo,
        class_name: m.className,
        section: m.section,
        subject_marks: m.subjectMarks,
        total_obtained: m.totalObtained,
        total_max: m.totalMax,
        percentage: m.percentage,
        grade: m.grade,
        remarks: m.remarks,
        absent_subjects_count: m.absentSubjectsCount,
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
    if (!isMissingSchemaError(err)) {
      console.warn('monthly_tests SQL mirror error:', err);
    }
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

  const marks = match ? store.marks.filter((m) => m.testId === match.id) : [];

  const summary = [...store.tests]
    .sort((a, b) => b.testDate.localeCompare(a.testDate))
    .slice(0, 60)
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
      updatedAt: t.updatedAt,
    }));

  return { test: match || null, marks, allTestsSummary: summary };
}

export async function saveMonthlyTestAndMarks(params: {
  session: string;
  monthKey: string;
  testDay: MonthlyTestDay;
  className: string;
  section: string;
  subjects: string[];
  rows: Array<{
    studentId: string;
    studentName: string;
    rollNo: string;
    subjectMarks: Record<string, SubjectTestMarkValue>;
  }>;
  actorName: string;
}): Promise<{ test: MonthlyTestRecord; marks: MonthlyTestMarkRecord[] }> {
  return enqueue('monthly_tests', async () => {
    const store = await loadMonthlyTestsStore();
    const normSession = sanitizeStr(params.session, 20);
    const normMonth = sanitizeStr(params.monthKey, 10);
    const testDay: MonthlyTestDay = params.testDay === '15' ? '15' : '1';
    const testDate = `${normMonth}-${testDay === '1' ? '01' : '15'}`;
    const normClass = normalizeClassName(params.className);
    const normSection = sanitizeStr(params.section || 'A', 10).toUpperCase();

    const subjects = Array.from(
      new Set(
        params.subjects
          .map((s) => sanitizeStr(s, 60))
          .filter(Boolean)
      )
    );
    if (subjects.length === 0) {
      throw new Error('Please select at least one subject for this test.');
    }

    const now = nowLabel();
    const existing = store.tests.find(
      (t) =>
        t.session === normSession &&
        t.monthKey === normMonth &&
        t.testDay === testDay &&
        normalizeClassName(t.className) === normClass &&
        t.section.toUpperCase() === normSection
    );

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
        rollNo: sanitizeStr(row.rollNo || '', 20),
        className: normClass,
        section: normSection,
        subjectMarks: cleanSubjectMarks,
        totalObtained: totals.totalObtained,
        totalMax: totals.totalMax,
        percentage: totals.percentage,
        grade: totals.grade,
        remarks: totals.remarks,
        absentSubjectsCount: totals.absentSubjectsCount,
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

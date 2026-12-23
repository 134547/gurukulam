import { apiRequest } from './apiClient';
import type {
  BiometricBootstrapPayload,
  BiometricDeviceConfig,
  BiometricSyncHistoryRecord,
  ComparisonStudentRow,
  DayOfWeekShort,
  MonthlyTestDay,
  MonthlyTestMarkRecord,
  MonthlyTestRecord,
  StaffAttendanceDailyRecord,
  StaffAttendanceSource,
  StaffDailyStatus,
  SubjectTestMarkValue,
  TeacherScheduleConfig,
} from '../types/biometricAndTests';

export function fetchBiometricStatusApi(date?: string): Promise<BiometricBootstrapPayload> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  return apiRequest<BiometricBootstrapPayload>(`/api/biometric/status${qs}`);
}

export function fetchMyBiometricAttendanceApi(): Promise<{
  records: StaffAttendanceDailyRecord[];
}> {
  return apiRequest('/api/biometric/my-attendance');
}

export function updateBiometricConfigApi(
  payload: Partial<
    Pick<
      BiometricDeviceConfig,
      'deviceName' | 'deviceModel' | 'connectionMode' | 'graceMinutes' | 'defaultShiftStart' | 'defaultShiftEnd'
    >
  >
): Promise<{ config: BiometricDeviceConfig }> {
  return apiRequest('/api/biometric/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function saveTeacherBiometricMappingsApi(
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
  }>
): Promise<{ ok: boolean; schedules: Record<string, TeacherScheduleConfig> }> {
  return apiRequest('/api/biometric/mappings', {
    method: 'PUT',
    body: JSON.stringify({ mappings }),
  });
}

export function syncBiometricLogsApi(payload: {
  syncMode?: 'USB Upload' | 'API Bridge' | 'Manual Sync';
  fileName?: string;
  rawText?: string;
  deviceModel?: string;
  punches?: Array<{
    enrollId?: string;
    enroll_id?: string;
    timestamp?: string;
    punchDate?: string;
    punchTime?: string;
    verifyMode?: string;
    punchState?: string;
  }>;
}): Promise<{
  historyEntry: BiometricSyncHistoryRecord;
  config: BiometricDeviceConfig;
  affectedRecords: StaffAttendanceDailyRecord[];
}> {
  return apiRequest('/api/biometric/sync', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function retryFailedBiometricApi(): Promise<{
  historyEntry: BiometricSyncHistoryRecord;
  config: BiometricDeviceConfig;
  affectedRecords: StaffAttendanceDailyRecord[];
}> {
  return apiRequest('/api/biometric/retry-failed', {
    method: 'POST',
  });
}

export function overrideBiometricDailyRecordApi(payload: {
  attendanceDate: string;
  teacherId: string;
  checkInTime: string;
  checkOutTime: string;
  status?: StaffDailyStatus;
  source?: StaffAttendanceSource;
  overrideReason: string;
}): Promise<{ record: StaffAttendanceDailyRecord }> {
  return apiRequest('/api/biometric/override', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface MonthlyTestFetchResponse {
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
}

export function fetchMonthlyTestApi(params: {
  session: string;
  monthKey: string;
  testDay: MonthlyTestDay;
  className: string;
  section: string;
}): Promise<MonthlyTestFetchResponse> {
  const qs = new URLSearchParams({
    session: params.session,
    monthKey: params.monthKey,
    testDay: params.testDay,
    className: params.className,
    section: params.section,
  }).toString();
  return apiRequest<MonthlyTestFetchResponse>(`/api/monthly-tests?${qs}`);
}

export function saveMonthlyTestApi(payload: {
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
}): Promise<{ test: MonthlyTestRecord; marks: MonthlyTestMarkRecord[] }> {
  return apiRequest('/api/monthly-tests/save', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function finalizeMonthlyTestApi(payload: {
  testId: string;
  finalize: boolean;
}): Promise<{ test: MonthlyTestRecord }> {
  return apiRequest('/api/monthly-tests/finalize', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface MonthlyTestComparisonResponse {
  test1: MonthlyTestRecord | null;
  test2: MonthlyTestRecord | null;
  subjects: string[];
  rows: ComparisonStudentRow[];
  classAvg1: number;
  classAvg2: number;
  classPctDiff: number;
  improvedCount: number;
  declinedCount: number;
}

export function fetchMonthlyTestComparisonApi(params: {
  session: string;
  monthKey: string;
  className: string;
  section: string;
}): Promise<MonthlyTestComparisonResponse> {
  const qs = new URLSearchParams({
    session: params.session,
    monthKey: params.monthKey,
    className: params.className,
    section: params.section,
  }).toString();
  return apiRequest<MonthlyTestComparisonResponse>(`/api/monthly-tests/compare?${qs}`);
}

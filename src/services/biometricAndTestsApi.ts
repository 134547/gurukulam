import { apiRequest } from './apiClient';
import type {
  BiometricBootstrapPayload,
  BiometricDeviceConfig,
  BiometricSyncHistoryRecord,
  MonthlyTestDay,
  MonthlyTestMarkRecord,
  MonthlyTestRecord,
  StaffAttendanceDailyRecord,
  StaffAttendanceSource,
  StaffDailyStatus,
  SubjectTestMarkValue,
} from '../types/biometricAndTests';

export function fetchBiometricStatusApi(date?: string): Promise<BiometricBootstrapPayload> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  return apiRequest<BiometricBootstrapPayload>(`/api/biometric/status${qs}`);
}

export function updateBiometricConfigApi(
  payload: Partial<
    Pick<
      BiometricDeviceConfig,
      'deviceModel' | 'connectionMode' | 'graceMinutes' | 'defaultShiftStart' | 'defaultShiftEnd'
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
    enrollId?: string;
    shiftStart?: string;
    shiftEnd?: string;
  }>
): Promise<{ ok: boolean }> {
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
  className: string;
  section: string;
  subjects: string[];
  rows: Array<{
    studentId: string;
    studentName: string;
    rollNo: string;
    subjectMarks: Record<string, SubjectTestMarkValue>;
  }>;
}): Promise<{ test: MonthlyTestRecord; marks: MonthlyTestMarkRecord[] }> {
  return apiRequest('/api/monthly-tests/save', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

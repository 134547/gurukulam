import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Edit3,
  FileSpreadsheet,
  Fingerprint,
  History,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Terminal,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import type { TeacherRecord } from '../types/school';
import {
  ALL_DAYS_OF_WEEK,
  DEFAULT_BIOMETRIC_CONFIG,
  DEFAULT_WORKING_DAYS,
  formatWorkingDuration,
  type AttendanceAuditEntry,
  type BiometricConnectionStatus,
  type BiometricDeviceConfig,
  type BiometricLogRecord,
  type BiometricSyncHistoryRecord,
  type DayOfWeekShort,
  type StaffAttendanceDailyRecord,
  type StaffAttendanceSource,
  type StaffDailyStatus,
  type TeacherScheduleConfig,
} from '../types/biometricAndTests';
import {
  fetchBiometricStatusApi,
  overrideBiometricDailyRecordApi,
  retryFailedBiometricApi,
  saveTeacherBiometricMappingsApi,
  syncBiometricLogsApi,
  updateBiometricConfigApi,
} from '../services/biometricAndTestsApi';

interface BiometricDeviceSyncTabProps {
  teachers: TeacherRecord[];
  onRefreshData: () => Promise<void>;
}

type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'individual'
  | 'late'
  | 'early'
  | 'missing'
  | 'hours';

const STATUS_STYLES: Record<StaffDailyStatus, string> = {
  'Complete Attendance': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Late: 'bg-amber-50 text-amber-800 border-amber-200',
  'Early Departure': 'bg-orange-50 text-orange-800 border-orange-200',
  'Late & Early Departure': 'bg-rose-50 text-rose-800 border-rose-200',
  'Missing IN': 'bg-sky-50 text-sky-800 border-sky-200',
  'Missing OUT': 'bg-sky-50 text-sky-800 border-sky-200',
  Absent: 'bg-red-50 text-red-700 border-red-200',
  Leave: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const CONNECTION_STYLES: Record<BiometricConnectionStatus, { badge: string; dot: string }> = {
  Connected: {
    badge: 'bg-emerald-500/20 text-emerald-100 border-emerald-400/40',
    dot: 'bg-emerald-400',
  },
  Syncing: {
    badge: 'bg-sky-500/20 text-sky-100 border-sky-400/40',
    dot: 'bg-sky-300 animate-pulse',
  },
  Error: {
    badge: 'bg-red-500/25 text-red-100 border-red-400/40',
    dot: 'bg-red-400',
  },
  Disconnected: {
    badge: 'bg-amber-500/20 text-amber-100 border-amber-400/40',
    dot: 'bg-amber-400',
  },
};

const SOURCE_STYLES: Record<StaffAttendanceSource, string> = {
  Biometric: 'bg-[#0b245b]/10 text-[#0b245b]',
  'Face Scan': 'bg-purple-50 text-purple-700',
  Manual: 'bg-slate-100 text-slate-700',
};

const ALL_STATUSES: StaffDailyStatus[] = [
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

function formatDateTime(iso: string): string {
  if (!iso) return 'Never synced';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftIsoDate(dateStr: string, daysDelta: number): string {
  const base = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setUTCDate(base.getUTCDate() + daysDelta);
  return base.toISOString().slice(0, 10);
}

function extractWorkbookText(buffer: ArrayBuffer): string {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sections: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });
    for (const row of rows) {
      const cleaned = row.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim());
      if (cleaned.some(Boolean)) {
        sections.push(cleaned.join('\t'));
      }
    }
  }
  return sections.join('\n');
}

export const BiometricDeviceSyncTab: React.FC<BiometricDeviceSyncTabProps> = ({
  teachers,
  onRefreshData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [config, setConfig] = useState<BiometricDeviceConfig>({ ...DEFAULT_BIOMETRIC_CONFIG });
  const [schedules, setSchedules] = useState<Record<string, TeacherScheduleConfig>>({});
  const [dailyRecords, setDailyRecords] = useState<StaffAttendanceDailyRecord[]>([]);
  const [syncHistory, setSyncHistory] = useState<BiometricSyncHistoryRecord[]>([]);
  const [recentLogs, setRecentLogs] = useState<BiometricLogRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditEntry[]>([]);

  const [showSyncLogs, setShowSyncLogs] = useState(false);
  const [showBridgeGuide, setShowBridgeGuide] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [logsSubTab, setLogsSubTab] = useState<'batches' | 'punches' | 'audit'>('batches');

  // Report Filters
  const [reportType, setReportType] = useState<ReportType>('daily');
  const [dateFilter, setDateFilter] = useState<string>(getTodayIso());
  const [monthFilter, setMonthFilter] = useState<string>(getTodayIso().slice(0, 7));
  const [teacherFilter, setTeacherFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Editable mapping & schedule drafts
  const [scheduleDraft, setScheduleDraft] = useState<Record<string, TeacherScheduleConfig>>({});
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);

  // Override Modal State
  const [overrideTarget, setOverrideTarget] = useState<StaffAttendanceDailyRecord | null>(null);
  const [overrideForm, setOverrideForm] = useState({
    checkInTime: '',
    checkOutTime: '',
    status: 'Complete Attendance' as StaffDailyStatus,
    source: 'Manual' as StaffAttendanceSource,
    overrideReason: '',
  });

  const loadBiometricData = useCallback(async (overrideBusyStatus?: boolean) => {
    if (!overrideBusyStatus) setLoading(true);
    setError(null);
    try {
      // Load full history so Weekly/Monthly/Individual reports always work smoothly
      const res = await fetchBiometricStatusApi();
      setConfig(res.config);
      setSchedules(res.schedules || {});
      setDailyRecords(res.dailyRecords || []);
      setSyncHistory(res.syncHistory || []);
      setRecentLogs(res.recentLogs || []);
      setAuditLogs(res.auditLogs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load biometric sync data.');
    } finally {
      if (!overrideBusyStatus) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBiometricData();
  }, [loadBiometricData]);

  useEffect(() => {
    const next: Record<string, TeacherScheduleConfig> = {};
    for (const t of teachers) {
      const saved = schedules[t.id];
      next[t.id] = {
        teacherId: t.id,
        teacherName: t.name,
        enrollId: saved?.enrollId ?? t.biometricEnrollId ?? '',
        workingDays:
          saved?.workingDays?.length
            ? saved.workingDays
            : [...DEFAULT_WORKING_DAYS],
        shiftStart: saved?.shiftStart || t.teacherShiftStart || config.defaultShiftStart || '08:30',
        shiftEnd: saved?.shiftEnd || t.teacherShiftEnd || config.defaultShiftEnd || '15:00',
        graceMinutes: Number.isFinite(saved?.graceMinutes) ? saved.graceMinutes : config.graceMinutes,
        lateThresholdMinutes: Number.isFinite(saved?.lateThresholdMinutes)
          ? saved.lateThresholdMinutes
          : config.graceMinutes,
        earlyDepartureMinutes: Number.isFinite(saved?.earlyDepartureMinutes)
          ? saved.earlyDepartureMinutes
          : 0,
        breakMinutes: Number.isFinite(saved?.breakMinutes) ? saved.breakMinutes : 0,
      };
    }
    setScheduleDraft(next);
  }, [teachers, schedules, config.defaultShiftStart, config.defaultShiftEnd, config.graceMinutes]);

  const handleSaveConfig = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateBiometricConfigApi({
        deviceName: config.deviceName,
        deviceModel: config.deviceModel,
        graceMinutes: config.graceMinutes,
        defaultShiftStart: config.defaultShiftStart,
        defaultShiftEnd: config.defaultShiftEnd,
      });
      setConfig(res.config);
      setNotice('Biometric device settings and default shift rules saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save device configuration.');
    } finally {
      setBusy(false);
    }
  };

  const checkDuplicateEnrollIds = (draftMap: Record<string, TeacherScheduleConfig>): string | null => {
    const seen = new Map<string, string>();
    for (const t of teachers) {
      const eid = (draftMap[t.id]?.enrollId || '').trim();
      if (!eid) continue;
      const key = eid.toLowerCase();
      const prevName = seen.get(key);
      if (prevName) {
        return `Duplicate Enroll ID "${eid}" assigned to both ${prevName} and ${t.name}. Each staff member must have a unique device ID.`;
      }
      seen.set(key, t.name);
    }
    return null;
  };

  const handleSaveMappings = async (singleDraft?: TeacherScheduleConfig) => {
    const nextDraft = singleDraft
      ? { ...scheduleDraft, [singleDraft.teacherId]: singleDraft }
      : scheduleDraft;
    const dupErr = checkDuplicateEnrollIds(nextDraft);
    if (dupErr) {
      setError(dupErr);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const list = singleDraft ? [singleDraft] : teachers.map((t) => nextDraft[t.id]).filter(Boolean);
      const res = await saveTeacherBiometricMappingsApi(
        list.map((s) => ({
          teacherId: s.teacherId,
          teacherName: s.teacherName,
          enrollId: s.enrollId.trim(),
          workingDays: s.workingDays,
          shiftStart: s.shiftStart,
          shiftEnd: s.shiftEnd,
          graceMinutes: Number(s.graceMinutes) || 0,
          lateThresholdMinutes: Number(s.lateThresholdMinutes) || 0,
          earlyDepartureMinutes: Number(s.earlyDepartureMinutes) || 0,
          breakMinutes: Number(s.breakMinutes) || 0,
        }))
      );
      setSchedules(res.schedules);
      await onRefreshData();
      setEditingScheduleId(null);
      setNotice(
        singleDraft
          ? `Saved biometric ID & schedule for ${singleDraft.teacherName}.`
          : `Saved biometric Enroll IDs & individual schedules for ${list.length} staff member(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save teacher mappings.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const prevStatus = config.status;
    setConfig((p) => ({ ...p, status: 'Syncing' }));
    try {
      await loadBiometricData(true);
      setNotice(
        'Status refreshed from server. Because ZKTeco LX50 uses USB SSR export (no direct cloud push), upload a USB log file or run the local PC sync script to push new punches.'
      );
    } catch (err) {
      setConfig((p) => ({ ...p, status: prevStatus === 'Connected' ? 'Error' : 'Disconnected' }));
      setError(err instanceof Error ? err.message : 'Sync refresh failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryFailed = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await retryFailedBiometricApi();
      setConfig(res.config);
      await loadBiometricData(true);
      setNotice(res.historyEntry.notes || `Retried failed punches: ${res.historyEntry.matchedPunches} matched.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry unmapped/failed records.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const lower = file.name.toLowerCase();
    const isExcel = /\.(xls|xlsx)$/i.test(lower);
    const isText = /\.(dat|csv|txt)$/i.test(lower);
    if (!isExcel && !isText) {
      setError('Upload a valid ZKTeco LX50 export file (.xls, .xlsx, .dat, .csv, or .txt).');
      return;
    }
    if (file.size > 5_000_000) {
      setError('Log file is too large (max 5 MB). Export by month from the LX50 USB drive.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    setConfig((p) => ({ ...p, status: 'Syncing' }));
    try {
      const rawText = isExcel ? extractWorkbookText(await file.arrayBuffer()) : await file.text();
      if (!rawText.trim()) {
        throw new Error('The uploaded file appears empty. Verify the USB export from your ZKTeco LX50.');
      }
      const res = await syncBiometricLogsApi({
        syncMode: 'USB Upload',
        fileName: file.name,
        rawText,
        deviceModel: config.deviceModel || 'ZKTeco LX50',
      });
      setConfig(res.config);
      await loadBiometricData(true);
      const h = res.historyEntry;
      const unmatchedMsg =
        h.unmatchedEnrollIds.length > 0
          ? ` Pending unmapped Enroll IDs: ${h.unmatchedEnrollIds.join(', ')}. Map them below and click "Retry Failed Records".`
          : '';
      setNotice(
        `Processed ${h.fileName}: ${h.parsedPunches} punch(es) parsed, ${h.matchedPunches} matched, ${h.failedPunches} failed/unmapped.${unmatchedMsg}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric log upload failed.');
      await loadBiometricData(true);
    } finally {
      setBusy(false);
    }
  };

  const openOverride = (rec: StaffAttendanceDailyRecord) => {
    setOverrideTarget(rec);
    setOverrideForm({
      checkInTime: rec.checkInTime || '',
      checkOutTime: rec.checkOutTime || '',
      status: rec.status,
      source: 'Manual',
      overrideReason: rec.overrideReason || '',
    });
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    if (!overrideForm.overrideReason.trim()) {
      setError('A clear reason is required when manually overriding attendance.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await overrideBiometricDailyRecordApi({
        attendanceDate: overrideTarget.attendanceDate,
        teacherId: overrideTarget.teacherId,
        checkInTime: overrideForm.checkInTime,
        checkOutTime: overrideForm.checkOutTime,
        status: overrideForm.status,
        source: overrideForm.source,
        overrideReason: overrideForm.overrideReason.trim(),
      });
      setOverrideTarget(null);
      await loadBiometricData(true);
      setNotice(
        `Updated record for ${overrideTarget.teacherName} (${overrideTarget.attendanceDate}). Original biometric punches preserved in audit history.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Override failed.');
    } finally {
      setBusy(false);
    }
  };

  // Filtered records based on reportType + filters
  const reportRecords = useMemo(() => {
    const weekStart = shiftIsoDate(dateFilter, -6);
    const q = searchQuery.trim().toLowerCase();

    return dailyRecords
      .filter((r) => {
        if (reportType === 'daily' && dateFilter && r.attendanceDate !== dateFilter) return false;
        if (reportType === 'weekly' && dateFilter && (r.attendanceDate < weekStart || r.attendanceDate > dateFilter)) {
          return false;
        }
        if (reportType === 'monthly' && monthFilter && !r.attendanceDate.startsWith(monthFilter)) return false;
        if (reportType === 'late' && !r.isLate && !r.status.includes('Late')) return false;
        if (reportType === 'early' && !r.isEarlyDeparture && !r.status.includes('Early')) return false;
        if (reportType === 'missing' && !r.isMissingIn && !r.isMissingOut && !r.status.includes('Missing')) return false;
        if (teacherFilter !== 'ALL' && r.teacherId !== teacherFilter) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (q) {
          const hit =
            r.teacherName.toLowerCase().includes(q) ||
            r.enrollId.toLowerCase().includes(q) ||
            r.attendanceDate.includes(q) ||
            r.status.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => `${b.attendanceDate}${a.teacherName}`.localeCompare(`${a.attendanceDate}${b.teacherName}`));
  }, [dailyRecords, reportType, dateFilter, monthFilter, teacherFilter, statusFilter, searchQuery]);

  const hoursSummaryByTeacher = useMemo(() => {
    const map = new Map<
      string,
      {
        teacherId: string;
        teacherName: string;
        enrollId: string;
        days: number;
        complete: number;
        late: number;
        early: number;
        missing: number;
        totalMinutes: number;
      }
    >();
    for (const r of reportRecords) {
      const cur = map.get(r.teacherId) || {
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        enrollId: r.enrollId,
        days: 0,
        complete: 0,
        late: 0,
        early: 0,
        missing: 0,
        totalMinutes: 0,
      };
      cur.days += 1;
      if (r.isComplete) cur.complete += 1;
      if (r.isLate || r.status.includes('Late')) cur.late += 1;
      if (r.isEarlyDeparture || r.status.includes('Early')) cur.early += 1;
      if (r.isMissingIn || r.isMissingOut) cur.missing += 1;
      cur.totalMinutes += r.workingMinutes || 0;
      map.set(r.teacherId, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.teacherName.localeCompare(b.teacherName));
  }, [reportRecords]);

  const reportStats = useMemo(() => {
    const totalMinutes = reportRecords.reduce((s, r) => s + (r.workingMinutes || 0), 0);
    return {
      total: reportRecords.length,
      complete: reportRecords.filter((r) => r.isComplete).length,
      late: reportRecords.filter((r) => r.isLate || r.status.includes('Late')).length,
      early: reportRecords.filter((r) => r.isEarlyDeparture || r.status.includes('Early')).length,
      missing: reportRecords.filter((r) => r.isMissingIn || r.isMissingOut).length,
      totalHoursLabel: formatWorkingDuration(totalMinutes),
    };
  }, [reportRecords]);

  const handleExportExcel = () => {
    if (reportType === 'hours') {
      const sheetRows = hoursSummaryByTeacher.map((row) => ({
        'Teacher Name': row.teacherName,
        'Enroll ID': row.enrollId || '—',
        'Total Records': row.days,
        'Complete Days': row.complete,
        'Late Days': row.late,
        'Early Departure Days': row.early,
        'Missing Punch Days': row.missing,
        'Total Working Hours': formatWorkingDuration(row.totalMinutes),
      }));
      const ws = XLSX.utils.json_to_sheet(sheetRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Working Hours');
      XLSX.writeFile(wb, `staff-working-hours-${monthFilter || getTodayIso()}.xlsx`);
      return;
    }

    const sheetRows = reportRecords.map((r) => ({
      Date: r.attendanceDate,
      'Staff Name': r.teacherName,
      'Enroll ID': r.enrollId || '—',
      'Scheduled IN': r.scheduledStart,
      'Scheduled OUT': r.scheduledEnd,
      'Break (min)': r.breakMinutes,
      'Actual Check-IN': r.checkInTime || '—',
      'Actual Check-OUT': r.checkOutTime || '—',
      'Working Hours': r.workingHours,
      Source: r.source,
      Status: r.status,
      'Manual Override': r.isOverridden ? 'Yes' : 'No',
      'Override Reason': r.overrideReason || '',
    }));
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Staff Attendance');
    XLSX.writeFile(wb, `staff-attendance-${reportType}-${dateFilter || monthFilter}.xlsx`);
  };

  const bridgeSnippet = `PORTAL_URL="${typeof window !== 'undefined' ? window.location.origin : 'https://your-portal.vercel.app'}" \\
BIOMETRIC_SYNC_SECRET="<SET_IN_SERVER_ENV>" \\
node scripts/zkteco-lx50-usb-sync.mjs "E:/1_attlog.dat"`;

  const copyBridgeSnippet = async () => {
    try {
      await navigator.clipboard.writeText(bridgeSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      setError('Could not copy automatically. Select and copy the command manually.');
    }
  };

  const connStyle = CONNECTION_STYLES[config.status] || CONNECTION_STYLES.Disconnected;
  const editingSchedule = editingScheduleId ? scheduleDraft[editingScheduleId] : null;

  return (
    <div className="space-y-5">
      {/* Device Status & Sync Header */}
      <div className="bg-gradient-to-br from-[#0b245b] via-[#103278] to-[#0b245b] text-white rounded-2xl p-5 shadow-sm print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-bold">
                <Cpu className="w-3.5 h-3.5 text-[#e5a91f]" />
                {config.deviceModel || 'ZKTeco LX50'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
                <Usb className="w-3.5 h-3.5 text-sky-300" />
                USB SSR / Local PC Sync
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${connStyle.badge}`}
              >
                <span className={`w-2 h-2 rounded-full ${connStyle.dot}`} />
                {config.status}
              </span>
            </div>
            <h2 className="font-display text-xl font-black tracking-tight">
              {config.deviceName || 'Biometric Device Sync (ZKTeco LX50)'}
            </h2>
            <p className="text-xs text-blue-100/90 leading-relaxed">
              ZKTeco LX50 uses standalone <strong>SSR USB firmware</strong> (exports attendance logs via FAT32 USB flash drive as{' '}
              <code>.xls</code> / <code>.xlsx</code> / <code>.dat</code> / <code>.csv</code> / <code>.txt</code>; no direct cloud ADMS push).
              Upload a real USB export or push from the local computer script. Connection status only turns{' '}
              <strong>Connected</strong> after a verified real punch sync.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xls,.xlsx,.dat,.csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] disabled:opacity-60 text-[#0b245b] text-xs font-black cursor-pointer shadow-sm"
            >
              <Upload className="w-4 h-4" />
              {busy ? 'Processing...' : 'Upload USB Log'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncNow()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRetryFailed()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Failed ({config.failedCount})
            </button>
            <button
              type="button"
              onClick={() => setShowSyncLogs((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              {showSyncLogs ? 'Hide Sync Logs' : 'View Sync Logs'}
            </button>
            <button
              type="button"
              onClick={() => setShowBridgeGuide((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              PC Sync Script
            </button>
          </div>
        </div>

        {/* Live Telemetry Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[11px] font-semibold text-blue-100">Last Successful Sync</div>
            <div className="text-xs font-black mt-1 leading-snug">{formatDateTime(config.lastSyncedAt)}</div>
            {config.lastSyncedBy && (
              <div className="text-[10px] text-blue-200 mt-0.5 truncate">By {config.lastSyncedBy}</div>
            )}
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[11px] font-semibold text-blue-100">Total Records Received</div>
            <div className="text-xl font-black tabular-nums mt-0.5">{config.totalReceived}</div>
            <div className="text-[10px] text-blue-200">Last batch: {config.lastBatchCount}</div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[11px] font-semibold text-amber-200">Pending Records</div>
            <div className="text-xl font-black tabular-nums mt-0.5 text-amber-200">{config.pendingCount}</div>
            <div className="text-[10px] text-blue-200">Awaiting processing</div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <div className="text-[11px] font-semibold text-rose-200">Failed / Unmapped</div>
            <div className="text-xl font-black tabular-nums mt-0.5 text-rose-200">{config.failedCount}</div>
            <div className="text-[10px] text-blue-200 truncate">
              {config.lastError || 'Map IDs & retry'}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-800 flex items-start justify-between gap-3 print:hidden">
          <span className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-start justify-between gap-3 print:hidden">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Local PC Bridge Guide */}
      {showBridgeGuide && (
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 space-y-3 border border-slate-700 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-black uppercase tracking-wider text-[#e5a91f]">
              Local Computer USB Sync Service (Node.js)
            </div>
            <button
              type="button"
              onClick={() => void copyBridgeSnippet()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedSnippet ? 'Copied' : 'Copy Command'}
            </button>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Insert the FAT32 USB flash drive into the ZKTeco LX50, choose <strong>Menu → USB Manager → Download → Attendance Log</strong>,
            plug it into the school computer, and run the script below. Set <code>BIOMETRIC_SYNC_SECRET</code> in both your server environment
            and local PC environment to authorize automatic uploads to <code>/api/biometric/sync</code>.
          </p>
          <pre className="p-3 rounded-xl bg-black/50 text-[11px] font-mono overflow-x-auto text-emerald-300">
            {bridgeSnippet}
          </pre>
        </div>
      )}

      {/* Sync Logs / Punches / Audit Viewer */}
      {showSyncLogs && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'batches', label: `Sync Batches (${syncHistory.length})` },
                { id: 'punches', label: `Raw Punches (${recentLogs.length})` },
                { id: 'audit', label: `Audit History (${auditLogs.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogsSubTab(tab.id as 'batches' | 'punches' | 'audit')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    logsSubTab === tab.id
                      ? 'bg-[#0b245b] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowSyncLogs(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>

          {logsSubTab === 'batches' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Time</th>
                    <th className="px-4 py-2.5 font-bold">Mode / File</th>
                    <th className="px-4 py-2.5 font-bold">Parsed</th>
                    <th className="px-4 py-2.5 font-bold">Matched</th>
                    <th className="px-4 py-2.5 font-bold">Failed</th>
                    <th className="px-4 py-2.5 font-bold">Status</th>
                    <th className="px-4 py-2.5 font-bold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {syncHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                        No biometric sync batches recorded yet.
                      </td>
                    </tr>
                  ) : (
                    syncHistory.slice(0, 25).map((h) => (
                      <tr key={h.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatDateTime(h.syncedAt)}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-[#0f1b33]">{h.syncMode}</div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[180px]">{h.fileName || '—'}</div>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums font-bold">{h.parsedPunches}</td>
                        <td className="px-4 py-2.5 tabular-nums font-bold text-emerald-700">{h.matchedPunches}</td>
                        <td className="px-4 py-2.5 tabular-nums font-bold text-red-600">{h.failedPunches}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              h.status === 'Success'
                                ? 'bg-emerald-50 text-emerald-700'
                                : h.status === 'Partial'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {h.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-xs">{h.notes || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {logsSubTab === 'punches' && (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Timestamp</th>
                    <th className="px-4 py-2.5 font-bold">Enroll ID</th>
                    <th className="px-4 py-2.5 font-bold">Mapped Staff</th>
                    <th className="px-4 py-2.5 font-bold">State</th>
                    <th className="px-4 py-2.5 font-bold">Verify</th>
                    <th className="px-4 py-2.5 font-bold">Sync Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        No biometric punches uploaded yet.
                      </td>
                    </tr>
                  ) : (
                    recentLogs.slice(0, 80).map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2 font-mono text-[11px] whitespace-nowrap">{log.punchTimestamp}</td>
                        <td className="px-4 py-2 font-bold text-[#0b245b]">{log.enrollId}</td>
                        <td className="px-4 py-2">{log.teacherName || <span className="text-red-600">Unmapped</span>}</td>
                        <td className="px-4 py-2">{log.punchState}</td>
                        <td className="px-4 py-2 text-slate-600">{log.verifyMode}</td>
                        <td className="px-4 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              log.syncStatus === 'synced'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.syncStatus === 'pending'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {log.syncStatus}
                          </span>
                          {log.errorMessage && (
                            <span className="block text-[10px] text-red-600 mt-0.5">{log.errorMessage}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {logsSubTab === 'audit' && (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  No manual override audit entries yet.
                </div>
              ) : (
                auditLogs.slice(0, 50).map((a) => (
                  <div key={a.id} className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#0f1b33] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#0b245b]" />
                        {a.teacherName} · {a.attendanceDate} · <span className="text-[#0b245b]">{a.action}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {a.beforeSummary} → <strong>{a.afterSummary}</strong>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Reason: {a.reason} · By {a.actorName}
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 whitespace-nowrap">{formatDateTime(a.createdAt)}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Default Device Config */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#0f1b33]">Device Settings &amp; Default Duty Timings</h3>
            <p className="text-[11px] text-slate-500">Used when a teacher does not have a custom schedule configured below.</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveConfig()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#13347d] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Device Name</label>
            <input
              type="text"
              value={config.deviceName}
              onChange={(e) => setConfig((p) => ({ ...p, deviceName: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Arrival (IN)</label>
            <input
              type="time"
              value={config.defaultShiftStart}
              onChange={(e) => setConfig((p) => ({ ...p, defaultShiftStart: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Departure (OUT)</label>
            <input
              type="time"
              value={config.defaultShiftEnd}
              onChange={(e) => setConfig((p) => ({ ...p, defaultShiftEnd: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Default Grace Period (min)</label>
            <input
              type="number"
              min={0}
              max={120}
              value={config.graceMinutes}
              onChange={(e) => setConfig((p) => ({ ...p, graceMinutes: Math.max(0, Number(e.target.value) || 0) }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
        </div>
      </div>

      {/* Staff Attendance Reports Section */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#0f1b33] flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-[#e5a91f]" />
                Dual-Time Biometric Records &amp; Staff Reports
              </h3>
              <p className="text-[11px] text-slate-500">
                Requires both IN and OUT punches for Complete Attendance. Calculations follow each teacher&apos;s individual schedule.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </div>

          {/* Report Type Chips */}
          <div className="flex flex-wrap gap-1.5 print:hidden">
            {[
              { id: 'daily', label: 'Daily Report' },
              { id: 'weekly', label: 'Weekly (7 Days)' },
              { id: 'monthly', label: 'Monthly Report' },
              { id: 'individual', label: 'Individual Teacher' },
              { id: 'late', label: 'Late Arrival' },
              { id: 'early', label: 'Early Departure' },
              { id: 'missing', label: 'Missing Punch' },
              { id: 'hours', label: 'Total Working Hours' },
            ].map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportType(rt.id as ReportType)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  reportType === rt.id
                    ? 'bg-[#0b245b] text-white border-[#0b245b]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          {/* Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs print:hidden">
            {reportType === 'monthly' ? (
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            ) : (
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            )}
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              <option value="ALL">All Teachers / Staff</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              <option value="ALL">All Statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, Enroll ID..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Records</div>
              <div className="text-base font-black text-[#0f1b33] tabular-nums">{reportStats.total}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[10px] font-bold text-emerald-700 uppercase">Complete</div>
              <div className="text-base font-black text-emerald-800 tabular-nums">{reportStats.complete}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[10px] font-bold text-amber-700 uppercase">Late</div>
              <div className="text-base font-black text-amber-900 tabular-nums">{reportStats.late}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-orange-50 border border-orange-200">
              <div className="text-[10px] font-bold text-orange-700 uppercase">Early Out</div>
              <div className="text-base font-black text-orange-900 tabular-nums">{reportStats.early}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
              <div className="text-[10px] font-bold text-sky-700 uppercase">Missing Punch</div>
              <div className="text-base font-black text-sky-900 tabular-nums">{reportStats.missing}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#0b245b]/5 border border-[#0b245b]/15">
              <div className="text-[10px] font-bold text-[#0b245b] uppercase">Total Net Hours</div>
              <div className="text-base font-black text-[#0b245b] tabular-nums">{reportStats.totalHoursLabel}</div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading biometric attendance records...</div>
        ) : reportType === 'hours' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Staff Name</th>
                  <th className="px-4 py-3 font-bold">Enroll ID</th>
                  <th className="px-4 py-3 font-bold">Total Days</th>
                  <th className="px-4 py-3 font-bold">Complete</th>
                  <th className="px-4 py-3 font-bold">Late</th>
                  <th className="px-4 py-3 font-bold">Early Exit</th>
                  <th className="px-4 py-3 font-bold">Missing</th>
                  <th className="px-4 py-3 font-bold text-right">Net Working Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hoursSummaryByTeacher.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No biometric attendance records match the selected filters.
                    </td>
                  </tr>
                ) : (
                  hoursSummaryByTeacher.map((row) => (
                    <tr key={row.teacherId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-[#0f1b33]">{row.teacherName}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{row.enrollId || '—'}</td>
                      <td className="px-4 py-3 tabular-nums">{row.days}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-emerald-700">{row.complete}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-amber-700">{row.late}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-orange-700">{row.early}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-sky-700">{row.missing}</td>
                      <td className="px-4 py-3 text-right font-black text-[#0b245b] tabular-nums">
                        {formatWorkingDuration(row.totalMinutes)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Staff Name</th>
                    <th className="px-4 py-3 font-bold">Scheduled (IN - OUT)</th>
                    <th className="px-4 py-3 font-bold">Check-IN</th>
                    <th className="px-4 py-3 font-bold">Check-OUT</th>
                    <th className="px-4 py-3 font-bold">Net Hours</th>
                    <th className="px-4 py-3 font-bold">Source</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold text-right print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        No biometric records found for this filter. Upload a USB export log from your ZKTeco LX50 or switch report filters.
                      </td>
                    </tr>
                  ) : (
                    reportRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold whitespace-nowrap">{rec.attendanceDate}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0f1b33]">{rec.teacherName}</div>
                          {rec.enrollId && <div className="text-[10px] text-slate-500">ID: {rec.enrollId}</div>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                          {rec.scheduledStart} – {rec.scheduledEnd}
                          {rec.breakMinutes > 0 && (
                            <div className="text-[10px] text-slate-400">Break: {rec.breakMinutes}m</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                          {rec.checkInTime || '—'}
                          {rec.isOverridden && rec.originalCheckIn && rec.originalCheckIn !== rec.checkInTime && (
                            <div className="text-[10px] font-normal text-slate-400">Orig: {rec.originalCheckIn}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-[#0b245b]">
                          {rec.checkOutTime || '—'}
                          {rec.isOverridden && rec.originalCheckOut && rec.originalCheckOut !== rec.checkOutTime && (
                            <div className="text-[10px] font-normal text-slate-400">Orig: {rec.originalCheckOut}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold tabular-nums">{rec.workingHours}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${SOURCE_STYLES[rec.source] || 'bg-slate-100 text-slate-700'}`}>
                            {rec.source}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_STYLES[rec.status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                            {rec.status}
                          </span>
                          {rec.isOverridden && (
                            <div className="text-[10px] text-amber-700 mt-0.5 truncate max-w-[140px]" title={rec.overrideReason}>
                              Override: {rec.overrideReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => openOverride(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Override
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {reportRecords.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No biometric records found for this filter.
                </div>
              ) : (
                reportRecords.map((rec) => (
                  <div key={rec.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-black text-[#0f1b33]">{rec.teacherName}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.attendanceDate} · ID: {rec.enrollId || '—'}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_STYLES[rec.status] || 'bg-slate-100 text-slate-700'}`}>
                        {rec.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px]">
                      <div>
                        <div className="text-slate-400 font-semibold">Check-IN</div>
                        <div className="font-black text-emerald-700 tabular-nums">{rec.checkInTime || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-semibold">Check-OUT</div>
                        <div className="font-black text-[#0b245b] tabular-nums">{rec.checkOutTime || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-400 font-semibold">Net Hours</div>
                        <div className="font-black text-slate-800 tabular-nums">{rec.workingHours}</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Shift {rec.scheduledStart}–{rec.scheduledEnd} · {rec.source}
                      </span>
                      <button
                        type="button"
                        onClick={() => openOverride(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Override
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* Teacher Biometric Registration & Individual Schedules */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#0f1b33] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#0b245b]" />
              Teacher Biometric Registration &amp; Individual Duty Schedules
            </h3>
            <p className="text-[11px] text-slate-500">
              Map each teacher&apos;s unique ZKTeco Enroll ID and configure personal working days, arrival/departure times, grace, and break.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveMappings()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#13347d] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save All Mappings
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Teacher / Staff</th>
                <th className="px-4 py-3 font-bold">Enroll ID (LX50)</th>
                <th className="px-4 py-3 font-bold">Arrival (IN)</th>
                <th className="px-4 py-3 font-bold">Departure (OUT)</th>
                <th className="px-4 py-3 font-bold">Rules</th>
                <th className="px-4 py-3 font-bold text-right">Schedule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No teachers found. Add teachers in Staff / Teachers Management first.
                  </td>
                </tr>
              ) : (
                teachers.map((t) => {
                  const draft = scheduleDraft[t.id];
                  if (!draft) return null;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#0f1b33]">{t.name}</div>
                        <div className="text-[10px] text-slate-500">{t.specialization || t.assignedClass || 'Staff'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={draft.enrollId}
                          placeholder="e.g. 101"
                          onChange={(e) =>
                            setScheduleDraft((p) => ({
                              ...p,
                              [t.id]: { ...p[t.id], enrollId: e.target.value },
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          value={draft.shiftStart}
                          onChange={(e) =>
                            setScheduleDraft((p) => ({
                              ...p,
                              [t.id]: { ...p[t.id], shiftStart: e.target.value },
                            }))
                          }
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          value={draft.shiftEnd}
                          onChange={(e) =>
                            setScheduleDraft((p) => ({
                              ...p,
                              [t.id]: { ...p[t.id], shiftEnd: e.target.value },
                            }))
                          }
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <div>{draft.workingDays.join(', ')}</div>
                        <div className="text-[10px] text-slate-400">
                          Grace {draft.graceMinutes}m · Late {draft.lateThresholdMinutes}m · Early {draft.earlyDepartureMinutes}m · Break {draft.breakMinutes}m
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setEditingScheduleId(t.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                        >
                          <Clock className="w-3 h-3" />
                          Configure
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Individual Schedule Modal */}
      {editingSchedule && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setEditingScheduleId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-black text-[#0f1b33]">
                  Individual Duty Schedule
                </h3>
                <p className="text-xs text-slate-500">{editingSchedule.teacherName}</p>
              </div>
              <button type="button" onClick={() => setEditingScheduleId(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Biometric Device Enroll ID (unique)</label>
                <input
                  type="text"
                  value={editingSchedule.enrollId}
                  onChange={(e) =>
                    setScheduleDraft((p) => ({
                      ...p,
                      [editingSchedule.teacherId]: { ...p[editingSchedule.teacherId], enrollId: e.target.value },
                    }))
                  }
                  placeholder="e.g. 101"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_DAYS_OF_WEEK.map((day: DayOfWeekShort) => {
                    const active = editingSchedule.workingDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => {
                          setScheduleDraft((p) => {
                            const cur = p[editingSchedule.teacherId];
                            const nextDays = active
                              ? cur.workingDays.filter((d) => d !== day)
                              : [...cur.workingDays, day];
                            return {
                              ...p,
                              [editingSchedule.teacherId]: {
                                ...cur,
                                workingDays: nextDays.length ? nextDays : ['Mon'],
                              },
                            };
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-bold cursor-pointer ${
                          active
                            ? 'bg-[#0b245b] text-white border-[#0b245b]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Expected Arrival (IN)</label>
                  <input
                    type="time"
                    value={editingSchedule.shiftStart}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: { ...p[editingSchedule.teacherId], shiftStart: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Expected Departure (OUT)</label>
                  <input
                    type="time"
                    value={editingSchedule.shiftEnd}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: { ...p[editingSchedule.teacherId], shiftEnd: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Grace (min)</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={editingSchedule.graceMinutes}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: {
                          ...p[editingSchedule.teacherId],
                          graceMinutes: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Late After (min)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={editingSchedule.lateThresholdMinutes}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: {
                          ...p[editingSchedule.teacherId],
                          lateThresholdMinutes: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Early Exit (min)</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={editingSchedule.earlyDepartureMinutes}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: {
                          ...p[editingSchedule.teacherId],
                          earlyDepartureMinutes: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Break (min)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={editingSchedule.breakMinutes}
                    onChange={(e) =>
                      setScheduleDraft((p) => ({
                        ...p,
                        [editingSchedule.teacherId]: {
                          ...p[editingSchedule.teacherId],
                          breakMinutes: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingScheduleId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveMappings(editingSchedule)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Schedule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Override Modal */}
      {overrideTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setOverrideTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-black text-[#0f1b33]">
                  Manual Attendance Override
                </h3>
                <p className="text-xs text-slate-500">
                  {overrideTarget.teacherName} · {overrideTarget.attendanceDate}
                </p>
              </div>
              <button type="button" onClick={() => setOverrideTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitOverride} className="p-5 space-y-3 text-xs">
              {(overrideTarget.originalCheckIn || overrideTarget.originalCheckOut || overrideTarget.checkInTime || overrideTarget.checkOutTime) && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600">
                  Original biometric punches preserved:{' '}
                  <strong>
                    IN {overrideTarget.originalCheckIn || overrideTarget.checkInTime || '—'} / OUT{' '}
                    {overrideTarget.originalCheckOut || overrideTarget.checkOutTime || '—'}
                  </strong>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Check-IN Time</label>
                  <input
                    type="time"
                    value={overrideForm.checkInTime}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, checkInTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Check-OUT Time</label>
                  <input
                    type="time"
                    value={overrideForm.checkOutTime}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, checkOutTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Override Status</label>
                  <select
                    value={overrideForm.status}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, status: e.target.value as StaffDailyStatus }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Source</label>
                  <select
                    value={overrideForm.source}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, source: e.target.value as StaffAttendanceSource }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="Manual">Manual</option>
                    <option value="Face Scan">Face Scan</option>
                    <option value="Biometric">Biometric</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason for Correction * (Audit Logged)</label>
                <textarea
                  rows={3}
                  required
                  value={overrideForm.overrideReason}
                  onChange={(e) => setOverrideForm((p) => ({ ...p, overrideReason: e.target.value }))}
                  placeholder="e.g., Fingerprint sensor did not scan due to wet thumb / on official duty"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer"
                >
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Edit3,
  Fingerprint,
  History,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Upload,
  Usb,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { TeacherRecord } from '../types/school';
import {
  DEFAULT_BIOMETRIC_CONFIG,
  type BiometricDeviceConfig,
  type BiometricSyncHistoryRecord,
  type StaffAttendanceDailyRecord,
  type StaffAttendanceSource,
  type StaffDailyStatus,
} from '../types/biometricAndTests';
import {
  fetchBiometricStatusApi,
  overrideBiometricDailyRecordApi,
  saveTeacherBiometricMappingsApi,
  syncBiometricLogsApi,
  updateBiometricConfigApi,
} from '../services/biometricAndTestsApi';

interface BiometricDeviceSyncTabProps {
  teachers: TeacherRecord[];
  onRefreshData: () => Promise<void>;
}

const STATUS_STYLES: Record<StaffDailyStatus, string> = {
  Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Late: 'bg-amber-50 text-amber-800 border-amber-200',
  'Early Exit': 'bg-orange-50 text-orange-800 border-orange-200',
  'Late & Early Exit': 'bg-rose-50 text-rose-800 border-rose-200',
  'Half Day / Missing Punch': 'bg-sky-50 text-sky-800 border-sky-200',
  Absent: 'bg-red-50 text-red-700 border-red-200',
  Leave: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const SOURCE_STYLES: Record<StaffAttendanceSource, string> = {
  Biometric: 'bg-[#0b245b]/10 text-[#0b245b]',
  'Face Scan': 'bg-purple-50 text-purple-700',
  Manual: 'bg-slate-100 text-slate-700',
};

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
  const [dailyRecords, setDailyRecords] = useState<StaffAttendanceDailyRecord[]>([]);
  const [syncHistory, setSyncHistory] = useState<BiometricSyncHistoryRecord[]>([]);

  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBridgeGuide, setShowBridgeGuide] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Local editable teacher mapping rows
  const [mappingDraft, setMappingDraft] = useState<
    Record<string, { enrollId: string; shiftStart: string; shiftEnd: string }>
  >({});

  // Override Modal State
  const [overrideTarget, setOverrideTarget] = useState<StaffAttendanceDailyRecord | null>(null);
  const [overrideForm, setOverrideForm] = useState({
    checkInTime: '',
    checkOutTime: '',
    status: 'Present' as StaffDailyStatus,
    source: 'Manual' as StaffAttendanceSource,
    overrideReason: '',
  });

  const loadBiometricData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBiometricStatusApi(dateFilter || undefined);
      setConfig(res.config);
      setDailyRecords(res.dailyRecords);
      setSyncHistory(res.syncHistory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load biometric sync data.');
    } finally {
      setLoading(false);
    }
  }, [dateFilter]);

  useEffect(() => {
    void loadBiometricData();
  }, [loadBiometricData]);

  useEffect(() => {
    const next: Record<string, { enrollId: string; shiftStart: string; shiftEnd: string }> = {};
    for (const t of teachers) {
      next[t.id] = {
        enrollId: t.biometricEnrollId || '',
        shiftStart: t.teacherShiftStart || config.defaultShiftStart || '08:30',
        shiftEnd: t.teacherShiftEnd || config.defaultShiftEnd || '15:00',
      };
    }
    setMappingDraft(next);
  }, [teachers, config.defaultShiftStart, config.defaultShiftEnd]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dailyRecords;
    return dailyRecords.filter(
      (r) =>
        r.teacherName.toLowerCase().includes(q) ||
        r.enrollId.toLowerCase().includes(q) ||
        r.attendanceDate.includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [dailyRecords, searchQuery]);

  const handleSaveConfig = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateBiometricConfigApi({
        graceMinutes: config.graceMinutes,
        defaultShiftStart: config.defaultShiftStart,
        defaultShiftEnd: config.defaultShiftEnd,
      });
      setConfig(res.config);
      setNotice('Biometric device timing & grace period settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save device configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMappings = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const mappings = teachers.map((t) => ({
        teacherId: t.id,
        enrollId: mappingDraft[t.id]?.enrollId?.trim() || '',
        shiftStart: mappingDraft[t.id]?.shiftStart || config.defaultShiftStart,
        shiftEnd: mappingDraft[t.id]?.shiftEnd || config.defaultShiftEnd,
      }));
      await saveTeacherBiometricMappingsApi(mappings);
      await onRefreshData();
      setNotice(`Saved biometric Enroll IDs & shift timings for ${mappings.length} staff member(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save teacher mappings.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!/\.(dat|csv|txt)$/i.test(file.name)) {
      setError('Please upload a valid ZKTeco attendance log file (.dat, .csv, or .txt).');
      return;
    }
    if (file.size > 2_000_000) {
      setError('Log file is too large (max 2MB). Split large USB exports by month.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const rawText = await file.text();
      const res = await syncBiometricLogsApi({
        syncMode: 'USB Upload',
        fileName: file.name,
        rawText,
        deviceModel: 'ZKTeco LX50',
      });
      setConfig(res.config);
      await loadBiometricData();
      const h = res.historyEntry;
      const unmatchedMsg =
        h.unmatchedEnrollIds.length > 0
          ? ` Unmapped IDs: ${h.unmatchedEnrollIds.join(', ')} (map them below to calculate daily attendance).`
          : '';
      setNotice(
        `Synced ${h.fileName}: ${h.parsedPunches} punch(es) parsed, ${h.matchedPunches} matched to staff.${unmatchedMsg}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric log upload failed.');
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
        overrideReason: overrideForm.overrideReason.trim() || 'Admin manual adjustment',
      });
      setOverrideTarget(null);
      await loadBiometricData();
      setNotice(`Updated attendance record for ${overrideTarget.teacherName} (${overrideTarget.attendanceDate}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Override failed.');
    } finally {
      setBusy(false);
    }
  };

  const bridgeSnippet = `curl -X POST "${typeof window !== 'undefined' ? window.location.origin : 'https://your-portal.vercel.app'}/api/biometric/sync" \\
  -H "Content-Type: application/json" \\
  -H "X-Biometric-Sync-Key: YOUR_BIOMETRIC_SYNC_SECRET" \\
  -d '{"syncMode":"API Bridge","deviceModel":"ZKTeco LX50","fileName":"attlog.dat","rawText":"101\\t2026-12-22 08:25:00\\t0\\t1\\n101\\t2026-12-22 15:05:00\\t1\\t1"}'`;

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(bridgeSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // ignore clipboard errors on restricted contexts
    }
  };

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Device Configuration & USB Upload Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
              <Fingerprint className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-black text-[#0f1b33]">
                  Biometric Device Sync — {config.deviceModel}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    config.status === 'Connected'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {config.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Usb className="w-3.5 h-3.5 text-[#0b245b]" />
                  {config.connectionMode}
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Cpu className="w-3.5 h-3.5 text-[#0b245b]" />
                  Model: {config.deviceModel}
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5 text-[#0b245b]" />
                  Last Synced: {config.lastSyncedAt || 'Never synced yet'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".dat,.csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-4 h-4 text-[#e5a91f]" />
              {busy ? 'Syncing...' : 'Upload USB Attendance Log (.dat / .csv / .txt)'}
            </button>
            <button
              type="button"
              onClick={() => setShowBridgeGuide((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0f1b33] text-xs font-bold cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              Local PC Script API
            </button>
            <button
              type="button"
              onClick={() => void loadBiometricData()}
              disabled={loading}
              className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
              aria-label="Refresh biometric logs"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Default Shift & Grace Period Settings */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Default Shift Start (In)
            </label>
            <input
              type="time"
              value={config.defaultShiftStart}
              onChange={(e) => setConfig((p) => ({ ...p, defaultShiftStart: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Default Shift End (Out)
            </label>
            <input
              type="time"
              value={config.defaultShiftEnd}
              onChange={(e) => setConfig((p) => ({ ...p, defaultShiftEnd: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Late Grace Period (Minutes)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={config.graceMinutes}
              onChange={(e) =>
                setConfig((p) => ({ ...p, graceMinutes: Number(e.target.value) || 0 }))
              }
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveConfig}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Timing Rules
          </button>
        </div>

        {/* Optional Local PC Bridge API Guide */}
        {showBridgeGuide && (
          <div className="rounded-xl bg-slate-900 text-slate-100 p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#e5a91f]">
                Local Computer Sync Bridge Endpoint: POST /api/biometric/sync
              </div>
              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                {copiedSnippet ? 'Copied' : 'Copy cURL'}
              </button>
            </div>
            <p className="text-[11px] text-slate-300">
              Set <code className="font-mono text-[#fff1b8]">BIOMETRIC_SYNC_SECRET</code> in your server environment secrets, then send ZKTeco LX50 USB export (<code className="font-mono">attlog.dat</code> / CSV) lines using header <code className="font-mono">X-Biometric-Sync-Key</code>.
            </p>
            <pre className="overflow-x-auto bg-black/40 rounded-lg p-3 text-[11px] font-mono leading-relaxed text-emerald-300">
              {bridgeSnippet}
            </pre>
          </div>
        )}
      </div>

      {/* 2. Teacher Biometric Enroll ID & Custom Shift Timing Mapping */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#0f1b33]">
              Teacher Enroll ID &amp; Individual Shift Timings
            </h3>
            <p className="text-[11px] text-slate-500">
              Map each ZKTeco LX50 <code className="font-mono">enroll_id</code> to a teacher profile with custom arrival &amp; departure times.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || teachers.length === 0}
            onClick={handleSaveMappings}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            Save All Mappings
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-bold">Teacher / Staff</th>
                <th className="px-4 py-2.5 font-bold">ZKTeco Enroll ID</th>
                <th className="px-4 py-2.5 font-bold">Scheduled Check-In</th>
                <th className="px-4 py-2.5 font-bold">Scheduled Check-Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    No teachers registered yet. Add teachers from the Teachers module first.
                  </td>
                </tr>
              ) : (
                teachers.map((t) => {
                  const draft = mappingDraft[t.id] || {
                    enrollId: '',
                    shiftStart: config.defaultShiftStart,
                    shiftEnd: config.defaultShiftEnd,
                  };
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-[#0f1b33]">{t.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.designation} {t.assignedClass ? `· ${t.assignedClass}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          maxLength={40}
                          placeholder="e.g. 101"
                          value={draft.enrollId}
                          onChange={(e) =>
                            setMappingDraft((p) => ({
                              ...p,
                              [t.id]: { ...draft, enrollId: e.target.value },
                            }))
                          }
                          className="w-32 h-9 px-2.5 rounded-lg border border-slate-200 font-mono text-xs"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="time"
                          value={draft.shiftStart}
                          onChange={(e) =>
                            setMappingDraft((p) => ({
                              ...p,
                              [t.id]: { ...draft, shiftStart: e.target.value },
                            }))
                          }
                          className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="time"
                          value={draft.shiftEnd}
                          onChange={(e) =>
                            setMappingDraft((p) => ({
                              ...p,
                              [t.id]: { ...draft, shiftEnd: e.target.value },
                            }))
                          }
                          className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Biometric Dual-Time Attendance Records Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#0f1b33]">
              Biometric Daily Attendance Records (Dual-Time)
            </h3>
            <p className="text-[11px] text-slate-500">
              Auto-evaluated against each teacher&apos;s scheduled shift ({config.graceMinutes} min grace period).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff, ID, status..."
                className="w-full sm:w-48 h-9 pl-8 pr-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
              >
                All Dates
              </button>
            )}
          </div>
        </div>

        {/* Phone Card List */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredRecords.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {loading
                ? 'Loading biometric attendance records...'
                : 'No biometric records yet. Upload a ZKTeco LX50 USB log file to populate dual-time entries.'}
            </div>
          ) : (
            filteredRecords.map((rec) => (
              <div key={rec.id} className="p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#0f1b33]">{rec.teacherName}</div>
                    <div className="text-[11px] text-slate-500">
                      {rec.attendanceDate} · ID {rec.enrollId || '—'} · Shift {rec.scheduledStart}–{rec.scheduledEnd}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLES[rec.status]}`}>
                    {rec.status}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px]">
                  <div>
                    <div className="text-slate-500">Check-In</div>
                    <div className="font-bold tabular-nums text-[#0f1b33]">{rec.checkInTime || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Check-Out</div>
                    <div className="font-bold tabular-nums text-[#0f1b33]">{rec.checkOutTime || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Hours</div>
                    <div className="font-bold tabular-nums text-[#0b245b]">{rec.workingHours}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${SOURCE_STYLES[rec.source]}`}>
                    {rec.source}{rec.isOverridden ? ' · Overridden' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => openOverride(rec)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    Override
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Tablet & Laptop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[820px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Date</th>
                <th className="px-4 py-3 font-bold">Staff Name</th>
                <th className="px-4 py-3 font-bold">Scheduled Time (In - Out)</th>
                <th className="px-4 py-3 font-bold">Check-In Time</th>
                <th className="px-4 py-3 font-bold">Check-Out Time</th>
                <th className="px-4 py-3 font-bold">Working Hours</th>
                <th className="px-4 py-3 font-bold">Source</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    {loading
                      ? 'Loading biometric attendance records...'
                      : 'No biometric records found. Upload a ZKTeco LX50 USB log (.dat / .csv / .txt) above.'}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold tabular-nums whitespace-nowrap">
                      {rec.attendanceDate}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0f1b33]">{rec.teacherName}</div>
                      {rec.enrollId && (
                        <div className="text-[10px] font-mono text-slate-500">ID: {rec.enrollId}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600 whitespace-nowrap">
                      {rec.scheduledStart} – {rec.scheduledEnd}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#0f1b33]">
                      {rec.checkInTime || '—'}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#0f1b33]">
                      {rec.checkOutTime || '—'}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#0b245b]">
                      {rec.workingHours}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${SOURCE_STYLES[rec.source]}`}>
                        {rec.source}
                      </span>
                      {rec.isOverridden && (
                        <div className="text-[10px] text-amber-700 mt-0.5" title={rec.overrideReason}>
                          Overridden
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_STYLES[rec.status]}`}>
                        {rec.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openOverride(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0b245b] cursor-pointer"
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
      </div>

      {/* 4. Sync History Audit Log */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center gap-2">
          <History className="w-4 h-4 text-[#0b245b]" />
          <h3 className="text-sm font-extrabold text-[#0f1b33]">Sync History</h3>
        </div>
        {syncHistory.length === 0 ? (
          <div className="p-5 text-xs text-slate-500 text-center">No sync batches recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Synced At</th>
                  <th className="px-4 py-2.5 font-bold">Mode / File</th>
                  <th className="px-4 py-2.5 font-bold">Parsed / Matched</th>
                  <th className="px-4 py-2.5 font-bold">Unmapped IDs</th>
                  <th className="px-4 py-2.5 font-bold">Status</th>
                  <th className="px-4 py-2.5 font-bold">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {syncHistory.slice(0, 15).map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{h.syncedAt}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-[#0f1b33]">{h.syncMode}</div>
                      {h.fileName && <div className="text-[11px] text-slate-500">{h.fileName}</div>}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-semibold">
                      {h.parsedPunches} / {h.matchedPunches}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-amber-700">
                      {h.unmatchedEnrollIds.length > 0 ? h.unmatchedEnrollIds.join(', ') : '—'}
                    </td>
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
                    <td className="px-4 py-2.5 text-slate-600">{h.syncedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
                  Override Staff Attendance
                </h3>
                <p className="text-[11px] text-slate-500">
                  {overrideTarget.teacherName} · {overrideTarget.attendanceDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitOverride} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Check-In Time</label>
                  <input
                    type="time"
                    value={overrideForm.checkInTime}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, checkInTime: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Check-Out Time</label>
                  <input
                    type="time"
                    value={overrideForm.checkOutTime}
                    onChange={(e) => setOverrideForm((p) => ({ ...p, checkOutTime: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={overrideForm.status}
                    onChange={(e) =>
                      setOverrideForm((p) => ({ ...p, status: e.target.value as StaffDailyStatus }))
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                    <option value="Early Exit">Early Exit</option>
                    <option value="Late & Early Exit">Late &amp; Early Exit</option>
                    <option value="Half Day / Missing Punch">Half Day / Missing Punch</option>
                    <option value="Absent">Absent</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Source</label>
                  <select
                    value={overrideForm.source}
                    onChange={(e) =>
                      setOverrideForm((p) => ({
                        ...p,
                        source: e.target.value as StaffAttendanceSource,
                      }))
                    }
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Manual">Manual</option>
                    <option value="Biometric">Biometric</option>
                    <option value="Face Scan">Face Scan</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Override Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={overrideForm.overrideReason}
                  onChange={(e) =>
                    setOverrideForm((p) => ({ ...p, overrideReason: e.target.value }))
                  }
                  placeholder="e.g. Machine missed checkout punch, confirmed by Principal"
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
                  className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Saving...' : 'Save Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

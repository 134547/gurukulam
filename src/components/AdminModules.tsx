import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Check,
  Clock,
  Crown,
  Database,
  Download,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  ActivityLogRecord,
  AttendanceTimeSlot,
  AuthUser,
  ClassAdminAccount,
  DEFAULT_ATTENDANCE_WINDOWS,
  evaluateAttendanceWindows,
  formatFirestoreDate,
  formatTime12h,
  ResultCardRecord,
  sanitizeAttendanceWindows,
  SchoolClass,
  SchoolSettings,
  STANDARD_EXAMS,
} from '../types/school';
import { UsernameControlSection } from './UsernameControlSection';

// ================= REPORTS VIEW =================

interface ReportsViewProps {
  results: ResultCardRecord[];
  settings: SchoolSettings;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ results, settings }) => {
  const classSummary = useMemo(() => {
    const groups = new Map<string, ResultCardRecord[]>();
    for (const r of results) {
      const list = groups.get(r.className) ?? [];
      list.push(r);
      groups.set(r.className, list);
    }
    return Array.from(groups.entries())
      .map(([className, list]) => {
        const passed = list.filter((r) => r.status === 'Pass').length;
        const avg =
          list.length > 0
            ? Math.round((list.reduce((a, b) => a + b.percentage, 0) / list.length) * 10) / 10
            : 0;
        const highest = list.reduce((m, r) => Math.max(m, r.percentage), 0);
        return {
          className,
          total: list.length,
          passed,
          failed: list.length - passed,
          passRate: list.length > 0 ? Math.round((passed / list.length) * 100) : 0,
          avg,
          highest,
        };
      })
      .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));
  }, [results]);

  const gradeDistribution = useMemo(() => {
    const grades = ['A+', 'A', 'B+', 'B', 'C', 'D'] as const;
    return grades.map((g) => ({
      grade: g,
      count: results.filter((r) => r.grade === g).length,
    }));
  }, [results]);

  const handleExportCsv = () => {
    const headers = [
      'Roll No',
      'Student Name',
      'Class',
      'Section',
      'Exam',
      'Session',
      'Total Obtained',
      'Total Max',
      'Percentage',
      'Grade',
      'Status',
    ];
    const rows = results.map((r) => [
      r.rollNo,
      `"${r.studentName.replace(/"/g, '""')}"`,
      r.className,
      r.section,
      `"${r.examName.replace(/"/g, '""')}"`,
      r.session,
      r.totalObtained,
      r.totalMax,
      r.percentage,
      r.grade,
      r.status,
    ]);
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SV_Gurukulam_Results_${settings.defaultSession}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500">Class performance and grade distribution summary</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={results.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#081b45] cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Report
          </button>
        </div>
      </div>

      <div className="print-only-container space-y-5">
        <div className="bg-white border border-slate-200/80 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Grade Distribution</h2>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gradeDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="grade" tick={{ fontSize: 12, fill: '#334155' }} tickLine={false} />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip />
                <Bar dataKey="count" name="Students" fill="#0b245b" radius={[5, 5, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Class-Wise Performance Summary</h2>
          </div>
          {classSummary.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No result data available yet for class reports.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4 text-right">Appeared</th>
                    <th className="py-3 px-4 text-right">Pass</th>
                    <th className="py-3 px-4 text-right">Fail</th>
                    <th className="py-3 px-4 text-right">Pass Rate</th>
                    <th className="py-3 px-4 text-right">Average %</th>
                    <th className="py-3 px-4 text-right">Highest %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {classSummary.map((row) => (
                    <tr key={row.className} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">{row.className}</td>
                      <td className="py-3 px-4 text-right">{row.total}</td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-700">
                        {row.passed}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-red-600">
                        {row.failed}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#0b245b]">
                        {row.passRate}%
                      </td>
                      <td className="py-3 px-4 text-right">{row.avg}%</td>
                      <td className="py-3 px-4 text-right font-semibold">{row.highest}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ================= ACTIVITY LOGS VIEW =================

interface ActivityLogsViewProps {
  logs: ActivityLogRecord[];
}

export const ActivityLogsView: React.FC<ActivityLogsViewProps> = ({ logs }) => {
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const modules = useMemo(() => {
    const s = new Set<string>(logs.map((l) => l.module));
    return Array.from(s);
  }, [logs]);

  const filtered = useMemo(
    () => (moduleFilter === 'ALL' ? logs : logs.filter((l) => l.module === moduleFilter)),
    [logs, moduleFilter]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Activity Logs</h1>
          <p className="text-sm text-slate-500">Audit trail of administrative actions</p>
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-medium"
        >
          <option value="ALL">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No administrative activity recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {log.action}{' '}
                    <span className="font-normal text-slate-500">· {log.module}</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{log.details}</div>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <div className="font-medium text-slate-700">{log.actorName}</div>
                  <div className="font-mono-num">{formatFirestoreDate(log.createdAt)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ================= SUPER ADMIN VIEW =================

interface SuperAdminViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  classes: SchoolClass[];
  classAdmins: ClassAdminAccount[];
  onSaveSettings: (
    data: Omit<SchoolSettings, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onToggleResultCreation: (enabled: boolean) => Promise<void>;
  togglingResultCreation?: boolean;
  onSeedSampleData: () => Promise<void>;
  onResetAllData: () => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenUpload?: () => void;
  onOpenRankHolders?: () => void;
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  authUser,
  settings,
  classes,
  classAdmins,
  onSaveSettings,
  onToggleResultCreation,
  togglingResultCreation = false,
  onSeedSampleData,
  onResetAllData,
  onRefreshData,
  onOpenUpload,
  onOpenRankHolders,
}) => {
  const resultCreationEnabled = settings.resultCreationEnabled ?? true;
  const [form, setForm] = useState({
    schoolName: settings.schoolName,
    shortName: settings.shortName,
    motto: settings.motto,
    affiliationNo: settings.affiliationNo,
    address: settings.address,
    defaultSession: settings.defaultSession,
    defaultExam: settings.defaultExam,
    passPercentage: settings.passPercentage,
    attendanceStartTime: settings.attendanceStartTime || '08:30',
    attendanceEndTime: settings.attendanceEndTime || '17:30',
    attendanceTimeEnabled: settings.attendanceTimeEnabled ?? true,
    attendanceWindows: sanitizeAttendanceWindows(settings.attendanceWindows),
    resultCreationEnabled,
    seeded: settings.seeded,
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const windowStatus = evaluateAttendanceWindows(
    form.attendanceWindows,
    form.attendanceTimeEnabled,
    form.attendanceStartTime,
    form.attendanceEndTime
  );

  const updateAttendanceSlots = (nextSlots: AttendanceTimeSlot[]) => {
    const enabled = nextSlots.filter((s) => s.enabled);
    const firstStart = enabled[0]?.startTime || nextSlots[0]?.startTime || form.attendanceStartTime;
    const lastEnd =
      enabled[enabled.length - 1]?.endTime ||
      nextSlots[nextSlots.length - 1]?.endTime ||
      form.attendanceEndTime;
    setForm({
      ...form,
      attendanceWindows: nextSlots,
      attendanceStartTime: firstStart,
      attendanceEndTime: lastEnd,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    try {
      await onSaveSettings({ ...form, resultCreationEnabled });
      setSavedMsg(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Super Admin Control Center</h1>
        <p className="text-sm text-slate-500">
          Manage result PDF uploads, login usernames, attendance schedule window, school branding, and pass criteria
        </p>
      </div>

      {/* SECTION 0A: Create Result ON / OFF Master Switch (Super Admin Only) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              resultCreationEnabled
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {resultCreationEnabled ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                Create Result Permission (ON / OFF)
              </h2>
              <span
                className={`text-xs font-extrabold ${
                  resultCreationEnabled ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                · Currently {resultCreationEnabled ? 'ON (Active)' : 'OFF (Locked)'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {resultCreationEnabled
                ? 'Abhi naya result banana ON hai. Class Admins aur Super Admin result create kar sakte hain.'
                : 'Abhi Create Result OFF hai. Koi bhi naya result nahi banega jab tak Super Admin ise ON nahi karte.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              disabled={togglingResultCreation || resultCreationEnabled}
              onClick={() => void onToggleResultCreation(true)}
              className={`h-9 px-4 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:cursor-default ${
                resultCreationEnabled
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ON
            </button>
            <button
              type="button"
              disabled={togglingResultCreation || !resultCreationEnabled}
              onClick={() => void onToggleResultCreation(false)}
              className={`h-9 px-4 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:cursor-default ${
                !resultCreationEnabled
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              OFF
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 0B: Quick Access to Rank Holders & Result PDF Upload */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {onOpenRankHolders && (
          <div className="bg-white border border-slate-200/80 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">Rank Holders &amp; Merit List</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  View automatic class-wise and overall school toppers, export Excel merit lists, and issue appreciation certificates.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenRankHolders}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Crown className="w-4 h-4 text-[#e5a91f]" />
              Open Rank Holders
            </button>
          </div>
        )}

        {onOpenUpload && (
          <div className="bg-white border border-slate-200/80 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#0b245b] text-white flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">Upload — Result PDF Auto-Import</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload Report Card PDFs to auto-fill student details, subject marks, save results automatically, and archive PDFs.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenUpload}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Open Upload
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: Usernames & Class Admin Accounts Manager (Super Admin Only) */}
      <UsernameControlSection
        authUser={authUser}
        classes={classes}
        classAdmins={classAdmins}
        onRefreshData={onRefreshData}
      />

      {/* SECTION 2: Attendance Time Window + School Branding Settings */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-5"
      >
        {/* Attendance Time Windows (IST Multi-Slot) */}
        <div className="space-y-3 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0b245b]" />
              <h2 className="text-base font-bold text-slate-900">
                Daily Attendance Time Windows (IST — Auto ON / OFF)
              </h2>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-md ${
                windowStatus.open
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              Currently {windowStatus.open ? 'OPEN' : 'CLOSED'} ({windowStatus.currentTime12h})
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2.5 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.attendanceTimeEnabled}
                onChange={(e) => setForm({ ...form, attendanceTimeEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#0b245b]"
              />
              <span className="text-xs font-bold text-slate-800">
                Enforce Daily Time Slots (Super Admin can always override)
              </span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateAttendanceSlots(DEFAULT_ATTENDANCE_WINDOWS.map((s) => ({ ...s })))
                }
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Reset 3 Defaults
              </button>
              <button
                type="button"
                disabled={(form.attendanceWindows?.length || 0) >= 8}
                onClick={() =>
                  updateAttendanceSlots([
                    ...(form.attendanceWindows || []),
                    {
                      id: `slot_${Date.now()}`,
                      label: `Session ${(form.attendanceWindows?.length || 0) + 1}`,
                      startTime: '10:00',
                      endTime: '10:30',
                      enabled: true,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#0b245b] text-white text-xs font-bold hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add Slot
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {(form.attendanceWindows || []).map((slot, idx) => (
              <div
                key={slot.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200/80 rounded-xl p-2.5"
              >
                <div className="sm:col-span-4 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={slot.enabled}
                    onChange={(e) =>
                      updateAttendanceSlots(
                        (form.attendanceWindows || []).map((s, i) =>
                          i === idx ? { ...s, enabled: e.target.checked } : s
                        )
                      )
                    }
                    className="w-4 h-4 accent-[#0b245b] shrink-0"
                  />
                  <input
                    type="text"
                    value={slot.label}
                    onChange={(e) =>
                      updateAttendanceSlots(
                        (form.attendanceWindows || []).map((s, i) =>
                          i === idx ? { ...s, label: e.target.value } : s
                        )
                      )
                    }
                    className="w-full h-9 px-2.5 text-xs font-bold bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">From</span>
                  <input
                    type="time"
                    value={slot.startTime}
                    onChange={(e) =>
                      updateAttendanceSlots(
                        (form.attendanceWindows || []).map((s, i) =>
                          i === idx ? { ...s, startTime: e.target.value } : s
                        )
                      )
                    }
                    className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">To</span>
                  <input
                    type="time"
                    value={slot.endTime}
                    onChange={(e) =>
                      updateAttendanceSlots(
                        (form.attendanceWindows || []).map((s, i) =>
                          i === idx ? { ...s, endTime: e.target.value } : s
                        )
                      )
                    }
                    className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {formatTime12h(slot.startTime)}–{formatTime12h(slot.endTime)}
                  </span>
                  {(form.attendanceWindows?.length || 0) > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateAttendanceSlots(
                          (form.attendanceWindows || []).filter((_, i) => i !== idx)
                        )
                      }
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* School Branding */}
        <h2 className="text-base font-bold text-slate-900">School &amp; Report Card Branding</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Full School Name (shown on Report Card header)
            </label>
            <input
              required
              type="text"
              maxLength={150}
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Short Sidebar Name
            </label>
            <input
              required
              type="text"
              maxLength={60}
              value={form.shortName}
              onChange={(e) => setForm({ ...form, shortName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Affiliation No.
            </label>
            <input
              type="text"
              maxLength={60}
              value={form.affiliationNo}
              onChange={(e) => setForm({ ...form, affiliationNo: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              School Motto (Top Arch)
            </label>
            <input
              type="text"
              maxLength={120}
              value={form.motto}
              onChange={(e) => setForm({ ...form, motto: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Passing Marks / Percentage (Default 33 — 33/100, 17/50)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={form.passPercentage}
              onChange={(e) =>
                setForm({
                  ...form,
                  passPercentage: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                })
              }
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Default Academic Session
            </label>
            <input
              required
              type="text"
              maxLength={30}
              value={form.defaultSession}
              onChange={(e) => setForm({ ...form, defaultSession: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Default Examination Name
            </label>
            <select
              value={form.defaultExam}
              onChange={(e) => setForm({ ...form, defaultExam: e.target.value })}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-medium"
            >
              {STANDARD_EXAMS.map((examOption) => (
                <option key={examOption} value={examOption}>
                  {examOption}
                </option>
              ))}
              {!STANDARD_EXAMS.includes(form.defaultExam) && (
                <option value={form.defaultExam}>{form.defaultExam}</option>
              )}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              School Address (Report Card Footer)
            </label>
            <input
              type="text"
              maxLength={240}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div>
            {savedMsg && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <Check className="w-4 h-4" /> Settings saved successfully.
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#081b45] cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* SECTION 3: Sample Data & Reset */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Data Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All school records, teacher photos, and results are persisted on the server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!settings.seeded && (
            <button
              type="button"
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <Database className="w-4 h-4 text-[#0b245b]" />
              Load Sample Data
            </button>
          )}

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset School Records
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await onResetAllData();
                setConfirmReset(false);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 cursor-pointer"
            >
              Confirm Reset Records
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

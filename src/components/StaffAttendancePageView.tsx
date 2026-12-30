import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarCheck,
  FileEdit,
  Fingerprint,
  X,
} from 'lucide-react';
import {
  AuthUser,
  ClassAdminAccount,
  SchoolSettings,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import type { AttendanceCorrectionRequest, StaffAccountRecord } from '../types/erp';
import { TeacherFaceAttendance } from './TeacherFaceAttendance';
import { BiometricDeviceSyncTab } from './BiometricDeviceSyncTab';
import { createAttendanceCorrectionApi } from '../services/erpApiClient';
import { fetchMyBiometricAttendanceApi } from '../services/biometricAndTestsApi';
import type { StaffAttendanceDailyRecord } from '../types/biometricAndTests';
import {
  buildOfficerDirectoryEntries,
  isOfficerId,
  officerEntryToAttendancePerson,
} from '../utils/officerHelpers';

interface StaffAttendancePageViewProps {
  authUser: AuthUser;
  teachers: TeacherRecord[];
  staffAccounts?: StaffAccountRecord[];
  classAdmins?: ClassAdminAccount[];
  teacherAttendance: TeacherAttendanceRecord[];
  attendanceCorrections: AttendanceCorrectionRequest[];
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
}

export const StaffAttendancePageView: React.FC<StaffAttendancePageViewProps> = ({
  authUser,
  teachers,
  staffAccounts = [],
  classAdmins = [],
  teacherAttendance,
  attendanceCorrections,
  settings,
  onRefreshData,
}) => {
  const canManageBiometric =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    (authUser.permissions || []).some((p) =>
      ['mark_attendance', 'manage_teachers', 'manage_staff', 'manage_school'].includes(p)
    );
  const [subTab, setSubTab] = useState<
    'daily' | 'officer' | 'monthly' | 'biometric' | 'my-biometric'
  >('daily');
  const [myBioRecords, setMyBioRecords] = useState<StaffAttendanceDailyRecord[]>([]);
  const [myBioLoading, setMyBioLoading] = useState(false);
  const [monthFilter, setMonthFilter] = useState<string>(todayIsoDate().slice(0, 7));
  const [corrModalOpen, setCorrModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const officerEntries = useMemo(
    () =>
      buildOfficerDirectoryEntries({
        staffAccounts,
        classAdmins,
        currentUser: authUser,
      }),
    [staffAccounts, classAdmins, authUser]
  );

  const officerPeople = useMemo<TeacherRecord[]>(
    () => officerEntries.map(officerEntryToAttendancePerson),
    [officerEntries]
  );

  const teacherOnlyAttendance = useMemo(
    () => teacherAttendance.filter((r) => !isOfficerId(r.teacherId)),
    [teacherAttendance]
  );

  const officerOnlyAttendance = useMemo(
    () => teacherAttendance.filter((r) => isOfficerId(r.teacherId)),
    [teacherAttendance]
  );

  const allStaffForCorrection = useMemo(
    () => [...teachers, ...officerPeople],
    [teachers, officerPeople]
  );

  React.useEffect(() => {
    if (subTab !== 'my-biometric') return;
    setMyBioLoading(true);
    fetchMyBiometricAttendanceApi()
      .then((res) => setMyBioRecords(res.records || []))
      .catch(() => setMyBioRecords([]))
      .finally(() => setMyBioLoading(false));
  }, [subTab]);

  const [corrForm, setCorrForm] = useState({
    targetId: teachers[0]?.id || '',
    targetDate: todayIsoDate(),
    currentStatus: 'Absent' as 'Present' | 'Absent' | 'Late' | 'Leave',
    requestedStatus: 'Present' as 'Present' | 'Absent' | 'Late' | 'Leave',
    reason: '',
  });

  const buildMonthlyRows = (
    people: TeacherRecord[],
    records: TeacherAttendanceRecord[],
    month: string
  ) => {
    const monthRecords = records.filter((a) => a.date.startsWith(month));
    return people.map((t) => {
      const recs = monthRecords.filter((r) => r.teacherId === t.id);
      const present = recs.filter((r) => r.status === 'Present').length;
      const absent = recs.filter((r) => r.status === 'Absent').length;
      const late = recs.filter((r) => r.status === 'Late').length;
      const leave = recs.filter((r) => r.status === 'Leave').length;
      const total = recs.length;
      const pct = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
      return { teacher: t, present, absent, late, leave, total, pct };
    });
  };

  const monthlyReport = useMemo(
    () => buildMonthlyRows(teachers, teacherOnlyAttendance, monthFilter),
    [teachers, teacherOnlyAttendance, monthFilter]
  );

  const officerMonthlyReport = useMemo(
    () => buildMonthlyRows(officerPeople, officerOnlyAttendance, monthFilter),
    [officerPeople, officerOnlyAttendance, monthFilter]
  );

  const staffCorrections = useMemo(
    () => attendanceCorrections.filter((c) => c.targetType === 'staff'),
    [attendanceCorrections]
  );

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    const person = allStaffForCorrection.find((t) => t.id === corrForm.targetId);
    if (!person || !corrForm.reason.trim()) return;
    setBusy(true);
    try {
      await createAttendanceCorrectionApi({
        targetType: 'staff',
        targetDate: corrForm.targetDate,
        targetId: person.id,
        targetName: person.name,
        className: person.assignedClass || person.designation || 'Staff',
        currentStatus: corrForm.currentStatus,
        requestedStatus: corrForm.requestedStatus,
        reason: corrForm.reason.trim(),
      });
      await onRefreshData();
      setCorrForm((p) => ({ ...p, reason: '' }));
      setCorrModalOpen(false);
      setNotice('Staff / Officer attendance correction request submitted to Director / Principal for approval.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
            <CalendarCheck className="w-4 h-4 text-[#e5a91f]" />
            Daily &amp; Monthly Register
          </div>
          <h1 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
            Teachers &amp; Officer Attendance
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Teachers aur Officers (Principal, Vice Principal, Director, Admin, Super Admin) ka face verification, manual attendance aur monthly report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subTab === 'daily'
                ? 'bg-[#0b245b] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Teacher Attendance
          </button>
          <button
            type="button"
            onClick={() => setSubTab('officer')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subTab === 'officer'
                ? 'bg-[#0b245b] text-white'
                : 'bg-amber-50 border border-amber-200 text-[#0b245b] hover:bg-amber-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-[#e5a91f]" />
            Officer Attendance
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                subTab === 'officer' ? 'bg-white/20 text-white' : 'bg-[#0b245b] text-white'
              }`}
            >
              {officerPeople.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('monthly')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subTab === 'monthly'
                ? 'bg-[#0b245b] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Monthly Report
          </button>
          {canManageBiometric && (
            <button
              type="button"
              onClick={() => setSubTab('biometric')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                subTab === 'biometric'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              Biometric Device Sync
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('my-biometric')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subTab === 'my-biometric'
                ? 'bg-[#0b245b] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5" />
            My Attendance
          </button>
          <button
            type="button"
            onClick={() => {
              if (!corrForm.targetId) {
                const defaultTarget =
                  subTab === 'officer'
                    ? officerPeople[0]?.id || ''
                    : teachers[0]?.id || officerPeople[0]?.id || '';
                setCorrForm((p) => ({ ...p, targetId: defaultTarget }));
              }
              setCorrModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer"
          >
            <FileEdit className="w-3.5 h-3.5" />
            Request Correction
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {subTab === 'daily' ? (
        <TeacherFaceAttendance
          authUser={authUser}
          teachers={teachers}
          teacherAttendance={teacherOnlyAttendance}
          settings={settings}
          onUpdated={onRefreshData}
          mode="teacher"
        />
      ) : subTab === 'officer' ? (
        <div className="space-y-5">
          <div className="rounded-2xl bg-gradient-to-r from-[#0b245b] to-[#1d3f8f] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#fff1b8] uppercase tracking-wider">
                <Building2 className="w-4 h-4" />
                Officer Attendance Register
              </div>
              <p className="text-xs text-blue-100 mt-0.5">
                Principal, Vice Principal, Director, Super Admin, School Admin, Hostel Admin, Accountant, Warden aur sabhi office role members ka attendance yahin mark aur track karein.
              </p>
            </div>
            <div className="text-xs font-extrabold bg-white/15 px-3 py-1.5 rounded-xl shrink-0">
              Total Officers: {officerPeople.length}
            </div>
          </div>

          <TeacherFaceAttendance
            authUser={authUser}
            teachers={officerPeople}
            teacherAttendance={officerOnlyAttendance}
            settings={settings}
            onUpdated={onRefreshData}
            mode="officer"
          />

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#0f1b33]">Monthly Officer Attendance Summary</h2>
                <p className="text-[11px] text-slate-500">Present, Absent, Late, and Leave breakdown for all officers</p>
              </div>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Officer</th>
                    <th className="px-4 py-3 font-bold">Present</th>
                    <th className="px-4 py-3 font-bold">Absent</th>
                    <th className="px-4 py-3 font-bold">Late</th>
                    <th className="px-4 py-3 font-bold">Leave</th>
                    <th className="px-4 py-3 font-bold">Days Marked</th>
                    <th className="px-4 py-3 font-bold text-right">Attendance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {officerMonthlyReport.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No officer profiles found yet.
                      </td>
                    </tr>
                  ) : (
                    officerMonthlyReport.map((row) => (
                      <tr key={row.teacher.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0f1b33]">{row.teacher.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.teacher.designation}
                            {row.teacher.specialization ? ` · ${row.teacher.specialization}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">{row.present}</td>
                        <td className="px-4 py-3 font-bold text-red-700 tabular-nums">{row.absent}</td>
                        <td className="px-4 py-3 font-bold text-amber-700 tabular-nums">{row.late}</td>
                        <td className="px-4 py-3 font-bold text-sky-700 tabular-nums">{row.leave}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">{row.total}</td>
                        <td className="px-4 py-3 text-right font-black tabular-nums text-[#0b245b]">
                          {row.total > 0 ? `${row.pct}%` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : subTab === 'biometric' && canManageBiometric ? (
        <BiometricDeviceSyncTab
          teachers={teachers}
          onRefreshData={onRefreshData}
        />
      ) : subTab === 'my-biometric' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h2 className="text-sm font-extrabold text-[#0f1b33]">My Biometric Attendance</h2>
            <p className="text-[11px] text-slate-500">Your personal daily IN/OUT biometric timestamps and working hours.</p>
          </div>
          {myBioLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading your attendance records...</div>
          ) : myBioRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No biometric attendance records linked to your account yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Scheduled</th>
                    <th className="px-4 py-3 font-bold">Check-IN</th>
                    <th className="px-4 py-3 font-bold">Check-OUT</th>
                    <th className="px-4 py-3 font-bold">Working Hours</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myBioRecords.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-4 py-3 font-semibold">{rec.attendanceDate}</td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums">{rec.scheduledStart} – {rec.scheduledEnd}</td>
                      <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">{rec.checkInTime || '—'}</td>
                      <td className="px-4 py-3 font-bold text-[#0b245b] tabular-nums">{rec.checkOutTime || '—'}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums">{rec.workingHours}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{rec.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#0f1b33]">Monthly Teacher Attendance Summary</h2>
                <p className="text-[11px] text-slate-500">Present, Absent, Late, and Leave breakdown per teacher</p>
              </div>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Teacher</th>
                    <th className="px-4 py-3 font-bold">Present</th>
                    <th className="px-4 py-3 font-bold">Absent</th>
                    <th className="px-4 py-3 font-bold">Late</th>
                    <th className="px-4 py-3 font-bold">Leave</th>
                    <th className="px-4 py-3 font-bold">Days Marked</th>
                    <th className="px-4 py-3 font-bold text-right">Attendance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlyReport.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No teaching records found.
                      </td>
                    </tr>
                  ) : (
                    monthlyReport.map((row) => (
                      <tr key={row.teacher.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0f1b33]">{row.teacher.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.teacher.specialization || row.teacher.assignedClass || 'Teacher'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">{row.present}</td>
                        <td className="px-4 py-3 font-bold text-red-700 tabular-nums">{row.absent}</td>
                        <td className="px-4 py-3 font-bold text-amber-700 tabular-nums">{row.late}</td>
                        <td className="px-4 py-3 font-bold text-sky-700 tabular-nums">{row.leave}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">{row.total}</td>
                        <td className="px-4 py-3 text-right font-black tabular-nums text-[#0b245b]">
                          {row.total > 0 ? `${row.pct}%` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#0f1b33]">Monthly Officer Attendance Summary</h2>
                <p className="text-[11px] text-slate-500">Principal, Vice Principal, Director, Admin &amp; Office role members ({monthFilter})</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Officer</th>
                    <th className="px-4 py-3 font-bold">Present</th>
                    <th className="px-4 py-3 font-bold">Absent</th>
                    <th className="px-4 py-3 font-bold">Late</th>
                    <th className="px-4 py-3 font-bold">Leave</th>
                    <th className="px-4 py-3 font-bold">Days Marked</th>
                    <th className="px-4 py-3 font-bold text-right">Attendance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {officerMonthlyReport.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No officer profiles found.
                      </td>
                    </tr>
                  ) : (
                    officerMonthlyReport.map((row) => (
                      <tr key={row.teacher.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0f1b33]">{row.teacher.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.teacher.designation}
                            {row.teacher.specialization ? ` · ${row.teacher.specialization}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">{row.present}</td>
                        <td className="px-4 py-3 font-bold text-red-700 tabular-nums">{row.absent}</td>
                        <td className="px-4 py-3 font-bold text-amber-700 tabular-nums">{row.late}</td>
                        <td className="px-4 py-3 font-bold text-sky-700 tabular-nums">{row.leave}</td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">{row.total}</td>
                        <td className="px-4 py-3 text-right font-black tabular-nums text-[#0b245b]">
                          {row.total > 0 ? `${row.pct}%` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {staffCorrections.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-sm font-extrabold text-[#0f1b33]">Recent Staff / Officer Attendance Correction Requests</h3>
              {staffCorrections.slice(0, 10).map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#0f1b33]">
                      {c.targetName} · {c.targetDate} ({c.currentStatus} → {c.requestedStatus})
                    </div>
                    <div className="text-[11px] text-slate-600">{c.reason} · Requested by {c.requestedBy}</div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded h-fit ${
                      c.status === 'Approved'
                        ? 'bg-emerald-50 text-emerald-700'
                        : c.status === 'Rejected'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Request Correction Modal */}
      {corrModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setCorrModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">
                Request Teacher / Officer Attendance Correction
              </h3>
              <button type="button" onClick={() => setCorrModalOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitCorrection} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Teacher / Officer *</label>
                <select
                  required
                  value={corrForm.targetId}
                  onChange={(e) => setCorrForm((p) => ({ ...p, targetId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                >
                  <option value="">-- Select Teacher or Officer --</option>
                  {teachers.length > 0 && (
                    <optgroup label="Teachers">
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.designation})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {officerPeople.length > 0 && (
                    <optgroup label="Officers">
                      {officerPeople.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.designation})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Attendance Date *</label>
                <input
                  type="date"
                  required
                  value={corrForm.targetDate}
                  onChange={(e) => setCorrForm((p) => ({ ...p, targetDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Current Status</label>
                  <select
                    value={corrForm.currentStatus}
                    onChange={(e) =>
                      setCorrForm((p) => ({ ...p, currentStatus: e.target.value as 'Present' | 'Absent' | 'Late' | 'Leave' }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Late">Late</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Requested Status</label>
                  <select
                    value={corrForm.requestedStatus}
                    onChange={(e) =>
                      setCorrForm((p) => ({ ...p, requestedStatus: e.target.value as 'Present' | 'Absent' | 'Late' | 'Leave' }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Late">Late</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason for Correction *</label>
                <textarea
                  rows={3}
                  required
                  value={corrForm.reason}
                  onChange={(e) => setCorrForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Explain why this attendance entry needs correction..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCorrModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  {busy ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

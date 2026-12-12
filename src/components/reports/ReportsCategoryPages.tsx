import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BedDouble,
  BookOpen,
  Bus,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import {
  ComputedSchoolAnalytics,
  formatINR,
  parseFlexibleIsoDate,
  RawSchoolDatasets,
  ReportCategoryId,
  ReportFilters,
} from './reportAnalyticsEngine';
import { normalizeClassName, ResultCardRecord } from '../../types/school';
import { exportReportToPdf } from '../../utils/reportExporter';

interface ReportsCategoryPagesProps {
  category: ReportCategoryId;
  analytics: ComputedSchoolAnalytics;
  raw: RawSchoolDatasets;
  filters: ReportFilters;
  onOpenResult?: (res: ResultCardRecord) => void;
  onExportAnnualPdf: () => void;
}

const EmptyTableBox: React.FC<{ message: string }> = ({ message }) => (
  <div className="py-10 px-4 text-center text-xs sm:text-sm text-slate-500 bg-slate-50/50">
    {message}
  </div>
);

export const ReportsCategoryPages: React.FC<ReportsCategoryPagesProps> = ({
  category,
  analytics,
  raw,
  filters,
  onOpenResult,
  onExportAnnualPdf,
}) => {
  const [selectedProfileStudentId, setSelectedProfileStudentId] = useState<string>('');
  const [attSubPeriod, setAttSubPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [compareMode, setCompareMode] = useState<'classes' | 'years' | 'months'>('classes');
  const [compareLeft, setCompareLeft] = useState<string>('');
  const [compareRight, setCompareRight] = useState<string>('');

  const { kpis } = analytics;

  // 2. STUDENT REPORTS
  if (category === 'students') {
    const profileStudent =
      analytics.students.find((s) => s.id === selectedProfileStudentId) ||
      analytics.students[0] ||
      null;
    const profileResults = profileStudent
      ? analytics.results.filter(
          (r) =>
            r.studentId === profileStudent.id ||
            (r.studentName.toLowerCase() === profileStudent.name.toLowerCase() &&
              normalizeClassName(r.className) === normalizeClassName(profileStudent.className))
        )
      : [];
    const profileFee = profileStudent
      ? analytics.feeLedger.find((f) => f.student.id === profileStudent.id)
      : null;
    const profileAtt = profileStudent ? analytics.studentAttMap.get(profileStudent.id) : null;

    const handleDownloadStudentProfilePdf = async () => {
      if (!profileStudent) return;
      await exportReportToPdf(
        {
          reportTitle: `Individual Student Profile Report — ${profileStudent.name}`,
          fileSlug: `Student_Profile_${profileStudent.name.replace(/\s+/g, '_')}`,
          academicYear: profileStudent.session || raw.settings.defaultSession || '2026-27',
          filterSummary: `${profileStudent.className} (Sec ${profileStudent.section || 'A'}) · Roll ${profileStudent.rollNo || '-'}`,
          orientation: 'portrait',
          kpis: [
            { label: 'Class & Roll', value: `${profileStudent.className} / ${profileStudent.rollNo || '-'}` },
            { label: 'Admission No', value: profileStudent.admissionNo || '-' },
            { label: 'Status', value: profileStudent.status },
            {
              label: 'Attendance',
              value:
                profileAtt && profileAtt.total > 0
                  ? `${Math.round((profileAtt.present / profileAtt.total) * 100)}%`
                  : 'N/A',
            },
          ],
          sections: [
            {
              title: 'Student Personal & Guardian Details',
              columns: ['Field', 'Details'],
              rows: [
                ['Student Name', profileStudent.name],
                ['Father Name', profileStudent.fatherName || '-'],
                ['Mother Name', profileStudent.motherName || '-'],
                ['Gender', profileStudent.gender],
                ['Phone', profileStudent.phone || '-'],
                ['Class / Section', `${profileStudent.className} (${profileStudent.section || 'A'})`],
              ],
            },
            {
              title: 'Academic Examination Performance',
              columns: ['Exam', 'Session', 'Obtained', 'Max', 'Percentage', 'Grade', 'Status'],
              rows: profileResults.map((r) => [
                r.examName,
                r.session,
                r.totalObtained,
                r.totalMax,
                `${r.percentage.toFixed(1)}%`,
                r.grade,
                r.status,
              ]),
            },
            ...(raw.isSuperAdmin && profileFee
              ? [
                  {
                    title: 'Student Fee Record',
                    columns: ['Net Payable', 'Paid', 'Pending Due', 'Discount', 'Status'],
                    rows: [
                      [
                        profileFee.netPayable,
                        profileFee.totalPaid,
                        profileFee.due,
                        profileFee.discount,
                        profileFee.status,
                      ],
                    ],
                  },
                ]
              : []),
          ],
        },
        raw.settings,
        raw.portalSettings?.general?.principalName || 'Principal'
      );
    };

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Students', value: kpis.totalStudents },
            { label: 'Active', value: kpis.activeStudents },
            { label: 'Inactive', value: kpis.inactiveStudents },
            { label: 'Male', value: analytics.genderStats.male },
            { label: 'Female', value: analytics.genderStats.female },
            { label: 'Admissions', value: kpis.totalAdmissions },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500">{c.label}</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        {/* Individual Student Profile Report Card */}
        {profileStudent && (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UserCircle2 className="w-5 h-5 text-[#0b245b]" />
                <h3 className="text-sm font-extrabold text-[#0b245b]">
                  Individual Student Profile Report
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={profileStudent.id}
                  onChange={(e) => setSelectedProfileStudentId(e.target.value)}
                  className="px-3 py-1.5 rounded-full border border-slate-200 text-xs font-bold text-[#0b245b] bg-white"
                >
                  {analytics.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.className} · Roll {s.rollNo || '-'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleDownloadStudentProfilePdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Profile PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl bg-[#eef1f6] p-3.5 space-y-1">
                <div className="font-extrabold text-[#0b245b] text-sm">{profileStudent.name}</div>
                <div className="text-slate-600">
                  {profileStudent.className} · Sec {profileStudent.section || 'A'} · Roll{' '}
                  {profileStudent.rollNo || '-'}
                </div>
                <div className="text-slate-600">Adm No: {profileStudent.admissionNo || '-'}</div>
                <div className="text-slate-600">Father: {profileStudent.fatherName || '-'}</div>
                <div className="text-slate-600">Phone: {profileStudent.phone || '-'}</div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                <div className="font-extrabold text-[#0b245b]">Academic &amp; Attendance</div>
                <div className="text-slate-600">
                  Results Recorded: <span className="font-bold">{profileResults.length}</span>
                </div>
                <div className="text-slate-600">
                  Latest Result:{' '}
                  <span className="font-bold text-emerald-700">
                    {profileResults[0]
                      ? `${profileResults[0].percentage.toFixed(1)}% (${profileResults[0].grade})`
                      : 'No result yet'}
                  </span>
                </div>
                <div className="text-slate-600">
                  Attendance:{' '}
                  <span className="font-bold">
                    {profileAtt && profileAtt.total > 0
                      ? `${profileAtt.present}/${profileAtt.total} (${Math.round(
                          (profileAtt.present / profileAtt.total) * 100
                        )}%)`
                      : 'Not marked yet'}
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3.5 space-y-1">
                <div className="font-extrabold text-[#0b245b]">Fee Status</div>
                {raw.isSuperAdmin && profileFee ? (
                  <>
                    <div className="text-slate-700">
                      Net Payable: <span className="font-bold">{formatINR(profileFee.netPayable)}</span>
                    </div>
                    <div className="text-emerald-700 font-bold">
                      Paid: {formatINR(profileFee.totalPaid)}
                    </div>
                    <div className="text-rose-700 font-bold">
                      Pending Due: {formatINR(profileFee.due)} ({profileFee.status})
                    </div>
                  </>
                ) : (
                  <div className="text-slate-500">Fee ledger visible to Super Admin / Principal.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Complete Student Register Table */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#0b245b]">
              Complete Student Register ({analytics.students.length})
            </h3>
          </div>
          {analytics.students.length === 0 ? (
            <EmptyTableBox message="No student records match the active filters." />
          ) : (
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                <thead className="sticky top-0 bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3 text-center">SN</th>
                    <th className="py-3 px-3">Roll</th>
                    <th className="py-3 px-3">Student Name</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3">Adm No</th>
                    <th className="py-3 px-3">Father Name</th>
                    <th className="py-3 px-3">Gender</th>
                    <th className="py-3 px-3">Phone</th>
                    <th className="py-3 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.students.map((s, idx) => (
                    <tr key={s.id} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono-num font-bold">{s.rollNo || '-'}</td>
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{s.name}</td>
                      <td className="py-2.5 px-3 font-semibold">
                        {s.className} ({s.section || 'A'})
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">{s.admissionNo || '-'}</td>
                      <td className="py-2.5 px-3">{s.fatherName || '-'}</td>
                      <td className="py-2.5 px-3">{s.gender}</td>
                      <td className="py-2.5 px-3 font-mono-num">{s.phone || '-'}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            s.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. TEACHER REPORTS
  if (category === 'teachers') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Teachers', value: analytics.teachers.length },
            {
              label: 'Active Staff',
              value: analytics.teachers.filter((t) => t.status === 'Active').length,
            },
            {
              label: 'On Leave',
              value: analytics.teachers.filter((t) => t.status === 'On Leave').length,
            },
            { label: 'Attendance Entries', value: analytics.teacherAttendance.length },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">{c.label}</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b]">
              Teacher Directory, Class/Subject Allocation &amp; Attendance
            </h3>
          </div>
          {analytics.teachers.length === 0 ? (
            <EmptyTableBox message="No teacher records found in the database yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3 text-center">SN</th>
                    <th className="py-3 px-3">Teacher Name</th>
                    <th className="py-3 px-3">Designation</th>
                    <th className="py-3 px-3">Subject / Specialization</th>
                    <th className="py-3 px-3">Assigned Class</th>
                    <th className="py-3 px-3 text-center">Present Days</th>
                    <th className="py-3 px-3 text-center">Absent / Leave</th>
                    <th className="py-3 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.teachers.map((t, idx) => {
                    const logs = analytics.teacherAttendance.filter((a) => a.teacherId === t.id);
                    const pDays = logs.filter((a) => a.status === 'Present').length;
                    const aDays = logs.filter((a) => a.status === 'Absent').length;
                    return (
                      <tr key={t.id} className="hover:bg-[#eef1f6]/50">
                        <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{t.name}</td>
                        <td className="py-2.5 px-3">{t.designation}</td>
                        <td className="py-2.5 px-3">{t.specialization || '—'}</td>
                        <td className="py-2.5 px-3 font-bold">{t.assignedClass || '—'}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-emerald-700 tabular-nums">
                          {pDays}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-rose-700 tabular-nums">
                          {aDays}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. ATTENDANCE REPORTS
  if (category === 'attendance') {
    const today = analytics.today;
    const filteredSheets = analytics.attendance.filter((sheet) => {
      if (attSubPeriod === 'daily') return sheet.date === today;
      if (attSubPeriod === 'weekly') {
        const d = new Date(today);
        d.setDate(d.getDate() - 7);
        const weekAgo = d.toISOString().slice(0, 10);
        return sheet.date >= weekAgo;
      }
      if (attSubPeriod === 'monthly') return sheet.date.slice(0, 7) === today.slice(0, 7);
      return true;
    });
    const listToShow = filteredSheets.length > 0 ? filteredSheets : analytics.attendance;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full bg-white border border-slate-200 p-1">
            {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAttSubPeriod(p)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold capitalize cursor-pointer ${
                  attSubPeriod === p ? 'bg-[#0b245b] text-white' : 'text-slate-600'
                }`}
              >
                {p} Attendance
              </button>
            ))}
          </div>
          <div className="text-xs font-bold text-slate-500">
            Overall Rate:{' '}
            <span className="text-[#0b245b] font-black">{kpis.attendancePercent}%</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Present', value: kpis.presentStudents, cls: 'text-emerald-700' },
            { label: 'Absent', value: kpis.absentStudents, cls: 'text-rose-700' },
            { label: 'Late / Leave', value: kpis.lateStudents, cls: 'text-amber-700' },
            { label: 'Attendance %', value: `${kpis.attendancePercent}%`, cls: 'text-[#0b245b]' },
          ].map((s) => (
            <div key={s.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">{s.label}</div>
              <div className={`font-display text-2xl font-black tabular-nums mt-0.5 ${s.cls}`}>
                {s.value}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b]">
              Class-Wise Attendance Register ({listToShow.length} sheets)
            </h3>
          </div>
          {listToShow.length === 0 ? (
            <EmptyTableBox message="No attendance sheets recorded yet." />
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                <thead className="sticky top-0 bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3 text-right">Present</th>
                    <th className="py-3 px-3 text-right">Absent</th>
                    <th className="py-3 px-3 text-right">Late</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-right">Rate</th>
                    <th className="py-3 px-3">Marked By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {listToShow.map((a) => {
                    const rate = a.totalCount > 0 ? Math.round((a.presentCount / a.totalCount) * 100) : 0;
                    return (
                      <tr key={a.id} className="hover:bg-[#eef1f6]/50">
                        <td className="py-2.5 px-3 font-mono-num font-bold">{a.date}</td>
                        <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">
                          {a.className} ({a.section || 'A'})
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{a.presentCount}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-rose-700">{a.absentCount}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-700">{a.lateCount}</td>
                        <td className="py-2.5 px-3 text-right font-bold">{a.totalCount}</td>
                        <td className="py-2.5 px-3 text-right font-black text-[#0b245b]">{rate}%</td>
                        <td className="py-2.5 px-3 text-slate-600">{a.markedBy || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 5. EXAMINATION REPORTS & 6. RESULT REPORTS
  if (category === 'examinations' || category === 'results') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Examinations', value: analytics.examBreakdown.length },
            { label: 'Total Results', value: analytics.results.length },
            { label: 'Passed / Failed', value: `${kpis.passedStudents} / ${kpis.failedStudents}` },
            { label: 'Overall Pass %', value: `${kpis.overallPassPercentage}%` },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">{c.label}</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        {/* Examination Summary Table */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b]">Examination-Wise Performance</h3>
          </div>
          {analytics.examBreakdown.length === 0 ? (
            <EmptyTableBox message="No examinations scheduled or evaluated yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[640px]">
                <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3">Examination</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3 text-right">Appeared</th>
                    <th className="py-3 px-3 text-right">Pass</th>
                    <th className="py-3 px-3 text-right">Fail</th>
                    <th className="py-3 px-3 text-right">Pass %</th>
                    <th className="py-3 px-3 text-right">Average %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {analytics.examBreakdown.map((ex) => (
                    <tr key={ex.examName} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{ex.examName}</td>
                      <td className="py-2.5 px-3 font-mono-num">{ex.examDate}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{ex.appeared}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{ex.passed}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-700">{ex.failed}</td>
                      <td className="py-2.5 px-3 text-right font-black text-[#0b245b]">{ex.passRate}%</td>
                      <td className="py-2.5 px-3 text-right font-bold">{ex.avgPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Rank Holders & Marksheet Table */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#e5a91f]" />
              {category === 'results' ? 'Top Rank Holders & Student Marksheets' : 'Top Performing Students'}
            </h3>
            <span className="text-xs font-bold text-slate-500">
              {analytics.results.length} results
            </span>
          </div>
          {analytics.topRankHolders.length === 0 ? (
            <EmptyTableBox message="No student result records found for the selected filters." />
          ) : (
            <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[740px]">
                <thead className="sticky top-0 bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3 text-center">Rank</th>
                    <th className="py-3 px-3">Student Name</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3">Exam</th>
                    <th className="py-3 px-3 text-right">Marks</th>
                    <th className="py-3 px-3 text-right">Percentage</th>
                    <th className="py-3 px-3 text-center">Grade</th>
                    <th className="py-3 px-3 text-right">Marksheet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {(category === 'results'
                    ? [...analytics.results].sort((a, b) => b.percentage - a.percentage)
                    : analytics.topRankHolders
                  ).map((r, idx) => (
                    <tr key={r.id} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 text-center font-black text-[#0b245b]">#{idx + 1}</td>
                      <td className="py-2.5 px-3 font-extrabold text-[#0f1b33]">{r.studentName}</td>
                      <td className="py-2.5 px-3 font-semibold">{r.className}</td>
                      <td className="py-2.5 px-3 text-slate-600">{r.examName}</td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        {r.totalObtained}/{r.totalMax}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-[#0b245b]">
                        {r.percentage.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                          {r.grade}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {onOpenResult && (
                          <button
                            type="button"
                            onClick={() => onOpenResult(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0b245b]/10 hover:bg-[#0b245b] hover:text-white text-[#0b245b] text-[11px] font-bold cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            View
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 7. CLASS REPORTS
  if (category === 'classes') {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-extrabold text-[#0b245b]">
            Class-Wise Strength, Attendance, Results &amp; Fee Summary
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[820px]">
            <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-3">Class</th>
                <th className="py-3 px-3">Class Teacher</th>
                <th className="py-3 px-3 text-right">Students</th>
                <th className="py-3 px-3 text-right">Boys / Girls</th>
                <th className="py-3 px-3 text-right">Attendance %</th>
                <th className="py-3 px-3 text-right">Pass %</th>
                <th className="py-3 px-3 text-right">Avg Marks %</th>
                {raw.isSuperAdmin && (
                  <>
                    <th className="py-3 px-3 text-right">Collected</th>
                    <th className="py-3 px-3 text-right">Pending</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {analytics.charts.classBreakdown.map((c) => (
                <tr key={c.className} className="hover:bg-[#eef1f6]/50">
                  <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{c.className}</td>
                  <td className="py-2.5 px-3 text-slate-600">{c.classTeacher}</td>
                  <td className="py-2.5 px-3 text-right font-extrabold">{c.totalStudents}</td>
                  <td className="py-2.5 px-3 text-right text-slate-600">
                    {c.male} / {c.female}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold">{c.attendancePercent}%</td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{c.passRate}%</td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#0b245b]">{c.avgPercent}%</td>
                  {raw.isSuperAdmin && (
                    <>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                        {formatINR(c.feeCollected)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-700">
                        {formatINR(c.feePending)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 8. SUBJECT REPORTS
  if (category === 'subjects') {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#0b245b]" />
          <h3 className="text-sm font-extrabold text-[#0b245b]">
            Subject-Wise Academic Analytics ({analytics.charts.subjectPerformance.length} subjects)
          </h3>
        </div>
        {analytics.charts.subjectPerformance.length === 0 ? (
          <EmptyTableBox message="No subject marks found for the selected filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[640px]">
              <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-3 text-center">SN</th>
                  <th className="py-3 px-3">Subject</th>
                  <th className="py-3 px-3 text-right">Appeared</th>
                  <th className="py-3 px-3 text-right">Passed</th>
                  <th className="py-3 px-3 text-right">Failed</th>
                  <th className="py-3 px-3 text-right">Pass Rate</th>
                  <th className="py-3 px-3 text-right">Average %</th>
                  <th className="py-3 px-3 text-right">Highest %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {analytics.charts.subjectPerformance.map((s, idx) => (
                  <tr key={s.subject} className="hover:bg-[#eef1f6]/50">
                    <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{s.subject}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{s.appeared}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{s.passed}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-rose-700">{s.failed}</td>
                    <td className="py-2.5 px-3 text-right font-black text-[#0b245b]">{s.passRate}%</td>
                    <td className="py-2.5 px-3 text-right font-bold">{s.avgPercent}%</td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-amber-700">
                      {s.highestPercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // 9. FEE & FINANCIAL REPORTS (SUPER ADMIN ONLY)
  if (category === 'financial') {
    if (!raw.isSuperAdmin) {
      return (
        <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-2">
          <Lock className="w-8 h-8 text-rose-600 mx-auto" />
          <div className="text-base font-extrabold text-[#0b245b]">
            Financial Reports — Principal / Super Admin Access Only
          </div>
          <p className="text-xs text-slate-500">
            School fee ledgers, pending dues, and financial payment history are restricted to authorized school administrators.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { label: 'Total Expected Fees', value: formatINR(kpis.totalFeeExpected), cls: 'text-[#0b245b]' },
            { label: 'Total Fee Collected', value: formatINR(kpis.totalFeeCollection), cls: 'text-emerald-700' },
            { label: 'Total Pending Fees', value: formatINR(kpis.pendingFees), cls: 'text-rose-700' },
            { label: 'Discounts & Scholarships', value: formatINR(kpis.totalDiscounts), cls: 'text-amber-700' },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">{c.label}</div>
              <div className={`font-display text-2xl font-black tabular-nums mt-0.5 ${c.cls}`}>
                {c.value}
              </div>
            </div>
          ))}
        </div>

        {/* Fee Defaulters List */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-rose-700">
              Pending Fee Defaulters ({analytics.feeDefaulters.length})
            </h3>
            <span className="text-xs font-extrabold text-rose-700 tabular-nums">
              Total Due: {formatINR(kpis.pendingFees)}
            </span>
          </div>
          {analytics.feeDefaulters.length === 0 ? (
            <EmptyTableBox message="No pending fee defaulters found for the selected filters." />
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                <thead className="sticky top-0 bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3 text-center">SN</th>
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3 text-right">Net Payable</th>
                    <th className="py-3 px-3 text-right">Paid</th>
                    <th className="py-3 px-3 text-right">Pending Due</th>
                    <th className="py-3 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {analytics.feeDefaulters.map((row, idx) => (
                    <tr key={row.student.id} className="hover:bg-rose-50/40">
                      <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{row.student.name}</td>
                      <td className="py-2.5 px-3 font-semibold">{row.className}</td>
                      <td className="py-2.5 px-3 text-right font-bold">{formatINR(row.netPayable)}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                        {formatINR(row.totalPaid)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-rose-700">
                        {formatINR(row.due)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Payment History */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b]">
              Fee Payment Transaction History ({analytics.allFilteredPayments.length})
            </h3>
          </div>
          {analytics.allFilteredPayments.length === 0 ? (
            <EmptyTableBox message="No fee payment transactions recorded yet." />
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                <thead className="sticky top-0 bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3">Installment</th>
                    <th className="py-3 px-3">Mode</th>
                    <th className="py-3 px-3">Receipt</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {analytics.allFilteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 font-mono-num">{p.date}</td>
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{p.studentName}</td>
                      <td className="py-2.5 px-3">{p.className}</td>
                      <td className="py-2.5 px-3">{p.monthLabel}</td>
                      <td className="py-2.5 px-3">{p.mode}</td>
                      <td className="py-2.5 px-3 font-mono-num">{p.receiptNo || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700">
                        {formatINR(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 10. TRANSPORT REPORTS
  if (category === 'transport') {
    const tr = analytics.transportSummary;
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500">Configured Bus Routes</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
              {tr.routes.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500">Transport Fee Collected</div>
            <div className="font-display text-2xl font-black text-emerald-700 tabular-nums mt-0.5">
              {formatINR(tr.transportFeeCollected)}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500">GPS Fleet Status</div>
            <div className="text-sm font-extrabold text-[#0b245b] mt-1.5">
              {raw.portalSettings?.transport?.gpsTrackingEnabled
                ? `Active (${raw.portalSettings.transport.gpsProvider})`
                : 'Manual Route Mode'}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
            <Bus className="w-4 h-4 text-[#0b245b]" />
            <h3 className="text-sm font-extrabold text-[#0b245b]">Vehicle &amp; Route Directory</h3>
          </div>
          {tr.routes.length === 0 ? (
            <EmptyTableBox message="No bus routes configured yet. Add routes under Settings > Transport Settings." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3">Route Name</th>
                    <th className="py-3 px-3">Vehicle No</th>
                    <th className="py-3 px-3">Driver</th>
                    <th className="py-3 px-3">Phone</th>
                    <th className="py-3 px-3">Pickup / Drop Stops</th>
                    <th className="py-3 px-3 text-right">Monthly Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tr.routes.map((rt) => (
                    <tr key={rt.id} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{rt.routeName}</td>
                      <td className="py-2.5 px-3 font-mono-num font-bold">{rt.vehicleNo}</td>
                      <td className="py-2.5 px-3">{rt.driverName}</td>
                      <td className="py-2.5 px-3 font-mono-num">{rt.driverPhone || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-600">{rt.stops || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700 tabular-nums">
                        {formatINR(rt.monthlyFee)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 11. HOSTEL REPORTS
  if (category === 'hostel') {
    const h = analytics.hostelSummary;
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { label: 'Hostel Wings', value: h.blocks.length },
            { label: 'Hostel Students', value: h.hostelStudentsCount },
            { label: 'Hostel Fee Collected', value: formatINR(h.hostelFeeCollected) },
            { label: 'Pending Hostel Fees', value: formatINR(h.hostelFeePending) },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">{c.label}</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <BedDouble className="w-4 h-4 text-[#0b245b]" />
              Residential Hostel Wings, Warden &amp; Mess Schedule
            </h3>
            <span className="text-xs font-bold text-slate-500">
              Warden: {h.wardenName} ({h.wardenPhone})
            </span>
          </div>
          {h.blocks.length === 0 ? (
            <EmptyTableBox message="No hostel wings configured yet. Configure under Settings > Hostel Settings." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-3 text-center">SN</th>
                    <th className="py-3 px-3">Hostel Wing / Block</th>
                    <th className="py-3 px-3 text-right">Dorm Capacity</th>
                    <th className="py-3 px-3 text-right">Monthly Hostel + Mess</th>
                    <th className="py-3 px-3 text-right">Curfew Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {h.blocks.map((block, idx) => (
                    <tr key={block} className="hover:bg-[#eef1f6]/50">
                      <td className="py-2.5 px-3 text-center font-mono-num text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{block}</td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        {raw.portalSettings?.hostel?.defaultDormCapacity ?? 8} beds/dorm
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700">
                        {formatINR(h.monthlyHostelFee)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {raw.portalSettings?.hostel?.curfewTime || '20:30'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 12. LIBRARY REPORTS
  if (category === 'library') {
    const l = analytics.librarySummary;
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Books', value: l.totalBooks },
            { label: 'Available Books', value: l.availableBooks },
            { label: 'Issued Books', value: l.issuedBooks },
            { label: 'Returned Books', value: l.returnedBooks },
            { label: 'Overdue Books', value: l.overdueBooks },
            { label: 'Fine / Day', value: formatINR(l.overdueFinePerDay) },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500">{c.label}</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#0b245b]">
            Active Library Borrowing Rules &amp; Circulation Ledger
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-[#eef1f6] p-3.5">
              <div className="text-slate-500 font-bold">Student Borrow Limit</div>
              <div className="text-base font-black text-[#0b245b] mt-0.5">
                {l.maxBooksStudent} books · {l.studentIssueDays} days
              </div>
            </div>
            <div className="rounded-xl bg-[#eef1f6] p-3.5">
              <div className="text-slate-500 font-bold">Staff Borrow Limit</div>
              <div className="text-base font-black text-[#0b245b] mt-0.5">
                {l.maxBooksStaff} books · {raw.portalSettings?.library?.staffIssueDays ?? 30} days
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 p-3.5">
              <div className="text-amber-800 font-bold">Overdue Fine Policy</div>
              <div className="text-base font-black text-[#0b245b] mt-0.5">
                {formatINR(l.overdueFinePerDay)}/day (Cap {formatINR(raw.portalSettings?.library?.maxOverdueFine ?? 200)})
              </div>
            </div>
          </div>
          <EmptyTableBox message="No book circulation transactions recorded yet. Real circulation counts and overdue fines will populate here automatically once books are issued." />
        </div>
      </div>
    );
  }

  // 13, 14, 15, 16: DAILY / WEEKLY / MONTHLY / YEARLY PERIODIC REPORTS
  if (category === 'daily' || category === 'weekly' || category === 'monthly' || category === 'yearly') {
    const today = analytics.today;
    const cutoffDate = (() => {
      if (category === 'daily') return today;
      if (category === 'weekly') {
        const d = new Date(today);
        d.setDate(d.getDate() - 7);
        return d.toISOString().slice(0, 10);
      }
      if (category === 'monthly') return `${today.slice(0, 7)}-01`;
      return `${today.slice(0, 4)}-01-01`;
    })();

    const periodAtt = analytics.attendance.filter((a) => a.date >= cutoffDate);
    const periodPayments = analytics.allFilteredPayments.filter((p) => p.date >= cutoffDate);
    const periodLogs = raw.logs.filter((l) => {
      const iso = parseFlexibleIsoDate(l.createdAt);
      return !iso || iso >= cutoffDate;
    });
    const periodFeeSum = periodPayments.reduce((s, p) => s + p.amount, 0);
    const periodPresent = periodAtt.reduce((s, a) => s + a.presentCount, 0);
    const periodTotalAtt = periodAtt.reduce((s, a) => s + a.totalCount, 0);
    const periodAttPct =
      periodTotalAtt > 0 ? Math.round((periodPresent / periodTotalAtt) * 1000) / 10 : 0;

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500 capitalize">{category} Attendance Sheets</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
              {periodAtt.length}
            </div>
            <div className="text-[11px] font-bold text-emerald-700">{periodAttPct}% Present</div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500 capitalize">{category} Fee Collected</div>
            <div className="font-display text-2xl font-black text-emerald-700 tabular-nums mt-0.5">
              {raw.isSuperAdmin ? formatINR(periodFeeSum) : 'Restricted'}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              {raw.isSuperAdmin ? `${periodPayments.length} receipts` : 'Super Admin only'}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500">Portal Activity Events</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
              {periodLogs.length}
            </div>
            <div className="text-[11px] text-slate-500">Since {cutoffDate}</div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-500">Active Enrollment</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums mt-0.5">
              {kpis.activeStudents}
            </div>
            <div className="text-[11px] text-slate-500">Pass Rate: {kpis.overallPassPercentage}%</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b] capitalize">
              {category} Institutional Activity Trail (Since {cutoffDate})
            </h3>
          </div>
          {periodLogs.length === 0 ? (
            <EmptyTableBox message={`No portal activities recorded for this ${category} window yet.`} />
          ) : (
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {periodLogs.slice(0, 60).map((log) => (
                <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-extrabold text-[#0b245b]">{log.action}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-semibold text-slate-600">{log.details}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {log.actorName} · {String(log.createdAt || '')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 17. ANNUAL SCHOOL REPORT
  if (category === 'annual') {
    const session =
      filters.academicYear !== 'ALL' ? filters.academicYear : raw.settings.defaultSession || '2026-27';
    return (
      <div className="space-y-5">
        <div className="rounded-[24px] sibaq-hero-pattern text-white p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e5a91f] text-[#0b245b] text-[11px] font-extrabold">
              <Award className="w-3.5 h-3.5" />
              Official Annual Institutional Report
            </div>
            <h2 className="font-display text-2xl font-black text-white">
              {raw.settings.schoolName}
            </h2>
            <p className="text-xs text-[#fff1b8]">
              Academic Year {session} · {raw.settings.address} · Affiliation No. {raw.settings.affiliationNo}
            </p>
          </div>
          <button
            type="button"
            onClick={onExportAnnualPdf}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs sm:text-sm font-extrabold cursor-pointer shadow-sm"
          >
            <FileText className="w-4 h-4" />
            Download Complete Annual Report (A4 PDF)
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {[
            { label: 'Total Admissions', value: kpis.totalAdmissions },
            { label: 'Total Students', value: `${kpis.totalStudents} (${kpis.activeStudents} Active)` },
            { label: 'Teaching Staff', value: kpis.totalTeachers },
            { label: 'Total Classes', value: kpis.totalClasses },
            { label: 'Attendance Summary', value: `${kpis.attendancePercent}% Present` },
            { label: 'Exam Pass Rate', value: `${kpis.overallPassPercentage}% (${kpis.passedStudents}/${analytics.results.length})` },
            { label: 'School Avg Marks', value: `${kpis.averageResultPercentage}%` },
            {
              label: 'Fee Collection',
              value: raw.isSuperAdmin
                ? `${formatINR(kpis.totalFeeCollection)} / Due ${formatINR(kpis.pendingFees)}`
                : 'Super Admin Only',
            },
          ].map((item) => (
            <div key={item.label} className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold text-slate-500">{item.label}</div>
              <div className="text-sm sm:text-base font-black text-[#0b245b] tabular-nums mt-1">
                {item.value}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0b245b]">
              Annual Class-Wise Strength &amp; Academic Performance
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[680px]">
              <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-3">Class</th>
                  <th className="py-3 px-3 text-right">Students</th>
                  <th className="py-3 px-3 text-right">Attendance %</th>
                  <th className="py-3 px-3 text-right">Appeared</th>
                  <th className="py-3 px-3 text-right">Passed</th>
                  <th className="py-3 px-3 text-right">Pass %</th>
                  <th className="py-3 px-3 text-right">Avg %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {analytics.charts.classBreakdown.map((c) => (
                  <tr key={c.className} className="hover:bg-[#eef1f6]/50">
                    <td className="py-2.5 px-3 font-extrabold text-[#0b245b]">{c.className}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{c.totalStudents}</td>
                    <td className="py-2.5 px-3 text-right">{c.attendancePercent}%</td>
                    <td className="py-2.5 px-3 text-right">{c.appeared}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{c.passed}</td>
                    <td className="py-2.5 px-3 text-right font-black text-[#0b245b]">{c.passRate}%</td>
                    <td className="py-2.5 px-3 text-right font-bold">{c.avgPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // 18. COMPARISON & ANALYTICS
  if (category === 'comparison') {
    const classOptions = analytics.orderedClassNames;
    const sessionOptions = Array.from(
      new Set([
        raw.settings.defaultSession || '2026-27',
        ...raw.students.map((s) => s.session).filter(Boolean),
        ...raw.results.map((r) => r.session).filter(Boolean),
      ])
    );
    const monthOptions = Array.from(
      new Set([
        ...raw.attendance.map((a) => a.date.slice(0, 7)),
        ...analytics.allFilteredPayments.map((p) => p.date.slice(0, 7)),
        analytics.today.slice(0, 7),
      ])
    )
      .filter(Boolean)
      .sort()
      .reverse();

    const activeOptions =
      compareMode === 'classes'
        ? classOptions
        : compareMode === 'years'
          ? sessionOptions
          : monthOptions;

    const leftVal = compareLeft && activeOptions.includes(compareLeft) ? compareLeft : activeOptions[0] || '';
    const rightVal =
      compareRight && activeOptions.includes(compareRight)
        ? compareRight
        : activeOptions[1] || activeOptions[0] || '';

    const computeSlice = (val: string) => {
      if (!val) return { label: '—', students: 0, passRate: 0, avgPct: 0, attPct: 0, feeCollected: 0 };
      if (compareMode === 'classes') {
        const row = analytics.charts.classBreakdown.find((c) => c.className === val);
        return {
          label: val,
          students: row?.totalStudents ?? 0,
          passRate: row?.passRate ?? 0,
          avgPct: row?.avgPercent ?? 0,
          attPct: row?.attendancePercent ?? 0,
          feeCollected: raw.isSuperAdmin ? row?.feeCollected ?? 0 : 0,
        };
      }
      if (compareMode === 'years') {
        const st = raw.students.filter((s) => s.session === val);
        const rs = raw.results.filter((r) => r.session === val);
        const passed = rs.filter((r) => r.status === 'Pass').length;
        return {
          label: val,
          students: st.length,
          passRate: rs.length > 0 ? Math.round((passed / rs.length) * 100) : 0,
          avgPct:
            rs.length > 0
              ? Math.round((rs.reduce((s, r) => s + r.percentage, 0) / rs.length) * 10) / 10
              : 0,
          attPct: kpis.attendancePercent,
          feeCollected: raw.isSuperAdmin ? kpis.totalFeeCollection : 0,
        };
      }
      // Months
      const mAtt = raw.attendance.filter((a) => a.date.startsWith(val));
      const pCount = mAtt.reduce((s, a) => s + a.presentCount, 0);
      const tCount = mAtt.reduce((s, a) => s + a.totalCount, 0);
      const mFee = analytics.allFilteredPayments
        .filter((p) => p.date.startsWith(val))
        .reduce((s, p) => s + p.amount, 0);
      return {
        label: val,
        students: kpis.totalStudents,
        passRate: kpis.overallPassPercentage,
        avgPct: kpis.averageResultPercentage,
        attPct: tCount > 0 ? Math.round((pCount / tCount) * 100) : 0,
        feeCollected: raw.isSuperAdmin ? mFee : 0,
      };
    };

    const leftData = computeSlice(leftVal);
    const rightData = computeSlice(rightVal);

    const chartComparison = [
      { metric: 'Students', A: leftData.students, B: rightData.students },
      { metric: 'Pass %', A: leftData.passRate, B: rightData.passRate },
      { metric: 'Avg Marks %', A: leftData.avgPct, B: rightData.avgPct },
      { metric: 'Attendance %', A: leftData.attPct, B: rightData.attPct },
    ];

    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full bg-[#eef1f6] p-1">
              {(
                [
                  { id: 'classes', label: 'Compare Classes' },
                  { id: 'years', label: 'Compare Academic Years' },
                  { id: 'months', label: 'Compare Months' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setCompareMode(m.id);
                    setCompareLeft('');
                    setCompareRight('');
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer ${
                    compareMode === m.id ? 'bg-[#0b245b] text-white' : 'text-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={leftVal}
                onChange={(e) => setCompareLeft(e.target.value)}
                className="px-3.5 py-1.5 rounded-full border border-slate-200 text-xs font-extrabold text-[#0b245b]"
              >
                {activeOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <span className="text-xs font-black text-slate-400">VS</span>
              <select
                value={rightVal}
                onChange={(e) => setCompareRight(e.target.value)}
                className="px-3.5 py-1.5 rounded-full border border-slate-200 text-xs font-extrabold text-[#e5a91f] bg-[#0b245b]"
              >
                {activeOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="w-full h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartComparison} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#334155' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="A" name={leftData.label} fill="#0b245b" radius={[6, 6, 0, 0]} maxBarSize={42} />
                <Bar dataKey="B" name={rightData.label} fill="#e5a91f" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0b245b] text-white uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Metric</th>
                  <th className="py-2.5 px-3 text-right">{leftData.label}</th>
                  <th className="py-2.5 px-3 text-right">{rightData.label}</th>
                  <th className="py-2.5 px-3 text-right">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {[
                  { label: 'Total Students', a: leftData.students, b: rightData.students, suffix: '' },
                  { label: 'Pass Rate', a: leftData.passRate, b: rightData.passRate, suffix: '%' },
                  { label: 'Average Marks', a: leftData.avgPct, b: rightData.avgPct, suffix: '%' },
                  { label: 'Attendance Rate', a: leftData.attPct, b: rightData.attPct, suffix: '%' },
                  ...(raw.isSuperAdmin
                    ? [{ label: 'Fee Collected (₹)', a: leftData.feeCollected, b: rightData.feeCollected, suffix: '' }]
                    : []),
                ].map((row) => {
                  const diff = Math.round((row.a - row.b) * 10) / 10;
                  return (
                    <tr key={row.label}>
                      <td className="py-2.5 px-3 font-bold text-[#0b245b]">{row.label}</td>
                      <td className="py-2.5 px-3 text-right font-extrabold">
                        {row.label.includes('₹') ? formatINR(row.a) : `${row.a}${row.suffix}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold">
                        {row.label.includes('₹') ? formatINR(row.b) : `${row.b}${row.suffix}`}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-black ${
                          diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-700' : 'text-slate-500'
                        }`}
                      >
                        {diff > 0 ? `+${diff}${row.suffix}` : `${diff}${row.suffix}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

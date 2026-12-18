import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BedDouble,
  BookOpen,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  IndianRupee,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AnalyticsGranularity,
  ComputedSchoolAnalytics,
  formatINR,
} from './reportAnalyticsEngine';

interface ReportsDashboardChartsProps {
  analytics: ComputedSchoolAnalytics;
  isSuperAdmin: boolean;
  granularity: AnalyticsGranularity;
  onGranularityChange: (g: AnalyticsGranularity) => void;
}

const ChartEmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div className="h-[220px] flex items-center justify-center text-xs font-medium text-slate-400 bg-slate-50/70 rounded-xl border border-dashed border-slate-200 px-4 text-center">
    {text}
  </div>
);

export const ReportsDashboardCharts: React.FC<ReportsDashboardChartsProps> = ({
  analytics,
  isSuperAdmin,
  granularity,
  onGranularityChange,
}) => {
  const { kpis, charts, hostelSummary } = analytics;

  const attendanceDonutData = [
    { name: 'Present', value: kpis.presentStudents, color: '#10b981' },
    { name: 'Absent', value: kpis.absentStudents, color: '#ef4444' },
    { name: 'Late', value: kpis.lateStudents, color: '#f59e0b' },
  ];
  const hasAttData = kpis.totalMarkedStudents > 0;
  const hasPassFailData = kpis.passedStudents + kpis.failedStudents > 0;

  return (
    <div className="space-y-5">
      {/* Top 5 Signature Pastel Executive Cards (Matching Reference Screenshot) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-blue-50/90 border border-blue-200/70 p-4 flex items-center gap-3 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-blue-700 truncate">Total Students</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
              {kpis.totalStudents}
            </div>
            <div className="text-[10px] font-bold text-emerald-700 tabular-nums">
              {kpis.activeStudents} Active · {kpis.inactiveStudents} Inactive
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200/70 p-4 flex items-center gap-3 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-emerald-700 truncate">Total Teachers</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
              {kpis.totalTeachers}
            </div>
            <div className="text-[10px] font-bold text-emerald-700 tabular-nums">
              {analytics.teachers.filter((t) => t.status === 'Active').length} Active Staff
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-violet-50/90 border border-violet-200/70 p-4 flex items-center gap-3 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-violet-700 truncate">Total Classes</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
              {kpis.totalClasses}
            </div>
            <div className="text-[10px] font-bold text-violet-700 tabular-nums">
              {kpis.totalAdmissions} Admissions
            </div>
          </div>
        </div>

        {isSuperAdmin ? (
          <div className="rounded-2xl bg-amber-50/95 border border-amber-200/80 p-4 flex items-center gap-3 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-800 truncate">Total Fee Collection</div>
              <div className="font-display text-xl font-black text-[#0b245b] tabular-nums leading-tight truncate">
                {formatINR(kpis.totalFeeCollection)}
              </div>
              <div className="text-[10px] font-bold text-rose-700 tabular-nums truncate">
                Pending: {formatINR(kpis.pendingFees)}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-amber-50/95 border border-amber-200/80 p-4 flex items-center gap-3 shadow-2xs">
            <div className="w-11 h-11 rounded-xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-800 truncate">Pass Percentage</div>
              <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
                {kpis.overallPassPercentage}%
              </div>
              <div className="text-[10px] font-bold text-emerald-700 tabular-nums">
                {kpis.passedStudents} Pass · {kpis.failedStudents} Fail
              </div>
            </div>
          </div>
        )}

        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-teal-50/90 border border-teal-200/70 p-4 flex items-center gap-3 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-teal-700 truncate">Attendance Rate</div>
            <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums leading-tight">
              {kpis.attendancePercent}%
            </div>
            <div className="text-[10px] font-bold text-teal-800 tabular-nums">
              {kpis.presentStudents} P · {kpis.absentStudents} A
            </div>
          </div>
        </div>
      </div>

      {/* Complete 14-Metric Dynamic Statistics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2.5">
        {[
          { label: 'Active Students', value: kpis.activeStudents, tone: 'text-emerald-700' },
          { label: 'Inactive Students', value: kpis.inactiveStudents, tone: 'text-slate-600' },
          { label: 'Total Admissions', value: kpis.totalAdmissions, tone: 'text-[#0b245b]' },
          { label: 'Present Students', value: kpis.presentStudents, tone: 'text-emerald-700' },
          { label: 'Absent Students', value: kpis.absentStudents, tone: 'text-rose-700' },
          { label: 'Examinations', value: kpis.totalExaminations, tone: 'text-[#0b245b]' },
          { label: 'Passed / Failed', value: `${kpis.passedStudents} / ${kpis.failedStudents}`, tone: 'text-[#0b245b]' },
          { label: 'Overall Pass %', value: `${kpis.overallPassPercentage}%`, tone: 'text-emerald-700' },
          ...(isSuperAdmin
            ? [{ label: 'Pending Fees', value: formatINR(kpis.pendingFees), tone: 'text-rose-700' }]
            : []),
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white border border-slate-200/80 rounded-xl px-3 py-2.5 shadow-2xs"
          >
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 truncate">
              {stat.label}
            </div>
            <div className={`text-sm font-black tabular-nums mt-0.5 ${stat.tone}`}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Analytics Granularity Bar (Monthly / Quarterly / Yearly) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0b245b]">
          <TrendingUp className="w-4 h-4 text-[#e5a91f]" />
          Interactive Analytics &amp; Trends
        </div>
        <div className="inline-flex rounded-full bg-[#eef1f6] p-1">
          {(['monthly', 'quarterly', 'yearly'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onGranularityChange(mode)}
              className={`px-3.5 py-1 rounded-full text-xs font-extrabold capitalize transition-colors cursor-pointer ${
                granularity === mode
                  ? 'bg-[#0b245b] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-[#0b245b]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Charts Row 1: Enrollment Trend + Class-Wise Pass vs Fail */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-blue-600" />
              Student Enrollment Trends ({granularity})
            </h3>
            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
              {kpis.totalStudents} total
            </span>
          </div>
          {charts.enrollmentTrend.length === 0 ? (
            <ChartEmptyState text="No student enrollment records match the active filters." />
          ) : (
            <div className="w-full h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.enrollmentTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="enrollFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0b245b" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0b245b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="students" name="Students" stroke="#0b245b" strokeWidth={2.5} fill="url(#enrollFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-blue-600" />
              Class-Wise Examination Results (Pass vs Fail)
            </h3>
            <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
              {kpis.overallPassPercentage}% Pass
            </span>
          </div>
          {charts.classBreakdown.every((c) => c.appeared === 0) ? (
            <ChartEmptyState text="No examination result records available for the selected filters." />
          ) : (
            <div className="w-full h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.classBreakdown} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="className" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="passed" name="Pass" fill="#1d4ed8" radius={[5, 5, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="failed" name="Fail" fill="#ef4444" radius={[5, 5, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Primary Charts Row 2: Fee Collection BarChart (or Class Strength) + Attendance Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {isSuperAdmin ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-600" />
                Fee Collection Trend ({granularity})
              </h3>
              <span className="text-xs font-extrabold text-emerald-700 tabular-nums">
                {formatINR(kpis.totalFeeCollection)}
              </span>
            </div>
            {charts.feeCollectionTrend.length === 0 ? (
              <ChartEmptyState text="No fee payments recorded yet in the selected period." />
            ) : (
              <div className="w-full h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.feeCollectionTrend} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => formatINR(Number(val) || 0)} />
                    <Bar dataKey="collected" name="Collected (₹)" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#0b245b]" />
                Class-Wise Student Strength
              </h3>
            </div>
            <div className="w-full h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.classBreakdown} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="className" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="totalStudents" name="Students" fill="#0b245b" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Attendance Donut Card matching reference screenshot */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-emerald-600" />
              Student Attendance Summary
            </h3>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {kpis.totalMarkedStudents} marked
            </span>
          </div>
          {!hasAttData ? (
            <ChartEmptyState text="No student attendance sheets recorded yet for this filter range." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 h-[230px]">
              <div className="relative h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={attendanceDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {attendanceDonutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <div className="font-display text-2xl font-black text-[#0b245b] tabular-nums">
                    {kpis.attendancePercent}%
                  </div>
                  <div className="text-[11px] font-bold text-slate-500">Present</div>
                </div>
              </div>
              <div className="space-y-3 text-xs">
                {attendanceDonutData.map((item) => {
                  const pct =
                    kpis.totalMarkedStudents > 0
                      ? Math.round((item.value / kpis.totalMarkedStudents) * 100)
                      : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-bold text-slate-700">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="font-extrabold text-[#0b245b] tabular-nums">
                        {item.value} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 3: Class Strength + Attendance Trends */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0b245b]" />
              Class-Wise Student Strength
            </h3>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {charts.classBreakdown.length} classes
            </span>
          </div>
          {charts.classBreakdown.length === 0 ? (
            <ChartEmptyState text="No class strength records found." />
          ) : (
            <div className="w-full h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.classBreakdown} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="className" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="totalStudents" name="Students" fill="#0b245b" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-teal-600" />
              Student Attendance Trends ({granularity})
            </h3>
          </div>
          {charts.attendanceTrend.length === 0 ? (
            <ChartEmptyState text="No attendance trend entries recorded in the selected date range." />
          ) : (
            <div className="w-full h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={charts.attendanceTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: unknown) => `${val}%`} />
                  <Line type="monotone" dataKey="rate" name="Attendance %" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 4: Subject-Wise Performance + Pending Fee Analysis / Pass-Fail */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-600" />
              Subject-Wise Average Performance (%)
            </h3>
          </div>
          {charts.subjectPerformance.length === 0 ? (
            <ChartEmptyState text="No subject-level exam marks recorded yet." />
          ) : (
            <div className="w-full h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.subjectPerformance.slice(0, 10)} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: unknown) => `${val}%`} />
                  <Bar dataKey="avgPercent" name="Avg %" fill="#e5a91f" radius={[6, 6, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {isSuperAdmin ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-rose-600" />
                Pending Fee Analysis by Class
              </h3>
              <span className="text-xs font-extrabold text-rose-700 tabular-nums">
                Due: {formatINR(kpis.pendingFees)}
              </span>
            </div>
            {charts.classBreakdown.every((c) => c.feeExpected === 0 && c.feeCollected === 0) ? (
              <ChartEmptyState text="Configure Class Fees in the standalone Fee Dashboard > Fee Settings to view Collected vs Pending analysis." />
            ) : (
              <div className="w-full h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.classBreakdown} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="className" tick={{ fontSize: 10, fill: '#475569' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => formatINR(Number(val) || 0)} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="feeCollected" name="Collected (₹)" stackId="a" fill="#10b981" />
                    <Bar dataKey="feePending" name="Pending (₹)" stackId="a" fill="#f43f5e" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold text-[#0b245b]">Grade Distribution (A+ to D)</h3>
            </div>
            <div className="w-full h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.gradeDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="grade" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Students" fill="#0b245b" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Charts Row 5: Teacher Attendance + Pass vs Fail + Hostel Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2 mb-3">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            Teacher Attendance Statistics
          </h3>
          {analytics.teacherAttendance.length === 0 ? (
            <ChartEmptyState text="No teacher attendance records found yet." />
          ) : (
            <div className="w-full h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.teacherAttStats} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Entries" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {charts.teacherAttStats.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs">
          <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2 mb-3">
            <CheckCircle2 className="w-4 h-4 text-[#0b245b]" />
            Pass vs Fail Comparison
          </h3>
          {!hasPassFailData ? (
            <ChartEmptyState text="No examination results recorded yet." />
          ) : (
            <div className="w-full h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.passFailDonut}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={3}
                  >
                    {charts.passFailDonut.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2 mb-3">
              <BedDouble className="w-4 h-4 text-emerald-600" />
              Hostel Student Statistics
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#eef1f6] p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Wings Configured</div>
                <div className="text-lg font-black text-[#0b245b] tabular-nums mt-0.5">
                  {hostelSummary.blocks.length}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <div className="text-[10px] font-bold text-emerald-700 uppercase">Hostel Boarders</div>
                <div className="text-lg font-black text-emerald-800 tabular-nums mt-0.5">
                  {hostelSummary.hostelStudentsCount}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <div className="text-[10px] font-bold text-amber-800 uppercase">Monthly Fee</div>
                <div className="text-sm font-black text-[#0b245b] tabular-nums mt-0.5">
                  {formatINR(hostelSummary.monthlyHostelFee)}
                </div>
              </div>
              <div className="rounded-xl bg-blue-50 p-3">
                <div className="text-[10px] font-bold text-blue-700 uppercase">Collected</div>
                <div className="text-sm font-black text-blue-900 tabular-nums mt-0.5">
                  {formatINR(hostelSummary.hostelFeeCollected)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-slate-500">
            Warden: <span className="font-bold text-[#0b245b]">{hostelSummary.wardenName}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

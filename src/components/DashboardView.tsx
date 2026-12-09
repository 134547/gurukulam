import React, { useMemo } from 'react';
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
  BookOpen,
  Calendar,
  CheckCircle2,
  Database,
  GraduationCap,
  Percent,
  Plus,
  Trophy,
  Users,
} from 'lucide-react';
import {
  AttendanceRecord,
  AuthUser,
  ClassAdminAccount,
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  NavTab,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import { UsernameControlSection } from './UsernameControlSection';

interface DashboardViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  classes: SchoolClass[];
  classAdmins: ClassAdminAccount[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  seeding: boolean;
  onNavigate: (tab: NavTab) => void;
  onCreateResult: () => void;
  onSeedSampleData: () => void;
  onRefreshData: () => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  authUser,
  students,
  teachers,
  classes,
  classAdmins,
  results,
  attendance,
  exams,
  settings,
  seeding,
  onNavigate,
  onCreateResult,
  onSeedSampleData,
  onRefreshData,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const today = todayIsoDate();

  const totalClassesCount = classes.length > 0 ? classes.length : DEFAULT_CLASS_NAMES.length;
  const totalStudentsCount = Math.max(students.length, results.length);
  const passCount = results.filter((r) => r.status === 'Pass').length;
  const schoolAverage =
    results.length > 0
      ? Math.round((results.reduce((acc, r) => acc + r.percentage, 0) / results.length) * 10) / 10
      : 0;

  // Today's attendance summary
  const todayAttendance = useMemo(() => {
    const sheets = attendance.filter((a) => a.date === today);
    if (sheets.length === 0) return null;
    const present = sheets.reduce((s, a) => s + a.presentCount, 0);
    const absent = sheets.reduce((s, a) => s + a.absentCount, 0);
    const late = sheets.reduce((s, a) => s + a.lateCount, 0);
    const total = sheets.reduce((s, a) => s + a.totalCount, 0);
    return { present, absent, late, total, sheetCount: sheets.length };
  }, [attendance, today]);

  // Upcoming Exams
  const upcomingExams = useMemo(
    () => exams.filter((e) => e.status === 'Upcoming' || e.status === 'Ongoing').slice(0, 4),
    [exams]
  );

  // Ordered class list for chart & toppers
  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => c.name)
        : [
            'CLASS 1',
            'CLASS 2',
            'CLASS 3',
            'CLASS 4',
            'CLASS 5',
            'CLASS 6',
            'CLASS 7',
            'CLASS 8',
            'CLASS 9',
            'CLASS 10',
            'CLASS L.K.G',
            'CLASS U.K.G',
            'NURSERY',
          ];
    const set = new Set<string>(base);
    students.forEach((s) => set.add(s.className));
    results.forEach((r) => set.add(r.className));
    return Array.from(set);
  }, [classes, students, results]);

  // Students Per Class Bar Chart Data
  const chartData = useMemo(() => {
    return orderedClassNames.map((className) => {
      const stuInClass = students.filter(
        (s) => s.className.toLowerCase() === className.toLowerCase()
      ).length;
      const resInClass = results.filter(
        (r) => r.className.toLowerCase() === className.toLowerCase()
      ).length;
      return {
        name: className,
        students: Math.max(stuInClass, resInClass),
      };
    });
  }, [orderedClassNames, students, results]);

  // Class Toppers grouped by class
  const classToppers = useMemo(() => {
    return orderedClassNames.map((className) => {
      const classResults = results
        .filter((r) => r.className.toLowerCase() === className.toLowerCase())
        .sort((a, b) => b.percentage - a.percentage);
      const stuCount = Math.max(
        students.filter((s) => s.className.toLowerCase() === className.toLowerCase()).length,
        classResults.length
      );
      return {
        className,
        studentCount: stuCount,
        toppers: classResults.slice(0, 3),
      };
    });
  }, [orderedClassNames, students, results]);

  const isEmptySchool = students.length === 0 && results.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">Admin Overview</p>
        </div>
        <div className="flex items-center gap-2.5">
          {isEmptySchool && !settings.seeded && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-4 h-4 text-[#0e2a82]" />
              {seeding ? 'Loading Sample Data...' : 'Load Sample Data'}
            </button>
          )}
          <button
            type="button"
            onClick={onCreateResult}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create Result
          </button>
        </div>
      </div>

      {/* KPI Cards Grid (matching screenshot style, without excluded Parents card) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="bg-white border border-slate-200/80 rounded-xl p-5 flex items-center gap-4 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
              {totalStudentsCount}
            </div>
            <div className="text-xs font-medium text-slate-500 mt-0.5">Total Students</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('teachers')}
          className="bg-white border border-slate-200/80 rounded-xl p-5 flex items-center gap-4 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
              {teachers.length}
            </div>
            <div className="text-xs font-medium text-slate-500 mt-0.5">Total Teachers</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="bg-white border border-slate-200/80 rounded-xl p-5 flex items-center gap-4 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
              {totalClassesCount}
            </div>
            <div className="text-xs font-medium text-slate-500 mt-0.5">Total Classes</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('results')}
          className="bg-white border border-slate-200/80 rounded-xl p-5 flex items-center gap-4 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
              {passCount}
            </div>
            <div className="text-xs font-medium text-slate-500 mt-0.5">
              Pass (&ge;{settings.passPercentage}%)
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white border border-slate-200/80 rounded-xl p-5 flex items-center gap-4 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="w-12 h-12 rounded-xl bg-[#0e2a82] text-white flex items-center justify-center shrink-0">
            <Percent className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
              {schoolAverage}%
            </div>
            <div className="text-xs font-medium text-slate-500 mt-0.5">School Average</div>
          </div>
        </button>
      </div>

      {/* Super Admin Username Control Section (Dashboard Direct Access) */}
      {isSuperAdmin && (
        <UsernameControlSection
          authUser={authUser}
          classes={classes}
          classAdmins={classAdmins}
          onRefreshData={onRefreshData}
        />
      )}

      {/* Middle Row: Today's Attendance & Upcoming Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's Attendance */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0e2a82]" />
              <h2 className="text-sm font-bold text-slate-900">Today&apos;s Attendance</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-[#0e2a82] hover:underline cursor-pointer"
            >
              Open Register
            </button>
          </div>
          {todayAttendance ? (
            <div className="grid grid-cols-3 gap-3 py-1">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-100">
                <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
                  {todayAttendance.present}
                </div>
                <div className="text-xs text-emerald-800 font-medium">Present</div>
              </div>
              <div className="p-3 rounded-lg bg-red-50 border border-red-100">
                <div className="text-xl font-extrabold text-red-700 tabular-nums">
                  {todayAttendance.absent}
                </div>
                <div className="text-xs text-red-800 font-medium">Absent</div>
              </div>
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-100">
                <div className="text-xl font-extrabold text-amber-700 tabular-nums">
                  {todayAttendance.late}
                </div>
                <div className="text-xs text-amber-800 font-medium">Late</div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-sm text-slate-500">
              Aaj ki attendance abhi nahi lagi.
            </div>
          )}
        </div>

        {/* Upcoming Exams */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0e2a82]" />
              <h2 className="text-sm font-bold text-slate-900">Upcoming Exams</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="text-xs font-semibold text-[#0e2a82] hover:underline cursor-pointer"
            >
              Manage Exams
            </button>
          </div>
          {upcomingExams.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {upcomingExams.map((exam) => (
                <div key={exam.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-800">{exam.name}</div>
                    <div className="text-xs text-slate-500">
                      {exam.session} · {exam.classesScope}
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-slate-600 whitespace-nowrap">
                    {exam.examDate}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-sm text-slate-500">
              No upcoming examinations scheduled yet.
            </div>
          )}
        </div>
      </div>

      {/* Students Per Class Bar Chart */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-slate-900">Students Per Class</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {orderedClassNames.length} Classes
          </span>
        </div>
        <div className="w-full h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                }}
              />
              <Bar dataKey="students" name="Students" fill="#0e2a82" radius={[5, 5, 0, 0]} maxBarSize={52} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Class Toppers Grid */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Trophy className="w-4 h-4 text-[#0e2a82]" />
          <h2 className="text-base font-bold text-slate-900">Class Toppers</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {classToppers.slice(0, 9).map((group) => (
            <div
              key={group.className}
              className="bg-white border border-slate-200/80 rounded-xl p-4"
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
                <h3 className="text-sm font-extrabold text-slate-900">{group.className}</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {group.studentCount} {group.studentCount === 1 ? 'student' : 'students'}
                </span>
              </div>
              {group.toppers.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">Koi result record nahi hai.</p>
              ) : (
                <div className="space-y-2">
                  {group.toppers.map((topper, idx) => (
                    <div
                      key={topper.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center font-bold tabular-nums shrink-0 ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-800'
                              : idx === 1
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-orange-100 text-orange-800'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">
                          {topper.studentName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="font-bold text-[#0e2a82]">
                          {topper.percentage.toFixed(1)}%
                        </span>
                        <span className="font-bold text-emerald-700">{topper.grade}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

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
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Crown,
  Database,
  ExternalLink,
  FileText,
  GraduationCap,
  Lock,
  Percent,
  Plus,
  Search,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_GRADES,
  AttendanceRecord,
  AuthUser,
  ClassFeeConfig,
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  GradeValue,
  NavTab,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import {
  ErpBootstrapPayload,
  hasAnyPermission,
  hasUserPermission,
  isSuperDesignation,
} from '../types/erp';

const GRADE_COLUMN_META: Record<
  GradeValue,
  {
    range: string;
    headerBg: string;
    headerBorder: string;
    badgeBg: string;
    badgeText: string;
    accentText: string;
  }
> = {
  'A+': {
    range: '80% – 100%',
    headerBg: 'bg-emerald-50',
    headerBorder: 'border-emerald-200',
    badgeBg: 'bg-emerald-600 text-white',
    badgeText: 'text-emerald-800',
    accentText: 'text-emerald-700',
  },
  A: {
    range: '70% – 79%',
    headerBg: 'bg-teal-50',
    headerBorder: 'border-teal-200',
    badgeBg: 'bg-teal-600 text-white',
    badgeText: 'text-teal-800',
    accentText: 'text-teal-700',
  },
  'B+': {
    range: '60% – 69%',
    headerBg: 'bg-sky-50',
    headerBorder: 'border-sky-200',
    badgeBg: 'bg-sky-600 text-white',
    badgeText: 'text-sky-800',
    accentText: 'text-sky-700',
  },
  B: {
    range: '50% – 59%',
    headerBg: 'bg-amber-50',
    headerBorder: 'border-amber-200',
    badgeBg: 'bg-amber-600 text-white',
    badgeText: 'text-amber-800',
    accentText: 'text-amber-700',
  },
  C: {
    range: '40% – 49%',
    headerBg: 'bg-orange-50',
    headerBorder: 'border-orange-200',
    badgeBg: 'bg-orange-600 text-white',
    badgeText: 'text-orange-800',
    accentText: 'text-orange-700',
  },
  D: {
    range: 'Below 40%',
    headerBg: 'bg-rose-50',
    headerBorder: 'border-rose-200',
    badgeBg: 'bg-rose-600 text-white',
    badgeText: 'text-rose-800',
    accentText: 'text-rose-700',
  },
};

interface DashboardViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  classes: SchoolClass[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  classFees?: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  erp?: ErpBootstrapPayload;
  seeding: boolean;
  onNavigate: (tab: NavTab) => void;
  onCreateResult: () => void;
  onOpenResult?: (res: ResultCardRecord) => void;
  onSeedSampleData: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  authUser,
  students,
  teachers,
  classes,
  results,
  attendance,
  teacherAttendance,
  exams,
  settings,
  classFees = [],
  studentFees = [],
  erp,
  seeding,
  onNavigate,
  onCreateResult,
  onOpenResult,
  onSeedSampleData,
}) => {
  const today = todayIsoDate();
  const isSuperAdmin =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation);
  const canManageHostel = hasUserPermission(authUser, 'manage_hostel');
  const canManageFees = hasUserPermission(authUser, 'manage_fees');
  const canManageStaff = hasUserPermission(authUser, 'manage_staff');
  const canApprove = hasUserPermission(authUser, 'approve');
  const canMarkAttendance = hasUserPermission(authUser, 'mark_attendance');
  const canManageExams = hasUserPermission(authUser, 'manage_exams');
  const isHostelOnlyRole =
    !isSuperAdmin &&
    authUser.department === 'Hostel Management' &&
    !hasAnyPermission(authUser, ['manage_school', 'manage_students', 'manage_exams']);

  const [commandMode, setCommandMode] = useState<'combined' | 'school' | 'hostel'>(
    isHostelOnlyRole ? 'hostel' : 'combined'
  );
  const resultCreationEnabled = settings.resultCreationEnabled ?? true;
  const [gradeClassFilter, setGradeClassFilter] = useState<string>('ALL');
  const [gradeExamFilter, setGradeExamFilter] = useState<string>('ALL');
  const [gradeSearch, setGradeSearch] = useState('');
  const [expandedGrade, setExpandedGrade] = useState<GradeValue | null>(null);

  // Unified School & Hostel KPI calculations
  const erpMetrics = useMemo(() => {
    const hostel = erp?.hostel;
    const activeHostelers = (hostel?.allocations || []).filter((a) => a.status === 'Active');
    const activeRooms = (hostel?.rooms || []).filter((r) => r.status === 'Active');
    const totalBeds = activeRooms.reduce((sum, r) => sum + (r.totalBeds || 0), 0);
    const availableBeds = Math.max(0, totalBeds - activeHostelers.length);
    const hostelFeeCollected = (hostel?.fees || []).reduce((sum, f) => sum + (f.paidAmount || 0), 0);
    const hostelFeePending = activeHostelers.reduce((sum, alloc) => {
      const f = (hostel?.fees || []).find((x) => x.studentId === alloc.studentId);
      const due = f?.annualDue ?? alloc.monthlyHostelFee * 12;
      return sum + Math.max(0, due - (f?.discount ?? 0) - (f?.paidAmount ?? 0));
    }, 0);
    const hostelExpenses = (hostel?.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
    const hostelTodayAtt = (hostel?.attendance || []).find((a) => a.date === today);
    const hostelOpenComplaints = (hostel?.complaints || []).filter((c) => c.status !== 'Resolved').length;
    const hostelStaffCount = (erp?.staffAccounts || []).filter(
      (s) => s.active && (s.department !== 'School Management' || /warden|hostel/i.test(s.designation))
    ).length;

    const schoolFeeCollected = studentFees.reduce(
      (sum, rec) => sum + (rec.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0),
      0
    );
    const feeByClass = new Map<string, number>();
    classFees.forEach((cf) => feeByClass.set(cf.className.toLowerCase(), cf.totalFee || 0));
    const schoolFeePending = students.reduce((sum, stu) => {
      const rec = studentFees.find((f) => f.studentId === stu.id);
      const totalFee =
        rec?.customTotalFee != null
          ? rec.customTotalFee
          : feeByClass.get(stu.className.toLowerCase()) || 0;
      const paid = (rec?.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
      return sum + Math.max(0, totalFee - (rec?.discount || 0) - paid);
    }, 0);

    const pendingApprovals = (erp?.approvalRequests || []).filter(
      (r) => r.status === 'Pending' || r.status === 'Partially Approved'
    ).length;
    const pendingCorrections = (erp?.attendanceCorrections || []).filter(
      (c) => c.status === 'Pending'
    ).length;
    const activeStaffAccounts = (erp?.staffAccounts || []).filter((s) => s.active).length;

    return {
      activeHostelersCount: activeHostelers.length,
      totalRooms: hostel?.rooms.length || 0,
      totalBeds,
      availableBeds,
      hostelFeeCollected,
      hostelFeePending,
      hostelExpenses,
      hostelTodayAtt,
      hostelOpenComplaints,
      hostelStaffCount,
      hostelVisitorsCount: hostel?.visitors.length || 0,
      schoolFeeCollected,
      schoolFeePending,
      combinedRevenue: schoolFeeCollected + hostelFeeCollected,
      pendingApprovals,
      pendingCorrections,
      totalPendingGovernance: pendingApprovals + pendingCorrections,
      activeStaffAccounts,
      activeHomework: (erp?.homework || []).filter((h) => h.status === 'Active').length,
      timetableCount: (erp?.timetable || []).length,
    };
  }, [erp, studentFees, classFees, students, today]);

  const totalClassesCount = classes.length > 0 ? classes.length : DEFAULT_CLASS_NAMES.length;
  const totalStudentsCount = Math.max(students.length, results.length);
  const passCount = results.filter((r) => r.status === 'Pass').length;
  const schoolAverage =
    results.length > 0
      ? Math.round((results.reduce((acc, r) => acc + r.percentage, 0) / results.length) * 10) / 10
      : 0;

  // Today's student attendance summary
  const todayAttendance = useMemo(() => {
    const sheets = attendance.filter((a) => a.date === today);
    if (sheets.length === 0) return null;
    const present = sheets.reduce((s, a) => s + a.presentCount, 0);
    const absent = sheets.reduce((s, a) => s + a.absentCount, 0);
    const late = sheets.reduce((s, a) => s + a.lateCount, 0);
    const total = sheets.reduce((s, a) => s + a.totalCount, 0);
    return { present, absent, late, total, sheetCount: sheets.length };
  }, [attendance, today]);

  // Today's teacher attendance summary
  const todayTeacherAttendance = useMemo(() => {
    const records = teacherAttendance.filter((a) => a.date === today);
    if (records.length === 0) return null;
    const present = records.filter((r) => r.status === 'Present').length;
    const absent = records.filter((r) => r.status === 'Absent').length;
    const late = records.filter((r) => r.status === 'Late').length;
    return { present, absent, late, total: records.length };
  }, [teacherAttendance, today]);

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

  // Available exams for Grade section filter
  const availableExamNames = useMemo(() => {
    const set = new Set<string>();
    results.forEach((r) => {
      if (r.examName) set.add(r.examName);
    });
    return Array.from(set);
  }, [results]);

  // Grade columns data (A+, A, B+, B, C, D)
  const gradeBuckets = useMemo(() => {
    const q = gradeSearch.trim().toLowerCase();
    const filtered = results.filter((r) => {
      if (
        isSuperAdmin &&
        gradeClassFilter !== 'ALL' &&
        r.className.toLowerCase() !== gradeClassFilter.toLowerCase()
      ) {
        return false;
      }
      if (gradeExamFilter !== 'ALL' && r.examName !== gradeExamFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.studentName} ${r.rollNo} ${r.className} ${r.fatherName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const buckets: Record<GradeValue, ResultCardRecord[]> = {
      'A+': [],
      A: [],
      'B+': [],
      B: [],
      C: [],
      D: [],
    };

    for (const r of filtered) {
      if (r.grade in buckets) {
        buckets[r.grade].push(r);
      } else {
        buckets.D.push(r);
      }
    }

    for (const g of ALL_GRADES) {
      buckets[g].sort((a, b) => b.percentage - a.percentage);
    }

    return {
      buckets,
      totalMatched: filtered.length,
    };
  }, [results, isSuperAdmin, gradeClassFilter, gradeExamFilter, gradeSearch]);

  const isEmptySchool = students.length === 0 && results.length === 0;

  return (
    <div className="space-y-8">
      {/* Unified Director/Principal Command Center OR Role-Based Staff Dashboard */}
      {isSuperAdmin ? (
        <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
                {authUser.designation || 'Super Admin'} · Unified School &amp; Hostel Command Center
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
                Welcome, {authUser.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Single login access across School Management, Hostel Management, Staff Credentials, Finance, and Approvals.
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 self-start">
              {(
                [
                  { id: 'combined', label: 'Combined Overview' },
                  { id: 'school', label: 'School Dashboard' },
                  { id: 'hostel', label: 'Hostel Dashboard' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCommandMode(m.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    commandMode === m.id
                      ? 'bg-[#0b245b] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0f1b33]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {commandMode === 'combined' && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Students</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                  {totalStudentsCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Common DB</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Staff &amp; Teachers</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
                  {Math.max(teachers.length, erpMetrics.activeStaffAccounts)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {erpMetrics.activeStaffAccounts} login accounts
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('hostel')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Residents</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                  {erpMetrics.activeHostelersCount}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                  {erpMetrics.availableBeds} beds available
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="text-left p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 hover:border-emerald-400 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-emerald-800">Total Collection</div>
                <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">
                  ₹{Math.round(erpMetrics.combinedRevenue).toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-emerald-700 mt-0.5">School + Hostel</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('approvals')}
                className="text-left p-4 rounded-2xl bg-amber-50/80 border border-amber-200 hover:border-amber-400 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-amber-800">Pending Approvals</div>
                <div className="mt-1 font-display text-2xl font-black text-amber-900 tabular-nums">
                  {erpMetrics.totalPendingGovernance}
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5 tabular-nums">
                  {erpMetrics.pendingApprovals} workflow · {erpMetrics.pendingCorrections} att.
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('roles-permissions')}
                className="text-left p-4 rounded-2xl bg-[#0b245b] text-white hover:bg-[#081b45] transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-[#fff1b8]">Access Control</div>
                <div className="mt-1 font-display text-2xl font-black text-white tabular-nums">
                  {erp?.roles.length || 27}
                </div>
                <div className="text-[11px] text-blue-200 mt-0.5">Roles &amp; Permissions →</div>
              </button>
            </div>
          )}

          {commandMode === 'school' && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <button type="button" onClick={() => onNavigate('students')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">School Students</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{totalStudentsCount}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{totalClassesCount} classes</div>
              </button>
              <button type="button" onClick={() => onNavigate('teachers')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Teaching Staff</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{teachers.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{todayTeacherAttendance ? `${todayTeacherAttendance.present} present today` : 'Mark attendance'}</div>
              </button>
              <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees Collected</div>
                <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">₹{Math.round(erpMetrics.schoolFeeCollected).toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-emerald-700 mt-0.5">Pending ₹{Math.round(erpMetrics.schoolFeePending).toLocaleString('en-IN')}</div>
              </button>
              <button type="button" onClick={() => onNavigate('homework')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Homework &amp; Timetable</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{erpMetrics.activeHomework}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{erpMetrics.timetableCount} scheduled periods</div>
              </button>
              <button type="button" onClick={() => onNavigate('examinations')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Exams &amp; Results</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{results.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Avg {schoolAverage}% · {exams.length} exams</div>
              </button>
            </div>
          )}

          {commandMode === 'hostel' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Students</div>
                  <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{erpMetrics.activeHostelersCount}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Linked to master DB</div>
                </button>
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-emerald-800">Rooms &amp; Free Beds</div>
                  <div className="mt-1 font-display text-2xl font-black text-emerald-800 tabular-nums">{erpMetrics.availableBeds}</div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">of {erpMetrics.totalBeds} beds ({erpMetrics.totalRooms} rooms)</div>
                </button>
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fee Collection</div>
                  <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">₹{Math.round(erpMetrics.hostelFeeCollected).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Pending ₹{Math.round(erpMetrics.hostelFeePending).toLocaleString('en-IN')}</div>
                </button>
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Ops &amp; Expenses</div>
                  <div className="mt-1 font-display text-xl font-black text-[#0f1b33] tabular-nums">₹{Math.round(erpMetrics.hostelExpenses).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {erpMetrics.hostelStaffCount} wardens/staff · {erpMetrics.hostelVisitorsCount} visitors · {erpMetrics.hostelOpenComplaints} open issues
                  </div>
                </button>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('hostel')}
                  className="px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                >
                  Open Complete Hostel Management →
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* Role-Based Dashboard Workspace for Vice Principal, School Admin, Hostel Admin, Office Assistant, Accountant, Teachers, Hostel Warden, etc. */
        <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
                {authUser.designation || 'Staff Dashboard'} · {authUser.department || 'School Management'}
              </div>
              <h2 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
                Welcome, {authUser.classTeacherName || authUser.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {authUser.employeeId ? `Employee ID: ${authUser.employeeId} · ` : ''}
                {authUser.assignedClass && authUser.assignedClass !== 'ALL'
                  ? `Assigned Class: ${authUser.assignedClass}`
                  : 'Authorized multi-class workspace'}
                {authUser.assignedSubjects && authUser.assignedSubjects.length > 0
                  ? ` · Subjects: ${authUser.assignedSubjects.join(', ')}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canMarkAttendance && !isHostelOnlyRole && (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  Mark Student Attendance
                </button>
              )}
              {canManageHostel && (
                <button
                  type="button"
                  onClick={() => onNavigate('hostel')}
                  className="px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  Open Hostel Management
                </button>
              )}
              {canManageFees && (
                <button
                  type="button"
                  onClick={() => onNavigate('fees')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Fees &amp; Accounts
                </button>
              )}
              {canManageStaff && (
                <button
                  type="button"
                  onClick={() => onNavigate('staff')}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-[#0f1b33] text-xs font-bold cursor-pointer"
                >
                  Staff Accounts
                </button>
              )}
              {canApprove && (
                <button
                  type="button"
                  onClick={() => onNavigate('approvals')}
                  className="px-3.5 py-2 rounded-xl bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
                >
                  Approvals ({erpMetrics.totalPendingGovernance})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {canManageHostel && (
              <>
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-3.5 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Students</div>
                  <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{erpMetrics.activeHostelersCount}</div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">{erpMetrics.availableBeds} free beds</div>
                </button>
                <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-3.5 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fees</div>
                  <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">₹{Math.round(erpMetrics.hostelFeeCollected).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-amber-700 mt-0.5">Due ₹{Math.round(erpMetrics.hostelFeePending).toLocaleString('en-IN')}</div>
                </button>
              </>
            )}
            {canManageFees && (
              <>
                <button type="button" onClick={() => onNavigate('fees')} className="text-left p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees Collected</div>
                  <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">₹{Math.round(erpMetrics.schoolFeeCollected).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">Open fee ledger</div>
                </button>
                <button type="button" onClick={() => onNavigate('fees')} className="text-left p-3.5 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-amber-800">Pending School Fees</div>
                  <div className="mt-1 font-display text-xl font-black text-amber-900 tabular-nums">₹{Math.round(erpMetrics.schoolFeePending).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-amber-800 mt-0.5">Due balance</div>
                </button>
              </>
            )}
            {!isHostelOnlyRole && (
              <>
                <button type="button" onClick={() => onNavigate('homework')} className="text-left p-3.5 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Active Homework</div>
                  <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{erpMetrics.activeHomework}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Assign &amp; review</div>
                </button>
                <button type="button" onClick={() => onNavigate('timetable')} className="text-left p-3.5 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Timetable Slots</div>
                  <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{erpMetrics.timetableCount}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">View weekly periods</div>
                </button>
              </>
            )}
            {canManageExams && (
              <button type="button" onClick={() => onNavigate('results')} className="text-left p-3.5 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Saved Results</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{results.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Avg {schoolAverage}%</div>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Sibaq Concave-Tabbed Grey Overview Panel with Alternating Vermilion & Golden KPI Cards */}
      {!isHostelOnlyRole && (
      <section>
        <div className="flex justify-center">
          <div className="sibaq-sec-tab px-8 sm:px-12 pt-3 pb-2 font-display text-lg sm:text-xl font-black tracking-tight text-[#0f1b33]">
            {isSuperAdmin
              ? 'School Academic Overview'
              : authUser.assignedClass && authUser.assignedClass !== 'ALL'
                ? `${authUser.assignedClass} Overview`
                : `${authUser.designation || 'School'} Overview`}
          </div>
        </div>
        <div className="rounded-[28px] sm:rounded-[32px] bg-[#eef1f6] p-5 sm:p-7 space-y-5">
          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm font-semibold text-stone-600">
              {settings.shortName || 'SV Gurukulam'} · Session {settings.defaultSession || '2026-27'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isEmptySchool && !settings.seeded && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={onSeedSampleData}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-stone-100 text-[#0f1b33] border border-stone-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5 text-[#0b245b]" />
                  {seeding ? 'Loading Sample Data...' : 'Load Sample Data'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('result-view')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-stone-100 text-[#0f1b33] border border-stone-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-3.5 h-3.5 text-[#0b245b]" />
                Result View (Bulk A4 PDF)
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0f1b33] hover:bg-black text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Upload PDF
                </button>
              )}
              <button
                type="button"
                onClick={onCreateResult}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                  resultCreationEnabled
                    ? 'bg-[#0b245b] hover:bg-[#081b45] text-white'
                    : 'bg-red-100 hover:bg-red-200 text-red-800 border border-red-200'
                }`}
              >
                {resultCreationEnabled ? (
                  <Plus className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                {resultCreationEnabled ? 'Create Result' : 'Create Result OFF'}
              </button>
            </div>
          </div>

          {/* Alternating Sibaq Vermilion & Golden Editorial Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="sibaq-card-lift rounded-[24px] bg-[#0b245b] p-4 text-white flex flex-col items-center text-center cursor-pointer"
            >
              <div className="w-full h-14 rounded-2xl bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div className="mt-2.5 w-full py-1 rounded-md bg-white/25 font-display text-2xl font-black text-white tabular-nums leading-tight">
                {totalStudentsCount}
              </div>
              <div className="mt-2 text-xs font-extrabold text-white">Total Students</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('teachers')}
              className="sibaq-card-lift rounded-[24px] bg-[#e5a91f] p-4 text-[#0f1b33] flex flex-col items-center text-center cursor-pointer"
            >
              <div className="w-full h-14 rounded-2xl bg-[#0b245b] text-white flex items-center justify-center">
                <Users className="w-6 h-6" />
              </div>
              <div className="mt-2.5 w-full py-1 rounded-md bg-white/45 font-display text-2xl font-black text-[#0f1b33] tabular-nums leading-tight">
                {teachers.length}
              </div>
              <div className="mt-2 text-xs font-extrabold text-[#0f1b33]">Total Teachers</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="sibaq-card-lift rounded-[24px] bg-[#0b245b] p-4 text-white flex flex-col items-center text-center cursor-pointer"
            >
              <div className="w-full h-14 rounded-2xl bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="mt-2.5 w-full py-1 rounded-md bg-white/25 font-display text-2xl font-black text-white tabular-nums leading-tight">
                {totalClassesCount}
              </div>
              <div className="mt-2 text-xs font-extrabold text-white">Total Classes</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="sibaq-card-lift rounded-[24px] bg-[#e5a91f] p-4 text-[#0f1b33] flex flex-col items-center text-center cursor-pointer"
            >
              <div className="w-full h-14 rounded-2xl bg-[#5cbf7b] text-white flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="mt-2.5 w-full py-1 rounded-md bg-white/45 font-display text-2xl font-black text-[#0f1b33] tabular-nums leading-tight">
                {passCount}
              </div>
              <div className="mt-2 text-xs font-extrabold text-[#0f1b33]">
                Pass (&ge;{settings.passPercentage}%)
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="col-span-2 sm:col-span-1 sibaq-card-lift rounded-[24px] bg-[#0f1b33] p-4 text-white flex flex-col items-center text-center cursor-pointer"
            >
              <div className="w-full h-14 rounded-2xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center">
                <Percent className="w-6 h-6" />
              </div>
              <div className="mt-2.5 w-full py-1 rounded-md bg-white/15 font-display text-2xl font-black text-[#e5a91f] tabular-nums leading-tight">
                {schoolAverage}%
              </div>
              <div className="mt-2 text-xs font-extrabold text-white">School Average</div>
            </button>
          </div>

          {/* Super Admin Dedicated Upload Highlight inside Sibaq Panel */}
          {isSuperAdmin && (
            <div className="bg-white border border-stone-200/90 rounded-[22px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#0b245b] text-white flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-[#0f1b33] leading-tight">
                    Upload — Report Card PDF Auto-Import
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 mt-1">
                    Upload student Result PDFs to automatically fill Student details, subject-wise marks, physical &amp; discipline grades, save the Result Card, and keep all uploaded PDFs archived safely.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  Open Upload Section
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
      )}

      {/* Middle Row: Today's Attendance (Students & Teachers) & Upcoming Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's Attendance */}
        <div className="bg-white border border-stone-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0b245b]" />
              <h2 className="text-sm font-extrabold text-[#0f1b33]">
                Today&apos;s Attendance (Students &amp; Teachers)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
            >
              Open Register
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Students
              </div>
              {todayAttendance ? (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                    <div className="text-lg font-extrabold text-emerald-700 tabular-nums">
                      {todayAttendance.present}
                    </div>
                    <div className="text-[11px] text-emerald-800 font-medium">Present</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-100">
                    <div className="text-lg font-extrabold text-red-700 tabular-nums">
                      {todayAttendance.absent}
                    </div>
                    <div className="text-[11px] text-red-800 font-medium">Absent</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-100">
                    <div className="text-lg font-extrabold text-amber-700 tabular-nums">
                      {todayAttendance.late}
                    </div>
                    <div className="text-[11px] text-amber-800 font-medium">Late</div>
                  </div>
                </div>
              ) : (
                <div className="py-2.5 px-3 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500">
                  Aaj ki student attendance abhi nahi lagi.
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Teachers
              </div>
              {todayTeacherAttendance ? (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                    <div className="text-lg font-extrabold text-emerald-700 tabular-nums">
                      {todayTeacherAttendance.present}
                    </div>
                    <div className="text-[11px] text-emerald-800 font-medium">Present</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-100">
                    <div className="text-lg font-extrabold text-red-700 tabular-nums">
                      {todayTeacherAttendance.absent}
                    </div>
                    <div className="text-[11px] text-red-800 font-medium">Absent</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-100">
                    <div className="text-lg font-extrabold text-amber-700 tabular-nums">
                      {todayTeacherAttendance.late}
                    </div>
                    <div className="text-[11px] text-amber-800 font-medium">Late</div>
                  </div>
                </div>
              ) : (
                <div className="py-2.5 px-3 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500">
                  Aaj ki teacher attendance abhi nahi lagi.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Upcoming Exams */}
        <div className="bg-white border border-stone-200/90 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0b245b]" />
              <h2 className="text-sm font-extrabold text-[#0f1b33]">Upcoming Exams</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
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
      <div className="bg-white border border-stone-200/90 rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-black text-[#0f1b33]">Students Per Class</h2>
          <span className="text-xs font-bold text-stone-500 tabular-nums">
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
                cursor={{ fill: '#f6f5f2' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e7e5e4',
                  fontSize: '12px',
                  boxShadow: '0 6px 18px rgba(43,43,43,0.10)',
                }}
              />
              <Bar dataKey="students" name="Students" fill="#0b245b" radius={[6, 6, 0, 0]} maxBarSize={52} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Grade Section (A+ to D Columns) for Super Admin & Class Admin */}
      <div className="bg-white border border-stone-200/90 rounded-[24px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#0b245b]/12 text-[#0b245b] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-black text-[#0f1b33] leading-tight">Grade</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? `All students grouped by grade (A+ to D) · ${gradeBuckets.totalMatched} results`
                  : `${authUser.assignedClass} students grouped by grade (A+ to D) · ${gradeBuckets.totalMatched} results`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={gradeSearch}
                onChange={(e) => setGradeSearch(e.target.value)}
                placeholder="Search student or roll..."
                className="pl-8 pr-3 py-1.5 rounded-full border border-stone-200 text-xs text-stone-700 bg-white focus:outline-none focus:border-[#0b245b] w-44"
              />
            </div>

            {isSuperAdmin && (
              <select
                value={gradeClassFilter}
                onChange={(e) => setGradeClassFilter(e.target.value)}
                aria-label="Filter Grade by Class"
                className="px-3 py-1.5 rounded-full border border-stone-200 text-xs font-medium text-stone-700 bg-white focus:outline-none focus:border-[#0b245b]"
              >
                <option value="ALL">All Classes</option>
                {orderedClassNames.map((cn) => (
                  <option key={cn} value={cn}>
                    {cn}
                  </option>
                ))}
              </select>
            )}

            {availableExamNames.length > 1 && (
              <select
                value={gradeExamFilter}
                onChange={(e) => setGradeExamFilter(e.target.value)}
                aria-label="Filter Grade by Exam"
                className="px-3 py-1.5 rounded-full border border-stone-200 text-xs font-medium text-stone-700 bg-white focus:outline-none focus:border-[#0b245b]"
              >
                <option value="ALL">All Exams</option>
                {availableExamNames.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => onNavigate('grade')}
              className="px-3 py-1.5 rounded-full bg-[#0b245b]/10 hover:bg-[#0b245b]/18 text-[#0b245b] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Open Full Grade
            </button>
          </div>
        </div>

        {/* 6 Columns: A+, A, B+, B, C, D */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {ALL_GRADES.map((grade) => {
            const meta = GRADE_COLUMN_META[grade];
            const list = gradeBuckets.buckets[grade];
            const visibleList = list.slice(0, 8);
            const hiddenCount = Math.max(0, list.length - visibleList.length);

            return (
              <div
                key={grade}
                className="border border-slate-200/90 rounded-xl overflow-hidden flex flex-col bg-slate-50/40"
              >
                {/* Column Header */}
                <div
                  className={`px-3 py-2.5 border-b ${meta.headerBg} ${meta.headerBorder} flex items-center justify-between gap-2`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center min-w-[28px] px-1.5 py-0.5 rounded-md text-xs font-black ${meta.badgeBg}`}
                      >
                        {grade}
                      </span>
                      <span className={`text-[11px] font-bold ${meta.badgeText}`}>Grade</span>
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                      {meta.range}
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-slate-800 tabular-nums">
                    {list.length}
                  </span>
                </div>

                {/* Column Student List */}
                <div className="p-2 space-y-1.5 flex-1 max-h-[340px] overflow-y-auto">
                  {list.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No students in {grade}
                    </div>
                  ) : (
                    visibleList.map((row, idx) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => onOpenResult?.(row)}
                        title="Open Result Card"
                        className="w-full text-left bg-white border border-stone-200/80 hover:border-[#0b245b]/45 hover:bg-[#0b245b]/5 rounded-xl px-2.5 py-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-800 leading-snug line-clamp-1">
                            {idx + 1}. {row.studentName}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold tabular-nums shrink-0 ${meta.accentText}`}
                          >
                            {row.percentage.toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-500 tabular-nums">
                          <span className="truncate">
                            {row.className}
                            {row.rollNo ? ` · Roll ${row.rollNo}` : ''}
                          </span>
                          <span className="shrink-0">
                            {row.totalObtained}/{row.totalMax}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {hiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpandedGrade(grade)}
                    className="w-full py-2 px-3 border-t border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-bold text-[#0b245b] text-center cursor-pointer"
                  >
                    View all {list.length} ({hiddenCount} more)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Expanded Grade Modal */}
      {expandedGrade && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setExpandedGrade(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${GRADE_COLUMN_META[expandedGrade].headerBg} ${GRADE_COLUMN_META[expandedGrade].headerBorder}`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center justify-center min-w-[34px] px-2 py-1 rounded-lg text-sm font-black ${GRADE_COLUMN_META[expandedGrade].badgeBg}`}
                >
                  {expandedGrade}
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Grade {expandedGrade} Students ({gradeBuckets.buckets[expandedGrade].length})
                  </h3>
                  <p className="text-xs text-slate-600">
                    Range: {GRADE_COLUMN_META[expandedGrade].range}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpandedGrade(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white/70 hover:text-slate-900 cursor-pointer"
                aria-label="Close Grade List"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
              {gradeBuckets.buckets[expandedGrade].map((row, idx) => (
                <div
                  key={row.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {idx + 1}. {row.studentName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {row.className}
                      {row.section ? ` (${row.section})` : ''}
                      {row.rollNo ? ` · Roll ${row.rollNo}` : ''}
                      {row.examName ? ` · ${row.examName}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <div
                        className={`text-sm font-extrabold ${GRADE_COLUMN_META[expandedGrade].accentText}`}
                      >
                        {row.percentage.toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {row.totalObtained}/{row.totalMax}
                      </div>
                    </div>
                    {onOpenResult && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedGrade(null);
                          onOpenResult(row);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-stone-200 bg-white hover:bg-[#0b245b]/10 text-xs font-bold text-[#0b245b] cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Result
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Class Toppers Grid in Sibaq Concave-Tabbed Grey Panel (Super Admin Only) */}
      {isSuperAdmin && (
        <section>
          <div className="flex justify-center">
            <div className="sibaq-sec-tab px-8 sm:px-12 pt-3 pb-2 font-display text-lg sm:text-xl font-black tracking-tight text-[#0f1b33] inline-flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#0b245b]" />
              Class Rank Holders
            </div>
          </div>
          <div className="rounded-[28px] sm:rounded-[32px] bg-[#eef1f6] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-600">
                Top 3 merit rank holders per class · Super Admin view
              </span>
              <button
                type="button"
                onClick={() => onNavigate('rank-holders')}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5 text-[#e5a91f]" />
                Open Full Rank Holders
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {classToppers.slice(0, 9).map((group) => (
                <div
                  key={group.className}
                  className="sibaq-card-lift bg-white border border-stone-200/80 rounded-[22px] p-4"
                >
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-stone-100">
                    <h3 className="text-sm font-extrabold text-[#0f1b33]">{group.className}</h3>
                    <span className="text-xs font-semibold text-stone-500 tabular-nums">
                      {group.studentCount} {group.studentCount === 1 ? 'student' : 'students'}
                    </span>
                  </div>
                  {group.toppers.length === 0 ? (
                    <p className="text-xs text-stone-400 py-3">Koi result record nahi hai.</p>
                  ) : (
                    <div className="space-y-2">
                      {group.toppers.map((topper, idx) => (
                        <div
                          key={topper.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center font-bold tabular-nums shrink-0 ${
                                idx === 0
                                  ? 'bg-[#e5a91f] text-[#0f1b33]'
                                  : idx === 1
                                    ? 'bg-[#0b245b] text-white'
                                    : 'bg-[#0f1b33] text-[#e5a91f]'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-[#0f1b33] truncate">
                              {topper.studentName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="font-bold text-[#0b245b]">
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
        </section>
      )}
    </div>
  );
};

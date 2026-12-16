import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  BedDouble,
  BookMarked,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Crown,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Medal,
  NotebookPen,
  Settings,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Upload,
  UserCheck,
  UserCog,
  Users,
  Utensils,
} from 'lucide-react';
import {
  AttendanceRecord,
  AuthUser,
  ClassFeeConfig,
  ExaminationRecord,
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
  StaffAccountRecord,
} from '../types/erp';

export type DashboardRoleKind =
  | 'president'
  | 'vice_president'
  | 'director'
  | 'principal'
  | 'vice_principal'
  | 'school_admin'
  | 'hostel_admin'
  | 'hostel_warden'
  | 'accountant'
  | 'front_office'
  | 'class_teacher'
  | 'teacher'
  | 'general_staff';

export function resolveDashboardRoleKind(user: AuthUser): DashboardRoleKind {
  const norm = (user.designation || '').trim().toLowerCase();
  if (norm === 'president') return 'president';
  if (norm === 'vice president') return 'vice_president';
  if (norm === 'director') return 'director';
  if (norm === 'principal') return 'principal';
  if (norm === 'vice principal') return 'vice_principal';
  if (norm === 'school admin' || norm === 'head administrator') return 'school_admin';
  if (norm === 'hostel admin') return 'hostel_admin';
  if (norm.includes('warden') || norm === 'hostel staff') return 'hostel_warden';
  if (norm === 'accountant') return 'accountant';
  if (norm === 'office assistant' || norm === 'office manager' || norm === 'receptionist') {
    return 'front_office';
  }
  if (norm === 'class teacher' || user.role === 'class_admin') return 'class_teacher';
  if (norm.includes('teacher')) return 'teacher';
  if (user.role === 'super_admin' || user.isDirectorOrPrincipal) return 'principal';
  if (user.department === 'Hostel Management') return 'hostel_warden';
  return 'general_staff';
}

export function shouldHideSchoolAcademicSections(user: AuthUser): boolean {
  const kind = resolveDashboardRoleKind(user);
  // School Admin & Hostel Admin both get ALL Super Admin options & overview sections
  if (kind === 'hostel_admin' || kind === 'school_admin') {
    return false;
  }
  if (kind === 'hostel_warden') {
    return !isSuperDesignation(user.designation) && user.role !== 'super_admin';
  }
  if (kind === 'accountant') {
    return !hasAnyPermission(user, ['manage_exams', 'manage_school']);
  }
  return false;
}

interface RoleDashboardProps {
  authUser: AuthUser;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  classes: SchoolClass[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  erp?: ErpBootstrapPayload;
  onNavigate: (tab: NavTab) => void;
  onCreateResult: () => void;
}

function fmtInr(v: number): string {
  return `₹${Math.round(v || 0).toLocaleString('en-IN')}`;
}

const CORE_ADMIN_ROLES = [
  'President',
  'Vice President',
  'Director',
  'Principal',
  'Vice Principal',
  'School Admin',
  'Hostel Admin',
  'Hostel Warden',
  'Accountant',
  'Office Assistant',
];

interface SuperOptionItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
}

const ALL_SUPER_ADMIN_OPTIONS: SuperOptionItem[] = [
  { id: 'super-admin', label: 'Super Admin Control', icon: ShieldCheck, highlight: true },
  { id: 'staff', label: 'Staff & Role IDs', icon: UserCog, highlight: true },
  { id: 'roles-permissions', label: 'Roles & Permissions', icon: KeyRound, highlight: true },
  { id: 'hostel', label: 'Hostel Management', icon: BedDouble, highlight: true },
  { id: 'fees', label: 'Fees & Accounts', icon: IndianRupee, highlight: true },
  { id: 'approvals', label: 'Approvals', icon: ClipboardCheck, highlight: true },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'attendance', label: 'Student Attendance', icon: CalendarCheck },
  { id: 'staff-attendance', label: 'Staff Attendance', icon: UserCheck },
  { id: 'classes', label: 'Classes', icon: Building2 },
  { id: 'subjects', label: 'Subjects', icon: BookMarked },
  { id: 'timetable', label: 'Timetable', icon: CalendarClock },
  { id: 'homework', label: 'Homework', icon: NotebookPen },
  { id: 'syllabus', label: 'Syllabus', icon: BookOpen },
  { id: 'examinations', label: 'Examinations', icon: ClipboardList },
  { id: 'results', label: 'Results', icon: Trophy },
  { id: 'result-view', label: 'Result View', icon: FileSpreadsheet },
  { id: 'grade', label: 'Grade', icon: Award },
  { id: 'rank-holders', label: 'Rank Holders', icon: Crown },
  { id: 'certificates', label: 'Certificates', icon: Medal },
  { id: 'upload', label: 'Upload PDF', icon: Upload },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SuperAdminOptionsGrid: React.FC<{
  title: string;
  pendingApprovalsCount: number;
  onNavigate: (tab: NavTab) => void;
}> = ({ title, pendingApprovalsCount, onNavigate }) => (
  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0f1b33]">
        <ShieldCheck className="w-4 h-4 text-[#0b245b]" />
        {title}
      </div>
      <span className="text-[11px] font-semibold text-slate-500">
        All {ALL_SUPER_ADMIN_OPTIONS.length} Super Admin modules unlocked
      </span>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
      {ALL_SUPER_ADMIN_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onNavigate(opt.id)}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs font-bold transition-colors cursor-pointer ${
              opt.highlight
                ? 'bg-white border-[#0b245b]/20 text-[#0b245b] hover:bg-[#0b245b] hover:text-white'
                : 'bg-white border-slate-200/90 text-[#0f1b33] hover:border-[#0b245b]/50 hover:bg-[#0b245b]/5'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon className="w-3.5 h-3.5 shrink-0 text-[#e5a91f]" />
              <span className="truncate">{opt.label}</span>
            </span>
            {opt.id === 'approvals' && pendingApprovalsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#e5a91f] text-[#0b245b] text-[10px] font-black tabular-nums shrink-0">
                {pendingApprovalsCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  </div>
);

const LeadershipStatusStrip: React.FC<{
  activeStaffAccounts: StaffAccountRecord[];
  onNavigate: (tab: NavTab) => void;
}> = ({ activeStaffAccounts, onNavigate }) => (
  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
      <div className="text-xs font-extrabold text-[#0f1b33]">
        Department &amp; Leadership Login Status
      </div>
      <button
        type="button"
        onClick={() => onNavigate('staff')}
        className="text-[11px] font-bold text-[#0b245b] hover:underline cursor-pointer"
      >
        Setup / Reset Role Passwords →
      </button>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {CORE_ADMIN_ROLES.map((roleName) => {
        const found = activeStaffAccounts.find(
          (s) => s.designation.toLowerCase() === roleName.toLowerCase()
        );
        return (
          <button
            key={roleName}
            type="button"
            onClick={() => onNavigate('staff')}
            className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
              found
                ? 'bg-white border-emerald-200 hover:border-emerald-400'
                : 'bg-white/70 border-slate-200 hover:border-[#0b245b]/40'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-bold text-[#0f1b33] truncate">{roleName}</span>
              <span
                className={`text-[10px] font-bold ${
                  found ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {found ? 'Active' : 'Setup'}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
              {found ? `@${found.username}` : 'Click to create ID'}
            </div>
          </button>
        );
      })}
    </div>
  </div>
);

export const RoleDashboardHeader: React.FC<RoleDashboardProps> = ({
  authUser,
  students,
  teachers,
  classes,
  results,
  attendance,
  teacherAttendance,
  exams,
  settings,
  classFees,
  studentFees,
  erp,
  onNavigate,
  onCreateResult,
}) => {
  const today = todayIsoDate();
  const roleKind = resolveDashboardRoleKind(authUser);
  const isSuper =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation);

  const [commandMode, setCommandMode] = useState<'combined' | 'school' | 'hostel'>('combined');

  const metrics = useMemo(() => {
    const hostel = erp?.hostel;
    const rooms = hostel?.rooms || [];
    const activeRooms = rooms.filter((r) => r.status === 'Active');
    const allocations = hostel?.allocations || [];
    const activeHostelers = allocations.filter((a) => a.status === 'Active');
    const totalBeds = activeRooms.reduce((sum, r) => sum + (Number(r.totalBeds) || 0), 0);
    const availableBeds = Math.max(0, totalBeds - activeHostelers.length);
    const hasEngineInsts = Array.isArray(hostel?.installments) && hostel!.installments!.length > 0;
    const hostelFeeCollected = hasEngineInsts
      ? Math.round(hostel!.installments!.reduce((sum, i) => sum + (i.paidAmount || 0), 0))
      : (hostel?.fees || []).reduce((sum, f) => sum + (f.paidAmount || 0), 0);
    const hostelFeePending = hasEngineInsts
      ? Math.round(hostel!.installments!.reduce((sum, i) => sum + (i.pendingAmount || 0), 0))
      : activeHostelers.reduce((sum, alloc) => {
          const f = (hostel?.fees || []).find((x) => x.studentId === alloc.studentId);
          const due = f?.annualDue ?? alloc.monthlyHostelFee * 12;
          return sum + Math.max(0, due - (f?.discount ?? 0) - (f?.paidAmount ?? 0));
        }, 0);
    const hostelExpenses = (hostel?.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
    const hostelTodayAtt = (hostel?.attendance || []).find((a) => a.date === today) || null;
    const hostelOpenComplaints = (hostel?.complaints || []).filter((c) => c.status !== 'Resolved');
    const hostelActiveLeaves = (hostel?.leaves || []).filter(
      (l) => l.status === 'Approved' || l.status === 'Pending'
    );
    const hostelRecentVisitors = (hostel?.visitors || []).slice(0, 5);
    const hostelRecentMeals = (hostel?.meals || []).slice(0, 4);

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

    const todayStuSheets = attendance.filter((a) => a.date === today);
    const todayStuPresent = todayStuSheets.reduce((s, a) => s + a.presentCount, 0);
    const todayStuTotal = todayStuSheets.reduce((s, a) => s + a.totalCount, 0);

    const todayStaffRecs = teacherAttendance.filter((a) => a.date === today);
    const todayStaffPresent = todayStaffRecs.filter((r) => r.status === 'Present').length;

    const pendingApprovals = (erp?.approvalRequests || []).filter(
      (r) => r.status === 'Pending' || r.status === 'Partially Approved'
    );
    const pendingCorrections = (erp?.attendanceCorrections || []).filter(
      (c) => c.status === 'Pending'
    );

    const activeStaffAccounts = (erp?.staffAccounts || []).filter((s) => s.active);
    const hostelStaffCount = activeStaffAccounts.filter(
      (s) => s.department !== 'School Management' || /warden|hostel/i.test(s.designation)
    ).length;

    const activeHomework = (erp?.homework || []).filter((h) => h.status === 'Active');
    const timetableSlots = erp?.timetable || [];

    const totalStudentsCount = Math.max(students.length, results.length);
    const passCount = results.filter((r) => r.status === 'Pass').length;
    const avgPct =
      results.length > 0
        ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / results.length) * 10) / 10
        : 0;

    return {
      rooms,
      activeRooms,
      activeHostelers,
      totalBeds,
      availableBeds,
      hostelFeeCollected,
      hostelFeePending,
      hostelExpenses,
      hostelTodayAtt,
      hostelOpenComplaints,
      hostelActiveLeaves,
      hostelRecentVisitors,
      hostelRecentMeals,
      schoolFeeCollected,
      schoolFeePending,
      combinedRevenue: schoolFeeCollected + hostelFeeCollected,
      netSurplus: schoolFeeCollected + hostelFeeCollected - hostelExpenses,
      todayStuPresent,
      todayStuTotal,
      todayStaffPresent,
      todayStaffTotal: todayStaffRecs.length,
      pendingApprovals,
      pendingCorrections,
      totalPendingGovernance: pendingApprovals.length + pendingCorrections.length,
      activeStaffAccounts,
      hostelStaffCount,
      activeHomework,
      timetableSlots,
      totalStudentsCount,
      passCount,
      avgPct,
    };
  }, [erp, studentFees, classFees, students, results, attendance, teacherAttendance, today]);

  const hostelOperationalCards = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Room Occupancy */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#0f1b33] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#0b245b]" />
            Room Occupancy
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('hostel')}
            className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
          >
            Manage Rooms
          </button>
        </div>
        {metrics.rooms.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No hostel rooms added yet. Open Hostel Management to configure rooms &amp; beds.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
            {metrics.rooms.slice(0, 8).map((room) => {
              const occ = metrics.activeHostelers.filter((a) => a.roomId === room.id).length;
              const pct = room.totalBeds > 0 ? Math.min(100, Math.round((occ / room.totalBeds) * 100)) : 0;
              return (
                <div key={room.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0f1b33]">
                      Room {room.roomNo} · {room.wingBlock}
                    </span>
                    <span className="tabular-nums text-slate-600 font-semibold">
                      {occ}/{room.totalBeds} beds
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-[#0b245b] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Open Complaints & Active Leaves */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#0f1b33] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Complaints &amp; Student Leaves
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('hostel')}
            className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
          >
            View All
          </button>
        </div>
        {metrics.hostelOpenComplaints.length === 0 && metrics.hostelActiveLeaves.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No open complaints or pending hostel leaves right now.
          </p>
        ) : (
          <div className="space-y-2 max-h-[260px] overflow-y-auto text-xs">
            {metrics.hostelOpenComplaints.slice(0, 4).map((c) => (
              <div key={c.id} className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                <div className="font-bold text-[#0f1b33]">
                  {c.category} · Room {c.roomNo}
                </div>
                <div className="text-[11px] text-slate-600 line-clamp-1">{c.description}</div>
              </div>
            ))}
            {metrics.hostelActiveLeaves.slice(0, 3).map((lv) => (
              <div key={lv.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="font-bold text-[#0b245b]">
                  Leave: {lv.studentName} (Room {lv.roomNo})
                </div>
                <div className="text-[11px] text-slate-600">
                  {lv.fromDate} → {lv.toDate} · {lv.reason}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Mess & Visitor Logs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#0f1b33] flex items-center gap-2">
            <Utensils className="w-4 h-4 text-[#0b245b]" />
            Recent Mess &amp; Visitors
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('hostel')}
            className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
          >
            Log Entry
          </button>
        </div>
        {metrics.hostelRecentMeals.length === 0 && metrics.hostelRecentVisitors.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No recent mess or visitor logs recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-[260px] overflow-y-auto text-xs">
            {metrics.hostelRecentMeals.slice(0, 3).map((m) => (
              <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="font-bold text-[#0f1b33]">
                  {m.mealType} · {m.date}
                </div>
                <div className="text-[11px] text-slate-600 line-clamp-1">{m.menu}</div>
              </div>
            ))}
            {metrics.hostelRecentVisitors.slice(0, 3).map((v) => (
              <div key={v.id} className="p-2.5 rounded-xl bg-blue-50/50 border border-blue-100">
                <div className="font-bold text-[#0b245b]">
                  {v.visitorName} ({v.relation}) → {v.studentName}
                </div>
                <div className="text-[11px] text-slate-600">
                  {v.visitDate} · {v.inTime}–{v.outTime}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  // =========================================================================
  // 1. HOSTEL ADMIN — DEDICATED HOSTEL DASHBOARD + ALL SUPER ADMIN OPTIONS
  // =========================================================================
  if (roleKind === 'hostel_admin') {
    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
                <BedDouble className="w-4 h-4 text-[#e5a91f]" />
                Hostel Admin Dashboard · Full Super Admin Access
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
                Welcome, {authUser.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {authUser.employeeId ? `${authUser.employeeId} · ` : ''}
                Complete Hostel Management + all Super Admin modules, staff IDs, roles, fees, exams, reports &amp; settings.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('hostel')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                <BedDouble className="w-3.5 h-3.5 text-[#e5a91f]" />
                Hostel Operations
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Role IDs &amp; Passwords
              </button>
              <button
                type="button"
                onClick={() => onNavigate('super-admin')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0b245b]" />
                Super Admin Control
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#0b245b]" />
                Settings
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-[#0b245b] text-white cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-[#fff1b8]">Hostel Students</div>
              <div className="mt-1 font-display text-2xl font-black tabular-nums">{metrics.activeHostelers.length}</div>
              <div className="text-[11px] text-blue-200 mt-0.5">Active residents</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-emerald-800">Available Beds</div>
              <div className="mt-1 font-display text-2xl font-black text-emerald-800 tabular-nums">{metrics.availableBeds}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">of {metrics.totalBeds} ({metrics.rooms.length} rooms)</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-slate-500">Today Roll Call</div>
              <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
                {metrics.hostelTodayAtt ? `${metrics.hostelTodayAtt.presentCount}/${metrics.hostelTodayAtt.totalCount}` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {metrics.hostelTodayAtt ? `${metrics.hostelTodayAtt.absentCount} absent · ${metrics.hostelTodayAtt.leaveCount} leave` : 'Take attendance'}
              </div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fees</div>
              <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">{fmtInr(metrics.hostelFeeCollected)}</div>
              <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Due {fmtInr(metrics.hostelFeePending)}</div>
            </button>
            <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-emerald-800">Total Revenue</div>
              <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.combinedRevenue)}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">School + Hostel</div>
            </button>
            <button type="button" onClick={() => onNavigate('approvals')} className="text-left p-4 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-amber-800">Approvals &amp; Issues</div>
              <div className="mt-1 font-display text-2xl font-black text-amber-900 tabular-nums">
                {metrics.totalPendingGovernance + metrics.hostelOpenComplaints.length}
              </div>
              <div className="text-[11px] text-amber-800 mt-0.5">
                {metrics.totalPendingGovernance} approvals · {metrics.hostelOpenComplaints.length} hostel
              </div>
            </button>
          </div>

          <SuperAdminOptionsGrid
            title="Hostel Admin — All Super Admin Options"
            pendingApprovalsCount={metrics.totalPendingGovernance}
            onNavigate={onNavigate}
          />

          <LeadershipStatusStrip
            activeStaffAccounts={metrics.activeStaffAccounts}
            onNavigate={onNavigate}
          />
        </section>

        {hostelOperationalCards}
      </div>
    );
  }

  // =========================================================================
  // 2. SCHOOL ADMIN — DEDICATED SCHOOL DASHBOARD + ALL SUPER ADMIN OPTIONS
  // =========================================================================
  if (roleKind === 'school_admin') {
    return (
      <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
              <Building2 className="w-4 h-4 text-[#e5a91f]" />
              School Admin Dashboard · Full Super Admin Access
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
              Welcome, {authUser.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {authUser.employeeId ? `${authUser.employeeId} · ` : ''}
              Complete School Management + all Super Admin modules, staff IDs, roles, fees, hostel, approvals &amp; settings.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Role IDs &amp; Passwords
            </button>
            <button
              type="button"
              onClick={() => onNavigate('super-admin')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#e5a91f]" />
              Super Admin Control
            </button>
            <button
              type="button"
              onClick={() => onNavigate('hostel')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
            >
              <BedDouble className="w-3.5 h-3.5 text-[#0b245b]" />
              Hostel
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[#0b245b]" />
              Settings
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <button type="button" onClick={() => onNavigate('students')} className="text-left p-4 rounded-2xl bg-[#0b245b] text-white cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-[#fff1b8]">School Students</div>
            <div className="mt-1 font-display text-2xl font-black tabular-nums">{metrics.totalStudentsCount}</div>
            <div className="text-[11px] text-blue-200 mt-0.5">{classes.length || 13} classes</div>
          </button>
          <button type="button" onClick={() => onNavigate('teachers')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Teaching Staff</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{teachers.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{metrics.todayStaffTotal > 0 ? `${metrics.todayStaffPresent} present today` : 'Staff attendance'}</div>
          </button>
          <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees</div>
            <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.schoolFeeCollected)}</div>
            <div className="text-[11px] text-emerald-700 mt-0.5">Pending {fmtInr(metrics.schoolFeePending)}</div>
          </button>
          <button type="button" onClick={() => onNavigate('attendance')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Today Attendance</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
              {metrics.todayStuTotal > 0 ? `${metrics.todayStuPresent}/${metrics.todayStuTotal}` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Student sheets</div>
          </button>
          <button type="button" onClick={() => onNavigate('examinations')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Exams &amp; Results</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{results.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Avg {metrics.avgPct}% · {exams.length} exams</div>
          </button>
          <button type="button" onClick={() => onNavigate('approvals')} className="text-left p-4 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-amber-800">Pending Approvals</div>
            <div className="mt-1 font-display text-2xl font-black text-amber-900 tabular-nums">{metrics.totalPendingGovernance}</div>
            <div className="text-[11px] text-amber-800 mt-0.5">{metrics.pendingApprovals.length} req · {metrics.pendingCorrections.length} att.</div>
          </button>
        </div>

        <SuperAdminOptionsGrid
          title="School Admin — All Super Admin Options"
          pendingApprovalsCount={metrics.totalPendingGovernance}
          onNavigate={onNavigate}
        />

        <LeadershipStatusStrip
          activeStaffAccounts={metrics.activeStaffAccounts}
          onNavigate={onNavigate}
        />
      </section>
    );
  }

  // =========================================================================
  // 3. PRESIDENT / DIRECTOR / PRINCIPAL — UNIFIED EXECUTIVE COMMAND CENTER
  // =========================================================================
  if (isSuper || roleKind === 'president' || roleKind === 'director' || roleKind === 'principal') {
    const titleLabel =
      roleKind === 'president'
        ? 'President Executive Dashboard'
        : roleKind === 'director'
          ? 'Director Command Dashboard'
          : 'Principal Academic & Campus Dashboard';

    return (
      <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
              <Crown className="w-3.5 h-3.5 text-[#e5a91f]" />
              {authUser.designation || 'Super Admin'} · {titleLabel}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
              Welcome, {authUser.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unified School &amp; Hostel access · Session {settings.defaultSession || '2026-27'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
              {(
                [
                  { id: 'combined', label: 'Combined' },
                  { id: 'school', label: 'School Dashboard' },
                  { id: 'hostel', label: 'Hostel Dashboard' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCommandMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    commandMode === m.id
                      ? 'bg-[#0b245b] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0f1b33]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Manage Role IDs &amp; Passwords
            </button>
          </div>
        </div>

        {commandMode === 'combined' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Students</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                  {metrics.totalStudentsCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Common DB</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Staff Accounts</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
                  {metrics.activeStaffAccounts.length}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {teachers.length} teachers registered
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('hostel')}
                className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-[#0b245b]/40 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Residents</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                  {metrics.activeHostelers.length}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                  {metrics.availableBeds} beds available
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="text-left p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 hover:border-emerald-400 transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-emerald-800">Total Revenue</div>
                <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">
                  {fmtInr(metrics.combinedRevenue)}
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
                  {metrics.totalPendingGovernance}
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5 tabular-nums">
                  {metrics.pendingApprovals.length} workflow · {metrics.pendingCorrections.length} att.
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('roles-permissions')}
                className="text-left p-4 rounded-2xl bg-[#0b245b] text-white hover:bg-[#081b45] transition-colors cursor-pointer"
              >
                <div className="text-[11px] font-bold uppercase text-[#fff1b8]">Role Access</div>
                <div className="mt-1 font-display text-2xl font-black text-white tabular-nums">
                  {erp?.roles.length || 29}
                </div>
                <div className="text-[11px] text-blue-200 mt-0.5">Roles &amp; Permissions →</div>
              </button>
            </div>

            <LeadershipStatusStrip
              activeStaffAccounts={metrics.activeStaffAccounts}
              onNavigate={onNavigate}
            />
          </div>
        )}

        {commandMode === 'school' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <button type="button" onClick={() => onNavigate('students')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">School Students</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.totalStudentsCount}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{classes.length || 13} classes</div>
              </button>
              <button type="button" onClick={() => onNavigate('teachers')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Teaching Staff</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{teachers.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{metrics.todayStaffTotal > 0 ? `${metrics.todayStaffPresent} present today` : 'Mark attendance'}</div>
              </button>
              <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees</div>
                <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.schoolFeeCollected)}</div>
                <div className="text-[11px] text-emerald-700 mt-0.5">Pending {fmtInr(metrics.schoolFeePending)}</div>
              </button>
              <button type="button" onClick={() => onNavigate('homework')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Homework &amp; Timetable</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.activeHomework.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{metrics.timetableSlots.length} periods scheduled</div>
              </button>
              <button type="button" onClick={() => onNavigate('examinations')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Exams &amp; Results</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{results.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Avg {metrics.avgPct}% · {exams.length} exams</div>
              </button>
            </div>

            <SuperAdminOptionsGrid
              title="School Dashboard — All Super Admin Options"
              pendingApprovalsCount={metrics.totalPendingGovernance}
              onNavigate={onNavigate}
            />
          </div>
        )}

        {commandMode === 'hostel' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Students</div>
                <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.activeHostelers.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Common DB linked</div>
              </button>
              <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-emerald-800">Available Beds</div>
                <div className="mt-1 font-display text-2xl font-black text-emerald-800 tabular-nums">{metrics.availableBeds}</div>
                <div className="text-[11px] text-emerald-700 mt-0.5">of {metrics.totalBeds} beds ({metrics.rooms.length} rooms)</div>
              </button>
              <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fees</div>
                <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">{fmtInr(metrics.hostelFeeCollected)}</div>
                <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Pending {fmtInr(metrics.hostelFeePending)}</div>
              </button>
              <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div className="text-[11px] font-bold uppercase text-slate-500">Expenses &amp; Issues</div>
                <div className="mt-1 font-display text-xl font-black text-[#0f1b33] tabular-nums">{fmtInr(metrics.hostelExpenses)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{metrics.hostelStaffCount} staff · {metrics.hostelOpenComplaints.length} open issues</div>
              </button>
            </div>

            {hostelOperationalCards}

            <SuperAdminOptionsGrid
              title="Hostel Dashboard — All Super Admin Options"
              pendingApprovalsCount={metrics.totalPendingGovernance}
              onNavigate={onNavigate}
            />
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // 4. HOSTEL WARDEN / ASSISTANT WARDEN — FOCUSED HOSTEL OPERATIONS DASHBOARD
  // =========================================================================
  if (roleKind === 'hostel_warden') {
    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
                <BedDouble className="w-4 h-4 text-[#e5a91f]" />
                {authUser.designation || 'Hostel Warden'} Dashboard · Hostel Department
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
                Welcome, {authUser.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {authUser.employeeId ? `${authUser.employeeId} · ` : ''}
                Dedicated residential hostel operations — rooms, beds, roll call, mess, visitors, leave, complaints &amp; hostel fees.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('hostel')}
                className="px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                Open Hostel Operations
              </button>
              {hasUserPermission(authUser, 'manage_reports') && (
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
                >
                  Hostel Reports
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-[#0b245b] text-white cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-[#fff1b8]">Hostel Students</div>
              <div className="mt-1 font-display text-2xl font-black tabular-nums">{metrics.activeHostelers.length}</div>
              <div className="text-[11px] text-blue-200 mt-0.5">Active residents</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-emerald-800">Available Beds</div>
              <div className="mt-1 font-display text-2xl font-black text-emerald-800 tabular-nums">{metrics.availableBeds}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">of {metrics.totalBeds} ({metrics.rooms.length} rooms)</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-slate-500">Today Roll Call</div>
              <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
                {metrics.hostelTodayAtt ? `${metrics.hostelTodayAtt.presentCount}/${metrics.hostelTodayAtt.totalCount}` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {metrics.hostelTodayAtt ? `${metrics.hostelTodayAtt.absentCount} absent · ${metrics.hostelTodayAtt.leaveCount} leave` : 'Take attendance'}
              </div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-slate-500">Fees Collected</div>
              <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">{fmtInr(metrics.hostelFeeCollected)}</div>
              <div className="text-[11px] text-amber-700 font-semibold mt-0.5">Due {fmtInr(metrics.hostelFeePending)}</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Expenses</div>
              <div className="mt-1 font-display text-xl font-black text-[#0f1b33] tabular-nums">{fmtInr(metrics.hostelExpenses)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Mess &amp; utilities</div>
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
              <div className="text-[11px] font-bold uppercase text-amber-800">Open Complaints</div>
              <div className="mt-1 font-display text-2xl font-black text-amber-900 tabular-nums">{metrics.hostelOpenComplaints.length}</div>
              <div className="text-[11px] text-amber-800 mt-0.5">{metrics.hostelActiveLeaves.length} active leaves</div>
            </button>
          </div>
        </section>

        {hostelOperationalCards}
      </div>
    );
  }

  // =========================================================================
  // 5. VICE PRESIDENT — EXECUTIVE GOVERNANCE & APPROVALS DASHBOARD
  // =========================================================================
  if (roleKind === 'vice_president') {
    return (
      <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
              <ShieldCheck className="w-4 h-4 text-[#e5a91f]" />
              Vice President Dashboard · Executive Governance &amp; Monitoring
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
              Welcome, {authUser.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cross-campus oversight across School, Hostel, Staff Attendance, Finance &amp; Approval Workflows.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate('approvals')} className="px-3.5 py-2 rounded-xl bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer">
              Approvals Queue ({metrics.totalPendingGovernance})
            </button>
            <button type="button" onClick={() => onNavigate('hostel')} className="px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer">
              Hostel Overview
            </button>
            <button type="button" onClick={() => onNavigate('reports')} className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0f1b33] cursor-pointer">
              Reports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <button type="button" onClick={() => onNavigate('approvals')} className="text-left p-4 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-amber-800">Pending Approvals</div>
            <div className="mt-1 font-display text-2xl font-black text-amber-900 tabular-nums">{metrics.totalPendingGovernance}</div>
            <div className="text-[11px] text-amber-800 mt-0.5">{metrics.pendingApprovals.length} req · {metrics.pendingCorrections.length} att.</div>
          </button>
          <button type="button" onClick={() => onNavigate('students')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Total Students</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.totalStudentsCount}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{metrics.activeHostelers.length} in hostel</div>
          </button>
          <button type="button" onClick={() => onNavigate('staff')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Active Staff</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{Math.max(teachers.length, metrics.activeStaffAccounts.length)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{metrics.todayStaffPresent} present today</div>
          </button>
          <button type="button" onClick={() => onNavigate('attendance')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Student Attendance</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
              {metrics.todayStuTotal > 0 ? `${metrics.todayStuPresent}/${metrics.todayStuTotal}` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Today&apos;s sheets</div>
          </button>
          <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-emerald-800">Combined Revenue</div>
            <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.combinedRevenue)}</div>
            <div className="text-[11px] text-emerald-700 mt-0.5">School + Hostel</div>
          </button>
          <button type="button" onClick={() => onNavigate('hostel')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Beds Free</div>
            <div className="mt-1 font-display text-2xl font-black text-emerald-700 tabular-nums">{metrics.availableBeds}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{metrics.hostelOpenComplaints.length} open issues</div>
          </button>
        </div>
      </section>
    );
  }

  // =========================================================================
  // 6. ACCOUNTANT — DEDICATED FINANCE & ACCOUNTS DASHBOARD
  // =========================================================================
  if (roleKind === 'accountant') {
    return (
      <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              <IndianRupee className="w-4 h-4 text-emerald-600" />
              Accountant Dashboard · School &amp; Hostel Finance
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
              Welcome, {authUser.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Track tuition fee receipts, pending student dues, hostel fee collections, and operational expenses.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate('fees')} className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              Open School Fees &amp; Accounts
            </button>
            <button type="button" onClick={() => onNavigate('reports')} className="px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer">
              Financial Reports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees Paid</div>
            <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.schoolFeeCollected)}</div>
            <div className="text-[11px] text-emerald-700 mt-0.5">Received tuition</div>
          </button>
          <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-amber-50 border border-amber-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-amber-800">School Fees Due</div>
            <div className="mt-1 font-display text-xl font-black text-amber-900 tabular-nums">{fmtInr(metrics.schoolFeePending)}</div>
            <div className="text-[11px] text-amber-800 mt-0.5">Pending balance</div>
          </button>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fees Paid</div>
            <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">{fmtInr(metrics.hostelFeeCollected)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Residential fees</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Fees Due</div>
            <div className="mt-1 font-display text-xl font-black text-amber-700 tabular-nums">{fmtInr(metrics.hostelFeePending)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Estimated due</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold uppercase text-slate-500">Hostel Expenses</div>
            <div className="mt-1 font-display text-xl font-black text-red-700 tabular-nums">{fmtInr(metrics.hostelExpenses)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Logged bills</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#0b245b] text-white">
            <div className="text-[11px] font-bold uppercase text-[#fff1b8]">Net Balance</div>
            <div className="mt-1 font-display text-xl font-black text-white tabular-nums">{fmtInr(metrics.netSurplus)}</div>
            <div className="text-[11px] text-blue-200 mt-0.5 flex items-center gap-1"><TrendingUp className="w-3 h-3" /> Total − Expenses</div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // 7. VICE PRINCIPAL / FRONT OFFICE / CLASS TEACHER / TEACHER / GENERAL STAFF
  // =========================================================================
  const roleMetaMap: Record<
    string,
    { badge: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    vice_principal: {
      badge: 'Vice Principal Dashboard · Academic & Attendance Monitoring',
      subtitle: 'Monitor student & staff attendance, review correction requests, supervise exams and class performance.',
      icon: ClipboardCheck,
    },
    front_office: {
      badge: `${authUser.designation || 'Office'} Dashboard · Admissions, Fees & Certificates`,
      subtitle: 'Handle student admissions, parent inquiries, fee receipts, and official certificates.',
      icon: FileText,
    },
    class_teacher: {
      badge: `Class Teacher Dashboard · ${authUser.assignedClass && authUser.assignedClass !== 'ALL' ? authUser.assignedClass : 'Assigned Class'}`,
      subtitle: 'Manage your assigned class students, mark daily attendance, assign homework, and publish results.',
      icon: GraduationCap,
    },
    teacher: {
      badge: `${authUser.designation || 'Teacher'} Dashboard · Teaching Workspace`,
      subtitle:
        authUser.assignedSubjects && authUser.assignedSubjects.length > 0
          ? `Assigned Subjects: ${authUser.assignedSubjects.join(', ')}`
          : 'Mark student attendance, assign daily homework, check weekly timetable and syllabus.',
      icon: BookOpen,
    },
    general_staff: {
      badge: `${authUser.designation || 'Staff'} Dashboard · ${authUser.department || 'Portal Workspace'}`,
      subtitle: 'Access your authorized portal modules, attendance, timetable and profile.',
      icon: Users,
    },
  };

  const roleMeta = roleMetaMap[roleKind] || roleMetaMap.general_staff;
  const RoleIcon = roleMeta.icon;

  return (
    <section className="bg-white border border-slate-200 rounded-[26px] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
            <RoleIcon className="w-4 h-4 text-[#e5a91f]" />
            {roleMeta.badge}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-0.5">
            Welcome, {authUser.classTeacherName || authUser.name}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {authUser.employeeId ? `${authUser.employeeId} · ` : ''}
            {roleMeta.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasUserPermission(authUser, 'mark_attendance') && (
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
            >
              <CalendarCheck className="w-3.5 h-3.5 text-[#e5a91f]" />
              Mark Attendance
            </button>
          )}
          {hasUserPermission(authUser, 'manage_fees') && (
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              Fees &amp; Accounts
            </button>
          )}
          {(roleKind === 'class_teacher' || roleKind === 'teacher') && (
            <button
              type="button"
              onClick={() => onNavigate('homework')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
            >
              <NotebookPen className="w-3.5 h-3.5" />
              Assign Homework
            </button>
          )}
          {roleKind === 'front_office' && (
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
            >
              <Medal className="w-3.5 h-3.5" />
              Certificates
            </button>
          )}
          {hasUserPermission(authUser, 'approve') && (
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approvals ({metrics.totalPendingGovernance})
            </button>
          )}
          {hasUserPermission(authUser, 'manage_exams') && roleKind === 'class_teacher' && (
            <button
              type="button"
              onClick={onCreateResult}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[#0f1b33] text-xs font-bold cursor-pointer"
            >
              Create Result
            </button>
          )}
        </div>
      </div>

      {/* Role-Tailored Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button type="button" onClick={() => onNavigate('students')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            {roleKind === 'class_teacher' ? 'Class Students' : 'School Students'}
          </div>
          <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.totalStudentsCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active profiles</div>
        </button>

        <button type="button" onClick={() => onNavigate('attendance')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div className="text-[11px] font-bold uppercase text-slate-500">Today&apos;s Attendance</div>
          <div className="mt-1 font-display text-2xl font-black text-emerald-700 tabular-nums">
            {metrics.todayStuTotal > 0 ? `${metrics.todayStuPresent}/${metrics.todayStuTotal}` : 'Pending'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Student attendance</div>
        </button>

        {hasUserPermission(authUser, 'manage_fees') ? (
          <button type="button" onClick={() => onNavigate('fees')} className="text-left p-4 rounded-2xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-emerald-800">School Fees Collected</div>
            <div className="mt-1 font-display text-xl font-black text-emerald-800 tabular-nums">{fmtInr(metrics.schoolFeeCollected)}</div>
            <div className="text-[11px] text-amber-800 mt-0.5">Due {fmtInr(metrics.schoolFeePending)}</div>
          </button>
        ) : (
          <button type="button" onClick={() => onNavigate('homework')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500">Active Homework</div>
            <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">{metrics.activeHomework.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Open assignments</div>
          </button>
        )}

        {roleKind === 'vice_principal' ? (
          <button type="button" onClick={() => onNavigate('staff-attendance')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5 text-[#0b245b]" /> Teacher Attendance
            </div>
            <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
              {metrics.todayStaffTotal > 0 ? `${metrics.todayStaffPresent}/${metrics.todayStaffTotal}` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{metrics.pendingCorrections.length} correction req.</div>
          </button>
        ) : (
          <button type="button" onClick={() => onNavigate('timetable')} className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-[#0b245b]" /> Weekly Timetable
            </div>
            <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">{metrics.timetableSlots.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Scheduled periods</div>
          </button>
        )}
      </div>
    </section>
  );
};

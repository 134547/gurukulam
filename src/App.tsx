import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BedDouble,
  BookMarked,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Crown,
  FileSpreadsheet,
  GraduationCap,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Medal,
  Megaphone,
  NotebookPen,
  Plus,
  Settings,
  ShieldCheck,
  Trophy,
  Upload,
  UserCheck,
  UserCircle2,
  UserCog,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  bulkDeleteStudentsApi,
  deleteAttendanceApi,
  deleteClassApi,
  deleteExamApi,
  deleteResultCardApi,
  deleteStudentApi,
  deleteTeacherApi,
  fetchModulePermissionsApi,
  fetchSchoolBootstrap,
  logoutApi,
  recalculateRollNumbersApi,
  resetAllDataApi,
  saveAttendanceApi,
  saveClassApi,
  saveExamApi,
  saveResultCardApi,
  saveSchoolSettingsApi,
  saveStudentApi,
  saveTeacherApi,
  seedSampleDataApi,
  setAuthToken,
  setResultCreationEnabledApi,
  setStudentResultPublishApi,
} from './services/apiClient';
import {
  AuthUser,
  NavTab,
  ResultCardRecord,
  SCHOOL_EMBLEM_URL,
  SchoolBootstrapData,
  StudentRecord,
} from './types/school';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeLanding } from './components/HomeLanding';
import { AuthGate } from './components/AuthGate';
import { ProfileView } from './components/ProfileView';
import { DashboardView } from './components/DashboardView';
import { GradeView } from './components/GradeView';
import { ResultsListView } from './components/ResultsListView';
import { ResultCardMaker } from './components/ResultCardMaker';
import {
  AttendanceView,
  ClassesView,
  ExaminationsView,
  StudentsView,
  TeachersView,
} from './components/AcademicModules';
import { ActivityLogsView, SuperAdminView } from './components/AdminModules';
import { ResultPdfUploadView } from './components/ResultPdfUploadView';
import { SubjectsView } from './components/SubjectsView';
import { ClasswiseResultView } from './components/ClasswiseResultView';
import { SettingsDashboardView } from './components/SettingsDashboardView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { RankHoldersView } from './components/RankHoldersView';
import { CertificatesView } from './components/CertificatesView';
import { IdCardsView } from './components/IdCardsView';
import { SyllabusView } from './components/SyllabusView';
import { RolesPermissionsView } from './components/RolesPermissionsView';
import { ApprovalsCenterView } from './components/ApprovalsCenterView';
import { HostelManagementView } from './components/HostelManagementView';
import { HomeworkView, TimetableView } from './components/AcademicsExtraView';
import { StaffAttendancePageView } from './components/StaffAttendancePageView';
import { MonthlyTestReportsView } from './components/MonthlyTestReportsView';
import { FeePortalWorkspace } from './components/FeePortalWorkspace';
import { AcademicCalendarView } from './components/AcademicCalendarView';
import { PublicOnlineAdmissionView } from './components/admission/PublicOnlineAdmissionView';
import { OnlineAdmissionsAdminView } from './components/admission/OnlineAdmissionsAdminView';
import { LegalPolicyView, type LegalTab } from './components/LegalPolicyView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { WhatsAppActionLink } from './components/WhatsAppActionLink';
import { SchoolVideosView } from './components/videos/SchoolVideosView';
import { WebsiteHubAdminView } from './components/website/WebsiteHubAdminView';
import { PublicPostDetailView } from './components/website/PublicPostDetailView';
import { ProfilesDirectoryView } from './components/profiles/ProfilesDirectoryView';
import { StudentPortalWorkspace } from './components/student/StudentPortalWorkspace';
import { StudentUsersView } from './components/student/StudentUsersView';
import { TeacherDocumentsView } from './components/teachers/TeacherDocumentsView';
import type { StudentAuthUser } from './types/studentAuth';
import { initGoogleDriveAuth } from './services/googleDriveService';
import type { SettingsModuleKey } from './types/portalSettings';
import {
  MODULE_PERMISSION_LIST,
  type ModulePermissionKey,
  type StoredModulePermissions,
} from './types/modulePermissions';
import {
  ErpBootstrapPayload,
  hasAnyPermission,
  hasUserPermission,
  isSuperDesignation,
} from './types/erp';

const EMPTY_ERP_PAYLOAD: ErpBootstrapPayload = {
  staffAccounts: [],
  roles: [],
  loginHistory: [],
  attendanceCorrections: [],
  hostel: {
    rooms: [],
    allocations: [],
    attendance: [],
    fees: [],
    meals: [],
    visitors: [],
    leaves: [],
    complaints: [],
    expenses: [],
  },
  approvalRules: [],
  approvalRequests: [],
  homework: [],
  timetable: [],
  academicCalendars: [],
};

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  canAccess: (user: AuthUser) => boolean;
}

const isUserSuper = (u: AuthUser): boolean =>
  u.role === 'super_admin' || Boolean(u.isDirectorOrPrincipal) || isSuperDesignation(u.designation);

const isUserSchoolScope = (u: AuthUser): boolean =>
  isUserSuper(u) || u.department !== 'Hostel Management';

const PORTAL_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, canAccess: () => true },
  {
    id: 'students',
    label: 'Students',
    icon: GraduationCap,
    canAccess: (u) =>
      isUserSuper(u) ||
      hasAnyPermission(u, ['manage_students', 'mark_attendance', 'manage_exams', 'manage_school', 'manage_fees', 'manage_hostel']),
  },
  {
    id: 'online-admissions',
    label: 'Online Admissions',
    icon: ClipboardCheck,
    canAccess: (u) =>
      isUserSuper(u) || hasAnyPermission(u, ['manage_students', 'manage_school']),
  },
  {
    id: 'teachers',
    label: 'Teachers',
    icon: Users,
    canAccess: (u) =>
      isUserSuper(u) || hasAnyPermission(u, ['manage_teachers', 'manage_school', 'manage_staff']),
  },
  {
    id: 'teacher-documents',
    label: 'Teacher & Officer Docs',
    icon: BookMarked,
    canAccess: () => true,
  },
  {
    id: 'profiles',
    label: 'Profiles',
    icon: IdCard,
    canAccess: (u) =>
      isUserSuper(u) ||
      hasAnyPermission(u, [
        'manage_students',
        'manage_teachers',
        'manage_school',
        'manage_staff',
        'mark_attendance',
        'manage_exams',
        'manage_hostel',
      ]),
  },
  {
    id: 'student-users',
    label: 'User',
    icon: KeyRound,
    canAccess: (u) =>
      isUserSuper(u) ||
      u.role === 'class_admin' ||
      hasAnyPermission(u, ['manage_students', 'manage_school']),
  },
  {
    id: 'staff-attendance',
    label: 'Staff Attendance',
    icon: UserCheck,
    canAccess: (u) =>
      isUserSuper(u) || hasAnyPermission(u, ['mark_attendance', 'manage_teachers', 'manage_staff']),
  },
  {
    id: 'attendance',
    label: 'Student Attendance',
    icon: CalendarCheck,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || hasAnyPermission(u, ['mark_attendance', 'manage_students', 'manage_school'])),
  },
  {
    id: 'classes',
    label: 'Classes',
    icon: Building2,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || hasAnyPermission(u, ['manage_school', 'manage_students', 'manage_teachers', 'mark_attendance'])),
  },
  {
    id: 'subjects',
    label: 'Subjects',
    icon: BookMarked,
    canAccess: (u) => isUserSuper(u) || hasAnyPermission(u, ['manage_school', 'manage_exams']),
  },
  {
    id: 'timetable',
    label: 'Timetable',
    icon: CalendarClock,
    canAccess: (u) => isUserSchoolScope(u),
  },
  {
    id: 'homework',
    label: 'Homework',
    icon: NotebookPen,
    canAccess: (u) => isUserSchoolScope(u),
  },
  {
    id: 'syllabus',
    label: 'Syllabus',
    icon: BookOpen,
    canAccess: (u) => isUserSchoolScope(u),
  },
  {
    id: 'videos',
    label: 'Videos',
    icon: Video,
    canAccess: () => true,
  },
  {
    id: 'website-hub',
    label: 'Notices & Hub',
    icon: Megaphone,
    canAccess: (u) =>
      isUserSuper(u) ||
      u.role === 'class_admin' ||
      hasAnyPermission(u, ['manage_school', 'manage_settings', 'add', 'edit']),
  },
  {
    id: 'examinations',
    label: 'Examinations',
    icon: ClipboardList,
    canAccess: (u) =>
      isUserSchoolScope(u) && (isUserSuper(u) || hasAnyPermission(u, ['manage_exams', 'manage_school'])),
  },
  {
    id: 'monthly-tests',
    label: 'Monthly Tests & Marks Management',
    icon: FileSpreadsheet,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || u.role === 'class_admin' || hasAnyPermission(u, ['manage_exams', 'manage_school', 'download_reports'])),
  },
  {
    id: 'academic-calendar',
    label: 'Academic Calendar',
    icon: CalendarDays,
    canAccess: () => true,
  },
  {
    id: 'results',
    label: 'Results',
    icon: Trophy,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || u.role === 'class_admin' || hasAnyPermission(u, ['manage_exams', 'manage_school'])),
  },
  {
    id: 'result-view',
    label: 'Result View',
    icon: FileSpreadsheet,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || u.role === 'class_admin' || hasAnyPermission(u, ['manage_exams', 'manage_school', 'download_reports'])),
  },
  {
    id: 'grade',
    label: 'Grade',
    icon: Award,
    canAccess: (u) =>
      isUserSchoolScope(u) &&
      (isUserSuper(u) || u.role === 'class_admin' || hasAnyPermission(u, ['manage_exams', 'manage_school'])),
  },
  {
    id: 'hostel',
    label: 'Hostel Management',
    icon: BedDouble,
    canAccess: (u) => hasUserPermission(u, 'manage_hostel'),
  },
  {
    id: 'approvals',
    label: 'Approvals',
    icon: ClipboardCheck,
    canAccess: (u) =>
      isUserSuper(u) ||
      hasAnyPermission(u, ['approve', 'manage_staff', 'mark_attendance', 'manage_fees', 'manage_hostel']),
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    canAccess: (u) =>
      isUserSuper(u) || hasAnyPermission(u, ['manage_reports', 'download_reports', 'export_data']),
  },
  {
    id: 'rank-holders',
    label: 'Rank Holders',
    icon: Crown,
    canAccess: (u) => isUserSuper(u) || hasUserPermission(u, 'manage_exams'),
  },
  {
    id: 'certificates',
    label: 'Certificates',
    icon: Medal,
    canAccess: (u) =>
      isUserSuper(u) || hasAnyPermission(u, ['manage_exams', 'manage_students']),
  },
  {
    id: 'id-cards',
    label: 'ID Cards',
    icon: IdCard,
    canAccess: (u) =>
      isUserSuper(u) ||
      hasAnyPermission(u, ['manage_students', 'manage_teachers', 'manage_school', 'manage_exams', 'manage_hostel']),
  },
  {
    id: 'upload',
    label: 'Upload PDF',
    icon: Upload,
    canAccess: (u) => isUserSuper(u),
  },
  {
    id: 'roles-permissions',
    label: 'Roles & Permissions',
    icon: KeyRound,
    canAccess: (u) => isUserSuper(u) || hasUserPermission(u, 'manage_staff'),
  },
  {
    id: 'super-admin',
    label: 'Super Admin',
    icon: ShieldCheck,
    canAccess: (u) => isUserSuper(u),
  },
  {
    id: 'activity-logs',
    label: 'Activity Logs',
    icon: Activity,
    canAccess: (u) => isUserSuper(u) || hasAnyPermission(u, ['manage_reports', 'manage_settings']),
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    canAccess: (u) => isUserSuper(u) || hasAnyPermission(u, ['manage_settings', 'manage_staff']),
  },
];

const TAB_TO_MODULE_MAP: Partial<Record<NavTab, ModulePermissionKey>> = {};
for (const item of MODULE_PERMISSION_LIST) {
  if (item.navTabId) {
    TAB_TO_MODULE_MAP[item.navTabId as NavTab] = item.key;
  }
}
TAB_TO_MODULE_MAP['result-view'] = 'results';
TAB_TO_MODULE_MAP['result-maker'] = 'results';
TAB_TO_MODULE_MAP['online-admissions'] = 'onlineAdmission';

function isNavTabModuleEnabled(
  tabId: NavTab,
  perms: StoredModulePermissions | null
): boolean {
  if (tabId === 'dashboard' || tabId === 'settings' || tabId === 'profile') {
    return true;
  }
  if (!perms) return true;
  const key = TAB_TO_MODULE_MAP[tabId];
  if (key && perms.permissions[key] === false) return false;
  if (Array.isArray(perms.customModules)) {
    const matched = perms.customModules.find((m) => m.navTabId === tabId);
    if (matched && perms.permissions[matched.key] === false) return false;
  }
  return true;
}

function SchoolPortalApp() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showOnlineAdmission, setShowOnlineAdmission] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('view') === 'online-admission';
    } catch {
      return false;
    }
  });
  const [legalTabView, setLegalTabView] = useState<LegalTab | null>(() => {
    try {
      const v = new URLSearchParams(window.location.search).get('view');
      return v === 'terms' || v === 'privacy' ? v : null;
    } catch {
      return null;
    }
  });
  const [publicPostSlug, setPublicPostSlug] = useState<string | null>(() => {
    try {
      const m = window.location.pathname.match(/^\/post\/([a-zA-Z0-9_-]+)\/?$/);
      if (m) return decodeURIComponent(m[1]);
      const q = new URLSearchParams(window.location.search).get('post');
      return q && /^[a-zA-Z0-9_-]+$/.test(q) ? q : null;
    } catch {
      return null;
    }
  });
  const [loginModeTarget, setLoginModeTarget] = useState<'school' | 'fee' | 'student'>('school');
  const [studentSession, setStudentSession] = useState<{
    token: string;
    student: StudentAuthUser;
  } | null>(null);
  const [inFeeWorkspace, setInFeeWorkspace] = useState(false);
  const [data, setData] = useState<SchoolBootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [settingsInitialModule, setSettingsInitialModule] = useState<SettingsModuleKey | null>(null);
  const [sibaqMenuOpen, setSibaqMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [logoErr, setLogoErr] = useState(false);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [profileMenuOpen]);

  const handleNavigate = useCallback((tab: NavTab) => {
    if (tab === 'staff') {
      setSettingsInitialModule('userRole');
      setActiveTab('settings');
      return;
    }
    setActiveTab(tab);
  }, []);

  const [editingResult, setEditingResult] = useState<ResultCardRecord | null>(null);
  const [prefillStudent, setPrefillStudent] = useState<StudentRecord | null>(null);
  const [togglingResultCreation, setTogglingResultCreation] = useState(false);
  const [modulePermissions, setModulePermissions] = useState<StoredModulePermissions | null>(null);
  const [togglingResultPublish, setTogglingResultPublish] = useState(false);
  const [certJumpTarget, setCertJumpTarget] = useState<{
    studentName: string;
    className: string;
  } | null>(null);

  const refreshData = useCallback(async () => {
    setLoadError(null);
    try {
      const snapshot = await fetchSchoolBootstrap();
      setData(snapshot);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load school data.');
    }
  }, []);

  const authUserId = authUser?.id || null;

  useEffect(() => {
    initGoogleDriveAuth();
  }, []);

  useEffect(() => {
    if (!authUserId) {
      setData(null);
      setModulePermissions(null);
      return;
    }
    setLoadingData(true);
    refreshData().finally(() => setLoadingData(false));
    void fetchModulePermissionsApi()
      .then((perms) => setModulePermissions(perms))
      .catch(() => {});
  }, [authUserId, refreshData]);

  const handlePermissionsChanged = useCallback((next: StoredModulePermissions) => {
    setModulePermissions(next);
  }, []);

  useEffect(() => {
    if (modulePermissions && !isNavTabModuleEnabled(activeTab, modulePermissions)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, modulePermissions]);

  useEffect(() => {
    const label = data?.settings?.schoolName || data?.settings?.shortName;
    if (label) {
      document.title = `${label} — School Portal`;
    }
  }, [data?.settings?.schoolName, data?.settings?.shortName]);

  const handleSignOut = () => {
    void logoutApi();
    setAuthToken(null);
    setAuthUser(null);
    setShowLogin(false);
    setLoginModeTarget('school');
    setInFeeWorkspace(false);
    setData(null);
    setModulePermissions(null);
    setEditingResult(null);
    setPrefillStudent(null);
    setSibaqMenuOpen(false);
    setActiveTab('dashboard');
  };

  const clearUrlViewParam = () => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('view')) {
        url.searchParams.delete('view');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore history API issues
    }
  };

  if (studentSession && !authUser) {
    return (
      <StudentPortalWorkspace
        student={studentSession.student}
        onStudentUpdated={(nextStudent) =>
          setStudentSession((prev) => (prev ? { ...prev, student: nextStudent } : null))
        }
        onLogout={() => {
          setStudentSession(null);
          setShowLogin(false);
        }}
      />
    );
  }

  if (!authUser) {
    if (publicPostSlug) {
      return (
        <PublicPostDetailView
          slug={publicPostSlug}
          onBackHome={() => {
            setPublicPostSlug(null);
            try {
              window.history.replaceState({}, '', '/');
            } catch {
              // ignore history API issues
            }
          }}
        />
      );
    }
    if (legalTabView) {
      return (
        <LegalPolicyView
          initialTab={legalTabView}
          onBackHome={() => {
            setLegalTabView(null);
            clearUrlViewParam();
          }}
        />
      );
    }
    if (showOnlineAdmission) {
      return (
        <PublicOnlineAdmissionView
          onBackHome={() => {
            setShowOnlineAdmission(false);
            clearUrlViewParam();
          }}
        />
      );
    }
    if (!showLogin) {
      return (
        <HomeLanding
          onOpenLogin={(initialMode = 'school') => {
            setLoginModeTarget(initialMode);
            setShowLogin(true);
          }}
          onOpenAdmission={() => setShowOnlineAdmission(true)}
          onOpenPost={(slug) => {
            setPublicPostSlug(slug);
            try {
              window.history.replaceState({}, '', `/post/${encodeURIComponent(slug)}`);
            } catch {
              // ignore history API issues
            }
          }}
          onOpenLegal={(tab) => {
            setLegalTabView(tab);
            try {
              const url = new URL(window.location.href);
              url.searchParams.set('view', tab);
              window.history.replaceState({}, '', url.toString());
            } catch {
              // ignore history API issues
            }
          }}
        />
      );
    }
    return (
      <AuthGate
        initialLoginMode={loginModeTarget}
        onBackToHome={() => setShowLogin(false)}
        onAuthenticated={(user) => {
          setStudentSession(null);
          setAuthUser(user);
          setShowLogin(false);
          setInFeeWorkspace(user.accountType === 'fee_controller' || user.loginMode === 'fee');
          setActiveTab('dashboard');
        }}
        onStudentAuthenticated={(payload) => {
          setAuthUser(null);
          setStudentSession(payload);
          setShowLogin(false);
        }}
      />
    );
  }

  if (loadingData || !data) {
    return (
      <div className="min-h-dvh sibaq-page-canvas flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-slate-200 rounded-[28px] p-6 sm:p-7 text-center max-w-sm w-full space-y-3 shadow-sm">
          {loadError ? (
            <>
              <div className="text-sm font-bold text-red-700">{loadError}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-5 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                Back to Sign In
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <div className="font-display text-xl font-black text-[#0b245b]">
                SV Gurukulam Portal
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#eef1f6] overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-[#0b245b] animate-pulse" />
              </div>
              <div className="text-xs font-semibold text-slate-500">Loading school portal...</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isSuperAdmin = isUserSuper(authUser);
  const resultsModuleOn = modulePermissions ? modulePermissions.permissions.results !== false : true;
  const visibleNavItems = PORTAL_NAV_ITEMS.filter(
    (item) => item.canAccess(authUser) && isNavTabModuleEnabled(item.id, modulePermissions)
  );
  const activeTabModuleDisabled = !isNavTabModuleEnabled(activeTab, modulePermissions);
  const roleBadgeLabel =
    authUser.designation || (isSuperAdmin ? 'Super Admin' : `${authUser.assignedClass} Admin`);
  const canCreateOrManageResults =
    resultsModuleOn &&
    (isSuperAdmin ||
      authUser.role === 'class_admin' ||
      hasAnyPermission(authUser, ['manage_exams', 'manage_school']));

  const isHostelAdmin = (authUser.designation || '').trim().toLowerCase() === 'hostel admin';
  const rawMobilePrimaryTabs: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: GraduationCap },
    isHostelAdmin || (hasUserPermission(authUser, 'manage_hostel') && !isUserSchoolScope(authUser))
      ? { id: 'hostel', label: 'Hostel', icon: BedDouble }
      : { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'results', label: 'Results', icon: Trophy },
  ];
  const mobilePrimaryTabs = rawMobilePrimaryTabs.filter((tab) =>
    isNavTabModuleEnabled(tab.id, modulePermissions)
  );
  const mobileTabCount = mobilePrimaryTabs.length + 1;
  const mobileGridColsClass =
    mobileTabCount === 1
      ? 'grid-cols-1'
      : mobileTabCount === 2
        ? 'grid-cols-2'
        : mobileTabCount === 3
          ? 'grid-cols-3'
          : mobileTabCount === 4
            ? 'grid-cols-4'
            : 'grid-cols-5';

  const activeScreenTitle =
    activeTab === 'result-maker'
      ? editingResult
        ? 'Edit Result Card'
        : 'Create Result Card'
      : activeTab === 'profile'
        ? 'My Profile'
        : PORTAL_NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard';

  const handleSeedSampleData = async () => {
    if (!isSuperAdmin) return;
    setSeeding(true);
    try {
      await seedSampleDataApi();
      await refreshData();
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateResult = () => {
    setEditingResult(null);
    setPrefillStudent(null);
    setActiveTab('result-maker');
    setSibaqMenuOpen(false);
  };

  const handleEditResult = (res: ResultCardRecord) => {
    setPrefillStudent(null);
    setEditingResult(res);
    setActiveTab('result-maker');
    setSibaqMenuOpen(false);
  };

  const handleMakeResultForStudent = (stu: StudentRecord) => {
    setEditingResult(null);
    setPrefillStudent(stu);
    setActiveTab('result-maker');
    setSibaqMenuOpen(false);
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'certificates') {
      setCertJumpTarget(null);
    }
    setActiveTab(tab);
    setSibaqMenuOpen(false);
  };

  const handleToggleResultCreation = async (enabled: boolean) => {
    if (!isSuperAdmin) return;
    setTogglingResultCreation(true);
    try {
      const res = await setResultCreationEnabledApi(enabled);
      setData((prev) =>
        prev
          ? {
              ...prev,
              settings: {
                ...prev.settings,
                resultCreationEnabled: res.resultCreationEnabled,
              },
              portalSettings: prev.portalSettings
                ? {
                    ...prev.portalSettings,
                    examination: {
                      ...prev.portalSettings.examination,
                      resultCreationEnabled: res.resultCreationEnabled,
                    },
                  }
                : prev.portalSettings,
            }
          : prev
      );
      await refreshData();
    } finally {
      setTogglingResultCreation(false);
    }
  };

  const handleToggleResultsPublished = async (published: boolean) => {
    if (!canCreateOrManageResults) return;
    setTogglingResultPublish(true);
    try {
      const res = await setStudentResultPublishApi(published);
      setModulePermissions((prev) => ({
        permissions: prev?.permissions || {
          roles: true,
          uploadPdf: true,
          idCards: true,
          certificates: true,
          rankHolders: true,
          reports: true,
          approvals: true,
          grades: true,
          results: true,
          onlineAdmission: true,
          chat: false,
          examination: true,
          studentLogin: true,
        },
        studentResultPublished: res.studentResultPublished,
        updatedBy: res.updatedBy,
        updatedAt: res.updatedAt,
      }));
    } finally {
      setTogglingResultPublish(false);
    }
  };

  const {
    settings,
    classes,
    students,
    attendanceRoster,
    teachers,
    teacherAttendance,
    exams,
    results,
    attendance,
    logs,
    classAdmins,
    classFees = [],
    studentFees = [],
    syllabus = [],
    portalSettings,
    erp = EMPTY_ERP_PAYLOAD,
  } = data;

  const resultCreationEnabled = settings.resultCreationEnabled ?? true;
  const pendingApprovalBadge =
    erp.approvalRequests.filter((r) => r.status === 'Pending' || r.status === 'Partially Approved').length +
    erp.attendanceCorrections.filter((c) => c.status === 'Pending').length;

  const isDedicatedFeeSession =
    authUser.accountType === 'fee_controller' || inFeeWorkspace;

  if (isDedicatedFeeSession && hasUserPermission(authUser, 'manage_fees')) {
    return (
      <FeePortalWorkspace
        authUser={authUser}
        settings={settings}
        classes={classes}
        students={students}
        results={results}
        classFees={classFees}
        studentFees={studentFees}
        schoolFeeData={erp.schoolFees}
        hostel={erp.hostel}
        onRefreshData={refreshData}
        onSaveStudent={async (id, form) => {
          await saveStudentApi(id, form);
          await refreshData();
        }}
        onDeleteStudent={async (id) => {
          await deleteStudentApi(id);
          await refreshData();
        }}
        onBulkDeleteStudents={async (payload) => {
          const res = await bulkDeleteStudentsApi(payload);
          await refreshData();
          return res;
        }}
        onUserUpdated={(updatedUser) => setAuthUser(updatedUser)}
        onSignOut={handleSignOut}
        onExitToSchoolPortal={
          isSuperAdmin
            ? () => {
                setInFeeWorkspace(false);
                setActiveTab('dashboard');
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-dvh sibaq-page-canvas text-[#0f1b33] flex">
      {/* Desktop Framed Sibaq-Style Royal Navy + Flame Gold Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:sticky top-0 left-0 z-40 h-dvh w-[240px] xl:w-[264px] shrink-0 p-2.5 xl:p-3">
        <div className="w-full h-full rounded-[28px] sibaq-hero-pattern text-white flex flex-col justify-between overflow-hidden shadow-lg border border-white/15">
          <div className="flex flex-col min-h-0 flex-1">
            {/* School Crest & Identity Header */}
            <button
              type="button"
              onClick={() => handleSelectTab('dashboard')}
              className="px-4 py-4 border-b border-white/15 flex items-center gap-3 text-left cursor-pointer hover:bg-white/5 transition-colors"
            >
              <div className="w-11 h-11 rounded-full bg-white p-0.5 border-2 border-[#e5a91f] flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                {!logoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoErr(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-5 h-5 text-[#0b245b]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-display text-base font-black text-white truncate leading-tight">
                  {settings.shortName || 'SV Gurukulam'}
                </div>
                <div className="text-[11px] text-[#fff1b8] font-semibold truncate mt-0.5">
                  {roleBadgeLabel}
                </div>
              </div>
            </button>

            {/* Vertical Side Navigation Links (Sibaq Circular Golden Arrow Active Motif) */}
            <nav aria-label="Portal navigation" className="p-2.5 space-y-1 overflow-y-auto flex-1 no-scrollbar">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTab === item.id ||
                  (item.id === 'results' && activeTab === 'result-maker');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full text-[13px] transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-[#0b245b] font-extrabold shadow-xs'
                        : 'text-white/90 font-semibold hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#0b245b]' : 'text-[#e5a91f]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'approvals' && pendingApprovalBadge > 0 && !isActive && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#e5a91f] text-[#0b245b] text-[10px] font-black tabular-nums shrink-0">
                        {pendingApprovalBadge}
                      </span>
                    )}
                    {isActive && (
                      <span className="w-5 h-5 rounded-full bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Logged-in User Profile Menu (Profile + Sign Out) & Install App Footer */}
          <div className="p-3 border-t border-white/15 space-y-2 bg-[#071940]/75">
            <div ref={profileMenuRef} className="relative">
              {profileMenuOpen && (
                <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl bg-[#071940] border border-[#e5a91f]/45 shadow-2xl p-1.5 space-y-1 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleSelectTab('profile');
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'profile'
                        ? 'bg-white/15 text-[#e5a91f]'
                        : 'text-white hover:bg-white/10'
                    }`}
                  >
                    <UserCircle2 className="w-4 h-4 text-[#e5a91f] shrink-0" />
                    My Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleSignOut();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-200 hover:bg-rose-500/25 hover:text-white transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    Sign Out
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-expanded={profileMenuOpen}
                className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl transition-colors text-left cursor-pointer ${
                  activeTab === 'profile' || profileMenuOpen
                    ? 'bg-white/15 ring-1 ring-[#e5a91f]'
                    : 'hover:bg-white/10'
                }`}
                title="Profile & Sign Out"
              >
                <div className="w-9 h-9 rounded-full border-2 border-[#e5a91f] bg-[#0b245b] text-white flex items-center justify-center shrink-0 overflow-hidden">
                  {authUser.photoDataUrl ? (
                    <img
                      src={authUser.photoDataUrl}
                      alt={authUser.classTeacherName || authUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserCircle2 className="w-5 h-5 text-[#e5a91f]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {authUser.classTeacherName || authUser.name}
                  </div>
                  <div className="text-[11px] text-blue-200/80 truncate">
                    @{authUser.username} · {settings.defaultSession || '2026-27'}
                  </div>
                </div>
                <ChevronUp
                  className={`w-4 h-4 text-blue-200/80 shrink-0 transition-transform ${
                    profileMenuOpen ? 'rotate-180 text-[#e5a91f]' : ''
                  }`}
                />
              </button>
            </div>
            <PWAInstallButton variant="sidebar" />
            <WhatsAppActionLink variant="sidebar" />
          </div>
        </div>
      </aside>

      {/* Right Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-clip">
        {/* Mobile Sticky Compact Header (Logo Royal Navy + Flame Gold + 4-Diamond Trigger) */}
        <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 pt-safe">
          <div className="h-[54px] px-3 sm:px-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleSelectTab('dashboard')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-white border-2 border-[#e5a91f] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                {!logoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoErr(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#0b245b]" />
                )}
              </div>
              <div className="text-left min-w-0">
                <div className="font-display text-sm font-black text-[#0b245b] leading-tight truncate">
                  {activeScreenTitle}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 leading-tight truncate">
                  {settings.shortName || 'SV Gurukulam'} · {roleBadgeLabel}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <div className="hidden sm:inline-flex">
                <PWAInstallButton variant="mobile-bar" />
              </div>
              <div className="hidden sm:inline-flex">
                <WhatsAppActionLink variant="mobile-header" />
              </div>
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                title="Open Profile"
                aria-label="Open Profile"
                className={`w-10 h-10 rounded-full border-2 bg-[#0b245b] text-white flex items-center justify-center shrink-0 overflow-hidden cursor-pointer ${
                  activeTab === 'profile' ? 'border-[#0b245b] ring-2 ring-[#e5a91f]' : 'border-[#e5a91f]'
                }`}
              >
                {authUser.photoDataUrl ? (
                  <img
                    src={authUser.photoDataUrl}
                    alt={authUser.classTeacherName || authUser.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserCircle2 className="w-4 h-4 text-[#e5a91f]" />
                )}
              </button>
              {resultsModuleOn && (
                <button
                  type="button"
                  onClick={handleCreateResult}
                  title={resultCreationEnabled ? 'Create Result Card' : 'Create Result is currently OFF'}
                  aria-label={resultCreationEnabled ? 'Create Result Card' : 'Create Result is currently OFF'}
                  className={`inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] px-2 sm:px-3 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    resultCreationEnabled
                      ? 'bg-[#0b245b] hover:bg-[#081b45] text-white'
                      : 'bg-red-100 hover:bg-red-200 text-red-800 border border-red-200'
                  }`}
                >
                  {resultCreationEnabled ? (
                    <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  ) : (
                    <Lock className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  )}
                  <span className="hidden sm:inline">{resultCreationEnabled ? 'Result' : 'OFF'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSibaqMenuOpen(true)}
                aria-label="Open Portal Menu"
                className="w-10 h-10 rounded-full bg-[#0b245b] border-2 border-[#e5a91f] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <span className="grid grid-cols-2 gap-0.5 rotate-45">
                  <span className="w-1.5 h-1.5 bg-white block" />
                  <span className="w-1.5 h-1.5 bg-white block" />
                  <span className="w-1.5 h-1.5 bg-white block" />
                  <span className="w-1.5 h-1.5 bg-[#e5a91f] block" />
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Compact Sibaq-Style Royal Navy Notched Top Banner (Desktop — No Horizontal Nav Bar!) */}
        <div className="no-print hidden lg:block px-4 xl:px-6 pt-3">
          <div className="max-w-[1440px] mx-auto">
            <div className="relative rounded-[26px] sibaq-hero-pattern text-white overflow-hidden px-5 xl:px-6 pt-11 pb-4">
              {/* Signature Sibaq Concave Top-Center White Cutout Notch */}
              <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10 max-w-[60%]">
                <div className="sibaq-header-notch px-6 xl:px-9 h-9 flex items-center justify-center font-display text-xs xl:text-sm font-black tracking-tight whitespace-nowrap truncate">
                  {activeScreenTitle}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="font-display text-lg font-black text-white truncate">
                      {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
                    </div>
                    {(isSuperAdmin || hasUserPermission(authUser, 'manage_settings')) && (
                      <button
                        type="button"
                        onClick={() => handleSelectTab('settings')}
                        title="Edit School Name in Settings"
                        aria-label="Edit School Name in Settings"
                        className="p-1.5 rounded-full bg-white/10 hover:bg-[#e5a91f] text-[#fff1b8] hover:text-[#0b245b] transition-colors cursor-pointer shrink-0"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-xs text-[#fff1b8] font-semibold truncate">
                    {roleBadgeLabel}
                    {authUser.department ? ` · ${authUser.department}` : ''} · Session{' '}
                    {settings.defaultSession || '2026-27'}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <WhatsAppActionLink variant="banner" />
                  {activeTab !== 'result-maker' && canCreateOrManageResults && (
                    <button
                      type="button"
                      onClick={handleCreateResult}
                      title={
                        resultCreationEnabled
                          ? 'Create Result Card'
                          : 'Create Result is currently OFF (Super Admin control)'
                      }
                      className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        resultCreationEnabled
                          ? 'bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b]'
                          : 'bg-red-500/90 hover:bg-red-600 text-white'
                      }`}
                    >
                      {resultCreationEnabled ? (
                        <Plus className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      {resultCreationEnabled ? 'Create Result' : 'Create Result OFF'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSibaqMenuOpen(true)}
                    aria-label="Open Quick Sections Menu"
                    title="All Sections"
                    className="w-10 h-10 rounded-full border-2 border-[#e5a91f] hover:bg-[#e5a91f]/20 flex items-center justify-center transition-transform hover:scale-105 cursor-pointer shrink-0"
                  >
                    <span className="grid grid-cols-2 gap-1 rotate-45">
                      <span className="w-1.5 h-1.5 bg-white block" />
                      <span className="w-1.5 h-1.5 bg-white block" />
                      <span className="w-1.5 h-1.5 bg-white block" />
                      <span className="w-1.5 h-1.5 bg-[#e5a91f] block" />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Workspace Viewport */}
        <main className="flex-1 px-3 sm:px-5 lg:px-5 xl:px-6 py-3.5 sm:py-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8 max-w-[1440px] w-full mx-auto min-w-0">
          {activeTab === 'dashboard' && (
            <DashboardView
              authUser={authUser}
              students={students}
              teachers={teachers}
              classes={classes}
              results={results}
              attendance={attendance}
              teacherAttendance={teacherAttendance}
              exams={exams}
              settings={settings}
              classFees={classFees}
              studentFees={studentFees}
              erp={erp}
              modulePermissions={modulePermissions}
              seeding={seeding}
              onNavigate={handleNavigate}
              onCreateResult={handleCreateResult}
              onOpenResult={handleEditResult}
              onSeedSampleData={handleSeedSampleData}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'roles-permissions' &&
            (isSuperAdmin || hasUserPermission(authUser, 'manage_staff')) && (
              <RolesPermissionsView
                roles={erp.roles}
                staffAccounts={erp.staffAccounts}
                onRefreshData={refreshData}
              />
            )}

          {activeTab === 'staff-attendance' &&
            (isSuperAdmin ||
              hasAnyPermission(authUser, ['mark_attendance', 'manage_teachers', 'manage_staff'])) && (
              <StaffAttendancePageView
                authUser={authUser}
                teachers={teachers}
                staffAccounts={erp.staffAccounts}
                classAdmins={classAdmins}
                teacherAttendance={teacherAttendance}
                attendanceCorrections={erp.attendanceCorrections}
                settings={settings}
                onRefreshData={refreshData}
              />
            )}

          {activeTab === 'timetable' && (
            <TimetableView
              authUser={authUser}
              classes={classes}
              teachers={teachers}
              timetable={erp.timetable}
              onRefreshData={refreshData}
            />
          )}

          {activeTab === 'homework' && (
            <HomeworkView
              authUser={authUser}
              classes={classes}
              homework={erp.homework}
              onRefreshData={refreshData}
            />
          )}

          {activeTab === 'hostel' && hasUserPermission(authUser, 'manage_hostel') && (
            <HostelManagementView
              authUser={authUser}
              hostel={erp.hostel}
              students={students}
              staffAccounts={erp.staffAccounts}
              classes={classes}
              settings={settings}
              onRefreshData={refreshData}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'approvals' && (
            <ApprovalsCenterView
              authUser={authUser}
              approvalRules={erp.approvalRules}
              approvalRequests={erp.approvalRequests}
              attendanceCorrections={erp.attendanceCorrections}
              students={students}
              teachers={teachers}
              onRefreshData={refreshData}
            />
          )}

          {activeTabModuleDisabled && (
            <div className="rounded-3xl bg-white border border-amber-200 p-8 sm:p-12 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="font-display text-lg font-black text-[#0b245b]">
                Module Currently Disabled
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                Super Admin ne Settings &rarr; Permission se is module ko abhi OFF rakha hua hai.
              </p>
              <button
                type="button"
                onClick={() => handleSelectTab('dashboard')}
                className="px-5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          )}

          {!activeTabModuleDisabled && activeTab === 'results' && (
            <ResultsListView
              authUser={authUser}
              results={results}
              classes={classes}
              settings={settings}
              onCreateResult={handleCreateResult}
              onEditResult={handleEditResult}
              onDeleteResult={async (id) => {
                await deleteResultCardApi(id);
                await refreshData();
              }}
              onRecalculateRolls={async (className) => {
                const res = await recalculateRollNumbersApi(className);
                await refreshData();
                return res;
              }}
              resultsPublished={Boolean(modulePermissions?.studentResultPublished)}
              togglingResultPublish={togglingResultPublish}
              onToggleResultsPublished={
                canCreateOrManageResults ? handleToggleResultsPublished : undefined
              }
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'result-view' && (
            <ClasswiseResultView
              authUser={authUser}
              results={results}
              classes={classes}
              settings={settings}
              onEditResult={handleEditResult}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'grade' && (
            <GradeView
              authUser={authUser}
              results={results}
              classes={classes}
              onOpenResult={handleEditResult}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'result-maker' && (
            <ResultCardMaker
              authUser={authUser}
              editingResult={editingResult}
              prefillStudent={prefillStudent}
              students={students}
              results={results}
              classes={classes}
              exams={exams}
              settings={settings}
              onSave={async (existingId, payload) => {
                const { result } = await saveResultCardApi(existingId, payload);
                setEditingResult(result);
                await refreshData();
                return result;
              }}
              onDelete={async (id) => {
                await deleteResultCardApi(id);
                await refreshData();
              }}
              onNew={() => {
                setEditingResult(null);
                setPrefillStudent(null);
              }}
              onBackToList={() => setActiveTab('results')}
              onToggleResultCreation={isSuperAdmin ? handleToggleResultCreation : undefined}
              togglingResultCreation={togglingResultCreation}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              authUser={authUser}
              students={students}
              results={results}
              attendance={attendance}
              classes={classes}
              settings={settings}
              onSaveStudent={async (id, form) => {
                await saveStudentApi(id, form);
                await refreshData();
              }}
              onDeleteStudent={async (id) => {
                await deleteStudentApi(id);
                await refreshData();
              }}
              onBulkDeleteStudents={async (payload) => {
                const res = await bulkDeleteStudentsApi(payload);
                await refreshData();
                return res;
              }}
              onRefreshData={refreshData}
              onMakeResultForStudent={handleMakeResultForStudent}
              onEditResult={handleEditResult}
              hostel={erp.hostel}
              studentFees={studentFees}
              onOpenHostel={
                hasUserPermission(authUser, 'manage_hostel')
                  ? () => handleSelectTab('hostel')
                  : undefined
              }
            />
          )}

          {activeTab === 'teachers' && (
            <TeachersView
              authUser={authUser}
              teachers={teachers}
              staffAccounts={erp.staffAccounts}
              classAdmins={classAdmins}
              teacherAttendance={teacherAttendance}
              classes={classes}
              settings={settings}
              onSaveTeacher={async (id, form) => {
                await saveTeacherApi(id, form);
                await refreshData();
              }}
              onDeleteTeacher={async (id) => {
                await deleteTeacherApi(id);
                await refreshData();
              }}
              onRefreshData={refreshData}
              onOpenStaffModule={
                hasUserPermission(authUser, 'manage_staff')
                  ? () => handleSelectTab('staff')
                  : undefined
              }
            />
          )}

          {activeTab === 'student-users' && <StudentUsersView currentUser={authUser} />}

          {activeTab === 'teacher-documents' && <TeacherDocumentsView currentUser={authUser} />}

          {activeTab === 'profiles' && (
            <ProfilesDirectoryView
              authUser={authUser}
              students={students}
              teachers={teachers}
              staffAccounts={erp.staffAccounts}
              classAdmins={classAdmins}
              classes={classes}
              results={results}
              attendance={attendance}
              teacherAttendance={teacherAttendance}
              settings={settings}
              hostel={erp.hostel}
              studentFees={studentFees}
              isSuperAdmin={isSuperAdmin}
              onRefreshData={refreshData}
              onSaveTeacher={
                isSuperAdmin
                  ? async (id, form) => {
                      await saveTeacherApi(id, form);
                      await refreshData();
                    }
                  : undefined
              }
              onDeleteStudent={async (id) => {
                await deleteStudentApi(id);
                await refreshData();
              }}
              onDeleteTeacher={
                isSuperAdmin
                  ? async (id) => {
                      await deleteTeacherApi(id);
                      await refreshData();
                    }
                  : undefined
              }
              onOpenStudentsModule={() => handleSelectTab('students')}
              onOpenTeachersModule={() => handleSelectTab('teachers')}
              onOpenStaffModule={
                hasUserPermission(authUser, 'manage_staff')
                  ? () => handleSelectTab('staff')
                  : undefined
              }
              onMakeResultForStudent={handleMakeResultForStudent}
              onEditResult={handleEditResult}
              onOpenHostel={
                hasUserPermission(authUser, 'manage_hostel')
                  ? () => handleSelectTab('hostel')
                  : undefined
              }
            />
          )}

          {activeTab === 'videos' && (
            <SchoolVideosView authUser={authUser} classes={classes} />
          )}

          {activeTab === 'website-hub' && (
            <WebsiteHubAdminView
              authUser={authUser}
              classes={classes}
              schoolName={settings.schoolName}
              onOpenPortalSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'classes' && (
            <ClassesView
              authUser={authUser}
              classes={classes}
              students={students}
              teachers={teachers}
              classAdmins={classAdmins}
              results={results}
              onSaveClass={async (id, form) => {
                await saveClassApi(id, form);
                await refreshData();
              }}
              onDeleteClass={async (id) => {
                await deleteClassApi(id);
                await refreshData();
              }}
              onMakeResultForStudent={handleMakeResultForStudent}
            />
          )}

          {activeTab === 'subjects' &&
            (isSuperAdmin || hasAnyPermission(authUser, ['manage_school', 'manage_exams'])) && (
              <SubjectsView
                classes={classes}
                settings={settings}
                onRefreshData={refreshData}
              />
            )}

          {activeTab === 'syllabus' && (
            <SyllabusView
              authUser={authUser}
              classes={classes}
              teachers={teachers}
              settings={settings}
              syllabus={syllabus}
              onRefreshData={refreshData}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              authUser={authUser}
              attendanceRoster={attendanceRoster}
              classes={classes}
              attendance={attendance}
              teachers={teachers}
              teacherAttendance={teacherAttendance}
              settings={settings}
              onSaveAttendance={async (form) => {
                await saveAttendanceApi(form);
                await refreshData();
              }}
              onDeleteAttendance={async (id) => {
                await deleteAttendanceApi(id);
                await refreshData();
              }}
              onRefreshData={refreshData}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'examinations' && (
            <ExaminationsView
              authUser={authUser}
              exams={exams}
              settings={settings}
              onSaveExam={async (id, form) => {
                await saveExamApi(id, form);
                await refreshData();
              }}
              onDeleteExam={async (id) => {
                await deleteExamApi(id);
                await refreshData();
              }}
            />
          )}

          {activeTab === 'monthly-tests' && (
            <MonthlyTestReportsView
              authUser={authUser}
              settings={settings}
              classes={classes}
              students={students}
            />
          )}

          {activeTab === 'academic-calendar' && (
            <AcademicCalendarView
              authUser={authUser}
              settings={settings}
              initialSessions={erp.academicCalendars}
              onRefreshData={refreshData}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'online-admissions' &&
            (isSuperAdmin || hasAnyPermission(authUser, ['manage_students', 'manage_school'])) && (
              <OnlineAdmissionsAdminView
                authUser={authUser}
                isSuperAdmin={isSuperAdmin}
                hostel={erp.hostel}
                onRefreshData={refreshData}
              />
            )}

          {!activeTabModuleDisabled && activeTab === 'reports' && (
            <ReportsAnalyticsView
              authUser={authUser}
              settings={settings}
              portalSettings={portalSettings}
              classes={classes}
              students={students}
              teachers={teachers}
              teacherAttendance={teacherAttendance}
              exams={exams}
              results={results}
              attendance={attendance}
              logs={logs}
              classFees={classFees}
              studentFees={studentFees}
              onOpenResult={handleEditResult}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'rank-holders' &&
            (isSuperAdmin || hasUserPermission(authUser, 'manage_exams')) && (
              <RankHoldersView
                students={students}
                results={results}
                classes={classes}
                exams={exams}
                settings={settings}
                onOpenResult={handleEditResult}
                onOpenCertificate={(studentName, className) => {
                  setCertJumpTarget({ studentName, className });
                  setActiveTab('certificates');
                }}
              />
            )}

          {!activeTabModuleDisabled && activeTab === 'certificates' &&
            (isSuperAdmin || hasAnyPermission(authUser, ['manage_exams', 'manage_students'])) && (
              <CertificatesView
                students={students}
                results={results}
                classes={classes}
                exams={exams}
                settings={settings}
                portalSettings={portalSettings}
                initialStudentSearch={certJumpTarget?.studentName}
                initialClassName={certJumpTarget?.className}
              />
            )}

          {!activeTabModuleDisabled && activeTab === 'id-cards' &&
            (isSuperAdmin ||
              hasAnyPermission(authUser, ['manage_students', 'manage_teachers', 'manage_school', 'manage_exams', 'manage_hostel'])) && (
              <IdCardsView
                authUser={authUser}
                students={students}
                teachers={teachers}
                classes={classes}
                settings={settings}
                portalSettings={portalSettings}
                erp={erp}
                onRefreshData={refreshData}
              />
            )}

          {activeTab === 'activity-logs' && <ActivityLogsView logs={logs} />}

          {activeTab === 'settings' && (
            <SettingsDashboardView
              authUser={authUser}
              settings={settings}
              portalSettings={portalSettings}
              students={students}
              teachers={teachers}
              teacherAttendance={teacherAttendance}
              classes={classes}
              results={results}
              classFees={classFees}
              studentFees={studentFees}
              erp={erp}
              initialModule={settingsInitialModule}
              onClearInitialModule={() => setSettingsInitialModule(null)}
              logsCount={logs.length}
              modulePermissions={modulePermissions}
              onPermissionsChanged={handlePermissionsChanged}
              onNavigate={handleNavigate}
              onRefreshData={refreshData}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={authUser}
              teachers={teachers}
              onUpdateUserPhoto={(photoDataUrl) =>
                setAuthUser((prev) => (prev ? { ...prev, photoDataUrl } : prev))
              }
              onSignOut={handleSignOut}
            />
          )}

          {!activeTabModuleDisabled && activeTab === 'upload' && isSuperAdmin && (
            <ResultPdfUploadView
              classes={classes}
              results={results}
              resultCreationEnabled={resultCreationEnabled}
              onToggleResultCreation={handleToggleResultCreation}
              onOpenResult={handleEditResult}
              onRefreshData={refreshData}
            />
          )}

          {activeTab === 'super-admin' && isSuperAdmin && (
            <SuperAdminView
              authUser={authUser}
              settings={settings}
              classes={classes}
              classAdmins={classAdmins}
              onSaveSettings={async (form) => {
                await saveSchoolSettingsApi(form);
                await refreshData();
              }}
              onToggleResultCreation={handleToggleResultCreation}
              togglingResultCreation={togglingResultCreation}
              onSeedSampleData={handleSeedSampleData}
              onResetAllData={async () => {
                await resetAllDataApi();
                setEditingResult(null);
                setPrefillStudent(null);
                await refreshData();
              }}
              onRefreshData={refreshData}
              onOpenUpload={() => setActiveTab('upload')}
              onOpenRankHolders={() => setActiveTab('rank-holders')}
            />
          )}
        </main>

        {/* Fingerprint Security-Paper Institutional Footer (Desktop) */}
        <footer className="no-print hidden lg:block px-4 xl:px-6 pb-5 mt-auto">
          <div className="max-w-[1440px] mx-auto rounded-[22px] svn-security-paper border-2 border-[#0b245b]/15 shadow-xs text-[#0f1b33] px-5 xl:px-6 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white p-0.5 border-2 border-[#e5a91f] flex items-center justify-center shrink-0 overflow-hidden">
                {!logoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#0b245b]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-black text-[#0b245b] truncate">
                  {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
                </div>
                <div className="text-[11px] text-slate-600 font-medium truncate">
                  {settings.address} · Session {settings.defaultSession || '2026-27'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-slate-700 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectTab('dashboard')}
                className="hover:text-[#0b245b] transition-colors cursor-pointer"
              >
                Dashboard
              </button>
              {resultsModuleOn && (
                <button
                  type="button"
                  onClick={() => handleSelectTab('result-view')}
                  className="hover:text-[#0b245b] transition-colors cursor-pointer"
                >
                  Result View
                </button>
              )}
              <WhatsAppActionLink variant="footer" />
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Tab Bar (Crisp White + Logo Royal Navy Theme) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-4px_20px_rgba(11,36,91,0.06)]"
      >
        <div className={`grid ${mobileGridColsClass} h-[58px] items-center`}>
          {mobilePrimaryTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              activeTab === tab.id ||
              (tab.id === 'results' && activeTab === 'result-maker');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
                  isActive ? 'text-[#0b245b]' : 'text-slate-500 hover:text-[#0b245b]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                    isActive ? 'bg-[#0b245b]/12' : ''
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" />
                </span>
                <span
                  className={`text-[10px] leading-none mt-1 tracking-tight ${
                    isActive ? 'font-bold text-[#0b245b]' : 'font-medium'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSibaqMenuOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              sibaqMenuOpen ? 'text-[#0b245b]' : 'text-slate-500 hover:text-[#0b245b]'
            }`}
          >
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                sibaqMenuOpen ? 'bg-[#0b245b]/12' : ''
              }`}
            >
              <LayoutGrid className="w-[20px] h-[20px]" />
            </span>
            <span
              className={`text-[10px] leading-none mt-1 tracking-tight ${
                sibaqMenuOpen ? 'font-bold text-[#0b245b]' : 'font-medium'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Signature Sibaq Full-Portal Overlay Menu in Logo Royal Navy & Flame Gold */}
      {sibaqMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSibaqMenuOpen(false)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90dvh] rounded-t-[28px] sm:rounded-[30px] sibaq-hero-pattern text-white shadow-2xl border border-white/25 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile bottom-sheet drag handle affordance */}
            <div className="sm:hidden flex justify-center pt-2.5">
              <span className="w-10 h-1 rounded-full bg-white/35" />
            </div>
            <div className="px-5 sm:px-8 pt-3 sm:pt-6 pb-4 flex items-center justify-between gap-3 border-b border-white/15">
              <button
                type="button"
                onClick={() => handleSelectTab('profile')}
                className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                title="Open My Profile"
              >
                <div className="w-11 h-11 rounded-full border-2 border-[#e5a91f] bg-[#071940] text-white flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                  {authUser.photoDataUrl ? (
                    <img
                      src={authUser.photoDataUrl}
                      alt={authUser.classTeacherName || authUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserCircle2 className="w-6 h-6 text-[#e5a91f]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-black text-white truncate group-hover:text-[#fff1b8] transition-colors">
                    {settings.shortName || 'SV Gurukulam'}
                  </div>
                  <div className="text-xs text-[#fff1b8] font-semibold truncate">
                    {authUser.classTeacherName || authUser.name} · @{authUser.username} ·{' '}
                    {roleBadgeLabel}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSibaqMenuOpen(false)}
                aria-label="Close portal menu"
                className="w-10 h-10 rounded-full bg-[#e5a91f] text-[#0b245b] hover:bg-[#f2ba34] flex items-center justify-center transition-transform hover:rotate-90 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-7 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleNavItems.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive =
                    activeTab === item.id ||
                    (item.id === 'results' && activeTab === 'result-maker');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`group flex items-center justify-between gap-3 px-4 py-3 rounded-2xl transition-all cursor-pointer text-left ${
                        isActive
                          ? 'bg-[#e5a91f] text-[#0b245b] shadow-sm'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono-num text-[11px] font-extrabold shrink-0 ${
                            isActive ? 'text-[#0b245b]' : 'text-[#e5a91f]'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#0b245b]' : 'text-white/90'
                          }`}
                        />
                        <span className="font-display text-base font-extrabold truncate">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5 ${
                          isActive
                            ? 'bg-[#0b245b] text-white'
                            : 'bg-[#e5a91f] text-[#0b245b]'
                        }`}
                      >
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-5 sm:px-8 py-3.5 sm:py-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-4 border-t border-white/15 bg-[#071940]/60 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <PWAInstallButton variant="sheet" />
                <WhatsAppActionLink variant="menu" onClick={() => setSibaqMenuOpen(false)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {resultsModuleOn && (
                  <button
                    type="button"
                    onClick={handleCreateResult}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                      resultCreationEnabled
                        ? 'bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b]'
                        : 'bg-red-500/90 hover:bg-red-600 text-white'
                    }`}
                  >
                    {resultCreationEnabled ? (
                      <Plus className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    {resultCreationEnabled ? 'Create Result' : 'Create Result OFF'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <WhatsAppActionLink variant="floating" />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SchoolPortalApp />
    </ErrorBoundary>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Plus,
  Settings,
  Trophy,
  Upload,
  UserCircle2,
  Users,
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
  fetchSchoolBootstrap,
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
import { ActivityLogsView, ReportsView, SuperAdminView } from './components/AdminModules';
import { ResultPdfUploadView } from './components/ResultPdfUploadView';
import { SubjectsView } from './components/SubjectsView';
import { ClasswiseResultView } from './components/ClasswiseResultView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  superAdminOnly?: boolean;
}

const PORTAL_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: Upload, superAdminOnly: true },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'results', label: 'Results', icon: Trophy },
  { id: 'result-view', label: 'Result View', icon: FileSpreadsheet },
  { id: 'grade', label: 'Grade', icon: Award },
  { id: 'classes', label: 'Classes', icon: Building2 },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'subjects', label: 'Subjects', icon: BookMarked, superAdminOnly: true },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'examinations', label: 'Examinations', icon: ClipboardList },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'super-admin', label: 'Super Admin', icon: Settings, superAdminOnly: true },
  { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
  { id: 'profile', label: 'My Profile', icon: UserCircle2 },
];

function SchoolPortalApp() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [data, setData] = useState<SchoolBootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sibaqMenuOpen, setSibaqMenuOpen] = useState(false);
  const [logoErr, setLogoErr] = useState(false);

  const [editingResult, setEditingResult] = useState<ResultCardRecord | null>(null);
  const [prefillStudent, setPrefillStudent] = useState<StudentRecord | null>(null);

  const refreshData = useCallback(async () => {
    setLoadError(null);
    try {
      const snapshot = await fetchSchoolBootstrap();
      setData(snapshot);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load school data.');
    }
  }, []);

  useEffect(() => {
    if (!authUser) {
      setData(null);
      return;
    }
    setLoadingData(true);
    refreshData().finally(() => setLoadingData(false));
  }, [authUser, refreshData]);

  const handleSignOut = () => {
    setAuthToken(null);
    setAuthUser(null);
    setShowLogin(false);
    setData(null);
    setEditingResult(null);
    setPrefillStudent(null);
    setSibaqMenuOpen(false);
    setActiveTab('dashboard');
  };

  if (!authUser) {
    if (!showLogin) {
      return <HomeLanding onOpenLogin={() => setShowLogin(true)} />;
    }
    return (
      <AuthGate
        onBackToHome={() => setShowLogin(false)}
        onAuthenticated={(user) => {
          setAuthUser(user);
          setShowLogin(false);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  if (loadingData || !data) {
    return (
      <div className="min-h-screen sibaq-page-canvas flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-[28px] p-7 text-center max-w-sm w-full space-y-3 shadow-sm">
          {loadError ? (
            <>
              <div className="text-sm font-bold text-red-700">{loadError}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-5 py-2 rounded-full bg-[#e64e24] hover:bg-[#cf431b] text-white text-xs font-bold cursor-pointer"
              >
                Back to Sign In
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <div className="font-display text-xl font-black text-[#2b2b2b]">
                SV Gurukulam Portal
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#efefef] overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-[#e64e24] animate-pulse" />
              </div>
              <div className="text-xs font-semibold text-stone-500">Loading school portal...</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isSuperAdmin = authUser.role === 'super_admin';
  const visibleNavItems = PORTAL_NAV_ITEMS.filter(
    (item) => !item.superAdminOnly || isSuperAdmin
  );

  const mobilePrimaryTabs: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'results', label: 'Results', icon: Trophy },
    isSuperAdmin
      ? { id: 'upload', label: 'Upload', icon: Upload }
      : { id: 'result-view', label: 'View All', icon: FileSpreadsheet },
  ];

  const activeScreenTitle =
    activeTab === 'result-maker'
      ? editingResult
        ? 'Edit Result Card'
        : 'Create Result Card'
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
    setActiveTab(tab);
    setSibaqMenuOpen(false);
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
  } = data;

  return (
    <div className="min-h-screen sibaq-page-canvas text-[#2b2b2b] flex flex-col">
      {/* Mobile Sticky Compact Header (Sibaq White + Vermilion + 4-Diamond Trigger) */}
      <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/90 pt-safe">
        <div className="h-[52px] px-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectTab('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-white border-2 border-[#f3b91a] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="SV Gurukulam Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-4 h-4 text-[#e64e24]" />
              )}
            </div>
            <div className="text-left min-w-0">
              <div className="font-display text-sm font-black text-[#e64e24] leading-tight truncate">
                {activeScreenTitle}
              </div>
              <div className="text-[10px] font-semibold text-stone-500 leading-tight truncate">
                {settings.shortName || 'SV Gurukulam'} ·{' '}
                {isSuperAdmin ? 'Super Admin' : authUser.assignedClass}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="mobile-bar" />
            <button
              type="button"
              onClick={handleCreateResult}
              className="inline-flex items-center justify-center gap-1 min-h-[34px] px-3 rounded-full bg-[#e64e24] hover:bg-[#cf431b] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Result
            </button>
            <button
              type="button"
              onClick={() => setSibaqMenuOpen(true)}
              aria-label="Open Sibaq Portal Menu"
              className="w-9 h-9 rounded-full bg-[#e64e24] border-2 border-[#f3b91a] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <span className="grid grid-cols-2 gap-0.5 rotate-45">
                <span className="w-1.5 h-1.5 bg-white block" />
                <span className="w-1.5 h-1.5 bg-white block" />
                <span className="w-1.5 h-1.5 bg-white block" />
                <span className="w-1.5 h-1.5 bg-[#f3b91a] block" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Authentic Sibaq.in Framed Vermilion Top Header + Concave Page Title Notch (Desktop & Tablet) */}
      <div className="no-print hidden lg:block px-5 sm:px-7 pt-4">
        <div className="max-w-[1320px] mx-auto">
          <div className="relative rounded-[28px] sibaq-hero-pattern text-white overflow-hidden px-7 pt-12 pb-6">
            {/* Concave Top-Center White Cutout Notch with Active Page Name */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10">
              <div className="sibaq-header-notch px-9 h-10 flex items-center justify-center font-display text-base font-black tracking-tight whitespace-nowrap">
                {activeScreenTitle}
              </div>
            </div>

            <div className="flex items-center justify-between gap-6">
              {/* Left: Official School Crest + Brand Title */}
              <button
                type="button"
                onClick={() => handleSelectTab('dashboard')}
                className="flex items-center gap-3.5 text-left min-w-0 cursor-pointer group"
              >
                <div className="w-13 h-13 rounded-full bg-white p-1 border-2 border-[#f3b91a] flex items-center justify-center shrink-0 overflow-hidden shadow-xs group-hover:scale-105 transition-transform">
                  {!logoErr ? (
                    <img
                      src={SCHOOL_EMBLEM_URL}
                      alt="SV Gurukulam Logo"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoErr(true)}
                      className="w-full h-full object-contain rounded-full"
                    />
                  ) : (
                    <BookOpen className="w-6 h-6 text-[#e64e24]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-black text-white leading-tight truncate">
                    {settings.shortName || 'SV Gurukulam'}
                  </div>
                  <div className="text-xs text-[#fff1b8] font-semibold mt-0.5 truncate">
                    {isSuperAdmin ? 'Super Admin Portal' : `${authUser.assignedClass} Admin Portal`} ·{' '}
                    {authUser.classTeacherName || authUser.name} · Session{' '}
                    {settings.defaultSession || '2026-27'}
                  </div>
                </div>
              </button>

              {/* Right: Quick Action CTA + Sign Out + Signature 4-Diamond Amber Ring Menu Orb */}
              <div className="flex items-center gap-2.5 shrink-0">
                <PWAInstallButton variant="hero" />
                {activeTab !== 'result-maker' && (
                  <button
                    type="button"
                    onClick={handleCreateResult}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-[#f3b91a] hover:bg-[#ffca36] text-[#2b2b2b] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Create Result
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setSibaqMenuOpen(true)}
                  aria-label="Open All Portal Menus"
                  title="All Sections Menu"
                  className="w-11 h-11 rounded-full border-2 border-[#f7931e] hover:bg-[#f7931e]/25 flex items-center justify-center transition-transform hover:scale-105 cursor-pointer shrink-0"
                >
                  <span className="grid grid-cols-2 gap-1 rotate-45">
                    <span className="w-2 h-2 bg-white block" />
                    <span className="w-2 h-2 bg-white block" />
                    <span className="w-2 h-2 bg-white block" />
                    <span className="w-2 h-2 bg-[#f3b91a] block" />
                  </span>
                </button>
              </div>
            </div>

            {/* Integrated Sibaq Editorial Navigation Bar inside Framed Header */}
            <nav
              aria-label="Portal sections"
              className="mt-5 pt-4 border-t border-white/20 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
            >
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
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-white text-[#e64e24] shadow-xs'
                        : 'text-white/90 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#e64e24]' : 'text-[#fff1b8]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:px-7 lg:py-6 lg:pb-10 max-w-[1320px] w-full mx-auto min-w-0">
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
            seeding={seeding}
            onNavigate={setActiveTab}
            onCreateResult={handleCreateResult}
            onOpenResult={handleEditResult}
            onSeedSampleData={handleSeedSampleData}
          />
        )}

        {activeTab === 'results' && (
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
          />
        )}

        {activeTab === 'result-view' && (
          <ClasswiseResultView
            authUser={authUser}
            results={results}
            classes={classes}
            settings={settings}
            onEditResult={handleEditResult}
          />
        )}

        {activeTab === 'grade' && (
          <GradeView
            authUser={authUser}
            results={results}
            classes={classes}
            onOpenResult={handleEditResult}
          />
        )}

        {activeTab === 'result-maker' && (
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
          />
        )}

        {activeTab === 'students' && (
          <StudentsView
            authUser={authUser}
            students={students}
            results={results}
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
          />
        )}

        {activeTab === 'teachers' && (
          <TeachersView
            authUser={authUser}
            teachers={teachers}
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

        {activeTab === 'subjects' && isSuperAdmin && (
          <SubjectsView
            classes={classes}
            settings={settings}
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

        {activeTab === 'examinations' && (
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

        {activeTab === 'reports' && <ReportsView results={results} settings={settings} />}

        {activeTab === 'activity-logs' && <ActivityLogsView logs={logs} />}

        {activeTab === 'profile' && <ProfileView user={authUser} />}

        {activeTab === 'upload' && isSuperAdmin && (
          <ResultPdfUploadView
            classes={classes}
            results={results}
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
            onSeedSampleData={handleSeedSampleData}
            onResetAllData={async () => {
              await resetAllDataApi();
              setEditingResult(null);
              setPrefillStudent(null);
              await refreshData();
            }}
            onRefreshData={refreshData}
            onOpenUpload={() => setActiveTab('upload')}
          />
        )}
      </main>

      {/* Sibaq Rounded Charcoal Institutional Portal Footer (Desktop) */}
      <footer className="no-print hidden lg:block px-5 sm:px-7 pb-6 mt-auto">
        <div className="max-w-[1320px] mx-auto rounded-[24px] bg-[#2b2b2b] text-stone-300 px-7 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white p-0.5 border-2 border-[#f3b91a] flex items-center justify-center shrink-0 overflow-hidden">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="SV Gurukulam Logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-4 h-4 text-[#e64e24]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate">
                {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
              </div>
              <div className="text-[11px] text-stone-400 truncate">
                {settings.address} · Session {settings.defaultSession || '2026-27'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('dashboard')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('result-view')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Result View
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('profile')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              My Profile
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-[#f3b91a] font-bold hover:text-amber-200 transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Crisp White + Vermilion Sibaq Theme) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 pb-safe shadow-[0_-4px_20px_rgba(43,43,43,0.06)]"
      >
        <div className="grid grid-cols-5 h-[58px] items-center">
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
                  isActive ? 'text-[#e64e24]' : 'text-stone-500 hover:text-[#2b2b2b]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                    isActive ? 'bg-[#e64e24]/12' : ''
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" />
                </span>
                <span
                  className={`text-[10px] leading-none mt-1 tracking-tight ${
                    isActive ? 'font-bold text-[#e64e24]' : 'font-medium'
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
              sibaqMenuOpen ? 'text-[#e64e24]' : 'text-stone-500 hover:text-[#2b2b2b]'
            }`}
          >
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                sibaqMenuOpen ? 'bg-[#e64e24]/12' : ''
              }`}
            >
              <LayoutGrid className="w-[20px] h-[20px]" />
            </span>
            <span
              className={`text-[10px] leading-none mt-1 tracking-tight ${
                sibaqMenuOpen ? 'font-bold text-[#e64e24]' : 'font-medium'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Signature Sibaq Full-Portal Editorial Overlay Menu (Desktop & Mobile) */}
      {sibaqMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#1c1917]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSibaqMenuOpen(false)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[86vh] rounded-[30px] sibaq-hero-pattern text-white shadow-2xl border border-white/25 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header inside Sibaq Menu Overlay */}
            <div className="px-6 sm:px-8 pt-6 pb-4 flex items-center justify-between gap-4 border-b border-white/15">
              <div className="min-w-0">
                <div className="font-display text-xl font-black text-white truncate">
                  {settings.shortName || 'SV Gurukulam'}
                </div>
                <div className="text-xs text-[#fff1b8] font-semibold truncate">
                  {authUser.classTeacherName || authUser.name} · @{authUser.username} ·{' '}
                  {isSuperAdmin ? 'Super Admin' : `${authUser.assignedClass} Admin`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSibaqMenuOpen(false)}
                aria-label="Close portal menu"
                className="w-10 h-10 rounded-full bg-[#f3b91a] text-[#2b2b2b] hover:bg-[#ffca36] flex items-center justify-center transition-transform hover:rotate-90 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Numbered Sibaq Editorial Nav Grid */}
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
                          ? 'bg-[#f3b91a] text-[#2b2b2b] shadow-sm'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono-num text-[11px] font-extrabold shrink-0 ${
                            isActive ? 'text-[#e64e24]' : 'text-[#f3b91a]'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#2b2b2b]' : 'text-white/90'
                          }`}
                        />
                        <span className="font-display text-base font-extrabold truncate">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5 ${
                          isActive
                            ? 'bg-[#e64e24] text-white'
                            : 'bg-[#f3b91a] text-[#2b2b2b]'
                        }`}
                      >
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer Actions inside Sibaq Menu */}
            <div className="px-6 sm:px-8 py-4 border-t border-white/15 bg-black/15 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PWAInstallButton variant="sheet" />
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCreateResult}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#f3b91a] hover:bg-[#ffca36] text-[#2b2b2b] text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Result
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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

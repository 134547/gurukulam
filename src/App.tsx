import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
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

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'super-admin', label: 'Super Admin', icon: Settings, superAdminOnly: true },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: Upload, superAdminOnly: true },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'classes', label: 'Classes', icon: Building2 },
  { id: 'subjects', label: 'Subjects', icon: BookMarked, superAdminOnly: true },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'examinations', label: 'Examinations', icon: ClipboardList },
  { id: 'results', label: 'Results', icon: Trophy },
  { id: 'result-view', label: 'Result View', icon: FileSpreadsheet },
  { id: 'grade', label: 'Grade', icon: Award },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarLogoErr, setSidebarLogoErr] = useState(false);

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
      <div className="min-h-screen bg-[#f6f5f2] flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-3xl p-7 text-center max-w-sm w-full space-y-3 shadow-xs">
          {loadError ? (
            <>
              <div className="text-sm font-bold text-red-700">{loadError}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-xl bg-[#e64e24] hover:bg-[#cf431b] text-white text-xs font-bold cursor-pointer"
              >
                Back to Sign In
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <div className="font-display text-lg font-extrabold text-[#2b2b2b]">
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
  const visibleSidebarItems = SIDEBAR_ITEMS.filter(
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
      : { id: 'grade', label: 'Grade', icon: Award },
  ];

  const activeScreenTitle =
    activeTab === 'result-maker'
      ? editingResult
        ? 'Edit Result Card'
        : 'Create Result Card'
      : SIDEBAR_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard';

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
    setMobileMenuOpen(false);
  };

  const handleEditResult = (res: ResultCardRecord) => {
    setPrefillStudent(null);
    setEditingResult(res);
    setActiveTab('result-maker');
    setMobileMenuOpen(false);
  };

  const handleMakeResultForStudent = (stu: StudentRecord) => {
    setEditingResult(null);
    setPrefillStudent(stu);
    setActiveTab('result-maker');
    setMobileMenuOpen(false);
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
    <div className="min-h-screen bg-[#f6f5f2] flex">
      {/* Desktop Warm Charcoal Left Sidebar with Sibaq Vermilion & Gold Accents */}
      <aside className="no-print hidden lg:flex lg:sticky top-0 left-0 z-40 h-screen w-[244px] shrink-0 bg-[#1c1917] text-stone-300 flex-col justify-between border-r border-stone-800">
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Lockup */}
          <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2 bg-[#e64e24] sibaq-hero-pattern">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white p-0.5 border-2 border-[#f3b91a] flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                {!sidebarLogoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    onError={() => setSidebarLogoErr(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-5 h-5 text-[#e64e24]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold text-white truncate">
                  {settings.shortName || 'SV Gurukulam'}
                </div>
                <div className="text-[11px] text-[#fff2c2] font-semibold truncate">
                  {isSuperAdmin ? 'Super Admin' : `${authUser.assignedClass} Admin`}
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Links — Sibaq Circular Arrow Active Motif */}
          <nav className="p-2.5 space-y-1 overflow-y-auto flex-1">
            {visibleSidebarItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id ||
                (item.id === 'results' && activeTab === 'result-maker');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#e64e24] text-white font-bold shadow-xs'
                      : 'text-stone-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#f3b91a]' : ''}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isActive && (
                    <span className="w-5 h-5 rounded-full bg-[#f3b91a] text-[#2b2b2b] flex items-center justify-center shrink-0">
                      <svg className="w-3 h-3" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 10h9M10.5 6l4 4-4 4" />
                      </svg>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Logged-in User, Install App & Sign Out Footer */}
        <div className="p-3 border-t border-white/10 space-y-2 bg-[#161412]">
          <div className="px-1">
            <div className="text-xs font-bold text-white truncate">
              {authUser.classTeacherName || authUser.name}
            </div>
            <div className="text-[11px] text-stone-400 truncate">
              @{authUser.username} · {settings.defaultSession || '2026-27'}
            </div>
          </div>
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-[#e64e24] text-xs font-bold text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Native-Style Mobile App Top Bar */}
        <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/90 pt-safe">
          <div className="h-[52px] px-3.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-white border-2 border-[#f3b91a] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                {!sidebarLogoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    onError={() => setSidebarLogoErr(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#e64e24]" />
                )}
              </div>
              <div className="text-left min-w-0">
                <div className="font-display text-sm font-extrabold text-[#2b2b2b] leading-tight truncate">
                  {activeScreenTitle}
                </div>
                <div className="text-[10px] font-medium text-stone-500 leading-tight truncate">
                  {settings.shortName || 'SV Gurukulam'} · {isSuperAdmin ? 'Super Admin' : authUser.assignedClass}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton variant="mobile-bar" />
              <button
                type="button"
                onClick={handleCreateResult}
                className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-xl bg-[#e64e24] hover:bg-[#cf431b] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Result
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:p-7 lg:pb-7 max-w-[1360px] w-full mx-auto min-w-0">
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
      </div>

      {/* Native-Style Mobile App Bottom Tab Bar */}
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
                onClick={() => {
                  setActiveTab(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
                  isActive ? 'text-[#e64e24]' : 'text-stone-500 hover:text-[#2b2b2b]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-9 h-7 rounded-xl transition-colors ${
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
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
              mobileMenuOpen ? 'text-[#e64e24]' : 'text-stone-500 hover:text-[#2b2b2b]'
            }`}
          >
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-xl transition-colors ${
                mobileMenuOpen ? 'bg-[#e64e24]/12' : ''
              }`}
            >
              <LayoutGrid className="w-[20px] h-[20px]" />
            </span>
            <span
              className={`text-[10px] leading-none mt-1 tracking-tight ${
                mobileMenuOpen ? 'font-bold text-[#e64e24]' : 'font-medium'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile App Launcher Bottom Sheet */}
      {mobileMenuOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] rounded-t-3xl bg-white shadow-2xl flex flex-col overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-3 pb-3 px-5 flex flex-col items-center border-b border-stone-100 bg-[#f6f5f2]">
              <div className="w-10 h-1.5 rounded-full bg-stone-300 mb-3" />
              <div className="w-full flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold text-[#2b2b2b] truncate">
                    {authUser.classTeacherName || authUser.name}
                  </div>
                  <div className="text-xs text-stone-500 truncate">
                    @{authUser.username} · {isSuperAdmin ? 'Super Admin' : `${authUser.assignedClass} Admin`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white border border-stone-200 text-stone-600 cursor-pointer"
                  aria-label="Close app menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-3 gap-2.5">
                {visibleSidebarItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    activeTab === item.id ||
                    (item.id === 'results' && activeTab === 'result-maker');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center gap-2 min-h-[78px] p-2.5 rounded-2xl border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#e64e24] border-[#e64e24] text-white'
                          : 'bg-[#f6f5f2] border-stone-200/80 text-[#2b2b2b] hover:bg-[#efefef]'
                      }`}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#f3b91a]' : 'text-[#e64e24]'}`} />
                      <span className="text-[11px] font-bold text-center leading-tight line-clamp-1">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 pt-2 border-t border-stone-100 space-y-2.5 bg-white">
              <PWAInstallButton variant="sheet" />
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-[#f6f5f2] hover:bg-[#efefef] text-xs font-bold text-[#2b2b2b] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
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

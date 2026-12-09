import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Trophy,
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

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  superAdminOnly?: boolean;
}

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'super-admin', label: 'Super Admin', icon: Settings, superAdminOnly: true },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'classes', label: 'Classes', icon: Building2 },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'examinations', label: 'Examinations', icon: ClipboardList },
  { id: 'results', label: 'Results', icon: Trophy },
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
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-center max-w-sm w-full space-y-3">
          {loadError ? (
            <>
              <div className="text-sm font-bold text-red-700">{loadError}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-lg bg-[#0e2a82] text-white text-xs font-bold cursor-pointer"
              >
                Back to Sign In
              </button>
            </>
          ) : (
            <div className="text-sm font-semibold text-slate-600">Loading school portal...</div>
          )}
        </div>
      </div>
    );
  }

  const isSuperAdmin = authUser.role === 'super_admin';
  const visibleSidebarItems = SIDEBAR_ITEMS.filter(
    (item) => !item.superAdminOnly || isSuperAdmin
  );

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
    <div className="min-h-screen bg-[#f4f6fa] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Dark Navy/Charcoal Left Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-[236px] shrink-0 bg-[#111319] text-slate-300 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Lockup */}
          <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                {!sidebarLogoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="SV Gurukulam Logo"
                    referrerPolicy="no-referrer"
                    onError={() => setSidebarLogoErr(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                ) : (
                  <BookOpen className="w-5 h-5 text-[#1d399c]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {settings.shortName || 'SV Gurukulam'}
                </div>
                <div className="text-[11px] text-amber-300 font-semibold truncate">
                  {isSuperAdmin ? 'Super Admin' : `${authUser.assignedClass} Admin`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Links */}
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
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#12308f] text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Logged-in User & Sign Out Footer */}
        <div className="p-3 border-t border-white/10 space-y-2.5">
          <div className="px-1">
            <div className="text-xs font-bold text-white truncate">
              {authUser.classTeacherName || authUser.name}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              @{authUser.username} · {settings.defaultSession || '2026-27'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header Bar */}
        <header className="no-print lg:hidden bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            aria-label="Open Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            {!sidebarLogoErr && (
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="SV Gurukulam Logo"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-contain bg-white border border-slate-200 shrink-0"
              />
            )}
            <span className="font-bold text-slate-900 text-sm truncate">
              {settings.shortName || 'SV Gurukulam'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCreateResult}
            className="text-xs font-bold text-[#0e2a82] px-2.5 py-1.5 rounded-lg bg-blue-50"
          >
            + Result
          </button>
        </header>

        <main className="flex-1 p-5 sm:p-7 max-w-[1360px] w-full mx-auto">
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
            />
          )}
        </main>
      </div>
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

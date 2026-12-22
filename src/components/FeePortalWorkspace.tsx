import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  GraduationCap,
  IndianRupee,
  LogOut,
  Menu,
  Receipt,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  AuthUser,
  ClassFeeConfig,
  ResultCardRecord,
  SCHOOL_EMBLEM_URL,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
} from '../types/school';
import type { HostelModuleData } from '../types/erp';
import type { SchoolFeeModuleData } from '../types/schoolFee';
import { FEE_NAV_ITEMS, FeesManagementSection, type SchoolFeeNavTab } from './FeesManagementSection';
import { StudentsView } from './AcademicModules';
import { ProfileView } from './ProfileView';
import { WhatsAppActionLink } from './WhatsAppActionLink';

type FeePortalSection = 'students' | 'profile' | SchoolFeeNavTab;

interface FeePortalWorkspaceProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
  results: ResultCardRecord[];
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  schoolFeeData?: SchoolFeeModuleData;
  hostel?: HostelModuleData;
  onRefreshData: () => Promise<void>;
  onSaveStudent: (
    id: string | null,
    data: Omit<StudentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
  onBulkDeleteStudents: (payload: {
    ids?: string[];
    deleteAll?: boolean;
    className?: string;
  }) => Promise<{ deletedCount: number }>;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
  onExitToSchoolPortal?: () => void;
}

export const FeePortalWorkspace: React.FC<FeePortalWorkspaceProps> = ({
  authUser,
  settings,
  classes,
  students,
  results,
  classFees,
  studentFees,
  schoolFeeData,
  hostel,
  onRefreshData,
  onSaveStudent,
  onDeleteStudent,
  onBulkDeleteStudents,
  onUserUpdated,
  onSignOut,
  onExitToSchoolPortal,
}) => {
  const [activeSection, setActiveSection] = useState<FeePortalSection>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoErr, setLogoErr] = useState(false);

  const isSuperAdmin =
    authUser.role === 'super_admin' || Boolean(authUser.isDirectorOrPrincipal);

  const effectiveSelectedStudentId = useMemo(() => {
    if (selectedStudentId && students.some((s) => s.id === selectedStudentId)) {
      return selectedStudentId;
    }
    return students[0]?.id || '';
  }, [selectedStudentId, students]);

  const activeTitle = useMemo(() => {
    if (activeSection === 'students') return 'Students & Admissions';
    if (activeSection === 'profile') return 'My Account & Password';
    return FEE_NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Fee Dashboard';
  }, [activeSection]);

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name);
      }),
    [students]
  );

  const handleSelectSection = (next: FeePortalSection) => {
    setActiveSection(next);
    setMobileNavOpen(false);
  };

  const handleJumpStudentLedger = (studentId: string) => {
    if (!studentId) return;
    setSelectedStudentId(studentId);
    setActiveSection('student-ledger');
    setMobileNavOpen(false);
  };

  const handleJumpCombinedBill = (studentId: string) => {
    if (!studentId) return;
    setSelectedStudentId(studentId);
    setActiveSection('combined-bill');
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0f2042] text-slate-200 select-none">
      {/* Sidebar Brand Header */}
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white p-0.5 border border-[#e5a91f] flex items-center justify-center shrink-0 overflow-hidden">
            {!logoErr ? (
              <img
                src={SCHOOL_EMBLEM_URL}
                alt={settings.shortName || 'School Crest'}
                referrerPolicy="no-referrer"
                onError={() => setLogoErr(true)}
                className="w-full h-full object-contain rounded-full"
              />
            ) : (
              <IndianRupee className="w-4 h-4 text-[#0b245b]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate">
              {settings.shortName || settings.schoolName}
            </div>
            <div className="text-[11px] text-[#fff1b8]/90 truncate">
              Fee Control Dashboard
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Sections matching screenshot structure */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div>
          <div className="px-2.5 pb-1.5 text-[10px] font-bold tracking-wider uppercase text-slate-400">
            Admissions
          </div>
          <button
            type="button"
            onClick={() => handleSelectSection('students')}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === 'students'
                ? 'bg-emerald-600 text-white font-bold shadow-xs'
                : 'text-slate-200/90 hover:bg-white/10 hover:text-white font-medium'
            }`}
          >
            <GraduationCap
              className={`w-4 h-4 shrink-0 ${
                activeSection === 'students' ? 'text-white' : 'text-slate-400'
              }`}
            />
            <span className="truncate">Students &amp; Admissions</span>
          </button>
        </div>

        <div>
          <div className="px-2.5 pb-1.5 text-[10px] font-bold tracking-wider uppercase text-slate-400">
            Fee Management
          </div>
          <nav className="space-y-0.5">
            {FEE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-emerald-600 text-white font-bold shadow-xs'
                      : 'text-slate-200/90 hover:bg-white/10 hover:text-white font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Profile & Session Actions */}
      <div className="p-3 border-t border-white/10 space-y-2 bg-[#0b1834]">
        <button
          type="button"
          onClick={() => handleSelectSection('profile')}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
            activeSection === 'profile'
              ? 'bg-white/15 text-white'
              : 'hover:bg-white/10 text-slate-200'
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-[#e5a91f] text-[#0f2042] flex items-center justify-center shrink-0 font-black text-xs overflow-hidden">
            {authUser.photoDataUrl ? (
              <img
                src={authUser.photoDataUrl}
                alt={authUser.name}
                className="w-full h-full object-cover"
              />
            ) : (
              (authUser.name || authUser.username || 'F').slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{authUser.name}</div>
            <div className="text-[11px] text-slate-400 truncate">
              @{authUser.username} · {authUser.designation || 'Fee Controller'}
            </div>
          </div>
          <UserCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <div className="flex items-center gap-1.5">
          <WhatsAppActionLink variant="banner" className="flex-1 justify-center" />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {isSuperAdmin && onExitToSchoolPortal && (
          <button
            type="button"
            onClick={onExitToSchoolPortal}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#e5a91f]" />
            <span>Open Full School Portal</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f6f8fc] text-slate-900">
      {/* Desktop Fixed Left Dark-Navy Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/60 backdrop-blur-xs flex print:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="w-[min(280px,84vw)] h-full shadow-2xl pt-safe pb-safe bg-[#0f2042]" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-clip">
        {/* Clean Single-Row Contextual Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-6 pt-safe print:hidden">
          <div className="h-14 flex items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open Fee Menu"
                className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 truncate">
                  <span className="hidden sm:inline text-slate-500 font-medium">Fee Portal</span>
                  <span className="hidden sm:inline text-slate-300">/</span>
                  <span className="truncate">{activeTitle}</span>
                </div>
                <div className="text-[11px] text-slate-500 truncate tabular-nums">
                  {settings.shortName || settings.schoolName} · {students.length} Students ·{' '}
                  {schoolFeeData?.settings.defaultSession || settings.defaultSession || '2026-27'}
                </div>
              </div>
            </div>

            {/* Student-Wise Quick Jump Control + Primary Quick Bill */}
            <div className="flex items-center gap-2 shrink-0">
              {sortedStudents.length > 0 && (
                <div className="hidden md:flex items-center gap-1.5">
                  <select
                    value={effectiveSelectedStudentId}
                    onChange={(e) => handleJumpStudentLedger(e.target.value)}
                    aria-label="Jump to Student Fee Ledger"
                    className="h-9 max-w-[230px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0f2042]"
                  >
                    {sortedStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.className} · {s.admissionNo || `Roll ${s.rollNo}`})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleJumpStudentLedger(effectiveSelectedStudentId)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0f2042] hover:bg-[#193264] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#e5a91f]" />
                    <span>Ledger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpCombinedBill(effectiveSelectedStudentId)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Single Bill</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onSignOut}
                className="lg:hidden inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Quick Student Jump Bar */}
          {sortedStudents.length > 0 && (
            <div className="md:hidden pb-2.5 flex items-center gap-1.5">
              <select
                value={effectiveSelectedStudentId}
                onChange={(e) => handleJumpStudentLedger(e.target.value)}
                aria-label="Select Student"
                className="flex-1 min-w-0 h-10 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0f2042]"
              >
                {sortedStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.className})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleJumpStudentLedger(effectiveSelectedStudentId)}
                className="inline-flex items-center justify-center gap-1 h-10 px-3 rounded-lg bg-[#0f2042] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#e5a91f]" />
                Ledger
              </button>
              <button
                type="button"
                onClick={() => handleJumpCombinedBill(effectiveSelectedStudentId)}
                className="inline-flex items-center justify-center gap-1 h-10 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Receipt className="w-3.5 h-3.5" />
                Bill
              </button>
            </div>
          )}
        </header>

        {/* Workspace Content Body */}
        <main className="flex-1 p-3 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] max-w-[1380px] w-full mx-auto min-w-0">
          {activeSection === 'students' ? (
            <StudentsView
              authUser={authUser}
              students={students}
              results={results}
              classes={classes}
              settings={settings}
              onSaveStudent={onSaveStudent}
              onDeleteStudent={async (id) => {
                await onDeleteStudent(id);
              }}
              onBulkDeleteStudents={onBulkDeleteStudents}
              onRefreshData={onRefreshData}
              onMakeResultForStudent={() => {}}
              onEditResult={() => {}}
              hostel={hostel}
              studentFees={studentFees}
              hideResultActions
              onOpenFeeLedger={(stu) => handleJumpStudentLedger(stu.id)}
              onOpenCombinedFeeBill={(stu) => handleJumpCombinedBill(stu.id)}
            />
          ) : activeSection === 'profile' ? (
            <ProfileView
              user={authUser}
              onUpdateUserPhoto={(photoDataUrl) =>
                onUserUpdated({ ...authUser, photoDataUrl })
              }
            />
          ) : (
            <FeesManagementSection
              students={students}
              classes={classes}
              classFees={classFees}
              studentFees={studentFees}
              schoolFeeData={schoolFeeData}
              settings={settings}
              onRefreshData={onRefreshData}
              controlledTab={activeSection}
              onTabChange={(tab) => setActiveSection(tab)}
              controlledStudentId={effectiveSelectedStudentId}
              onSelectStudentId={setSelectedStudentId}
              hideSidebar
            />
          )}
        </main>
      </div>
    </div>
  );
};

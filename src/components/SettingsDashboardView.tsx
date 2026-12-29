import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  ArrowLeft,
  Award,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  Bus,
  Calendar,
  CalendarCheck,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CloudDownload,
  Edit3,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  Lock,
  Palette,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AuthUser,
  ClassFeeConfig,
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
import { ErpBootstrapPayload, hasUserPermission, isSuperDesignation } from '../types/erp';
import {
  mergePortalSettingsWithDefaults,
  PORTAL_SETTINGS_MODULES,
  PortalSettingsConfig,
  SENSITIVE_SETTINGS_MODULES,
  SettingsCategory,
  SettingsModuleKey,
} from '../types/portalSettings';
import {
  fetchSchoolBackupApi,
  resetPortalSettingsApi,
  savePortalSettingsApi,
} from '../services/apiClient';
import { SettingsCorePanels } from './settings/SettingsCorePanels';
import { SettingsOpsPanels } from './settings/SettingsOpsPanels';
import { StaffManagementView } from './StaffManagementView';
import { AcademicCalendarView } from './AcademicCalendarView';
import { ModulePermissionsPanel } from './settings/ModulePermissionsPanel';
import { MODULE_PERMISSION_LIST, type StoredModulePermissions } from '../types/modulePermissions';

interface SettingsDashboardViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  portalSettings?: PortalSettingsConfig;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  teacherAttendance?: TeacherAttendanceRecord[];
  classes: SchoolClass[];
  results: ResultCardRecord[];
  classFees?: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  erp?: ErpBootstrapPayload;
  initialModule?: SettingsModuleKey | null;
  onClearInitialModule?: () => void;
  logsCount: number;
  modulePermissions?: StoredModulePermissions | null;
  onPermissionsChanged?: (next: StoredModulePermissions) => void;
  onNavigate: (tab: NavTab) => void;
  onRefreshData: () => Promise<void>;
}

const MODULE_ICON_MAP: Record<
  SettingsModuleKey,
  React.ComponentType<{ className?: string }>
> = {
  general: Building2,
  academic: GraduationCap,
  userRole: Users,
  attendance: CalendarCheck,
  feesPayment: Wallet,
  examination: ClipboardCheck,
  timetable: Clock,
  notification: Bell,
  parentStudent: UserCheck,
  transport: Bus,
  hostel: BedDouble,
  library: BookOpen,
  homework: FileText,
  certificate: Award,
  documentFile: FolderOpen,
  appearance: Palette,
  calendarHoliday: Calendar,
  backupRecovery: CloudDownload,
  securityPrivacy: ShieldCheck,
  systemActivity: Activity,
};

const CORE_MODULE_KEYS = new Set<SettingsModuleKey>([
  'general',
  'academic',
  'userRole',
  'attendance',
  'feesPayment',
  'examination',
  'timetable',
  'notification',
  'parentStudent',
  'transport',
]);

const SENSITIVE_SET = new Set<SettingsModuleKey>(SENSITIVE_SETTINGS_MODULES);

const SCHOOL_SETTINGS_MODULES = PORTAL_SETTINGS_MODULES.filter(
  (mod) => mod.key !== 'feesPayment'
);

const CATEGORIES: Array<'ALL' | SettingsCategory> = [
  'ALL',
  'Core Admin',
  'Academics & Exams',
  'Finance & Ops',
  'System & Security',
];

export const SettingsDashboardView: React.FC<SettingsDashboardViewProps> = ({
  authUser,
  settings,
  portalSettings,
  students,
  teachers,
  teacherAttendance = [],
  classes,
  results,
  classFees = [],
  studentFees = [],
  erp,
  initialModule = null,
  onClearInitialModule,
  logsCount,
  modulePermissions = null,
  onPermissionsChanged,
  onNavigate,
  onRefreshData,
}) => {
  const isSuperAdmin =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation);
  const canManageStaff = isSuperAdmin || hasUserPermission(authUser, 'manage_staff');

  const canonicalSettings = useMemo(
    () => mergePortalSettingsWithDefaults(portalSettings, settings),
    [portalSettings, settings]
  );

  const [draft, setDraft] = useState<PortalSettingsConfig>(canonicalSettings);
  const [selectedModule, setSelectedModule] = useState<SettingsModuleKey | null>(
    initialModule && initialModule !== 'feesPayment' ? initialModule : null
  );
  const [showPermissionsView, setShowPermissionsView] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | SettingsCategory>('ALL');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [dirtyModules, setDirtyModules] = useState<Set<SettingsModuleKey>>(new Set());
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (initialModule) {
      if (initialModule !== 'feesPayment') {
        setShowPermissionsView(false);
        setSelectedModule(initialModule);
      }
      onClearInitialModule?.();
    }
  }, [initialModule, onClearInitialModule]);

  useEffect(() => {
    setDraft(canonicalSettings);
    setDirtyModules(new Set());
  }, [canonicalSettings]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  // RBAC permissions helpers
  const canViewModule = (key: SettingsModuleKey): boolean => {
    if (isSuperAdmin) return true;
    if (key === 'userRole' && canManageStaff) return true;
    return canonicalSettings.userRole.teacherViewableModules.includes(key);
  };

  const canEditModule = (key: SettingsModuleKey): boolean => {
    if (isSuperAdmin) return true;
    if (SENSITIVE_SET.has(key)) return false;
    return canonicalSettings.userRole.teacherEditableModules.includes(key);
  };

  const handlePatchSection = <K extends SettingsModuleKey>(
    key: K,
    patch: Partial<PortalSettingsConfig[K]>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
    setDirtyModules((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  // Client-side pre-validation before API call
  const validateBeforeSave = (key: SettingsModuleKey | 'all'): string | null => {
    if (key === 'all' || key === 'general') {
      if (!draft.general.schoolName.trim()) {
        return 'General Settings: Official School Name cannot be empty.';
      }
    }
    if (key === 'all' || key === 'academic') {
      if (!draft.academic.activeSession.trim()) {
        return 'Academic Settings: Active Session is required.';
      }
      if (
        draft.academic.minAttendanceForPromotion < 0 ||
        draft.academic.minAttendanceForPromotion > 100
      ) {
        return 'Academic Settings: Minimum Attendance % must be between 0 and 100.';
      }
    }
    if (key === 'all' || key === 'examination') {
      const totalWeight =
        draft.examination.unitTestWeightage +
        draft.examination.halfYearlyWeightage +
        draft.examination.finalExamWeightage;
      if (Math.round(totalWeight) !== 100) {
        return `Examination Settings: Exam weightages currently total ${totalWeight}%. They must equal 100%.`;
      }
    }
    if (key === 'all' || key === 'securityPrivacy') {
      if (draft.securityPrivacy.minPasswordLength < 6 || draft.securityPrivacy.minPasswordLength > 32) {
        return 'Security Settings: Minimum password length must be between 6 and 32.';
      }
    }
    return null;
  };

  const handleSaveCurrentModule = async () => {
    if (!selectedModule) {
      await handleSaveAllChanges();
      return;
    }
    if (!canEditModule(selectedModule)) {
      showToast('error', 'Only authorized administrators can modify this settings module.');
      return;
    }
    const err = validateBeforeSave(selectedModule);
    if (err) {
      showToast('error', err);
      return;
    }
    setSaving(true);
    try {
      await savePortalSettingsApi({
        moduleKey: selectedModule,
        data: draft[selectedModule],
      });
      await onRefreshData();
      const meta = SCHOOL_SETTINGS_MODULES.find((m) => m.key === selectedModule);
      showToast(
        'success',
        `${meta ? `${meta.number}. ${meta.title}` : 'Settings'} saved permanently to database.`
      );
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchoolNameQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditModule('general')) {
      showToast('error', 'Only authorized administrators can update the school name.');
      return;
    }
    const err = validateBeforeSave('general');
    if (err) {
      showToast('error', err);
      return;
    }
    setSaving(true);
    try {
      await savePortalSettingsApi({
        moduleKey: 'general',
        data: draft.general,
      });
      await onRefreshData();
      showToast('success', `School name updated to "${draft.general.schoolName.trim()}" across the entire portal.`);
    } catch (e2) {
      showToast('error', e2 instanceof Error ? e2.message : 'Failed to save school name.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllChanges = async () => {
    if (!isSuperAdmin) {
      showToast('error', 'Open an assigned module to save your permitted changes.');
      return;
    }
    const err = validateBeforeSave('all');
    if (err) {
      showToast('error', err);
      return;
    }
    setSaving(true);
    try {
      await savePortalSettingsApi({
        moduleKey: 'all',
        settings: draft,
      });
      await onRefreshData();
      showToast('success', 'All School Portal Settings saved permanently to database.');
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelChanges = () => {
    if (selectedModule) {
      setDraft((prev) => ({
        ...prev,
        [selectedModule]: canonicalSettings[selectedModule],
      }));
      setDirtyModules((prev) => {
        const next = new Set(prev);
        next.delete(selectedModule);
        return next;
      });
      showToast('success', 'Unsaved edits discarded.');
    } else {
      setDraft(canonicalSettings);
      setDirtyModules(new Set());
      showToast('success', 'Reverted to last saved settings.');
    }
  };

  const handleResetModule = async () => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Principal / Super Admin can reset settings to defaults.');
      return;
    }
    setResetting(true);
    try {
      const target = selectedModule || 'all';
      await resetPortalSettingsApi(target);
      await onRefreshData();
      setConfirmReset(false);
      showToast(
        'success',
        selectedModule
          ? 'Module settings reset to factory defaults.'
          : 'All Settings modules reset to defaults.'
      );
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Failed to reset settings.');
    } finally {
      setResetting(false);
    }
  };

  const handleDownloadJsonBackup = async () => {
    if (!isSuperAdmin) return;
    setDownloadingBackup(true);
    try {
      const snapshot = await fetchSchoolBackupApi();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SV_Gurukulam_Backup_${todayIsoDate()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await onRefreshData();
      showToast('success', 'Full School JSON backup downloaded.');
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Backup download failed.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleDownloadExcelBackup = () => {
    if (!isSuperAdmin) return;
    setDownloadingBackup(true);
    try {
      const wb = XLSX.utils.book_new();
      const wsStudents = XLSX.utils.json_to_sheet(
        students.map((s, idx) => ({
          SN: idx + 1,
          RollNo: s.rollNo,
          Name: s.name,
          Class: s.className,
          Section: s.section,
          AdmissionNo: s.admissionNo,
          FatherName: s.fatherName,
          MotherName: s.motherName,
          Phone: s.phone,
          Gender: s.gender,
          Status: s.status,
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsStudents, 'Students');

      const wsTeachers = XLSX.utils.json_to_sheet(
        teachers.map((t, idx) => ({
          SN: idx + 1,
          Name: t.name,
          Designation: t.designation,
          AssignedClass: t.assignedClass,
          Phone: t.phone,
          Email: t.email,
          Status: t.status,
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsTeachers, 'Teachers');

      const wsResults = XLSX.utils.json_to_sheet(
        results.map((r, idx) => ({
          SN: idx + 1,
          RollNo: r.rollNo,
          Student: r.studentName,
          Class: r.className,
          Exam: r.examName,
          Obtained: r.totalObtained,
          Max: r.totalMax,
          Percentage: r.percentage,
          Grade: r.grade,
          Status: r.status,
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsResults, 'Results');

      const wsFees = XLSX.utils.json_to_sheet(
        classFees.map((c, idx) => ({
          SN: idx + 1,
          Class: c.className,
          MonthlyFee: c.monthlyFee,
          AnnualFee: c.annualFee,
          TotalFee: c.totalFee,
          Notes: c.notes || '',
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsFees, 'Class Fees');

      const wsStudentFees = XLSX.utils.json_to_sheet(
        studentFees.map((sf, idx) => ({
          SN: idx + 1,
          StudentId: sf.studentId,
          PaidAmount: sf.paidAmount,
          Discount: sf.discount,
          CustomTotalFee: sf.customTotalFee ?? '',
          PaymentsCount: sf.payments.length,
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsStudentFees, 'Student Fees');

      XLSX.writeFile(wb, `SV_Gurukulam_Full_Backup_${todayIsoDate()}.xlsx`);
      showToast('success', 'Full School Excel (.xlsx) backup downloaded.');
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Excel backup export failed.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  // Filtered settings modules for dashboard grid
  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SCHOOL_SETTINGS_MODULES.filter((mod) => {
      if (categoryFilter !== 'ALL' && mod.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = `${mod.number} ${mod.title} ${mod.subtitle} ${mod.category} ${mod.keywords.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, categoryFilter]);

  const activeMeta = selectedModule
    ? SCHOOL_SETTINGS_MODULES.find((m) => m.key === selectedModule) ?? null
    : null;
  const activeCanEdit = selectedModule ? canEditModule(selectedModule) : isSuperAdmin;
  const hasUnsaved = dirtyModules.size > 0;

  return (
    <div className="space-y-5">
      {/* Breadcrumb Bar: Dashboard > Settings [> Module] */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0b245b] transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            Dashboard
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => {
              setSelectedModule(null);
              setShowPermissionsView(false);
              setConfirmReset(false);
            }}
            className={`transition-colors cursor-pointer ${
              selectedModule || showPermissionsView
                ? 'text-slate-600 hover:text-[#0b245b]'
                : 'text-[#0b245b] font-extrabold'
            }`}
          >
            Settings
          </button>
          {showPermissionsView && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[#0b245b] font-extrabold">Permission</span>
            </>
          )}
          {activeMeta && !showPermissionsView && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[#0b245b] font-extrabold">
                {activeMeta.number}. {activeMeta.title}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canonicalSettings.updatedAt && (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Last saved: {canonicalSettings.updatedAt}
              {canonicalSettings.updatedBy ? ` by ${canonicalSettings.updatedBy}` : ''}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
              isSuperAdmin
                ? 'bg-[#0b245b] text-[#e5a91f]'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            {isSuperAdmin
              ? `${authUser.designation || 'Super Admin'} · Full Access`
              : `${authUser.assignedClass} Teacher`}
          </span>
        </div>
      </div>

      {/* Inline Toast Feedback Banner */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 shadow-xs ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* VIEW 0: SUPER ADMIN MODULE PERMISSIONS (12 ON/OFF SWITCHES + RESULT PUBLISH) */}
      {showPermissionsView && (
        <div className="space-y-5">
          <div className="no-print rounded-[24px] bg-[#0b245b] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowPermissionsView(false)}
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-[#e5a91f] hover:text-[#0b245b] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Back to Settings Dashboard"
                aria-label="Back to Settings Dashboard"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-black text-white leading-tight">
                  Permission &amp; Module Controls
                </h2>
                <p className="text-xs text-[#fff1b8] mt-0.5">
                  Role &amp; Permission, Upload PDF, ID Card, Certificate, Rank Holder, Report, Approval, Grade, Result, Online Admission, Chat &amp; Examination
                </p>
              </div>
            </div>
          </div>

          <ModulePermissionsPanel
            isSuperAdmin={isSuperAdmin}
            initialState={modulePermissions}
            onPermissionsChanged={onPermissionsChanged}
          />
        </div>
      )}

      {/* VIEW 1: SETTINGS DASHBOARD (20 CLICKABLE CARDS) */}
      {!selectedModule && !showPermissionsView && (
        <div className="space-y-5">
          {/* Royal Navy & White Settings Dashboard Header (Matches Reference Design) */}
          <div className="rounded-[26px] sibaq-hero-pattern text-white p-5 sm:p-6 shadow-sm border border-white/15">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0 shadow-xs">
                  <Settings className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-xl sm:text-2xl font-black text-white leading-tight">
                    Settings Dashboard
                  </h1>
                  <p className="text-xs sm:text-sm text-[#fff1b8] font-medium mt-0.5">
                    Manage school administration, academic, hostel &amp; security configurations from one place
                  </p>
                </div>
              </div>

              <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search settings (e.g. Academic, 2FA, Hostel)..."
                    className="w-full min-h-[42px] pl-10 pr-8 py-2.5 rounded-full bg-white text-[#0f1b33] placeholder:text-slate-400 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#e5a91f]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {isSuperAdmin && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveAllChanges}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-xs"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'Saving...' : hasUnsaved ? 'Save Changes*' : 'Save Changes'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Super Admin Permission Section Launcher Card */}
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                setSelectedModule(null);
                setShowPermissionsView(true);
              }}
              className="w-full text-left rounded-[24px] bg-white border-2 border-[#e5a91f]/70 hover:border-[#0b245b] p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base sm:text-lg font-black text-[#0b245b]">
                      Permission (ON / OFF Controls)
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                      {modulePermissions
                        ? `${MODULE_PERMISSION_LIST.filter((m) => modulePermissions.permissions[m.key]).length}/${MODULE_PERMISSION_LIST.length} ON`
                        : `${MODULE_PERMISSION_LIST.length} Modules`}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        modulePermissions?.studentResultPublished
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      Result Publish: {modulePermissions?.studentResultPublished ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Role &amp; Permission, Upload PDF, ID Card, Certificate, Rank Holder, Report, Approval, Grade, Result, Online Admission, Chat &amp; Examination ko ON/OFF karein.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#0b245b] text-[#fff1b8] text-xs font-extrabold shrink-0">
                Manage Permissions
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          )}

          {/* Quick School Name & Portal Identity Editor (Synced across Header, Footer, Login, Report Cards & Certificates) */}
          <form
            onSubmit={handleSaveSchoolNameQuick}
            className="bg-white border border-slate-200 rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-[#0b245b] leading-tight">
                    School Name &amp; Portal Header Identity
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Edit &ldquo;{draft.general.schoolName || 'Swami Vivekanand Gurukulam Residential School'}&rdquo; — automatically syncs to portal header, footer, login page, report cards, certificates &amp; exports.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  setSelectedModule('general');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0b245b] hover:underline cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Full General Settings
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1.6fr_0.9fr_auto] gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                  Official School Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  disabled={!canEditModule('general')}
                  value={draft.general.schoolName}
                  onChange={(e) => handlePatchSection('general', { schoolName: e.target.value })}
                  placeholder="Swami Vivekanand Gurukulam Residential School"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-bold text-[#0f1b33] focus:outline-none focus:border-[#0b245b] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                  Short Brand Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  disabled={!canEditModule('general')}
                  value={draft.general.shortName}
                  onChange={(e) => handlePatchSection('general', { shortName: e.target.value })}
                  placeholder="SV Gurukulam"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-semibold text-[#0f1b33] focus:outline-none focus:border-[#0b245b] disabled:opacity-60"
                />
              </div>
              {canEditModule('general') && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5 text-[#e5a91f]" />
                  {saving ? 'Saving...' : 'Save Name'}
                </button>
              )}
            </div>
          </form>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORIES.map((cat) => {
                const active = categoryFilter === cat;
                const count =
                  cat === 'ALL'
                    ? SCHOOL_SETTINGS_MODULES.length
                    : SCHOOL_SETTINGS_MODULES.filter((m) => m.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0b245b] text-white shadow-2xs'
                        : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0b245b]/40 hover:text-[#0b245b]'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Settings' : cat} ({count})
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-bold text-slate-500 tabular-nums">
              Showing {filteredModules.length} of {SCHOOL_SETTINGS_MODULES.length} modules
            </div>
          </div>

          {/* Clickable Setting Cards Grid */}
          {filteredModules.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-[24px] py-12 px-4 text-center space-y-2">
              <div className="text-sm font-extrabold text-[#0b245b]">
                No settings module matched &ldquo;{searchQuery}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('ALL');
                }}
                className="px-4 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Show All Settings
              </button>
            </div>
          ) : (
            <div className="rounded-[28px] bg-[#eef1f6] p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {filteredModules.map((mod) => {
                  const Icon = MODULE_ICON_MAP[mod.key];
                  const viewable = canViewModule(mod.key);
                  const editable = canEditModule(mod.key);
                  const isDirty = dirtyModules.has(mod.key);

                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => {
                        if (!viewable) {
                          showToast(
                            'error',
                            `${mod.title} is restricted to Principal / Super Admin only.`
                          );
                          return;
                        }
                        setConfirmReset(false);
                        setSelectedModule(mod.key);
                      }}
                      className={`group text-left bg-white rounded-2xl p-4 border transition-all flex items-center justify-between gap-3 shadow-2xs ${
                        viewable
                          ? 'border-slate-200/90 hover:border-[#0b245b]/50 hover:shadow-md hover:-translate-y-0.5 cursor-pointer'
                          : 'border-slate-200/60 opacity-65 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-2xl ${mod.accentBg} ${mod.accentText} flex items-center justify-center shrink-0 transition-transform group-hover:scale-105`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] sm:text-sm font-extrabold text-[#0b245b] leading-snug truncate">
                            {mod.number}. {mod.shortTitle}
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                            {mod.subtitle}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            {!viewable ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700">
                                <Lock className="w-2.5 h-2.5" />
                                Principal Only
                              </span>
                            ) : !editable ? (
                              <span className="text-[10px] font-bold text-amber-700">
                                View Only
                              </span>
                            ) : isDirty ? (
                              <span className="text-[10px] font-extrabold text-emerald-700">
                                Unsaved changes
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400">
                                {mod.category}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 transition-transform ${
                          viewable
                            ? 'text-[#0b245b]/50 group-hover:text-[#0b245b] group-hover:translate-x-0.5'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: DETAILED SETTINGS MODULE PAGE */}
      {selectedModule && activeMeta && !showPermissionsView && (
        <div className="space-y-5">
          {/* Detail Top Header with Back, Reset, Cancel, Save Changes */}
          <div className="no-print rounded-[24px] bg-[#0b245b] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedModule(null);
                  setConfirmReset(false);
                }}
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-[#e5a91f] hover:text-[#0b245b] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Back to Settings Dashboard"
                aria-label="Back to Settings Dashboard"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-lg sm:text-xl font-black text-white leading-tight truncate">
                    {activeMeta.number}. {activeMeta.title}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      activeCanEdit
                        ? 'bg-[#e5a91f] text-[#0b245b]'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    {activeCanEdit ? 'Editable' : 'Read-Only'}
                  </span>
                </div>
                <p className="text-xs text-[#fff1b8] mt-0.5">{activeMeta.subtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin && !confirmReset && (
                <button
                  type="button"
                  disabled={resetting || saving}
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/12 hover:bg-white/22 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              {isSuperAdmin && confirmReset && (
                <div className="inline-flex items-center gap-1.5 bg-rose-600/90 px-2.5 py-1 rounded-full">
                  <span className="text-[11px] font-bold text-white pl-1">Reset defaults?</span>
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={handleResetModule}
                    className="px-2.5 py-1 rounded-full bg-white text-rose-700 text-[11px] font-extrabold cursor-pointer"
                  >
                    {resetting ? '...' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 rounded-full bg-black/20 text-white text-[11px] font-bold cursor-pointer"
                  >
                    No
                  </button>
                </div>
              )}

              {activeCanEdit && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCancelChanges}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveCurrentModule}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </>
              )}
            </div>
          </div>

          {!activeCanEdit && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-bold text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
              You have view-only access to this module. Only the Principal / Super Admin can modify these settings.
            </div>
          )}

          {/* 2-Column Detail Layout: Compact Quick Switcher + Active Detail Page */}
          <div className="grid grid-cols-1 xl:grid-cols-[260px_1fr] print:grid-cols-1 gap-5 items-start">
            {/* Compact Module Quick-Switcher (Desktop) */}
            <aside className="no-print hidden xl:block bg-white border border-slate-200/90 rounded-[22px] p-3 sticky top-4 max-h-[78vh] overflow-y-auto space-y-1">
              <div className="px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                All Settings Modules
              </div>
              {SCHOOL_SETTINGS_MODULES.map((mod) => {
                const Icon = MODULE_ICON_MAP[mod.key];
                const isCurrent = mod.key === selectedModule;
                const viewable = canViewModule(mod.key);
                return (
                  <button
                    key={mod.key}
                    type="button"
                    disabled={!viewable}
                    onClick={() => {
                      setConfirmReset(false);
                      setSelectedModule(mod.key);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs transition-colors ${
                      isCurrent
                        ? 'bg-[#0b245b] text-white font-extrabold'
                        : viewable
                          ? 'text-slate-700 font-semibold hover:bg-[#eef1f6] cursor-pointer'
                          : 'text-slate-400 opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isCurrent ? 'text-[#e5a91f]' : 'text-[#0b245b]'
                        }`}
                      />
                      <span className="truncate">
                        {mod.number}. {mod.shortTitle}
                      </span>
                    </span>
                    {!viewable && <Lock className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </aside>

            {/* Active Module Detail Content */}
            <div className="space-y-5 min-w-0">
              {selectedModule === 'userRole' && canManageStaff && erp && (
                <StaffManagementView
                  authUser={authUser}
                  staffAccounts={erp.staffAccounts}
                  roles={erp.roles}
                  loginHistory={erp.loginHistory}
                  classes={classes}
                  teacherAttendance={teacherAttendance}
                  onRefreshData={onRefreshData}
                />
              )}

              {selectedModule === 'calendarHoliday' && (
                <AcademicCalendarView
                  authUser={authUser}
                  settings={settings}
                  initialSessions={erp?.academicCalendars}
                  onRefreshData={onRefreshData}
                />
              )}

              <div className={selectedModule === 'calendarHoliday' ? 'no-print' : ''}>
                {CORE_MODULE_KEYS.has(selectedModule) ? (
                  <SettingsCorePanels
                    moduleKey={selectedModule}
                    draft={draft}
                    canEdit={activeCanEdit}
                    isSuperAdmin={isSuperAdmin}
                    onPatchSection={handlePatchSection}
                    onNavigate={onNavigate}
                  />
                ) : (
                  <SettingsOpsPanels
                    moduleKey={selectedModule}
                    draft={draft}
                    canEdit={activeCanEdit}
                    isSuperAdmin={isSuperAdmin}
                    stats={{
                      studentsCount: students.length,
                      teachersCount: teachers.length,
                      classesCount: classes.length,
                      resultsCount: results.length,
                      logsCount,
                    }}
                    downloadingBackup={downloadingBackup}
                    onDownloadJsonBackup={handleDownloadJsonBackup}
                    onDownloadExcelBackup={handleDownloadExcelBackup}
                    onPatchSection={handlePatchSection}
                    onNavigate={onNavigate}
                  />
                )}
              </div>

              {/* Bottom Sticky Action Footer */}
              {activeCanEdit && (
                <div className="no-print rounded-[22px] bg-[#eef1f6] border border-slate-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-slate-600">
                    {dirtyModules.has(selectedModule)
                      ? 'You have unsaved changes in this settings module.'
                      : 'All changes in this module are up to date.'}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCancelChanges}
                      className="px-4 py-2 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveCurrentModule}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5 text-[#e5a91f]" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

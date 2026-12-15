import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BedDouble,
  BookOpen,
  Building2,
  Bus,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  GitCompare,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  Library,
  Lock,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { MobileActionMenu } from './MobileActionMenu';
import {
  ActivityLogRecord,
  AttendanceRecord,
  AuthUser,
  ClassFeeConfig,
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  normalizeClassName,
  ResultCardRecord,
  SCHOOL_EMBLEM_URL,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
} from '../types/school';
import { PortalSettingsConfig } from '../types/portalSettings';
import {
  AnalyticsGranularity,
  buildDefaultFilters,
  buildExportPayloadForCategory,
  computeSchoolAnalytics,
  describeFilters,
  RawSchoolDatasets,
  REPORT_CATEGORIES,
  ReportCategoryId,
  ReportFilters,
} from './reports/reportAnalyticsEngine';
import { ReportsDashboardCharts } from './reports/ReportsDashboardCharts';
import { ReportsCategoryPages } from './reports/ReportsCategoryPages';
import {
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
} from '../utils/reportExporter';

interface ReportsAnalyticsViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  portalSettings?: PortalSettingsConfig;
  classes: SchoolClass[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  logs: ActivityLogRecord[];
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  onOpenResult?: (res: ResultCardRecord) => void;
}

const CATEGORY_ICONS: Record<ReportCategoryId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  students: GraduationCap,
  teachers: Users,
  attendance: CalendarCheck,
  examinations: ClipboardList,
  results: Award,
  classes: Building2,
  subjects: BookOpen,
  financial: IndianRupee,
  transport: Bus,
  hostel: BedDouble,
  library: Library,
  daily: Calendar,
  weekly: CalendarDays,
  monthly: CalendarRange,
  yearly: Activity,
  annual: FileText,
  comparison: GitCompare,
};

export const ReportsAnalyticsView: React.FC<ReportsAnalyticsViewProps> = ({
  authUser,
  settings,
  portalSettings,
  classes,
  students,
  teachers,
  teacherAttendance,
  exams,
  results,
  attendance,
  logs,
  classFees,
  studentFees,
  onOpenResult,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const lockedClass = !isSuperAdmin && authUser.assignedClass ? normalizeClassName(authUser.assignedClass) : null;

  const initialFilters = useMemo<ReportFilters>(() => {
    const base = buildDefaultFilters(settings);
    if (lockedClass) {
      base.className = lockedClass;
    }
    return base;
  }, [settings, lockedClass]);

  const [activeCategory, setActiveCategory] = useState<ReportCategoryId>('dashboard');
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('monthly');
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [draftFilters, setDraftFilters] = useState<ReportFilters>(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters>(initialFilters);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'excel' | 'csv' | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const showToast = (tone: 'success' | 'error', message: string) => {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  };

  // Defense-in-depth: never expose financial records to non-super-admins
  const rawDatasets: RawSchoolDatasets = useMemo(
    () => ({
      settings,
      portalSettings,
      classes,
      students,
      teachers,
      teacherAttendance,
      exams,
      results,
      attendance,
      logs,
      classFees: isSuperAdmin ? classFees : [],
      studentFees: isSuperAdmin ? studentFees : [],
      isSuperAdmin,
    }),
    [
      settings,
      portalSettings,
      classes,
      students,
      teachers,
      teacherAttendance,
      exams,
      results,
      attendance,
      logs,
      classFees,
      studentFees,
      isSuperAdmin,
    ]
  );

  // Derived filter options strictly from live school data
  const academicYearOptions = useMemo(() => {
    const set = new Set<string>();
    if (settings.defaultSession) set.add(settings.defaultSession);
    students.forEach((s) => s.session && set.add(s.session));
    results.forEach((r) => r.session && set.add(r.session));
    exams.forEach((e) => e.session && set.add(e.session));
    return Array.from(set).sort().reverse();
  }, [settings.defaultSession, students, results, exams]);

  const classOptions = useMemo(() => {
    if (lockedClass) return [lockedClass];
    const ordered =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((c) => normalizeClassName(c));
    const set = new Set<string>(ordered);
    students.forEach((s) => set.add(normalizeClassName(s.className)));
    results.forEach((r) => set.add(normalizeClassName(r.className)));
    return Array.from(set).filter(Boolean);
  }, [classes, students, results, lockedClass]);

  const sectionOptions = useMemo(() => {
    const set = new Set<string>(['A', 'B', 'C', 'D']);
    students.forEach((s) => {
      if (s.section?.trim()) set.add(s.section.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [students]);

  const studentOptions = useMemo(() => {
    return students
      .filter((s) => {
        if (draftFilters.className !== 'ALL') {
          return normalizeClassName(s.className) === normalizeClassName(draftFilters.className);
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [students, draftFilters.className]);

  const examOptions = useMemo(() => {
    const set = new Set<string>();
    exams.forEach((e) => e.name?.trim() && set.add(e.name.trim()));
    results.forEach((r) => r.examName?.trim() && set.add(r.examName.trim()));
    return Array.from(set).sort();
  }, [exams, results]);

  const analytics = useMemo(
    () => computeSchoolAnalytics(rawDatasets, appliedFilters, granularity),
    [rawDatasets, appliedFilters, granularity]
  );

  const activeCategoryMeta = useMemo(
    () => REPORT_CATEGORIES.find((c) => c.id === activeCategory) || REPORT_CATEGORIES[0],
    [activeCategory]
  );

  const isFinancialBlocked = activeCategory === 'financial' && !isSuperAdmin;

  const hasPendingFilterChanges = useMemo(
    () => JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters),
    [draftFilters, appliedFilters]
  );

  const handleApplyFilters = () => {
    const nextFilters: ReportFilters = {
      ...draftFilters,
      className: lockedClass || draftFilters.className,
    };
    setAppliedFilters(nextFilters);
    showToast('success', 'Report filters applied. All analytics and tables refreshed.');
  };

  const handleResetFilters = () => {
    const reset = buildDefaultFilters(settings);
    if (lockedClass) reset.className = lockedClass;
    setDraftFilters(reset);
    setAppliedFilters(reset);
    showToast('success', 'All report filters reset to default.');
  };

  const principalName = portalSettings?.general?.principalName || 'Principal';

  const handleDownloadPdf = async (overrideCategory?: ReportCategoryId) => {
    const targetCat = overrideCategory || activeCategory;
    if (targetCat === 'financial' && !isSuperAdmin) {
      showToast('error', 'Financial reports can only be exported by Super Admin / Principal.');
      return;
    }
    setExportingFormat('pdf');
    try {
      const payload = buildExportPayloadForCategory(
        targetCat,
        analytics,
        rawDatasets,
        appliedFilters,
        pdfOrientation
      );
      await exportReportToPdf(payload, settings, principalName);
      showToast(
        'success',
        `A4 ${pdfOrientation === 'landscape' ? 'Landscape' : 'Portrait'} PDF downloaded successfully.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to generate PDF report right now.'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadExcel = () => {
    if (isFinancialBlocked) {
      showToast('error', 'Financial reports can only be exported by Super Admin / Principal.');
      return;
    }
    setExportingFormat('excel');
    try {
      const payload = buildExportPayloadForCategory(
        activeCategory,
        analytics,
        rawDatasets,
        appliedFilters,
        pdfOrientation
      );
      exportReportToExcel(payload, settings);
      showToast('success', 'Excel workbook (.xlsx) downloaded successfully.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to export Excel workbook.'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadCsv = () => {
    if (isFinancialBlocked) {
      showToast('error', 'Financial reports can only be exported by Super Admin / Principal.');
      return;
    }
    setExportingFormat('csv');
    try {
      const payload = buildExportPayloadForCategory(
        activeCategory,
        analytics,
        rawDatasets,
        appliedFilters,
        pdfOrientation
      );
      exportReportToCsv(payload);
      showToast('success', 'CSV report downloaded successfully.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to export CSV file.'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handlePrintReport = () => {
    if (isFinancialBlocked) {
      showToast('error', 'Financial reports can only be printed by Super Admin / Principal.');
      return;
    }
    window.print();
  };

  // Highlight categories matching selected Report Type filter (keeps all 18 clickable)
  const categoryMatchesReportType = (catId: ReportCategoryId): boolean => {
    if (appliedFilters.reportType === 'ALL') return true;
    if (appliedFilters.reportType === 'Academic') {
      return ['dashboard', 'students', 'teachers', 'examinations', 'results', 'classes', 'subjects', 'annual', 'comparison'].includes(catId);
    }
    if (appliedFilters.reportType === 'Attendance') {
      return ['dashboard', 'attendance', 'daily', 'weekly', 'monthly', 'yearly', 'teachers'].includes(catId);
    }
    if (appliedFilters.reportType === 'Financial') {
      return ['dashboard', 'financial', 'monthly', 'yearly', 'annual'].includes(catId);
    }
    if (appliedFilters.reportType === 'Operations') {
      return ['dashboard', 'transport', 'hostel', 'library', 'daily', 'annual'].includes(catId);
    }
    return true;
  };

  const generatedTimestamp = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-4">
      {/* Inline Toast Feedback */}
      {toast && (
        <div
          className={`no-print rounded-2xl px-4 py-3 border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 shadow-xs ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toast.message}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs underline opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Reports Header & Export Action Toolbar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5 sm:gap-4">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0 shadow-xs">
              <BarChart3 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-2xl font-black text-[#0b245b] tracking-tight">
                  Reports &amp; Analytics
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#eef1f6] text-[#0b245b] text-[11px] font-extrabold">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#e5a91f]" />
                  {isSuperAdmin ? 'Full School Access' : `${authUser.assignedClass} Scoped`}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                <span className="sm:hidden">18 official reports · PDF, Excel &amp; Print</span>
                <span className="hidden sm:inline">
                  View, filter, and download all 18 official school reports in A4 PDF, Excel, CSV, or Print
                </span>
              </p>
            </div>
          </div>

          {/* Mobile Compact Actions: Primary PDF + 3-Dots */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingFormat !== null || isFinancialBlocked}
              onClick={() => handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#e5a91f]" />
              {exportingFormat === 'pdf' ? '...' : 'PDF'}
            </button>
            <MobileActionMenu
              label="Report export options"
              items={[
                {
                  id: 'export-excel',
                  label: 'Download Excel (.xlsx)',
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                  tone: 'emerald',
                  disabled: exportingFormat !== null || isFinancialBlocked,
                  onClick: handleDownloadExcel,
                },
                {
                  id: 'export-csv',
                  label: 'Download CSV',
                  icon: <FileText className="w-4 h-4 text-[#0b245b]" />,
                  disabled: exportingFormat !== null || isFinancialBlocked,
                  onClick: handleDownloadCsv,
                },
                {
                  id: 'print-report',
                  label: 'Print Report',
                  icon: <Printer className="w-4 h-4 text-amber-700" />,
                  tone: 'amber',
                  disabled: isFinancialBlocked,
                  onClick: handlePrintReport,
                },
                {
                  id: 'orient-portrait',
                  label: 'PDF Layout: A4 Portrait',
                  active: pdfOrientation === 'portrait',
                  dividerBefore: true,
                  onClick: () => setPdfOrientation('portrait'),
                },
                {
                  id: 'orient-landscape',
                  label: 'PDF Layout: A4 Landscape',
                  active: pdfOrientation === 'landscape',
                  onClick: () => setPdfOrientation('landscape'),
                },
              ]}
            />
          </div>
        </div>

        {/* Desktop Export Controls + A4 Orientation Switcher */}
        <div className="hidden sm:flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full bg-[#eef1f6] p-1 text-[11px] font-extrabold">
            <button
              type="button"
              onClick={() => setPdfOrientation('portrait')}
              className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                pdfOrientation === 'portrait'
                  ? 'bg-white text-[#0b245b] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0b245b]'
              }`}
              title="A4 Portrait PDF"
            >
              A4 Portrait
            </button>
            <button
              type="button"
              onClick={() => setPdfOrientation('landscape')}
              className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                pdfOrientation === 'landscape'
                  ? 'bg-white text-[#0b245b] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0b245b]'
              }`}
              title="A4 Landscape PDF"
            >
              A4 Landscape
            </button>
          </div>

          <button
            type="button"
            disabled={exportingFormat !== null || isFinancialBlocked}
            onClick={() => handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-[#e5a91f]" />
            {exportingFormat === 'pdf' ? 'Exporting...' : 'Download PDF'}
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null || isFinancialBlocked}
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer shadow-2xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>

          <button
            type="button"
            disabled={exportingFormat !== null || isFinancialBlocked}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-[#eef1f6] disabled:opacity-50 border border-slate-200 text-[#0b245b] text-xs font-extrabold transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            disabled={isFinancialBlocked}
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] disabled:opacity-50 text-[#0b245b] text-xs font-extrabold transition-colors cursor-pointer shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Comprehensive 8-Control Filter System Bar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0b245b]">
            <Filter className="w-3.5 h-3.5 text-[#e5a91f]" />
            Report Filters
            {hasPendingFilterChanges && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold normal-case">
                Unsaved changes — click Apply Filters
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleApplyFilters}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#1d4ed8] hover:bg-[#0b245b] text-white text-xs font-extrabold transition-colors cursor-pointer shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#e5a91f]" />
              Apply Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-9 gap-2.5">
          {/* Academic Year */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Academic Year
            </span>
            <select
              value={draftFilters.academicYear}
              onChange={(e) => setDraftFilters((f) => ({ ...f, academicYear: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Years</option>
              {academicYearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </label>

          {/* Date From */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              From Date
            </span>
            <input
              type="date"
              value={draftFilters.startDate}
              onChange={(e) => setDraftFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            />
          </label>

          {/* Date To */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              To Date
            </span>
            <input
              type="date"
              value={draftFilters.endDate}
              onChange={(e) => setDraftFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            />
          </label>

          {/* Class */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Class
            </span>
            <select
              value={draftFilters.className}
              disabled={Boolean(lockedClass)}
              onChange={(e) =>
                setDraftFilters((f) => ({ ...f, className: e.target.value, studentId: 'ALL' }))
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] disabled:opacity-70 text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              {!lockedClass && <option value="ALL">All Classes</option>}
              {classOptions.map((cn) => (
                <option key={cn} value={cn}>
                  {cn}
                </option>
              ))}
            </select>
          </label>

          {/* Section */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Section
            </span>
            <select
              value={draftFilters.section}
              onChange={(e) => setDraftFilters((f) => ({ ...f, section: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Sections</option>
              {sectionOptions.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </label>

          {/* Student */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Student
            </span>
            <select
              value={draftFilters.studentId}
              onChange={(e) => setDraftFilters((f) => ({ ...f, studentId: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Students ({studentOptions.length})</option>
              {studentOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.className})
                </option>
              ))}
            </select>
          </label>

          {/* Teacher */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Teacher
            </span>
            <select
              value={draftFilters.teacherId}
              onChange={(e) => setDraftFilters((f) => ({ ...f, teacherId: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Teachers ({teachers.length})</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          {/* Examination */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Examination
            </span>
            <select
              value={draftFilters.examName}
              onChange={(e) => setDraftFilters((f) => ({ ...f, examName: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Exams</option>
              {examOptions.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </label>

          {/* Report Type */}
          <label className="space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Report Type
            </span>
            <select
              value={draftFilters.reportType}
              onChange={(e) =>
                setDraftFilters((f) => ({
                  ...f,
                  reportType: e.target.value as ReportFilters['reportType'],
                }))
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Types</option>
              <option value="Academic">Academic</option>
              <option value="Attendance">Attendance</option>
              <option value="Financial">Financial</option>
              <option value="Operations">Operations</option>
            </select>
          </label>
        </div>
      </div>

      {/* Responsive Mobile/Tablet Category Picker */}
      <div className="no-print lg:hidden bg-white border border-slate-200/90 rounded-2xl p-3 space-y-2.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0b245b]">
            Report Categories (18 Modules)
          </span>
          <span className="text-[11px] font-bold text-slate-500">
            #{String(activeCategoryMeta.number).padStart(2, '0')}
          </span>
        </div>
        <select
          value={activeCategory}
          onChange={(e) => setActiveCategory(e.target.value as ReportCategoryId)}
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-[#f8fafc] text-xs font-extrabold text-[#0b245b]"
        >
          {REPORT_CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {String(cat.number).padStart(2, '0')}. {cat.label}
              {cat.superAdminOnly && !isSuperAdmin ? ' (Super Admin Only)' : ''}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {REPORT_CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#0b245b] text-white'
                    : 'bg-[#eef1f6] text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Workspace: Left Report Categories Panel + Right Active Report Page */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-5 items-start">
        {/* Separate Left Report Categories Panel (Matches Reference Screenshot) */}
        <aside className="no-print hidden lg:block sticky top-4 bg-white border border-slate-200/90 rounded-2xl p-3 shadow-2xs">
          <div className="px-2.5 pt-1 pb-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-black text-[#0b245b]">Report Categories</h2>
            <span className="px-2 py-0.5 rounded-full bg-[#eef1f6] text-[#0b245b] text-[10px] font-extrabold tabular-nums">
              18
            </span>
          </div>

          <nav aria-label="Report categories" className="mt-2 space-y-1 max-h-[calc(100vh-140px)] overflow-y-auto pr-0.5">
            {REPORT_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id];
              const isActive = activeCategory === cat.id;
              const isLocked = Boolean(cat.superAdminOnly && !isSuperAdmin);
              const matchesType = categoryMatchesReportType(cat.id);

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#0b245b] text-white font-extrabold shadow-xs'
                      : matchesType
                        ? 'text-slate-700 hover:bg-[#eef1f6] font-bold'
                        : 'text-slate-400 hover:bg-[#eef1f6]/60 font-semibold opacity-65'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-[#e5a91f]'
                          : isLocked
                            ? 'text-rose-500'
                            : 'text-[#1d4ed8]'
                      }`}
                    />
                    <span className="truncate">{cat.label}</span>
                  </span>

                  {isLocked ? (
                    <Lock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#e5a91f]' : 'text-rose-500'
                      }`}
                    />
                  ) : (
                    <ChevronRight
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        isActive
                          ? 'text-[#e5a91f] translate-x-0.5'
                          : 'text-slate-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Report Viewport */}
        <section className="min-w-0 space-y-4">
          {/* Print-Only Official School Letterhead */}
          <div className="hidden print:block border-b-2 border-[#0b245b] pb-4 mb-4">
            <div className="flex items-center gap-4">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="School Emblem"
                className="w-14 h-14 object-contain rounded-full border-2 border-[#e5a91f]"
              />
              <div className="flex-1">
                <div className="font-display text-xl font-black text-[#0b245b]">
                  {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
                </div>
                <div className="text-xs text-slate-600">
                  {settings.address}
                  {settings.affiliationNo ? ` · Affiliation No: ${settings.affiliationNo}` : ''}
                </div>
                <div className="text-sm font-extrabold text-[#0b245b] mt-1">
                  {activeCategoryMeta.label} — Session{' '}
                  {appliedFilters.academicYear !== 'ALL'
                    ? appliedFilters.academicYear
                    : settings.defaultSession || '2026-27'}
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <div>Generated On:</div>
                <div className="font-bold text-[#0b245b]">{generatedTimestamp}</div>
              </div>
            </div>
            <div className="mt-2 text-[11px] text-slate-600 bg-slate-100 rounded-lg px-3 py-1.5">
              <strong>Filters:</strong> {describeFilters(appliedFilters)}
            </div>
          </div>

          {/* Active Category Context Header Strip */}
          <div className="no-print bg-white border border-slate-200/90 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#0b245b] text-[#e5a91f] font-mono-num text-xs font-black flex items-center justify-center shrink-0">
                {String(activeCategoryMeta.number).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#0b245b] truncate">
                  {activeCategoryMeta.label}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {activeCategoryMeta.subtitle} · {describeFilters(appliedFilters)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500">
              <span className="px-2.5 py-1 rounded-full bg-[#eef1f6] text-[#0b245b] font-extrabold">
                {activeCategoryMeta.group}
              </span>
            </div>
          </div>

          {/* Active Category Body */}
          {activeCategory === 'dashboard' ? (
            <ReportsDashboardCharts
              analytics={analytics}
              isSuperAdmin={isSuperAdmin}
              granularity={granularity}
              onGranularityChange={setGranularity}
            />
          ) : (
            <ReportsCategoryPages
              category={activeCategory}
              analytics={analytics}
              raw={rawDatasets}
              filters={appliedFilters}
              onOpenResult={onOpenResult}
              onExportAnnualPdf={() => handleDownloadPdf('annual')}
            />
          )}

          {/* Print-Only Principal Signature Footer */}
          <div className="hidden print:flex items-end justify-between pt-14 mt-8 border-t border-slate-300 text-xs">
            <div className="text-center">
              <div className="w-44 border-t border-[#0b245b] pt-1.5 font-bold text-[#0b245b]">
                Prepared By / Office Admin
              </div>
              <div className="text-[10px] text-slate-500">{authUser.name}</div>
            </div>
            <div className="text-center">
              <div className="w-48 border-t border-[#0b245b] pt-1.5 font-bold text-[#0b245b]">
                Principal ({principalName})
              </div>
              <div className="text-[10px] text-slate-500">
                {settings.shortName || 'SV Gurukulam'}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

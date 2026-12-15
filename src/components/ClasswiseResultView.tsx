import React, { useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Pencil,
  Printer,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  AuthUser,
  DEFAULT_CLASS_NAMES,
  getAllAvailableClasses,
  getSubjectPassFailLabel,
  normalizeClassName,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
} from '../types/school';
import { ReportCardPreview } from './ReportCardPreview';
import { MobileActionMenu } from './MobileActionMenu';
import {
  downloadBulkReportCardsPdf,
  downloadSingleReportCardPdf,
  sanitizePdfFileName,
} from '../utils/reportCardPdf';

interface ClasswiseResultViewProps {
  authUser: AuthUser;
  results: ResultCardRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onEditResult: (res: ResultCardRecord) => void;
}

function getClassSortOrder(className: string, classes: SchoolClass[]): number {
  const norm = normalizeClassName(className);
  const found = classes.find((c) => normalizeClassName(c.name) === norm);
  if (found && Number.isFinite(found.order)) return found.order;
  const defaultIdx = DEFAULT_CLASS_NAMES.findIndex((c) => normalizeClassName(c) === norm);
  if (defaultIdx >= 0) return defaultIdx;
  const numMatch = norm.match(/\d+/);
  if (numMatch) return 100 + Number(numMatch[0]);
  return 999;
}

export const ClasswiseResultView: React.FC<ClasswiseResultViewProps> = ({
  authUser,
  results,
  classes,
  settings,
  onEditResult,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState(isSuperAdmin ? 'ALL' : authUser.assignedClass);
  const [examFilter, setExamFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'sheet' | 'cards'>('sheet');
  const [collapsedClasses, setCollapsedClasses] = useState<Set<string>>(new Set());
  const [previewResult, setPreviewResult] = useState<ResultCardRecord | null>(null);
  const [exportState, setExportState] = useState<{
    scope: string;
    current: number;
    total: number;
    studentName: string;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const effectiveClassFilter = isSuperAdmin ? classFilter : authUser.assignedClass;

  const classOptions = useMemo(
    () => (isSuperAdmin ? getAllAvailableClasses(classes) : [authUser.assignedClass]),
    [classes, isSuperAdmin, authUser.assignedClass]
  );

  const examOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      if (r.examName.trim()) set.add(r.examName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [results]);

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (
        effectiveClassFilter !== 'ALL' &&
        normalizeClassName(r.className) !== normalizeClassName(effectiveClassFilter)
      ) {
        return false;
      }
      if (examFilter !== 'ALL' && r.examName.trim().toLowerCase() !== examFilter.toLowerCase()) {
        return false;
      }
      if (q) {
        const hay = `${r.studentName} ${r.rollNo} ${r.className} ${r.section} ${r.fatherName} ${r.motherName} ${r.admissionNo} ${r.examName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [results, effectiveClassFilter, examFilter, search]);

  const groupedByClass = useMemo(() => {
    const map = new Map<string, ResultCardRecord[]>();
    for (const r of filteredResults) {
      const clsKey = normalizeClassName(r.className || 'UNASSIGNED');
      const list = map.get(clsKey) ?? [];
      list.push(r);
      map.set(clsKey, list);
    }

    const groups = Array.from(map.entries()).map(([clsName, list]) => {
      const sortedList = [...list].sort((a, b) => {
        const rollDiff = a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
        if (rollDiff !== 0) return rollDiff;
        if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
        return a.studentName.localeCompare(b.studentName);
      });

      const subjectNames: string[] = [];
      const seenSub = new Set<string>();
      const clsRecord = classes.find((c) => normalizeClassName(c.name) === clsName);
      if (clsRecord?.subjectConfigs && clsRecord.subjectConfigs.length > 0) {
        for (const sc of clsRecord.subjectConfigs) {
          const k = sc.name.trim().toLowerCase();
          if (k && !seenSub.has(k)) {
            seenSub.add(k);
            subjectNames.push(sc.name.trim());
          }
        }
      }
      for (const res of sortedList) {
        for (const sub of res.subjects) {
          const name = sub.name.trim();
          const k = name.toLowerCase();
          if (k && !seenSub.has(k)) {
            seenSub.add(k);
            subjectNames.push(name);
          }
        }
      }

      const passCount = sortedList.filter((r) => r.status === 'Pass').length;
      const failCount = sortedList.length - passCount;
      const topper = [...sortedList].sort((a, b) => {
        if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
        return b.percentage - a.percentage;
      })[0];

      return {
        className: clsName,
        results: sortedList,
        subjectNames,
        passCount,
        failCount,
        topper,
      };
    });

    return groups.sort((a, b) => {
      const oa = getClassSortOrder(a.className, classes);
      const ob = getClassSortOrder(b.className, classes);
      if (oa !== ob) return oa - ob;
      return a.className.localeCompare(b.className, undefined, { numeric: true });
    });
  }, [filteredResults, classes]);

  const orderedAllResults = useMemo(
    () => groupedByClass.flatMap((g) => g.results),
    [groupedByClass]
  );

  const allCollapsed =
    groupedByClass.length > 0 && groupedByClass.every((g) => collapsedClasses.has(g.className));

  const toggleClassOpen = (clsName: string) => {
    setCollapsedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(clsName)) next.delete(clsName);
      else next.add(clsName);
      return next;
    });
  };

  const toggleAllClasses = () => {
    if (allCollapsed) {
      setCollapsedClasses(new Set());
    } else {
      setCollapsedClasses(new Set(groupedByClass.map((g) => g.className)));
    }
  };

  const handleDownloadBulk = async (
    targetResults: ResultCardRecord[],
    scopeKey: string,
    fileBase: string
  ) => {
    if (!targetResults.length || exportState) return;
    setExportError(null);
    setExportState({
      scope: scopeKey,
      current: 0,
      total: targetResults.length,
      studentName: targetResults[0]?.studentName || '',
    });
    try {
      await downloadBulkReportCardsPdf(
        targetResults,
        settings,
        `${sanitizePdfFileName(fileBase)}_A4_Results.pdf`,
        (current, total, studentName) => {
          setExportState({ scope: scopeKey, current, total, studentName });
        }
      );
    } catch (err) {
      console.error('Bulk A4 PDF export failed:', err);
      setExportError(
        err instanceof Error ? err.message : 'Could not export A4 PDF. Please try again.'
      );
    } finally {
      setExportState(null);
    }
  };

  const handleDownloadSingle = async (res: ResultCardRecord) => {
    if (exportState) return;
    setExportError(null);
    setExportState({
      scope: `single:${res.id}`,
      current: 1,
      total: 1,
      studentName: res.studentName,
    });
    try {
      await downloadSingleReportCardPdf(res, settings);
    } catch (err) {
      console.error('Single A4 PDF export failed:', err);
      setExportError(
        err instanceof Error ? err.message : 'Could not export A4 PDF. Please try again.'
      );
    } finally {
      setExportState(null);
    }
  };

  const isBusy = Boolean(exportState);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Header & Filter Controls */}
      <div className="no-print lg:sticky lg:top-0 z-20 -mx-3.5 sm:-mx-6 lg:-mx-7 -mt-4 sm:-mt-6 lg:-mt-7 px-3.5 sm:px-6 lg:px-7 py-3 sm:py-3.5 bg-white/95 backdrop-blur-sm border-b border-stone-200/90 space-y-2.5 sm:space-y-3">
        <div className="flex items-start sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0f1b33] tracking-tight">
              Result View
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 tabular-nums">
              {groupedByClass.length} {groupedByClass.length === 1 ? 'class' : 'classes'} ·{' '}
              {orderedAllResults.length} {orderedAllResults.length === 1 ? 'student' : 'students'}
              <span className="hidden sm:inline"> — each result downloads as 1 full A4 page</span>
            </p>
          </div>

          {/* Mobile Compact Actions: Primary PDF + 3-Dots */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            {orderedAllResults.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleDownloadBulk(
                    orderedAllResults,
                    'all',
                    effectiveClassFilter !== 'ALL'
                      ? `${effectiveClassFilter}_All`
                      : 'All_Classes_Results'
                  )
                }
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {exportState?.scope === 'all' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {exportState.current}/{exportState.total}
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    PDF ({orderedAllResults.length})
                  </>
                )}
              </button>
            )}
            <MobileActionMenu
              label="Result view options"
              items={[
                {
                  id: 'view-sheet',
                  label: 'Class Sheet View',
                  icon: <FileSpreadsheet className="w-4 h-4 text-[#0b245b]" />,
                  active: viewMode === 'sheet',
                  onClick: () => setViewMode('sheet'),
                },
                {
                  id: 'view-cards',
                  label: 'Report Cards View',
                  icon: <LayoutGrid className="w-4 h-4 text-[#0b245b]" />,
                  active: viewMode === 'cards',
                  onClick: () => setViewMode('cards'),
                },
                {
                  id: 'toggle-collapse',
                  label: allCollapsed ? 'Open All Classes' : 'Collapse All Classes',
                  dividerBefore: true,
                  hidden: groupedByClass.length === 0,
                  onClick: toggleAllClasses,
                },
                {
                  id: 'print-results',
                  label: 'Print Results',
                  icon: <Printer className="w-4 h-4 text-[#0b245b]" />,
                  onClick: () => window.print(),
                },
              ]}
            />
          </div>

          {/* Desktop Full Action Toolbar */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-xl border border-stone-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('sheet')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'sheet'
                    ? 'bg-[#0b245b] text-white'
                    : 'text-stone-600 hover:text-[#0f1b33]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Class Sheet
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'cards'
                    ? 'bg-[#0b245b] text-white'
                    : 'text-stone-600 hover:text-[#0f1b33]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Report Cards
              </button>
            </div>

            {orderedAllResults.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleDownloadBulk(
                    orderedAllResults,
                    'all',
                    effectiveClassFilter !== 'ALL'
                      ? `${effectiveClassFilter}_All`
                      : 'All_Classes_Results'
                  )
                }
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60 shadow-xs"
              >
                {exportState?.scope === 'all' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Downloading {exportState.current}/{exportState.total}...
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    Download All A4 PDF ({orderedAllResults.length})
                  </>
                )}
              </button>
            )}

            {groupedByClass.length > 0 && (
              <button
                type="button"
                onClick={toggleAllClasses}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {allCollapsed ? 'Open All Classes' : 'Collapse All'}
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#0f1b33] hover:bg-[#1a1a1a] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name, roll, father, class..."
              className="w-full h-9 pl-9 pr-8 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-[#0b245b]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
            {isSuperAdmin && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className={`h-9 px-3 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl font-semibold text-stone-700 focus:outline-none focus:border-[#0b245b] min-w-0 ${
                  examOptions.length === 0 ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <option value="ALL">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            {examOptions.length > 0 && (
              <select
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
                className={`h-9 px-3 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl font-semibold text-stone-700 focus:outline-none focus:border-[#0b245b] min-w-0 ${
                  !isSuperAdmin ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <option value="ALL">All Exams</option>
                {examOptions.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {exportState && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#fff8e6] border border-[#e5a91f] text-xs font-bold text-[#0f1b33]">
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <Loader2 className="w-4 h-4 text-[#0b245b] animate-spin shrink-0" />
              Generating Full A4 PDF ({exportState.current}/{exportState.total}):{' '}
              <span className="text-[#0b245b] truncate">{exportState.studentName}</span>
            </span>
            <span className="tabular-nums shrink-0 text-stone-600">1 page / student (A4)</span>
          </div>
        )}

        {exportError && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
            <span>{exportError}</span>
            <button
              type="button"
              onClick={() => setExportError(null)}
              className="p-0.5 text-red-600 hover:text-red-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {groupedByClass.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
          <Trophy className="w-10 h-10 text-stone-300 mx-auto" />
          <div className="text-base font-bold text-[#0f1b33]">No results found</div>
          <p className="text-xs text-stone-500">
            Create or upload student results to view class-wise complete results here.
          </p>
        </div>
      ) : (
        /* Class-wise Open Sections */
        <div className="space-y-5">
          {groupedByClass.map((group) => {
            const isOpen = !collapsedClasses.has(group.className);
            const classScope = `class:${group.className}`;
            const isExportingThisClass = exportState?.scope === classScope;
            return (
              <section
                key={group.className}
                className="bg-white border border-stone-200/90 rounded-2xl overflow-hidden shadow-xs"
              >
                {/* Class Header Bar */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleClassOpen(group.className)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleClassOpen(group.className);
                    }
                  }}
                  className="w-full px-4 sm:px-5 py-3.5 bg-[#0b245b] sibaq-hero-pattern text-white flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#d8461e] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-5 h-5 text-[#e5a91f] shrink-0" />
                    ) : (
                      <ChevronRight className="w-5 h-5 text-[#e5a91f] shrink-0" />
                    )}
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold tracking-tight leading-tight">
                        {group.className}
                      </h2>
                      <p className="text-[11px] text-white/85 font-medium">
                        {group.results.length} {group.results.length === 1 ? 'Student' : 'Students'} ·{' '}
                        {group.subjectNames.length} Subjects · Pass: {group.passCount}
                        {group.failCount > 0 ? ` · Fail: ${group.failCount}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {group.topper && (
                      <span className="hidden md:inline-flex items-center gap-1.5 text-white/95 font-semibold mr-1">
                        <Award className="w-3.5 h-3.5 text-[#e5a91f]" />
                        Topper: {group.topper.studentName} ({group.topper.percentage.toFixed(1)}%)
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDownloadBulk(
                          group.results,
                          classScope,
                          `${group.className}_All`
                        );
                      }}
                      className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#e5a91f] hover:bg-[#e5ad12] text-[#0f1b33] text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {isExportingThisClass ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          {exportState.current}/{exportState.total}
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          Download Class A4 PDF ({group.results.length})
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Open Class Content: Line-by-Line Complete Student Details & Subject Marks */}
                {isOpen && viewMode === 'sheet' && (
                  <div>
                    {/* Desktop & Tablet Full Line-by-Line Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#f6f5f2] border-b border-stone-200 text-[11px] font-bold text-stone-600 uppercase tracking-wide">
                            <th className="py-2.5 pl-4 pr-2 sticky left-0 bg-[#f6f5f2] z-10 whitespace-nowrap">
                              Roll
                            </th>
                            <th className="py-2.5 px-3 min-w-[200px]">Student &amp; Parent Details</th>
                            {group.subjectNames.map((subName) => (
                              <th
                                key={subName}
                                className="py-2.5 px-2.5 text-center whitespace-nowrap border-l border-stone-200/70"
                              >
                                {subName}
                              </th>
                            ))}
                            <th className="py-2.5 px-3 text-center whitespace-nowrap border-l border-stone-200 bg-orange-50/70 text-[#c53a14]">
                              Total
                            </th>
                            <th className="py-2.5 px-2.5 text-center whitespace-nowrap bg-orange-50/70 text-[#c53a14]">
                              %
                            </th>
                            <th className="py-2.5 px-2.5 text-center whitespace-nowrap bg-orange-50/70 text-[#c53a14]">
                              Status
                            </th>
                            <th className="no-print py-2.5 px-3 text-right whitespace-nowrap">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {group.results.map((res) => {
                            const subLookup = new Map(
                              res.subjects.map((s) => [s.name.trim().toLowerCase(), s])
                            );
                            const hasAnyScore = res.totalObtained > 0;
                            const isExportingRow = exportState?.scope === `single:${res.id}`;
                            return (
                              <tr
                                key={res.id}
                                className="hover:bg-orange-50/30 transition-colors align-middle"
                              >
                                <td className="py-3 pl-4 pr-2 font-extrabold text-[#0b245b] tabular-nums sticky left-0 bg-white whitespace-nowrap">
                                  {res.rollNo || '—'}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-bold text-[#0f1b33] text-sm leading-tight">
                                    {res.studentName}
                                  </div>
                                  <div className="text-[11px] text-stone-600 mt-0.5 space-y-0.5">
                                    {res.fatherName && <div>Father: {res.fatherName}</div>}
                                    {res.motherName && <div>Mother: {res.motherName}</div>}
                                    <div className="text-stone-400">
                                      Sec {res.section}
                                      {res.admissionNo ? ` · Adm: ${res.admissionNo}` : ''} ·{' '}
                                      {res.examName} ({res.session})
                                    </div>
                                  </div>
                                </td>
                                {group.subjectNames.map((subName) => {
                                  const sub = subLookup.get(subName.toLowerCase());
                                  if (!sub) {
                                    return (
                                      <td
                                        key={subName}
                                        className="py-3 px-2.5 text-center text-stone-300 border-l border-stone-100 tabular-nums"
                                      >
                                        —
                                      </td>
                                    );
                                  }
                                  const pf = getSubjectPassFailLabel(
                                    sub,
                                    settings.passPercentage,
                                    hasAnyScore
                                  );
                                  const isFail = pf === 'Fail';
                                  return (
                                    <td
                                      key={subName}
                                      className={`py-3 px-2.5 text-center border-l border-stone-100 tabular-nums whitespace-nowrap ${
                                        isFail ? 'bg-red-50/70' : ''
                                      }`}
                                    >
                                      <div
                                        className={`font-bold text-xs ${
                                          isFail ? 'text-red-700' : 'text-[#0f1b33]'
                                        }`}
                                      >
                                        {sub.obtainedMarks}
                                        <span className="text-[10px] font-normal text-stone-400">
                                          /{sub.maxMarks}
                                        </span>
                                      </div>
                                      {pf && (
                                        <div
                                          className={`text-[10px] font-bold ${
                                            isFail ? 'text-red-600' : 'text-emerald-600'
                                          }`}
                                        >
                                          {pf}
                                        </div>
                                      )}
                                    </td>
                                  );
                                })}
                                <td className="py-3 px-3 text-center font-extrabold text-[#0f1b33] border-l border-stone-200 bg-stone-50/60 tabular-nums whitespace-nowrap">
                                  {res.totalObtained}
                                  <span className="text-[11px] font-medium text-stone-400">
                                    /{res.totalMax}
                                  </span>
                                </td>
                                <td className="py-3 px-2.5 text-center font-extrabold text-[#0b245b] bg-stone-50/60 tabular-nums whitespace-nowrap">
                                  {res.percentage.toFixed(1)}%
                                </td>
                                <td className="py-3 px-2.5 text-center bg-stone-50/60 whitespace-nowrap">
                                  <span
                                    className={`font-extrabold text-[11px] ${
                                      res.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    {res.status}
                                  </span>
                                </td>
                                <td className="no-print py-3 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setPreviewResult(res)}
                                      title="View Full Report Card"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-100 text-[#0f1b33] hover:bg-stone-200 text-[11px] font-bold cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      Card
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleDownloadSingle(res)}
                                      title="Download Full A4 PDF"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0b245b] text-white hover:bg-[#081b45] text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                    >
                                      {isExportingRow ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5" />
                                      )}
                                      A4 PDF
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onEditResult(res)}
                                      title="Edit Result"
                                      className="p-1.5 rounded-lg text-stone-500 hover:text-[#0b245b] hover:bg-orange-50 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Complete Line-by-Line Cards inside each Open Class */}
                    <div className="md:hidden divide-y divide-stone-200">
                      {group.results.map((res) => {
                        const hasAnyScore = res.totalObtained > 0;
                        const isExportingRow = exportState?.scope === `single:${res.id}`;
                        return (
                          <div key={res.id} className="p-3.5 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-extrabold text-[#0b245b] tabular-nums">
                                    Roll {res.rollNo || '—'}
                                  </span>
                                  <span className="text-sm font-extrabold text-[#0f1b33] truncate">
                                    {res.studentName}
                                  </span>
                                </div>
                                <div className="text-xs text-stone-600 mt-1 space-y-0.5">
                                  {res.fatherName && <div>Father: {res.fatherName}</div>}
                                  {res.motherName && <div>Mother: {res.motherName}</div>}
                                  <div className="text-[11px] text-stone-400">
                                    Sec {res.section}
                                    {res.admissionNo ? ` · Adm: ${res.admissionNo}` : ''} ·{' '}
                                    {res.examName} ({res.session})
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-sm font-extrabold text-[#0b245b] tabular-nums">
                                  {res.percentage.toFixed(1)}%
                                </div>
                                <div className="text-[11px] font-semibold text-stone-500 tabular-nums">
                                  {res.totalObtained}/{res.totalMax}
                                </div>
                                <span
                                  className={`inline-block mt-0.5 text-[11px] font-extrabold ${
                                    res.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'
                                  }`}
                                >
                                  {res.status}
                                </span>
                              </div>
                            </div>

                            {/* All Subject Marks Grid */}
                            <div className="grid grid-cols-2 gap-1.5">
                              {res.subjects.map((sub, idx) => {
                                const pf = getSubjectPassFailLabel(
                                  sub,
                                  settings.passPercentage,
                                  hasAnyScore
                                );
                                const isFail = pf === 'Fail';
                                return (
                                  <div
                                    key={`${sub.name}-${idx}`}
                                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${
                                      isFail
                                        ? 'bg-red-50 border-red-200 text-red-800'
                                        : 'bg-[#f6f5f2] border-stone-200/80 text-[#0f1b33]'
                                    }`}
                                  >
                                    <span className="font-semibold truncate">{sub.name}</span>
                                    <span className="font-extrabold tabular-nums shrink-0">
                                      {sub.obtainedMarks}/{sub.maxMarks}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="no-print flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDownloadSingle(res)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                              >
                                {isExportingRow ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Download A4 PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => setPreviewResult(res)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0f1b33] text-white text-xs font-bold cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                View Card
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditResult(res)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-stone-700 text-xs font-bold cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Open Class Content: Full Visual Report Cards Mode */}
                {isOpen && viewMode === 'cards' && (
                  <div className="p-3 sm:p-5 bg-[#eef1f6] space-y-6">
                    {group.results.map((res) => {
                      const isExportingRow = exportState?.scope === `single:${res.id}`;
                      return (
                        <div
                          key={res.id}
                          className="space-y-2 flex flex-col items-center break-after-page"
                        >
                          <div className="no-print w-full max-w-[780px] flex flex-wrap items-center justify-between gap-2 px-1">
                            <span className="text-xs font-bold text-[#0f1b33]">
                              Roll {res.rollNo} · {res.studentName} ({res.percentage.toFixed(1)}% ·{' '}
                              {res.status})
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDownloadSingle(res)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-xs font-bold hover:bg-[#081b45] cursor-pointer disabled:opacity-60"
                              >
                                {isExportingRow ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Download A4 PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditResult(res)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-xs font-bold text-[#0f1b33] hover:bg-stone-50 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                            </div>
                          </div>
                          <div className="w-full max-w-[780px] overflow-x-auto">
                            <ReportCardPreview draft={res} settings={settings} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Full Report Card Modal */}
      {previewResult && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setPreviewResult(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[94vh] shadow-2xl border border-stone-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print px-4 sm:px-5 py-3.5 bg-[#0b245b] sibaq-hero-pattern text-white flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  {previewResult.studentName} — Result Card
                </h3>
                <p className="text-[11px] text-white/85 truncate">
                  {previewResult.className} ({previewResult.section}) · Roll {previewResult.rollNo}{' '}
                  · {previewResult.examName} ({previewResult.session})
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDownloadSingle(previewResult)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#e5a91f] hover:bg-[#e5ad12] text-[#0f1b33] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {exportState?.scope === `single:${previewResult.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Download A4 PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = previewResult;
                    setPreviewResult(null);
                    onEditResult(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0f1b33] hover:bg-[#1a1a1a] text-white text-xs font-bold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  className="p-1.5 rounded-lg text-white/85 hover:bg-white/15 cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-3 sm:p-5 bg-[#eef1f6] flex justify-center">
              <div className="w-full max-w-[780px] overflow-x-auto">
                <ReportCardPreview draft={previewResult} settings={settings} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

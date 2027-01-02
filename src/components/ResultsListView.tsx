import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Calendar,
  ChevronRight,
  Download,
  Eye,
  FilePlus2,
  FolderArchive,
  GraduationCap,
  Loader2,
  Lock,
  Pencil,
  Power,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthUser,
  getAllAvailableClasses,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
} from '../types/school';
import { CircularProgressRing } from './CircularProgressRing';
import { ReportCardPreview } from './ReportCardPreview';
import { MobileActionMenu } from './MobileActionMenu';
import {
  downloadBulkReportCardsPdf,
  downloadSingleReportCardPdf,
  sanitizePdfFileName,
} from '../utils/reportCardPdf';

interface ResultsListViewProps {
  authUser: AuthUser;
  results: ResultCardRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onCreateResult: () => void;
  onEditResult: (result: ResultCardRecord) => void;
  onDeleteResult: (id: string, studentName: string) => Promise<void>;
  onRecalculateRolls?: (className?: string) => Promise<{ updatedResults: number; updatedStudents: number }>;
  resultsPublished?: boolean;
  togglingResultPublish?: boolean;
  onToggleResultsPublished?: (published: boolean) => Promise<void>;
}

function normSessionKey(session: string | undefined, fallback: string): string {
  const clean = String(session || '').trim();
  return clean || String(fallback || '2026-27').trim() || '2026-27';
}

function normExamKey(examName: string | undefined): string {
  return String(examName || '').trim().toUpperCase() || 'UNTITLED EXAM';
}

function formatExamLabel(examKey: string): string {
  const upper = examKey.trim().toUpperCase();
  if (upper === 'HALF YEARLY EXAMINATION') return 'Half Yearly Examination';
  if (upper === 'FINAL YEAR EXAMINATION') return 'Final Year Examination';
  return examKey.trim();
}

function formatExamShort(examKey: string): string {
  const upper = examKey.trim().toUpperCase();
  if (upper === 'HALF YEARLY EXAMINATION') return 'Half Yearly';
  if (upper === 'FINAL YEAR EXAMINATION') return 'Final Year';
  return examKey.trim();
}

export const ResultsListView: React.FC<ResultsListViewProps> = ({
  authUser,
  results,
  classes,
  settings,
  onCreateResult,
  onEditResult,
  onDeleteResult,
  onRecalculateRolls,
  resultsPublished = false,
  togglingResultPublish = false,
  onToggleResultsPublished,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const resultCreationEnabled = settings.resultCreationEnabled ?? true;
  const defaultSession = normSessionKey(settings.defaultSession, '2026-27');

  // Step-by-step Year → Exam Type → Class selection (never dumps mixed years/exams blindly)
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedExam, setSelectedExam] = useState<string>('');
  const [selectedClass, setSelectedClass] = useState<string>(
    isSuperAdmin ? 'ALL' : authUser.assignedClass
  );
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'Pass' | 'Fail'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<ResultCardRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportState, setExportState] = useState<{
    scope: string;
    current: number;
    total: number;
    studentName: string;
  } | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [rankNotice, setRankNotice] = useState<string | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  const effectiveClass = isSuperAdmin ? selectedClass : authUser.assignedClass;
  const hasSelectedYearAndExam = Boolean(selectedSession && selectedExam);

  // Build Year / Session archive summaries (newest year first)
  const yearSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        session: string;
        totalResults: number;
        exams: Set<string>;
        classes: Set<string>;
      }
    >();

    for (const r of results) {
      const key = normSessionKey(r.session, defaultSession);
      let entry = map.get(key);
      if (!entry) {
        entry = { session: key, totalResults: 0, exams: new Set(), classes: new Set() };
        map.set(key, entry);
      }
      entry.totalResults += 1;
      entry.exams.add(normExamKey(r.examName));
      if (r.className.trim()) entry.classes.add(r.className.trim().toLowerCase());
    }

    // Always include default active session so users can see it clearly even before first result
    if (defaultSession && !map.has(defaultSession)) {
      map.set(defaultSession, {
        session: defaultSession,
        totalResults: 0,
        exams: new Set(),
        classes: new Set(),
      });
    }

    return Array.from(map.values())
      .map((item) => ({
        session: item.session,
        totalResults: item.totalResults,
        examCount: item.exams.size,
        classCount: item.classes.size,
      }))
      .sort((a, b) => b.session.localeCompare(a.session, undefined, { numeric: true }));
  }, [results, defaultSession]);

  // All saved results for the selected academic year
  const sessionResults = useMemo(() => {
    if (!selectedSession) return [];
    return results.filter(
      (r) => normSessionKey(r.session, defaultSession) === selectedSession
    );
  }, [results, selectedSession, defaultSession]);

  // Exam Type summaries inside the selected academic year
  const examSummaries = useMemo(() => {
    if (!selectedSession) return [];
    const map = new Map<
      string,
      {
        examKey: string;
        totalResults: number;
        passCount: number;
        failCount: number;
        classes: Set<string>;
      }
    >();

    for (const r of sessionResults) {
      const key = normExamKey(r.examName);
      let entry = map.get(key);
      if (!entry) {
        entry = { examKey: key, totalResults: 0, passCount: 0, failCount: 0, classes: new Set() };
        map.set(key, entry);
      }
      entry.totalResults += 1;
      if (r.status === 'Pass') entry.passCount += 1;
      else entry.failCount += 1;
      if (r.className.trim()) entry.classes.add(r.className.trim().toLowerCase());
    }

    return Array.from(map.values())
      .map((item) => ({
        examKey: item.examKey,
        label: formatExamLabel(item.examKey),
        shortLabel: formatExamShort(item.examKey),
        totalResults: item.totalResults,
        passCount: item.passCount,
        failCount: item.failCount,
        classCount: item.classes.size,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  }, [sessionResults, selectedSession]);

  // Results scoped strictly to chosen Year + Exam Type
  const yearExamResults = useMemo(() => {
    if (!selectedSession || !selectedExam) return [];
    return sessionResults.filter((r) => normExamKey(r.examName) === selectedExam);
  }, [sessionResults, selectedSession, selectedExam]);

  // Class counts inside chosen Year + Exam Type
  const classCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of yearExamResults) {
      const key = r.className.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [yearExamResults]);

  const classOptions = useMemo(() => {
    if (!isSuperAdmin) return [authUser.assignedClass];
    const base = new Set<string>(getAllAvailableClasses(classes));
    yearExamResults.forEach((r) => {
      if (r.className.trim()) base.add(r.className);
    });
    return Array.from(base);
  }, [classes, yearExamResults, isSuperAdmin, authUser.assignedClass]);

  const baseResults = useMemo(() => {
    if (!hasSelectedYearAndExam) return [];
    return yearExamResults.filter((r) => {
      if (effectiveClass !== 'ALL' && r.className.toLowerCase() !== effectiveClass.toLowerCase()) {
        return false;
      }
      if (selectedStatus !== 'ALL' && r.status !== selectedStatus) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          r.studentName.toLowerCase().includes(q) ||
          r.rollNo.toLowerCase().includes(q) ||
          r.className.toLowerCase().includes(q) ||
          r.examName.toLowerCase().includes(q) ||
          r.grade.toLowerCase() === q
        );
      }
      return true;
    });
  }, [hasSelectedYearAndExam, yearExamResults, effectiveClass, selectedStatus, searchTerm]);

  const filteredResults = useMemo(() => {
    return [...baseResults].sort((a, b) => {
      const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
    });
  }, [baseResults]);

  const handleSelectSession = (session: string) => {
    setSelectedSession(session);
    setSelectedExam('');
    setSelectedClass(isSuperAdmin ? 'ALL' : authUser.assignedClass);
    setSelectedStatus('ALL');
    setSearchTerm('');
  };

  const handleSelectExam = (examKey: string) => {
    setSelectedExam(examKey);
    setSelectedClass(isSuperAdmin ? 'ALL' : authUser.assignedClass);
    setSelectedStatus('ALL');
    setSearchTerm('');
  };

  const handleResetSelection = () => {
    setSelectedSession('');
    setSelectedExam('');
    setSelectedClass(isSuperAdmin ? 'ALL' : authUser.assignedClass);
    setSelectedStatus('ALL');
    setSearchTerm('');
  };

  const handlePrintList = () => {
    setPreviewResult(null);
    setTimeout(() => window.print(), 60);
  };

  const handleSingleDownloadPdf = async (res: ResultCardRecord) => {
    if (exportState) return;
    setExportState({
      scope: `single:${res.id}`,
      current: 1,
      total: 1,
      studentName: res.studentName,
    });
    try {
      await downloadSingleReportCardPdf(res, settings);
    } catch (err) {
      setRankNotice(err instanceof Error ? err.message : 'Could not export A4 PDF.');
    } finally {
      setExportState(null);
    }
  };

  const handleDownloadAllPdf = async () => {
    if (!filteredResults.length || exportState) return;
    const scopeName = `${selectedSession}_${formatExamShort(selectedExam)}_${
      effectiveClass !== 'ALL' ? effectiveClass : 'All_Classes'
    }_Results`;
    setExportState({
      scope: 'all',
      current: 0,
      total: filteredResults.length,
      studentName: filteredResults[0]?.studentName || '',
    });
    try {
      await downloadBulkReportCardsPdf(
        filteredResults,
        settings,
        `${sanitizePdfFileName(scopeName)}_A4.pdf`,
        (current, total, studentName) => {
          setExportState({ scope: 'all', current, total, studentName });
        }
      );
    } catch (err) {
      setRankNotice(err instanceof Error ? err.message : 'Could not export bulk A4 PDF.');
    } finally {
      setExportState(null);
    }
  };

  const handleAutoRankRolls = async () => {
    if (!onRecalculateRolls) return;
    setRecalculating(true);
    setRankNotice(null);
    try {
      const scopeClass = effectiveClass !== 'ALL' ? effectiveClass : undefined;
      const res = await onRecalculateRolls(scopeClass);
      setRankNotice(
        `Roll Nos updated by marks (${res.updatedResults} result(s), ${res.updatedStudents} student(s)${
          scopeClass ? ` in ${scopeClass}` : ' across all classes'
        }).`
      );
    } catch (err) {
      setRankNotice(err instanceof Error ? err.message : 'Could not update Roll Nos.');
    } finally {
      setRecalculating(false);
    }
  };

  const isBusy = Boolean(exportState);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Sticky Header */}
      <div className="no-print lg:sticky lg:top-0 z-20 -mx-3 sm:-mx-6 lg:-mx-7 -mt-3.5 sm:-mt-6 lg:-mt-6 px-3 sm:px-6 lg:px-7 py-2.5 sm:py-3.5 bg-white/95 backdrop-blur-sm border-b border-stone-200/90 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-2xl font-extrabold text-[#0f1b33] tracking-tight flex items-center gap-1.5 sm:gap-2">
              <FolderArchive className="w-4 h-4 sm:w-5 sm:h-5 text-[#0b245b] shrink-0" />
              <span className="sm:hidden">Results</span>
              <span className="hidden sm:inline">Results Archive</span>
            </h1>
            <p className="text-[11px] sm:text-xs font-medium text-stone-500 mt-0.5 tabular-nums truncate">
              {hasSelectedYearAndExam ? (
                <>
                  <span className="font-bold text-[#0b245b]">{selectedSession}</span> ·{' '}
                  <span className="font-bold text-[#0f1b33]">{formatExamShort(selectedExam)}</span> ·{' '}
                  {filteredResults.length}
                  <span className="hidden sm:inline">
                    {' '}
                    {filteredResults.length === 1 ? 'result' : 'results'}
                    {effectiveClass !== 'ALL' ? ` · ${effectiveClass}` : ' · All Classes'}
                  </span>
                </>
              ) : (
                <>
                  <span className="sm:hidden">
                    {results.length} saved · {yearSummaries.length} yrs
                  </span>
                  <span className="hidden sm:inline">
                    {results.length} total saved {results.length === 1 ? 'result' : 'results'} across{' '}
                    {yearSummaries.length} academic {yearSummaries.length === 1 ? 'year' : 'years'} · Select Year &amp; Exam Type to view
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Mobile Compact Header Actions */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCreateResult}
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                resultCreationEnabled
                  ? 'bg-[#0b245b] text-white hover:bg-[#081b45]'
                  : 'bg-red-100 text-red-800 border border-red-200'
              }`}
            >
              {resultCreationEnabled ? <FilePlus2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {resultCreationEnabled ? 'New' : 'OFF'}
            </button>

            <MobileActionMenu
              label="Result options"
              items={[
                {
                  id: 'change-year-exam',
                  label: 'Change Year / Exam',
                  icon: <ArrowLeft className="w-4 h-4 text-[#0b245b]" />,
                  hidden: !selectedSession,
                  onClick: handleResetSelection,
                },
                {
                  id: 'download-all-pdf',
                  label:
                    exportState?.scope === 'all'
                      ? `Exporting ${exportState.current}/${exportState.total}...`
                      : `Download All A4 PDF (${filteredResults.length})`,
                  icon: <Download className="w-4 h-4 text-amber-700" />,
                  tone: 'amber',
                  disabled: isBusy,
                  hidden: !hasSelectedYearAndExam || filteredResults.length === 0,
                  onClick: () => void handleDownloadAllPdf(),
                },
                {
                  id: 'auto-rank-rolls',
                  label: recalculating ? 'Ranking Roll Nos...' : 'Auto-Rank Roll Nos',
                  icon: <ArrowUpDown className="w-4 h-4 text-[#0b245b]" />,
                  disabled: recalculating,
                  hidden: !hasSelectedYearAndExam || !onRecalculateRolls || filteredResults.length === 0,
                  onClick: () => void handleAutoRankRolls(),
                },
                {
                  id: 'toggle-student-publish',
                  label: togglingResultPublish
                    ? 'Updating Publish...'
                    : resultsPublished
                      ? 'Student Publish: ON (Hide)'
                      : 'Student Publish: OFF (Publish)',
                  icon: (
                    <Power
                      className={`w-4 h-4 ${resultsPublished ? 'text-emerald-700' : 'text-amber-700'}`}
                    />
                  ),
                  tone: resultsPublished ? 'default' : 'amber',
                  disabled: togglingResultPublish,
                  hidden: !onToggleResultsPublished,
                  onClick: () => void onToggleResultsPublished?.(!resultsPublished),
                },
                {
                  id: 'print-list',
                  label: 'Print Results List',
                  icon: <Printer className="w-4 h-4 text-[#0b245b]" />,
                  hidden: !hasSelectedYearAndExam || filteredResults.length === 0,
                  onClick: handlePrintList,
                },
                {
                  id: 'status-all',
                  label: 'Status: All Results',
                  active: selectedStatus === 'ALL',
                  dividerBefore: true,
                  hidden: !hasSelectedYearAndExam,
                  onClick: () => setSelectedStatus('ALL'),
                },
                {
                  id: 'status-pass',
                  label: `Status: Pass Only (≥${settings.passPercentage}%)`,
                  active: selectedStatus === 'Pass',
                  hidden: !hasSelectedYearAndExam,
                  onClick: () => setSelectedStatus('Pass'),
                },
                {
                  id: 'status-fail',
                  label: `Status: Fail Only (<${settings.passPercentage}%)`,
                  active: selectedStatus === 'Fail',
                  hidden: !hasSelectedYearAndExam,
                  onClick: () => setSelectedStatus('Fail'),
                },
              ]}
            />
          </div>

          {/* Desktop Action Buttons */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            {selectedSession && (
              <button
                type="button"
                onClick={handleResetSelection}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-stone-200 bg-white text-[#0b245b] text-xs font-bold hover:bg-stone-50 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Change Year / Exam
              </button>
            )}

            <button
              type="button"
              onClick={onCreateResult}
              title={
                resultCreationEnabled
                  ? 'Create Result Card'
                  : 'Create Result is currently OFF (Super Admin control)'
              }
              className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                resultCreationEnabled
                  ? 'bg-[#0b245b] text-white hover:bg-[#081b45]'
                  : 'bg-red-100 text-red-800 border border-red-200 hover:bg-red-200'
              }`}
            >
              {resultCreationEnabled ? <FilePlus2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              {resultCreationEnabled ? 'Create Result' : 'Create Result OFF'}
            </button>

            {hasSelectedYearAndExam && filteredResults.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleDownloadAllPdf()}
                className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-[#e5a91f] text-[#0f1b33] text-sm font-extrabold hover:bg-[#e5ad12] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {exportState?.scope === 'all' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    PDF {exportState.current}/{exportState.total}...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Download All A4 ({filteredResults.length})
                  </>
                )}
              </button>
            )}

            {hasSelectedYearAndExam && onRecalculateRolls && filteredResults.length > 0 && (
              <button
                type="button"
                disabled={recalculating}
                onClick={() => void handleAutoRankRolls()}
                title="Re-assign Roll Nos per class based on total marks"
                className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border border-stone-200 bg-white text-[#0f1b33] text-sm font-semibold hover:bg-stone-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {recalculating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUpDown className="w-4 h-4 text-[#0b245b]" />
                )}
                {recalculating ? 'Ranking...' : 'Auto-Rank Roll Nos'}
              </button>
            )}

            {onToggleResultsPublished && (
              <button
                type="button"
                disabled={togglingResultPublish}
                onClick={() => void onToggleResultsPublished(!resultsPublished)}
                title={
                  resultsPublished
                    ? 'Click to HIDE results from Student Dashboard'
                    : 'Click to PUBLISH results on Student Dashboard'
                }
                className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  resultsPublished
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                }`}
              >
                {togglingResultPublish ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Power className="w-4 h-4" />
                )}
                {resultsPublished ? 'Student Result: ON' : 'Student Result: OFF'}
              </button>
            )}

            {hasSelectedYearAndExam && filteredResults.length > 0 && (
              <button
                type="button"
                onClick={handlePrintList}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-stone-200 bg-white text-[#0f1b33] text-sm font-semibold hover:bg-stone-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Print List
              </button>
            )}
          </div>
        </div>

        {/* Active Year / Exam / Class Filter Bar (only shown once BOTH Year and Exam are chosen) */}
        {hasSelectedYearAndExam && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-0.5">
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <select
                value={selectedSession}
                onChange={(e) => handleSelectSession(e.target.value)}
                aria-label="Select Academic Year"
                className="h-9 px-3 text-xs sm:text-sm bg-[#eef1f6] border border-stone-200 rounded-xl text-[#0b245b] font-extrabold focus:outline-none focus:border-[#0b245b] cursor-pointer"
              >
                {yearSummaries.map((yr) => (
                  <option key={yr.session} value={yr.session}>
                    Year: {yr.session} ({yr.totalResults})
                  </option>
                ))}
              </select>

              <select
                value={selectedExam}
                onChange={(e) => handleSelectExam(e.target.value)}
                aria-label="Select Exam Type"
                className="h-9 px-3 text-xs sm:text-sm bg-[#eef1f6] border border-stone-200 rounded-xl text-[#0b245b] font-extrabold focus:outline-none focus:border-[#0b245b] cursor-pointer"
              >
                {examSummaries.map((ex) => (
                  <option key={ex.examKey} value={ex.examKey}>
                    {ex.shortLabel} ({ex.totalResults})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              {isSuperAdmin && (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  aria-label="Filter by Class"
                  className="h-9 px-3 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-bold focus:outline-none focus:border-[#0b245b] cursor-pointer"
                >
                  <option value="ALL">All Classes ({yearExamResults.length})</option>
                  {classOptions.map((c) => {
                    const count = classCountMap.get(c.trim().toLowerCase()) ?? 0;
                    return (
                      <option key={c} value={c}>
                        {c} ({count})
                      </option>
                    );
                  })}
                </select>
              )}

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as 'ALL' | 'Pass' | 'Fail')}
                aria-label="Filter by Pass/Fail"
                className={`h-9 px-3 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-semibold focus:outline-none focus:border-[#0b245b] cursor-pointer ${
                  !isSuperAdmin ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <option value="ALL">All Status</option>
                <option value="Pass">Pass Only (&ge;{settings.passPercentage})</option>
                <option value="Fail">Fail Only (&lt;{settings.passPercentage})</option>
              </select>
            </div>

            <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student, roll, grade..."
                className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
              />
            </div>
          </div>
        )}

        {exportState && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#fff8e6] border border-[#e5a91f] text-xs font-bold text-[#0f1b33]">
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <Loader2 className="w-4 h-4 text-[#0b245b] animate-spin shrink-0" />
              Preparing Full A4 PDF ({exportState.current}/{exportState.total}):{' '}
              <span className="text-[#0b245b] truncate">{exportState.studentName}</span>
            </span>
            <span className="tabular-nums shrink-0 text-stone-600">Full A4 per student</span>
          </div>
        )}
      </div>

      {!resultCreationEnabled && (
        <div className="no-print flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-[11px] sm:text-sm font-semibold text-red-800">
          <Lock className="w-3.5 h-3.5 text-red-600 shrink-0" />
          <span className="sm:hidden">Create Result is OFF</span>
          <span className="hidden sm:inline">
            Create Result abhi OFF hai. Naya result banane ke liye Super Admin ko ise ON karna hoga.
          </span>
        </div>
      )}

      {onToggleResultsPublished && (
        <div
          className={`no-print flex items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs font-semibold ${
            resultsPublished
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="sm:hidden font-bold">
            Student Result: {resultsPublished ? 'ON' : 'OFF'}
          </span>
          <span className="hidden sm:inline">
            {resultsPublished
              ? 'Student Dashboard Publish ON hai — uploaded results ab students ko dikh rahe hain.'
              : 'Student Dashboard Publish OFF hai — result upload karne ke baad "Student Result: OFF" button dabakar ON karein tabhi students ko dikhega.'}
          </span>
          <button
            type="button"
            disabled={togglingResultPublish}
            onClick={() => void onToggleResultsPublished(!resultsPublished)}
            className={`px-2.5 sm:px-3 py-1 rounded-full text-[10.5px] sm:text-[11px] font-extrabold cursor-pointer disabled:opacity-60 shrink-0 ${
              resultsPublished
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-[#0b245b] text-[#fff1b8] hover:bg-[#103075]'
            }`}
          >
            {resultsPublished ? 'OFF' : 'Publish'}
          </button>
        </div>
      )}

      {rankNotice && (
        <div className="no-print flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] sm:text-sm font-semibold text-emerald-800">
          <span>{rankNotice}</span>
          <button
            type="button"
            onClick={() => setRankNotice(null)}
            className="p-0.5 text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* STEP 1: SELECT ACADEMIC YEAR */}
      {!selectedSession && (
        <div className="no-print bg-white border border-stone-200/90 rounded-2xl p-3.5 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
          <div>
            <div className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#0b245b]">
              <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#e5a91f]" />
              Step 1 · Year
            </div>
            <h2 className="text-sm sm:text-lg font-extrabold text-[#0f1b33] mt-0.5">
              Select Year
            </h2>
            <p className="hidden sm:block text-xs text-stone-500 mt-0.5">
              Sabhi saalon (years) ke results yahan safely save hain. Kisi bhi year par click karke uske exams aur results dekhein.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
            {yearSummaries.map((yr) => {
              const isCurrent = yr.session === defaultSession;
              return (
                <button
                  key={yr.session}
                  type="button"
                  onClick={() => handleSelectSession(yr.session)}
                  className="group text-left rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-[#0b245b] hover:bg-blue-50/40 p-2.5 sm:p-4 transition-all cursor-pointer flex items-center justify-between gap-2 shadow-2xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm sm:text-lg font-black text-[#0f1b33] tabular-nums">
                        {yr.session}
                      </span>
                      {isCurrent && (
                        <span className="px-1.5 py-0.2 rounded-full bg-[#e5a91f]/25 text-[#0b245b] text-[9px] sm:text-[10px] font-extrabold">
                          Now
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] sm:text-xs font-semibold text-stone-500 tabular-nums truncate">
                      {yr.totalResults} saved · {yr.examCount} ex
                      <span className="hidden sm:inline"> · {yr.classCount} cls</span>
                    </div>
                  </div>
                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#eef1f6] group-hover:bg-[#0b245b] text-[#0b245b] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 2: SELECT EXAM TYPE INSIDE CHOSEN YEAR */}
      {selectedSession && !selectedExam && (
        <div className="no-print bg-white border border-stone-200/90 rounded-2xl p-3.5 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
          <div>
            <button
              type="button"
              onClick={handleResetSelection}
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-[#0b245b] hover:underline mb-1 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              Years
            </button>
            <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#0b245b]">
              <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#e5a91f]" />
              Step 2 · {selectedSession}
            </div>
            <h2 className="text-sm sm:text-lg font-extrabold text-[#0f1b33] mt-0.5">
              Select Exam
            </h2>
            <p className="hidden sm:block text-xs text-stone-500 mt-0.5">
              Exam type select karte hi us exam ke sabhi classes ke results aur class selector khul jayenge.
            </p>
          </div>

          {examSummaries.length === 0 ? (
            <div className="py-8 text-center space-y-2.5 rounded-xl bg-stone-50 border border-dashed border-stone-300">
              <p className="text-xs sm:text-sm font-semibold text-stone-600">
                No results in <span className="font-extrabold text-[#0b245b]">{selectedSession}</span>
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleResetSelection}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-stone-100 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={onCreateResult}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold hover:bg-[#081b45] cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Create
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
              {examSummaries.map((ex) => (
                <button
                  key={ex.examKey}
                  type="button"
                  onClick={() => handleSelectExam(ex.examKey)}
                  className="group text-left rounded-xl sm:rounded-2xl border border-stone-200 bg-white hover:border-[#0b245b] hover:bg-blue-50/40 p-2.5 sm:p-4 transition-all cursor-pointer flex items-center justify-between gap-2 shadow-2xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#0f1b33] truncate">
                      {ex.shortLabel}
                    </div>
                    <div className="text-[10.5px] sm:text-xs font-semibold text-stone-500 tabular-nums">
                      {ex.totalResults} · {ex.classCount} cls
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold tabular-nums">
                      <span className="text-emerald-700">{ex.passCount}P</span>
                      <span className="text-stone-300">·</span>
                      <span className="text-red-600">{ex.failCount}F</span>
                    </div>
                  </div>
                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#eef1f6] group-hover:bg-[#0b245b] text-[#0b245b] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 3: RESULTS TABLE (ONLY AFTER YEAR + EXAM TYPE ARE SELECTED) */}
      {hasSelectedYearAndExam && (
        <div
          className={`bg-white border border-stone-200/90 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 ${
            previewResult ? 'no-print' : 'print-only-container'
          }`}
        >
          {/* Breadcrumb + Quick Class Selector Pills */}
          <div className="no-print space-y-3 pb-3 border-b border-stone-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={handleResetSelection}
                  className="text-stone-500 hover:text-[#0b245b] hover:underline cursor-pointer"
                >
                  All Years
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-300" />
                <button
                  type="button"
                  onClick={() => setSelectedExam('')}
                  className="text-[#0b245b] hover:underline cursor-pointer"
                >
                  {selectedSession}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-300" />
                <span className="text-[#0f1b33]">{formatExamLabel(selectedExam)}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExam('')}
                className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
              >
                Switch Exam Type
              </button>
            </div>

            {isSuperAdmin && classOptions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedClass('ALL')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border transition-colors ${
                    effectiveClass === 'ALL'
                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-[#0b245b]'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  All Classes ({yearExamResults.length})
                </button>
                {classOptions.map((c) => {
                  const count = classCountMap.get(c.trim().toLowerCase()) ?? 0;
                  if (count === 0 && effectiveClass !== c) return null;
                  const active = effectiveClass.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSelectedClass(c)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border transition-colors tabular-nums ${
                        active
                          ? 'bg-amber-500 text-[#0b245b] border-amber-500'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-[#0b245b]'
                      }`}
                    >
                      {c} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <h2 className="text-center text-base font-extrabold text-[#0f1b33]">
            {settings.schoolName} — {selectedSession} · {formatExamLabel(selectedExam)} ·{' '}
            {effectiveClass === 'ALL' ? 'All Classes' : effectiveClass} Result
          </h2>

          {filteredResults.length === 0 ? (
            <div className="py-14 text-center">
              <p className="text-sm font-medium text-stone-600 mb-3">
                No result cards found in {selectedSession} · {formatExamShort(selectedExam)}
                {effectiveClass !== 'ALL' ? ` (${effectiveClass})` : ''}.
              </p>
              <button
                type="button"
                onClick={onCreateResult}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0b245b] text-white text-sm font-bold hover:bg-[#081b45] transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Create Result Card
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Compact Essential Result Cards */}
              <div className="sm:hidden divide-y divide-stone-100 -mx-2">
                {filteredResults.map((row) => {
                  const isExportingRow = exportState?.scope === `single:${row.id}`;
                  return (
                    <div key={row.id} className="py-3 px-2 flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#0b245b] tabular-nums shrink-0">
                            #{row.rollNo}
                          </span>
                          <span className="text-sm font-extrabold text-[#0f1b33] truncate">
                            {row.studentName}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 tabular-nums">
                          <span className="font-semibold text-stone-700">
                            {row.className} ({row.section})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#0f1b33]">
                            {row.totalObtained}/{row.totalMax} ({row.percentage.toFixed(1)}%)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-extrabold text-[#0b245b]">{row.grade}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-bold ${
                              row.status === 'Pass' ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {row.status}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => setPreviewResult(row)}
                          title="View Report Card"
                          className="w-9 h-9 rounded-lg border border-stone-200 bg-white text-[#0b245b] flex items-center justify-center cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSingleDownloadPdf(row)}
                          title="Download A4 PDF"
                          className="w-9 h-9 rounded-lg bg-[#0b245b] text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          {isExportingRow ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                        </button>
                        <MobileActionMenu
                          showAlways
                          label={`Actions for ${row.studentName}`}
                          buttonClassName="!w-9 !h-9 !rounded-lg !border-stone-200"
                          items={[
                            {
                              id: 'edit',
                              label: 'Edit Result',
                              icon: <Pencil className="w-4 h-4 text-[#0b245b]" />,
                              onClick: () => onEditResult(row),
                            },
                            {
                              id: 'delete',
                              label:
                                confirmDeleteId === row.id
                                  ? 'Tap Again to Confirm Delete'
                                  : 'Delete Result',
                              icon: <Trash2 className="w-4 h-4 text-red-600" />,
                              tone: 'danger',
                              dividerBefore: true,
                              onClick: () => {
                                if (confirmDeleteId === row.id) {
                                  void onDeleteResult(row.id, row.studentName).then(() =>
                                    setConfirmDeleteId(null)
                                  );
                                } else {
                                  setConfirmDeleteId(row.id);
                                }
                              },
                            },
                          ]}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Full 10-Column Results Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0f1b33] text-white text-xs font-bold">
                      <th className="py-3 px-4 rounded-tl-xl">Roll</th>
                      <th className="py-3 px-4">Name</th>
                      <th className="py-3 px-4">Class</th>
                      <th className="py-3 px-4">Section</th>
                      <th className="py-3 px-4">Year / Exam</th>
                      <th className="py-3 px-4">Total</th>
                      <th className="py-3 px-4 text-center">%</th>
                      <th className="py-3 px-4">Grade</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right rounded-tr-xl no-print">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-sm">
                    {filteredResults.map((row) => {
                      const isExportingRow = exportState?.scope === `single:${row.id}`;
                      return (
                        <tr key={row.id} className="hover:bg-orange-50/30 transition-colors">
                          <td className="py-3 px-4 font-bold text-[#0b245b] tabular-nums">
                            {row.rollNo}
                          </td>
                          <td className="py-3 px-4 font-bold text-[#0f1b33]">{row.studentName}</td>
                          <td className="py-3 px-4 text-stone-700 font-medium">{row.className}</td>
                          <td className="py-3 px-4 text-stone-700">{row.section}</td>
                          <td className="py-3 px-4 text-xs font-medium text-stone-600">
                            <span className="font-bold text-[#0b245b]">
                              {normSessionKey(row.session, defaultSession)}
                            </span>{' '}
                            · {formatExamShort(normExamKey(row.examName))}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#0f1b33] tabular-nums">
                            {row.totalObtained}/{row.totalMax}
                          </td>
                          <td className="py-2 px-4 text-center">
                            <CircularProgressRing
                              percentage={row.percentage}
                              size={38}
                              strokeWidth={4}
                              fontSize={9}
                            />
                          </td>
                          <td className="py-3 px-4 font-extrabold text-[#0f1b33]">{row.grade}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-bold ${
                                row.status === 'Pass' ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleSingleDownloadPdf(row)}
                                title="Download Full A4 PDF"
                                className="p-1.5 rounded-lg text-[#0b245b] hover:bg-orange-50 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isExportingRow ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Download className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPreviewResult(row)}
                                title="View Report Card"
                                className="p-1.5 rounded-lg text-stone-600 hover:text-[#0b245b] hover:bg-orange-50 transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditResult(row)}
                                title="Edit Result"
                                className="p-1.5 rounded-lg text-stone-600 hover:text-[#0b245b] hover:bg-orange-50 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {confirmDeleteId === row.id ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteResult(row.id, row.studentName);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-xs font-bold bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(row.id)}
                                  title="Delete Result"
                                  className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Report Card Quick-View Modal */}
      {previewResult && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-[740px] w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl print:max-h-none print:shadow-none print:rounded-none">
            <div className="no-print px-5 py-3.5 bg-[#0b245b] sibaq-hero-pattern text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">
                  {previewResult.studentName} — Report Card
                </h3>
                <p className="text-xs text-white/85">
                  {previewResult.session} · {previewResult.examName} · {previewResult.className} ({previewResult.section}) · Roll{' '}
                  {previewResult.rollNo}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewResult;
                    setPreviewResult(null);
                    onEditResult(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-xl cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSingleDownloadPdf(previewResult)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold bg-[#e5a91f] text-[#0f1b33] rounded-xl hover:bg-[#e5ad12] cursor-pointer disabled:opacity-50"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-[#0f1b33] text-white rounded-xl hover:bg-[#1a1a1a] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  className="p-1.5 rounded-lg text-white/85 hover:bg-white/15 cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto bg-[#eef1f6] print-only-container">
              <ReportCardPreview
                draft={previewResult}
                settings={settings}
                cardRef={modalCardRef}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

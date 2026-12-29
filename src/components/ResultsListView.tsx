import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Eye,
  FilePlus2,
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
  STANDARD_EXAMS,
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
  const [selectedClass, setSelectedClass] = useState<string>(
    isSuperAdmin ? 'ALL' : authUser.assignedClass
  );
  const [selectedExam, setSelectedExam] = useState<string>('ALL');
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

  const classOptions = useMemo(() => {
    if (!isSuperAdmin) return [authUser.assignedClass];
    const base = new Set<string>(getAllAvailableClasses(classes));
    results.forEach((r) => base.add(r.className));
    return Array.from(base);
  }, [classes, results, isSuperAdmin, authUser.assignedClass]);

  const examOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_EXAMS);
    results.forEach((r) => {
      if (r.examName.trim()) set.add(r.examName.trim().toUpperCase());
    });
    return Array.from(set);
  }, [results]);

  const baseResults = useMemo(() => {
    return results.filter((r) => {
      if (effectiveClass !== 'ALL' && r.className.toLowerCase() !== effectiveClass.toLowerCase()) {
        return false;
      }
      if (selectedExam !== 'ALL' && r.examName.trim().toUpperCase() !== selectedExam) {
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
  }, [results, effectiveClass, selectedExam, selectedStatus, searchTerm]);

  const filteredResults = useMemo(() => {
    return [...baseResults].sort((a, b) => {
      const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
    });
  }, [baseResults]);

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
    const scopeName =
      effectiveClass !== 'ALL' ? `${effectiveClass}_Results` : 'All_Classes_Results';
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
      <div className="no-print lg:sticky lg:top-0 z-20 -mx-3.5 sm:-mx-6 lg:-mx-7 -mt-4 sm:-mt-6 lg:-mt-7 px-3.5 sm:px-6 lg:px-7 py-3 sm:py-3.5 bg-white/95 backdrop-blur-sm border-b border-stone-200/90 space-y-2.5">
        <div className="flex items-start sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0f1b33] tracking-tight">Results</h1>
            <p className="text-xs font-medium text-stone-500 mt-0.5 tabular-nums">
              <span className="sm:hidden">
                {filteredResults.length} {filteredResults.length === 1 ? 'result' : 'results'}
                {!isSuperAdmin ? ` · ${authUser.assignedClass}` : ''}
                {selectedStatus !== 'ALL' ? ` · ${selectedStatus} Only` : ''}
              </span>
              <span className="hidden sm:inline">
                {!isSuperAdmin
                  ? `${authUser.assignedClass} · Roll Nos auto-ranked by total marks (highest = Roll 01)`
                  : 'Roll Nos auto-update per class by total marks (highest = Roll 01)'}
              </span>
            </p>
          </div>

          {/* Mobile Compact Header Actions: Create + 3-Dots */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCreateResult}
              className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                resultCreationEnabled
                  ? 'bg-[#0b245b] text-white hover:bg-[#081b45]'
                  : 'bg-red-100 text-red-800 border border-red-200'
              }`}
            >
              {resultCreationEnabled ? (
                <FilePlus2 className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              {resultCreationEnabled ? 'Create' : 'OFF'}
            </button>

            <MobileActionMenu
              label="Result options"
              items={[
                {
                  id: 'download-all-pdf',
                  label:
                    exportState?.scope === 'all'
                      ? `Exporting ${exportState.current}/${exportState.total}...`
                      : `Download All A4 PDF (${filteredResults.length})`,
                  icon: <Download className="w-4 h-4 text-amber-700" />,
                  tone: 'amber',
                  disabled: isBusy,
                  hidden: filteredResults.length === 0,
                  onClick: () => void handleDownloadAllPdf(),
                },
                {
                  id: 'auto-rank-rolls',
                  label: recalculating ? 'Ranking Roll Nos...' : 'Auto-Rank Roll Nos',
                  icon: <ArrowUpDown className="w-4 h-4 text-[#0b245b]" />,
                  disabled: recalculating,
                  hidden: !onRecalculateRolls || results.length === 0,
                  onClick: () => void handleAutoRankRolls(),
                },
                {
                  id: 'toggle-student-publish',
                  label: togglingResultPublish
                    ? 'Updating Publish...'
                    : resultsPublished
                      ? 'Student Publish: ON (Hide)'
                      : 'Student Publish: OFF (Publish)',
                  icon: <Power className={`w-4 h-4 ${resultsPublished ? 'text-emerald-700' : 'text-amber-700'}`} />,
                  tone: resultsPublished ? 'default' : 'amber',
                  disabled: togglingResultPublish,
                  hidden: !onToggleResultsPublished,
                  onClick: () => void onToggleResultsPublished?.(!resultsPublished),
                },
                {
                  id: 'print-list',
                  label: 'Print Results List',
                  icon: <Printer className="w-4 h-4 text-[#0b245b]" />,
                  onClick: handlePrintList,
                },
                {
                  id: 'status-all',
                  label: 'Status: All Results',
                  active: selectedStatus === 'ALL',
                  dividerBefore: true,
                  onClick: () => setSelectedStatus('ALL'),
                },
                {
                  id: 'status-pass',
                  label: `Status: Pass Only (≥${settings.passPercentage}%)`,
                  active: selectedStatus === 'Pass',
                  onClick: () => setSelectedStatus('Pass'),
                },
                {
                  id: 'status-fail',
                  label: `Status: Fail Only (<${settings.passPercentage}%)`,
                  active: selectedStatus === 'Fail',
                  onClick: () => setSelectedStatus('Fail'),
                },
              ]}
            />
          </div>

          {/* Desktop Full Filters & Action Buttons */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student, roll, grade..."
                className="h-10 pl-9 pr-3 w-44 sm:w-52 text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
              />
            </div>

            <select
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              aria-label="Filter by Examination"
              className="h-10 px-3 text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-medium focus:outline-none focus:border-[#0b245b] cursor-pointer"
            >
              <option value="ALL">All Exams</option>
              {examOptions.map((ex) => (
                <option key={ex} value={ex}>
                  {ex === 'HALF YEARLY EXAMINATION'
                    ? 'Half Yearly Examination'
                    : ex === 'FINAL YEAR EXAMINATION'
                      ? 'Final Year Examination'
                      : ex}
                </option>
              ))}
            </select>

            {isSuperAdmin && (
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                aria-label="Filter by Class"
                className="h-10 px-3 text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-medium focus:outline-none focus:border-[#0b245b] cursor-pointer"
              >
                <option value="ALL">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as 'ALL' | 'Pass' | 'Fail')}
              aria-label="Filter by Pass/Fail"
              className="h-10 px-3 text-sm bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-medium focus:outline-none focus:border-[#0b245b] cursor-pointer"
            >
              <option value="ALL">All Status</option>
              <option value="Pass">Pass Only (&ge;{settings.passPercentage})</option>
              <option value="Fail">Fail Only (&lt;{settings.passPercentage})</option>
            </select>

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
              {resultCreationEnabled ? (
                <FilePlus2 className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              {resultCreationEnabled ? 'Create Result' : 'Create Result OFF'}
            </button>

            {filteredResults.length > 0 && (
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

            {onRecalculateRolls && results.length > 0 && (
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

            <button
              type="button"
              onClick={handlePrintList}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-stone-200 bg-white text-[#0f1b33] text-sm font-semibold hover:bg-stone-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print List
            </button>
          </div>
        </div>

        {/* Mobile Compact Essential Filter Bar (Search + Class & Exam only) */}
        <div className="sm:hidden space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student name or roll..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-[#eef1f6]/70 border border-stone-200 rounded-xl text-[#0f1b33] focus:bg-white focus:outline-none focus:border-[#0b245b]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {isSuperAdmin && (
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                aria-label="Filter by Class"
                className="h-9 px-2.5 text-xs bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-semibold focus:outline-none focus:border-[#0b245b] min-w-0"
              >
                <option value="ALL">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            <select
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              aria-label="Filter by Examination"
              className={`h-9 px-2.5 text-xs bg-white border border-stone-200 rounded-xl text-[#0f1b33] font-semibold focus:outline-none focus:border-[#0b245b] min-w-0 ${
                !isSuperAdmin ? 'col-span-2' : ''
              }`}
            >
              <option value="ALL">All Exams</option>
              {examOptions.map((ex) => (
                <option key={ex} value={ex}>
                  {ex === 'HALF YEARLY EXAMINATION'
                    ? 'Half Yearly'
                    : ex === 'FINAL YEAR EXAMINATION'
                      ? 'Final Year'
                      : ex}
                </option>
              ))}
            </select>
          </div>
        </div>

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
        <div className="no-print flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm font-semibold text-red-800">
          <Lock className="w-4 h-4 text-red-600 shrink-0" />
          <span>
            Create Result abhi OFF hai. Naya result banane ke liye Super Admin ko ise ON karna hoga.
          </span>
        </div>
      )}

      {onToggleResultsPublished && (
        <div
          className={`no-print flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            resultsPublished
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>
            {resultsPublished
              ? 'Student Dashboard Publish ON hai — uploaded results ab students ko dikh rahe hain.'
              : 'Student Dashboard Publish OFF hai — result upload karne ke baad "Student Result: OFF" button dabakar ON karein tabhi students ko dikhega.'}
          </span>
          <button
            type="button"
            disabled={togglingResultPublish}
            onClick={() => void onToggleResultsPublished(!resultsPublished)}
            className={`px-3 py-1 rounded-full text-[11px] font-extrabold cursor-pointer disabled:opacity-60 ${
              resultsPublished
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-[#0b245b] text-[#fff1b8] hover:bg-[#103075]'
            }`}
          >
            {resultsPublished ? 'Turn OFF' : 'Publish Now (ON)'}
          </button>
        </div>
      )}

      {rankNotice && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-semibold text-emerald-800">
          <span>{rankNotice}</span>
          <button
            type="button"
            onClick={() => setRankNotice(null)}
            className="p-0.5 text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Results Table Card */}
      <div
        className={`bg-white border border-stone-200/90 rounded-2xl p-5 shadow-xs ${
          previewResult ? 'no-print' : 'print-only-container'
        }`}
      >
        <h2 className="text-center text-base font-extrabold text-[#0f1b33] mb-4">
          {settings.schoolName} — {effectiveClass === 'ALL' ? 'All Classes' : effectiveClass}
          {selectedExam !== 'ALL'
            ? ` · ${
                selectedExam === 'HALF YEARLY EXAMINATION'
                  ? 'Half Yearly Examination'
                  : selectedExam === 'FINAL YEAR EXAMINATION'
                    ? 'Final Year Examination'
                    : selectedExam
              }`
            : ''}{' '}
          Result
        </h2>

        {filteredResults.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-sm font-medium text-stone-600 mb-3">
              No result cards found
              {effectiveClass !== 'ALL' ? ` in ${effectiveClass}` : ''}.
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
                  <th className="py-3 px-4">Exam</th>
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
                        {row.examName.toUpperCase() === 'HALF YEARLY EXAMINATION'
                          ? 'Half Yearly'
                          : row.examName.toUpperCase() === 'FINAL YEAR EXAMINATION'
                            ? 'Final Year'
                            : row.examName}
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
                  {previewResult.className} · Section {previewResult.section} · Roll{' '}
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

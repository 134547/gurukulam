import React, { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  ArrowUpDown,
  Download,
  Eye,
  FilePlus2,
  Loader2,
  Pencil,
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

interface ResultsListViewProps {
  authUser: AuthUser;
  results: ResultCardRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onCreateResult: () => void;
  onEditResult: (result: ResultCardRecord) => void;
  onDeleteResult: (id: string, studentName: string) => Promise<void>;
  onRecalculateRolls?: (className?: string) => Promise<{ updatedResults: number; updatedStudents: number }>;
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
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [selectedClass, setSelectedClass] = useState<string>(
    isSuperAdmin ? 'ALL' : authUser.assignedClass
  );
  const [selectedExam, setSelectedExam] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'Pass' | 'Fail'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<ResultCardRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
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

  const handleModalDownloadPdf = async () => {
    if (!modalCardRef.current || !previewResult) return;
    setExportingPdf(true);
    try {
      const dataUrl = await toPng(modalCardRef.current, {
        quality: 1,
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        cacheBust: true,
      });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgProps = pdf.getImageProperties(dataUrl);
      const margin = 8;
      const maxW = pageWidth - margin * 2;
      const maxH = pageHeight - margin * 2;
      let renderW = maxW;
      let renderH = (imgProps.height * renderW) / imgProps.width;
      if (renderH > maxH) {
        renderH = maxH;
        renderW = (imgProps.width * renderH) / imgProps.height;
      }
      pdf.addImage(dataUrl, 'PNG', (pageWidth - renderW) / 2, margin, renderW, renderH);
      const safeName = previewResult.studentName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      pdf.save(`${safeName}_Report_Card.pdf`);
    } finally {
      setExportingPdf(false);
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

  return (
    <div className="space-y-5">
      <div className="no-print sticky top-[52px] lg:top-0 z-20 -mx-3.5 sm:-mx-6 lg:-mx-7 -mt-4 sm:-mt-6 lg:-mt-7 px-3.5 sm:px-6 lg:px-7 py-3.5 bg-[#f4f6fa]/95 backdrop-blur-sm border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0e2a82] tracking-tight">Results</h1>
          <p className="text-xs font-medium text-slate-500 mt-0.5">
            {!isSuperAdmin
              ? `${authUser.assignedClass} · Roll Nos auto-ranked by total marks (highest = Roll 01)`
              : 'Roll Nos auto-update per class by total marks (highest = Roll 01)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student, roll, grade..."
              className="h-10 pl-9 pr-3 w-44 sm:w-52 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#0e2a82]"
            />
          </div>

          <select
            value={selectedExam}
            onChange={(e) => setSelectedExam(e.target.value)}
            aria-label="Filter by Examination"
            className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-[#0e2a82] cursor-pointer"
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
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-[#0e2a82] cursor-pointer"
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
            className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-[#0e2a82] cursor-pointer"
          >
            <option value="ALL">All Status</option>
            <option value="Pass">Pass Only (&ge;{settings.passPercentage})</option>
            <option value="Fail">Fail Only (&lt;{settings.passPercentage})</option>
          </select>

          <button
            type="button"
            onClick={onCreateResult}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            Create Result
          </button>

          {onRecalculateRolls && results.length > 0 && (
            <button
              type="button"
              disabled={recalculating}
              onClick={() => void handleAutoRankRolls()}
              title="Re-assign Roll Nos per class based on total marks"
              className="inline-flex items-center gap-2 h-10 px-3.5 rounded-lg border border-blue-200 bg-blue-50 text-[#0e2a82] text-sm font-semibold hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {recalculating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUpDown className="w-4 h-4" />
              )}
              {recalculating ? 'Ranking...' : 'Auto-Rank Roll Nos'}
            </button>
          )}

          <button
            type="button"
            onClick={handlePrintList}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print List
          </button>
        </div>
      </div>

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
        className={`bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs ${
          previewResult ? 'no-print' : 'print-only-container'
        }`}
      >
        <h2 className="text-center text-base font-extrabold text-[#0e2a82] mb-4">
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
            <p className="text-sm font-medium text-slate-600 mb-3">
              No result cards found
              {effectiveClass !== 'ALL' ? ` in ${effectiveClass}` : ''}.
            </p>
            <button
              type="button"
              onClick={onCreateResult}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              Create Result Card
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0e2a82] text-white text-xs font-bold">
                  <th className="py-3 px-4 rounded-tl-md">Roll</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Exam</th>
                  <th className="py-3 px-4">Total</th>
                  <th className="py-3 px-4 text-center">%</th>
                  <th className="py-3 px-4">Grade</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right rounded-tr-md no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredResults.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-bold text-[#0e2a82] tabular-nums">
                      {row.rollNo}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">{row.studentName}</td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{row.className}</td>
                    <td className="py-3 px-4 text-slate-700">{row.section}</td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-600">
                      {row.examName.toUpperCase() === 'HALF YEARLY EXAMINATION'
                        ? 'Half Yearly'
                        : row.examName.toUpperCase() === 'FINAL YEAR EXAMINATION'
                          ? 'Final Year'
                          : row.examName}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800 tabular-nums">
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
                    <td className="py-3 px-4 font-extrabold text-slate-900">{row.grade}</td>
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
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewResult(row)}
                          title="View Report Card"
                          className="p-1.5 rounded-md text-slate-600 hover:text-[#0e2a82] hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditResult(row)}
                          title="Edit Result"
                          className="p-1.5 rounded-md text-slate-600 hover:text-[#0e2a82] hover:bg-blue-50 transition-colors cursor-pointer"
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
                            className="px-2 py-1 text-xs font-bold bg-red-600 text-white rounded hover:bg-red-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            title="Delete Result"
                            className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Report Card Quick-View Modal */}
      {previewResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-[740px] w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl print:max-h-none print:shadow-none print:rounded-none">
            <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {previewResult.studentName} — Report Card
                </h3>
                <p className="text-xs text-slate-500">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleModalDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingPdf ? 'Exporting...' : 'Save PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0e2a82] text-white rounded-lg hover:bg-[#0b2166] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewResult(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto print-only-container">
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

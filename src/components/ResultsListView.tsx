import React, { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Award,
  Download,
  Eye,
  FilePlus2,
  Pencil,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_GRADES,
  AuthUser,
  getAllAvailableClasses,
  GradeValue,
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
}

export const ResultsListView: React.FC<ResultsListViewProps> = ({
  authUser,
  results,
  classes,
  settings,
  onCreateResult,
  onEditResult,
  onDeleteResult,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [selectedClass, setSelectedClass] = useState<string>(
    isSuperAdmin ? 'ALL' : authUser.assignedClass
  );
  const [selectedExam, setSelectedExam] = useState<string>('ALL');
  const [selectedGrade, setSelectedGrade] = useState<GradeValue | 'ALL'>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'Pass' | 'Fail'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<ResultCardRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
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

  const gradeCounts = useMemo(() => {
    const map: Record<GradeValue, number> = {
      'A+': 0,
      A: 0,
      'B+': 0,
      B: 0,
      C: 0,
      D: 0,
    };
    for (const r of baseResults) {
      if (r.grade in map) map[r.grade] += 1;
    }
    return map;
  }, [baseResults]);

  const filteredResults = useMemo(() => {
    return baseResults
      .filter((r) => selectedGrade === 'ALL' || r.grade === selectedGrade)
      .sort((a, b) => {
        if (selectedGrade !== 'ALL') {
          return b.percentage - a.percentage;
        }
        const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
      });
  }, [baseResults, selectedGrade]);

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

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0e2a82] tracking-tight">Results</h1>
          {!isSuperAdmin && (
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              Showing results for your assigned class: {authUser.assignedClass}
            </p>
          )}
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

      {/* Super Admin Grade Search Bar (A+, A, B+, B, C, D) */}
      <div className="no-print bg-white border border-slate-200/80 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#0e2a82]" />
            <h2 className="text-sm font-bold text-slate-900">
              Grade Search {isSuperAdmin ? '(All Classes)' : `(${authUser.assignedClass})`}
            </h2>
          </div>
          {selectedGrade !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedGrade('ALL')}
              className="text-xs font-semibold text-[#0e2a82] hover:underline cursor-pointer"
            >
              Clear Grade Filter
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
          <button
            type="button"
            onClick={() => setSelectedGrade('ALL')}
            className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
              selectedGrade === 'ALL'
                ? 'bg-[#0e2a82] text-white border-[#0e2a82]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="text-xs font-bold">All Grades</div>
            <div
              className={`text-sm font-extrabold tabular-nums ${
                selectedGrade === 'ALL' ? 'text-blue-100' : 'text-slate-900'
              }`}
            >
              {baseResults.length}
            </div>
          </button>

          {ALL_GRADES.map((g) => {
            const active = selectedGrade === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGrade(active ? 'ALL' : g)}
                className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0e2a82] text-white border-[#0e2a82]'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-[#0e2a82]/40'
                }`}
              >
                <div className="text-xs font-bold">Grade {g}</div>
                <div
                  className={`text-sm font-extrabold tabular-nums ${
                    active ? 'text-amber-300' : 'text-[#0e2a82]'
                  }`}
                >
                  {gradeCounts[g]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Results Table Card */}
      <div
        className={`bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs ${
          previewResult ? 'no-print' : 'print-only-container'
        }`}
      >
        <h2 className="text-center text-base font-extrabold text-[#0e2a82] mb-4">
          {settings.schoolName} — {effectiveClass === 'ALL' ? 'All Classes' : effectiveClass}
          {selectedGrade !== 'ALL' ? ` · Grade ${selectedGrade}` : ''}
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
              {selectedGrade !== 'ALL' ? ` with Grade ${selectedGrade}` : ''}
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

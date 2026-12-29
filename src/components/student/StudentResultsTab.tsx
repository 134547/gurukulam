import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Filter,
  Loader2,
  Lock,
  Printer,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ResultCardRecord, SchoolSettings } from '../../types/school';
import { DEFAULT_SCHOOL_SETTINGS, STANDARD_EXAMS } from '../../types/school';
import type {
  StudentPortalPayload,
  StudentUploadedResultPdfSummary,
} from '../../types/studentAuth';
import { ReportCardPreview, type ReportCardDraft } from '../ReportCardPreview';
import { downloadSingleReportCardPdf, sanitizePdfFileName } from '../../utils/reportCardPdf';
import { fetchStudentResultPdfBlobUrlApi } from '../../services/studentPortalApiClient';

interface StudentResultsTabProps {
  studentName: string;
  studentClass: string;
  schoolSettings: StudentPortalPayload['schoolSettings'];
  results: ResultCardRecord[];
  uploadedResultPdfs: StudentUploadedResultPdfSummary[];
  resultsPublished?: boolean;
}

function normKey(v: string): string {
  return String(v || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function toReportCardDraft(r: ResultCardRecord): ReportCardDraft {
  return {
    studentName: r.studentName,
    className: r.className,
    section: r.section || '',
    admissionNo: r.admissionNo || '',
    rollNo: r.rollNo || '',
    fatherName: r.fatherName || '',
    motherName: r.motherName || '',
    session: r.session,
    examName: r.examName,
    subjects: Array.isArray(r.subjects) ? r.subjects : [],
    heightFeet: r.heightFeet || '',
    weightKg: r.weightKg || '',
    uniform: r.uniform || '',
    hair: r.hair || '',
    nail: r.nail || '',
    shoes: r.shoes || '',
    attendance: r.attendance || '',
    homeWork: r.homeWork || '',
    handWriting: r.handWriting || '',
  };
}

function buildFullSchoolSettings(
  partial: StudentPortalPayload['schoolSettings']
): SchoolSettings {
  return {
    id: 'default',
    ownerId: 'school',
    ...DEFAULT_SCHOOL_SETTINGS,
    schoolName: partial.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName,
    shortName: partial.shortName || DEFAULT_SCHOOL_SETTINGS.shortName,
    motto: partial.motto || DEFAULT_SCHOOL_SETTINGS.motto,
    address: partial.address || DEFAULT_SCHOOL_SETTINGS.address,
    defaultSession: partial.defaultSession || DEFAULT_SCHOOL_SETTINGS.defaultSession,
    defaultExam: partial.defaultExam || DEFAULT_SCHOOL_SETTINGS.defaultExam,
    affiliationNo: partial.affiliationNo || DEFAULT_SCHOOL_SETTINGS.affiliationNo,
    passPercentage:
      typeof partial.passPercentage === 'number' && Number.isFinite(partial.passPercentage)
        ? partial.passPercentage
        : DEFAULT_SCHOOL_SETTINGS.passPercentage,
  };
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const StudentResultsTab: React.FC<StudentResultsTabProps> = ({
  studentName,
  studentClass,
  schoolSettings,
  results,
  uploadedResultPdfs,
  resultsPublished = false,
}) => {
  const fullSettings = useMemo(() => buildFullSchoolSettings(schoolSettings), [schoolSettings]);

  // All available Years / Sessions (from student's own results + PDFs + current school session)
  const yearOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of results) {
      if (r.session) map.set(normKey(r.session), r.session.trim());
    }
    for (const p of uploadedResultPdfs) {
      if (p.session) map.set(normKey(p.session), p.session.trim());
    }
    if (fullSettings.defaultSession && !map.has(normKey(fullSettings.defaultSession))) {
      map.set(normKey(fullSettings.defaultSession), fullSettings.defaultSession);
    }
    return Array.from(map.values()).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  }, [results, uploadedResultPdfs, fullSettings.defaultSession]);

  // All Exam Categories (standard categories + any custom category uploaded for this student)
  const examOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of results) {
      if (r.examName) map.set(normKey(r.examName), r.examName.trim());
    }
    for (const p of uploadedResultPdfs) {
      if (p.examName) map.set(normKey(p.examName), p.examName.trim());
    }
    for (const std of STANDARD_EXAMS) {
      if (!map.has(normKey(std))) {
        map.set(normKey(std), std);
      }
    }
    return Array.from(map.values());
  }, [results, uploadedResultPdfs]);

  const initialYear = results[0]?.session || uploadedResultPdfs[0]?.session || yearOptions[0] || '';
  const initialExam = results[0]?.examName || uploadedResultPdfs[0]?.examName || '';

  const [selectedYear, setSelectedYear] = useState<string>(initialYear);
  const [selectedExam, setSelectedExam] = useState<string>(initialExam);
  const [applied, setApplied] = useState<boolean>(Boolean(results.length > 0 || uploadedResultPdfs.length > 0));
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Original uploaded marksheet preview state
  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{
    record: StudentUploadedResultPdfSummary;
    blobUrl: string;
    mimeType: string;
  } | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);

  // Filter strictly by selected Year + Exam Category
  const matchingResults = useMemo(() => {
    return results.filter((r) => {
      if (selectedYear && selectedYear !== 'ALL' && normKey(r.session) !== normKey(selectedYear)) {
        return false;
      }
      if (selectedExam && selectedExam !== 'ALL' && normKey(r.examName) !== normKey(selectedExam)) {
        return false;
      }
      return true;
    });
  }, [results, selectedYear, selectedExam]);

  const matchingPdfs = useMemo(() => {
    return uploadedResultPdfs.filter((p) => {
      if (selectedYear && selectedYear !== 'ALL' && normKey(p.session) !== normKey(selectedYear)) {
        return false;
      }
      if (selectedExam && selectedExam !== 'ALL' && normKey(p.examName) !== normKey(selectedExam)) {
        return false;
      }
      return true;
    });
  }, [uploadedResultPdfs, selectedYear, selectedExam]);

  const activeResult = matchingResults[0] || null;
  const activeDraft = useMemo(
    () => (activeResult ? toReportCardDraft(activeResult) : null),
    [activeResult]
  );

  const handleDownloadOfficialPdf = async () => {
    if (!activeDraft) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      const safeName = sanitizePdfFileName(activeDraft.studentName || 'Student');
      const safeExam = sanitizePdfFileName(activeDraft.examName || 'Result');
      const safeSession = sanitizePdfFileName(activeDraft.session || 'Session');
      await downloadSingleReportCardPdf(
        activeDraft,
        fullSettings,
        `${safeName}_${safeExam}_${safeSession}_Result.pdf`
      );
    } catch {
      setErrorMsg('PDF download fail hua. Please Print button se Save as PDF karein.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleOpenUploadedFile = async (rec: StudentUploadedResultPdfSummary) => {
    setLoadingPdfId(rec.id);
    setErrorMsg(null);
    try {
      const { blobUrl, mimeType } = await fetchStudentResultPdfBlobUrlApi(rec.id);
      setPreviewFile({ record: rec, blobUrl, mimeType });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Marksheet open nahi ho payi.');
    } finally {
      setLoadingPdfId(null);
    }
  };

  const handleDownloadUploadedFile = async (rec: StudentUploadedResultPdfSummary) => {
    setLoadingPdfId(rec.id);
    setErrorMsg(null);
    try {
      const { blobUrl } = await fetchStudentResultPdfBlobUrlApi(rec.id);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = rec.fileName || 'marksheet.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Marksheet download nahi ho payi.');
    } finally {
      setLoadingPdfId(null);
    }
  };

  const closePreview = () => {
    if (previewFile?.blobUrl) {
      URL.revokeObjectURL(previewFile.blobUrl);
    }
    setPreviewFile(null);
  };

  if (!resultsPublished) {
    return (
      <div className="rounded-3xl bg-white border border-amber-200 p-8 sm:p-12 text-center space-y-3 shadow-2xs">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
          Result Abhi Publish Nahi Hua Hai
        </h2>
        <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
          Jab <strong>Super Admin</strong> ya <strong>Teacher</strong> aapka result upload karke{' '}
          <strong>Publish button ON</strong> karenge, tabhi aapka official result yahan dikhega.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Step 1: Select Year (Session) & Exam Category */}
      <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 shadow-2xs space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#e5a91f]" />
              Apna Official Result Dekhein
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Pehle <strong>Year (Session)</strong> aur <strong>Exam Category</strong> chunein. Sirf
              aapke apne upload kiye gaye official result aur marksheet yahan dikhenge.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold px-3 py-1 shrink-0 w-fit">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified Direct Upload
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-bold text-[#0b245b] mb-1">
              1. Year / Session
            </label>
            <select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(e.target.value);
                setApplied(true);
              }}
              className="w-full h-10 px-3 rounded-xl border border-stone-300 bg-stone-50 text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Years</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-5">
            <label className="block text-[11px] font-bold text-[#0b245b] mb-1">
              2. Exam Category
            </label>
            <select
              value={selectedExam}
              onChange={(e) => {
                setSelectedExam(e.target.value);
                setApplied(true);
              }}
              className="w-full h-10 px-3 rounded-xl border border-stone-300 bg-stone-50 text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="">— Select Exam Category —</option>
              <option value="ALL">All Exam Categories</option>
              {examOptions.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              onClick={() => setApplied(true)}
              className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#103075] text-white text-xs font-extrabold cursor-pointer transition"
            >
              <Search className="w-3.5 h-3.5" />
              Show Result
            </button>
          </div>
        </div>

        {/* Quick chips for published exams belonging to this student */}
        {results.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 mr-1">
              Available:
            </span>
            {results.map((r) => {
              const isSelected =
                normKey(selectedYear) === normKey(r.session) &&
                normKey(selectedExam) === normKey(r.examName);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedYear(r.session);
                    setSelectedExam(r.examName);
                    setApplied(true);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#e5a91f] text-[#0b245b] border-[#d49a16]'
                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {r.examName} ({r.session})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 print:hidden">
          {errorMsg}
        </div>
      )}

      {/* Results Content */}
      {!applied || (!selectedYear && !selectedExam) ? (
        <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center space-y-2">
          <FileText className="w-10 h-10 text-stone-300 mx-auto" />
          <div className="text-sm font-bold text-[#0b245b]">
            Select Year &amp; Exam Category First
          </div>
          <p className="text-xs text-stone-500">
            Upar apna Year aur Exam Category chunein aur &ldquo;Show Result&rdquo; par click karein.
          </p>
        </div>
      ) : matchingResults.length === 0 && matchingPdfs.length === 0 ? (
        <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center space-y-2">
          <FileText className="w-10 h-10 text-stone-300 mx-auto" />
          <div className="text-sm font-bold text-[#0b245b]">
            Result Abhi Upload Nahi Hua Hai
          </div>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {selectedExam && selectedExam !== 'ALL' ? (
              <>
                <strong>{selectedExam}</strong> ({selectedYear === 'ALL' ? 'All Years' : selectedYear})
                ke liye <strong>{studentName}</strong> ({studentClass}) ka result abhi Super Admin ya
                Teacher dwara upload nahi kiya gaya hai.
              </>
            ) : (
              'Jab Super Admin, Teacher ya Exam Officer aapka result upload karenge, to usi format me seedha yahan dikhega.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Original Uploaded PDF / Image Marksheets */}
          {matchingPdfs.length > 0 && (
            <div className="rounded-2xl bg-white border border-emerald-200 p-4 sm:p-5 space-y-3 shadow-2xs print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-sm font-black text-[#0b245b]">
                  Uploaded Original Marksheet (Direct File)
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {matchingPdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0b245b] truncate">
                        {pdf.examName} · {pdf.session}
                      </p>
                      <p className="text-[11px] text-stone-500 truncate mt-0.5">
                        {pdf.fileName} · {formatFileSize(pdf.fileSize)}
                      </p>
                      <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                        Uploaded by {pdf.uploadedBy || 'School Admin'} · {pdf.status} ({Number(pdf.percentage || 0).toFixed(1)}%)
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={loadingPdfId === pdf.id}
                        onClick={() => void handleOpenUploadedFile(pdf)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {loadingPdfId === pdf.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        View
                      </button>
                      <button
                        type="button"
                        disabled={loadingPdfId === pdf.id}
                        onClick={() => void handleDownloadUploadedFile(pdf)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* EXACT Official Report Card Template (same as Super Admin / Teachers) */}
          {activeDraft && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="text-xs font-bold text-[#0b245b]">
                  Official Report Card — {activeDraft.examName} ({activeDraft.session})
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadOfficialPdf()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#103075] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Download A4 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto pb-2">
                <ReportCardPreview
                  draft={activeDraft}
                  settings={fullSettings}
                  cardRef={cardRef}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Original Uploaded File Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:hidden"
          onClick={closePreview}
        >
          <div
            className="w-full max-w-4xl h-[85vh] rounded-2xl bg-white shadow-2xl border border-stone-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#0b245b] text-white">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {previewFile.record.examName} · {previewFile.record.session}
                </p>
                <p className="text-[11px] text-blue-100 truncate">
                  {previewFile.record.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewFile.blobUrl}
                  download={previewFile.record.fileName || 'marksheet.pdf'}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-stone-100 overflow-auto flex items-center justify-center">
              {previewFile.mimeType.startsWith('image/') ? (
                <img
                  src={previewFile.blobUrl}
                  alt={previewFile.record.fileName}
                  className="max-w-full max-h-full object-contain p-3"
                />
              ) : (
                <iframe
                  title={previewFile.record.fileName}
                  src={previewFile.blobUrl}
                  className="w-full h-full border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

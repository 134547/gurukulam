import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getAllAvailableClasses,
  ResultCardRecord,
  SchoolClass,
  UploadedResultPdfRecord,
} from '../types/school';
import {
  deleteUploadedPdfApi,
  fetchUploadedPdfBlobUrlApi,
  listUploadedPdfsApi,
  processUploadedResultPdfApi,
} from '../services/apiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

interface ResultPdfUploadViewProps {
  classes: SchoolClass[];
  results: ResultCardRecord[];
  resultCreationEnabled?: boolean;
  onToggleResultCreation?: (enabled: boolean) => Promise<void>;
  onOpenResult: (result: ResultCardRecord) => void;
  onRefreshData: () => Promise<void>;
  embedded?: boolean;
}

interface UploadBatchStatusItem {
  fileName: string;
  state: 'pending' | 'processing' | 'done' | 'error';
  message?: string;
  record?: UploadedResultPdfRecord;
  studentAction?: 'created' | 'updated';
  resultAction?: 'created' | 'updated';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 100) / 100} MB`;
}

function inferMimeType(file: File): string {
  if (file.type) {
    return file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export const ResultPdfUploadView: React.FC<ResultPdfUploadViewProps> = ({
  classes,
  results,
  resultCreationEnabled = true,
  onToggleResultCreation,
  onOpenResult,
  onRefreshData,
  embedded = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [records, setRecords] = useState<UploadedResultPdfRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [batchItems, setBatchItems] = useState<UploadBatchStatusItem[]>([]);
  const [showBatchProgress, setShowBatchProgress] = useState(true);
  const [showSavedArchive, setShowSavedArchive] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  const [previewRecord, setPreviewRecord] = useState<UploadedResultPdfRecord | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('application/pdf');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UploadedResultPdfRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await listUploadedPdfsApi();
      setRecords(res.records || []);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to load uploaded PDFs.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  const showToast = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    if (!resultCreationEnabled) {
      showToast('Create Result abhi OFF hai. PDF upload se result banane ke liye ise ON karein.');
      return;
    }
    const files = Array.from(fileList).filter((f) => {
      const mime = inferMimeType(f);
      return ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(mime);
    });

    if (files.length === 0) {
      showToast('Please select valid Report Card PDF or image files (PDF, PNG, JPG, WebP).');
      return;
    }

    const initialQueue: UploadBatchStatusItem[] = files.map((f) => ({
      fileName: f.name,
      state: 'pending',
    }));
    setBatchItems(initialQueue);
    setUploading(true);

    let successCount = 0;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setBatchItems((prev) =>
        prev.map((item, idx) =>
          idx === i ? { ...item, state: 'processing', message: 'Reading PDF & auto-filling student + marks...' } : item
        )
      );

      if (file.size > 9_500_000) {
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? { ...item, state: 'error', message: 'File exceeds 9.5 MB limit.' }
              : item
          )
        );
        continue;
      }

      try {
        const base64Data = await fileToBase64(file);
        const mimeType = inferMimeType(file);
        if (mimeType.startsWith('image/')) {
          void tryAutoSaveImageToDrive(
            { file },
            'ReportCardUpload',
            `Uploaded report card image (${file.name})`
          );
        }
        const res = await processUploadedResultPdfApi({
          mimeType,
          base64Data,
          fileName: file.name,
        });
        successCount += 1;
        setRecords((prev) => [res.record, ...prev.filter((r) => r.id !== res.record.id)]);
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  state: 'done',
                  record: res.record,
                  studentAction: res.studentAction,
                  resultAction: res.resultAction,
                  message: `${res.record.studentName} (${res.record.className}) — ${res.record.subjectsCount} subjects · ${res.record.totalObtained}/${res.record.totalMax} (${res.record.percentage}% · ${res.record.grade}) saved`,
                }
              : item
          )
        );
      } catch (err) {
        setBatchItems((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  state: 'error',
                  message: err instanceof Error ? err.message : 'Failed to extract report card.',
                }
              : item
          )
        );
      }
    }

    setUploading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (successCount > 0) {
      await onRefreshData();
      showToast(
        `${successCount} Report Card${successCount > 1 ? 's' : ''} extracted — Student details, marks & PDF saved.`
      );
    }
  };

  const handleOpenPreview = async (rec: UploadedResultPdfRecord) => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewRecord(rec);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const { blobUrl, mimeType } = await fetchUploadedPdfBlobUrlApi(rec.id);
      setPreviewBlobUrl(blobUrl);
      setPreviewMime(mimeType);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not load PDF preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setPreviewRecord(null);
    setPreviewError(null);
  };

  const handleDownloadPdf = async (rec: UploadedResultPdfRecord) => {
    setDownloadingId(rec.id);
    try {
      const { blobUrl } = await fetchUploadedPdfBlobUrlApi(rec.id);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = rec.fileName || `${rec.studentName}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenSavedResult = (rec: UploadedResultPdfRecord) => {
    const matched =
      results.find((r) => r.id === rec.resultId) ||
      results.find(
        (r) =>
          r.studentId === rec.studentId &&
          r.examName.trim().toUpperCase() === rec.examName.trim().toUpperCase()
      );
    if (matched) {
      onOpenResult(matched);
    } else {
      showToast('Result record not found in active list — click Refresh and try again.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteUploadedPdfApi(deleteTarget.id);
      setRecords((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      showToast(`Deleted PDF "${deleteTarget.fileName}" from Upload archive.`);
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete PDF.');
    } finally {
      setDeleting(false);
    }
  };

  const availableClasses = useMemo(() => {
    const base = getAllAvailableClasses(classes);
    const set = new Set<string>(base);
    records.forEach((r) => {
      if (r.className) set.add(r.className);
    });
    return Array.from(set);
  }, [classes, records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (classFilter !== 'ALL' && rec.className !== classFilter) return false;
      if (!q) return true;
      return (
        rec.studentName.toLowerCase().includes(q) ||
        rec.fileName.toLowerCase().includes(q) ||
        rec.rollNo.toLowerCase().includes(q) ||
        rec.admissionNo.toLowerCase().includes(q) ||
        rec.fatherName.toLowerCase().includes(q) ||
        rec.examName.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, classFilter]);

  return (
    <div className="space-y-5">
      {/* Sticky Top Upload Header + Dropzone (stays pinned while scrolling saved PDFs) */}
      <div
        className={
          embedded
            ? 'sticky top-[128px] lg:top-[84px] z-10 -mx-3.5 sm:-mx-6 lg:-mx-7 px-3.5 sm:px-6 lg:px-7 py-3 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 space-y-3'
            : 'sticky top-[52px] lg:top-0 z-20 -mx-3.5 sm:-mx-6 lg:-mx-7 -mt-4 sm:-mt-6 lg:-mt-7 px-3.5 sm:px-6 lg:px-7 py-3.5 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 space-y-3'
        }
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Result PDF Upload
            </h1>
            <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
              Upload Report Card PDFs to auto-fill Student details, subject marks, save Result Cards &amp; keep PDFs archived.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSavedArchive((prev) => !prev)}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                showSavedArchive
                  ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  : 'border-[#0b245b]/30 bg-blue-50 hover:bg-blue-100 text-[#0b245b]'
              }`}
            >
              {showSavedArchive ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide Uploaded ({records.length})
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Show Uploaded ({records.length})
                </>
              )}
            </button>
            <button
              type="button"
              onClick={loadRecords}
              disabled={loadingList}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || !resultCreationEnabled}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                !resultCreationEnabled
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : 'bg-[#0b245b] hover:bg-[#091f63] disabled:opacity-60 text-white cursor-pointer'
              }`}
            >
              {!resultCreationEnabled ? (
                <Lock className="w-3.5 h-3.5" />
              ) : uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {!resultCreationEnabled ? 'Create Result OFF' : uploading ? 'Processing...' : 'Upload PDF'}
            </button>
          </div>
        </div>

        {!resultCreationEnabled && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800">
            <span className="inline-flex items-center gap-2 font-bold">
              <Lock className="w-4 h-4 text-red-600 shrink-0" />
              Create Result abhi OFF hai — PDF se naya result create nahi hoga jab tak ON nahi hota.
            </span>
            {onToggleResultCreation && (
              <button
                type="button"
                onClick={() => void onToggleResultCreation(true)}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer whitespace-nowrap"
              >
                Turn ON Create Result
              </button>
            )}
          </div>
        )}

        {/* Sticky Compact Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading && resultCreationEnabled) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (!uploading && resultCreationEnabled && e.dataTransfer.files?.length) {
              void handleFilesSelected(e.dataTransfer.files);
            }
          }}
          className={`rounded-xl border-2 border-dashed px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors ${
            !resultCreationEnabled
              ? 'border-slate-200 bg-slate-50 opacity-70'
              : dragActive
                ? 'border-[#0b245b] bg-blue-50/70'
                : 'border-slate-300 bg-white hover:border-[#0b245b]/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleFilesSelected(e.target.files);
              }
            }}
          />
          <div className="flex items-center gap-3 min-w-0 text-center sm:text-left">
            <div className="w-10 h-10 rounded-xl bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0">
              {uploading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                {uploading
                  ? 'Auto-reading Report Card PDF & saving records...'
                  : 'Drop Result Report Card PDF here or tap to browse'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-1">
                One or multiple Report Card PDFs / images — auto-fills all student details &amp; marks and archives PDF below.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#0b245b] hover:bg-[#091f63] disabled:opacity-60 text-xs sm:text-sm font-bold text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            Choose Result PDF(s)
          </button>
        </div>

        {actionToast && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{actionToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Live Batch Progress */}
      {batchItems.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Recent Upload Progress ({batchItems.length})
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowBatchProgress((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
              >
                {showBatchProgress ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Show
                  </>
                )}
              </button>
              {!uploading && (
                <button
                  type="button"
                  onClick={() => setBatchItems([])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {showBatchProgress && (
            <div className="divide-y divide-slate-100">
              {batchItems.map((item, idx) => (
                <div key={`${item.fileName}-${idx}`} className="py-2.5 flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {item.state === 'processing' && (
                      <Loader2 className="w-4 h-4 text-[#0b245b] animate-spin" />
                    )}
                    {item.state === 'done' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    {item.state === 'error' && <AlertCircle className="w-4 h-4 text-red-600" />}
                    {item.state === 'pending' && <FileText className="w-4 h-4 text-slate-400" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {item.fileName}
                    </div>
                    <div
                      className={`text-xs mt-0.5 ${
                        item.state === 'error'
                          ? 'text-red-700'
                          : item.state === 'done'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {item.message || 'Waiting in queue...'}
                    </div>
                    {item.state === 'done' && item.studentAction && item.resultAction && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Student {item.studentAction} · Result {item.resultAction} · PDF stored in archive
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Saved Uploaded PDFs Archive */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div
          className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            showSavedArchive ? 'border-b border-slate-200' : ''
          }`}
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Saved Uploaded PDFs ({filteredRecords.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {showSavedArchive
                ? 'All uploaded report card PDFs stay safely saved here for viewing, downloading, or opening the linked Result Card.'
                : 'Uploaded PDFs list is hidden. Click "Show" to view all saved PDFs.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {showSavedArchive && (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student, roll, file..."
                    className="w-full sm:w-56 min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0b245b]"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="ALL">All Classes</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowSavedArchive((prev) => !prev)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                showSavedArchive
                  ? 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  : 'border-[#0b245b] bg-[#0b245b] hover:bg-[#091f63] text-white'
              }`}
            >
              {showSavedArchive ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Show ({records.length})
                </>
              )}
            </button>
          </div>
        </div>

        {showSavedArchive && (loadingList ? (
          <div className="p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#0b245b]" />
            <span>Loading saved PDF archive...</span>
          </div>
        ) : listError ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-sm font-semibold text-red-700">{listError}</div>
            <button
              type="button"
              onClick={loadRecords}
              className="min-h-[40px] px-4 rounded-xl bg-[#0b245b] text-white text-xs font-semibold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <div className="text-sm font-semibold text-slate-700">No uploaded PDFs yet</div>
            <p className="text-xs text-slate-500">
              Upload a Report Card PDF above — student details, marks, result card, and the PDF file will all be saved automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredRecords.map((rec) => (
              <div
                key={rec.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 border border-red-100 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-slate-900">{rec.studentName}</span>
                      <span className="text-xs text-slate-500">
                        {rec.className} · Sec {rec.section} · Roll {rec.rollNo}
                      </span>
                      {rec.admissionNo && (
                        <span className="text-xs text-slate-500">· Adm {rec.admissionNo}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {rec.fatherName && <span>Father: {rec.fatherName}</span>}
                      {rec.motherName && <span>· Mother: {rec.motherName}</span>}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {rec.totalObtained}/{rec.totalMax} ({rec.percentage}%)
                      </span>
                      <span>· Grade {rec.grade}</span>
                      <span
                        className={
                          rec.status === 'Pass'
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        · {rec.status}
                      </span>
                      <span>· {rec.subjectsCount} Subjects</span>
                      <span>· {rec.examName}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate max-w-[240px]">{rec.fileName}</span>
                      <span>· {formatBytes(rec.fileSize)}</span>
                      <span>· Uploaded {rec.uploadedAt}</span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleOpenPreview(rec)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf(rec)}
                    disabled={downloadingId === rec.id}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {downloadingId === rec.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenSavedResult(rec)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-[#0b245b] hover:bg-[#091f63] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Result
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rec)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* In-App PDF Preview Modal */}
      {previewRecord && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
          onClick={handleClosePreview}
        >
          <div
            className="w-full max-w-4xl h-[90vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">
                  {previewRecord.studentName} — {previewRecord.fileName}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {previewRecord.className} · Roll {previewRecord.rollNo} · {previewRecord.examName}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(previewRecord)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#0b245b] text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-2">
              {previewLoading ? (
                <div className="flex flex-col items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0b245b]" />
                  <span>Loading PDF...</span>
                </div>
              ) : previewError ? (
                <div className="text-sm font-semibold text-red-700 p-6 text-center">
                  {previewError}
                </div>
              ) : previewBlobUrl ? (
                previewMime.startsWith('image/') ? (
                  <img
                    src={previewBlobUrl}
                    alt={previewRecord.fileName}
                    className="max-w-full max-h-full object-contain rounded-lg shadow"
                  />
                ) : (
                  <iframe
                    src={previewBlobUrl}
                    title={previewRecord.fileName}
                    className="w-full h-full rounded-lg bg-white border border-slate-200"
                  />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Delete Uploaded PDF?</h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                This will remove <strong>{deleteTarget.fileName}</strong> from the Upload archive. The saved Student and Result Card will remain in Students & Results.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-xs font-bold text-white cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

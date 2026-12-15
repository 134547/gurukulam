import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AuthUser,
  DEFAULT_SECTIONS,
  getAllAvailableClasses,
  normalizeClassName,
  SchoolClass,
} from '../types/school';
import {
  bulkImportStudentsApi,
  downloadStudentExcelTemplate,
  excelFileToPlainText,
  ExtractedStudentDraft,
  extractStudentsFromFileApi,
  parseStudentsFromExcel,
} from '../services/apiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

interface StudentImportModalProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  onClose: () => void;
  onImported: () => Promise<void>;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const StudentImportModal: React.FC<StudentImportModalProps> = ({
  authUser,
  classes,
  onClose,
  onImported,
}) => {
  const isClassAdmin = authUser.role === 'class_admin';
  const classOptions = useMemo(
    () => (isClassAdmin ? [authUser.assignedClass] : getAllAvailableClasses(classes)),
    [classes, isClassAdmin, authUser.assignedClass]
  );

  const [rows, setRows] = useState<ExtractedStudentDraft[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const classBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      counts.set(r.className, (counts.get(r.className) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true })
    );
  }, [rows]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setFileName(file.name);
    setParsing(true);

    try {
      const ext = file.name.toLowerCase().split('.').pop() || '';
      const isExcel = ['xlsx', 'xls', 'csv', 'tsv', 'ods'].includes(ext);
      const isPdfOrImage =
        file.type === 'application/pdf' ||
        file.type.startsWith('image/') ||
        ['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes(ext);

      let extracted: ExtractedStudentDraft[] = [];

      if (isExcel) {
        extracted = await parseStudentsFromExcel(
          file,
          isClassAdmin ? authUser.assignedClass : 'CLASS 1'
        );

        // Smart AI fallback if spreadsheet has an unusual layout (e.g., card layout or non-English headers)
        if (extracted.length === 0) {
          const plainCsv = await excelFileToPlainText(file);
          if (plainCsv.trim().length > 0) {
            try {
              const res = await extractStudentsFromFileApi({
                mimeType: 'text/csv',
                base64Data: utf8ToBase64(plainCsv),
                fileName: file.name,
              });
              extracted = res.students;
            } catch {
              // Keep extracted empty and show clear guidance below
            }
          }
        }
      } else if (isPdfOrImage) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error('File must be under 10MB.');
        }
        const mimeType =
          file.type ||
          (ext === 'pdf'
            ? 'application/pdf'
            : ext === 'png'
              ? 'image/png'
              : ext === 'webp'
                ? 'image/webp'
                : 'image/jpeg');
        if (file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          void tryAutoSaveImageToDrive(
            { file },
            'StudentImport',
            `Uploaded student roster image (${file.name})`
          );
        }
        const base64Data = await fileToBase64(file);
        const res = await extractStudentsFromFileApi({
          mimeType,
          base64Data,
          fileName: file.name,
        });
        extracted = res.students;
      } else {
        throw new Error(
          'Unsupported file type. Upload Excel (.xlsx, .xls, .csv), PDF, or Image (.jpg, .png).'
        );
      }

      if (extracted.length === 0) {
        setError(
          'Could not detect student rows in this file. Make sure the file is not empty or password-protected, or download the sample Excel template above.'
        );
        setRows([]);
      } else {
        if (isClassAdmin) {
          const assigned = normalizeClassName(authUser.assignedClass);
          const matched = extracted.filter((r) => normalizeClassName(r.className) === assigned);
          if (matched.length === 0) {
            setRows(extracted.map((r) => ({ ...r, className: assigned })));
          } else {
            setRows(matched);
          }
        } else {
          setRows(extracted);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
      setRows([]);
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const updateRow = (idx: number, patch: Partial<ExtractedStudentDraft>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        name: '',
        className: isClassAdmin ? authUser.assignedClass : prev[prev.length - 1]?.className || 'CLASS 1',
        section: 'A',
        rollNo: String(prev.length + 1).padStart(2, '0'),
        admissionNo: '',
        fatherName: '',
        motherName: '',
        phone: '',
        gender: 'Male',
      },
    ]);
  };

  const applyClassToAll = (nextClass: string) => {
    if (!nextClass) return;
    setRows((prev) => prev.map((r) => ({ ...r, className: nextClass })));
  };

  const handleImport = async () => {
    const validRows = rows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      setError('Please enter at least one student name before importing.');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const res = await bulkImportStudentsApi(validRows);
      setSuccessMsg(
        `Successfully imported ${res.importedCount} student(s).${
          res.skippedOtherClass > 0
            ? ` (${res.skippedOtherClass} skipped from other classes)`
            : ''
        }`
      );
      await onImported();
      setTimeout(() => onClose(), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Import Students (Excel, PDF, or Image)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload any single-class or all-class sheet — title banners, multiple sheets, classes,
              and student details are auto-detected.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadStudentExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Excel
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {/* Upload Dropzone */}
          <label className="block border-2 border-dashed border-slate-300 hover:border-[#0b245b] rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/60">
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.ods,.pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              disabled={parsing || importing}
              className="hidden"
            />
            {parsing ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="w-8 h-8 text-[#0b245b] animate-spin" />
                <div className="text-sm font-bold text-slate-800">
                  Analyzing {fileName} &amp; detecting classes...
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-3 text-[#0b245b]">
                  <FileSpreadsheet className="w-6 h-6" />
                  <FileText className="w-6 h-6" />
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-slate-900">
                  Click to choose Excel (.xlsx/.xls/.csv), PDF, or Image (.jpg/.png)
                </div>
                <p className="text-xs text-slate-500 max-w-lg">
                  Works with school title rows, multi-sheet workbooks, mixed all-class lists, or
                  scanned PDF/image registers.
                </p>
              </div>
            )}
          </label>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Auto-Detected Class Summary */}
          {rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-900">
                  Auto-Detected {rows.length} Student(s) across {classBreakdown.length} Class(es)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isClassAdmin && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        applyClassToAll(e.target.value);
                        e.target.value = '';
                      }}
                      className="h-8 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white"
                    >
                      <option value="">Set Class for All...</option>
                      {classOptions.map((c) => (
                        <option key={c} value={c}>
                          Apply {c} to All
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Row
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {classBreakdown.map(([cls, count]) => (
                  <span
                    key={cls}
                    className="px-2.5 py-1 rounded-md bg-blue-50 text-[#0b245b] text-xs font-bold border border-blue-100"
                  >
                    {cls}: {count}
                  </span>
                ))}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-[340px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="py-2.5 px-2.5">Student Name</th>
                      <th className="py-2.5 px-2.5">Detected Class</th>
                      <th className="py-2.5 px-2.5 w-16">Sec</th>
                      <th className="py-2.5 px-2.5 w-16">Roll</th>
                      <th className="py-2.5 px-2.5">Admission No.</th>
                      <th className="py-2.5 px-2.5">Father&apos;s Name</th>
                      <th className="py-2.5 px-2.5">Mother&apos;s Name</th>
                      <th className="py-2.5 px-2.5">Phone</th>
                      <th className="py-2.5 px-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateRow(idx, { name: e.target.value })}
                            className="w-full min-w-[130px] h-8 px-2 border border-slate-200 rounded text-xs font-semibold text-slate-900"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.className}
                            disabled={isClassAdmin}
                            onChange={(e) => updateRow(idx, { className: e.target.value })}
                            className="h-8 px-1.5 border border-slate-200 rounded text-xs font-bold text-[#0b245b] bg-white disabled:bg-slate-100"
                          >
                            {!classOptions.includes(row.className) && (
                              <option value={row.className}>{row.className}</option>
                            )}
                            {classOptions.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.section}
                            onChange={(e) => updateRow(idx, { section: e.target.value })}
                            className="h-8 px-1 border border-slate-200 rounded text-xs bg-white"
                          >
                            {DEFAULT_SECTIONS.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.rollNo}
                            onChange={(e) => updateRow(idx, { rollNo: e.target.value })}
                            className="w-14 h-8 px-2 border border-slate-200 rounded text-xs text-center"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.admissionNo}
                            onChange={(e) => updateRow(idx, { admissionNo: e.target.value })}
                            className="w-24 h-8 px-2 border border-slate-200 rounded text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.fatherName}
                            onChange={(e) => updateRow(idx, { fatherName: e.target.value })}
                            className="w-28 h-8 px-2 border border-slate-200 rounded text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.motherName}
                            onChange={(e) => updateRow(idx, { motherName: e.target.value })}
                            className="w-28 h-8 px-2 border border-slate-200 rounded text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.phone}
                            onChange={(e) => updateRow(idx, { phone: e.target.value })}
                            className="w-24 h-8 px-2 border border-slate-200 rounded text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="p-1 text-red-500 hover:text-red-700 cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2.5 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={rows.length === 0 || importing || parsing}
            onClick={handleImport}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-bold rounded-lg bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {importing ? 'Importing...' : `Import ${rows.length} Student(s)`}
          </button>
        </div>
      </div>
    </div>
  );
};

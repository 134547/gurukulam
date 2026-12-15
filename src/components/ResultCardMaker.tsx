import React, { useEffect, useMemo, useRef, useState } from 'react';
import { downloadSingleReportCardPdf, sanitizePdfFileName } from '../utils/reportCardPdf';
import {
  ArrowLeft,
  Check,
  Download,
  Loader2,
  Lock,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AuthUser,
  computeResultTotals,
  DEFAULT_SECTIONS,
  ExaminationRecord,
  findMatchingStudentResult,
  getAllAvailableClasses,
  getClassSubjectConfigs,
  getSubjectPassFailLabel,
  getSubjectPassMarks,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  STANDARD_EXAMS,
  StudentRecord,
  SubjectMark,
} from '../types/school';
import { CircularProgressRing } from './CircularProgressRing';
import { ReportCardDraft, ReportCardPreview } from './ReportCardPreview';
import {
  excelFileToPlainText,
  ExtractedSubjectMark,
  extractMarksFromFileApi,
  matchSubjectIndex,
  ParsedStudentMarksRow,
  parseMarksFromExcel,
} from '../services/apiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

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

interface ResultCardMakerProps {
  authUser: AuthUser;
  editingResult: ResultCardRecord | null;
  prefillStudent: StudentRecord | null;
  students: StudentRecord[];
  results: ResultCardRecord[];
  classes: SchoolClass[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  onSave: (
    existingId: string | null,
    payload: Omit<ResultCardRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<ResultCardRecord>;
  onDelete: (id: string, studentName: string) => Promise<void>;
  onNew: () => void;
  onBackToList: () => void;
  onToggleResultCreation?: (enabled: boolean) => Promise<void>;
  togglingResultCreation?: boolean;
}

function buildSubjectsForClass(
  className: string,
  classes: SchoolClass[],
  settings: SchoolSettings,
  existingSubjects?: SubjectMark[]
): SubjectMark[] {
  const { configs, isFixed } = getClassSubjectConfigs(className, classes, settings.passPercentage);
  if (existingSubjects && existingSubjects.length > 0 && !isFixed) {
    return existingSubjects.map((s) => ({ ...s }));
  }
  return configs.map((cfg) => {
    const prev = existingSubjects?.find(
      (s) => s.name.trim().toLowerCase() === cfg.name.trim().toLowerCase()
    );
    const prevObt = prev ? prev.obtainedMarks : 0;
    const clampedObt = cfg.maxMarks > 0 ? Math.min(cfg.maxMarks, Math.max(0, prevObt)) : prevObt;
    return {
      name: cfg.name,
      maxMarks: cfg.maxMarks,
      passMarks: cfg.passMarks,
      obtainedMarks: clampedObt,
      remarks: prev?.remarks ?? '',
    };
  });
}

function buildEmptyDraft(
  settings: SchoolSettings,
  authUser: AuthUser,
  classes: SchoolClass[],
  prefillStudent?: StudentRecord | null
): ReportCardDraft {
  const defaultClass =
    authUser.role === 'class_admin'
      ? authUser.assignedClass
      : prefillStudent?.className ?? 'CLASS 1';
  return {
    studentName: prefillStudent?.name ?? '',
    className: defaultClass,
    section: prefillStudent?.section ?? 'A',
    admissionNo: prefillStudent?.admissionNo ?? '',
    rollNo: prefillStudent?.rollNo ?? '',
    fatherName: prefillStudent?.fatherName ?? '',
    motherName: prefillStudent?.motherName ?? '',
    session: prefillStudent?.session ?? settings.defaultSession ?? '2026-27',
    examName: settings.defaultExam || 'HALF YEARLY EXAMINATION',
    subjects: buildSubjectsForClass(defaultClass, classes, settings),
    heightFeet: '',
    weightKg: '',
    uniform: '',
    hair: '',
    nail: '',
    shoes: '',
    attendance: '',
    homeWork: '',
    handWriting: '',
  };
}

export const ResultCardMaker: React.FC<ResultCardMakerProps> = ({
  authUser,
  editingResult,
  prefillStudent,
  students,
  results,
  classes,
  exams,
  settings,
  onSave,
  onDelete,
  onNew,
  onBackToList,
  onToggleResultCreation,
  togglingResultCreation = false,
}) => {
  const isClassAdmin = authUser.role === 'class_admin';
  const isSuperAdmin = authUser.role === 'super_admin';
  const resultCreationEnabled = settings.resultCreationEnabled ?? true;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [activeResultId, setActiveResultId] = useState<string | null>(editingResult?.id ?? null);
  const isNewResultBlocked = !activeResultId && !resultCreationEnabled;
  const [linkedStudentId, setLinkedStudentId] = useState<string>(
    editingResult?.studentId ?? prefillStudent?.id ?? ''
  );
  const [draft, setDraft] = useState<ReportCardDraft>(() => {
    if (editingResult) {
      const targetCls = isClassAdmin ? authUser.assignedClass : editingResult.className;
      return {
        studentName: editingResult.studentName,
        className: targetCls,
        section: editingResult.section,
        admissionNo: editingResult.admissionNo,
        rollNo: editingResult.rollNo,
        fatherName: editingResult.fatherName,
        motherName: editingResult.motherName,
        session: editingResult.session,
        examName: editingResult.examName,
        subjects: buildSubjectsForClass(targetCls, classes, settings, editingResult.subjects),
        heightFeet: editingResult.heightFeet,
        weightKg: editingResult.weightKg,
        uniform: editingResult.uniform,
        hair: editingResult.hair,
        nail: editingResult.nail,
        shoes: editingResult.shoes,
        attendance: editingResult.attendance,
        homeWork: editingResult.homeWork,
        handWriting: editingResult.handWriting,
      };
    }
    return buildEmptyDraft(settings, authUser, classes, prefillStudent);
  });

  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploadingMarks, setUploadingMarks] = useState(false);
  const [marksUploadInfo, setMarksUploadInfo] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [uploadedSheetRows, setUploadedSheetRows] = useState<ParsedStudentMarksRow[]>([]);
  const [uploadedSheetFileName, setUploadedSheetFileName] = useState('');
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const marksFileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (editingResult) {
      const targetCls = isClassAdmin ? authUser.assignedClass : editingResult.className;
      setActiveResultId(editingResult.id);
      setLinkedStudentId(editingResult.studentId || '');
      setDraft({
        studentName: editingResult.studentName,
        className: targetCls,
        section: editingResult.section,
        admissionNo: editingResult.admissionNo,
        rollNo: editingResult.rollNo,
        fatherName: editingResult.fatherName,
        motherName: editingResult.motherName,
        session: editingResult.session,
        examName: editingResult.examName,
        subjects: buildSubjectsForClass(targetCls, classes, settings, editingResult.subjects),
        heightFeet: editingResult.heightFeet,
        weightKg: editingResult.weightKg,
        uniform: editingResult.uniform,
        hair: editingResult.hair,
        nail: editingResult.nail,
        shoes: editingResult.shoes,
        attendance: editingResult.attendance,
        homeWork: editingResult.homeWork,
        handWriting: editingResult.handWriting,
      });
    } else if (prefillStudent) {
      setActiveResultId(null);
      setLinkedStudentId(prefillStudent.id);
      setDraft(buildEmptyDraft(settings, authUser, classes, prefillStudent));
    }
  }, [editingResult, prefillStudent, settings, authUser, isClassAdmin, classes]);

  const classSubjectMeta = useMemo(
    () => getClassSubjectConfigs(draft.className, classes, settings.passPercentage),
    [draft.className, classes, settings.passPercentage]
  );
  const isFixedClassSubjects = classSubjectMeta.isFixed;

  const classOptions = useMemo(
    () => (isClassAdmin ? [authUser.assignedClass] : getAllAvailableClasses(classes)),
    [classes, isClassAdmin, authUser.assignedClass]
  );
  const totals = useMemo(
    () => computeResultTotals(draft.subjects, settings.passPercentage),
    [draft.subjects, settings.passPercentage]
  );

  const updateField = <K extends keyof ReportCardDraft>(key: K, value: ReportCardDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleClassChange = (nextClassName: string) => {
    setDraft((prev) => ({
      ...prev,
      className: nextClassName,
      subjects: buildSubjectsForClass(nextClassName, classes, settings, prev.subjects),
    }));
  };

  const handleSubjectChange = (
    idx: number,
    key: keyof SubjectMark,
    value: string | number
  ) => {
    setDraft((prev) => {
      const next = [...prev.subjects];
      next[idx] = { ...next[idx], [key]: value };
      return { ...prev, subjects: next };
    });
  };

  const handleAddSubject = () => {
    if (draft.subjects.length >= 25) return;
    setDraft((prev) => ({
      ...prev,
      subjects: [
        ...prev.subjects,
        { name: '', maxMarks: 100, obtainedMarks: 0, remarks: '' },
      ],
    }));
  };

  const handleRemoveSubject = (idx: number) => {
    if (draft.subjects.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((_, i) => i !== idx),
    }));
  };

  const completedStudentResultMap = useMemo(() => {
    const map = new Map<string, ResultCardRecord>();
    for (const stu of students) {
      const match = findMatchingStudentResult(stu, results, draft.examName);
      if (match) map.set(stu.id, match);
    }
    return map;
  }, [students, results, draft.examName]);

  const filteredDirectoryStudents = useMemo(() => {
    const q = studentSearchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => {
      const haystack = `${s.name} ${s.rollNo} ${s.className} ${s.section} ${s.fatherName} ${s.admissionNo}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [students, studentSearchQuery]);

  const selectedExistingResult = useMemo(() => {
    if (!linkedStudentId) return undefined;
    return completedStudentResultMap.get(linkedStudentId);
  }, [linkedStudentId, completedStudentResultMap]);

  const handleLoadExistingResult = (res: ResultCardRecord) => {
    const targetCls = isClassAdmin ? authUser.assignedClass : res.className;
    setActiveResultId(res.id);
    setLinkedStudentId(res.studentId || linkedStudentId);
    setDraft({
      studentName: res.studentName,
      className: targetCls,
      section: res.section,
      admissionNo: res.admissionNo,
      rollNo: res.rollNo,
      fatherName: res.fatherName,
      motherName: res.motherName,
      session: res.session,
      examName: res.examName,
      subjects: buildSubjectsForClass(targetCls, classes, settings, res.subjects),
      heightFeet: res.heightFeet,
      weightKg: res.weightKg,
      uniform: res.uniform,
      hair: res.hair,
      nail: res.nail,
      shoes: res.shoes,
      attendance: res.attendance,
      homeWork: res.homeWork,
      handWriting: res.handWriting,
    });
    setFeedback({ type: 'success', text: `Loaded saved result for ${res.studentName}.` });
  };

  const applyExtractedMarksToDraft = (
    extractedMarks: ExtractedSubjectMark[],
    sourceLabel: string
  ) => {
    const targetNames = draft.subjects.map((s) => s.name);
    const updatesByIdx = new Map<number, ExtractedSubjectMark>();

    for (const item of extractedMarks) {
      const idx = matchSubjectIndex(item.subject, targetNames);
      if (idx >= 0 && Number.isFinite(item.obtainedMarks) && item.obtainedMarks >= 0) {
        updatesByIdx.set(idx, item);
      }
    }

    if (updatesByIdx.size === 0) {
      setMarksUploadInfo({
        type: 'error',
        text: 'File mein koi matching subject marks nahi mile. Subject ke naam check karein.',
      });
      return;
    }

    setDraft((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub, idx) => {
        const hit = updatesByIdx.get(idx);
        if (!hit) return sub; // Jo subject file mein nahi hai usse untouched chod do
        const nextMax = isFixedClassSubjects
          ? sub.maxMarks
          : hit.maxMarks && hit.maxMarks >= hit.obtainedMarks
            ? hit.maxMarks
            : sub.maxMarks;
        const clampedObt = nextMax > 0 ? Math.min(nextMax, hit.obtainedMarks) : hit.obtainedMarks;
        return {
          ...sub,
          maxMarks: nextMax,
          obtainedMarks: clampedObt,
        };
      }),
    }));

    const filledCount = updatesByIdx.size;
    const remainingCount = Math.max(0, draft.subjects.length - filledCount);
    setMarksUploadInfo({
      type: 'success',
      text: `${filledCount} subject(s) ke marks fill ho gaye (${sourceLabel})${
        remainingCount > 0 ? ` · ${remainingCount} baki chod diye gaye` : ''
      }.`,
    });
  };

  const handleUploadMarksFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMarksUploadInfo(null);
    setUploadingMarks(true);

    try {
      const ext = file.name.toLowerCase().split('.').pop() || '';
      const isExcel = ['xlsx', 'xls', 'csv', 'tsv', 'ods'].includes(ext);
      const isPdfOrImage =
        file.type === 'application/pdf' ||
        file.type.startsWith('image/') ||
        ['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes(ext);
      const targetSubjects = draft.subjects.map((s) => s.name).filter(Boolean);

      if (isExcel) {
        const parsed = await parseMarksFromExcel(file, targetSubjects, {
          studentName: draft.studentName,
          rollNo: draft.rollNo,
        });

        if (parsed.studentRows.length > 1) {
          setUploadedSheetRows(parsed.studentRows);
          setUploadedSheetFileName(file.name);
        } else {
          setUploadedSheetRows([]);
          setUploadedSheetFileName('');
        }

        if (parsed.marks.length > 0) {
          applyExtractedMarksToDraft(parsed.marks, parsed.matchedStudentLabel || file.name);
        } else if (parsed.studentRows.length > 1) {
          setMarksUploadInfo({
            type: 'success',
            text: `${parsed.studentRows.length} students mile (${file.name}). Neeche se student choose karein marks fill karne ke liye.`,
          });
        } else {
          // AI fallback for unusual spreadsheet layouts
          const plainCsv = await excelFileToPlainText(file);
          if (plainCsv.trim().length > 0) {
            const aiRes = await extractMarksFromFileApi({
              mimeType: 'text/csv',
              base64Data: utf8ToBase64(plainCsv),
              fileName: file.name,
              targetSubjects,
              studentName: draft.studentName,
              rollNo: draft.rollNo,
            });
            applyExtractedMarksToDraft(aiRes.marks, aiRes.matchedStudentName || file.name);
          } else {
            setMarksUploadInfo({
              type: 'error',
              text: 'Is file mein koi subject marks detect nahi hue.',
            });
          }
        }
      } else if (isPdfOrImage) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error('File 10MB se kam honi chahiye.');
        }
        setUploadedSheetRows([]);
        setUploadedSheetFileName('');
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
            `MarksSheet_${draft.studentName || draft.className || 'Upload'}`,
            `Uploaded marks sheet image for ${draft.studentName || draft.className || 'student'}`
          );
        }
        const base64Data = await fileToBase64(file);
        const aiRes = await extractMarksFromFileApi({
          mimeType,
          base64Data,
          fileName: file.name,
          targetSubjects,
          studentName: draft.studentName,
          rollNo: draft.rollNo,
        });
        applyExtractedMarksToDraft(aiRes.marks, aiRes.matchedStudentName || file.name);
      } else {
        throw new Error('Excel (.xlsx, .xls, .csv), PDF ya Image (.jpg, .png) upload karein.');
      }
    } catch (err) {
      setMarksUploadInfo({
        type: 'error',
        text: err instanceof Error ? err.message : 'Marks file read nahi ho saki.',
      });
    } finally {
      setUploadingMarks(false);
      e.target.value = '';
    }
  };

  const handlePickStudent = (studentId: string) => {
    setLinkedStudentId(studentId);
    const found = students.find((s) => s.id === studentId);
    if (!found) return;

    let matchedRow: ParsedStudentMarksRow | undefined;
    if (uploadedSheetRows.length > 0) {
      const hintName = found.name.trim().toLowerCase();
      const hintRoll = found.rollNo.trim().toLowerCase().replace(/^0+/, '');
      matchedRow = uploadedSheetRows.find((row) => {
        const rName = row.studentName.trim().toLowerCase();
        const rRoll = row.rollNo.trim().toLowerCase().replace(/^0+/, '');
        if (hintName && rName && rName === hintName) return true;
        if (hintRoll && rRoll && rRoll === hintRoll) return true;
        return false;
      });
    }

    setDraft((prev) => {
      const baseSubjects = buildSubjectsForClass(found.className, classes, settings);
      const targetMeta = getClassSubjectConfigs(found.className, classes, settings.passPercentage);
      let nextSubjects = baseSubjects;
      if (matchedRow && matchedRow.marks.length > 0) {
        const targetNames = baseSubjects.map((s) => s.name);
        const updatesByIdx = new Map<number, ExtractedSubjectMark>();
        for (const item of matchedRow.marks) {
          const idx = matchSubjectIndex(item.subject, targetNames);
          if (idx >= 0 && Number.isFinite(item.obtainedMarks) && item.obtainedMarks >= 0) {
            updatesByIdx.set(idx, item);
          }
        }
        nextSubjects = baseSubjects.map((sub, idx) => {
          const hit = updatesByIdx.get(idx);
          if (!hit) return { ...sub, obtainedMarks: 0 };
          const nextMax = targetMeta.isFixed
            ? sub.maxMarks
            : hit.maxMarks && hit.maxMarks >= hit.obtainedMarks
              ? hit.maxMarks
              : sub.maxMarks;
          const clampedObt = nextMax > 0 ? Math.min(nextMax, hit.obtainedMarks) : hit.obtainedMarks;
          return { ...sub, maxMarks: nextMax, obtainedMarks: clampedObt };
        });
      }
      return {
        ...prev,
        studentName: found.name,
        className: found.className,
        section: found.section,
        admissionNo: found.admissionNo,
        rollNo: found.rollNo,
        fatherName: found.fatherName,
        motherName: found.motherName,
        session: found.session || prev.session,
        subjects: nextSubjects,
      };
    });

    if (matchedRow) {
      const targetNames = buildSubjectsForClass(found.className, classes, settings).map((s) => s.name);
      const matchedCount = matchedRow.marks.filter(
        (m) => matchSubjectIndex(m.subject, targetNames) >= 0
      ).length;
      const remainingCount = Math.max(0, targetNames.length - matchedCount);
      setMarksUploadInfo({
        type: 'success',
        text: `${matchedCount} subject(s) auto-filled for ${found.name} (${uploadedSheetFileName})${
          remainingCount > 0 ? ` · ${remainingCount} baki chod diye gaye` : ''
        }.`,
      });
    }
  };

  const handleResetNew = () => {
    setActiveResultId(null);
    setLinkedStudentId('');
    setStudentSearchQuery('');
    setConfirmDelete(false);
    setFeedback(null);
    setMarksUploadInfo(null);
    setDraft(buildEmptyDraft(settings, authUser, classes, null));
    onNew();
  };

  const handleSave = async () => {
    setFeedback(null);
    if (!activeResultId && !resultCreationEnabled) {
      setFeedback({
        type: 'error',
        text: 'Create Result abhi OFF hai. Naya result banane ke liye Super Admin ko ise ON karna hoga.',
      });
      return;
    }
    if (!draft.studentName.trim()) {
      setFeedback({ type: 'error', text: "Please enter the Student's Name before saving." });
      return;
    }

    setSaving(true);
    try {
      const saved = await onSave(activeResultId, {
        studentId: linkedStudentId,
        studentName: draft.studentName.trim(),
        className: draft.className,
        section: draft.section,
        admissionNo: draft.admissionNo.trim(),
        rollNo: draft.rollNo.trim() || '01',
        fatherName: draft.fatherName.trim(),
        motherName: draft.motherName.trim(),
        session: draft.session.trim() || settings.defaultSession,
        examName: draft.examName.trim() || settings.defaultExam,
        subjects: draft.subjects,
        totalMax: totals.totalMax,
        totalObtained: totals.totalObtained,
        percentage: totals.percentage,
        grade: totals.grade,
        status: totals.status,
        heightFeet: draft.heightFeet.trim(),
        weightKg: draft.weightKg.trim(),
        uniform: draft.uniform.trim(),
        hair: draft.hair.trim(),
        nail: draft.nail.trim(),
        shoes: draft.shoes.trim(),
        attendance: draft.attendance.trim(),
        homeWork: draft.homeWork.trim(),
        handWriting: draft.handWriting.trim(),
      });
      setActiveResultId(saved.id);
      setDraft((prev) => ({ ...prev, rollNo: saved.rollNo }));
      setFeedback({
        type: 'success',
        text: `Result card saved! Auto Roll No. for ${saved.className}: ${saved.rollNo} (ranked by marks).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save result card.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleSavePdf = async () => {
    setExportingPdf(true);
    setFeedback(null);
    try {
      const safeName = sanitizePdfFileName(draft.studentName || 'Report_Card');
      const safeClass = sanitizePdfFileName(draft.className || 'Result');
      await downloadSingleReportCardPdf(draft, settings, `${safeName}_${safeClass}_A4_Result.pdf`);
      setFeedback({ type: 'success', text: 'Full A4 PDF downloaded successfully.' });
    } catch (err) {
      console.error('PDF export failed:', err);
      setFeedback({
        type: 'error',
        text: 'Could not generate PDF directly. Please use Print → Save as PDF.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeResultId) {
      handleResetNew();
      return;
    }
    setSaving(true);
    try {
      await onDelete(activeResultId, draft.studentName || 'Student');
      handleResetNew();
    } finally {
      setSaving(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Back Bar (sticky on desktop, natural scroll on mobile) */}
      <div className="no-print lg:sticky lg:top-0 z-20 -mx-3.5 sm:-mx-6 lg:-mx-7 -mt-4 sm:-mt-6 lg:-mt-7 px-3.5 sm:px-6 lg:px-7 py-2.5 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-xs text-xs sm:text-sm font-bold text-[#0b245b] hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <span className="text-xs font-semibold text-slate-600 truncate">
            {activeResultId
              ? `Editing Saved Result · ${draft.studentName || 'Student'} · Roll ${draft.rollNo || '—'}`
              : draft.studentName
                ? `Creating Result · ${draft.studentName}`
                : 'Create Result Card'}
          </span>
        </div>

        {/* Super Admin Only: Direct Create Result ON / OFF Switch */}
        {isSuperAdmin && onToggleResultCreation ? (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
              Create Result:
            </span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                disabled={togglingResultCreation || resultCreationEnabled}
                onClick={() => void onToggleResultCreation(true)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer disabled:cursor-default ${
                  resultCreationEnabled
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ON
              </button>
              <button
                type="button"
                disabled={togglingResultCreation || !resultCreationEnabled}
                onClick={() => void onToggleResultCreation(false)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer disabled:cursor-default ${
                  !resultCreationEnabled
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                OFF
              </button>
            </div>
          </div>
        ) : !resultCreationEnabled ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            Create Result OFF (Locked by Super Admin)
          </span>
        ) : null}
      </div>

      {/* Prominent Locked Banner when Create Result is OFF for New Results */}
      {isNewResultBlocked && (
        <div className="no-print bg-red-50 border border-red-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-red-900">
                Create Result abhi OFF hai — Naya Result nahi banega
              </div>
              <p className="text-xs text-red-800/90 mt-0.5">
                {isSuperAdmin
                  ? 'Aapne Create Result ko OFF kar rakha hai. Naya result save karne ke liye ise ON karein.'
                  : 'Super Admin ne abhi Create Result ko OFF kar rakha hai. Naya result banane ke liye Super Admin se ise ON karwayein.'}
              </p>
            </div>
          </div>
          {isSuperAdmin && onToggleResultCreation && (
            <button
              type="button"
              disabled={togglingResultCreation}
              onClick={() => void onToggleResultCreation(true)}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {togglingResultCreation ? 'Turning ON...' : 'Turn ON Create Result'}
            </button>
          )}
        </div>
      )}

      {/* Main Two-Column Workspace matching Screenshot 2 */}
      <div className="flex flex-col xl:flex-row items-start justify-center gap-6">
        {/* LEFT COLUMN: Result Card Maker Form */}
        <div className="no-print w-full xl:w-[410px] shrink-0 space-y-4">
          {/* Card 1: Student Info */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#0b245b]">Result Card Maker</h2>
              <button
                type="button"
                onClick={handleResetNew}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                New
              </button>
            </div>

            {students.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    Quick Fill from Student Directory
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                    <Check className="w-3 h-3" />
                    {completedStudentResultMap.size}/{students.length} Done
                  </span>
                </div>

                {/* Live Search Bar for Student Directory */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studentSearchQuery}
                    onChange={(e) => setStudentSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && studentSearchQuery.trim() && filteredDirectoryStudents.length > 0) {
                        e.preventDefault();
                        handlePickStudent(filteredDirectoryStudents[0].id);
                        setStudentSearchQuery('');
                      }
                    }}
                    placeholder="Search student (name, roll, class, father)..."
                    className="w-full h-9 pl-8 pr-8 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0b245b]"
                  />
                  {studentSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setStudentSearchQuery('')}
                      aria-label="Clear student search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Instant Clickable Search Results when typing */}
                {studentSearchQuery.trim() !== '' && (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs">
                    {filteredDirectoryStudents.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
                        No student found for &ldquo;{studentSearchQuery.trim()}&rdquo;
                      </div>
                    ) : (
                      filteredDirectoryStudents.slice(0, 30).map((s) => {
                        const done = completedStudentResultMap.has(s.id);
                        const isSelected = linkedStudentId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              handlePickStudent(s.id);
                              setStudentSearchQuery('');
                            }}
                            className={`w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                                {done && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                                <span className="truncate">{s.name}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {s.className} ({s.section}) · Roll {s.rollNo || '—'}
                                {s.fatherName ? ` · F: ${s.fatherName}` : ''}
                              </div>
                            </div>
                            {done ? (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                                Done
                              </span>
                            ) : (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600">
                                Fill
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                <select
                  value={linkedStudentId}
                  onChange={(e) => handlePickStudent(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="">
                    {studentSearchQuery.trim()
                      ? `-- Matching students (${filteredDirectoryStudents.length}) --`
                      : '-- Select student (optional) --'}
                  </option>
                  {filteredDirectoryStudents.map((s) => {
                    const done = completedStudentResultMap.has(s.id);
                    return (
                      <option key={s.id} value={s.id}>
                        {done ? '✓ ' : ''}
                        {s.name} — {s.className} ({s.section}) · Roll {s.rollNo}
                        {done ? ' [Done]' : ''}
                      </option>
                    );
                  })}
                </select>
                {selectedExistingResult && selectedExistingResult.id !== activeResultId && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Result ban chuka hai ({selectedExistingResult.percentage.toFixed(1)}% ·{' '}
                      {selectedExistingResult.grade})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoadExistingResult(selectedExistingResult)}
                      className="px-2 py-1 rounded bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer shrink-0"
                    >
                      Edit Saved
                    </button>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Student&apos;s Name
              </label>
              <input
                type="text"
                value={draft.studentName}
                onChange={(e) => updateField('studentName', e.target.value)}
                placeholder="e.g. TAIBA PARWEEN"
                maxLength={120}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Class
                </label>
                <select
                  value={draft.className}
                  disabled={isClassAdmin}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg text-slate-900 bg-white focus:outline-none focus:border-[#0b245b] disabled:bg-slate-100"
                >
                  {classOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Section
                </label>
                <select
                  value={draft.section}
                  onChange={(e) => updateField('section', e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg text-slate-900 bg-white focus:outline-none focus:border-[#0b245b]"
                >
                  {DEFAULT_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Admission No.
                </label>
                <input
                  type="text"
                  value={draft.admissionNo}
                  onChange={(e) => updateField('admissionNo', e.target.value)}
                  placeholder="e.g. SVG-2026-001"
                  maxLength={40}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Roll No. <span className="font-normal text-slate-400">(Auto by marks)</span>
                </label>
                <input
                  type="text"
                  value={draft.rollNo}
                  onChange={(e) => updateField('rollNo', e.target.value)}
                  placeholder="Auto after save"
                  maxLength={20}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Father&apos;s Name
                </label>
                <input
                  type="text"
                  value={draft.fatherName}
                  onChange={(e) => updateField('fatherName', e.target.value)}
                  maxLength={120}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mother&apos;s Name
                </label>
                <input
                  type="text"
                  value={draft.motherName}
                  onChange={(e) => updateField('motherName', e.target.value)}
                  maxLength={120}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Session
                </label>
                <input
                  type="text"
                  value={draft.session}
                  onChange={(e) => updateField('session', e.target.value)}
                  placeholder="2026-27"
                  maxLength={30}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0b245b]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Examination Type
                </label>
                <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                  {STANDARD_EXAMS.map((examLabel) => {
                    const active = draft.examName.toUpperCase() === examLabel;
                    const shortLabel =
                      examLabel === 'MIDDLE EXAMINATION'
                        ? 'Middle Exam'
                        : examLabel === 'HALF YEARLY EXAMINATION'
                          ? 'Half Yearly'
                          : 'Final Year';
                    return (
                      <button
                        key={examLabel}
                        type="button"
                        onClick={() => updateField('examName', examLabel)}
                        className={`h-8 px-1.5 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer truncate ${
                          active
                            ? 'bg-[#0b245b] text-white border-[#0b245b]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>
                <select
                  value={
                    [...STANDARD_EXAMS, ...exams.map((ex) => ex.name.toUpperCase())].includes(
                      draft.examName.toUpperCase()
                    )
                      ? draft.examName.toUpperCase()
                      : '__CUSTOM__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__CUSTOM__') {
                      updateField('examName', e.target.value);
                    }
                  }}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg text-slate-900 bg-white focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="MIDDLE EXAMINATION">MIDDLE EXAMINATION</option>
                  <option value="HALF YEARLY EXAMINATION">HALF YEARLY EXAMINATION</option>
                  <option value="FINAL YEAR EXAMINATION">FINAL YEAR EXAMINATION</option>
                  {exams
                    .map((ex) => ex.name.toUpperCase())
                    .filter((name, idx, arr) => !STANDARD_EXAMS.includes(name) && arr.indexOf(name) === idx)
                    .map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  {![...STANDARD_EXAMS, ...exams.map((ex) => ex.name.toUpperCase())].includes(
                    draft.examName.toUpperCase()
                  ) && <option value="__CUSTOM__">{draft.examName}</option>}
                </select>
              </div>
            </div>
          </div>

          {/* Card 2: Subject Marks Editor + Live Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold text-slate-800">Subject Marks</span>
                {isFixedClassSubjects && (
                  <span
                    title="Subjects, Max Marks, and Pass Marks are fixed by Super Admin for this class"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-bold text-[#0b245b]"
                  >
                    <Lock className="w-2.5 h-2.5" />
                    Fixed ({draft.subjects.length})
                  </span>
                )}
              </div>
              <div>
                <input
                  ref={marksFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.ods,.pdf,image/png,image/jpeg,image/webp"
                  onChange={handleUploadMarksFile}
                  disabled={uploadingMarks}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMarks}
                  onClick={() => marksFileInputRef.current?.click()}
                  title="Upload Excel, CSV, PDF, or Image to auto-fill matching subject marks"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {uploadingMarks ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingMarks ? 'Reading Marks...' : 'Upload Marks'}
                </button>
              </div>
            </div>

            {uploadedSheetRows.length > 1 && (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                  Sheet Row:
                </span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    if (Number.isInteger(idx) && uploadedSheetRows[idx]) {
                      const picked = uploadedSheetRows[idx];
                      applyExtractedMarksToDraft(
                        picked.marks,
                        picked.label || uploadedSheetFileName
                      );
                    }
                  }}
                  className="flex-1 min-w-0 h-7 px-2 text-[11px] font-semibold bg-white border border-slate-200 rounded text-slate-800"
                >
                  <option value="">-- Select student from {uploadedSheetFileName} --</option>
                  {uploadedSheetRows.map((row, idx) => (
                    <option key={`${row.label}-${idx}`} value={idx}>
                      {row.label} ({row.marks.length} subjects)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {marksUploadInfo && (
              <div
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                  marksUploadInfo.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border border-red-200 text-red-700'
                }`}
              >
                <span>{marksUploadInfo.text}</span>
                <button
                  type="button"
                  onClick={() => setMarksUploadInfo(null)}
                  className="p-0.5 hover:opacity-70 cursor-pointer shrink-0"
                  aria-label="Dismiss marks upload notice"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div
              className={`grid gap-1.5 text-[11px] font-bold text-slate-500 px-0.5 ${
                isFixedClassSubjects
                  ? 'grid-cols-[1fr_64px_62px_72px]'
                  : 'grid-cols-[1fr_54px_62px_72px_24px]'
              }`}
            >
              <span>Subject</span>
              <span className="text-center">{isFixedClassSubjects ? 'Max / Pass' : 'Max'}</span>
              <span className="text-center">Obtained</span>
              <span>Remarks</span>
              {!isFixedClassSubjects && <span />}
            </div>

            <div className="space-y-1.5">
              {draft.subjects.map((sub, idx) => {
                const reqPass = getSubjectPassMarks(
                  sub.maxMarks,
                  settings.passPercentage,
                  sub.passMarks
                );
                const subPassFail = getSubjectPassFailLabel(
                  sub,
                  settings.passPercentage,
                  totals.totalObtained > 0
                );
                return (
                  <div
                    key={`${sub.name}-${idx}`}
                    className={`grid gap-1.5 items-center ${
                      isFixedClassSubjects
                        ? 'grid-cols-[1fr_64px_62px_72px]'
                        : 'grid-cols-[1fr_54px_62px_72px_24px]'
                    }`}
                  >
                    {isFixedClassSubjects ? (
                      <div className="h-8 px-2 flex items-center text-xs font-bold bg-slate-50 border border-slate-200 rounded-md text-slate-800 truncate">
                        {sub.name}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={sub.name}
                        onChange={(e) => handleSubjectChange(idx, 'name', e.target.value)}
                        placeholder="Subject"
                        maxLength={80}
                        className="h-8 px-2 text-xs border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#0b245b]"
                      />
                    )}

                    {isFixedClassSubjects ? (
                      <div
                        title={`Fixed Max: ${sub.maxMarks}, Pass Marks: ${reqPass}`}
                        className="h-8 px-1 flex items-center justify-center text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-md text-slate-700 tabular-nums"
                      >
                        {sub.maxMarks}
                        <span className="text-slate-400 font-normal mx-0.5">/</span>
                        <span className="text-emerald-700">{reqPass}</span>
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={sub.maxMarks}
                        onChange={(e) =>
                          handleSubjectChange(
                            idx,
                            'maxMarks',
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="h-8 px-1.5 text-xs text-center border border-slate-200 rounded-md text-slate-900 tabular-nums focus:outline-none focus:border-[#0b245b]"
                      />
                    )}

                    <input
                      type="number"
                      min={0}
                      max={sub.maxMarks || 1000}
                      value={sub.obtainedMarks === 0 ? '' : sub.obtainedMarks}
                      placeholder="0"
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        const clamped =
                          isFixedClassSubjects && sub.maxMarks > 0
                            ? Math.min(sub.maxMarks, val)
                            : val;
                        handleSubjectChange(idx, 'obtainedMarks', clamped);
                      }}
                      className={`h-8 px-1.5 text-xs text-center border rounded-md font-semibold tabular-nums focus:outline-none ${
                        subPassFail === 'Fail'
                          ? 'border-red-300 bg-red-50/40 text-red-700 focus:border-red-500'
                          : 'border-slate-200 text-slate-900 focus:border-[#0b245b]'
                      }`}
                    />
                    <input
                      type="text"
                      value={sub.remarks}
                      onChange={(e) => handleSubjectChange(idx, 'remarks', e.target.value)}
                      placeholder={subPassFail || 'Pass/Fail'}
                      maxLength={120}
                      className="h-8 px-2 text-xs border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-[#0b245b]"
                    />
                    {!isFixedClassSubjects && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSubject(idx)}
                        disabled={draft.subjects.length <= 1}
                        title="Remove subject"
                        className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {!isFixedClassSubjects && (
              <button
                type="button"
                onClick={handleAddSubject}
                disabled={draft.subjects.length >= 25}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Subject
              </button>
            )}

            {/* Live Donut Summary */}
            <div className="pt-2 border-t border-slate-100 flex items-center gap-4">
              <CircularProgressRing
                percentage={totals.percentage}
                size={64}
                strokeWidth={6}
                fontSize={13}
              />
              <div className="text-xs space-y-1">
                <div className="font-bold text-slate-900 tabular-nums">
                  Total: {totals.totalObtained}/{totals.totalMax}
                </div>
                <div className="font-bold text-slate-800 tabular-nums">
                  Percentage: {totals.percentage.toFixed(2)}%
                </div>
                <div className="font-bold text-slate-800">
                  Grade: <span className="text-[#0b245b]">{totals.grade}</span> ·{' '}
                  <span className={totals.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'}>
                    {totals.status}
                  </span>
                  {totals.failedSubjectsCount > 0 && totals.totalObtained > 0 && (
                    <span className="block text-[11px] font-semibold text-red-600 mt-0.5">
                      {totals.failedSubjectsCount} subject(s) below fixed pass marks
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Physical Details, Cleanliness & Discipline */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Height (feet)
                </label>
                <input
                  type="text"
                  value={draft.heightFeet}
                  onChange={(e) => updateField('heightFeet', e.target.value)}
                  placeholder="e.g. 4.3"
                  maxLength={20}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Weight (kg)
                </label>
                <input
                  type="text"
                  value={draft.weightKg}
                  onChange={(e) => updateField('weightKg', e.target.value)}
                  placeholder="e.g. 28"
                  maxLength={20}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Uniform
                </label>
                <input
                  type="text"
                  value={draft.uniform}
                  onChange={(e) => updateField('uniform', e.target.value)}
                  placeholder="e.g. Neat"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Hair
                </label>
                <input
                  type="text"
                  value={draft.hair}
                  onChange={(e) => updateField('hair', e.target.value)}
                  placeholder="e.g. Tidy"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nail
                </label>
                <input
                  type="text"
                  value={draft.nail}
                  onChange={(e) => updateField('nail', e.target.value)}
                  placeholder="e.g. Clean"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Shoes
                </label>
                <input
                  type="text"
                  value={draft.shoes}
                  onChange={(e) => updateField('shoes', e.target.value)}
                  placeholder="e.g. Polished"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Attendance
                </label>
                <input
                  type="text"
                  value={draft.attendance}
                  onChange={(e) => updateField('attendance', e.target.value)}
                  placeholder="e.g. 92%"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Home Work
                </label>
                <input
                  type="text"
                  value={draft.homeWork}
                  onChange={(e) => updateField('homeWork', e.target.value)}
                  placeholder="e.g. Regular"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Hand Writing
                </label>
                <input
                  type="text"
                  value={draft.handWriting}
                  onChange={(e) => updateField('handWriting', e.target.value)}
                  placeholder="e.g. Very Good"
                  maxLength={40}
                  className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                />
              </div>
            </div>

            {feedback && (
              <div
                className={`text-xs px-3 py-2 rounded-lg font-medium flex items-center gap-1.5 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-800 border border-red-200'
                }`}
              >
                {feedback.type === 'success' && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* 4 Action Buttons matching Screenshot 2 */}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={saving || isNewResultBlocked}
                onClick={handleSave}
                title={
                  isNewResultBlocked
                    ? 'Create Result is currently OFF (Super Admin control)'
                    : 'Save Result Card'
                }
                className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  isNewResultBlocked
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer disabled:opacity-60'
                }`}
              >
                {isNewResultBlocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Result OFF
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleSavePdf}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingPdf ? 'Generating...' : 'Save PDF'}
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-red-400/90 text-white text-xs font-bold hover:bg-red-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors cursor-pointer"
                >
                  Confirm Delete
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Official Report Card Preview */}
        <div className="print-only-container flex-1 w-full flex justify-center xl:sticky xl:top-6">
          <ReportCardPreview draft={draft} settings={settings} cardRef={cardRef} />
        </div>
      </div>
    </div>
  );
};

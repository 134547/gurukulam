import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Loader2,
  Lock,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  ScanFace,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AttendanceEntry,
  AttendanceRecord,
  AttendanceRosterStudent,
  AttendanceTimeSlot,
  AuthUser,
  ClassAdminAccount,
  DEFAULT_ATTENDANCE_WINDOWS,
  DEFAULT_SECTIONS,
  DEFAULT_SUBJECT_NAMES,
  evaluateAttendanceWindows,
  ExaminationRecord,
  findAllMatchingStudentResults,
  findMatchingStudentResult,
  formatTime12h,
  getAllAvailableClasses,
  normalizeClassName,
  ResultCardRecord,
  sanitizeAttendanceWindows,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
  parseDateLikeToIso,
  todayIsoDate,
} from '../types/school';
import { addMonthsClamped } from '../types/hostelFee';
import {
  hasAnyPermission,
  isSuperDesignation,
  type HostelModuleData,
  type StaffAccountRecord,
} from '../types/erp';
import { savePortalSettingsApi, type SaveStudentPayload } from '../services/apiClient';
import { updateStaffAccountApi } from '../services/erpApiClient';
import { StudentImportModal } from './StudentImportModal';
import { TeacherFaceAttendance } from './TeacherFaceAttendance';
import { ReportCardPreview } from './ReportCardPreview';
import { ResultPdfUploadView } from './ResultPdfUploadView';
import { MobileActionMenu } from './MobileActionMenu';
import { downloadSingleReportCardPdf } from '../utils/reportCardPdf';
import { exportStudentsToExcel } from '../utils/studentExcelExport';
import {
  buildOfficerDirectoryEntries,
  isOfficerId,
  officerEntryToAttendancePerson,
  type OfficerDirectoryEntry,
} from '../utils/officerHelpers';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';
import { GoogleDriveConnectCard } from './GoogleDriveConnectCard';
import { StudentProfileModal } from './profiles/StudentProfileModal';
import { TeacherProfileModal } from './profiles/TeacherProfileModal';
import { OfficerProfileModal, type OfficerProfileRecord } from './profiles/OfficerProfileModal';

function resizePhotoToDataUrl(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

// ================= REUSABLE CONFIRMATION MODAL =================

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

const ConfirmDeleteModal: React.FC<ConfirmModalProps> = ({
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  onCancel,
  onConfirm,
}) => (
  <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
    <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
      <div className="p-5 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">{message}</p>
        </div>
      </div>
      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-60"
        >
          <Trash2 className="w-4 h-4" />
          {busy ? 'Deleting...' : confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

// ================= STUDENTS VIEW =================

interface StudentsViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  results: ResultCardRecord[];
  attendance?: AttendanceRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onSaveStudent: (
    id: string | null,
    data: SaveStudentPayload
  ) => Promise<void>;
  onDeleteStudent: (id: string, name: string) => Promise<void>;
  onBulkDeleteStudents: (payload: {
    ids?: string[];
    deleteAll?: boolean;
    className?: string;
  }) => Promise<{ deletedCount: number }>;
  onRefreshData: () => Promise<void>;
  onMakeResultForStudent: (student: StudentRecord) => void;
  onEditResult: (res: ResultCardRecord) => void;
  hostel?: HostelModuleData;
  studentFees?: StudentFeeRecord[];
  onOpenHostel?: () => void;
  onOpenFeeLedger?: (student: StudentRecord) => void;
  onOpenCombinedFeeBill?: (student: StudentRecord) => void;
  hideResultActions?: boolean;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  authUser,
  students,
  results,
  attendance = [],
  classes,
  settings,
  onSaveStudent,
  onDeleteStudent,
  onBulkDeleteStudents,
  onRefreshData,
  onMakeResultForStudent,
  onEditResult,
  hostel,
  studentFees = [],
  onOpenHostel,
  onOpenFeeLedger,
  onOpenCombinedFeeBill,
  hideResultActions = false,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin' || Boolean(authUser.isDirectorOrPrincipal);
  const canManageAllClasses =
    isSuperAdmin ||
    (authUser.assignedClass === 'ALL' &&
      hasAnyPermission(authUser, ['manage_students', 'manage_fees', 'manage_hostel']));
  const [studentSubTab, setStudentSubTab] = useState<'directory' | 'upload'>('directory');
  const [studentTypeFilter, setStudentTypeFilter] = useState<'ALL' | 'School' | 'Hostel'>('ALL');
  const [classFilter, setClassFilter] = useState(canManageAllClasses ? 'ALL' : authUser.assignedClass);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [sortBy, setSortBy] = useState<'class-roll' | 'name-asc' | 'roll-asc'>('class-roll');
  const [search, setSearch] = useState('');
  const [showDuplicatesOnly, setShowDuplicatesOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingStudent, setViewingStudent] = useState<StudentRecord | null>(null);
  const [viewingResultState, setViewingResultState] = useState<{
    student: StudentRecord;
    studentResults: ResultCardRecord[];
    activeIndex: number;
  } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'single'; student: StudentRecord }
    | { type: 'selected'; ids: string[] }
    | { type: 'all'; count: number; scopeLabel: string; filteredOnly: boolean }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [exportingStudentPdf, setExportingStudentPdf] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    className: canManageAllClasses ? 'CLASS 1' : authUser.assignedClass,
    section: 'A',
    rollNo: '',
    admissionNo: '',
    fatherName: '',
    motherName: '',
    phone: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    session: settings.defaultSession || '2026-27',
    admissionDate: todayIsoDate(),
    status: 'Active' as 'Active' | 'Inactive',
    studentType: 'School' as 'School' | 'Hostel',
    hostelRoomId: '',
    hostelBedNo: 'Bed 1',
    hostelMonthlyFee: '',
    photoDataUrl: '',
    dob: '',
    bloodGroup: '',
    address: '',
  });
  const [studentPhotoError, setStudentPhotoError] = useState<string | null>(null);

  const effectiveClassFilter = canManageAllClasses ? classFilter : authUser.assignedClass;
  const classOptions = useMemo(
    () => (canManageAllClasses ? getAllAvailableClasses(classes) : [authUser.assignedClass]),
    [classes, canManageAllClasses, authUser.assignedClass]
  );

  // Active hostel allocations + saved studentType lookup (single source of truth for School vs Hostel tag)
  const { activeHostelIds, hostelRoomByStudentId, activeAllocationByStudentId } = useMemo(() => {
    const ids = new Set<string>();
    const rooms = new Map<string, string>();
    const allocs = new Map<string, NonNullable<HostelModuleData['allocations']>[number]>();
    for (const a of hostel?.allocations || []) {
      if (a.status === 'Active' && a.studentId) {
        ids.add(a.studentId);
        allocs.set(a.studentId, a);
        if (a.roomNo) rooms.set(a.studentId, a.roomNo);
      }
    }
    for (const s of students) {
      if (s.studentType === 'Hostel') {
        ids.add(s.id);
      }
    }
    return {
      activeHostelIds: ids,
      hostelRoomByStudentId: rooms,
      activeAllocationByStudentId: allocs,
    };
  }, [hostel?.allocations, students]);

  const hostelRoomOccupancy = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of hostel?.allocations || []) {
      if (a.status === 'Active' && a.roomId) {
        counts.set(a.roomId, (counts.get(a.roomId) ?? 0) + 1);
      }
    }
    return counts;
  }, [hostel?.allocations]);

  const studentTypeCounts = useMemo(() => {
    let all = 0;
    let hostelCount = 0;
    for (const s of students) {
      if (
        effectiveClassFilter !== 'ALL' &&
        s.className.toLowerCase() !== effectiveClassFilter.toLowerCase()
      ) {
        continue;
      }
      if (statusFilter !== 'ALL' && s.status !== statusFilter) {
        continue;
      }
      all += 1;
      if (activeHostelIds.has(s.id)) hostelCount += 1;
    }
    return { all, school: all - hostelCount, hostel: hostelCount };
  }, [students, effectiveClassFilter, statusFilter, activeHostelIds]);

  // Prune stale selections whenever students list changes
  useEffect(() => {
    const validIds = new Set(students.map((s) => s.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [students]);

  // Strict duplicate detection: ONLY mark duplicate when ALL THREE match exactly:
  // Full Student Name === Same AND Father's Name === Same AND Class === Same (non-empty).
  // Keeps 1 original copy normal and highlights ONLY the extra duplicate copy/copies in RED.
  const duplicateMap = useMemo(() => {
    const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
    const map = new Map<string, { count: number; reason: string }>();
    if (students.length < 2) return map;

    const groups = new Map<string, StudentRecord[]>();
    for (const s of students) {
      const fullName = norm(s.name);
      const fatherName = norm(s.fatherName);
      const clsKey = normalizeClassName(s.className);
      // Require full name, father's name, and class all present & exact match
      if (!fullName || !fatherName || !clsKey) continue;
      const key = `${clsKey}|||${fullName}|||${fatherName}`;
      const list = groups.get(key) ?? [];
      list.push(s);
      groups.set(key, list);
    }

    const scoreRecord = (s: StudentRecord) => {
      const hasResult = findMatchingStudentResult(s, results) ? 10 : 0;
      const filledFields =
        (s.admissionNo.trim() ? 1 : 0) +
        (s.motherName.trim() ? 1 : 0) +
        (s.phone.trim() ? 1 : 0) +
        (s.rollNo.trim() ? 1 : 0);
      return hasResult + filledFields;
    };

    for (const [, group] of groups.entries()) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => {
        const scoreDiff = scoreRecord(b) - scoreRecord(a);
        if (scoreDiff !== 0) return scoreDiff;
        const rollDiff = a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
        if (rollDiff !== 0) return rollDiff;
        return a.id.localeCompare(b.id);
      });

      // Keep sorted[0] normal; highlight ONLY extra copy/copies (sorted[1..end]) in RED
      for (let k = 1; k < sorted.length; k += 1) {
        map.set(sorted[k].id, {
          count: sorted.length,
          reason: 'Same Full Name, Father Name & Class',
        });
      }
    }

    return map;
  }, [students, results]);

  const totalDuplicateRows = duplicateMap.size;

  // Automatically turn off "Show Duplicates Only" once all duplicates are removed
  useEffect(() => {
    if (totalDuplicateRows === 0 && showDuplicatesOnly) {
      setShowDuplicatesOnly(false);
    }
  }, [totalDuplicateRows, showDuplicatesOnly]);

  const filtered = useMemo(() => {
    return students
      .filter((s) => {
        if (showDuplicatesOnly && !duplicateMap.has(s.id)) {
          return false;
        }
        if (statusFilter !== 'ALL' && s.status !== statusFilter) {
          return false;
        }
        if (studentTypeFilter === 'Hostel' && !activeHostelIds.has(s.id)) {
          return false;
        }
        if (studentTypeFilter === 'School' && activeHostelIds.has(s.id)) {
          return false;
        }
        if (
          effectiveClassFilter !== 'ALL' &&
          s.className.toLowerCase() !== effectiveClassFilter.toLowerCase()
        ) {
          return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            s.name.toLowerCase().includes(q) ||
            s.rollNo.toLowerCase().includes(q) ||
            s.fatherName.toLowerCase().includes(q) ||
            s.motherName.toLowerCase().includes(q) ||
            s.admissionNo.toLowerCase().includes(q) ||
            s.phone.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') {
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        }
        if (sortBy === 'roll-asc') {
          const r = a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
          if (r !== 0) return r;
          return a.className.localeCompare(b.className, undefined, { numeric: true });
        }
        const c = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (c !== 0) return c;
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
      });
  }, [
    students,
    effectiveClassFilter,
    statusFilter,
    studentTypeFilter,
    activeHostelIds,
    sortBy,
    search,
    showDuplicatesOnly,
    duplicateMap,
  ]);

  const studentSummary = useMemo(() => {
    let activeCount = 0;
    let withResultsCount = 0;
    const classesSet = new Set<string>();
    for (const s of filtered) {
      if (s.status === 'Active') activeCount += 1;
      if (findMatchingStudentResult(s, results)) withResultsCount += 1;
      if (s.className.trim()) classesSet.add(s.className.trim().toLowerCase());
    }
    return {
      activeCount,
      withResultsCount,
      classCount: classesSet.size,
    };
  }, [filtered, results]);

  const handleExportExcel = (mode: 'filtered' | 'classwise' | 'selected' | 'single', singleStu?: StudentRecord) => {
    let targetList: StudentRecord[] = filtered;
    let scopeLabel =
      effectiveClassFilter !== 'ALL'
        ? effectiveClassFilter
        : isSuperAdmin
          ? 'All Classes'
          : authUser.assignedClass;
    if (studentTypeFilter !== 'ALL') {
      scopeLabel = `${scopeLabel}_${studentTypeFilter}`;
    }

    if (mode === 'selected') {
      targetList = filtered.filter((s) => selectedIds.has(s.id));
      scopeLabel = `Selected_${targetList.length}`;
    } else if (mode === 'single' && singleStu) {
      targetList = [singleStu];
      scopeLabel = `${singleStu.className}_${singleStu.name}`;
    } else if (search.trim()) {
      scopeLabel = `${scopeLabel}_Filtered`;
    }

    if (targetList.length === 0) {
      setActionNotice('No students available to export.');
      return;
    }

    try {
      const res = exportStudentsToExcel({
        students: targetList,
        results,
        settings,
        scopeLabel,
        separateClassSheets: mode === 'classwise',
      });
      setActionNotice(
        `Exported ${res.count} student${res.count === 1 ? '' : 's'} to Excel (${res.fileName} · ${res.sheetCount} sheet${res.sheetCount === 1 ? '' : 's'}).`
      );
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : 'Could not export Excel file. Please try again.'
      );
    }
  };

  const { classCountMap, allClassesTabTotal } = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const s of students) {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) continue;
      if (studentTypeFilter === 'Hostel' && !activeHostelIds.has(s.id)) continue;
      if (studentTypeFilter === 'School' && activeHostelIds.has(s.id)) continue;
      const key = s.className.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
      total += 1;
    }
    return { classCountMap: map, allClassesTabTotal: total };
  }, [students, statusFilter, studentTypeFilter, activeHostelIds]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((s) => selectedIds.has(s.id));

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((s) => next.delete(s.id));
      } else {
        filtered.forEach((s) => next.add(s.id));
      }
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openNew = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      name: '',
      className: canManageAllClasses
        ? classFilter !== 'ALL'
          ? classFilter
          : 'CLASS 1'
        : authUser.assignedClass,
      section: 'A',
      rollNo: '',
      admissionNo: '',
      fatherName: '',
      motherName: '',
      phone: '',
      gender: 'Male',
      session: settings.defaultSession || '2026-27',
      admissionDate: todayIsoDate(),
      status: 'Active',
      studentType: studentTypeFilter === 'Hostel' ? 'Hostel' : 'School',
      hostelRoomId: '',
      hostelBedNo: 'Bed 1',
      hostelMonthlyFee: '',
      photoDataUrl: '',
      dob: '',
      bloodGroup: '',
      address: '',
    });
    setStudentPhotoError(null);
    setShowForm(true);
  };

  const openEdit = (s: StudentRecord) => {
    setViewingStudent(null);
    setEditingId(s.id);
    setFormError(null);
    setStudentPhotoError(null);
    const activeAlloc = activeAllocationByStudentId.get(s.id);
    const isHostel = Boolean(activeAlloc) || s.studentType === 'Hostel';
    setForm({
      name: s.name,
      className: canManageAllClasses ? s.className : authUser.assignedClass,
      section: s.section,
      rollNo: s.rollNo,
      admissionNo: s.admissionNo,
      fatherName: s.fatherName,
      motherName: s.motherName,
      phone: s.phone,
      gender: s.gender,
      session: s.session,
      admissionDate: s.admissionDate || parseDateLikeToIso(s.createdAt) || todayIsoDate(),
      status: s.status,
      studentType: isHostel ? 'Hostel' : 'School',
      hostelRoomId: activeAlloc?.roomId || '',
      hostelBedNo: activeAlloc?.bedNo || 'Bed 1',
      hostelMonthlyFee:
        activeAlloc?.monthlyHostelFee !== undefined ? String(activeAlloc.monthlyHostelFee) : '',
      photoDataUrl: s.photoDataUrl || '',
      dob: s.dob || '',
      bloodGroup: s.bloodGroup || '',
      address: s.address || '',
    });
    setShowForm(true);
  };

  const handleStudentFormPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStudentPhotoError(null);
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
      setStudentPhotoError('Please select a JPG, PNG, or WebP photo.');
      return;
    }
    try {
      const dataUrl = await resizePhotoToDataUrl(file, 420);
      setForm((prev) => ({ ...prev, photoDataUrl: dataUrl }));
    } catch {
      setStudentPhotoError('Could not process photo. Please choose another image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.rollNo.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const payload: SaveStudentPayload = {
        name: form.name,
        className: form.className,
        section: form.section,
        rollNo: form.rollNo,
        admissionNo: form.admissionNo,
        fatherName: form.fatherName,
        motherName: form.motherName,
        phone: form.phone,
        gender: form.gender,
        session: form.session,
        admissionDate: form.admissionDate,
        status: form.status,
        studentType: form.studentType,
        photoDataUrl: form.photoDataUrl,
        dob: form.dob,
        bloodGroup: form.bloodGroup,
        address: form.address,
      };
      if (form.studentType === 'Hostel' && form.hostelRoomId) {
        payload.hostelRoomId = form.hostelRoomId;
        payload.hostelBedNo = form.hostelBedNo.trim() || 'Bed 1';
        if (form.hostelMonthlyFee.trim() !== '') {
          payload.hostelMonthlyFee = Math.max(0, Math.round(Number(form.hostelMonthlyFee) || 0));
        }
      }
      await onSaveStudent(editingId, payload);
      setActionNotice(
        editingId
          ? `Updated "${form.name}" (${form.studentType}).`
          : `Added "${form.name}" as ${form.studentType} student.`
      );
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmAction) return;
    setDeleting(true);
    setActionNotice(null);
    try {
      if (confirmAction.type === 'single') {
        await onDeleteStudent(confirmAction.student.id, confirmAction.student.name);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(confirmAction.student.id);
          return next;
        });
        if (viewingStudent?.id === confirmAction.student.id) {
          setViewingStudent(null);
        }
        setActionNotice(`Deleted student "${confirmAction.student.name}".`);
      } else if (confirmAction.type === 'selected') {
        const res = await onBulkDeleteStudents({ ids: confirmAction.ids });
        setSelectedIds(new Set());
        setActionNotice(`Deleted ${res.deletedCount} selected student(s).`);
      } else if (confirmAction.type === 'all') {
        if (confirmAction.filteredOnly) {
          const res = await onBulkDeleteStudents({ ids: filtered.map((s) => s.id) });
          setSelectedIds(new Set());
          setActionNotice(`Deleted ${res.deletedCount} matching student(s).`);
        } else {
          const res = await onBulkDeleteStudents({
            deleteAll: true,
            className: effectiveClassFilter === 'ALL' ? undefined : effectiveClassFilter,
          });
          setSelectedIds(new Set());
          setActionNotice(`Deleted ${res.deletedCount} student(s) (${confirmAction.scopeLabel}).`);
        }
      }
      setConfirmAction(null);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Delete failed. Please try again.');
      setConfirmAction(null);
    } finally {
      setDeleting(false);
    }
  };

  const deleteAllScopeLabel =
    search.trim() || studentTypeFilter !== 'ALL'
      ? `${filtered.length} matching ${studentTypeFilter !== 'ALL' ? `${studentTypeFilter} ` : ''}student${filtered.length === 1 ? '' : 's'}`
      : effectiveClassFilter !== 'ALL'
        ? `all ${filtered.length} students in ${effectiveClassFilter}`
        : `all ${students.length} enrolled students across all classes`;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="lg:sticky lg:top-0 z-20 -mx-3 sm:-mx-6 lg:-mx-7 -mt-3.5 sm:-mt-6 lg:-mt-6 px-3 sm:px-6 lg:px-7 py-2.5 sm:py-3.5 bg-white/95 backdrop-blur-sm border-b border-stone-200/90 space-y-2 sm:space-y-3">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-2xl font-black text-[#0f1b33] tracking-tight leading-tight">
                <span className="sm:hidden">Students</span>
                <span className="hidden sm:inline">Students Directory</span>
              </h1>
              <p className="text-[11px] sm:text-sm text-stone-500 mt-0.5 tabular-nums truncate">
                {students.length}
                <span className="hidden sm:inline"> {students.length === 1 ? 'student' : 'students'}</span>
                {!isSuperAdmin ? ` · ${authUser.assignedClass}` : ''}
                {studentSubTab === 'directory' && (
                  <>
                    {' '}
                    · <span className="font-semibold text-[#0f1b33]">{studentSummary.activeCount} Active</span>
                    {filtered.length !== students.length ? ` · ${filtered.length}` : ''}
                  </>
                )}
              </p>
            </div>
            {isSuperAdmin && (
              <div className="hidden sm:inline-flex items-center rounded-full border border-stone-200 bg-[#eef1f6] p-1">
                <button
                  type="button"
                  onClick={() => setStudentSubTab('directory')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    studentSubTab === 'directory'
                      ? 'bg-[#0b245b] text-white shadow-2xs'
                      : 'text-stone-600 hover:text-[#0f1b33]'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  Students List
                </button>
                <button
                  type="button"
                  onClick={() => setStudentSubTab('upload')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    studentSubTab === 'upload'
                      ? 'bg-[#0b245b] text-white shadow-2xs'
                      : 'text-stone-600 hover:text-[#0f1b33]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Result PDF
                </button>
              </div>
            )}
          </div>

          {/* Mobile Compact Actions: Primary Add + 3-Dots Overflow Menu */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            {studentSubTab === 'directory' && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#0b245b] text-white text-xs font-extrabold hover:bg-[#081b45] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            )}
            <MobileActionMenu
              label="Student actions"
              items={[
                {
                  id: 'tab-directory',
                  label: 'Students List',
                  icon: <GraduationCap className="w-4 h-4 text-[#0b245b]" />,
                  active: studentSubTab === 'directory',
                  hidden: !isSuperAdmin,
                  onClick: () => setStudentSubTab('directory'),
                },
                {
                  id: 'tab-upload',
                  label: 'Upload Result PDF',
                  icon: <Upload className="w-4 h-4 text-[#0b245b]" />,
                  active: studentSubTab === 'upload',
                  hidden: !isSuperAdmin,
                  onClick: () => setStudentSubTab('upload'),
                },
                {
                  id: 'export-excel',
                  label: `Export Excel (${filtered.length})`,
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                  tone: 'emerald',
                  dividerBefore: isSuperAdmin,
                  hidden: studentSubTab !== 'directory' || filtered.length === 0,
                  onClick: () => handleExportExcel('filtered'),
                },
                {
                  id: 'export-classwise',
                  label: `Class-Wise Excel (${studentSummary.classCount})`,
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                  tone: 'emerald',
                  hidden:
                    studentSubTab !== 'directory' ||
                    filtered.length === 0 ||
                    studentSummary.classCount <= 1,
                  onClick: () => handleExportExcel('classwise'),
                },
                {
                  id: 'import-students',
                  label: 'Import Students',
                  icon: <Upload className="w-4 h-4 text-[#0b245b]" />,
                  hidden: studentSubTab !== 'directory',
                  onClick: () => setShowImportModal(true),
                },
                {
                  id: 'sort-class-roll',
                  label: 'Sort: Class & Roll',
                  active: sortBy === 'class-roll',
                  dividerBefore: true,
                  hidden: studentSubTab !== 'directory',
                  onClick: () => setSortBy('class-roll'),
                },
                {
                  id: 'sort-name',
                  label: 'Sort: Name (A–Z)',
                  active: sortBy === 'name-asc',
                  hidden: studentSubTab !== 'directory',
                  onClick: () => setSortBy('name-asc'),
                },
                {
                  id: 'sort-roll',
                  label: 'Sort: Roll No.',
                  active: sortBy === 'roll-asc',
                  hidden: studentSubTab !== 'directory',
                  onClick: () => setSortBy('roll-asc'),
                },
                {
                  id: 'delete-all',
                  label:
                    effectiveClassFilter !== 'ALL' &&
                    !search.trim() &&
                    statusFilter === 'ALL' &&
                    studentTypeFilter === 'ALL'
                      ? `Delete All (${effectiveClassFilter})`
                      : 'Delete All Students',
                  icon: <Trash2 className="w-4 h-4 text-red-600" />,
                  tone: 'danger',
                  dividerBefore: true,
                  hidden: studentSubTab !== 'directory' || filtered.length === 0,
                  onClick: () =>
                    setConfirmAction({
                      type: 'all',
                      count: filtered.length,
                      scopeLabel: deleteAllScopeLabel,
                      filteredOnly: Boolean(
                        search.trim() || statusFilter !== 'ALL' || studentTypeFilter !== 'ALL'
                      ),
                    }),
                },
              ]}
            />
          </div>

          {/* Desktop Full Action Toolbar */}
          {studentSubTab === 'directory' && (
            <div className="hidden sm:flex flex-wrap items-center gap-2">
              {filtered.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleExportExcel('filtered')}
                    title="Download current list as Excel (.xlsx) with Summary sheet"
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
                    <span>Export Excel ({filtered.length})</span>
                  </button>

                  {studentSummary.classCount > 1 && (
                    <button
                      type="button"
                      onClick={() => handleExportExcel('classwise')}
                      title="Download Excel (.xlsx) with a separate sheet tab for every class"
                      className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                      <span>Class-Wise Excel ({studentSummary.classCount})</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-full border border-stone-300 bg-white text-[#0f1b33] text-xs sm:text-sm font-bold hover:bg-[#eef1f6] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-[#0b245b]" />
                Import
              </button>

              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-[#0b245b] text-white text-xs sm:text-sm font-extrabold hover:bg-[#081b45] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Student
              </button>
            </div>
          )}
        </div>

        {/* All / School / Hostel Section Tabs */}
        {studentSubTab === 'directory' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="inline-flex items-center rounded-xl border border-stone-200 bg-[#eef1f6] p-1 gap-1 w-full sm:w-auto">
              {(
                [
                  { id: 'ALL', label: 'All', count: studentTypeCounts.all },
                  { id: 'School', label: 'School', count: studentTypeCounts.school },
                  { id: 'Hostel', label: 'Hostel', count: studentTypeCounts.hostel },
                ] as const
              ).map((tab) => {
                const active = studentTypeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStudentTypeFilter(tab.id)}
                    className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? tab.id === 'Hostel'
                          ? 'bg-amber-500 text-[#0b245b] shadow-2xs'
                          : 'bg-[#0b245b] text-white shadow-2xs'
                        : 'text-stone-700 hover:text-[#0b245b] hover:bg-white/70'
                    }`}
                  >
                    {tab.id === 'Hostel' && <Building2 className="w-3.5 h-3.5" />}
                    {tab.id === 'School' && <GraduationCap className="w-3.5 h-3.5" />}
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                        active
                          ? tab.id === 'Hostel'
                            ? 'bg-[#0b245b]/15 text-[#0b245b]'
                            : 'bg-white/20 text-white'
                          : 'bg-stone-200/80 text-stone-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="hidden md:inline text-[11px] font-semibold text-stone-500 tabular-nums">
              {studentTypeFilter === 'ALL'
                ? `${studentTypeCounts.school} School · ${studentTypeCounts.hostel} Hostel`
                : studentTypeFilter === 'Hostel'
                  ? `Showing Hostel students (${studentTypeCounts.hostel})`
                  : `Showing School students (${studentTypeCounts.school})`}
            </span>
          </div>
        )}

        {/* Filter & Sort Controls Row */}
        {studentSubTab === 'directory' && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 flex-1 min-w-0">
              <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, roll, father, phone..."
                  className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-[#eef1f6]/70 border border-stone-200 rounded-full text-[#0f1b33] focus:bg-white focus:outline-none focus:border-[#0b245b]"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                {canManageAllClasses && (
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    aria-label="Filter by Class"
                    className="h-9 px-3 sm:px-3.5 text-xs sm:text-sm bg-white border border-stone-200 rounded-full font-semibold text-[#0f1b33] focus:outline-none focus:border-[#0b245b] min-w-0"
                  >
                    <option value="ALL">All Classes ({allClassesTabTotal})</option>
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
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
                  aria-label="Filter by Status"
                  className={`h-9 px-3 sm:px-3.5 text-xs sm:text-sm bg-white border border-stone-200 rounded-full font-semibold text-[#0f1b33] focus:outline-none focus:border-[#0b245b] min-w-0 ${
                    !canManageAllClasses ? 'col-span-2 sm:col-span-1' : ''
                  }`}
                >
                  <option value="ALL">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'class-roll' | 'name-asc' | 'roll-asc')}
                  aria-label="Sort Students"
                  className="hidden sm:block h-9 px-3.5 text-xs sm:text-sm bg-white border border-stone-200 rounded-full font-semibold text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="class-roll">Sort: Class &amp; Roll</option>
                  <option value="name-asc">Sort: Name (A–Z)</option>
                  <option value="roll-asc">Sort: Roll No.</option>
                </select>
              </div>
            </div>

            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setConfirmAction({
                    type: 'all',
                    count: filtered.length,
                    scopeLabel: deleteAllScopeLabel,
                    filteredOnly: Boolean(
                      search.trim() || statusFilter !== 'ALL' || studentTypeFilter !== 'ALL'
                    ),
                  })
                }
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-red-200 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 cursor-pointer whitespace-nowrap"
                title="Delete All Students"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {effectiveClassFilter !== 'ALL' &&
                !search.trim() &&
                statusFilter === 'ALL' &&
                studentTypeFilter === 'ALL'
                  ? `Delete All (${effectiveClassFilter})`
                  : 'Delete All'}
              </button>
            )}
          </div>
        )}

        {/* Duplicate Student Alert Bar (disappears automatically once duplicates are removed) */}
        {studentSubTab === 'directory' && totalDuplicateRows > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-red-50 border border-red-200 text-red-900">
            <div className="flex items-center gap-2 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                {totalDuplicateRows} extra duplicate student row(s) highlighted in red below (1 original copy kept normal). Delete red row(s) to clean duplicates.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowDuplicatesOnly((prev) => !prev)}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                showDuplicatesOnly
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-white border-red-300 text-red-700 hover:bg-red-100'
              }`}
            >
              {showDuplicatesOnly ? 'Show All Students' : `Show Duplicates Only (${totalDuplicateRows})`}
            </button>
          </div>
        )}

        {/* Sticky Bulk Selection Bar (with Excel Export & Delete Selected) */}
        {studentSubTab === 'directory' && selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-2xl bg-[#eef1f6] border border-stone-300">
            <div className="flex items-center gap-3 text-xs font-bold text-[#0f1b33]">
              <span>{selectedIds.size} student(s) selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[#0b245b] underline hover:text-[#081b45] cursor-pointer font-semibold"
              >
                Clear selection
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportExcel('selected')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel ({selectedIds.size})
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmAction({
                    type: 'selected',
                    ids: Array.from(selectedIds),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedIds.size})
              </button>
            </div>
          </div>
        )}
      </div>

      {isSuperAdmin && studentSubTab === 'upload' ? (
        <ResultPdfUploadView
          classes={classes}
          results={results}
          onOpenResult={onEditResult}
          onRefreshData={onRefreshData}
          embedded
        />
      ) : (
        <>

      {actionNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium px-4 py-2.5 rounded-lg flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {actionNotice}
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? 'Edit Student Record' : 'Add New Student'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {formError}
            </div>
          )}
          {/* Student Profile Photo Upload */}
          <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-200 border border-slate-300 flex items-center justify-center shrink-0">
              {form.photoDataUrl ? (
                <img
                  src={form.photoDataUrl}
                  alt="Student profile"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-7 h-7 text-slate-400" />
              )}
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-900">Student Profile Photo</div>
              <p className="text-[11px] text-slate-500">
                Shown in Student Profile, ID Cards &amp; Monthly Test Report Cards (optional).
              </p>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  {form.photoDataUrl ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleStudentFormPhoto(e)}
                    className="hidden"
                  />
                </label>
                {form.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, photoDataUrl: '' })}
                    className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              {studentPhotoError && (
                <div className="text-xs font-semibold text-red-600">{studentPhotoError}</div>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Student Name *
              </label>
              <input
                required
                type="text"
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
              <select
                value={form.className}
                disabled={!canManageAllClasses}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b245b] disabled:bg-slate-100"
              >
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Section *</label>
              <select
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b245b]"
              >
                {DEFAULT_SECTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Roll No. *</label>
              <input
                required
                type="text"
                maxLength={20}
                value={form.rollNo}
                onChange={(e) => setForm({ ...form, rollNo: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Admission No.
              </label>
              <input
                type="text"
                maxLength={40}
                value={form.admissionNo}
                onChange={(e) => setForm({ ...form, admissionNo: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Father&apos;s Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.fatherName}
                onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Mother&apos;s Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.motherName}
                onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
              <input
                type="text"
                maxLength={25}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
              <select
                value={form.gender}
                onChange={(e) =>
                  setForm({ ...form, gender: e.target.value as 'Male' | 'Female' | 'Other' })
                }
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Session</label>
              <input
                type="text"
                maxLength={30}
                value={form.session}
                onChange={(e) => setForm({ ...form, session: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Admission Date (1-Month Fee SMS)
              </label>
              <input
                type="date"
                value={form.admissionDate}
                onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })
                }
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Blood Group
              </label>
              <select
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select (Optional)</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Address</label>
              <input
                type="text"
                maxLength={240}
                placeholder="Village / Street / City (Optional)"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Student Category: School vs Hostel */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] sm:text-xs font-bold text-[#0f1b33]">
                  Student Type *
                </div>
                <p className="hidden sm:block text-[11px] text-slate-500">
                  Choose whether this student is a Day Scholar (School) or Residential (Hostel).
                </p>
              </div>
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      studentType: 'School',
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    form.studentType === 'School'
                      ? 'bg-[#0b245b] text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  School
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      studentType: 'Hostel',
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    form.studentType === 'Hostel'
                      ? 'bg-amber-500 text-[#0b245b] shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Hostel
                </button>
              </div>
            </div>

            {form.studentType === 'Hostel' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/80">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Hostel Room (Optional)
                  </label>
                  <select
                    value={form.hostelRoomId}
                    onChange={(e) => {
                      const roomId = e.target.value;
                      const pickedRoom = (hostel?.rooms || []).find((r) => r.id === roomId);
                      setForm((prev) => ({
                        ...prev,
                        hostelRoomId: roomId,
                        hostelMonthlyFee: pickedRoom
                          ? String(pickedRoom.monthlyFee)
                          : prev.hostelMonthlyFee,
                      }));
                    }}
                    className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b245b]"
                  >
                    <option value="">Assign Room Later</option>
                    {(hostel?.rooms || []).map((room) => {
                      const occupied = hostelRoomOccupancy.get(room.id) ?? 0;
                      const isCurrentRoom =
                        editingId && activeAllocationByStudentId.get(editingId)?.roomId === room.id;
                      const isFull = !isCurrentRoom && occupied >= room.totalBeds;
                      return (
                        <option key={room.id} value={room.id} disabled={isFull}>
                          {room.wingBlock} · Room {room.roomNo} ({occupied}/{room.totalBeds} beds) — ₹
                          {room.monthlyFee}/mo{isFull ? ' [FULL]' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Bed No. (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="e.g. Bed 1"
                    disabled={!form.hostelRoomId}
                    value={form.hostelBedNo}
                    onChange={(e) => setForm({ ...form, hostelBedNo: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Monthly Hostel Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="Auto from room"
                    disabled={!form.hostelRoomId}
                    value={form.hostelMonthlyFee}
                    onChange={(e) => setForm({ ...form, hostelMonthlyFee: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 font-mono-num"
                  />
                </div>
                {!form.hostelRoomId && (
                  <div className="sm:col-span-3 text-[11px] font-medium text-amber-800">
                    Student will be saved in the <strong>Hostel</strong> list. You can allocate a specific room anytime from Edit Student or the Hostel module.
                  </div>
                )}
              </div>
            )}

            {editingId &&
              form.studentType === 'School' &&
              activeAllocationByStudentId.has(editingId) && (
                <div className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Switching to <strong>School</strong> will vacate Room{' '}
                  <strong>{activeAllocationByStudentId.get(editingId)?.roomNo}</strong> (all past hostel fee &amp; payment history will remain safe).
                </div>
              )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Update Student' : 'Save Student'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-stone-200/90 rounded-2xl sm:rounded-[24px] overflow-hidden shadow-2xs">
        {filtered.length === 0 ? (
          <div className="py-10 sm:py-14 px-4 sm:px-6 text-center space-y-1.5">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-[#eef1f6] text-[#0b245b] flex items-center justify-center mx-auto">
              <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#0f1b33]">No students found</div>
            <p className="hidden sm:block text-xs text-stone-500">
              Add a student, clear filters, or import an Excel, PDF, or Image sheet.
            </p>
          </div>
        ) : (
          <>
          {/* Mobile Compact Student Cards (zero horizontal overflow) */}
          <div className="sm:hidden divide-y divide-stone-100">
            {filtered.map((s) => {
              const isChecked = selectedIds.has(s.id);
              const dupInfo = duplicateMap.get(s.id);
              const isDup = Boolean(dupInfo);
              const isHostelStu = activeHostelIds.has(s.id);
              const roomNo = hostelRoomByStudentId.get(s.id);
              return (
                <div
                  key={s.id}
                  className={`px-2.5 py-2 flex items-center gap-2 ${
                    isDup ? 'bg-red-50' : isChecked ? 'bg-[#fff8e6]' : 'bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSelectOne(s.id)}
                    aria-label={`Select ${s.name}`}
                    className="w-3.5 h-3.5 accent-[#0b245b] rounded shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => setViewingStudent(s)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0 text-[10px] font-black">
                      {s.photoDataUrl ? (
                        <img
                          src={s.photoDataUrl}
                          alt={s.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        s.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((p) => p[0]?.toUpperCase() || '')
                          .join('') || 'ST'
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-extrabold text-[#0f1b33] truncate">
                          {s.name}
                        </span>
                        <span
                          className={`shrink-0 px-1 py-0.2 rounded text-[9px] font-extrabold leading-tight border ${
                            isHostelStu
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-blue-50 text-[#0b245b] border-blue-200'
                          }`}
                        >
                          {isHostelStu ? (roomNo ? `H·${roomNo}` : 'Hostel') : 'School'}
                        </span>
                        {dupInfo && (
                          <span className="shrink-0 px-1 rounded bg-red-600 text-white text-[9px] font-black">
                            Dup
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-stone-500 truncate tabular-nums">
                        #{s.rollNo} · {s.className}-{s.section}
                        {s.phone ? ` · ${s.phone}` : s.fatherName ? ` · ${s.fatherName}` : ''}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewingStudent(s)}
                      title="View"
                      className="w-7 h-7 rounded-lg text-stone-600 hover:bg-[#0b245b]/10 hover:text-[#0b245b] flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      title="Edit"
                      className="w-7 h-7 rounded-lg text-stone-600 hover:bg-[#0b245b]/10 hover:text-[#0b245b] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ type: 'single', student: s })}
                      title="Delete"
                      className="w-7 h-7 rounded-lg text-red-500 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#0f1b33] text-white text-xs font-bold">
                  <th className="py-3.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Select all students"
                      className="w-4 h-4 accent-[#e5a91f] rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-2.5 w-12 text-center">SN</th>
                  <th className="py-3.5 px-3">Roll</th>
                  <th className="py-3.5 px-3">Student Name</th>
                  <th className="py-3.5 px-3">Class / Sec</th>
                  <th className="py-3.5 px-3">Admission No.</th>
                  <th className="py-3.5 px-3">Father&apos;s Name</th>
                  <th className="py-3.5 px-3">Phone</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((s, idx) => {
                  const isChecked = selectedIds.has(s.id);
                  const dupInfo = duplicateMap.get(s.id);
                  const isDup = Boolean(dupInfo);
                  return (
                    <tr
                      key={s.id}
                      className={
                        isDup
                          ? 'bg-red-50 hover:bg-red-100/80 transition-colors'
                          : `hover:bg-blue-50/45 transition-colors ${isChecked ? 'bg-[#fff8e6]' : ''}`
                      }
                    >
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOne(s.id)}
                          aria-label={`Select ${s.name}`}
                          className="w-4 h-4 accent-[#0b245b] rounded cursor-pointer"
                        />
                      </td>
                      <td
                        className={`py-3 px-2.5 text-center text-xs font-bold tabular-nums ${
                          isDup ? 'text-red-700' : 'text-stone-400'
                        }`}
                      >
                        {idx + 1}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono-num text-xs font-extrabold tabular-nums ${
                          isDup ? 'text-red-700' : 'text-[#0b245b]'
                        }`}
                      >
                        {s.rollNo}
                      </td>
                      <td
                        className={`py-3 px-3 font-bold ${
                          isDup ? 'text-red-900' : 'text-[#0f1b33]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingStudent(s)}
                            title="Open Student Profile"
                            className="flex items-center gap-2.5 text-left group cursor-pointer"
                          >
                            <span className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0 text-[11px] font-black">
                              {s.photoDataUrl ? (
                                <img
                                  src={s.photoDataUrl}
                                  alt={s.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                s.name
                                  .trim()
                                  .split(/\s+/)
                                  .slice(0, 2)
                                  .map((p) => p[0]?.toUpperCase() || '')
                                  .join('') || 'ST'
                              )}
                            </span>
                            <span className="group-hover:text-[#0b245b] group-hover:underline">
                              {s.name}
                            </span>
                          </button>
                          {(() => {
                            const isHostelStu = activeHostelIds.has(s.id);
                            const roomNo = hostelRoomByStudentId.get(s.id);
                            return (
                              <span
                                title={
                                  isHostelStu
                                    ? roomNo
                                      ? `Hostel Student · Room ${roomNo}`
                                      : 'Hostel Student (Room pending allocation)'
                                    : 'School Student'
                                }
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold leading-none border ${
                                  isHostelStu
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-blue-50 text-[#0b245b] border-blue-200'
                                }`}
                              >
                                {isHostelStu ? (roomNo ? `Hostel · ${roomNo}` : 'Hostel') : 'School'}
                              </span>
                            );
                          })()}
                          {dupInfo && (
                            <span
                              title={`${dupInfo.reason} (${dupInfo.count} times)`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-extrabold leading-none"
                            >
                              Duplicate ×{dupInfo.count}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`py-3 px-3 text-xs font-semibold ${isDup ? 'text-red-800' : 'text-stone-700'}`}>
                        {s.className} · {s.section}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono-num text-xs ${
                          isDup ? 'text-red-800 font-semibold' : 'text-stone-500'
                        }`}
                      >
                        {s.admissionNo || '—'}
                      </td>
                      <td className={`py-3 px-3 text-xs sm:text-sm ${isDup ? 'text-red-800' : 'text-stone-700'}`}>
                        {s.fatherName || '—'}
                      </td>
                      <td className={`py-3 px-3 font-mono-num text-xs ${isDup ? 'text-red-800' : 'text-stone-600'}`}>
                        {s.phone || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-xs font-bold ${
                            s.status === 'Active' ? 'text-emerald-700' : 'text-stone-400'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingStudent(s)}
                            title="View Student Details"
                            className="p-1.5 rounded-lg text-stone-600 hover:text-[#0b245b] hover:bg-[#0b245b]/10 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="p-1.5 rounded-lg text-stone-600 hover:text-[#0b245b] hover:bg-[#0b245b]/10 cursor-pointer"
                            title="Edit Student"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'single', student: s })}
                            className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            title="Delete Student"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {onOpenFeeLedger && (
                            <button
                              type="button"
                              onClick={() => onOpenFeeLedger(s)}
                              title="Open Student Fee Ledger"
                              className="inline-flex items-center gap-1 px-2.5 py-1 ml-1 text-xs font-bold rounded-full cursor-pointer bg-[#0b245b] text-white hover:bg-[#081b45] whitespace-nowrap"
                            >
                              <IndianRupee className="w-3 h-3 text-[#e5a91f]" />
                              Fee Ledger
                            </button>
                          )}
                          {onOpenCombinedFeeBill && (
                            <button
                              type="button"
                              onClick={() => onOpenCombinedFeeBill(s)}
                              title="Open Combined Single Bill & Pura Hisab"
                              className="inline-flex items-center gap-1 px-2.5 py-1 ml-1 text-xs font-bold rounded-full cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                            >
                              <Receipt className="w-3 h-3" />
                              Bill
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

      {/* View Student Profile Modal */}
      {viewingStudent && (
        <StudentProfileModal
          student={viewingStudent}
          results={results}
          attendance={attendance}
          settings={settings}
          hostel={hostel}
          studentFees={studentFees}
          hideResultActions={hideResultActions}
          onClose={() => setViewingStudent(null)}
          onEdit={(target) => openEdit(target)}
          onDelete={(target) => {
            setViewingStudent(null);
            setConfirmAction({ type: 'single', student: target });
          }}
          onExportExcel={(target) => handleExportExcel('single', target)}
          onMakeResult={(target) => {
            setViewingStudent(null);
            onMakeResultForStudent(target);
          }}
          onViewResult={(target, studentResults, idx) => {
            setViewingStudent(null);
            setViewingResultState({
              student: target,
              studentResults,
              activeIndex: idx,
            });
          }}
          onOpenFeeLedger={onOpenFeeLedger}
          onOpenCombinedFeeBill={onOpenCombinedFeeBill}
          onOpenHostel={onOpenHostel}
          onPhotoUpdated={(_studentId, _photoDataUrl) => {
            void onRefreshData();
          }}
        />
      )}

      {/* Direct Student Result Viewer Modal (inside Students section) */}
      {viewingResultState && (() => {
        const activeRes =
          viewingResultState.studentResults[viewingResultState.activeIndex] ||
          viewingResultState.studentResults[0];
        if (!activeRes) return null;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
            onClick={() => setViewingResultState(null)}
          >
            <div
              className="bg-white rounded-2xl max-w-4xl w-full max-h-[94vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="no-print px-4 sm:px-5 py-3.5 bg-[#0b245b] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold truncate">
                    {viewingResultState.student.name} — Result Card
                  </h3>
                  <p className="text-[11px] text-blue-100 truncate">
                    {activeRes.className} ({activeRes.section}) · Roll {activeRes.rollNo} ·{' '}
                    {activeRes.examName} ({activeRes.session})
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={exportingStudentPdf}
                    onClick={async () => {
                      setExportingStudentPdf(true);
                      try {
                        await downloadSingleReportCardPdf(activeRes, settings);
                      } finally {
                        setExportingStudentPdf(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e5a91f] hover:bg-[#e5ad12] text-[#0f1b33] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {exportingStudentPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    A4 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = activeRes;
                      setViewingResultState(null);
                      onEditResult(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetStu = viewingResultState.student;
                      setViewingResultState(null);
                      onMakeResultForStudent(targetStu);
                    }}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0b245b] hover:bg-blue-50 text-xs font-bold cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    New Exam
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingResultState(null)}
                    className="p-1.5 rounded-lg text-white/80 hover:bg-white/15 cursor-pointer"
                    aria-label="Close result viewer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {viewingResultState.studentResults.length > 1 && (
                <div className="no-print px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
                  {viewingResultState.studentResults.map((res, idx) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() =>
                        setViewingResultState((prev) =>
                          prev ? { ...prev, activeIndex: idx } : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer border ${
                        viewingResultState.activeIndex === idx
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {res.examName} ({res.percentage.toFixed(1)}%)
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-auto p-3 sm:p-5 bg-slate-100 flex justify-center">
                <div className="w-full max-w-[780px] overflow-x-auto">
                  <ReportCardPreview draft={activeRes} settings={settings} />
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmation Modal for Single / Selected / All Delete */}
      {confirmAction && (
        <ConfirmDeleteModal
          title={
            confirmAction.type === 'single'
              ? `Delete ${confirmAction.student.name}?`
              : confirmAction.type === 'selected'
                ? `Delete ${confirmAction.ids.length} Selected Student(s)?`
                : 'Delete All Students?'
          }
          message={
            confirmAction.type === 'single'
              ? `Are you sure you want to permanently remove ${confirmAction.student.name} (${confirmAction.student.className}, Roll ${confirmAction.student.rollNo})?`
              : confirmAction.type === 'selected'
                ? `Are you sure you want to permanently delete ${confirmAction.ids.length} selected student record(s)? This cannot be undone.`
                : `Are you sure you want to permanently delete ${confirmAction.scopeLabel}? This action cannot be undone.`
          }
          confirmLabel={
            confirmAction.type === 'single'
              ? 'Delete Student'
              : confirmAction.type === 'selected'
                ? `Delete Selected (${confirmAction.ids.length})`
                : `Delete All (${confirmAction.count})`
          }
          busy={deleting}
          onCancel={() => setConfirmAction(null)}
          onConfirm={handleExecuteDelete}
        />
      )}

      {showImportModal && (
        <StudentImportModal
          authUser={authUser}
          classes={classes}
          onClose={() => setShowImportModal(false)}
          onImported={onRefreshData}
        />
      )}
        </>
      )}
    </div>
  );
};

// ================= TEACHERS VIEW =================

interface TeachersViewProps {
  authUser: AuthUser;
  teachers: TeacherRecord[];
  staffAccounts?: StaffAccountRecord[];
  classAdmins?: ClassAdminAccount[];
  teacherAttendance: TeacherAttendanceRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onSaveTeacher: (
    id: string | null,
    data: Omit<TeacherRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteTeacher: (id: string, name: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onOpenStaffModule?: () => void;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  authUser,
  teachers,
  staffAccounts = [],
  classAdmins = [],
  teacherAttendance,
  classes,
  settings,
  onSaveTeacher,
  onDeleteTeacher,
  onRefreshData,
  onOpenStaffModule,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [subTab, setSubTab] = useState<
    'directory' | 'officers' | 'face-attendance' | 'officer-attendance'
  >('directory');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingTeacher, setViewingTeacher] = useState<TeacherRecord | null>(null);
  const [viewingOfficer, setViewingOfficer] = useState<OfficerProfileRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeacherRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoDriveNotice, setPhotoDriveNotice] = useState<string | null>(null);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'ALL' | 'Active' | 'On Leave' | 'Inactive'>('ALL');
  const [form, setForm] = useState({
    name: '',
    designation: 'Assistant Teacher',
    specialization: '',
    assignedClass: '',
    phone: '',
    email: '',
    qualification: '',
    photoDataUrl: '',
    teacherShiftStart: '08:30',
    teacherShiftEnd: '15:00',
    biometricEnrollId: '',
    status: 'Active' as 'Active' | 'On Leave' | 'Inactive',
  });

  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const officerEntries = useMemo<OfficerDirectoryEntry[]>(
    () =>
      buildOfficerDirectoryEntries({
        staffAccounts,
        classAdmins,
        currentUser: authUser,
      }),
    [staffAccounts, classAdmins, authUser]
  );

  const officerPeople = useMemo<TeacherRecord[]>(
    () => officerEntries.map(officerEntryToAttendancePerson),
    [officerEntries]
  );

  const teacherOnlyAttendance = useMemo(
    () => teacherAttendance.filter((r) => !isOfficerId(r.teacherId)),
    [teacherAttendance]
  );

  const officerOnlyAttendance = useMemo(
    () => teacherAttendance.filter((r) => isOfficerId(r.teacherId)),
    [teacherAttendance]
  );

  const filteredOfficers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return officerEntries.filter((o) => {
      if (teacherStatusFilter === 'On Leave') return false;
      if (teacherStatusFilter === 'Active' && o.status !== 'Active') return false;
      if (teacherStatusFilter === 'Inactive' && o.status !== 'Inactive') return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.designation.toLowerCase().includes(q) ||
        o.department.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.employeeId.toLowerCase().includes(q) ||
        o.username.toLowerCase().includes(q) ||
        'officer'.includes(q)
      );
    });
  }, [officerEntries, teacherSearch, teacherStatusFilter]);

  const toOfficerModalRecord = (entry: OfficerDirectoryEntry): OfficerProfileRecord => {
    const staff = entry.source === 'staff' ? staffAccounts.find((s) => s.id === entry.rawId) : undefined;
    return {
      id: entry.id,
      source: entry.source,
      staffId: entry.source === 'staff' ? entry.rawId : undefined,
      fullName: entry.name,
      designation: entry.designation,
      roleCategory: entry.roleCategory,
      department: entry.department,
      employeeId: entry.employeeId || undefined,
      username: entry.username || undefined,
      fatherName: staff?.fatherName,
      mobile: entry.phone || undefined,
      email: entry.email || undefined,
      assignedClass: entry.assignedClass || undefined,
      assignedClasses: staff?.assignedClasses,
      joiningDate: entry.joiningDate || undefined,
      lastLoginAt: staff?.lastLoginAt,
      active: entry.status === 'Active',
      photoDataUrl: entry.photoDataUrl || undefined,
      isSuperOfficer: entry.isSuperOfficer,
      permissions: staff?.customPermissions,
      rank: entry.rank,
    };
  };

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teachers.filter((t) => {
      if (teacherStatusFilter !== 'ALL' && t.status !== teacherStatusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q) ||
        t.assignedClass.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        t.specialization.toLowerCase().includes(q) ||
        (t.biometricEnrollId || '').toLowerCase().includes(q)
      );
    });
  }, [teachers, teacherSearch, teacherStatusFilter]);

  const openEditTeacher = (t: TeacherRecord) => {
    setViewingTeacher(null);
    setEditingId(t.id);
    setPhotoError(null);
    setPhotoDriveNotice(null);
    setForm({
      name: t.name,
      designation: t.designation,
      specialization: t.specialization,
      assignedClass: t.assignedClass,
      phone: t.phone,
      email: t.email,
      qualification: t.qualification,
      photoDataUrl: t.photoDataUrl || '',
      teacherShiftStart: t.teacherShiftStart || '08:30',
      teacherShiftEnd: t.teacherShiftEnd || '15:00',
      biometricEnrollId: t.biometricEnrollId || '',
      status: t.status,
    });
    setShowForm(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoDriveNotice(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    try {
      const dataUrl = await resizePhotoToDataUrl(file, 480);
      setForm((prev) => ({ ...prev, photoDataUrl: dataUrl }));
      const teacherLabel = form.name.trim() || 'Faculty';
      const driveRes = await tryAutoSaveImageToDrive(
        { dataUrl },
        `Teacher_${teacherLabel}`,
        `Official reference photo for ${teacherLabel}`
      );
      if (driveRes.uploaded) {
        setPhotoDriveNotice('Photo saved to your Google Drive folder.');
      } else if (driveRes.error) {
        setPhotoDriveNotice(`Photo added to form. Google Drive backup failed: ${driveRes.error}`);
      }
    } catch {
      setPhotoError('Could not process photo. Please choose another image.');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !form.name.trim()) return;
    setSaving(true);
    try {
      await onSaveTeacher(editingId, form);
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteTeacher(deleteTarget.id, deleteTarget.name);
      if (viewingTeacher?.id === deleteTarget.id) setViewingTeacher(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Teachers &amp; Officers</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            <span className="sm:hidden">
              {subTab === 'directory'
                ? 'Teachers & Officers list'
                : subTab === 'officers'
                  ? 'Officers directory'
                  : subTab === 'officer-attendance'
                    ? 'Officer attendance'
                    : 'Teacher attendance'}
            </span>
            <span className="hidden sm:inline">
              Faculty &amp; Officers directory, Super Admin photo registry, and daily attendance
            </span>
          </p>
        </div>

        {/* Mobile Compact Actions */}
        <div className="flex sm:hidden items-center gap-2 shrink-0">
          {isSuperAdmin && subTab === 'directory' && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setPhotoError(null);
                setForm({
                  name: '',
                  designation: 'Assistant Teacher',
                  specialization: '',
                  assignedClass: '',
                  phone: '',
                  email: '',
                  qualification: '',
                  photoDataUrl: '',
                  teacherShiftStart: '08:30',
                  teacherShiftEnd: '15:00',
                  biometricEnrollId: '',
                  status: 'Active',
                });
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#0b245b] text-white text-xs font-bold hover:bg-[#081b45] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          )}
          <MobileActionMenu
            label="Teacher options"
            items={[
              {
                id: 'faculty-dir',
                label: 'Teachers & Officers',
                icon: <Users className="w-4 h-4 text-[#0b245b]" />,
                active: subTab === 'directory',
                onClick: () => setSubTab('directory'),
              },
              {
                id: 'officers-only',
                label: `Officers (${officerEntries.length})`,
                icon: <Building2 className="w-4 h-4 text-[#e5a91f]" />,
                active: subTab === 'officers',
                onClick: () => setSubTab('officers'),
              },
              {
                id: 'teacher-att',
                label: 'Teacher Attendance',
                icon: <ScanFace className="w-4 h-4 text-[#0b245b]" />,
                active: subTab === 'face-attendance',
                onClick: () => setSubTab('face-attendance'),
              },
              {
                id: 'officer-att',
                label: 'Officer Attendance',
                icon: <ShieldCheck className="w-4 h-4 text-[#e5a91f]" />,
                active: subTab === 'officer-attendance',
                onClick: () => setSubTab('officer-attendance'),
              },
            ]}
          />
        </div>

        {/* Desktop Full Actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap bg-white border border-slate-200 rounded-lg p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'directory'
                  ? 'bg-[#0b245b] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({teachers.length + officerEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('officers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'officers'
                  ? 'bg-[#0b245b] text-white'
                  : 'text-slate-700 hover:bg-amber-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-[#e5a91f]" />
              Officers ({officerEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('face-attendance')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'face-attendance'
                  ? 'bg-[#0b245b] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ScanFace className="w-3.5 h-3.5" />
              Teacher Attendance
            </button>
            <button
              type="button"
              onClick={() => setSubTab('officer-attendance')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'officer-attendance'
                  ? 'bg-[#0b245b] text-white'
                  : 'text-slate-700 hover:bg-amber-50'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#e5a91f]" />
              Officer Attendance
            </button>
          </div>

          {isSuperAdmin && subTab === 'directory' && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setPhotoError(null);
                setForm({
                  name: '',
                  designation: 'Assistant Teacher',
                  specialization: '',
                  assignedClass: '',
                  phone: '',
                  email: '',
                  qualification: '',
                  photoDataUrl: '',
                  teacherShiftStart: '08:30',
                  teacherShiftEnd: '15:00',
                  biometricEnrollId: '',
                  status: 'Active',
                });
                setShowForm(true);
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#081b45] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Teacher
            </button>
          )}
        </div>
      </div>

      {subTab === 'face-attendance' ? (
        <TeacherFaceAttendance
          authUser={authUser}
          teachers={teachers}
          teacherAttendance={teacherOnlyAttendance}
          settings={settings}
          onUpdated={onRefreshData}
          mode="teacher"
        />
      ) : subTab === 'officer-attendance' ? (
        <TeacherFaceAttendance
          authUser={authUser}
          teachers={officerPeople}
          teacherAttendance={officerOnlyAttendance}
          settings={settings}
          onUpdated={onRefreshData}
          mode="officer"
        />
      ) : (
        <>
          {!isSuperAdmin && (
            <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0b245b] shrink-0" />
              Only the Super Admin can upload or change teacher photos and faculty details.
            </div>
          )}

          {isSuperAdmin && showForm && (
            <form
              onSubmit={handleSubmit}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? 'Edit Teacher & Reference Photo' : 'Add Teacher with Reference Photo'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Official Reference Photo Upload (Super Admin Only) */}
              <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-slate-200 border border-slate-300 flex items-center justify-center shrink-0">
                  {form.photoDataUrl ? (
                    <img
                      src={form.photoDataUrl}
                      alt="Teacher reference"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-900">
                    Official Reference Photo (Used for Face Attendance Verification)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Upload a clear front-facing photo. Teachers and Class Admins cannot modify this
                    photo.
                  </p>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      {form.photoDataUrl ? 'Change Photo' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    {form.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, photoDataUrl: '' })}
                        className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {photoError && <div className="text-xs text-red-600 font-semibold">{photoError}</div>}
                  {photoDriveNotice && (
                    <div className="text-xs text-emerald-700 font-semibold">{photoDriveNotice}</div>
                  )}
                  <div className="pt-1">
                    <GoogleDriveConnectCard variant="compact" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    type="text"
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Designation *
                  </label>
                  <input
                    required
                    type="text"
                    maxLength={80}
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Qualification
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="e.g. M.Sc, B.Ed"
                    value={form.qualification}
                    onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Assigned Class (Class Teacher)
                  </label>
                  <select
                    value={form.assignedClass}
                    onChange={(e) => setForm({ ...form, assignedClass: e.target.value })}
                    className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">None / Multiple</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Specialization
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="e.g. Mathematics & Science"
                    value={form.specialization}
                    onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
                  <input
                    type="text"
                    maxLength={25}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    maxLength={150}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as 'Active' | 'On Leave' | 'Inactive',
                      })
                    }
                    className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Shift Start (In Time)
                  </label>
                  <input
                    type="time"
                    value={form.teacherShiftStart}
                    onChange={(e) => setForm({ ...form, teacherShiftStart: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Shift End (Out Time)
                  </label>
                  <input
                    type="time"
                    value={form.teacherShiftEnd}
                    onChange={(e) => setForm({ ...form, teacherShiftEnd: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Biometric Enroll ID (ZKTeco)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="e.g. 101"
                    value={form.biometricEnrollId}
                    onChange={(e) => setForm({ ...form, biometricEnrollId: e.target.value })}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0b245b] text-white cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Teacher'}
                </button>
              </div>
            </form>
          )}

          {/* Search & Status Filter */}
          {(teachers.length > 0 || officerEntries.length > 0) && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1 sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  placeholder={
                    subTab === 'officers'
                      ? 'Search officer name, Principal, Director, Admin, phone...'
                      : 'Search teacher / officer name, class, phone, enroll ID...'
                  }
                  className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-white border border-slate-200 rounded-full focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <select
                value={teacherStatusFilter}
                onChange={(e) =>
                  setTeacherStatusFilter(e.target.value as 'ALL' | 'Active' | 'On Leave' | 'Inactive')
                }
                aria-label="Filter teachers and officers by status"
                className="h-9 px-3 text-xs sm:text-sm bg-white border border-slate-200 rounded-full font-semibold text-slate-700"
              >
                <option value="ALL">
                  All Status ({subTab === 'officers' ? officerEntries.length : teachers.length + officerEntries.length})
                </option>
                <option value="Active">Active</option>
                {subTab === 'directory' && <option value="On Leave">On Leave</option>}
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          )}

          {subTab === 'directory' && (
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            {filteredTeachers.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {teachers.length === 0
                  ? `No teachers registered yet.${isSuperAdmin ? ' Click "Add Teacher" to register faculty with their photo.' : ''}`
                  : 'No teachers match your search filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-3 px-4">Teacher</th>
                      <th className="py-3 px-4">Designation</th>
                      <th className="py-3 px-4">Assigned Class</th>
                      <th className="py-3 px-4">Face Photo</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeachers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setViewingTeacher(t)}
                            title="Open Teacher Profile"
                            className="flex items-center gap-3 text-left group cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                              {t.photoDataUrl ? (
                                <img
                                  src={t.photoDataUrl}
                                  alt={t.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <User className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 group-hover:text-[#0b245b] group-hover:underline">
                                {t.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                {[t.qualification, t.specialization].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{t.designation}</td>
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {t.assignedClass || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          {t.photoDataUrl ? (
                            <span className="text-emerald-700">Registered</span>
                          ) : (
                            <span className="text-amber-600">Not Uploaded</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                          {t.phone || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              t.status === 'Active'
                                ? 'text-emerald-700'
                                : t.status === 'On Leave'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingTeacher(t)}
                              title="View Teacher Details"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {isSuperAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditTeacher(t)}
                                  title="Edit Teacher"
                                  className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(t)}
                                  title="Delete Teacher"
                                  className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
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
          )}

          {/* Officers Section (shown inside both All/Directory & dedicated Officers tab) */}
          <div className="bg-white border border-amber-200/90 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 bg-gradient-to-r from-amber-50 to-white border-b border-amber-200/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0b245b] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#e5a91f]" />
                  Officers ({filteredOfficers.length})
                </h3>
                <p className="text-[11px] text-slate-600">
                  Principal, Vice Principal, Director, Super Admin, School Admin, Hostel Admin aur sabhi office role members — <strong>Officer</strong> ke roop me listed.
                </p>
              </div>
              {isSuperAdmin && onOpenStaffModule && (
                <button
                  type="button"
                  onClick={onOpenStaffModule}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Manage in Staff &amp; Roles
                </button>
              )}
            </div>

            {filteredOfficers.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                {officerEntries.length === 0
                  ? 'Abhi koi officer account nahi mila. Staff & Roles section me Principal, Vice Principal, Director ya Admin add karein.'
                  : 'No officers match your search filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-3 px-4">Officer</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Role / Designation</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Face Photo</th>
                      <th className="py-3 px-4">Phone</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOfficers.map((o) => (
                      <tr key={o.id} className="hover:bg-amber-50/40">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setViewingOfficer(toOfficerModalRecord(o))}
                            title="Open Officer Profile"
                            className="flex items-center gap-3 text-left group cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                              {o.photoDataUrl ? (
                                <img
                                  src={o.photoDataUrl}
                                  alt={o.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Building2 className="w-5 h-5 text-[#0b245b]/60" />
                              )}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 group-hover:text-[#0b245b] group-hover:underline">
                                {o.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                {[o.employeeId ? `ID: ${o.employeeId}` : '', o.username ? `@${o.username}` : '']
                                  .filter(Boolean)
                                  .join(' · ') || 'Office Administration'}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-[#0b245b] text-[11px] font-black uppercase tracking-wide">
                            <ShieldCheck className="w-3 h-3 text-[#b47b00]" />
                            Officer
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-800 font-semibold">{o.designation}</td>
                        <td className="py-3 px-4 text-slate-600 text-xs">{o.department}</td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          {o.photoDataUrl ? (
                            <span className="text-emerald-700">Registered</span>
                          ) : (
                            <span className="text-amber-600">Not Uploaded</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                          {o.phone || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              o.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {o.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setViewingOfficer(toOfficerModalRecord(o))}
                            title="View Officer Profile"
                            className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-amber-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Teacher Profile View Modal */}
      {viewingTeacher && (
        <TeacherProfileModal
          teacher={viewingTeacher}
          teacherAttendance={teacherAttendance}
          settings={settings}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setViewingTeacher(null)}
          onEdit={(target) => openEditTeacher(target)}
          onDelete={(target) => {
            setViewingTeacher(null);
            setDeleteTarget(target);
          }}
          onQuickSavePhoto={
            isSuperAdmin
              ? async (target, photoDataUrl) => {
                  await onSaveTeacher(target.id, {
                    name: target.name,
                    designation: target.designation,
                    specialization: target.specialization,
                    assignedClass: target.assignedClass,
                    phone: target.phone,
                    email: target.email,
                    qualification: target.qualification,
                    photoDataUrl,
                    teacherShiftStart: target.teacherShiftStart || '08:30',
                    teacherShiftEnd: target.teacherShiftEnd || '15:00',
                    biometricEnrollId: target.biometricEnrollId || '',
                    status: target.status,
                  });
                }
              : undefined
          }
        />
      )}

      {/* Officer Profile View Modal */}
      {viewingOfficer && (
        <OfficerProfileModal
          officer={viewingOfficer}
          settings={settings}
          canEdit={isSuperAdmin && viewingOfficer.source === 'staff'}
          onClose={() => setViewingOfficer(null)}
          onOpenStaffModule={onOpenStaffModule}
          onQuickSavePhoto={
            isSuperAdmin && viewingOfficer.source === 'staff' && viewingOfficer.staffId
              ? async (target, photoDataUrl) => {
                  if (!target.staffId) return;
                  await updateStaffAccountApi(target.staffId, { photoDataUrl });
                  await onRefreshData();
                  setViewingOfficer((prev) =>
                    prev && prev.id === target.id ? { ...prev, photoDataUrl } : prev
                  );
                }
              : undefined
          }
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title={`Delete Teacher "${deleteTarget.name}"?`}
          message={`Are you sure you want to permanently remove ${deleteTarget.name} from the faculty directory?`}
          confirmLabel="Delete Teacher"
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
};

// ================= CLASSES VIEW =================

interface ClassesViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  classAdmins: ClassAdminAccount[];
  results: ResultCardRecord[];
  onSaveClass: (
    id: string | null,
    data: Omit<SchoolClass, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteClass: (id: string, name: string) => Promise<void>;
  onMakeResultForStudent: (student: StudentRecord) => void;
}

export const ClassesView: React.FC<ClassesViewProps> = ({
  authUser,
  classes,
  students,
  teachers,
  classAdmins,
  results,
  onSaveClass,
  onDeleteClass,
  onMakeResultForStudent,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingClass, setViewingClass] = useState<SchoolClass | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [modalSection, setModalSection] = useState('ALL');
  const [viewingClassStudent, setViewingClassStudent] = useState<StudentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    order: 1,
    sectionsText: 'A, B',
    classTeacher: '',
  });

  // Resolve class teacher info from Class record, Teachers directory, or Class Admins
  const resolveClassTeacherInfo = (cls: SchoolClass) => {
    const matchedTeacher =
      teachers.find((t) => t.assignedClass.toLowerCase() === cls.name.toLowerCase()) ??
      (cls.classTeacher
        ? teachers.find((t) => t.name.toLowerCase() === cls.classTeacher.trim().toLowerCase())
        : undefined);
    const matchedAdmin = classAdmins.find(
      (a) => a.active && a.assignedClass.toLowerCase() === cls.name.toLowerCase()
    );
    const teacherName =
      cls.classTeacher?.trim() ||
      matchedTeacher?.name ||
      matchedAdmin?.classTeacherName ||
      '';
    return {
      teacherName,
      matchedTeacher,
      matchedAdmin,
    };
  };

  const openEditClass = (cls: SchoolClass) => {
    setViewingClass(null);
    setEditingId(cls.id);
    setForm({
      name: cls.name,
      order: cls.order,
      sectionsText: cls.sections.join(', '),
      classTeacher: cls.classTeacher,
    });
    setShowForm(true);
  };

  const openViewClass = (cls: SchoolClass) => {
    setModalSearch('');
    setModalSection('ALL');
    setViewingClassStudent(null);
    setViewingClass(cls);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !form.name.trim()) return;
    setSaving(true);
    try {
      const sections = form.sectionsText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await onSaveClass(editingId, {
        name: form.name.trim(),
        order: Number(form.order) || 1,
        sections: sections.length > 0 ? sections : ['A'],
        defaultSubjects: DEFAULT_SUBJECT_NAMES.slice(0, 11),
        classTeacher: form.classTeacher.trim(),
      });
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteClass(deleteTarget.id, deleteTarget.name);
      if (viewingClass?.id === deleteTarget.id) setViewingClass(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const viewingClassStudents = useMemo(() => {
    if (!viewingClass) return [];
    return students
      .filter((s) => {
        if (s.className.toLowerCase() !== viewingClass.name.toLowerCase()) return false;
        if (modalSection !== 'ALL' && s.section.toUpperCase() !== modalSection.toUpperCase()) {
          return false;
        }
        if (modalSearch.trim()) {
          const q = modalSearch.toLowerCase();
          return (
            s.name.toLowerCase().includes(q) ||
            s.rollNo.toLowerCase().includes(q) ||
            s.fatherName.toLowerCase().includes(q) ||
            s.admissionNo.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));
  }, [viewingClass, students, modalSection, modalSearch]);

  const viewingClassAllStudentsCount = useMemo(() => {
    if (!viewingClass) return 0;
    return students.filter((s) => s.className.toLowerCase() === viewingClass.name.toLowerCase())
      .length;
  }, [viewingClass, students]);

  return (
    <div className="space-y-5">
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Classes</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Academic classes, assigned class teachers, and enrolled student rosters
          </p>
        </div>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm({
                name: '',
                order: classes.length + 1,
                sectionsText: 'A, B',
                classTeacher: '',
              });
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-xl sm:rounded-lg bg-[#0b245b] text-white text-xs sm:text-sm font-semibold hover:bg-[#081b45] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Add Class</span>
            <span className="sm:hidden">Add</span>
          </button>
        )}
      </div>

      {isSuperAdmin && showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? 'Edit Class & Class Teacher' : 'Add New Class'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Class Name *
              </label>
              <input
                required
                type="text"
                maxLength={50}
                placeholder="e.g. CLASS 1"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Display Order
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.order}
                onChange={(e) => setForm({ ...form, order: Number(e.target.value) || 0 })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Sections (comma-separated)
              </label>
              <input
                type="text"
                value={form.sectionsText}
                onChange={(e) => setForm({ ...form, sectionsText: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Class Teacher
              </label>
              <input
                type="text"
                list="registered-teachers-list"
                maxLength={100}
                placeholder="Type or select teacher"
                value={form.classTeacher}
                onChange={(e) => setForm({ ...form, classTeacher: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
              <datalist id="registered-teachers-list">
                {teachers.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0b245b] text-white cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Class'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {classes.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No custom classes saved yet. Standard classes (NURSERY to CLASS 10) are ready for use.
          </div>
        ) : (
          classes.map((cls) => {
            const stuCount = students.filter(
              (s) => s.className.toLowerCase() === cls.name.toLowerCase()
            ).length;
            const resCount = results.filter(
              (r) => r.className.toLowerCase() === cls.name.toLowerCase()
            ).length;
            const { teacherName, matchedAdmin } = resolveClassTeacherInfo(cls);

            return (
              <div
                key={cls.id}
                className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-slate-900">{cls.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sections: {cls.sections.join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openViewClass(cls)}
                        title="View Class Students & Teacher"
                        className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditClass(cls)}
                            title="Edit Class"
                            className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(cls)}
                            title="Delete Class"
                            className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Class Teacher Badge */}
                  <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center gap-2 text-xs">
                    <UserCheck className="w-4 h-4 text-[#0b245b] shrink-0" />
                    <div className="min-w-0">
                      <span className="text-slate-500 font-medium">Class Teacher: </span>
                      {teacherName ? (
                        <span className="font-bold text-slate-900">{teacherName}</span>
                      ) : (
                        <span className="text-slate-400 italic">Not assigned</span>
                      )}
                      {matchedAdmin && (
                        <span className="text-[11px] text-slate-500 ml-1.5">
                          (@{matchedAdmin.username})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 text-slate-600 font-semibold tabular-nums">
                    <span>{stuCount} Students</span>
                    <span className="text-slate-300">·</span>
                    <span>{resCount} Results</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openViewClass(cls)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 text-[#0b245b] font-bold hover:bg-blue-100 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    View Students
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Class Details & Students Roster Modal */}
      {viewingClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold">{viewingClass.name} — Students &amp; Teacher</h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Sections: {viewingClass.sections.join(', ')} · {viewingClassAllStudentsCount}{' '}
                  Enrolled {viewingClassAllStudentsCount === 1 ? 'Student' : 'Students'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => openEditClass(viewingClass)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Class
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingClass(null)}
                  className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Class Teacher Info Banner */}
            {(() => {
              const { teacherName, matchedTeacher, matchedAdmin } =
                resolveClassTeacherInfo(viewingClass);
              return (
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-blue-100 border border-blue-200 flex items-center justify-center shrink-0">
                      {matchedTeacher?.photoDataUrl ? (
                        <img
                          src={matchedTeacher.photoDataUrl}
                          alt={teacherName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <UserCheck className="w-5 h-5 text-[#0b245b]" />
                      )}
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Class Teacher
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {teacherName || 'Not Assigned Yet'}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        {matchedTeacher?.designation && <span>{matchedTeacher.designation}</span>}
                        {matchedTeacher?.phone && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Phone className="w-3 h-3" />
                            {matchedTeacher.phone}
                          </span>
                        )}
                        {matchedAdmin && (
                          <span className="font-semibold text-[#0b245b]">
                            Class Admin: @{matchedAdmin.username}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Search & Section Filter */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={modalSearch}
                        onChange={(e) => setModalSearch(e.target.value)}
                        placeholder="Search student or roll..."
                        className="h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>
                    <select
                      value={modalSection}
                      onChange={(e) => setModalSection(e.target.value)}
                      className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold"
                    >
                      <option value="ALL">All Sections</option>
                      {viewingClass.sections.map((sec) => (
                        <option key={sec} value={sec}>
                          Section {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })()}

            {/* Student Roster List */}
            <div className="flex-1 overflow-y-auto">
              {viewingClassStudents.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500">
                  {viewingClassAllStudentsCount === 0
                    ? `No students are enrolled in ${viewingClass.name} yet.`
                    : 'No students match your search/section filter.'}
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <tr className="text-xs font-bold text-slate-600">
                      <th className="py-2.5 px-4">Roll</th>
                      <th className="py-2.5 px-4">Student Name</th>
                      <th className="py-2.5 px-4">Section</th>
                      <th className="py-2.5 px-4">Father&apos;s Name</th>
                      <th className="py-2.5 px-4">Phone</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingClassStudents.map((stu) => {
                      const hasResult = Boolean(findMatchingStudentResult(stu, results));
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-bold text-[#0b245b] tabular-nums">
                            {stu.rollNo}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{stu.name}</span>
                              {hasResult && (
                                <span title="Result Created" className="text-emerald-600">
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                </span>
                              )}
                            </span>
                            {stu.admissionNo && (
                              <span className="block text-[11px] text-slate-400 font-mono-num">
                                Adm: {stu.admissionNo}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">{stu.section}</td>
                          <td className="py-2.5 px-4 text-slate-700">{stu.fatherName || '—'}</td>
                          <td className="py-2.5 px-4 font-mono-num text-xs text-slate-600">
                            {stu.phone || '—'}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`text-xs font-semibold ${
                                stu.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {stu.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingClassStudent(stu)}
                                title="View Student Info"
                                className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Quick Student Detail Sub-bar inside Class Modal */}
            {viewingClassStudent && (
              <div className="px-5 py-3 bg-blue-50 border-t border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-800">
                  <strong className="text-[#0b245b]">{viewingClassStudent.name}</strong> (Roll{' '}
                  {viewingClassStudent.rollNo}, Sec {viewingClassStudent.section}) · Father:{' '}
                  <strong>{viewingClassStudent.fatherName || '—'}</strong> · Mother:{' '}
                  <strong>{viewingClassStudent.motherName || '—'}</strong> · Phone:{' '}
                  <strong className="font-mono-num">{viewingClassStudent.phone || '—'}</strong> ·
                  Gender: <strong>{viewingClassStudent.gender}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingClassStudent(null)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {viewingClassStudents.length} of {viewingClassAllStudentsCount} students
              </span>
              <button
                type="button"
                onClick={() => setViewingClass(null)}
                className="px-4 py-1.5 rounded-lg bg-[#0b245b] text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title={`Delete Class "${deleteTarget.name}"?`}
          message={`Are you sure you want to delete class ${deleteTarget.name}? Existing student records will remain intact, but the class configuration will be removed.`}
          confirmLabel="Delete Class"
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
};

// ================= ATTENDANCE VIEW (STUDENT + TEACHER ATTENDANCE) =================

interface AttendanceViewProps {
  authUser: AuthUser;
  attendanceRoster: AttendanceRosterStudent[];
  classes: SchoolClass[];
  attendance: AttendanceRecord[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  settings: SchoolSettings;
  onSaveAttendance: (
    data: Omit<AttendanceRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { isEdit?: boolean }
  ) => Promise<void>;
  onDeleteAttendance: (id: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  authUser,
  attendanceRoster,
  classes,
  attendance,
  teachers,
  teacherAttendance,
  settings,
  onSaveAttendance,
  onDeleteAttendance,
  onRefreshData,
}) => {
  const isSuperAdmin =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation);
  const [mode, setMode] = useState<'students' | 'teachers'>('students');
  const [date, setDate] = useState(todayIsoDate());
  const [selectedClass, setSelectedClass] = useState(
    authUser.role === 'class_admin' ? authUser.assignedClass : 'CLASS 1'
  );
  const [section, setSection] = useState('A');
  const [entries, setEntries] = useState<AttendanceEntry[]>([]);
  const [editUnlocked, setEditUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewingSheet, setViewingSheet] = useState<AttendanceRecord | null>(null);
  const [deleteSheetTarget, setDeleteSheetTarget] = useState<AttendanceRecord | null>(null);
  const [deletingSheet, setDeletingSheet] = useState(false);

  // Live IST clock tick (every 30s) so window status never goes stale
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Super Admin inline attendance timing editor state
  const [showTimingEditor, setShowTimingEditor] = useState(false);
  const [draftTimeEnabled, setDraftTimeEnabled] = useState<boolean>(settings.attendanceTimeEnabled);
  const [draftSlots, setDraftSlots] = useState<AttendanceTimeSlot[]>(() =>
    sanitizeAttendanceWindows(settings.attendanceWindows)
  );
  const [savingTimings, setSavingTimings] = useState(false);
  const [timingMsg, setTimingMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDraftTimeEnabled(settings.attendanceTimeEnabled);
    setDraftSlots(sanitizeAttendanceWindows(settings.attendanceWindows));
  }, [settings.attendanceTimeEnabled, settings.attendanceWindows]);

  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);
  const windowStatus = useMemo(
    () =>
      evaluateAttendanceWindows(
        settings.attendanceWindows,
        settings.attendanceTimeEnabled,
        settings.attendanceStartTime,
        settings.attendanceEndTime,
        nowTick
      ),
    [
      settings.attendanceWindows,
      settings.attendanceTimeEnabled,
      settings.attendanceStartTime,
      settings.attendanceEndTime,
      nowTick,
    ]
  );

  const handleUpdateSlot = (idx: number, patch: Partial<AttendanceTimeSlot>) => {
    setDraftSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleAddSlot = () => {
    if (draftSlots.length >= 8) return;
    setDraftSlots((prev) => [
      ...prev,
      {
        id: `slot_${Date.now()}`,
        label: `Session ${prev.length + 1}`,
        startTime: '10:00',
        endTime: '10:30',
        enabled: true,
      },
    ]);
  };

  const handleRemoveSlot = (idx: number) => {
    if (draftSlots.length <= 1) return;
    setDraftSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveTimings = async () => {
    setTimingMsg(null);
    const cleaned = sanitizeAttendanceWindows(draftSlots);
    const activeSlots = cleaned.filter((s) => s.enabled);
    const firstStart = activeSlots[0]?.startTime || cleaned[0]?.startTime || '08:30';
    const lastEnd =
      activeSlots[activeSlots.length - 1]?.endTime ||
      cleaned[cleaned.length - 1]?.endTime ||
      '17:30';
    setSavingTimings(true);
    try {
      await savePortalSettingsApi({
        moduleKey: 'attendance',
        data: {
          attendanceTimeEnabled: draftTimeEnabled,
          attendanceStartTime: firstStart,
          attendanceEndTime: lastEnd,
          attendanceWindows: cleaned,
        },
      });
      await onRefreshData();
      setTimingMsg({
        type: 'ok',
        text: 'Attendance timings updated and synced across school & server (IST).',
      });
    } catch (err) {
      setTimingMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save attendance timings.',
      });
    } finally {
      setSavingTimings(false);
    }
  };

  const existingSheet = useMemo(
    () =>
      attendance.find(
        (a) =>
          a.date === date &&
          a.className.toLowerCase() === selectedClass.toLowerCase() &&
          a.section.toLowerCase() === section.toLowerCase()
      ) ?? null,
    [attendance, date, selectedClass, section]
  );

  const isLocked = Boolean(existingSheet) && !editUnlocked;
  const canModifyNow = windowStatus.open || isSuperAdmin;

  useEffect(() => {
    setSavedNotice(null);
    setErrorMsg(null);
    setEditUnlocked(false);

    const classStudents = attendanceRoster
      .filter(
        (s) =>
          s.className.toLowerCase() === selectedClass.toLowerCase() &&
          s.section.toLowerCase() === section.toLowerCase()
      )
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));

    if (existingSheet) {
      const map = new Map(existingSheet.entries.map((e) => [e.studentId, e.status]));
      const merged: AttendanceEntry[] = classStudents.map((s) => ({
        studentId: s.id,
        studentName: s.name,
        rollNo: s.rollNo,
        status: map.get(s.id) ?? 'Present',
      }));
      setEntries(merged.length > 0 ? merged : existingSheet.entries);
    } else {
      setEntries(
        classStudents.map((s) => ({
          studentId: s.id,
          studentName: s.name,
          rollNo: s.rollNo,
          status: 'Present',
        }))
      );
    }
  }, [attendanceRoster, selectedClass, section, date, existingSheet]);

  const setStatus = (studentId: string, status: 'Present' | 'Absent' | 'Late') => {
    if (isLocked || !canModifyNow) return;
    setEntries((prev) =>
      prev.map((e) => (e.studentId === studentId ? { ...e, status } : e))
    );
  };

  const markAllAs = (status: 'Present' | 'Absent') => {
    if (isLocked || !canModifyNow) return;
    setEntries((prev) => prev.map((e) => ({ ...e, status })));
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(null);
    setErrorMsg(null);
    try {
      const presentCount = entries.filter((e) => e.status === 'Present').length;
      const absentCount = entries.filter((e) => e.status === 'Absent').length;
      const lateCount = entries.filter((e) => e.status === 'Late').length;
      await onSaveAttendance({
        date,
        className: selectedClass,
        section,
        presentCount,
        absentCount,
        lateCount,
        totalCount: entries.length,
        entries,
        isEdit: Boolean(existingSheet) && editUnlocked,
      });
      setEditUnlocked(false);
      setSavedNotice(
        `Attendance saved for ${selectedClass} (Sec ${section}) on ${date}. Sheet is now locked against duplicate submission.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSheet = async () => {
    if (!deleteSheetTarget) return;
    setDeletingSheet(true);
    try {
      await onDeleteAttendance(deleteSheetTarget.id);
      if (viewingSheet?.id === deleteSheetTarget.id) setViewingSheet(null);
      setDeleteSheetTarget(null);
      setSavedNotice(
        `Deleted attendance sheet for ${deleteSheetTarget.className} (Sec ${deleteSheetTarget.section}) on ${deleteSheetTarget.date}.`
      );
    } finally {
      setDeletingSheet(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Attendance</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            <span className="sm:hidden">
              {mode === 'students' ? 'Daily Student Attendance' : 'Teacher Attendance'}
            </span>
            <span className="hidden sm:inline">
              Daily Student Class Attendance &amp; Teacher Attendance (Register + Face Scan)
            </span>
          </p>
        </div>

        {/* Mobile Mode Switcher in 3-Dots */}
        <MobileActionMenu
          label="Attendance mode"
          items={[
            {
              id: 'mode-students',
              label: 'Student Attendance',
              icon: <CalendarCheck className="w-4 h-4 text-[#0b245b]" />,
              active: mode === 'students',
              onClick: () => setMode('students'),
            },
            {
              id: 'mode-teachers',
              label: 'Teacher Attendance',
              icon: <ScanFace className="w-4 h-4 text-[#0b245b]" />,
              active: mode === 'teachers',
              onClick: () => setMode('teachers'),
            },
          ]}
        />

        {/* Desktop Mode Switcher */}
        <div className="hidden sm:inline-flex bg-white border border-slate-200 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setMode('students')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
              mode === 'students'
                ? 'bg-[#0b245b] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Student Attendance
          </button>
          <button
            type="button"
            onClick={() => setMode('teachers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
              mode === 'teachers'
                ? 'bg-[#0b245b] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanFace className="w-3.5 h-3.5" />
            Teacher Attendance
          </button>
        </div>
      </div>

      {mode === 'teachers' ? (
        <TeacherFaceAttendance
          authUser={authUser}
          teachers={teachers}
          teacherAttendance={teacherAttendance}
          settings={settings}
          onUpdated={onRefreshData}
        />
      ) : (
        <>
          {/* Live Attendance Time Window Banner (IST Multi-Slot) */}
          <div
            className={`rounded-xl px-4 py-3.5 border space-y-2.5 ${
              windowStatus.open
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : isSuperAdmin
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-red-50 border-red-200 text-red-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {!settings.attendanceTimeEnabled
                    ? 'Student Attendance Window is OPEN (Always Open)'
                    : windowStatus.open && windowStatus.activeSlot
                      ? `Student Attendance Window is OPEN — ${windowStatus.activeSlot.label} (${formatTime12h(windowStatus.activeSlot.startTime)} – ${formatTime12h(windowStatus.activeSlot.endTime)})`
                      : 'Student Attendance Window is CLOSED'}
                </span>
                {!windowStatus.open && isSuperAdmin && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950 text-[11px] font-bold">
                    Super Admin Override Active
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] sm:text-xs font-bold tabular-nums opacity-85">
                  Now: {windowStatus.currentTime12h}
                </span>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setTimingMsg(null);
                      setShowTimingEditor((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer shadow-2xs"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#0b245b]" />
                    {showTimingEditor ? 'Hide Timings' : 'Change Timings'}
                  </button>
                )}
              </div>
            </div>

            {settings.attendanceTimeEnabled && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                {windowStatus.allSlots.map((slot) => {
                  const isActiveNow = windowStatus.activeSlot?.id === slot.id;
                  return (
                    <span
                      key={slot.id}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border tabular-nums ${
                        !slot.enabled
                          ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                          : isActiveNow
                            ? 'bg-emerald-600 border-emerald-700 text-white shadow-2xs'
                            : 'bg-white/80 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span>{slot.label}:</span>
                      <span>
                        {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Super Admin Inline Attendance Timings Editor */}
          {isSuperAdmin && showTimingEditor && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#0b245b]" />
                    Manage Daily Student Attendance Timings (IST)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure Morning, Afternoon, and Evening attendance windows. Teachers can mark attendance only during enabled slots; Super Admin can update timings anytime.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
                  <input
                    type="checkbox"
                    checked={draftTimeEnabled}
                    onChange={(e) => setDraftTimeEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#0b245b]"
                  />
                  Enforce Time Windows
                </label>
              </div>

              <div className="space-y-2.5">
                {draftSlots.map((slot, idx) => (
                  <div
                    key={slot.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-slate-50/80 border border-slate-200/80 rounded-xl p-3"
                  >
                    <div className="sm:col-span-4 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) => handleUpdateSlot(idx, { enabled: e.target.checked })}
                        title="Enable or disable this slot"
                        className="w-4 h-4 accent-[#0b245b] shrink-0"
                      />
                      <input
                        type="text"
                        value={slot.label}
                        onChange={(e) => handleUpdateSlot(idx, { label: e.target.value })}
                        placeholder="Slot Name (e.g. Morning)"
                        className="w-full h-9 px-2.5 text-xs font-bold bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 w-10">From</span>
                      <input
                        type="time"
                        value={slot.startTime}
                        onChange={(e) => handleUpdateSlot(idx, { startTime: e.target.value })}
                        className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 w-10">To</span>
                      <input
                        type="time"
                        value={slot.endTime}
                        onChange={(e) => handleUpdateSlot(idx, { endTime: e.target.value })}
                        className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                      </span>
                      {draftSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(idx)}
                          title="Remove slot"
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {timingMsg && (
                <div
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                    timingMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {timingMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={draftSlots.length >= 8}
                    onClick={handleAddSlot}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Time Slot
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSlots(DEFAULT_ATTENDANCE_WINDOWS.map((s) => ({ ...s })));
                      setDraftTimeEnabled(true);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Reset Default (Morning / Afternoon / Evening)
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTimingEditor(false)}
                    className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingTimings}
                    onClick={handleSaveTimings}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#0b245b] text-white text-xs font-bold hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
                  >
                    {savingTimings ? 'Saving...' : 'Save Timings'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 bg-white border border-slate-200/80 rounded-xl p-3.5 sm:p-4">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="col-span-2 sm:col-span-1 h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-mono-num"
              />
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-semibold text-slate-900"
              >
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-medium"
              >
                {DEFAULT_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    Sec {s}
                  </option>
                ))}
              </select>
              {!isLocked && canModifyNow && entries.length > 0 && (
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => markAllAs('Present')}
                    className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                  >
                    All Present
                  </button>
                  <button
                    type="button"
                    onClick={() => markAllAs('Absent')}
                    className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    All Absent
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {existingSheet && !editUnlocked ? (
                <button
                  type="button"
                  disabled={!windowStatus.open && !isSuperAdmin}
                  onClick={() => setEditUnlocked(true)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm font-bold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                  Edit Attendance
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving || entries.length === 0 || !canModifyNow}
                  onClick={handleSave}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
                >
                  <CalendarCheck className="w-4 h-4" />
                  {saving
                    ? 'Saving...'
                    : existingSheet
                      ? 'Save Edited'
                      : 'Save Attendance'}
                </button>
              )}

              {!isLocked && canModifyNow && entries.length > 0 && (
                <MobileActionMenu
                  label="Bulk mark attendance"
                  items={[
                    {
                      id: 'mark-all-present',
                      label: 'Mark All Present',
                      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
                      tone: 'emerald',
                      onClick: () => markAllAs('Present'),
                    },
                    {
                      id: 'mark-all-absent',
                      label: 'Mark All Absent',
                      icon: <X className="w-4 h-4 text-red-600" />,
                      tone: 'danger',
                      onClick: () => markAllAs('Absent'),
                    },
                  ]}
                />
              )}
            </div>
          </div>

          {existingSheet && !editUnlocked && (
            <div className="bg-blue-50 border border-blue-200 text-[#0b245b] text-xs font-semibold px-4 py-2.5 rounded-lg flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Attendance for {selectedClass} (Sec {section}) on {date} is already marked
                {existingSheet.markedBy ? ` by ${existingSheet.markedBy}` : ''}. Click &ldquo;Edit
                Attendance&rdquo; to make changes.
              </span>
            </div>
          )}

          {savedNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium px-4 py-2.5 rounded-lg flex items-center gap-2">
              <Check className="w-4 h-4" />
              {savedNotice}
            </div>
          )}

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-2.5 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            {entries.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No students enrolled in {selectedClass} — Section {section}. Add or import students
                in the Students tab first.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-3 px-4 w-24">Roll</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4 text-right">Attendance Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <tr key={entry.studentId}>
                      <td className="py-3 px-4 font-bold text-[#0b245b] tabular-nums">
                        {entry.rollNo}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {entry.studentName}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                          {(['Present', 'Absent', 'Late'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={isLocked || !canModifyNow}
                              onClick={() => setStatus(entry.studentId, st)}
                              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                entry.status === st
                                  ? st === 'Present'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'Absent'
                                      ? 'bg-red-600 text-white'
                                      : 'bg-amber-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Saved Student Attendance History (View / Edit / Delete) */}
          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Saved Student Attendance Sheets</h2>
              <span className="text-xs text-slate-500 font-semibold tabular-nums">
                {attendance.length} record(s)
              </span>
            </div>
            {attendance.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                No saved student attendance sheets yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Class / Sec</th>
                      <th className="py-3 px-4">Present</th>
                      <th className="py-3 px-4">Absent</th>
                      <th className="py-3 px-4">Late</th>
                      <th className="py-3 px-4">Marked By</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.slice(0, 30).map((sheet) => (
                      <tr key={sheet.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono-num text-xs font-semibold text-slate-800">
                          {sheet.date}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {sheet.className} · Sec {sheet.section}
                        </td>
                        <td className="py-3 px-4 font-bold text-emerald-700 tabular-nums">
                          {sheet.presentCount}
                        </td>
                        <td className="py-3 px-4 font-bold text-red-600 tabular-nums">
                          {sheet.absentCount}
                        </td>
                        <td className="py-3 px-4 font-bold text-amber-700 tabular-nums">
                          {sheet.lateCount}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {sheet.markedBy || 'Admin'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingSheet(sheet)}
                              title="View Attendance Sheet"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDate(sheet.date);
                                setSelectedClass(sheet.className);
                                setSection(sheet.section);
                                setTimeout(() => setEditUnlocked(true), 40);
                              }}
                              title="Load & Edit Sheet"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => setDeleteSheetTarget(sheet)}
                                title="Delete Attendance Sheet"
                                className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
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
        </>
      )}

      {/* View Student Attendance Sheet Modal */}
      {viewingSheet && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">
                  {viewingSheet.className} (Sec {viewingSheet.section}) — Attendance Sheet
                </h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Date: {viewingSheet.date} · Present: {viewingSheet.presentCount} · Absent:{' '}
                  {viewingSheet.absentCount} · Late: {viewingSheet.lateCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSheet(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                  <tr className="text-xs font-bold text-slate-600">
                    <th className="py-2.5 px-4 w-20">Roll</th>
                    <th className="py-2.5 px-4">Student Name</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewingSheet.entries.map((entry) => (
                    <tr key={entry.studentId}>
                      <td className="py-2.5 px-4 font-bold text-[#0b245b] tabular-nums">
                        {entry.rollNo}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {entry.studentName}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span
                          className={`text-xs font-bold ${
                            entry.status === 'Present'
                              ? 'text-emerald-700'
                              : entry.status === 'Late'
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          {entry.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Marked by: {viewingSheet.markedBy || 'Admin'}</span>
              <button
                type="button"
                onClick={() => setViewingSheet(null)}
                className="px-4 py-1.5 rounded-lg bg-[#0b245b] text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteSheetTarget && (
        <ConfirmDeleteModal
          title="Delete Attendance Sheet?"
          message={`Are you sure you want to delete the attendance record for ${deleteSheetTarget.className} (Sec ${deleteSheetTarget.section}) on ${deleteSheetTarget.date}?`}
          confirmLabel="Delete Sheet"
          busy={deletingSheet}
          onCancel={() => setDeleteSheetTarget(null)}
          onConfirm={handleDeleteSheet}
        />
      )}
    </div>
  );
};

// ================= EXAMINATIONS VIEW =================

interface ExaminationsViewProps {
  authUser: AuthUser;
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  onSaveExam: (
    id: string | null,
    data: Omit<ExaminationRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteExam: (id: string, name: string) => Promise<void>;
}

export const ExaminationsView: React.FC<ExaminationsViewProps> = ({
  authUser,
  exams,
  settings,
  onSaveExam,
  onDeleteExam,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingExam, setViewingExam] = useState<ExaminationRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExaminationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    session: settings.defaultSession || '2026-27',
    examDate: '2027-03-15',
    classesScope: 'All Classes',
    status: 'Upcoming' as 'Upcoming' | 'Ongoing' | 'Completed',
  });

  const openEditExam = (exam: ExaminationRecord) => {
    setViewingExam(null);
    setEditingId(exam.id);
    setForm({
      name: exam.name,
      session: exam.session,
      examDate: exam.examDate,
      classesScope: exam.classesScope,
      status: exam.status,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !form.name.trim()) return;
    setSaving(true);
    try {
      await onSaveExam(editingId, form);
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteExam(deleteTarget.id, deleteTarget.name);
      if (viewingExam?.id === deleteTarget.id) setViewingExam(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Examinations</h1>
          <p className="text-xs sm:text-sm text-slate-500">Schedule and track school examination terms</p>
        </div>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm({
                name: '',
                session: settings.defaultSession || '2026-27',
                examDate: '2027-03-15',
                classesScope: 'All Classes',
                status: 'Upcoming',
              });
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-xl sm:rounded-lg bg-[#0b245b] text-white text-xs sm:text-sm font-semibold hover:bg-[#081b45] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Schedule Exam</span>
            <span className="sm:hidden">Add</span>
          </button>
        )}
      </div>

      {isSuperAdmin && showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Examination Name *
              </label>
              <input
                required
                type="text"
                maxLength={140}
                placeholder="e.g. Middle Examination"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {['Middle Examination', 'Half Yearly Examination', 'Final Year Examination'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm({ ...form, name: preset })}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                        form.name.toLowerCase() === preset.toLowerCase()
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Session</label>
              <input
                type="text"
                maxLength={30}
                value={form.session}
                onChange={(e) => setForm({ ...form, session: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                value={form.examDate}
                onChange={(e) => setForm({ ...form, examDate: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as 'Upcoming' | 'Ongoing' | 'Completed',
                  })
                }
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Upcoming">Upcoming</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0b245b] text-white cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Exam'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        {exams.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No examinations scheduled yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {exams.map((exam) => (
              <div
                key={exam.id}
                className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div>
                  <div className="text-base font-bold text-slate-900">{exam.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Session {exam.session} · {exam.classesScope} · Date: {exam.examDate}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-bold mr-1 ${
                      exam.status === 'Completed'
                        ? 'text-emerald-700'
                        : exam.status === 'Ongoing'
                          ? 'text-[#0b245b]'
                          : 'text-amber-700'
                    }`}
                  >
                    {exam.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewingExam(exam)}
                    title="View Exam Details"
                    className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditExam(exam)}
                        title="Edit Exam"
                        className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(exam)}
                        title="Delete Exam"
                        className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Exam Details Modal */}
      {viewingExam && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">{viewingExam.name}</h3>
                <p className="text-xs text-blue-100">Examination Details</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingExam(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3.5 text-sm">
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Session</div>
                <div className="font-semibold text-slate-800 mt-0.5">{viewingExam.session}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Status</div>
                <div
                  className={`font-bold mt-0.5 ${
                    viewingExam.status === 'Completed'
                      ? 'text-emerald-700'
                      : viewingExam.status === 'Ongoing'
                        ? 'text-[#0b245b]'
                        : 'text-amber-700'
                  }`}
                >
                  {viewingExam.status}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Start Date</div>
                <div className="font-semibold text-slate-800 mt-0.5 font-mono-num">
                  {viewingExam.examDate}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Classes Scope</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {viewingExam.classesScope}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              {isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingExam;
                    setViewingExam(null);
                    setDeleteTarget(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => openEditExam(viewingExam)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingExam(null)}
                  className="px-4 py-1.5 text-xs font-bold rounded-lg bg-[#0b245b] text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title={`Delete Exam "${deleteTarget.name}"?`}
          message={`Are you sure you want to delete "${deleteTarget.name}" (${deleteTarget.session})?`}
          confirmLabel="Delete Exam"
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
};


import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Fingerprint,
  GraduationCap,
  IdCard,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AuthUser,
  ClassAdminAccount,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
} from '../../types/school';
import { isSuperDesignation, type HostelModuleData, type StaffAccountRecord } from '../../types/erp';
import { updateStudentPhotoApi } from '../../services/apiClient';
import { updateStaffAccountApi } from '../../services/erpApiClient';
import { exportStudentsToExcel } from '../../utils/studentExcelExport';
import { StudentProfileModal } from './StudentProfileModal';
import { TeacherProfileModal } from './TeacherProfileModal';
import { OfficerProfileModal, type OfficerProfileRecord } from './OfficerProfileModal';

interface ProfilesDirectoryViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  staffAccounts?: StaffAccountRecord[];
  classAdmins?: ClassAdminAccount[];
  classes: SchoolClass[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  settings: SchoolSettings;
  hostel?: HostelModuleData;
  studentFees?: StudentFeeRecord[];
  isSuperAdmin: boolean;
  onRefreshData: () => Promise<void>;
  onSaveTeacher?: (
    id: string,
    data: Omit<TeacherRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStudent?: (id: string) => Promise<void>;
  onDeleteTeacher?: (id: string) => Promise<void>;
  onOpenStudentsModule?: () => void;
  onOpenTeachersModule?: () => void;
  onOpenStaffModule?: () => void;
  onMakeResultForStudent?: (student: StudentRecord) => void;
  onEditResult?: (result: ResultCardRecord) => void;
  onOpenHostel?: () => void;
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function sanitizePhoneDigits(phone?: string): string {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  return d;
}

function resizePhotoFile(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const okType =
      /^image\/(jpeg|jpg|png|webp)$/i.test(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name || ''));
    if (!okType) {
      reject(new Error('Please select a JPG, PNG, or WebP photo.'));
      return;
    }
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
          reject(new Error('Unable to process photo.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Could not read image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to load image file.'));
    reader.readAsDataURL(file);
  });
}

function getOfficerRank(designation: string, isSuper: boolean): number {
  const d = String(designation || '').toLowerCase();
  if (d.includes('president') && !d.includes('vice')) return 1;
  if (d.includes('super admin')) return 2;
  if (d.includes('director')) return 3;
  if (d.includes('principal') && !d.includes('vice')) return 4;
  if (d.includes('vice president')) return 5;
  if (d.includes('vice principal')) return 6;
  if (d.includes('head administrator') || d.includes('school admin') || d.includes('hostel admin')) return 7;
  if (isSuper) return 8;
  if (d.includes('secretary') || d.includes('treasurer') || d.includes('manager') || d.includes('accountant')) return 9;
  if (d.includes('class admin')) return 11;
  return 10;
}

function isOfficerStaffMember(s: StaffAccountRecord): boolean {
  if (s.roleCategory === 'Management & Administration') return true;
  if (isSuperDesignation(s.designation)) return true;
  return /principal|vice\s*principal|director|president|vice\s*president|secretary|treasurer|admin|super\s*admin|headmaster|manager|controller|officer|dean|accountant|warden|coordinator/i.test(
    s.designation || ''
  );
}

function compareNaturalClass(a: string, b: string, orderMap: Map<string, number>): number {
  const oa = orderMap.get(a.toUpperCase());
  const ob = orderMap.get(b.toUpperCase());
  if (oa !== undefined && ob !== undefined && oa !== ob) return oa - ob;
  if (oa !== undefined && ob === undefined) return -1;
  if (oa === undefined && ob !== undefined) return 1;
  const presets = ['NURSERY', 'LKG', 'UKG', 'PREP', 'PLAY GROUP'];
  const ia = presets.indexOf(a.toUpperCase());
  const ib = presets.indexOf(b.toUpperCase());
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, undefined, { numeric: true });
}

export const ProfilesDirectoryView: React.FC<ProfilesDirectoryViewProps> = ({
  authUser,
  students,
  teachers,
  staffAccounts = [],
  classAdmins = [],
  classes,
  results,
  attendance,
  teacherAttendance,
  settings,
  hostel,
  studentFees,
  isSuperAdmin,
  onRefreshData,
  onSaveTeacher,
  onDeleteStudent,
  onDeleteTeacher,
  onOpenStudentsModule,
  onOpenTeachersModule,
  onOpenStaffModule,
  onMakeResultForStudent,
  onEditResult,
  onOpenHostel,
}) => {
  const [activeMode, setActiveMode] = useState<'students' | 'teachers' | 'officers'>('students');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [visibleLimit, setVisibleLimit] = useState(48);

  const [viewingStudent, setViewingStudent] = useState<StudentRecord | null>(null);
  const [viewingTeacher, setViewingTeacher] = useState<TeacherRecord | null>(null);
  const [viewingOfficer, setViewingOfficer] = useState<OfficerProfileRecord | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadRef = useRef<{
    type: 'student' | 'teacher' | 'officer';
    id: string;
    teacher?: TeacherRecord;
    officer?: OfficerProfileRecord;
  } | null>(null);

  // Precompute student attendance percentages
  const studentAttStats = useMemo(() => {
    const map = new Map<string, { present: number; total: number; pct: number }>();
    for (const rec of attendance) {
      for (const entry of rec.entries || []) {
        const prev = map.get(entry.studentId) || { present: 0, total: 0, pct: 0 };
        prev.total += 1;
        if (entry.status === 'Present' || entry.status === 'Late') {
          prev.present += 1;
        }
        prev.pct = prev.total > 0 ? Math.round((prev.present / prev.total) * 100) : 0;
        map.set(entry.studentId, prev);
      }
    }
    return map;
  }, [attendance]);

  // Precompute teacher attendance counts
  const teacherAttStats = useMemo(() => {
    const map = new Map<string, { present: number; total: number; pct: number }>();
    for (const rec of teacherAttendance) {
      const prev = map.get(rec.teacherId) || { present: 0, total: 0, pct: 0 };
      prev.total += 1;
      if (rec.status === 'Present' || rec.status === 'Late') {
        prev.present += 1;
      }
      prev.pct = prev.total > 0 ? Math.round((prev.present / prev.total) * 100) : 0;
      map.set(rec.teacherId, prev);
    }
    return map;
  }, [teacherAttendance]);

  const classOrderMap = useMemo(() => {
    const m = new Map<string, number>();
    classes.forEach((c) => {
      if (c.name) m.set(c.name.trim().toUpperCase(), c.order ?? 99);
    });
    return m;
  }, [classes]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    classes.forEach((c) => {
      if (c.name?.trim()) set.add(c.name.trim());
    });
    students.forEach((s) => {
      if (s.className?.trim()) set.add(s.className.trim());
    });
    return Array.from(set).sort((a, b) => compareNaturalClass(a, b, classOrderMap));
  }, [classes, students, classOrderMap]);

  const classStudentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students) {
      const key = (s.className || 'Unassigned').trim().toUpperCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [students]);

  const officerProfiles = useMemo<OfficerProfileRecord[]>(() => {
    const list: OfficerProfileRecord[] = [];
    const seenUsernames = new Set<string>();
    const seenIds = new Set<string>();

    for (const s of staffAccounts) {
      if (!isOfficerStaffMember(s)) continue;
      const superFlag = isSuperDesignation(s.designation);
      list.push({
        id: `staff_${s.id}`,
        source: 'staff',
        staffId: s.id,
        fullName: s.fullName || s.username || 'Officer',
        designation: s.designation || 'Officer',
        roleCategory: s.roleCategory || 'Management & Administration',
        department: s.department || 'Both (School & Hostel)',
        employeeId: s.employeeId,
        username: s.username,
        fatherName: s.fatherName,
        mobile: s.mobile,
        email: s.email,
        assignedClass: s.assignedClass,
        assignedClasses: s.assignedClasses,
        joiningDate: s.joiningDate,
        lastLoginAt: s.lastLoginAt,
        active: s.active !== false,
        photoDataUrl: s.photoDataUrl,
        isSuperOfficer: superFlag,
        permissions: s.customPermissions,
        rank: getOfficerRank(s.designation, superFlag),
      });
      if (s.username) seenUsernames.add(s.username.trim().toLowerCase());
      seenIds.add(s.id);
    }

    // Ensure current Super Admin / Officer is always shown in Officers Profile
    const authUserKey = (authUser.username || '').trim().toLowerCase();
    if (
      (isSuperAdmin || authUser.role === 'super_admin' || isSuperDesignation(authUser.designation)) &&
      !seenIds.has(authUser.id) &&
      (!authUserKey || !seenUsernames.has(authUserKey))
    ) {
      const desig = authUser.designation || 'Super Admin';
      list.push({
        id: `primary_${authUser.id}`,
        source: 'primary_super_admin',
        fullName: authUser.name || 'Super Admin',
        designation: desig,
        roleCategory: 'Management & Administration',
        department: authUser.department || 'Both (School & Hostel)',
        employeeId: authUser.employeeId || 'ADMIN-01',
        username: authUser.username,
        assignedClass: 'ALL',
        active: true,
        photoDataUrl: authUser.photoDataUrl,
        isSuperOfficer: true,
        permissions: authUser.permissions,
        rank: getOfficerRank(desig, true),
      });
      if (authUserKey) seenUsernames.add(authUserKey);
    }

    // Also include legacy classAdmins entries not already in staffAccounts
    for (const ca of classAdmins) {
      const uKey = (ca.username || '').trim().toLowerCase();
      if (uKey && seenUsernames.has(uKey)) continue;
      list.push({
        id: `ca_${ca.id}`,
        source: 'class_admin',
        fullName: ca.name || ca.classTeacherName || ca.username,
        designation: 'Class Admin',
        roleCategory: 'Management & Administration',
        department: 'School Management',
        username: ca.username,
        assignedClass: ca.assignedClass,
        active: ca.active !== false,
        isSuperOfficer: false,
        rank: 11,
      });
    }

    return list.sort((a, b) => a.rank - b.rank || a.fullName.localeCompare(b.fullName));
  }, [staffAccounts, classAdmins, authUser, isSuperAdmin]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== 'ALL' && s.className.toUpperCase() !== classFilter.toUpperCase()) {
          return false;
        }
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.rollNo.toLowerCase().includes(q) ||
          s.admissionNo.toLowerCase().includes(q) ||
          s.fatherName.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const clsCmp = compareNaturalClass(
          a.className || 'Unassigned',
          b.className || 'Unassigned',
          classOrderMap
        );
        if (clsCmp !== 0) return clsCmp;
        return (
          (a.rollNo || '').localeCompare(b.rollNo || '', undefined, { numeric: true }) ||
          a.name.localeCompare(b.name)
        );
      });
  }, [students, classFilter, statusFilter, search, classOrderMap]);

  const groupedVisibleStudents = useMemo(() => {
    const list = classFilter !== 'ALL' ? filteredStudents : filteredStudents.slice(0, visibleLimit);
    const map = new Map<string, StudentRecord[]>();
    for (const stu of list) {
      const cls = (stu.className || 'Unassigned').trim() || 'Unassigned';
      const arr = map.get(cls) ?? [];
      arr.push(stu);
      map.set(cls, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => compareNaturalClass(a, b, classOrderMap));
  }, [filteredStudents, classFilter, visibleLimit, classOrderMap]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q) ||
        t.specialization.toLowerCase().includes(q) ||
        t.assignedClass.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.biometricEnrollId || '').toLowerCase().includes(q)
      );
    });
  }, [teachers, statusFilter, search]);

  const filteredOfficers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return officerProfiles.filter((o) => {
      if (statusFilter === 'Active' && !o.active) return false;
      if (statusFilter === 'Inactive' && o.active) return false;
      if (!q) return true;
      return (
        o.fullName.toLowerCase().includes(q) ||
        o.designation.toLowerCase().includes(q) ||
        o.department.toLowerCase().includes(q) ||
        (o.employeeId || '').toLowerCase().includes(q) ||
        (o.username || '').toLowerCase().includes(q) ||
        (o.mobile || '').toLowerCase().includes(q) ||
        (o.email || '').toLowerCase().includes(q)
      );
    });
  }, [officerProfiles, statusFilter, search]);

  const canManageStaffPhotos =
    isSuperAdmin || (authUser.permissions || []).includes('manage_staff');

  const handleQuickPhotoClick = (
    type: 'student' | 'teacher' | 'officer',
    id: string,
    teacher?: TeacherRecord,
    officer?: OfficerProfileRecord
  ) => {
    pendingUploadRef.current = { type, id, teacher, officer };
    filePickerRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = pendingUploadRef.current;
    pendingUploadRef.current = null;
    if (!file || !target) return;

    setUploadingId(target.id);
    setToast(null);
    try {
      const dataUrl = await resizePhotoFile(file, 480);
      if (target.type === 'student') {
        await updateStudentPhotoApi(target.id, dataUrl);
        await onRefreshData();
        setToast({ type: 'ok', text: 'Student profile photo updated!' });
      } else if (target.type === 'teacher' && target.teacher && onSaveTeacher) {
        const t = target.teacher;
        await onSaveTeacher(t.id, {
          name: t.name,
          designation: t.designation,
          specialization: t.specialization,
          assignedClass: t.assignedClass,
          phone: t.phone,
          email: t.email,
          qualification: t.qualification,
          photoDataUrl: dataUrl,
          teacherShiftStart: t.teacherShiftStart,
          teacherShiftEnd: t.teacherShiftEnd,
          biometricEnrollId: t.biometricEnrollId,
          status: t.status,
        });
        setToast({ type: 'ok', text: 'Teacher profile photo updated!' });
      } else if (target.type === 'officer' && target.officer?.staffId) {
        await updateStaffAccountApi(target.officer.staffId, { photoDataUrl: dataUrl });
        await onRefreshData();
        setToast({ type: 'ok', text: 'Officer profile photo updated!' });
      }
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload profile photo.',
      });
    } finally {
      setUploadingId(null);
    }
  };

  const studentsWithPhoto = useMemo(
    () => students.filter((s) => Boolean(s.photoDataUrl)).length,
    [students]
  );
  const teachersWithPhoto = useMemo(
    () => teachers.filter((t) => Boolean(t.photoDataUrl)).length,
    [teachers]
  );

  const visibleTeachers = filteredTeachers.slice(0, visibleLimit);

  const canUploadStudentPhoto =
    isSuperAdmin ||
    authUser.role === 'class_admin' ||
    (authUser.permissions || []).some((p) => ['manage_students', 'edit', 'manage_school'].includes(p));

  return (
    <div className="space-y-5">
      <input
        ref={filePickerRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#081b45] via-[#0b245b] to-[#173982] text-white p-4 sm:p-6 shadow-md border-b-2 border-[#e5a91f]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0 shadow-sm">
              <IdCard className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight">
                Officers, Students &amp; Teachers Profiles
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                Principal, Vice Principal, Director, Admin, Super Admin ke Officer profiles, class-wise students profiles aur teachers profiles ek jagah.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveMode('officers');
                setStatusFilter('ALL');
                setClassFilter('ALL');
                setVisibleLimit(48);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black cursor-pointer transition-all ${
                activeMode === 'officers'
                  ? 'bg-[#e5a91f] text-[#0b245b] shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Officers ({officerProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('students');
                setStatusFilter('ALL');
                setVisibleLimit(48);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black cursor-pointer transition-all ${
                activeMode === 'students'
                  ? 'bg-[#e5a91f] text-[#0b245b] shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Students ({students.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('teachers');
                setStatusFilter('ALL');
                setClassFilter('ALL');
                setVisibleLimit(48);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black cursor-pointer transition-all ${
                activeMode === 'teachers'
                  ? 'bg-[#e5a91f] text-[#0b245b] shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              <Users className="w-4 h-4" />
              Teachers ({teachers.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-4 pt-4 border-t border-white/15">
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] uppercase font-bold text-[#fff1b8]">Officers</div>
            <div className="text-xl font-black font-mono-num text-[#e5a91f]">
              {officerProfiles.length}
            </div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] uppercase font-bold text-white/70">Total Students</div>
            <div className="text-xl font-black font-mono-num">{students.length}</div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] uppercase font-bold text-emerald-200">Student Photos</div>
            <div className="text-xl font-black font-mono-num text-emerald-300">
              {studentsWithPhoto}
            </div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] uppercase font-bold text-white/70">Total Teachers</div>
            <div className="text-xl font-black font-mono-num">{teachers.length}</div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2 col-span-2 sm:col-span-1">
            <div className="text-[10px] uppercase font-bold text-blue-200">Teacher Photos</div>
            <div className="text-xl font-black font-mono-num text-blue-100">
              {teachersWithPhoto}
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between text-xs font-bold ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filters Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(48);
            }}
            placeholder={
              activeMode === 'officers'
                ? 'Search officer name, Principal, Director, Admin, mobile, email...'
                : activeMode === 'students'
                  ? 'Search student name, roll no, admission no, father, phone...'
                  : 'Search teacher name, designation, subject, phone, biometric ID...'
            }
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0b245b]/20"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {activeMode === 'students' && (
            <select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setVisibleLimit(24);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setVisibleLimit(24);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            <option value="ALL">All Status</option>
            <option value="Active">Active</option>
            {activeMode === 'teachers' && <option value="On Leave">On Leave</option>}
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* OFFICER PROFILE CARDS */}
      {activeMode === 'officers' && (
        <>
          {filteredOfficers.length === 0 ? (
            <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No officer profiles found for this search/filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredOfficers.map((officer) => {
                const waDigits = sanitizePhoneDigits(officer.mobile);
                const canUploadOfficer = canManageStaffPhotos && officer.source === 'staff';
                return (
                  <div
                    key={officer.id}
                    className="group rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md hover:border-[#0b245b]/40 transition-all flex flex-col svn-security-paper-card"
                  >
                    <div className="h-14 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] relative px-3.5 pt-2 flex justify-between items-start gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#e5a91f] px-2 py-0.5 text-[10px] font-black text-[#0b245b] truncate max-w-[165px]">
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span className="truncate">{officer.designation}</span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-black shrink-0 ${
                          officer.active
                            ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                            : 'bg-rose-400/25 text-rose-100 border border-rose-300/40'
                        }`}
                      >
                        {officer.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="px-4 -mt-9 flex items-end justify-between gap-2">
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setViewingOfficer(officer)}
                          className="rounded-2xl border-4 border-white bg-gradient-to-br from-[#0b245b] to-[#1e40af] shadow-md overflow-hidden flex items-center justify-center cursor-pointer"
                          style={{ width: '4.5rem', height: '4.5rem' }}
                        >
                          {officer.photoDataUrl ? (
                            <img
                              src={officer.photoDataUrl}
                              alt={officer.fullName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-lg font-black text-[#e5a91f]">
                              {getInitials(officer.fullName)}
                            </span>
                          )}
                        </button>
                        {canUploadOfficer && (
                          <button
                            type="button"
                            onClick={() => handleQuickPhotoClick('officer', officer.id, undefined, officer)}
                            disabled={uploadingId === officer.id}
                            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#e5a91f] text-[#0b245b] border-2 border-white flex items-center justify-center shadow-sm hover:bg-[#f0b936] cursor-pointer"
                            title="Upload / Change Officer Photo"
                          >
                            {uploadingId === officer.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {officer.employeeId && (
                        <div className="text-right pb-0.5">
                          <div className="text-[10px] font-bold text-slate-500 uppercase">Emp ID</div>
                          <div className="text-xs font-black font-mono-num text-[#0b245b]">
                            {officer.employeeId}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="p-4 pt-2.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setViewingOfficer(officer)}
                          className="text-left text-sm font-black text-slate-900 hover:text-[#0b245b] line-clamp-1 cursor-pointer"
                        >
                          {officer.fullName}
                        </button>
                        <div className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                          <Building2 className="w-3 h-3 shrink-0 text-slate-400" />
                          <span className="truncate">{officer.department}</span>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                          {officer.isSuperOfficer && (
                            <span className="rounded bg-blue-50 text-[#0b245b] border border-blue-200 px-1.5 py-0.5">
                              Full Authority
                            </span>
                          )}
                          {officer.username && (
                            <span className="rounded bg-slate-100 text-slate-700 px-1.5 py-0.5 font-mono-num">
                              @{officer.username}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingOfficer(officer)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white py-2 text-[11px] font-black cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#e5a91f]" />
                          Profile
                        </button>
                        {officer.mobile && (
                          <>
                            <a
                              href={`tel:${officer.mobile}`}
                              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b]"
                              title={`Call ${officer.mobile}`}
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                              title="WhatsApp Officer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        {officer.email && (
                          <a
                            href={`mailto:${officer.email}`}
                            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                            title={`Email ${officer.email}`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* STUDENT PROFILE CARDS (CLASS-WISE) */}
      {activeMode === 'students' && (
        <>
          {/* Class-Wise Quick Pills */}
          {classOptions.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setClassFilter('ALL');
                  setVisibleLimit(48);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                  classFilter === 'ALL'
                    ? 'bg-[#0b245b] text-white border-[#0b245b]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                }`}
              >
                All Classes ({students.length})
              </button>
              {classOptions.map((c) => {
                const cnt = classStudentCounts.get(c.trim().toUpperCase()) ?? 0;
                const active = classFilter.toUpperCase() === c.toUpperCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setClassFilter(c);
                      setVisibleLimit(200);
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                      active
                        ? 'bg-[#e5a91f] text-[#0b245b] border-[#d89d18] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                    }`}
                  >
                    {c} ({cnt})
                  </button>
                );
              })}
            </div>
          )}

          {filteredStudents.length === 0 ? (
            <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No student profiles found for this search/filter.
            </div>
          ) : (
            <div className="space-y-6">
              {groupedVisibleStudents.map(([className, classStudents]) => (
                <section key={className} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#0b245b] to-[#173982] text-white border-l-4 border-[#e5a91f]">
                    <div className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-[#e5a91f]" />
                      <h3 className="text-sm font-black tracking-wide">{className}</h3>
                      <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-[#fff1b8]">
                        {classStudents.length} student{classStudents.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {classFilter === 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          setClassFilter(className);
                          setVisibleLimit(200);
                        }}
                        className="text-[11px] font-bold text-[#fff1b8] hover:underline cursor-pointer"
                      >
                        View Only {className}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {classStudents.map((stu) => {
                      const stats = studentAttStats.get(stu.id);
                      const waDigits = sanitizePhoneDigits(stu.phone);
                      return (
                        <div
                          key={stu.id}
                          className="group rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md hover:border-[#0b245b]/35 transition-all flex flex-col svn-security-paper-card"
                        >
                          <div className="h-14 bg-gradient-to-r from-[#0b245b] to-[#193d8b] relative px-3.5 pt-2 flex justify-between items-start">
                            <span className="rounded-md bg-white/15 border border-white/25 px-2 py-0.5 text-[10px] font-black text-[#fff1b8] font-mono-num">
                              {stu.className} {stu.section ? `• ${stu.section}` : ''}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-black ${
                                stu.status === 'Active'
                                  ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                                  : 'bg-rose-400/25 text-rose-100 border border-rose-300/40'
                              }`}
                            >
                              {stu.status}
                            </span>
                          </div>

                          <div className="px-4 -mt-9 flex items-end justify-between gap-2">
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setViewingStudent(stu)}
                                className="w-18 h-18 rounded-2xl border-4 border-white bg-gradient-to-br from-[#e5a91f] to-[#b8820d] shadow-md overflow-hidden flex items-center justify-center cursor-pointer"
                                style={{ width: '4.5rem', height: '4.5rem' }}
                              >
                                {stu.photoDataUrl ? (
                                  <img
                                    src={stu.photoDataUrl}
                                    alt={stu.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-lg font-black text-[#0b245b]">
                                    {getInitials(stu.name)}
                                  </span>
                                )}
                              </button>
                              {canUploadStudentPhoto && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickPhotoClick('student', stu.id)}
                                  disabled={uploadingId === stu.id}
                                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0b245b] text-[#e5a91f] border-2 border-white flex items-center justify-center shadow-sm hover:bg-[#081b45] cursor-pointer"
                                  title="Upload / Change Photo"
                                >
                                  {uploadingId === stu.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Camera className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>

                            <div className="text-right pb-0.5">
                              <div className="text-[10px] font-bold text-slate-500 uppercase">Roll No.</div>
                              <div className="text-sm font-black font-mono-num text-[#0b245b]">
                                {stu.rollNo || '-'}
                              </div>
                            </div>
                          </div>

                          <div className="p-4 pt-2.5 flex-1 flex flex-col justify-between gap-3">
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => setViewingStudent(stu)}
                                className="text-left text-sm font-black text-slate-900 hover:text-[#0b245b] line-clamp-1 cursor-pointer"
                              >
                                {stu.name}
                              </button>
                              <div className="text-[11px] text-slate-600 truncate">
                                S/D of <strong className="text-slate-800">{stu.fatherName || '-'}</strong>
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] font-mono-num font-bold text-slate-600">
                                {stu.admissionNo && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5">
                                    Adm: {stu.admissionNo}
                                  </span>
                                )}
                                {stu.bloodGroup && (
                                  <span className="rounded bg-rose-50 text-rose-700 px-1.5 py-0.5">
                                    {stu.bloodGroup}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Attendance Bar */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] font-bold">
                                <span className="text-slate-500">Attendance</span>
                                <span
                                  className={`font-mono-num ${
                                    !stats
                                      ? 'text-slate-400'
                                      : stats.pct >= 75
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {stats ? `${stats.pct}% (${stats.present}/${stats.total})` : 'No data'}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    !stats
                                      ? 'bg-slate-200'
                                      : stats.pct >= 75
                                        ? 'bg-emerald-500'
                                        : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${stats ? stats.pct : 0}%` }}
                                />
                              </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingStudent(stu)}
                                className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white py-2 text-[11px] font-black cursor-pointer"
                              >
                                <UserCircle2 className="w-3.5 h-3.5 text-[#e5a91f]" />
                                Profile
                              </button>
                              {stu.phone && (
                                <>
                                  <a
                                    href={`tel:${stu.phone}`}
                                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b]"
                                    title={`Call ${stu.phone}`}
                                  >
                                    <Phone className="w-3.5 h-3.5" />
                                  </a>
                                  <a
                                    href={`https://wa.me/${waDigits}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                                    title="WhatsApp Parent"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {classFilter === 'ALL' && filteredStudents.length > visibleLimit && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 48)}
                className="rounded-xl bg-white border border-slate-300 hover:bg-slate-50 px-5 py-2.5 text-xs font-black text-[#0b245b] cursor-pointer shadow-2xs"
              >
                Show More Students ({filteredStudents.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* TEACHER PROFILE CARDS */}
      {activeMode === 'teachers' && (
        <>
          {filteredTeachers.length === 0 ? (
            <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No teacher profiles found for this search/filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {visibleTeachers.map((t) => {
                const stats = teacherAttStats.get(t.id);
                const waDigits = sanitizePhoneDigits(t.phone);
                return (
                  <div
                    key={t.id}
                    className="group rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md hover:border-[#0b245b]/35 transition-all flex flex-col svn-security-paper-card"
                  >
                    <div className="h-14 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#173982] relative px-3.5 pt-2 flex justify-between items-start border-b border-[#e5a91f]/50">
                      <span className="rounded-md bg-[#e5a91f]/25 border border-[#e5a91f]/50 px-2 py-0.5 text-[10px] font-black text-[#fff1b8] truncate max-w-[140px]">
                        {t.designation || 'Teacher'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-black ${
                          t.status === 'Active'
                            ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                            : t.status === 'On Leave'
                              ? 'bg-amber-400/25 text-amber-100 border border-amber-300/40'
                              : 'bg-rose-400/25 text-rose-100 border border-rose-300/40'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>

                    <div className="px-4 -mt-9 flex items-end justify-between gap-2">
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setViewingTeacher(t)}
                          className="rounded-2xl border-4 border-white bg-gradient-to-br from-[#0b245b] to-[#1b4696] shadow-md overflow-hidden flex items-center justify-center cursor-pointer"
                          style={{ width: '4.5rem', height: '4.5rem' }}
                        >
                          {t.photoDataUrl ? (
                            <img
                              src={t.photoDataUrl}
                              alt={t.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-lg font-black text-[#e5a91f]">
                              {getInitials(t.name)}
                            </span>
                          )}
                        </button>
                        {isSuperAdmin && onSaveTeacher && (
                          <button
                            type="button"
                            onClick={() => handleQuickPhotoClick('teacher', t.id, t)}
                            disabled={uploadingId === t.id}
                            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#e5a91f] text-[#0b245b] border-2 border-white flex items-center justify-center shadow-sm hover:bg-[#f0b936] cursor-pointer"
                            title="Upload / Change Photo"
                          >
                            {uploadingId === t.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {t.assignedClass && (
                        <div className="text-right pb-0.5">
                          <div className="text-[10px] font-bold text-slate-500 uppercase">Class</div>
                          <div className="text-xs font-black text-[#0b245b] truncate max-w-[90px]">
                            {t.assignedClass}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="p-4 pt-2.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setViewingTeacher(t)}
                          className="text-left text-sm font-black text-slate-900 hover:text-[#0b245b] line-clamp-1 cursor-pointer"
                        >
                          {t.name}
                        </button>
                        <div className="text-[11px] text-slate-600 truncate">
                          {t.specialization || t.qualification || 'Faculty Member'}
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                          {(t.teacherShiftStart || t.teacherShiftEnd) && (
                            <span className="inline-flex items-center gap-1 rounded bg-sky-50 text-sky-800 border border-sky-200 px-1.5 py-0.5 font-mono-num">
                              <Clock className="w-2.5 h-2.5" />
                              {t.teacherShiftStart || '--'}–{t.teacherShiftEnd || '--'}
                            </span>
                          )}
                          {t.biometricEnrollId && (
                            <span className="inline-flex items-center gap-1 rounded bg-purple-50 text-purple-800 border border-purple-200 px-1.5 py-0.5 font-mono-num">
                              <Fingerprint className="w-2.5 h-2.5" />
                              ID {t.biometricEnrollId}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-bold bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                        <span className="text-slate-500">Attendance</span>
                        <span className="font-mono-num text-emerald-700">
                          {stats ? `${stats.pct}% (${stats.present}/${stats.total} days)` : 'No logs yet'}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingTeacher(t)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white py-2 text-[11px] font-black cursor-pointer"
                        >
                          <UserCircle2 className="w-3.5 h-3.5 text-[#e5a91f]" />
                          Profile
                        </button>
                        {t.phone && (
                          <>
                            <a
                              href={`tel:${t.phone}`}
                              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b]"
                              title={`Call ${t.phone}`}
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                              title="WhatsApp Teacher"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        {t.email && (
                          <a
                            href={`mailto:${t.email}`}
                            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                            title={`Email ${t.email}`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredTeachers.length > visibleLimit && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 24)}
                className="rounded-xl bg-white border border-slate-300 hover:bg-slate-50 px-5 py-2.5 text-xs font-black text-[#0b245b] cursor-pointer shadow-2xs"
              >
                Show More Teachers ({filteredTeachers.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Full Printable Student Profile Modal */}
      {viewingStudent && (
        <StudentProfileModal
          student={viewingStudent}
          results={results}
          attendance={attendance}
          settings={settings}
          hostel={hostel}
          studentFees={studentFees}
          onClose={() => setViewingStudent(null)}
          onEdit={() => {
            setViewingStudent(null);
            onOpenStudentsModule?.();
          }}
          onDelete={async (target) => {
            if (!onDeleteStudent) return;
            await onDeleteStudent(target.id);
            setViewingStudent(null);
          }}
          onExportExcel={(target) => {
            exportStudentsToExcel({
              students: [target],
              results,
              settings,
              scopeLabel: `${target.className}_${target.name}`,
            });
          }}
          onMakeResult={(target) => {
            setViewingStudent(null);
            onMakeResultForStudent?.(target);
          }}
          onViewResult={(_stu, stuResults, idx) => {
            const chosen = stuResults[idx];
            if (chosen && onEditResult) {
              setViewingStudent(null);
              onEditResult(chosen);
            }
          }}
          onOpenHostel={onOpenHostel}
          onPhotoUpdated={() => {
            void onRefreshData();
          }}
        />
      )}

      {/* Full Printable Teacher Profile Modal */}
      {viewingTeacher && (
        <TeacherProfileModal
          teacher={viewingTeacher}
          teacherAttendance={teacherAttendance}
          settings={settings}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setViewingTeacher(null)}
          onEdit={() => {
            setViewingTeacher(null);
            onOpenTeachersModule?.();
          }}
          onDelete={async (target) => {
            if (!onDeleteTeacher) return;
            await onDeleteTeacher(target.id);
            setViewingTeacher(null);
          }}
          onQuickSavePhoto={
            onSaveTeacher
              ? async (t, photoDataUrl) => {
                  await onSaveTeacher(t.id, {
                    name: t.name,
                    designation: t.designation,
                    specialization: t.specialization,
                    assignedClass: t.assignedClass,
                    phone: t.phone,
                    email: t.email,
                    qualification: t.qualification,
                    photoDataUrl,
                    teacherShiftStart: t.teacherShiftStart,
                    teacherShiftEnd: t.teacherShiftEnd,
                    biometricEnrollId: t.biometricEnrollId,
                    status: t.status,
                  });
                }
              : undefined
          }
        />
      )}

      {/* Full Printable Officer Profile Modal */}
      {viewingOfficer && (
        <OfficerProfileModal
          officer={viewingOfficer}
          settings={settings}
          canEdit={canManageStaffPhotos}
          onClose={() => setViewingOfficer(null)}
          onOpenStaffModule={onOpenStaffModule}
          onQuickSavePhoto={
            canManageStaffPhotos && viewingOfficer.staffId
              ? async (off, photoDataUrl) => {
                  if (!off.staffId) return;
                  await updateStaffAccountApi(off.staffId, { photoDataUrl });
                  await onRefreshData();
                }
              : undefined
          }
        />
      )}
    </div>
  );
};

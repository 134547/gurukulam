import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Camera,
  Check,
  Clock,
  FilePlus2,
  Lock,
  Pencil,
  Plus,
  ScanFace,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  AttendanceEntry,
  AttendanceRecord,
  AttendanceRosterStudent,
  AuthUser,
  DEFAULT_SECTIONS,
  DEFAULT_SUBJECT_NAMES,
  ExaminationRecord,
  getAllAvailableClasses,
  isWithinAttendanceWindow,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import { StudentImportModal } from './StudentImportModal';
import { TeacherFaceAttendance } from './TeacherFaceAttendance';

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

// ================= STUDENTS VIEW =================

interface StudentsViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onSaveStudent: (
    id: string | null,
    data: Omit<StudentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteStudent: (id: string, name: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
  onMakeResultForStudent: (student: StudentRecord) => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  authUser,
  students,
  classes,
  settings,
  onSaveStudent,
  onDeleteStudent,
  onRefreshData,
  onMakeResultForStudent,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [classFilter, setClassFilter] = useState(isSuperAdmin ? 'ALL' : authUser.assignedClass);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    className: isSuperAdmin ? 'CLASS 1' : authUser.assignedClass,
    section: 'A',
    rollNo: '',
    admissionNo: '',
    fatherName: '',
    motherName: '',
    phone: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    session: settings.defaultSession || '2026-27',
    status: 'Active' as 'Active' | 'Inactive',
  });

  const effectiveClassFilter = isSuperAdmin ? classFilter : authUser.assignedClass;
  const classOptions = useMemo(
    () => (isSuperAdmin ? getAllAvailableClasses(classes) : [authUser.assignedClass]),
    [classes, isSuperAdmin, authUser.assignedClass]
  );

  const filtered = useMemo(() => {
    return students
      .filter((s) => {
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
            s.fatherName.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const c = a.className.localeCompare(b.className, undefined, { numeric: true });
        if (c !== 0) return c;
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
      });
  }, [students, effectiveClassFilter, search]);

  const openNew = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      name: '',
      className: isSuperAdmin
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
      status: 'Active',
    });
    setShowForm(true);
  };

  const openEdit = (s: StudentRecord) => {
    setEditingId(s.id);
    setFormError(null);
    setForm({
      name: s.name,
      className: isSuperAdmin ? s.className : authUser.assignedClass,
      section: s.section,
      rollNo: s.rollNo,
      admissionNo: s.admissionNo,
      fatherName: s.fatherName,
      motherName: s.motherName,
      phone: s.phone,
      gender: s.gender,
      session: s.session,
      status: s.status,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.rollNo.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      await onSaveStudent(editingId, form);
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="sticky top-14 lg:top-0 z-20 -mx-5 sm:-mx-7 -mt-5 sm:-mt-7 px-5 sm:px-7 py-3.5 bg-[#f4f6fa]/95 backdrop-blur-sm border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Students</h1>
          <p className="text-sm text-slate-500">
            {students.length} enrolled {students.length === 1 ? 'student' : 'students'}
            {!isSuperAdmin ? ` in ${authUser.assignedClass}` : ''}
            {filtered.length !== students.length ? ` · Showing ${filtered.length}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, roll, father..."
              className="h-10 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
            />
          </div>
          {isSuperAdmin && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-medium focus:outline-none focus:border-[#0e2a82]"
            >
              <option value="ALL">All Classes</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-2 h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#0e2a82]" />
            Import Excel / PDF / Image
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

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
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
              <select
                value={form.className}
                disabled={!isSuperAdmin}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0e2a82] disabled:bg-slate-100"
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
                className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0e2a82]"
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
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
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
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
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
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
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
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
              <input
                type="text"
                maxLength={25}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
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
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0e2a82] text-white hover:bg-[#0b2166] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Update Student' : 'Save Student'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No students found. Add a student or import an Excel, PDF, or Image sheet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">Roll</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Class / Sec</th>
                  <th className="py-3 px-4">Admission No.</th>
                  <th className="py-3 px-4">Father&apos;s Name</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-[#0e2a82] tabular-nums">{s.rollNo}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {s.className} · {s.section}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {s.admissionNo || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{s.fatherName || '—'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          s.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onMakeResultForStudent(s)}
                          title="Create Result Card"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-50 text-[#0e2a82] hover:bg-blue-100 cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          Result
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="p-1.5 text-slate-500 hover:text-[#0e2a82] cursor-pointer"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteStudent(s.id, s.name)}
                          className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showImportModal && (
        <StudentImportModal
          authUser={authUser}
          classes={classes}
          onClose={() => setShowImportModal(false)}
          onImported={onRefreshData}
        />
      )}
    </div>
  );
};

// ================= TEACHERS VIEW =================

interface TeachersViewProps {
  authUser: AuthUser;
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onSaveTeacher: (
    id: string | null,
    data: Omit<TeacherRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteTeacher: (id: string, name: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  authUser,
  teachers,
  teacherAttendance,
  classes,
  settings,
  onSaveTeacher,
  onDeleteTeacher,
  onRefreshData,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [subTab, setSubTab] = useState<'directory' | 'face-attendance'>(
    isSuperAdmin ? 'directory' : 'face-attendance'
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    designation: 'Assistant Teacher',
    specialization: '',
    assignedClass: '',
    phone: '',
    email: '',
    qualification: '',
    photoDataUrl: '',
    status: 'Active' as 'Active' | 'On Leave' | 'Inactive',
  });

  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    try {
      const dataUrl = await resizePhotoToDataUrl(file, 480);
      setForm((prev) => ({ ...prev, photoDataUrl: dataUrl }));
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Teachers</h1>
          <p className="text-sm text-slate-500">
            Faculty directory, Super Admin photo registry, and live face-scan attendance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setSubTab('directory')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'directory'
                  ? 'bg-[#0e2a82] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Faculty Directory
            </button>
            <button
              type="button"
              onClick={() => setSubTab('face-attendance')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                subTab === 'face-attendance'
                  ? 'bg-[#0e2a82] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ScanFace className="w-3.5 h-3.5" />
              Face Attendance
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
                  status: 'Active',
                });
                setShowForm(true);
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Teacher
            </button>
          )}
        </div>
      </div>

      {subTab === 'face-attendance' ? (
        <TeacherFaceAttendance
          teachers={teachers}
          teacherAttendance={teacherAttendance}
          settings={settings}
          onUpdated={onRefreshData}
        />
      ) : (
        <>
          {!isSuperAdmin && (
            <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0e2a82] shrink-0" />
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
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0e2a82] text-white hover:bg-[#0b2166] cursor-pointer">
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
                    Assigned Class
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
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0e2a82] text-white cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Teacher'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            {teachers.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No teachers registered yet.
                {isSuperAdmin ? ' Click "Add Teacher" to register faculty with their photo.' : ''}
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
                      {isSuperAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teachers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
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
                              <div className="font-semibold text-slate-900">{t.name}</div>
                              <div className="text-xs text-slate-500">
                                {[t.qualification, t.specialization].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          </div>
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
                        {isSuperAdmin && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(t.id);
                                setPhotoError(null);
                                setForm({
                                  name: t.name,
                                  designation: t.designation,
                                  specialization: t.specialization,
                                  assignedClass: t.assignedClass,
                                  phone: t.phone,
                                  email: t.email,
                                  qualification: t.qualification,
                                  photoDataUrl: t.photoDataUrl || '',
                                  status: t.status,
                                });
                                setShowForm(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-[#0e2a82] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTeacher(t.id, t.name)}
                              className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

// ================= CLASSES VIEW =================

interface ClassesViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  students: StudentRecord[];
  results: ResultCardRecord[];
  onSaveClass: (
    id: string | null,
    data: Omit<SchoolClass, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteClass: (id: string, name: string) => Promise<void>;
}

export const ClassesView: React.FC<ClassesViewProps> = ({
  authUser,
  classes,
  students,
  results,
  onSaveClass,
  onDeleteClass,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    order: 1,
    sectionsText: 'A, B',
    classTeacher: '',
  });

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Classes</h1>
          <p className="text-sm text-slate-500">Academic classes, sections, and class teachers</p>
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
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Class
          </button>
        )}
      </div>

      {isSuperAdmin && showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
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
                maxLength={100}
                value={form.classTeacher}
                onChange={(e) => setForm({ ...form, classTeacher: e.target.value })}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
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
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0e2a82] text-white cursor-pointer"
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
            return (
              <div
                key={cls.id}
                className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">{cls.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sections: {cls.sections.join(', ')}
                      {cls.classTeacher ? ` · Teacher: ${cls.classTeacher}` : ''}
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cls.id);
                          setForm({
                            name: cls.name,
                            order: cls.order,
                            sectionsText: cls.sections.join(', '),
                            classTeacher: cls.classTeacher,
                          });
                          setShowForm(true);
                        }}
                        className="p-1.5 text-slate-500 hover:text-[#0e2a82] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClass(cls.id, cls.name)}
                        className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>{stuCount} Students</span>
                  <span>{resCount} Results</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// ================= ATTENDANCE VIEW (STUDENT ANY-CLASS + TEACHER FACE SCAN) =================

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
  onRefreshData,
}) => {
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

  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);
  const windowStatus = isWithinAttendanceWindow(
    settings.attendanceStartTime,
    settings.attendanceEndTime,
    settings.attendanceTimeEnabled
  );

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
  const canModifyNow = windowStatus.open || (authUser.role === 'super_admin' && editUnlocked);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Attendance</h1>
          <p className="text-sm text-slate-500">
            Any Class Admin can mark student attendance for any class · Teacher face-scan attendance
          </p>
        </div>

        <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setMode('students')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
              mode === 'students'
                ? 'bg-[#0e2a82] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Student Class Attendance
          </button>
          <button
            type="button"
            onClick={() => setMode('teachers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
              mode === 'teachers'
                ? 'bg-[#0e2a82] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanFace className="w-3.5 h-3.5" />
            Teacher Face Attendance
          </button>
        </div>
      </div>

      {mode === 'teachers' ? (
        <TeacherFaceAttendance
          teachers={teachers}
          teacherAttendance={teacherAttendance}
          settings={settings}
          onUpdated={onRefreshData}
        />
      ) : (
        <>
          {/* Live Attendance Time Window Banner */}
          <div
            className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${
              windowStatus.open
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-bold">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {windowStatus.open
                  ? 'Attendance Window is OPEN'
                  : 'Attendance Time Finished (OFF) — Attendance Closed'}
              </span>
            </div>
            <div className="text-xs font-semibold tabular-nums">
              Schedule: {settings.attendanceStartTime} – {settings.attendanceEndTime} · Now:{' '}
              {windowStatus.currentTime}
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-slate-200/80 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg font-mono-num"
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
            </div>

            <div className="flex items-center gap-2">
              {existingSheet && !editUnlocked ? (
                <button
                  type="button"
                  disabled={!windowStatus.open && authUser.role !== 'super_admin'}
                  onClick={() => setEditUnlocked(true)}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm font-bold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" />
                  Edit Attendance
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving || entries.length === 0 || !canModifyNow}
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer disabled:opacity-50"
                >
                  <CalendarCheck className="w-4 h-4" />
                  {saving
                    ? 'Saving...'
                    : existingSheet
                      ? 'Save Edited Attendance'
                      : 'Save Attendance'}
                </button>
              )}
            </div>
          </div>

          {existingSheet && !editUnlocked && (
            <div className="bg-blue-50 border border-blue-200 text-[#0e2a82] text-xs font-semibold px-4 py-2.5 rounded-lg flex items-center gap-2">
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
                      <td className="py-3 px-4 font-bold text-[#0e2a82] tabular-nums">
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
        </>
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
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    session: settings.defaultSession || '2026-27',
    examDate: '2027-03-15',
    classesScope: 'All Classes',
    status: 'Upcoming' as 'Upcoming' | 'Ongoing' | 'Completed',
  });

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Examinations</h1>
          <p className="text-sm text-slate-500">Schedule and track school examination terms</p>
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
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Schedule Exam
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
                          ? 'bg-[#0e2a82] text-white border-[#0e2a82]'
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
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0e2a82] text-white cursor-pointer"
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
                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs font-bold ${
                      exam.status === 'Completed'
                        ? 'text-emerald-700'
                        : exam.status === 'Ongoing'
                          ? 'text-[#0e2a82]'
                          : 'text-amber-700'
                    }`}
                  >
                    {exam.status}
                  </span>
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(exam.id);
                          setForm({
                            name: exam.name,
                            session: exam.session,
                            examDate: exam.examDate,
                            classesScope: exam.classesScope,
                            status: exam.status,
                          });
                          setShowForm(true);
                        }}
                        className="p-1.5 text-slate-500 hover:text-[#0e2a82] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteExam(exam.id, exam.name)}
                        className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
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
    </div>
  );
};

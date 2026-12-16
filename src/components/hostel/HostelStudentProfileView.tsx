import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Camera,
  Download,
  Edit3,
  Eye,
  FileText,
  IndianRupee,
  MessageCircle,
  Printer,
  Save,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { AuthUser, SchoolClass, SchoolSettings } from '../../types/school';
import { hasUserPermission } from '../../types/erp';
import {
  formatReadableShortDate,
  type HostelStudentDocument,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import {
  deleteHostelStudentDocumentApi,
  updateHostelStudentProfileApi,
  uploadHostelStudentDocumentApi,
} from '../../services/erpApiClient';
import {
  compressImageFileToDataUrl,
  downloadHostelProfilePdf,
  fmtInr,
  readDocumentFileToDataUrl,
  statusBadgeClass,
} from './hostelUiUtils';

interface HostelStudentProfileViewProps {
  authUser: AuthUser;
  summaries: StudentHostelSummary[];
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  classes: SchoolClass[];
  settings: SchoolSettings;
  onOpenLedger: (studentId: string) => void;
  onOpenCollectFee: (studentId: string) => void;
  onRefreshData: () => Promise<void>;
}

export const HostelStudentProfileView: React.FC<HostelStudentProfileViewProps> = ({
  authUser,
  summaries,
  selectedStudentId,
  onSelectStudent,
  classes,
  settings,
  onOpenLedger,
  onOpenCollectFee,
  onRefreshData,
}) => {
  const canEdit =
    authUser.role === 'super_admin' ||
    authUser.isDirectorOrPrincipal ||
    hasUserPermission(authUser, 'edit');
  const canDelete =
    authUser.role === 'super_admin' ||
    authUser.isDirectorOrPrincipal ||
    hasUserPermission(authUser, 'delete');

  const summary = useMemo(
    () => summaries.find((s) => s.studentId === selectedStudentId) || summaries[0] || null,
    [summaries, selectedStudentId]
  );

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [previewDoc, setPreviewDoc] = useState<HostelStudentDocument | null>(null);

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<HostelStudentDocument['category']>('Identity Document');

  const [form, setForm] = useState<Record<string, string>>({});

  const startEdit = () => {
    if (!summary) return;
    const stu = summary.student;
    const prof = summary.profile;
    const alloc = summary.latestAllocation;
    setForm({
      name: stu?.name || alloc?.studentName || '',
      admissionNo: stu?.admissionNo || '',
      className: stu?.className || alloc?.className || '',
      section: stu?.section || alloc?.section || 'A',
      rollNo: stu?.rollNo || alloc?.rollNo || '',
      gender: stu?.gender || 'Male',
      dob: prof?.dob || '',
      bloodGroup: prof?.bloodGroup || '',
      admissionDate: prof?.admissionDate || alloc?.admittedOn || '',
      studentPhone: prof?.studentPhone || '',
      address: prof?.address || '',
      state: prof?.state || '',
      district: prof?.district || '',
      villageCity: prof?.villageCity || '',
      fatherName: stu?.fatherName || '',
      motherName: stu?.motherName || '',
      guardianName: prof?.guardianName || '',
      phone: stu?.phone || alloc?.guardianPhone || '',
      altPhone: prof?.altPhone || '',
      emergencyPhone: prof?.emergencyPhone || '',
      parentAddress: prof?.parentAddress || '',
      academicYear: prof?.academicYear || stu?.session || settings.defaultSession || '2026-27',
      hostelName: alloc?.hostelName || alloc?.wingBlock || '',
      roomNo: alloc?.roomNo || '',
      bedNo: alloc?.bedNo || '',
      photoDataUrl: prof?.photoDataUrl || '',
    });
    setEditing(true);
    setError('');
    setSuccess('');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 420, 0.84);
      setForm((prev) => ({ ...prev, photoDataUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process photo.');
    }
  };

  const handleQuickPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !summary) return;
    setError('');
    setSuccess('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 420, 0.84);
      await updateHostelStudentProfileApi(summary.studentId, { photoDataUrl: dataUrl });
      await onRefreshData();
      setSuccess('Student photograph updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update photograph.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateHostelStudentProfileApi(summary.studentId, form);
      await onRefreshData();
      setEditing(false);
      setSuccess('Student digital profile saved cleanly (all financial history preserved).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !summary) return;
    setUploadingDoc(true);
    setError('');
    setSuccess('');
    try {
      const dataUrl = await readDocumentFileToDataUrl(file);
      await uploadHostelStudentDocumentApi(summary.studentId, {
        title: docTitle.trim() || file.name,
        category: docCategory,
        fileName: file.name,
        dataUrl,
      });
      setDocTitle('');
      await onRefreshData();
      setSuccess(`Document "${file.name}" uploaded to student profile.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload document.');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!summary) return;
    setError('');
    try {
      await deleteHostelStudentDocumentApi(summary.studentId, docId);
      await onRefreshData();
      setSuccess('Document removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove document.');
    }
  };

  if (summaries.length === 0 || !summary) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
        No hostel students found yet. Admit a student from <strong>Add Hostel Student</strong> to view their complete digital profile.
      </div>
    );
  }

  const stu = summary.student;
  const prof = summary.profile;
  const alloc = summary.latestAllocation;
  const photoUrl = prof?.photoDataUrl;

  return (
    <div className="space-y-5">
      {/* Selector & Quick Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-sm print:hidden">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500 shrink-0">
            Student Profile:
          </label>
          <select
            value={summary.studentId}
            onChange={(e) => {
              setEditing(false);
              onSelectStudent(e.target.value);
            }}
            className="w-full max-w-md rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[#0B245B] focus:outline-none"
          >
            {summaries.map((s) => (
              <option key={s.studentId} value={s.studentId}>
                {s.student?.name || s.latestAllocation?.studentName} • {s.student?.admissionNo || 'No Adm#'} • Room{' '}
                {s.latestAllocation?.roomNo || '—'} ({s.activeAllocation ? 'Active' : 'Left'})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !editing && (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#133378]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Profile
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenLedger(summary.studentId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Fee Ledger
          </button>
          <button
            type="button"
            onClick={() => onOpenCollectFee(summary.studentId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <IndianRupee className="h-3.5 w-3.5" />
            Collect Fee
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => downloadHostelProfilePdf(summary, settings)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-700">
          {success}
        </div>
      )}

      {/* Prominent Student Hero Banner with Photograph */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B245B] via-[#133378] to-[#1D4ED8] text-white p-5 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="relative group shrink-0">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={stu?.name || 'Student'}
                className="h-28 w-28 sm:h-32 sm:w-32 rounded-2xl object-cover border-4 border-amber-300 shadow-lg bg-white"
              />
            ) : (
              <div className="h-28 w-28 sm:h-32 sm:w-32 rounded-2xl bg-white/15 border-4 border-amber-300/80 flex flex-col items-center justify-center text-white">
                <User className="h-12 w-12 opacity-80" />
                <span className="text-[10px] mt-1 font-semibold">No Photo</span>
              </div>
            )}
            {canEdit && (
              <label className="absolute bottom-1.5 right-1.5 cursor-pointer rounded-lg bg-amber-400 p-1.5 text-slate-950 shadow hover:bg-amber-300 print:hidden">
                <Camera className="h-4 w-4" />
                <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleQuickPhotoUpload} />
              </label>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {stu?.name || alloc?.studentName}
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                  alloc?.status === 'Active'
                    ? 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40'
                    : 'bg-slate-500/30 text-slate-100 border-slate-300/40'
                }`}
              >
                {alloc?.status === 'Active' ? 'Active Resident' : 'Vacated / Left'}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusBadgeClass(
                  summary.overallStatus
                )}`}
              >
                Fee: {summary.overallStatus}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-blue-100">
              <span>Adm No: <strong className="text-white">{stu?.admissionNo || '—'}</strong></span>
              <span>Class: <strong className="text-white">{stu?.className || alloc?.className} ({stu?.section || alloc?.section || 'A'})</strong></span>
              <span>Room: <strong className="text-white">{alloc?.roomNo || '—'} • {alloc?.bedNo || '—'}</strong></span>
              <span>Hostel Joined: <strong className="text-white">{formatReadableShortDate(alloc?.admittedOn)}</strong></span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-[10px] uppercase text-blue-200">Monthly Fee</div>
                <div className="text-sm font-extrabold">{fmtInr(summary.monthlyFee)}</div>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-[10px] uppercase text-blue-200">Total Paid</div>
                <div className="text-sm font-extrabold text-emerald-300">{fmtInr(summary.totalPaid)}</div>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-[10px] uppercase text-blue-200">Pending Balance</div>
                <div className="text-sm font-extrabold text-amber-300">{fmtInr(summary.totalPending)}</div>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-[10px] uppercase text-blue-200">Next Cycle Date</div>
                <div className="text-sm font-extrabold">{formatReadableShortDate(summary.nextFeeDate)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Mode Form */}
      {editing ? (
        <form onSubmit={handleSaveProfile} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-[#0B245B]">Edit Complete Student Profile (Linked to Common School DB)</h3>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700">Student Full Name *</label>
              <input
                value={form.name || ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Admission Number</label>
              <input
                value={form.admissionNo || ''}
                onChange={(e) => setForm({ ...form, admissionNo: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Date of Birth</label>
              <input
                type="date"
                value={form.dob || ''}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Gender</label>
              <select
                value={form.gender || 'Male'}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Blood Group</label>
              <input
                value={form.bloodGroup || ''}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                placeholder="e.g. O+"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">School Admission Date</label>
              <input
                type="date"
                value={form.admissionDate || ''}
                onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Class</label>
              <select
                value={form.className || ''}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                {form.className && !classes.some((c) => c.name === form.className) && (
                  <option value={form.className}>{form.className}</option>
                )}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Section</label>
              <input
                value={form.section || ''}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Academic Year</label>
              <input
                value={form.academicYear || ''}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Father&apos;s Name</label>
              <input
                value={form.fatherName || ''}
                onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Mother&apos;s Name</label>
              <input
                value={form.motherName || ''}
                onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Guardian&apos;s Name</label>
              <input
                value={form.guardianName || ''}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Parent Mobile Number</label>
              <input
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Alternative Mobile</label>
              <input
                value={form.altPhone || ''}
                onChange={(e) => setForm({ ...form, altPhone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Emergency Contact</label>
              <input
                value={form.emergencyPhone || ''}
                onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Student Contact (Optional)</label>
              <input
                value={form.studentPhone || ''}
                onChange={(e) => setForm({ ...form, studentPhone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Village / City</label>
              <input
                value={form.villageCity || ''}
                onChange={(e) => setForm({ ...form, villageCity: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">District</label>
              <input
                value={form.district || ''}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">State</label>
              <input
                value={form.state || ''}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700">Full Address</label>
              <input
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700">Complete Parent Address</label>
              <input
                value={form.parentAddress || ''}
                onChange={(e) => setForm({ ...form, parentAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Student Photograph</label>
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={handlePhotoUpload}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:font-semibold file:text-[#0B245B]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-5 py-2 text-xs font-bold text-white hover:bg-[#133378] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Student Profile'}
            </button>
          </div>
        </form>
      ) : (
        /* Structured 4-Card Profile Display */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Personal Information */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B245B] border-b border-slate-100 pb-2.5 mb-3">
              Personal Information
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div><dt className="text-slate-500">Full Name</dt><dd className="font-semibold text-slate-900">{stu?.name || alloc?.studentName || '—'}</dd></div>
              <div><dt className="text-slate-500">Admission Number</dt><dd className="font-semibold text-slate-900">{stu?.admissionNo || '—'}</dd></div>
              <div><dt className="text-slate-500">Date of Birth</dt><dd className="font-semibold text-slate-900">{prof?.dob ? formatReadableShortDate(prof.dob) : '—'}</dd></div>
              <div><dt className="text-slate-500">Gender</dt><dd className="font-semibold text-slate-900">{stu?.gender || '—'}</dd></div>
              <div><dt className="text-slate-500">Blood Group</dt><dd className="font-semibold text-slate-900">{prof?.bloodGroup || '—'}</dd></div>
              <div><dt className="text-slate-500">Admission Date</dt><dd className="font-semibold text-slate-900">{prof?.admissionDate ? formatReadableShortDate(prof.admissionDate) : '—'}</dd></div>
              <div><dt className="text-slate-500">Student Contact</dt><dd className="font-semibold text-slate-900">{prof?.studentPhone || '—'}</dd></div>
              <div><dt className="text-slate-500">Village / City</dt><dd className="font-semibold text-slate-900">{prof?.villageCity || '—'}</dd></div>
              <div><dt className="text-slate-500">District</dt><dd className="font-semibold text-slate-900">{prof?.district || '—'}</dd></div>
              <div><dt className="text-slate-500">State</dt><dd className="font-semibold text-slate-900">{prof?.state || '—'}</dd></div>
              <div className="col-span-2"><dt className="text-slate-500">Full Address</dt><dd className="font-semibold text-slate-900">{prof?.address || '—'}</dd></div>
            </dl>
          </div>

          {/* Parent & Guardian Information */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B245B] border-b border-slate-100 pb-2.5 mb-3">
              Parent & Guardian Information
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div><dt className="text-slate-500">Father&apos;s Name</dt><dd className="font-semibold text-slate-900">{stu?.fatherName || '—'}</dd></div>
              <div><dt className="text-slate-500">Mother&apos;s Name</dt><dd className="font-semibold text-slate-900">{stu?.motherName || '—'}</dd></div>
              <div><dt className="text-slate-500">Guardian&apos;s Name</dt><dd className="font-semibold text-slate-900">{prof?.guardianName || stu?.fatherName || '—'}</dd></div>
              <div><dt className="text-slate-500">Parent Mobile Number</dt><dd className="font-semibold text-slate-900">{stu?.phone || alloc?.guardianPhone || '—'}</dd></div>
              <div><dt className="text-slate-500">Alternative Mobile</dt><dd className="font-semibold text-slate-900">{prof?.altPhone || '—'}</dd></div>
              <div><dt className="text-slate-500">Emergency Contact</dt><dd className="font-semibold text-slate-900">{prof?.emergencyPhone || '—'}</dd></div>
              <div className="col-span-2"><dt className="text-slate-500">Complete Parent Address</dt><dd className="font-semibold text-slate-900">{prof?.parentAddress || prof?.address || '—'}</dd></div>
            </dl>
          </div>

          {/* Academic Information */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B245B] border-b border-slate-100 pb-2.5 mb-3">
              Academic Information (Unified School Record)
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div><dt className="text-slate-500">Class</dt><dd className="font-semibold text-slate-900">{stu?.className || alloc?.className || '—'}</dd></div>
              <div><dt className="text-slate-500">Section</dt><dd className="font-semibold text-slate-900">{stu?.section || alloc?.section || 'A'}</dd></div>
              <div><dt className="text-slate-500">Roll Number</dt><dd className="font-semibold text-slate-900">{stu?.rollNo || alloc?.rollNo || '—'}</dd></div>
              <div><dt className="text-slate-500">Academic Year</dt><dd className="font-semibold text-slate-900">{prof?.academicYear || stu?.session || '—'}</dd></div>
              <div><dt className="text-slate-500">School Admission Details</dt><dd className="font-semibold text-slate-900">{stu?.admissionNo || 'Linked'}</dd></div>
              <div><dt className="text-slate-500">Student Status</dt><dd className="font-semibold text-emerald-700">{stu?.status || 'Active'}</dd></div>
            </dl>
          </div>

          {/* Hostel Information */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B245B] border-b border-slate-100 pb-2.5 mb-3">
              Hostel Residence Information
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div><dt className="text-slate-500">Hostel Name / Block</dt><dd className="font-semibold text-slate-900">{alloc?.hostelName || alloc?.wingBlock || '—'}</dd></div>
              <div><dt className="text-slate-500">Room Number</dt><dd className="font-semibold text-slate-900">{alloc?.roomNo || '—'}</dd></div>
              <div><dt className="text-slate-500">Bed Number</dt><dd className="font-semibold text-slate-900">{alloc?.bedNo || '—'}</dd></div>
              <div><dt className="text-slate-500">Hostel Joining Date</dt><dd className="font-semibold text-slate-900">{formatReadableShortDate(alloc?.admittedOn)}</dd></div>
              <div><dt className="text-slate-500">Monthly Hostel Fee</dt><dd className="font-bold text-[#0B245B]">{fmtInr(summary.monthlyFee)}</dd></div>
              <div><dt className="text-slate-500">Hostel Status</dt><dd className="font-semibold text-slate-900">{alloc?.status || '—'}</dd></div>
              {alloc?.vacatedOn && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Hostel Leaving Date & Reason</dt>
                  <dd className="font-semibold text-rose-700">
                    {formatReadableShortDate(alloc.vacatedOn)} {alloc.leavingReason ? `— ${alloc.leavingReason}` : ''}
                  </dd>
                </div>
              )}
              <div className="col-span-2">
                <dt className="text-slate-500">Admission Cycle History</dt>
                <dd className="font-medium text-slate-700 mt-0.5">
                  {summary.allAllocations.length} admission cycle(s) recorded
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Document Management (JPG, JPEG, PNG, PDF) */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B245B]">Student Document Management</h3>
            <p className="text-xs text-slate-500">Upload & view Photographs, Admission Documents, Identity Documents & PDFs (JPG, JPEG, PNG, PDF).</p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as HostelStudentDocument['category'])}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="Photograph">Photograph</option>
                <option value="Admission Document">Admission Document</option>
                <option value="Identity Document">Identity Document</option>
                <option value="Other">Other Document</option>
              </select>
              <input
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Document title..."
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs w-40"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B245B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#133378]">
                <Upload className="h-3.5 w-3.5" />
                {uploadingDoc ? 'Uploading...' : 'Upload File'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  disabled={uploadingDoc}
                  onChange={handleDocumentUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>

        {(prof?.documents || []).length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            No documents uploaded for this student yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(prof?.documents || []).map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:border-[#0B245B]/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {doc.mimeType.startsWith('image/') ? (
                    <img src={doc.dataUrl} alt={doc.title} className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0" />
                  ) : (
                    <div className="h-11 w-11 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{doc.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{doc.category} • {doc.uploadedAt}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="rounded-lg p-1.5 text-[#0B245B] hover:bg-blue-50"
                    title="View Document"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <a
                    href={doc.dataUrl}
                    download={doc.fileName}
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                    title="Download"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteDocument(doc.id)}
                      className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Delete Document"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reminder History in Student Profile */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <MessageCircle className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-[#0B245B]">Fee Reminder History ({summary.reminders.length})</h3>
        </div>
        {summary.reminders.length === 0 ? (
          <p className="text-xs text-slate-500">No fee reminders logged for this student yet.</p>
        ) : (
          <div className="space-y-2">
            {summary.reminders.slice(0, 10).map((rem) => (
              <div key={rem.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {rem.channel} • Pending: {fmtInr(rem.pendingAmount)}
                  </span>
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[11px] font-semibold">
                    {rem.deliveryStatus}
                  </span>
                </div>
                <p className="text-slate-600 mt-1">{rem.message}</p>
                <div className="text-[11px] text-slate-400 mt-1">
                  Logged by {rem.sentBy} on {rem.sentAt} ({rem.phone})
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <div className="text-sm font-bold text-slate-900">{previewDoc.title}</div>
                <div className="text-xs text-slate-500">{previewDoc.category} • {previewDoc.fileName}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-50">
              {previewDoc.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewDoc.dataUrl}
                  title={previewDoc.title}
                  className="w-full h-[65vh] rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewDoc.dataUrl}
                  alt={previewDoc.title}
                  className="max-h-[65vh] rounded-lg object-contain shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

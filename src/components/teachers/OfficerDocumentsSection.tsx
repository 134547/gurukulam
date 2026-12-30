import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { AuthUser } from '../../types/school';
import {
  OFFICER_DOCUMENT_CATEGORIES,
  TEACHER_HIGHEST_QUALIFICATIONS,
  type OfficerDocSummaryItem,
  type OfficerDocumentCategory,
  type TeacherDocsOverviewPayload,
  type TeacherDocumentRecord,
} from '../../types/teacherDocs';
import {
  saveTeacherQualificationApi,
  uploadTeacherDocumentApi,
} from '../../services/teacherDocsApiClient';

interface OfficerDocumentsSectionProps {
  currentUser: AuthUser;
  overview: TeacherDocsOverviewPayload;
  canManageDocs: boolean;
  onRefresh: () => Promise<void>;
  onPreview: (doc: TeacherDocumentRecord) => Promise<void>;
  onDownload: (doc: TeacherDocumentRecord) => Promise<void>;
  onVerify: (doc: TeacherDocumentRecord) => Promise<void>;
  onDelete: (doc: TeacherDocumentRecord) => Promise<void>;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const OfficerDocumentsSection: React.FC<OfficerDocumentsSectionProps> = ({
  currentUser,
  overview,
  canManageDocs,
  onRefresh,
  onPreview,
  onDownload,
  onVerify,
  onDelete,
  onNotice,
  onError,
}) => {
  const summaries = overview.officerSummaries || [];
  const allDocs = overview.officerDocuments || [];
  const stats = overview.officerStats || {
    totalOfficers: summaries.length,
    totalDocuments: allDocs.length,
    verifiedDocuments: allDocs.filter((d) => d.verified).length,
    officersWithDocs: summaries.filter((s) => s.documentCount > 0).length,
    activeOfficers: summaries.filter((s) => s.status === 'Active').length,
  };

  const [selectedOfficerId, setSelectedOfficerId] = useState<string>(
    overview.matchedOfficerId || summaries[0]?.officerId || ''
  );
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Upload form state
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadCategory, setUploadCategory] = useState<OfficerDocumentCategory>(
    'Appointment / Joining Letter'
  );
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAuthority, setUploadAuthority] = useState('');
  const [uploadYear, setUploadYear] = useState('');
  const [uploadRefNo, setUploadRefNo] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadDataUrl, setUploadDataUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  // Officer profile details form state (stored in teacher_qualification_profiles keyed by officer:<id>)
  const [qHighest, setQHighest] = useState('');
  const [qDegree, setQDegree] = useState('');
  const [qExp, setQExp] = useState('');
  const [qDepartment, setQDepartment] = useState('');
  const [qResponsibility, setQResponsibility] = useState('');
  const [qNotes, setQNotes] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (summaries.length === 0) return;
    if (!selectedOfficerId || !summaries.some((s) => s.officerId === selectedOfficerId)) {
      setSelectedOfficerId(overview.matchedOfficerId || summaries[0].officerId);
    }
  }, [summaries, selectedOfficerId, overview.matchedOfficerId]);

  const activeSummary: OfficerDocSummaryItem | null = useMemo(
    () => summaries.find((s) => s.officerId === selectedOfficerId) || null,
    [summaries, selectedOfficerId]
  );

  useEffect(() => {
    if (!activeSummary) return;
    const p = activeSummary.profile;
    setQHighest(p?.highestQualification || '');
    setQDegree(p?.degreeDetails || '');
    setQExp(p?.experienceYears || '');
    setQDepartment(p?.classesTaught || activeSummary.department || '');
    setQResponsibility(p?.subjectsTaught || activeSummary.designation || '');
    setQNotes(p?.notes || '');
  }, [activeSummary]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocs.filter((d) => {
      if (selectedOfficerId && overview.isAdmin && d.teacherId !== selectedOfficerId) {
        return false;
      }
      if (catFilter !== 'ALL' && d.category !== catFilter) return false;
      if (!q) return true;
      return `${d.title} ${d.category} ${d.teacherName} ${d.institutionOrBoard} ${d.passingYear} ${d.gradeOrPercentage} ${d.fileName}`
        .toLowerCase()
        .includes(q);
    });
  }, [allDocs, selectedOfficerId, overview.isAdmin, catFilter, search]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
    const isImage =
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
    if (!isPdf && !isImage) {
      onError('Only PDF, JPG, PNG, or WebP files are allowed.');
      return;
    }
    if (isPdf && file.size > 2_500_000) {
      onError('PDF document must be smaller than 2.5 MB.');
      return;
    }
    if (isImage && file.size > 10_000_000) {
      onError('Image file must be smaller than 10 MB.');
      return;
    }

    if (isImage) {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || img.width;
          const srcH = img.naturalHeight || img.height;
          const maxDim = 1500;
          const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(srcW * scale));
          canvas.height = Math.max(1, Math.round(srcH * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let compressed = canvas.toDataURL('image/jpeg', 0.82);
          if (compressed.length > 2_400_000) {
            compressed = canvas.toDataURL('image/jpeg', 0.65);
          }
          setUploadDataUrl(compressed);
          setUploadFileName(file.name.replace(/\.[^.]+$/, '') + '.jpg');
          onError(null);
        } catch {
          const reader = new FileReader();
          reader.onload = () => {
            const result = typeof reader.result === 'string' ? reader.result : '';
            if (result) {
              setUploadDataUrl(result);
              setUploadFileName(file.name);
              onError(null);
            }
          };
          reader.readAsDataURL(file);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        onError('Could not read the selected image file.');
      };
      img.src = objectUrl;
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setUploadDataUrl(result);
        setUploadFileName(file.name);
        onError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSummary) {
      onError('Please select an officer first.');
      return;
    }
    if (!uploadDataUrl) {
      onError('Please select a PDF or image document file to upload.');
      return;
    }
    setUploading(true);
    onError(null);
    onNotice(null);
    try {
      await uploadTeacherDocumentApi({
        teacherId: activeSummary.officerId,
        category: uploadCategory,
        title: uploadTitle.trim() || uploadCategory,
        institutionOrBoard: uploadAuthority.trim(),
        passingYear: uploadYear.trim(),
        gradeOrPercentage: uploadRefNo.trim(),
        fileName: uploadFileName || 'officer_document.pdf',
        fileDataUrl: uploadDataUrl,
        notes: uploadNotes.trim(),
      });
      setUploadTitle('');
      setUploadAuthority('');
      setUploadYear('');
      setUploadRefNo('');
      setUploadNotes('');
      setUploadFileName('');
      setUploadDataUrl('');
      if (fileRef.current) fileRef.current.value = '';
      onNotice(`${activeSummary.officerName} ka officer document successfully save ho gaya!`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSummary) return;
    setSavingProfile(true);
    onError(null);
    onNotice(null);
    try {
      await saveTeacherQualificationApi(activeSummary.officerId, {
        highestQualification: qHighest.trim(),
        degreeDetails: qDegree.trim(),
        pgDetails: '',
        teachingCertDetails: '',
        experienceYears: qExp.trim(),
        classesTaught: qDepartment.trim(),
        subjectsTaught: qResponsibility.trim(),
        specialization: activeSummary.designation,
        notes: qNotes.trim(),
      });
      onNotice(`${activeSummary.officerName} ka officer profile detail save ho gaya!`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save officer details.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Officer KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-[#0b245b]" /> Officers
          </div>
          <div className="font-display text-2xl font-black text-[#0b245b] mt-1">
            {stats.totalOfficers}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-blue-600" /> Total Docs
          </div>
          <div className="font-display text-2xl font-black text-blue-700 mt-1">
            {stats.totalDocuments}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Verified
          </div>
          <div className="font-display text-2xl font-black text-emerald-700 mt-1">
            {stats.verifiedDocuments}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
            <FileCheck2 className="w-3.5 h-3.5 text-amber-600" /> Uploaded For
          </div>
          <div className="font-display text-2xl font-black text-amber-600 mt-1">
            {stats.officersWithDocs}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
            <Briefcase className="w-3.5 h-3.5 text-indigo-600" /> Active Officers
          </div>
          <div className="font-display text-2xl font-black text-indigo-700 mt-1">
            {stats.activeOfficers}
          </div>
        </div>
      </div>

      {/* Officers Directory & Documents Matrix */}
      <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-black text-[#0b245b]">
              Officer Documents Directory (Principal, Vice Principal, Director, Admin &amp; All Office Roles)
            </h3>
            <p className="text-[11px] text-stone-500">
              {canManageDocs
                ? 'Kisi bhi officer par click karke unke Appointment Letter, ID Proof, Certificates upload, verify ya delete karein.'
                : 'Apne uploaded official documents yahan dekh aur download kar sakte hain.'}
            </p>
          </div>
        </div>

        {summaries.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-500">
            No officer profiles found yet. Staff &amp; Roles section me Principal, Vice Principal, Director ya Admin add karein.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-stone-200 text-left text-[11px] font-bold text-stone-500">
                  <th className="px-4 py-2.5">Officer</th>
                  <th className="px-3 py-2.5">Role / Designation</th>
                  <th className="px-3 py-2.5">Department</th>
                  <th className="px-3 py-2.5">Qualification</th>
                  <th className="px-3 py-2.5 text-center">Documents</th>
                  <th className="px-4 py-2.5 text-right">Select</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {summaries.map((s) => {
                  const active = s.officerId === selectedOfficerId;
                  return (
                    <tr
                      key={s.officerId}
                      onClick={() => setSelectedOfficerId(s.officerId)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-amber-50/80' : 'hover:bg-stone-50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.officerName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-[#0b245b]">{s.officerName}</div>
                            <div className="text-[10px] text-stone-500">
                              {s.employeeId ? `ID: ${s.employeeId}` : s.username ? `@${s.username}` : s.status}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-stone-800">
                        {s.designation}
                        {s.isSuperOfficer && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-black uppercase">
                            Executive
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-stone-600">
                        {s.profile?.classesTaught || s.department || '—'}
                      </td>
                      <td className="px-3 py-3 text-stone-700">
                        {s.profile?.highestQualification || 'Not set'}
                        {s.profile?.experienceYears && (
                          <div className="text-[10px] text-stone-500">
                            Exp: {s.profile.experienceYears}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-[#0b245b] font-bold text-[11px]">
                          {s.documentCount} ({s.verifiedCount} verified)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                            active
                              ? 'bg-[#0b245b] text-white'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                          }`}
                        >
                          {active ? 'Selected' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload & Officer Details Forms (Super Admin / Principal / Director Only) */}
      {canManageDocs ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Upload Officer Document Form */}
          <form
            onSubmit={handleUpload}
            className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3.5 shadow-2xs"
          >
            <div>
              <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#e5a91f]" />
                Upload Officer Document
              </h3>
              <p className="text-[11px] text-stone-500">
                Uploading for:{' '}
                <strong className="text-[#0b245b]">
                  {activeSummary ? `${activeSummary.officerName} (${activeSummary.designation})` : currentUser.name}
                </strong>{' '}
                (PDF, JPG, PNG, WebP — max 2.5 MB)
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Document Category *
                </label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as OfficerDocumentCategory)}
                  className="w-full h-10 px-3 text-xs bg-white border border-stone-300 rounded-xl font-semibold text-[#0b245b]"
                >
                  {OFFICER_DOCUMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. Principal Appointment Letter"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Issuing Authority
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={uploadAuthority}
                  onChange={(e) => setUploadAuthority(e.target.value)}
                  placeholder="Trust / Board / Govt"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Issue Year / Date
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={uploadYear}
                  onChange={(e) => setUploadYear(e.target.value)}
                  placeholder="e.g. 2024"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Doc / Ref No.
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={uploadRefNo}
                  onChange={(e) => setUploadRefNo(e.target.value)}
                  placeholder="e.g. REF-102"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                Select File (PDF / Image) *
              </label>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={handleFilePick}
                className="w-full text-xs border border-dashed border-[#0b245b]/40 rounded-xl p-2.5 bg-amber-50/40 cursor-pointer"
              />
              {uploadFileName && (
                <p className="text-[11px] font-bold text-emerald-700 mt-1">
                  Selected: {uploadFileName}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                maxLength={320}
                value={uploadNotes}
                onChange={(e) => setUploadNotes(e.target.value)}
                placeholder="Verification remarks or document details..."
                className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={uploading || !uploadDataUrl || !activeSummary}
              className="w-full h-11 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-[#e5a91f]" />
              {uploading ? 'Uploading...' : 'Upload Officer Document'}
            </button>
          </form>

          {/* Officer Profile Details Form */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3.5 shadow-2xs"
          >
            <div>
              <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#1d4ed8]" />
                Officer Profile &amp; Official Details
              </h3>
              <p className="text-[11px] text-stone-500">
                {activeSummary
                  ? `Editing official details for ${activeSummary.officerName} (${activeSummary.designation})`
                  : 'Select an officer above to update details.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Highest Qualification
                </label>
                <select
                  value={qHighest}
                  onChange={(e) => setQHighest(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-white border border-stone-300 rounded-xl font-semibold text-[#0b245b]"
                >
                  <option value="">Select qualification...</option>
                  {TEACHER_HIGHEST_QUALIFICATIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Total Experience
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={qExp}
                  onChange={(e) => setQExp(e.target.value)}
                  placeholder="e.g. 12 Years"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                Degree / Appointment / Authorization Details
              </label>
              <input
                type="text"
                maxLength={240}
                value={qDegree}
                onChange={(e) => setQDegree(e.target.value)}
                placeholder="e.g. M.Ed, Trust Appointed Principal since 2021"
                className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Department / Scope
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={qDepartment}
                  onChange={(e) => setQDepartment(e.target.value)}
                  placeholder="e.g. School & Hostel"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700 mb-1">
                  Official Responsibilities
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={qResponsibility}
                  onChange={(e) => setQResponsibility(e.target.value)}
                  placeholder="e.g. Administration, Approvals"
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700 mb-1">
                Additional Remarks
              </label>
              <input
                type="text"
                maxLength={400}
                value={qNotes}
                onChange={(e) => setQNotes(e.target.value)}
                placeholder="Joining remarks, tenure, or authorization notes..."
                className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile || !activeSummary}
              className="w-full h-11 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingProfile ? 'Saving...' : 'Save Officer Profile Details'}
            </button>
          </form>
        </div>
      ) : (
        <div className="rounded-3xl bg-amber-50/90 border border-amber-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#0b245b]">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              Read-Only Access (View &amp; Download Only)
            </div>
            <p className="text-xs text-stone-700 leading-relaxed">
              Sirf <strong>Super Admin, Director ya Principal</strong> hi officer documents upload, verify ya delete kar sakte hain.
              Aap apne uploaded official documents yahan dekh aur download kar sakte hain.
            </p>
          </div>
          {activeSummary && (
            <div className="rounded-2xl bg-white border border-amber-200 px-4 py-3 text-xs space-y-1 w-full sm:w-auto sm:shrink-0 sm:min-w-[220px]">
              <div className="font-extrabold text-[#0b245b]">{activeSummary.officerName}</div>
              <div className="text-stone-600">
                Role: <strong>{activeSummary.designation}</strong>
              </div>
              <div className="text-stone-600">
                Dept: <strong>{activeSummary.department}</strong>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Uploaded Officer Documents List */}
      <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs">
        <div className="px-4 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-black text-[#0b245b]">
            Uploaded Officer Documents ({filteredDocs.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title / ref / authority..."
                className="h-9 sm:h-8 pl-8 pr-2.5 text-xs border border-stone-200 rounded-lg w-full sm:w-52"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="h-9 sm:h-8 px-2 text-xs font-bold border border-stone-200 rounded-lg text-[#0b245b] flex-1 sm:flex-none"
            >
              <option value="ALL">All Categories</option>
              {OFFICER_DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="py-12 text-center text-xs text-stone-500">
            {canManageDocs
              ? 'Abhi is officer ke liye koi document upload nahi hua hai. Upar form se Appointment Letter, ID Proof ya certificates upload karein.'
              : 'Abhi aapke liye koi officer document upload nahi hua hai.'}
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filteredDocs.map((doc) => (
              <div
                key={doc.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#0b245b]">{doc.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-[#0b245b] text-[10px] font-bold">
                      {doc.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        doc.verified
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {doc.verified ? 'Verified' : 'Pending Review'}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500 flex flex-wrap gap-2">
                    <span>
                      Officer: <strong>{doc.teacherName}</strong>
                    </span>
                    {doc.institutionOrBoard && <span>• {doc.institutionOrBoard}</span>}
                    {doc.passingYear && <span>• Year {doc.passingYear}</span>}
                    {doc.gradeOrPercentage && <span>• Ref: {doc.gradeOrPercentage}</span>}
                    <span>• {formatFileSize(doc.fileSize)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void onPreview(doc)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDownload(doc)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                  {canManageDocs && (
                    <button
                      type="button"
                      onClick={() => void onVerify(doc)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                        doc.verified
                          ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {doc.verified ? 'Unverify' : 'Verify'}
                    </button>
                  )}
                  {canManageDocs &&
                    (confirmDeleteId === doc.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDelete(doc);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Confirm?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer inline-flex items-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

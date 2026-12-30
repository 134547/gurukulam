import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  GraduationCap,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { OfficerDocumentsSection } from './OfficerDocumentsSection';
import type { AuthUser } from '../../types/school';
import {
  TEACHER_DOCUMENT_CATEGORIES,
  TEACHER_HIGHEST_QUALIFICATIONS,
  type TeacherDocsOverviewPayload,
  type TeacherDocumentCategory,
  type TeacherDocumentRecord,
  type TeacherQualificationSummaryItem,
} from '../../types/teacherDocs';
import {
  deleteTeacherDocumentApi,
  fetchTeacherDocsOverviewApi,
  fetchTeacherDocumentBlobUrl,
  saveTeacherQualificationApi,
  uploadTeacherDocumentApi,
  verifyTeacherDocumentApi,
} from '../../services/teacherDocsApiClient';

interface TeacherDocumentsViewProps {
  currentUser: AuthUser;
  initialTeacherId?: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TeacherDocumentsView: React.FC<TeacherDocumentsViewProps> = ({
  currentUser,
  initialTeacherId,
}) => {
  const [overview, setOverview] = useState<TeacherDocsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const canManageDocs = useMemo(() => {
    const role = (currentUser.role || '').trim().toLowerCase();
    const designation = (currentUser.designation || '').trim().toLowerCase();
    return (
      role === 'super_admin' ||
      Boolean(currentUser.isDirectorOrPrincipal) ||
      /principal|director|super\s*admin/.test(designation)
    );
  }, [currentUser.role, currentUser.isDirectorOrPrincipal, currentUser.designation]);

  const [sectionMode, setSectionMode] = useState<'teachers' | 'officers'>('teachers');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(initialTeacherId || '');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');

  // Upload form
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadCategory, setUploadCategory] = useState<TeacherDocumentCategory>(
    '10th Certificate / Marksheet'
  );
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadBoard, setUploadBoard] = useState('');
  const [uploadYear, setUploadYear] = useState('');
  const [uploadGrade, setUploadGrade] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadDataUrl, setUploadDataUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  // Qualification form
  const [qHighest, setQHighest] = useState('');
  const [qDegree, setQDegree] = useState('');
  const [qPg, setQPg] = useState('');
  const [qBed, setQBed] = useState('');
  const [qExp, setQExp] = useState('');
  const [qClasses, setQClasses] = useState('');
  const [qSubjects, setQSubjects] = useState('');
  const [qSpec, setQSpec] = useState('');
  const [qNotes, setQNotes] = useState('');
  const [savingQual, setSavingQual] = useState(false);

  // Preview modal
  const [previewDoc, setPreviewDoc] = useState<{
    doc: TeacherDocumentRecord;
    blobUrl: string;
    mimeType: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTeacherDocsOverviewApi();
      setOverview(data);
      setSelectedTeacherId((prev) => {
        if (prev && data.summaries.some((s) => s.teacherId === prev)) return prev;
        if (initialTeacherId && data.summaries.some((s) => s.teacherId === initialTeacherId)) {
          return initialTeacherId;
        }
        return data.matchedTeacherId || data.summaries[0]?.teacherId || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher documents.');
    } finally {
      setLoading(false);
    }
  }, [initialTeacherId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeSummary: TeacherQualificationSummaryItem | null = useMemo(() => {
    if (!overview) return null;
    return overview.summaries.find((s) => s.teacherId === selectedTeacherId) || null;
  }, [overview, selectedTeacherId]);

  useEffect(() => {
    if (!activeSummary) return;
    const p = activeSummary.profile;
    setQHighest(p?.highestQualification || activeSummary.baseQualification || '');
    setQDegree(p?.degreeDetails || '');
    setQPg(p?.pgDetails || '');
    setQBed(p?.teachingCertDetails || '');
    setQExp(p?.experienceYears || '');
    setQClasses(p?.classesTaught || activeSummary.assignedClass || '');
    setQSubjects(p?.subjectsTaught || '');
    setQSpec(p?.specialization || activeSummary.baseSpecialization || '');
    setQNotes(p?.notes || '');
  }, [activeSummary]);

  const filteredDocs = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.documents.filter((d) => {
      if (selectedTeacherId && overview.isAdmin && d.teacherId !== selectedTeacherId) {
        return false;
      }
      if (catFilter !== 'ALL' && d.category !== catFilter) return false;
      if (!q) return true;
      return `${d.title} ${d.category} ${d.teacherName} ${d.institutionOrBoard} ${d.passingYear} ${d.fileName}`
        .toLowerCase()
        .includes(q);
    });
  }, [overview, selectedTeacherId, catFilter, search]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
    const isImage =
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
    if (!isPdf && !isImage) {
      setError('Only PDF, JPG, PNG, or WebP files are allowed.');
      return;
    }
    if (isPdf && file.size > 2_500_000) {
      setError('PDF document must be smaller than 2.5 MB.');
      return;
    }
    if (isImage && file.size > 10_000_000) {
      setError('Image file must be smaller than 10 MB.');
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
          setError(null);
        } catch {
          const reader = new FileReader();
          reader.onload = () => {
            const result = typeof reader.result === 'string' ? reader.result : '';
            if (result) {
              setUploadDataUrl(result);
              setUploadFileName(file.name);
              setError(null);
            }
          };
          reader.readAsDataURL(file);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setError('Could not read the selected image file.');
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
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadDataUrl) {
      setError('Please select a PDF or image certificate file to upload.');
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await uploadTeacherDocumentApi({
        teacherId: selectedTeacherId || undefined,
        category: uploadCategory,
        title: uploadTitle.trim() || uploadCategory,
        institutionOrBoard: uploadBoard.trim(),
        passingYear: uploadYear.trim(),
        gradeOrPercentage: uploadGrade.trim(),
        fileName: uploadFileName || 'certificate.pdf',
        fileDataUrl: uploadDataUrl,
        notes: uploadNotes.trim(),
      });
      setUploadTitle('');
      setUploadBoard('');
      setUploadYear('');
      setUploadGrade('');
      setUploadNotes('');
      setUploadFileName('');
      setUploadDataUrl('');
      if (fileRef.current) fileRef.current.value = '';
      setNotice('Document & certificate successfully save ho gaya!');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSummary) return;
    setSavingQual(true);
    setError(null);
    setNotice(null);
    try {
      await saveTeacherQualificationApi(activeSummary.teacherId, {
        highestQualification: qHighest.trim(),
        degreeDetails: qDegree.trim(),
        pgDetails: qPg.trim(),
        teachingCertDetails: qBed.trim(),
        experienceYears: qExp.trim(),
        classesTaught: qClasses.trim(),
        subjectsTaught: qSubjects.trim(),
        specialization: qSpec.trim(),
        notes: qNotes.trim(),
      });
      setNotice(`${activeSummary.teacherName} ka qualification & classes profile save ho gaya!`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save qualification profile.');
    } finally {
      setSavingQual(false);
    }
  };

  const handleOpenPreview = async (doc: TeacherDocumentRecord) => {
    try {
      const res = await fetchTeacherDocumentBlobUrl(doc.id, false);
      setPreviewDoc({ doc, blobUrl: res.url, mimeType: res.mimeType });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open document.');
    }
  };

  const handleDownload = async (doc: TeacherDocumentRecord) => {
    try {
      const res = await fetchTeacherDocumentBlobUrl(doc.id, true);
      const a = document.createElement('a');
      a.href = res.url;
      a.download = doc.fileName || `${doc.title}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleClosePreview = () => {
    if (previewDoc?.blobUrl) {
      URL.revokeObjectURL(previewDoc.blobUrl);
    }
    setPreviewDoc(null);
  };

  const handleVerify = async (doc: TeacherDocumentRecord) => {
    try {
      await verifyTeacherDocumentApi(doc.id, !doc.verified);
      setNotice(
        !doc.verified ? `${doc.title} verified mark ho gaya.` : `${doc.title} verification hata diya gaya.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const handleDelete = async (doc: TeacherDocumentRecord) => {
    try {
      await deleteTeacherDocumentApi(doc.id);
      setConfirmDeleteId(null);
      setNotice(`${doc.title} delete ho gaya.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0b245b] via-[#13357a] to-[#1e3a8a] text-white p-5 sm:p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#fff1b8] uppercase tracking-wider">
            <GraduationCap className="w-4 h-4" />
            {canManageDocs ? 'Super Admin / Principal · Full Control' : 'Teacher Read-Only Vault'} · Turso Storage
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black tracking-tight">
            Teacher &amp; Officer Documents Vault
          </h2>
          <p className="text-xs text-blue-100 max-w-2xl">
            Teachers ke qualifications/certificates aur{' '}
            <strong className="text-[#fff1b8]">Officers (Principal, Vice Principal, Director, Admin, Super Admin)</strong>{' '}
            ke official documents ke liye alag-alag secure sections. Sirf Super Admin ya Principal upload, verify ya delete kar sakte hain.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Section Switcher: Teacher Documents | Officer Documents */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-stone-200 rounded-2xl p-2 shadow-2xs">
        <button
          type="button"
          onClick={() => setSectionMode('teachers')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
            sectionMode === 'teachers'
              ? 'bg-[#0b245b] text-white shadow-sm'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          Teacher Documents
          {overview && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                sectionMode === 'teachers' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#0b245b]'
              }`}
            >
              {overview.stats.totalDocuments}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSectionMode('officers')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
            sectionMode === 'officers'
              ? 'bg-[#0b245b] text-white shadow-sm'
              : 'bg-amber-50 text-[#0b245b] border border-amber-200 hover:bg-amber-100'
          }`}
        >
          <Building2 className="w-4 h-4 text-[#e5a91f]" />
          Officer Documents
          {overview && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                sectionMode === 'officers' ? 'bg-white/20 text-white' : 'bg-[#0b245b] text-white'
              }`}
            >
              {overview.officerStats?.totalDocuments ?? overview.officerDocuments?.length ?? 0}
            </span>
          )}
        </button>
      </div>

      {/* KPI Cards (Teacher section only; Officer section has its own KPI cards) */}
      {overview && sectionMode === 'teachers' && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-white border border-stone-200 p-4">
            <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#0b245b]" /> Teachers
            </div>
            <div className="font-display text-2xl font-black text-[#0b245b] mt-1">
              {overview.stats.totalTeachers}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-stone-200 p-4">
            <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-blue-600" /> Total Docs
            </div>
            <div className="font-display text-2xl font-black text-blue-700 mt-1">
              {overview.stats.totalDocuments}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-stone-200 p-4">
            <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Verified
            </div>
            <div className="font-display text-2xl font-black text-emerald-700 mt-1">
              {overview.stats.verifiedDocuments}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-stone-200 p-4">
            <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
              <FileCheck2 className="w-3.5 h-3.5 text-amber-600" /> Uploaded By
            </div>
            <div className="font-display text-2xl font-black text-amber-600 mt-1">
              {overview.stats.teachersWithDocs}
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-stone-200 p-4 col-span-2 lg:col-span-1">
            <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-indigo-600" /> PG / Above
            </div>
            <div className="font-display text-2xl font-black text-indigo-700 mt-1">
              {overview.stats.pgOrAboveCount}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="py-16 text-center text-xs font-semibold text-stone-500">
          Loading documents...
        </div>
      ) : overview && sectionMode === 'officers' ? (
        <OfficerDocumentsSection
          currentUser={currentUser}
          overview={overview}
          canManageDocs={canManageDocs}
          onRefresh={loadOverview}
          onPreview={handleOpenPreview}
          onDownload={handleDownload}
          onVerify={handleVerify}
          onDelete={handleDelete}
          onNotice={setNotice}
          onError={setError}
        />
      ) : overview ? (
        <>
          {/* Teachers Qualification & Classes Overview Matrix */}
          {overview.summaries.length > 0 && (
            <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-black text-[#0b245b]">
                    Teachers Qualification, Classes &amp; Certificates Overview
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {canManageDocs
                      ? 'Kisi bhi teacher par click karke unka qualification aur uploaded documents dekhein, upload ya verify karein.'
                      : 'Apna qualification aur uploaded certificates dekhne ya download karne ke liye niche scroll karein.'}
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-stone-200 text-left text-[11px] font-bold text-stone-500">
                      <th className="px-4 py-2.5">Teacher</th>
                      <th className="px-3 py-2.5">Qualification</th>
                      <th className="px-3 py-2.5">Classes Taught</th>
                      <th className="px-3 py-2.5">Subjects</th>
                      <th className="px-3 py-2.5 text-center">Documents</th>
                      <th className="px-4 py-2.5 text-right">Select</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {overview.summaries.map((s) => {
                      const active = s.teacherId === selectedTeacherId;
                      return (
                        <tr
                          key={s.teacherId}
                          onClick={() => setSelectedTeacherId(s.teacherId)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-blue-50/90' : 'hover:bg-stone-50'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-[#0b245b]">{s.teacherName}</div>
                            <div className="text-[10px] text-stone-500">{s.designation}</div>
                          </td>
                          <td className="px-3 py-3 font-semibold text-stone-700">
                            {s.baseQualification || 'Not set'}
                            {s.profile?.experienceYears && (
                              <div className="text-[10px] text-stone-500">
                                Exp: {s.profile.experienceYears}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-stone-700">
                            {s.profile?.classesTaught || s.assignedClass || '—'}
                            {s.classesTaughtCount > 0 && (
                              <span className="ml-1.5 text-[10px] font-bold text-[#1d4ed8]">
                                ({s.classesTaughtCount})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-stone-600">
                            {s.profile?.subjectsTaught || s.baseSpecialization || '—'}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#0b245b] font-bold text-[11px]">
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
            </div>
          )}

          {/* Forms Grid (Super Admin / Principal Only) or Read-Only Notice (Teachers) */}
          {canManageDocs ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Upload Form */}
            <form
              onSubmit={handleUpload}
              className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3.5 shadow-2xs"
            >
              <div>
                <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#e5a91f]" />
                  Upload Certificate / Document (Turso)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Uploading for:{' '}
                  <strong className="text-[#0b245b]">
                    {activeSummary?.teacherName || currentUser.name}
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
                    onChange={(e) => setUploadCategory(e.target.value as TeacherDocumentCategory)}
                    className="w-full h-10 px-3 text-xs bg-white border border-stone-300 rounded-xl font-semibold text-[#0b245b]"
                  >
                    {TEACHER_DOCUMENT_CATEGORIES.map((cat) => (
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
                    placeholder="e.g. M.Sc. Mathematics Final"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Board / University
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={uploadBoard}
                    onChange={(e) => setUploadBoard(e.target.value)}
                    placeholder="CBSE / Univ"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Passing Year
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={uploadYear}
                    onChange={(e) => setUploadYear(e.target.value)}
                    placeholder="e.g. 2021"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    % / Grade
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={uploadGrade}
                    onChange={(e) => setUploadGrade(e.target.value)}
                    placeholder="e.g. 78% / A"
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
                  className="w-full text-xs border border-dashed border-[#0b245b]/40 rounded-xl p-2.5 bg-blue-50/40 cursor-pointer"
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
                  placeholder="Roll no, certificate no, or remarks..."
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={uploading || !uploadDataUrl}
                className="w-full h-11 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4 text-[#e5a91f]" />
                {uploading ? 'Saving to Turso...' : 'Upload Document to Turso'}
              </button>
            </form>

            {/* Qualification & Classes Profile Form */}
            <form
              onSubmit={handleSaveQualification}
              className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3.5 shadow-2xs"
            >
              <div>
                <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#1d4ed8]" />
                  Qualification &amp; Classes Taught Details
                </h3>
                <p className="text-[11px] text-stone-500">
                  {activeSummary
                    ? `Editing profile of ${activeSummary.teacherName}`
                    : 'Select a teacher above to update qualification details.'}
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
                    Experience (Years)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={qExp}
                    onChange={(e) => setQExp(e.target.value)}
                    placeholder="e.g. 5 Years"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Graduation / Degree Details
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={qDegree}
                    onChange={(e) => setQDegree(e.target.value)}
                    placeholder="e.g. B.Sc. (Hons) Physics, 2018"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Post Graduation (PG) Details
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={qPg}
                    onChange={(e) => setQPg(e.target.value)}
                    placeholder="e.g. M.Sc. Physics, 2020"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    B.Ed / D.El.Ed / TET
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={qBed}
                    onChange={(e) => setQBed(e.target.value)}
                    placeholder="e.g. B.Ed + CTET Qualified"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Specialization
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={qSpec}
                    onChange={(e) => setQSpec(e.target.value)}
                    placeholder="e.g. Mathematics & Science"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Classes Taught (comma separated)
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={qClasses}
                    onChange={(e) => setQClasses(e.target.value)}
                    placeholder="e.g. Class 5, Class 6, Class 7"
                    className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Subjects Taught
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={qSubjects}
                    onChange={(e) => setQSubjects(e.target.value)}
                    placeholder="e.g. Maths, Science"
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
                  placeholder="Any achievements, workshops, or extra qualifications..."
                  className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={savingQual || !activeSummary}
                className="w-full h-11 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingQual ? 'Saving...' : 'Save Qualification Profile'}
              </button>
            </form>
          </div>
          ) : (
            <div className="rounded-3xl bg-amber-50/90 border border-amber-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#0b245b]">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  Read-Only Access (Teachers View &amp; Download Only)
                </div>
                <p className="text-xs text-stone-700 leading-relaxed">
                  Sirf <strong>Super Admin ya Principal</strong> hi documents upload, edit ya delete kar sakte hain.
                  Aap apne uploaded certificates yahan dekh aur download kar sakte hain.
                </p>
              </div>
              {activeSummary && (
                <div className="rounded-2xl bg-white border border-amber-200 px-4 py-3 text-xs space-y-1 w-full sm:w-auto sm:shrink-0 sm:min-w-[220px]">
                  <div className="font-extrabold text-[#0b245b]">{activeSummary.teacherName}</div>
                  <div className="text-stone-600">
                    Qualification: <strong>{activeSummary.profile?.highestQualification || activeSummary.baseQualification || 'Not set'}</strong>
                  </div>
                  <div className="text-stone-600">
                    Classes: <strong>{activeSummary.profile?.classesTaught || activeSummary.assignedClass || '—'}</strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Uploaded Documents List */}
          <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs">
            <div className="px-4 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-black text-[#0b245b]">
                Uploaded Certificates &amp; Documents ({filteredDocs.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-none min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search title / board / year..."
                    className="h-9 sm:h-8 pl-8 pr-2.5 text-xs border border-stone-200 rounded-lg w-full sm:w-48"
                  />
                </div>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="h-9 sm:h-8 px-2 text-xs font-bold border border-stone-200 rounded-lg text-[#0b245b] flex-1 sm:flex-none"
                >
                  <option value="ALL">All Categories</option>
                  {TEACHER_DOCUMENT_CATEGORIES.map((c) => (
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
                  ? 'Abhi koi certificate upload nahi hua hai. Upar form se 10th, 12th, Degree, PG ya B.Ed certificate upload karein.'
                  : 'Abhi aapke liye koi certificate upload nahi hua hai. Super Admin ya Principal upload karenge to yahan dikhega.'}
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
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] text-[10px] font-bold">
                          {doc.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            doc.verified
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {doc.verified ? 'Verified' : 'Pending Review'}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-500 flex flex-wrap gap-2">
                        <span>Teacher: <strong>{doc.teacherName}</strong></span>
                        {doc.institutionOrBoard && <span>• {doc.institutionOrBoard}</span>}
                        {doc.passingYear && <span>• Year {doc.passingYear}</span>}
                        {doc.gradeOrPercentage && <span>• {doc.gradeOrPercentage}</span>}
                        <span>• {formatFileSize(doc.fileSize)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleOpenPreview(doc)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownload(doc)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                      {canManageDocs && (
                        <button
                          type="button"
                          onClick={() => void handleVerify(doc)}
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
                      {canManageDocs && (
                        confirmDeleteId === doc.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDelete(doc)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Confirm?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
                            >
                              Cancel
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
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Secure Blob Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={handleClosePreview}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#0b245b] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-display text-sm font-black truncate">{previewDoc.doc.title}</div>
                <div className="text-[11px] text-blue-100 truncate">
                  {previewDoc.doc.teacherName} · {previewDoc.doc.category}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownload(previewDoc.doc)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-stone-100 flex items-center justify-center p-3 min-h-[420px]">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.blobUrl}
                  alt={previewDoc.doc.title}
                  className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-md"
                />
              ) : (
                <iframe
                  src={previewDoc.blobUrl}
                  title={previewDoc.doc.title}
                  className="w-full h-[75vh] rounded-lg border border-stone-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

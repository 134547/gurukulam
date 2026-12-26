import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Fingerprint,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  SCHOOL_EMBLEM_URL,
  SchoolSettings,
  TeacherAttendanceRecord,
  TeacherRecord,
} from '../../types/school';

interface TeacherProfileModalProps {
  teacher: TeacherRecord;
  teacherAttendance: TeacherAttendanceRecord[];
  settings: SchoolSettings;
  isSuperAdmin: boolean;
  onClose: () => void;
  onEdit: (teacher: TeacherRecord) => void;
  onDelete: (teacher: TeacherRecord) => void;
  onQuickSavePhoto?: (teacher: TeacherRecord, photoDataUrl: string) => Promise<void>;
}

function resizeTeacherAvatar(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const okType =
      /^image\/(jpeg|jpg|png|webp)$/i.test(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name || ''));
    if (!okType) {
      reject(new Error('Please choose a JPG, PNG, or WebP image.'));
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
          reject(new Error('Browser image processing unavailable.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function normalizeWaPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? digits : '';
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const TeacherProfileModal: React.FC<TeacherProfileModalProps> = ({
  teacher,
  teacherAttendance,
  settings,
  isSuperAdmin,
  onClose,
  onEdit,
  onDelete,
  onQuickSavePhoto,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState(teacher.photoDataUrl || '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const records = useMemo(
    () =>
      teacherAttendance
        .filter((a) => a.teacherId === teacher.id)
        .slice()
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
    [teacherAttendance, teacher.id]
  );

  const stats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let leave = 0;
    let faceVerified = 0;
    for (const r of records) {
      if (r.status === 'Present') present += 1;
      else if (r.status === 'Late') late += 1;
      else if (r.status === 'Absent') absent += 1;
      else if (r.status === 'Leave') leave += 1;
      if (r.verifiedByFace) faceVerified += 1;
    }
    const total = records.length;
    const pct = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { present, late, absent, leave, faceVerified, total, pct };
  }, [records]);

  const waPhone = normalizeWaPhone(teacher.phone);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onQuickSavePhoto) return;
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await resizeTeacherAvatar(file, 480);
      await onQuickSavePhoto(teacher, dataUrl);
      setPhotoUrl(dataUrl);
      setPhotoMsg({ type: 'ok', text: 'Teacher reference photo updated.' });
    } catch (err) {
      setPhotoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save teacher photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#071940]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[94vh] flex flex-col svn-security-paper-print">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 sibaq-hero-pattern text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-[#e5a91f] bg-white/15 overflow-hidden flex items-center justify-center shadow-md">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={teacher.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-xl sm:text-2xl font-black text-[#fff1b8]">
                    {getInitials(teacher.name)}
                  </span>
                )}
              </div>
              {isSuperAdmin && onQuickSavePhoto && (
                <>
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileRef.current?.click()}
                    title="Change official teacher photo"
                    className="no-print absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#e5a91f] hover:bg-[#f2bb3a] text-[#0b245b] border-2 border-white flex items-center justify-center cursor-pointer shadow-xs disabled:opacity-60"
                  >
                    {photoBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handlePhotoChange(e)}
                    className="hidden"
                  />
                </>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="hidden print:flex items-center gap-1.5 text-[10px] font-bold text-[#fff1b8] uppercase tracking-wide">
                <img src={SCHOOL_EMBLEM_URL} alt="" className="w-4 h-4 rounded-full bg-white" />
                {settings.schoolName}
              </div>
              <h3 className="font-display text-lg sm:text-xl font-black truncate">
                {teacher.name}
              </h3>
              <p className="text-xs text-[#fff1b8] font-semibold">
                {teacher.designation}
                {teacher.assignedClass ? ` · ${teacher.assignedClass}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    teacher.status === 'Active'
                      ? 'bg-emerald-500 text-white'
                      : teacher.status === 'On Leave'
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-400 text-white'
                  }`}
                >
                  {teacher.status}
                </span>
                {photoUrl ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-white">
                    Face Photo Ready
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/25 text-[#fff1b8]">
                    Photo Missing
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close teacher profile"
            className="no-print p-1.5 rounded-full text-white/85 hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-sm">
          {/* Quick Actions */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin && onQuickSavePhoto && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0b245b]/10 text-[#0b245b] hover:bg-[#0b245b]/15 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {photoUrl ? 'Change Photo' : 'Upload Photo'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {teacher.phone && (
                <a
                  href={`tel:${teacher.phone}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 text-[#0b245b] border border-blue-200 hover:bg-blue-100 text-xs font-bold"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call
                </a>
              )}
              {waPhone && (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
              {teacher.email && (
                <a
                  href={`mailto:${teacher.email}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 text-xs font-bold"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>

          {photoMsg && (
            <div
              className={`no-print text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-2 ${
                photoMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {photoMsg.type === 'ok' && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{photoMsg.text}</span>
            </div>
          )}

          {/* Profile Info Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white/85 rounded-2xl border border-slate-200/80 p-3.5">
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Assigned Class</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {teacher.assignedClass || 'General Faculty'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Qualification</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {teacher.qualification || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Specialization</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {teacher.specialization || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Phone</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {teacher.phone || '—'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Email</div>
              <div className="font-semibold text-slate-900 mt-0.5 truncate">
                {teacher.email || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Duty Shift
              </div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {teacher.teacherShiftStart || '08:30'} – {teacher.teacherShiftEnd || '15:00'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-semibold">
                <Fingerprint className="w-3.5 h-3.5 text-[#0b245b]" />
                Biometric Enroll ID:
              </span>
              <span className="font-mono-num font-bold text-[#0b245b]">
                {teacher.biometricEnrollId || 'Not Mapped'}
              </span>
            </div>
          </div>

          {/* Attendance Breakdown */}
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase text-[#0b245b] flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5" />
                Attendance Summary
              </span>
              <span className="text-xs font-black text-[#0b245b] font-mono-num">
                {stats.total > 0 ? `${stats.pct}% Present (${stats.total} days)` : 'No records yet'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="bg-white rounded-xl py-1.5 px-2 border border-emerald-200">
                <div className="font-black text-emerald-700 font-mono-num">{stats.present}</div>
                <div className="text-[10px] font-semibold text-slate-500">Present</div>
              </div>
              <div className="bg-white rounded-xl py-1.5 px-2 border border-amber-200">
                <div className="font-black text-amber-700 font-mono-num">{stats.late}</div>
                <div className="text-[10px] font-semibold text-slate-500">Late</div>
              </div>
              <div className="bg-white rounded-xl py-1.5 px-2 border border-rose-200">
                <div className="font-black text-rose-700 font-mono-num">{stats.absent}</div>
                <div className="text-[10px] font-semibold text-slate-500">Absent</div>
              </div>
              <div className="bg-white rounded-xl py-1.5 px-2 border border-slate-200">
                <div className="font-black text-slate-700 font-mono-num">{stats.leave}</div>
                <div className="text-[10px] font-semibold text-slate-500">Leave</div>
              </div>
            </div>

            {records.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Recent Attendance ({stats.faceVerified} Face Verified)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {records.slice(0, 6).map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 bg-white rounded-lg border border-slate-200/80 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-mono-num font-semibold text-slate-700">
                        {rec.date}
                      </span>
                      <span
                        className={`font-bold ${
                          rec.status === 'Present'
                            ? 'text-emerald-700'
                            : rec.status === 'Late'
                              ? 'text-amber-700'
                              : rec.status === 'Absent'
                                ? 'text-rose-700'
                                : 'text-slate-600'
                        }`}
                      >
                        {rec.status}
                        {rec.verifiedByFace ? ' · Face' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-[#eef1f6] border-t border-stone-200 flex items-center justify-between gap-2 shrink-0">
          {isSuperAdmin ? (
            <button
              type="button"
              onClick={() => onDelete(teacher)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-full border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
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
                onClick={() => onEdit(teacher)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full border border-stone-300 bg-white text-[#0f1b33] hover:bg-stone-100 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Profile
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-bold rounded-full bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

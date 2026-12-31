import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FilePlus2,
  FileSpreadsheet,
  IndianRupee,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  Trash2,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  findAllMatchingStudentResults,
  parseDateLikeToIso,
  ResultCardRecord,
  SCHOOL_EMBLEM_URL,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
} from '../../types/school';
import { addMonthsClamped } from '../../types/hostelFee';
import type { HostelModuleData } from '../../types/erp';
import { updateStudentPhotoApi } from '../../services/apiClient';

interface StudentProfileModalProps {
  student: StudentRecord;
  results: ResultCardRecord[];
  attendance?: AttendanceRecord[];
  settings: SchoolSettings;
  hostel?: HostelModuleData;
  studentFees?: StudentFeeRecord[];
  hideResultActions?: boolean;
  onClose: () => void;
  onEdit: (student: StudentRecord) => void;
  onDelete: (student: StudentRecord) => void;
  onExportExcel: (student: StudentRecord) => void;
  onMakeResult: (student: StudentRecord) => void;
  onViewResult: (student: StudentRecord, studentResults: ResultCardRecord[], index: number) => void;
  onOpenFeeLedger?: (student: StudentRecord) => void;
  onOpenCombinedFeeBill?: (student: StudentRecord) => void;
  onOpenHostel?: () => void;
  onPhotoUpdated?: (studentId: string, photoDataUrl: string) => void;
}

function resizeAvatar(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const okType =
      /^image\/(jpeg|jpg|png|webp)$/i.test(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name || ''));
    if (!okType) {
      reject(new Error('Please choose a JPG, PNG, or WebP photo.'));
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
        resolve(canvas.toDataURL('image/jpeg', 0.82));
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
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({
  student,
  results,
  attendance = [],
  settings,
  hostel,
  studentFees = [],
  hideResultActions = false,
  onClose,
  onEdit,
  onDelete,
  onExportExcel,
  onMakeResult,
  onViewResult,
  onOpenFeeLedger,
  onOpenCombinedFeeBill,
  onOpenHostel,
  onPhotoUpdated,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState(student.photoDataUrl || '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stuResults = useMemo(
    () => findAllMatchingStudentResults(student, results),
    [student, results]
  );

  const attendanceStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    for (const rec of attendance) {
      const entry = rec.entries?.find((e) => e.studentId === student.id);
      if (!entry) continue;
      if (entry.status === 'Present') present += 1;
      else if (entry.status === 'Absent') absent += 1;
      else if (entry.status === 'Late') late += 1;
      else if (entry.status === 'Leave') leave += 1;
    }
    const total = present + absent + late + leave;
    const pct = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { present, absent, late, leave, total, pct };
  }, [attendance, student.id]);

  const showSchoolFeeSummary = Boolean(onOpenFeeLedger || onOpenCombinedFeeBill);
  const schoolFee = showSchoolFeeSummary
    ? studentFees.find((f) => f.studentId === student.id)
    : undefined;
  const schoolFeePaid = (schoolFee?.payments || []).reduce(
    (sum, p) => sum + (Number(p.amount) || 0),
    0
  );
  const activeHostel = hostel?.allocations.find(
    (a) => a.studentId === student.id && a.status === 'Active'
  );
  const isHostelStudent = Boolean(activeHostel) || student.studentType === 'Hostel';
  const hostelFeeRec = hostel?.fees.find((f) => f.studentId === student.id);
  const hostelVisitorsCount =
    hostel?.visitors.filter((v) => v.studentId === student.id).length || 0;
  const hostelLeavesCount =
    hostel?.leaves.filter((l) => l.studentId === student.id).length || 0;

  const admissionDateIso = student.admissionDate || parseDateLikeToIso(student.createdAt);
  const waPhone = normalizeWaPhone(student.phone);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await resizeAvatar(file, 420);
      const res = await updateStudentPhotoApi(student.id, dataUrl);
      setPhotoUrl(res.photoDataUrl);
      onPhotoUpdated?.(student.id, res.photoDataUrl);
      setPhotoMsg({ type: 'ok', text: 'Student profile photo saved.' });
    } catch (err) {
      setPhotoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!photoUrl || photoBusy) return;
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      await updateStudentPhotoApi(student.id, '');
      setPhotoUrl('');
      onPhotoUpdated?.(student.id, '');
      setPhotoMsg({ type: 'ok', text: 'Student photo removed.' });
    } catch (err) {
      setPhotoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to remove photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePrint = () => {
    window.print();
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
                    alt={student.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-xl sm:text-2xl font-black text-[#fff1b8]">
                    {getInitials(student.name)}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileRef.current?.click()}
                title="Upload or change student photo"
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
            </div>

            <div className="min-w-0 space-y-1">
              <div className="hidden print:flex items-center gap-1.5 text-[10px] font-bold text-[#fff1b8] uppercase tracking-wide">
                <img src={SCHOOL_EMBLEM_URL} alt="" className="w-4 h-4 rounded-full bg-white" />
                {settings.schoolName}
              </div>
              <h3 className="font-display text-lg sm:text-xl font-black truncate">
                {student.name}
              </h3>
              <p className="text-xs text-[#fff1b8] font-semibold">
                {student.className} · Section {student.section} · Roll {student.rollNo}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    student.status === 'Active'
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-400 text-white'
                  }`}
                >
                  {student.status}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    isHostelStudent
                      ? 'bg-[#e5a91f] text-[#0b245b]'
                      : 'bg-sky-200/95 text-[#0b245b]'
                  }`}
                >
                  {isHostelStudent
                    ? activeHostel?.roomNo
                      ? `Hostel · Room ${activeHostel.roomNo}`
                      : 'Hostel'
                    : 'School'}
                </span>
                {student.admissionNo && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold bg-white/15 text-white">
                    Adm# {student.admissionNo}
                  </span>
                )}
                {student.bloodGroup && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/90 text-white">
                    {student.bloodGroup}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close student profile"
            className="no-print p-1.5 rounded-full text-white/85 hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-sm">
          {/* Quick photo & contact strip */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0b245b]/10 text-[#0b245b] hover:bg-[#0b245b]/15 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
                {photoUrl ? 'Change Photo' : 'Upload Photo'}
              </button>
              {photoUrl && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => void handleRemovePhoto()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {student.phone && (
                <a
                  href={`tel:${student.phone}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 text-[#0b245b] border border-blue-200 hover:bg-blue-100 text-xs font-bold"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call Parent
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
              <button
                type="button"
                onClick={handlePrint}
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

          {/* Core Profile Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white/85 rounded-2xl border border-slate-200/80 p-3.5">
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Father&apos;s Name</div>
              <div className="font-semibold text-slate-900 mt-0.5">{student.fatherName || '—'}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Mother&apos;s Name</div>
              <div className="font-semibold text-slate-900 mt-0.5">{student.motherName || '—'}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Mobile Phone</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {student.phone || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Gender</div>
              <div className="font-semibold text-slate-900 mt-0.5">{student.gender}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Date of Birth</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {student.dob || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Session</div>
              <div className="font-semibold text-slate-900 mt-0.5">{student.session || '—'}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Admission Date</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num text-xs">
                {admissionDateIso ? `${admissionDateIso} → ${addMonthsClamped(admissionDateIso, 1)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Blood Group</div>
              <div className="font-semibold text-slate-900 mt-0.5">{student.bloodGroup || '—'}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Admission No.</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {student.admissionNo || '—'}
              </div>
            </div>
            {student.address && (
              <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-100 flex items-start gap-1.5 text-xs text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-[#0b245b] mt-0.5 shrink-0" />
                <span>{student.address}</span>
              </div>
            )}
          </div>

          {/* Attendance Summary */}
          {attendanceStats.total > 0 && (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase text-[#0b245b] flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  Attendance Summary
                </span>
                <span className="text-xs font-black text-[#0b245b] font-mono-num">
                  {attendanceStats.pct}% Present ({attendanceStats.total} days)
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="bg-white rounded-xl py-1.5 px-2 border border-emerald-200">
                  <div className="font-black text-emerald-700 font-mono-num">{attendanceStats.present}</div>
                  <div className="text-[10px] font-semibold text-slate-500">Present</div>
                </div>
                <div className="bg-white rounded-xl py-1.5 px-2 border border-amber-200">
                  <div className="font-black text-amber-700 font-mono-num">{attendanceStats.late}</div>
                  <div className="text-[10px] font-semibold text-slate-500">Late</div>
                </div>
                <div className="bg-white rounded-xl py-1.5 px-2 border border-rose-200">
                  <div className="font-black text-rose-700 font-mono-num">{attendanceStats.absent}</div>
                  <div className="text-[10px] font-semibold text-slate-500">Absent</div>
                </div>
                <div className="bg-white rounded-xl py-1.5 px-2 border border-slate-200">
                  <div className="font-black text-slate-700 font-mono-num">{attendanceStats.leave}</div>
                  <div className="text-[10px] font-semibold text-slate-500">Leave</div>
                </div>
              </div>
            </div>
          )}

          {/* Saved Results */}
          {stuResults.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase text-emerald-700 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" />
                Saved Exam Results ({stuResults.length})
              </div>
              <div className="space-y-1.5">
                {stuResults.map((res, idx) => (
                  <div
                    key={res.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/75 border border-emerald-200"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {res.examName} ({res.session})
                      </div>
                      <div className="text-[11px] text-slate-600 tabular-nums">
                        Marks: {res.totalObtained}/{res.totalMax} · {res.percentage.toFixed(1)}% ·{' '}
                        <span
                          className={
                            res.status === 'Pass'
                              ? 'font-bold text-emerald-700'
                              : 'font-bold text-red-700'
                          }
                        >
                          {res.status}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewResult(student, stuResults, idx)}
                      className="no-print px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer shrink-0"
                    >
                      View Result
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fee & Hostel Summary */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase text-[#0b245b]">
                {showSchoolFeeSummary
                  ? 'School Fee & Hostel Information'
                  : 'Hostel Information'}
              </div>
              <div className="no-print flex flex-wrap items-center gap-2.5">
                {onOpenFeeLedger && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFeeLedger(student);
                    }}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <IndianRupee className="w-3 h-3" />
                    Fee Ledger
                  </button>
                )}
                {onOpenCombinedFeeBill && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCombinedFeeBill(student);
                    }}
                    className="text-[11px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                  >
                    Combined Bill
                  </button>
                )}
                {onOpenHostel && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHostel();
                    }}
                    className="text-[11px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                  >
                    Open Hostel
                  </button>
                )}
              </div>
            </div>
            <div className={`grid grid-cols-1 ${showSchoolFeeSummary ? 'sm:grid-cols-2' : ''} gap-2.5`}>
              {showSchoolFeeSummary && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">School Fees</div>
                  <div className="font-bold text-[#0f1b33] tabular-nums">
                    Paid: ₹{schoolFeePaid.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {schoolFee?.payments?.length || 0} receipt(s) recorded
                  </div>
                </div>
              )}
              <div className="rounded-xl bg-[#fffbf0] border border-[#e5a91f]/40 p-3 text-xs space-y-1">
                <div className="text-[10px] font-bold uppercase text-amber-800">Hostel Residency</div>
                {activeHostel ? (
                  <>
                    <div className="font-bold text-[#0b245b]">
                      Room {activeHostel.roomNo} · {activeHostel.bedNo} ({activeHostel.wingBlock})
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      Fee Paid: ₹{(hostelFeeRec?.paidAmount || 0).toLocaleString('en-IN')} ·{' '}
                      {hostelVisitorsCount} visits · {hostelLeavesCount} leaves
                    </div>
                  </>
                ) : isHostelStudent ? (
                  <div className="text-[11px] font-semibold text-amber-800">
                    Hostel Student (Room not allocated yet — assign room from Edit or Hostel module)
                  </div>
                ) : (
                  <div className="text-[11px] font-medium text-slate-600">
                    School Student / Day Scholar (Not allocated to a hostel room)
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-[#eef1f6] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDelete(student)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-full border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={() => onExportExcel(student)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-full bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(student)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full border border-stone-300 bg-white text-[#0f1b33] hover:bg-stone-100 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Profile
            </button>
            {!hideResultActions && (
              <button
                type="button"
                onClick={() => onMakeResult(student)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-full bg-[#0b245b] text-white hover:bg-[#081b45] cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Create Result
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

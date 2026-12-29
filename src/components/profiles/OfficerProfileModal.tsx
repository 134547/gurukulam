import React, { useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  Camera,
  Check,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { SCHOOL_EMBLEM_URL, type SchoolSettings } from '../../types/school';
import type { PermissionKey } from '../../types/erp';

export interface OfficerProfileRecord {
  id: string;
  source: 'staff' | 'primary_super_admin' | 'class_admin';
  staffId?: string;
  fullName: string;
  designation: string;
  roleCategory: string;
  department: string;
  employeeId?: string;
  username?: string;
  fatherName?: string;
  mobile?: string;
  email?: string;
  assignedClass?: string;
  assignedClasses?: string[];
  joiningDate?: string;
  lastLoginAt?: string;
  active: boolean;
  photoDataUrl?: string;
  isSuperOfficer: boolean;
  permissions?: PermissionKey[];
  rank: number;
}

interface OfficerProfileModalProps {
  officer: OfficerProfileRecord;
  settings: SchoolSettings;
  canEdit: boolean;
  onClose: () => void;
  onOpenStaffModule?: () => void;
  onQuickSavePhoto?: (officer: OfficerProfileRecord, photoDataUrl: string) => Promise<void>;
}

function resizeAvatar(file: File, maxDim = 480): Promise<string> {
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

function normalizeWaPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? digits : '';
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const OfficerProfileModal: React.FC<OfficerProfileModalProps> = ({
  officer,
  settings,
  canEdit,
  onClose,
  onOpenStaffModule,
  onQuickSavePhoto,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState(officer.photoDataUrl || '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const waPhone = normalizeWaPhone(officer.mobile);
  const canUploadHere = canEdit && officer.source === 'staff' && Boolean(onQuickSavePhoto);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onQuickSavePhoto) return;
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await resizeAvatar(file, 480);
      await onQuickSavePhoto(officer, dataUrl);
      setPhotoUrl(dataUrl);
      setPhotoMsg({ type: 'ok', text: 'Officer profile photo updated!' });
    } catch (err) {
      setPhotoMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#071940]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[94vh] flex flex-col svn-security-paper-print">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-[#e5a91f] bg-white/15 overflow-hidden flex items-center justify-center shadow-md">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={officer.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-xl sm:text-2xl font-black text-[#fff1b8]">
                    {getInitials(officer.fullName)}
                  </span>
                )}
              </div>
              {canUploadHere && (
                <>
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileRef.current?.click()}
                    title="Change official officer photo"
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
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#e5a91f] text-[#0b245b]">
                  <ShieldCheck className="w-3 h-3" />
                  {officer.designation}
                </span>
              </div>
              <h3 className="font-display text-lg sm:text-xl font-black truncate">
                {officer.fullName}
              </h3>
              <p className="text-xs text-blue-100/90 font-semibold truncate">
                {officer.department}
                {officer.employeeId ? ` · ID: ${officer.employeeId}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    officer.active ? 'bg-emerald-500 text-white' : 'bg-slate-400 text-white'
                  }`}
                >
                  {officer.active ? 'Active' : 'Inactive'}
                </span>
                {officer.isSuperOfficer && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-[#fff1b8] border border-white/25">
                    Executive Authority
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close officer profile"
            className="no-print p-1.5 rounded-full text-white/85 hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-sm">
          {/* Quick Actions */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              {canUploadHere && (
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
              {officer.mobile && (
                <a
                  href={`tel:${officer.mobile}`}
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
              {officer.email && (
                <a
                  href={`mailto:${officer.email}`}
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white rounded-2xl border border-slate-200/90 p-3.5">
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Designation</div>
              <div className="font-bold text-[#0b245b] mt-0.5">{officer.designation}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Category</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {officer.roleCategory || 'Management & Administration'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                Department
              </div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {officer.department || 'Both (School & Hostel)'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Employee ID</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {officer.employeeId || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Portal Username</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {officer.username || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                Joining Date
              </div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {officer.joiningDate || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Mobile</div>
              <div className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                {officer.mobile || '—'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <div className="text-[10.5px] font-bold uppercase text-slate-400">Email</div>
              <div className="font-semibold text-slate-900 mt-0.5 truncate">
                {officer.email || '—'}
              </div>
            </div>
            {officer.fatherName && (
              <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-100">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">Father / Guardian</div>
                <div className="font-semibold text-slate-900 mt-0.5">{officer.fatherName}</div>
              </div>
            )}
          </div>

          {/* Scope & Access Card */}
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase text-[#0b245b] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Responsibility &amp; Access Scope
              </span>
              {officer.lastLoginAt && (
                <span className="text-[10.5px] font-semibold text-slate-500">
                  Last login: {officer.lastLoginAt}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-blue-200 px-2.5 py-1 font-bold text-[#0b245b]">
                <UserCheck className="w-3 h-3 text-emerald-600" />
                {officer.assignedClass === 'ALL' || officer.isSuperOfficer
                  ? 'All Classes & Full School'
                  : officer.assignedClasses && officer.assignedClasses.length > 0
                    ? `Classes: ${officer.assignedClasses.join(', ')}`
                    : officer.assignedClass || 'Institution Wide'}
              </span>
              {officer.isSuperOfficer && (
                <span className="rounded-lg bg-[#0b245b] text-[#fff1b8] px-2.5 py-1 font-bold">
                  Full Super Admin Authority
                </span>
              )}
            </div>

            {!officer.isSuperOfficer && officer.permissions && officer.permissions.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {officer.permissions.slice(0, 12).map((p) => (
                  <span
                    key={p}
                    className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                  >
                    {p.replace(/_/g, ' ')}
                  </span>
                ))}
                {officer.permissions.length > 12 && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    +{officer.permissions.length - 12} more
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-[#eef1f6] border-t border-stone-200 flex items-center justify-end gap-2 shrink-0">
          {canEdit && onOpenStaffModule && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStaffModule();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full border border-stone-300 bg-white text-[#0f1b33] hover:bg-stone-100 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Manage in Staff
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
  );
};

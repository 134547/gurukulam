import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { AuthUser, TeacherRecord } from '../types/school';
import { changeOwnPassword, updateOwnProfilePhotoApi } from '../services/apiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';
import {
  GoogleDriveConnectCard,
  type PortalPhotoBackupItem,
} from './GoogleDriveConnectCard';

interface ProfileViewProps {
  user: AuthUser;
  teachers?: TeacherRecord[];
  onUpdateUserPhoto: (photoDataUrl: string) => void;
  onSignOut?: () => void;
}

const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;
const AVATAR_SIZE_PX = 320;

function compressProfilePhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid JPG, PNG, or WebP image file.'));
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      reject(new Error('Image file is too large. Please choose a photo under 10 MB.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const srcWidth = img.naturalWidth || img.width;
        const srcHeight = img.naturalHeight || img.height;
        if (!srcWidth || !srcHeight) {
          throw new Error('Could not read the selected image dimensions.');
        }

        const cropSide = Math.min(srcWidth, srcHeight);
        const sx = Math.floor((srcWidth - cropSide) / 2);
        const sy = Math.floor((srcHeight - cropSide) / 2);

        const canvas = document.createElement('canvas');
        canvas.width = AVATAR_SIZE_PX;
        canvas.height = AVATAR_SIZE_PX;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Unable to process image in this browser.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process selected image.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load the selected image file.'));
    };

    img.src = objectUrl;
  });
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  teachers = [],
  onUpdateUserPhoto,
  onSignOut,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [driveRefreshTick, setDriveRefreshTick] = useState(0);
  const [photoFeedback, setPhotoFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const existingPortalPhotos = useMemo<PortalPhotoBackupItem[]>(() => {
    const items: PortalPhotoBackupItem[] = [];
    if (user.photoDataUrl && user.photoDataUrl.startsWith('data:image/')) {
      items.push({
        label: `Profile (${user.username})`,
        fileName: `Profile_${user.username}`,
        dataUrl: user.photoDataUrl,
      });
    }
    if (user.role === 'super_admin') {
      teachers.forEach((t) => {
        if (t.photoDataUrl && t.photoDataUrl.startsWith('data:image/')) {
          items.push({
            label: `Teacher: ${t.name}`,
            fileName: `Teacher_${t.name}`,
            dataUrl: t.photoDataUrl,
          });
        }
      });
    }
    return items;
  }, [user.photoDataUrl, user.username, user.role, teachers]);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoFeedback(null);
    setPhotoBusy(true);
    try {
      const compressedDataUrl = await compressProfilePhotoToDataUrl(file);
      const res = await updateOwnProfilePhotoApi(compressedDataUrl);
      onUpdateUserPhoto(res.photoDataUrl);
      const driveRes = await tryAutoSaveImageToDrive(
        { dataUrl: compressedDataUrl },
        `Profile_${user.username}`,
        `Profile photo for ${user.username}`
      );
      if (driveRes.uploaded) {
        setDriveRefreshTick((c) => c + 1);
        setPhotoFeedback({
          type: 'success',
          text: 'Profile photo updated and saved to Google Drive folder.',
        });
      } else if (driveRes.error) {
        setPhotoFeedback({
          type: 'success',
          text: `Profile photo saved. Google Drive backup failed: ${driveRes.error}`,
        });
      } else {
        setPhotoFeedback({
          type: 'success',
          text: 'Profile photo updated. Connect Google Drive below to auto-save photos to your Drive folder.',
        });
      }
    } catch (err) {
      setPhotoFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to upload profile photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!user.photoDataUrl || photoBusy) return;
    setPhotoFeedback(null);
    setPhotoBusy(true);
    try {
      const res = await updateOwnProfilePhotoApi('');
      onUpdateUserPhoto(res.photoDataUrl);
      setPhotoFeedback({ type: 'success', text: 'Profile photo removed.' });
    } catch (err) {
      setPhotoFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove profile photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword.length < 6) {
      setFeedback({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'New password and confirm password do not match.' });
      return;
    }

    setSaving(true);
    try {
      await changeOwnPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: 'Password changed successfully.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update password.',
      });
    } finally {
      setSaving(false);
    }
  };

  const displayName = user.classTeacherName || user.name;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500">
          Manage your profile photo, account assignment, and login password
        </p>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5">
          {/* Interactive Profile Photo Avatar */}
          <div className="relative self-start shrink-0">
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileInputRef.current?.click()}
              title="Click to upload or change profile photo"
              className="group relative w-[88px] h-[88px] rounded-full border-[3px] border-[#e5a91f] bg-[#0b245b] text-white flex items-center justify-center overflow-hidden shadow-sm cursor-pointer disabled:opacity-70"
            >
              {user.photoDataUrl ? (
                <img
                  src={user.photoDataUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserCircle2 className="w-11 h-11 text-white/90" />
              )}
              <span className="absolute inset-0 bg-[#0b245b]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                {photoBusy ? (
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                ) : (
                  <Camera className="w-5 h-5 text-white" />
                )}
              </span>
            </button>
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Change profile photo"
              className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-[#e5a91f] border-2 border-white shadow-sm flex items-center justify-center cursor-pointer disabled:opacity-60"
            >
              {photoBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handlePhotoFileChange}
              className="hidden"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">{displayName}</h2>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                    user.role === 'super_admin'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-blue-100 text-[#0b245b]'
                  }`}
                >
                  {user.role === 'super_admin' ? 'Super Admin' : 'Class Admin'}
                </span>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-600 hover:text-white text-red-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-2.5">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {photoBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {photoBusy
                  ? 'Saving...'
                  : user.photoDataUrl
                    ? 'Change Photo'
                    : 'Upload Photo'}
              </button>

              {user.photoDataUrl && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Photo
                </button>
              )}

              <span className="text-[11px] text-slate-400">
                JPG, PNG or WebP · Auto-cropped square
              </span>
            </div>

            {photoFeedback && (
              <div
                className={`mt-3 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-2 ${
                  photoFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {photoFeedback.type === 'success' && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{photoFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-sm">
              <div>
                <div className="text-xs font-semibold text-slate-500">Username</div>
                <div className="font-bold text-slate-900 font-mono-num mt-0.5">{user.username}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500">Assigned Class</div>
                <div className="font-bold text-[#0b245b] mt-0.5">
                  {user.role === 'super_admin' ? 'All Classes (Full Control)' : user.assignedClass}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500">Permissions</div>
                <div className="text-xs font-medium text-slate-700 mt-0.5">
                  {user.role === 'super_admin'
                    ? 'Manage school, admins, teachers, students & results'
                    : `Manage ${user.assignedClass} results & students; take any class attendance`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <GoogleDriveConnectCard
        variant="full"
        existingPortalPhotos={existingPortalPhotos}
        onRefreshCount={driveRefreshTick}
      />

      <form
        onSubmit={handleChangePassword}
        className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#0b245b]" />
          <h2 className="text-base font-bold text-slate-900">Change Password</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Current Password *
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              New Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Confirm New Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={`text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {feedback.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Password is stored using salted cryptographic hashing.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#081b45] cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  );
};

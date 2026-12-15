import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  connectGoogleDrive,
  deleteDriveImageFile,
  disconnectGoogleDrive,
  type DriveAuthState,
  type DriveImageFile,
  listDriveFolderImages,
  subscribeDriveAuth,
  TARGET_DRIVE_FOLDER_ID,
  TARGET_DRIVE_FOLDER_URL,
  uploadImageDataUrlToDrive,
  uploadImageFileToDrive,
} from '../services/googleDriveService';

export interface PortalPhotoBackupItem {
  label: string;
  fileName: string;
  dataUrl: string;
}

interface GoogleDriveConnectCardProps {
  variant?: 'compact' | 'full';
  existingPortalPhotos?: PortalPhotoBackupItem[];
  onRefreshCount?: number;
}

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  loading?: boolean;
  label?: string;
}> = ({ onClick, loading = false, label = 'Sign in with Google' }) => (
  <button
    type="button"
    disabled={loading}
    onClick={onClick}
    className="inline-flex items-center justify-center gap-2.5 h-10 px-4 rounded-lg bg-white hover:bg-slate-50 active:bg-slate-100 border border-[#747775]/45 text-[#1f1f1f] text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
  >
    {loading ? (
      <Loader2 className="w-4 h-4 text-[#4285F4] animate-spin shrink-0" />
    ) : (
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-[18px] h-[18px] shrink-0 block"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
    )}
    <span>{loading ? 'Connecting...' : label}</span>
  </button>
);

function formatFileSize(bytesStr?: string): string {
  const n = Number(bytesStr);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export const GoogleDriveConnectCard: React.FC<GoogleDriveConnectCardProps> = ({
  variant = 'full',
  existingPortalPhotos = [],
  onRefreshCount = 0,
}) => {
  const [driveAuth, setDriveAuth] = useState<DriveAuthState>({
    isCheckingAuth: true,
    connected: false,
    user: null,
    accessToken: null,
  });
  const [signingIn, setSigningIn] = useState(false);
  const [files, setFiles] = useState<DriveImageFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DriveImageFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeDriveAuth((state) => {
      setDriveAuth(state);
    });
  }, []);

  const loadFiles = useCallback(async () => {
    if (!driveAuth.connected) {
      setFiles([]);
      return;
    }
    setLoadingFiles(true);
    setNotice(null);
    try {
      const list = await listDriveFolderImages();
      setFiles(list);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not load Google Drive folder images.',
      });
    } finally {
      setLoadingFiles(false);
    }
  }, [driveAuth.connected]);

  useEffect(() => {
    if (variant === 'full' && driveAuth.connected) {
      void loadFiles();
    }
  }, [variant, driveAuth.connected, loadFiles, onRefreshCount]);

  const handleConnect = async () => {
    setSigningIn(true);
    setNotice(null);
    try {
      await connectGoogleDrive();
      setNotice({
        type: 'success',
        text: 'Google Drive connected! All uploaded images will now save automatically to your Drive folder.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleDisconnect = async () => {
    setNotice(null);
    await disconnectGoogleDrive();
    setFiles([]);
  };

  const handleManualImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;
    const fileList: File[] = Array.from(selected);
    e.target.value = '';

    setUploading(true);
    setNotice(null);
    let savedCount = 0;
    try {
      for (const file of fileList) {
        if (!file.type.startsWith('image/')) continue;
        await uploadImageFileToDrive(file, 'PortalImage');
        savedCount += 1;
      }
      if (savedCount > 0) {
        setNotice({
          type: 'success',
          text: `${savedCount} image${savedCount === 1 ? '' : 's'} uploaded directly to your Google Drive folder.`,
        });
        await loadFiles();
      } else {
        setNotice({ type: 'error', text: 'Please select JPG, PNG, or WebP image files.' });
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not upload image to Google Drive.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSyncExistingPhotos = async () => {
    if (!existingPortalPhotos.length || syncingAll) return;
    setSyncingAll(true);
    setNotice(null);
    let uploadedCount = 0;
    try {
      for (const item of existingPortalPhotos) {
        if (!item.dataUrl.startsWith('data:image/')) continue;
        await uploadImageDataUrlToDrive(
          item.dataUrl,
          item.fileName,
          `Portal backup (${item.label}) — S.V.N Gurukulam`
        );
        uploadedCount += 1;
      }
      setNotice({
        type: 'success',
        text: `Backed up ${uploadedCount} existing portal photo${uploadedCount === 1 ? '' : 's'} to Google Drive.`,
      });
      await loadFiles();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not sync portal photos to Drive.',
      });
    } finally {
      setSyncingAll(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await deleteDriveImageFile(deleteTarget.id);
      setFiles((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      setNotice({
        type: 'success',
        text: `Deleted "${deleteTarget.name}" from Google Drive.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete file from Google Drive.',
      });
    } finally {
      setDeleting(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Cloud
            className={`w-4 h-4 shrink-0 ${
              driveAuth.connected ? 'text-emerald-600' : 'text-[#0b245b]'
            }`}
          />
          <div className="min-w-0 text-xs">
            {driveAuth.connected ? (
              <span className="font-semibold text-emerald-800">
                Google Drive Auto-Save ON ({driveAuth.user?.email || 'Connected'})
              </span>
            ) : (
              <span className="font-semibold text-slate-700">
                Connect Google Drive to auto-save uploaded images to your Drive folder
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {driveAuth.connected ? (
            <a
              href={TARGET_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-[#0b245b]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Folder
            </a>
          ) : (
            <GoogleSignInButton
              onClick={() => void handleConnect()}
              loading={signingIn || driveAuth.isCheckingAuth}
              label="Sign in with Google"
            />
          )}
        </div>

        {notice && notice.type === 'error' && (
          <div className="w-full text-[11px] font-semibold text-red-700">{notice.text}</div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">
              Google Drive Image Storage
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All uploaded profile photos, teacher photos, attendance captures, marks images &amp; certificate PNGs auto-save into your designated Drive folder.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={TARGET_DRIVE_FOLDER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0b245b]"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Drive Folder
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>

          {driveAuth.connected && (
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-bold text-slate-600 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Disconnect
            </button>
          )}
        </div>
      </div>

      {/* Folder Target Info */}
      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-slate-700">Target Folder ID:</span>
        <span className="font-mono text-slate-600 break-all">{TARGET_DRIVE_FOLDER_ID}</span>
        {driveAuth.connected && driveAuth.user?.email && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-emerald-700">
              Connected as {driveAuth.user.email}
            </span>
          </>
        )}
      </div>

      {notice && (
        <div
          className={`text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {driveAuth.isCheckingAuth ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0b245b]" />
          Checking Google Drive connection...
        </div>
      ) : !driveAuth.connected ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-md">
            <div className="text-sm font-bold text-slate-900">
              Sign in with Google to Save All Images in Drive
            </div>
            <p className="text-xs text-slate-600">
              Connect your Google account that has edit access to folder{' '}
              <span className="font-mono font-semibold text-[#0b245b]">
                {TARGET_DRIVE_FOLDER_ID}
              </span>{' '}
              to automatically upload every portal image and view saved Drive photos here.
            </p>
          </div>
          <GoogleSignInButton
            onClick={() => void handleConnect()}
            loading={signingIn}
            label="Sign in with Google"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Action Toolbar when Connected */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5 text-[#e5a91f]" />
              )}
              {uploading ? 'Uploading...' : 'Upload Image to Drive'}
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={handleManualImageUpload}
              className="hidden"
            />

            {existingPortalPhotos.length > 0 && (
              <button
                type="button"
                disabled={syncingAll}
                onClick={() => void handleSyncExistingPhotos()}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {syncingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {syncingAll
                  ? 'Syncing...'
                  : `Sync Existing Photos (${existingPortalPhotos.length})`}
              </button>
            )}

            <button
              type="button"
              disabled={loadingFiles}
              onClick={() => void loadFiles()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Live Drive Folder Contents */}
          {loadingFiles ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 animate-pulse space-y-2"
                >
                  <div className="aspect-square rounded-lg bg-slate-200" />
                  <div className="h-3 bg-slate-200 rounded w-3/4" />
                </div>
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 py-8 px-4 text-center space-y-1.5">
              <ImageIcon className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                No images in this Google Drive folder yet
              </div>
              <p className="text-xs text-slate-500">
                Upload a profile photo, teacher photo, or click &ldquo;Upload Image to Drive&rdquo; above — it will appear here immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-600 tabular-nums">
                {files.length} image{files.length === 1 ? '' : 's'} saved in Google Drive folder
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[380px] overflow-y-auto pr-1">
                {files.map((file) => (
                  <div
                    key={file.id}
                    className="group rounded-xl border border-slate-200/90 bg-white overflow-hidden flex flex-col"
                  >
                    <div className="aspect-square bg-slate-100 relative overflow-hidden flex items-center justify-center">
                      {file.thumbnailLink ? (
                        <img
                          src={file.thumbnailLink}
                          alt={file.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-8 h-8 text-slate-400" />
                      )}
                    </div>
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="text-xs font-bold text-slate-900 truncate"
                          title={file.name}
                        >
                          {file.name}
                        </div>
                        <div className="text-[10.5px] text-slate-500 tabular-nums mt-0.5">
                          {formatFileSize(file.size)}
                          {file.createdTime
                            ? `${file.size ? ' · ' : ''}${new Date(file.createdTime).toLocaleDateString()}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                        {file.webViewLink ? (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0b245b] hover:underline"
                          >
                            View
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(file)}
                          title="Delete image from Google Drive"
                          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Explicit Confirmation Modal before Deleting a File from Google Drive */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-slate-900">
                Delete Image from Google Drive?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="font-bold text-slate-900 break-all">
                  &ldquo;{deleteTarget.name}&rdquo;
                </span>{' '}
                from your Google Drive folder? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleting ? 'Deleting...' : 'Delete File'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

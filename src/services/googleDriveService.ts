import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const TARGET_DRIVE_FOLDER_ID = '1Yz5Uoaqtva8y7W-uTuuMdVqCMiN6h2X0';
export const TARGET_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${TARGET_DRIVE_FOLDER_ID}`;

export const SCOPES = ['https://www.googleapis.com/auth/drive'];

export interface DriveImageFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
}

export interface DriveAuthState {
  isCheckingAuth: boolean;
  connected: boolean;
  user: User | null;
  accessToken: string | null;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// Keep OAuth access token strictly in memory (never in localStorage or sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;
let initialized = false;
let isCheckingAuth = true;

type DriveAuthListener = (state: DriveAuthState) => void;
const listeners = new Set<DriveAuthListener>();

function getSnapshot(): DriveAuthState {
  return {
    isCheckingAuth,
    connected: Boolean(cachedUser && cachedAccessToken),
    user: cachedUser,
    accessToken: cachedAccessToken,
  };
}

function notifyListeners(): void {
  const snap = getSnapshot();
  listeners.forEach((fn) => fn(snap));
}

export function initGoogleDriveAuth(): void {
  if (initialized) return;
  initialized = true;
  onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        cachedUser = user;
      } else if (!isSigningIn) {
        cachedUser = null;
        cachedAccessToken = null;
      }
    } else {
      cachedUser = null;
      cachedAccessToken = null;
    }
    isCheckingAuth = false;
    notifyListeners();
  });
}

export function subscribeDriveAuth(listener: DriveAuthListener): () => void {
  initGoogleDriveAuth();
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function isDriveConnected(): boolean {
  return Boolean(cachedUser && cachedAccessToken);
}

export function getDriveUser(): User | null {
  return cachedUser;
}

export async function connectGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  initGoogleDriveAuth();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access permission. Please try again.');
    }
    cachedUser = result.user;
    cachedAccessToken = credential.accessToken;
    isCheckingAuth = false;
    notifyListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  try {
    await auth.signOut();
  } finally {
    cachedUser = null;
    cachedAccessToken = null;
    isCheckingAuth = false;
    notifyListeners();
  }
}

function handleUnauthorizedIfNeeded(status: number): void {
  if (status === 401) {
    cachedAccessToken = null;
    cachedUser = null;
    notifyListeners();
  }
}

function sanitizeDriveFileName(name: string, fallbackExt = 'jpg'): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return `SVN_Image_${Date.now()}.${fallbackExt}`;
  return cleaned;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    throw new Error('Invalid image data URL.');
  }
  const mimeType = match[1].toLowerCase();
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext =
    mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
    ext,
  };
}

async function uploadBlobToTargetFolder(
  blob: Blob,
  mimeType: string,
  fileName: string,
  description?: string
): Promise<DriveImageFile> {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('Google Drive is not connected. Sign in with Google first.');
  }

  const metadata = {
    name: fileName,
    mimeType,
    parents: [TARGET_DRIVE_FOLDER_ID],
    description:
      description || 'Uploaded from S.V.N Gurukulam Residential School Management Portal',
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', blob, fileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,createdTime,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    }
  );

  handleUnauthorizedIfNeeded(res.status);

  if (!res.ok) {
    let errDetail = `Google Drive upload failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errDetail = json.error.message;
    } catch {
      // ignore parse failure
    }
    if (res.status === 404) {
      throw new Error(
        'Target Google Drive folder not found or your Google account does not have write access to it.'
      );
    }
    if (res.status === 401) {
      throw new Error('Google Drive session expired. Please sign in with Google again.');
    }
    throw new Error(errDetail);
  }

  return (await res.json()) as DriveImageFile;
}

export async function uploadImageDataUrlToDrive(
  dataUrl: string,
  baseName: string,
  description?: string
): Promise<DriveImageFile> {
  const { blob, mimeType, ext } = dataUrlToBlob(dataUrl);
  const safeBase = sanitizeDriveFileName(baseName, ext);
  const finalName = /\.(jpg|jpeg|png|webp)$/i.test(safeBase)
    ? safeBase
    : `${safeBase}.${ext}`;
  return uploadBlobToTargetFolder(blob, mimeType, finalName, description);
}

export async function uploadImageFileToDrive(
  file: File,
  customPrefix?: string,
  description?: string
): Promise<DriveImageFile> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const inferredMime =
    file.type && file.type.startsWith('image/')
      ? file.type === 'image/jpg'
        ? 'image/jpeg'
        : file.type
      : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : '';

  if (!inferredMime) {
    throw new Error('Only image files can be saved to the Drive images folder.');
  }
  const fallbackExt =
    inferredMime.includes('png') ? 'png' : inferredMime.includes('webp') ? 'webp' : 'jpg';
  const rawName = customPrefix ? `${customPrefix}_${file.name}` : file.name;
  const finalName = sanitizeDriveFileName(rawName, ext || fallbackExt);
  return uploadBlobToTargetFolder(file, inferredMime, finalName, description);
}

/**
 * Best-effort auto-backup helper for portal image uploads when Google Drive is already connected.
 * Returns { uploaded: true, file } if saved, or { uploaded: false, reason } otherwise.
 */
export async function tryAutoSaveImageToDrive(
  source: { dataUrl: string } | { file: File },
  nameHint: string,
  description?: string
): Promise<{ uploaded: boolean; file?: DriveImageFile; error?: string }> {
  if (!isDriveConnected()) {
    return { uploaded: false };
  }
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const saved =
      'dataUrl' in source
        ? await uploadImageDataUrlToDrive(source.dataUrl, `${nameHint}_${stamp}`, description)
        : await uploadImageFileToDrive(source.file, `${nameHint}_${stamp}`, description);
    return { uploaded: true, file: saved };
  } catch (err) {
    return {
      uploaded: false,
      error: err instanceof Error ? err.message : 'Google Drive upload failed.',
    };
  }
}

export async function listDriveFolderImages(): Promise<DriveImageFile[]> {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('Google Drive is not connected.');
  }

  const q = encodeURIComponent(
    `'${TARGET_DRIVE_FOLDER_ID}' in parents and trashed = false and mimeType contains 'image/'`
  );
  const fields = encodeURIComponent(
    'files(id,name,mimeType,size,createdTime,webViewLink,thumbnailLink)'
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime%20desc&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=${fields}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  handleUnauthorizedIfNeeded(res.status);

  if (!res.ok) {
    let errDetail = `Could not load Google Drive folder (${res.status})`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errDetail = json.error.message;
    } catch {
      // ignore
    }
    if (res.status === 401) {
      throw new Error('Google Drive session expired. Please sign in with Google again.');
    }
    throw new Error(errDetail);
  }

  const data = (await res.json()) as { files?: DriveImageFile[] };
  return data.files || [];
}

export async function deleteDriveImageFile(fileId: string): Promise<void> {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('Google Drive is not connected.');
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  handleUnauthorizedIfNeeded(res.status);

  if (!res.ok && res.status !== 204) {
    let errDetail = `Failed to delete file from Google Drive (${res.status})`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errDetail = json.error.message;
    } catch {
      // ignore
    }
    throw new Error(errDetail);
  }
}

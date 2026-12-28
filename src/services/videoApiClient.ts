import { apiRequest } from './apiClient';
import type {
  ImageKitVideoUploadAuth,
  SchoolVideoRecord,
  VideoCategory,
  VideoScope,
  VideoSourceType,
} from '../types/videos';

export interface ListVideosResponse {
  videos: SchoolVideoRecord[];
  imagekitConfigured: boolean;
  canUploadAll: boolean;
  canManage: boolean;
}

export interface PublicVideoItem {
  id: string;
  title: string;
  description: string;
  category: VideoCategory;
  sourceType: VideoSourceType;
  videoUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  createdAt: string;
}

export async function fetchPublicVideosApi(): Promise<{ videos: PublicVideoItem[] }> {
  const res = await fetch('/api/videos/public', { method: 'GET' });
  if (!res.ok) return { videos: [] };
  const data = (await res.json().catch(() => ({}))) as { videos?: PublicVideoItem[] };
  return { videos: Array.isArray(data.videos) ? data.videos : [] };
}

export function fetchVideosApi(params?: {
  scope?: VideoScope;
  className?: string;
  category?: string;
  search?: string;
}): Promise<ListVideosResponse> {
  const qs = new URLSearchParams();
  if (params?.scope) qs.set('scope', params.scope);
  if (params?.className) qs.set('className', params.className);
  if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  const qStr = qs.toString();
  return apiRequest<ListVideosResponse>(`/api/videos${qStr ? `?${qStr}` : ''}`);
}

export function requestVideoUploadAuthApi(scope: VideoScope): Promise<ImageKitVideoUploadAuth> {
  return apiRequest<ImageKitVideoUploadAuth>('/api/videos/auth-upload', {
    method: 'POST',
    body: JSON.stringify({ scope }),
  });
}

export function createVideoApi(payload: {
  title: string;
  description: string;
  scope: VideoScope;
  className?: string;
  subject?: string;
  category: VideoCategory;
  sourceType: VideoSourceType;
  videoUrl: string;
  thumbnailUrl?: string;
  storageFileId?: string;
  fileSize?: number;
  mimeType?: string;
  isPublic?: boolean;
}): Promise<{ video: SchoolVideoRecord }> {
  return apiRequest<{ video: SchoolVideoRecord }>('/api/videos', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateVideoApi(
  id: string,
  payload: {
    title?: string;
    description?: string;
    scope?: VideoScope;
    className?: string;
    subject?: string;
    category?: VideoCategory;
    isPublic?: boolean;
  }
): Promise<{ video: SchoolVideoRecord }> {
  return apiRequest<{ video: SchoolVideoRecord }>(`/api/videos/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteVideoApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/videos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export interface DirectImageKitVideoResult {
  url: string;
  fileId: string;
  size: number;
  mimeType: string;
  thumbnailUrl?: string;
}

/**
 * Uploads a video file directly from browser to ImageKit with real-time progress.
 * Bypasses serverless payload limits (supports up to 100 MB).
 */
export function uploadVideoDirectlyToImageKit(
  file: File,
  auth: ImageKitVideoUploadAuth,
  onProgress?: (pct: number) => void
): Promise<DirectImageKitVideoResult> {
  return new Promise((resolve, reject) => {
    const safeBase =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 40) || 'school_video';
    const extMatch = file.name.match(/\.([a-zA-Z0-9]{2,5})$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
    const finalName = `${safeBase}_${Date.now()}.${ext}`;

    const form = new FormData();
    form.append('file', file);
    form.append('fileName', finalName);
    form.append('publicKey', auth.publicKey);
    form.append('signature', auth.signature);
    form.append('expire', String(auth.expire));
    form.append('token', auth.token);
    form.append('folder', auth.folder);
    form.append('useUniqueFileName', 'true');
    form.append('isPrivateFile', 'false');
    form.append('tags', 'school_video');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload', true);
    xhr.timeout = 5 * 60 * 1000; // 5 min for large mobile uploads

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          url?: string;
          fileId?: string;
          size?: number;
          thumbnailUrl?: string;
          message?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
          onProgress?.(100);
          resolve({
            url: parsed.url,
            fileId: String(parsed.fileId || ''),
            size: Number(parsed.size || file.size || 0),
            mimeType: file.type || `video/${ext}`,
            thumbnailUrl: parsed.thumbnailUrl,
          });
        } else {
          reject(new Error(parsed.message || `Video upload failed (HTTP ${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Video upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading video. Check internet connection.'));
    xhr.ontimeout = () => reject(new Error('Video upload timed out. Try a smaller file or better connection.'));
    xhr.send(form);
  });
}

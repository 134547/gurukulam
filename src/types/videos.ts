export type VideoScope = 'all' | 'class';

export type VideoSourceType = 'imagekit' | 'youtube' | 'link';

export const VIDEO_CATEGORIES = [
  'Lecture / Class',
  'Homework Help',
  'School Event',
  'Notice / Message',
  'Hostel Life',
  'Sports / Activity',
  'General',
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export interface SchoolVideoRecord {
  id: string;
  title: string;
  description: string;
  scope: VideoScope;
  className: string;
  subject: string;
  category: VideoCategory;
  sourceType: VideoSourceType;
  videoUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  storageFileId?: string;
  fileSize?: number;
  mimeType?: string;
  isPublic: boolean;
  uploadedBy: string;
  uploadedById?: string;
  uploadedByRole: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImageKitVideoUploadAuth {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  folder: string;
  maxBytes: number;
}

export function parseYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
      }
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
      return match ? match[1] : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildYouTubeEmbedUrl(videoId: string): string {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return '';
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return '';
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function parseGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const host = parsed.hostname.toLowerCase();
    if (host !== 'drive.google.com') return null;
    const m = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{15,60})/);
    if (m) return m[1];
    const idParam = parsed.searchParams.get('id') || '';
    return /^[A-Za-z0-9_-]{15,60}$/.test(idParam) ? idParam : null;
  } catch {
    return null;
  }
}

export function isSafeHttpsVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && parsed.hostname.length > 2;
  } catch {
    return false;
  }
}

export function formatFileSizeLabel(bytes?: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

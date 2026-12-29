import crypto from 'crypto';
import type { MediaCategory } from './tursoMedia.ts';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB cap per image
const IMAGEKIT_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload';
const IMAGEKIT_LIST_URL = 'https://api.imagekit.io/v1/files?limit=1';

const ALLOWED_IMAGE_MIME = new Map<string, { mime: string; ext: string }>([
  ['image/jpeg', { mime: 'image/jpeg', ext: 'jpg' }],
  ['image/jpg', { mime: 'image/jpeg', ext: 'jpg' }],
  ['image/png', { mime: 'image/png', ext: 'png' }],
  ['image/webp', { mime: 'image/webp', ext: 'webp' }],
  ['image/gif', { mime: 'image/gif', ext: 'gif' }],
]);

export interface ImageKitConfig {
  publicKey: string;
  privateKey: string;
  urlEndpoint: string;
  configured: boolean;
}

function cleanEnvSecret(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getImageKitConfig(): ImageKitConfig {
  const publicKey = cleanEnvSecret(process.env.IMAGEKIT_PUBLIC_KEY);
  const privateKey = cleanEnvSecret(process.env.IMAGEKIT_PRIVATE_KEY);
  const urlEndpoint = cleanEnvSecret(process.env.IMAGEKIT_URL_ENDPOINT).replace(/\/+$/, '');
  const validEndpoint = urlEndpoint.startsWith('https://');
  return {
    publicKey,
    privateKey,
    urlEndpoint,
    configured: Boolean(privateKey && validEndpoint),
  };
}

export function isImageKitConfigured(): boolean {
  return getImageKitConfig().configured;
}

/**
 * Validates that a URL is a safe ImageKit HTTPS URL matching the configured
 * IMAGEKIT_URL_ENDPOINT origin (or ik.imagekit.io host) to prevent SSRF/XSS.
 */
export function isImageKitUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith('https://') || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const cfg = getImageKitConfig();
    if (cfg.urlEndpoint) {
      try {
        const expected = new URL(cfg.urlEndpoint);
        if (parsed.origin === expected.origin && parsed.pathname.length > 1) {
          return true;
        }
      } catch {
        // fall through to ik.imagekit.io check
      }
    }
    // Also recognize valid ik.imagekit.io URLs if endpoint env changed or uses custom path
    return (
      (parsed.hostname === 'ik.imagekit.io' || parsed.hostname.endsWith('.imagekit.io')) &&
      parsed.pathname.length > 4
    );
  } catch {
    return false;
  }
}

function parseImageDataUrl(raw: string): { mimeType: string; ext: string; base64: string; sizeBytes: number } | null {
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const meta = ALLOWED_IMAGE_MIME.get(match[1].toLowerCase());
  if (!meta) return null;
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64) return null;
  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > MAX_IMAGE_BYTES) return null;
  return { mimeType: meta.mime, ext: meta.ext, base64: cleanBase64, sizeBytes: approxBytes };
}

function buildBasicAuthHeader(privateKey: string): string {
  return `Basic ${Buffer.from(`${privateKey}:`, 'utf8').toString('base64')}`;
}

export interface ImageKitUploadMetadata {
  url: string;
  fileId: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  fileFormat: string;
  width: number;
  height: number;
  thumbnailUrl: string;
  storageProvider: 'imagekit';
}

export function buildImageKitThumbnailUrl(url: string, width = 320, height = 240): string {
  const trimmed = String(url || '').trim();
  if (!isImageKitUrl(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const w = Math.max(64, Math.min(1200, Math.round(width)));
    const h = Math.max(64, Math.min(1200, Math.round(height)));
    parsed.searchParams.set('tr', `w-${w},h-${h},c-maintain_ratio,fo-auto`);
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export async function uploadImageToImageKitWithMetadata(
  rawDataUrl: string,
  options: {
    category: MediaCategory;
    ownerRef?: string;
    fileName?: string;
    isPrivate?: boolean;
  }
): Promise<ImageKitUploadMetadata> {
  const cfg = getImageKitConfig();
  if (!cfg.configured) {
    throw new Error(
      'ImageKit is not configured yet. Please add IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, and IMAGEKIT_URL_ENDPOINT in Settings -> Secrets.'
    );
  }

  const parsed = parseImageDataUrl(rawDataUrl);
  if (!parsed) {
    throw new Error('Invalid image format or file exceeds 5 MB limit.');
  }

  const safeCat = options.category.replace(/[^a-z0-9_-]/gi, '_').slice(0, 40) || 'other';
  const randId = crypto.randomBytes(12).toString('hex');
  const originalFileName = (options.fileName || `${safeCat}.${parsed.ext}`).slice(0, 180);
  const safeBase =
    (options.fileName || safeCat)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || safeCat;
  const finalName = `${safeBase}_${randId}.${parsed.ext}`;

  const fileBuffer = Buffer.from(parsed.base64, 'base64');
  const fileBlob = new Blob([fileBuffer], { type: parsed.mimeType });
  const form = new FormData();
  form.append('file', fileBlob, finalName);
  form.append('fileName', finalName);
  form.append('folder', `/svn-gurukulam/${safeCat}`);
  form.append('useUniqueFileName', 'true');
  // Use unguessable random filenames so <img>, print, and PDF exports work cleanly while staying non-enumerable
  form.append('isPrivateFile', 'false');
  form.append('tags', `${safeCat}${options.isPrivate ? ',sensitive' : ''}`);

  let response: Response;
  try {
    response = await fetch(IMAGEKIT_UPLOAD_URL, {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
      },
      body: form,
      signal: AbortSignal.timeout(25000),
    });
  } catch (netErr) {
    const msg = netErr instanceof Error ? netErr.message : 'Network error';
    if (/timeout|abort/i.test(msg)) {
      throw new Error('ImageKit upload timed out. Please try a smaller image or retry.');
    }
    throw new Error(`ImageKit upload network error: ${msg.slice(0, 140)}`);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    let apiMessage = '';
    try {
      const parsedErr = JSON.parse(errText) as { message?: string; error?: string };
      apiMessage = String(parsedErr?.message || parsedErr?.error || '').trim();
    } catch {
      apiMessage = errText.replace(/\s+/g, ' ').trim();
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `ImageKit authentication failed (HTTP ${response.status}). Please verify IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT in Settings -> Secrets.`
      );
    }
    throw new Error(
      `ImageKit upload failed (HTTP ${response.status})${apiMessage ? `: ${apiMessage.slice(0, 160)}` : ''}`
    );
  }

  const data = (await response.json()) as {
    url?: string;
    fileId?: string;
    name?: string;
    size?: number;
    width?: number;
    height?: number;
    thumbnailUrl?: string;
  };
  if (!data?.url || !isImageKitUrl(data.url)) {
    throw new Error('ImageKit upload succeeded but returned an unexpected URL.');
  }

  return {
    url: data.url,
    fileId: String(data.fileId || ''),
    fileName: String(data.name || finalName),
    originalFileName,
    fileSize: Number(data.size || parsed.sizeBytes || 0),
    mimeType: parsed.mimeType,
    fileFormat: parsed.ext,
    width: Math.max(0, Math.round(Number(data.width || 0))),
    height: Math.max(0, Math.round(Number(data.height || 0))),
    thumbnailUrl: data.thumbnailUrl && isImageKitUrl(data.thumbnailUrl)
      ? data.thumbnailUrl
      : buildImageKitThumbnailUrl(data.url, 320, 240),
    storageProvider: 'imagekit',
  };
}

export async function uploadImageToImageKit(
  rawDataUrl: string,
  options: {
    category: MediaCategory;
    ownerRef?: string;
    fileName?: string;
    isPrivate?: boolean;
  }
): Promise<string> {
  const uploaded = await uploadImageToImageKitWithMetadata(rawDataUrl, options);
  return uploaded.url;
}

/**
 * SSRF-safe server-side download for ImageKit images (used by Gemini teacher face verification).
 */
export async function fetchImageKitInlineData(
  url: string
): Promise<{ mimeType: string; data: string } | null> {
  if (!isImageKitUrl(url)) return null;
  const cfg = getImageKitConfig();
  try {
    const target = new URL(url);
    const allowedHost = cfg.urlEndpoint ? new URL(cfg.urlEndpoint).hostname : 'ik.imagekit.io';
    if (target.hostname !== allowedHost && target.hostname !== 'ik.imagekit.io') {
      return null;
    }
    const resp = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) return null;
    const rawMime = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const meta = ALLOWED_IMAGE_MIME.get(rawMime);
    if (!meta) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    return { mimeType: meta.mime, data: buf.toString('base64') };
  } catch {
    return null;
  }
}

export async function getImageKitStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  urlEndpoint: string;
  hasPublicKey: boolean;
  error?: string;
}> {
  const cfg = getImageKitConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      connected: false,
      urlEndpoint: cfg.urlEndpoint,
      hasPublicKey: Boolean(cfg.publicKey),
    };
  }
  try {
    const resp = await fetch(IMAGEKIT_LIST_URL, {
      method: 'GET',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return {
        configured: true,
        connected: false,
        urlEndpoint: cfg.urlEndpoint,
        hasPublicKey: Boolean(cfg.publicKey),
        error: `ImageKit API returned HTTP ${resp.status}: ${txt.slice(0, 140)}`,
      };
    }
    return {
      configured: true,
      connected: true,
      urlEndpoint: cfg.urlEndpoint,
      hasPublicKey: Boolean(cfg.publicKey),
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      urlEndpoint: cfg.urlEndpoint,
      hasPublicKey: Boolean(cfg.publicKey),
      error: err instanceof Error ? err.message : 'Unable to reach ImageKit API.',
    };
  }
}

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB direct-to-ImageKit upload cap

/**
 * Generates short-lived HMAC-SHA1 authentication parameters so the browser can
 * upload video files directly to ImageKit (bypassing serverless body size limits)
 * without ever exposing IMAGEKIT_PRIVATE_KEY.
 */
export function createImageKitClientUploadAuth(folder = '/svn-gurukulam/videos'): {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  folder: string;
  maxBytes: number;
} {
  const cfg = getImageKitConfig();
  if (!cfg.configured || !cfg.publicKey) {
    throw new Error(
      'ImageKit client upload requires IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, and IMAGEKIT_URL_ENDPOINT.'
    );
  }
  const token = crypto.randomBytes(18).toString('hex');
  const expire = Math.floor(Date.now() / 1000) + 15 * 60; // 15 minutes
  const signature = crypto
    .createHmac('sha1', cfg.privateKey)
    .update(`${token}${expire}`)
    .digest('hex');

  return {
    token,
    expire,
    signature,
    publicKey: cfg.publicKey,
    urlEndpoint: cfg.urlEndpoint,
    folder,
    maxBytes: MAX_VIDEO_BYTES,
  };
}

export function buildImageKitVideoThumbnailUrl(url: string): string {
  const trimmed = String(url || '').trim();
  if (!isImageKitUrl(trimmed)) return '';
  try {
    const clean = trimmed.split('?')[0];
    return `${clean}/ik-thumbnail.jpg?tr=w-480,h-270`;
  } catch {
    return '';
  }
}

export async function deleteImageKitFileBestEffort(fileId?: string): Promise<void> {
  const id = String(fileId || '').trim();
  if (!id || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) return;
  const cfg = getImageKitConfig();
  if (!cfg.configured) return;
  try {
    await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
      },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // Best-effort cleanup only
  }
}


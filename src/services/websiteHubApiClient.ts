import type {
  GalleryAlbumRecord,
  PostAttachmentRecord,
  PostCategory,
  PostStatus,
  PublicWebsiteFeed,
  PublicWebsitePost,
  WebsiteHubOverview,
  WebsitePostRecord,
  WhatsAppDispatchGroupResult,
  WhatsAppGatewayStatus,
  WhatsAppGroupCategory,
  WhatsAppGroupRecord,
  WhatsAppShareHistoryRecord,
  WhatsAppShareStatus,
} from '../types/websiteHub';
import { getAuthToken } from './apiClient';

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

// ---------- Public Endpoints ----------

export async function fetchPublicWebsiteFeedApi(): Promise<PublicWebsiteFeed> {
  return reqJson<PublicWebsiteFeed>('/api/public/website/feed');
}

export async function fetchPublicPostBySlugApi(slug: string): Promise<PublicWebsitePost> {
  const data = await reqJson<{ post: PublicWebsitePost }>(
    `/api/public/website/posts/${encodeURIComponent(slug)}`
  );
  return data.post;
}

// ---------- Admin Endpoints ----------

export async function fetchWebsiteHubOverviewApi(): Promise<WebsiteHubOverview> {
  const data = await reqJson<{ overview: WebsiteHubOverview }>('/api/website/overview', {
    headers: authHeaders(),
  });
  return data.overview;
}

export async function uploadWebsiteAttachmentApi(payload: {
  dataUrl: string;
  fileName: string;
}): Promise<{
  kind: 'image' | 'pdf';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  storageProvider: 'imagekit' | 'turso';
}> {
  const data = await reqJson<{
    file: {
      kind: 'image' | 'pdf';
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      storageProvider: 'imagekit' | 'turso';
    };
  }>('/api/website/uploads', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return data.file;
}

export async function fetchWhatsAppGroupsApi(): Promise<{
  groups: WhatsAppGroupRecord[];
  canManageGroups: boolean;
}> {
  return reqJson<{ groups: WhatsAppGroupRecord[]; canManageGroups: boolean }>(
    '/api/website/whatsapp-groups',
    { headers: authHeaders() }
  );
}

export async function createWhatsAppGroupApi(payload: {
  name: string;
  category: WhatsAppGroupCategory;
  subLabel?: string;
  inviteLink: string;
  groupJid?: string;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<WhatsAppGroupRecord> {
  const data = await reqJson<{ group: WhatsAppGroupRecord }>('/api/website/whatsapp-groups', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return data.group;
}

export async function updateWhatsAppGroupApi(
  id: string,
  patch: Partial<{
    name: string;
    category: WhatsAppGroupCategory;
    subLabel: string;
    inviteLink: string;
    groupJid: string;
    isActive: boolean;
    sortOrder: number;
  }>
): Promise<WhatsAppGroupRecord> {
  const data = await reqJson<{ group: WhatsAppGroupRecord }>(
    `/api/website/whatsapp-groups/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return data.group;
}

export async function deleteWhatsAppGroupApi(id: string): Promise<void> {
  await reqJson(`/api/website/whatsapp-groups/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export async function fetchWebsitePostsApi(filters?: {
  category?: string;
  status?: string;
  className?: string;
  search?: string;
}): Promise<WebsitePostRecord[]> {
  const q = new URLSearchParams();
  if (filters?.category && filters.category !== 'ALL') q.set('category', filters.category);
  if (filters?.status && filters.status !== 'ALL') q.set('status', filters.status);
  if (filters?.className && filters.className !== 'ALL') q.set('className', filters.className);
  if (filters?.search?.trim()) q.set('search', filters.search.trim());
  const qs = q.toString();
  const data = await reqJson<{ posts: WebsitePostRecord[] }>(
    `/api/website/posts${qs ? `?${qs}` : ''}`,
    { headers: authHeaders() }
  );
  return data.posts;
}

export async function createWebsitePostApi(payload: {
  category: PostCategory;
  title: string;
  description: string;
  className?: string;
  subject?: string;
  eventDate?: string;
  publishDate: string;
  status: PostStatus;
  attachments: Array<Omit<PostAttachmentRecord, 'id' | 'createdAt' | 'postId'>>;
  selectedGroupIds: string[];
  autoSendWhatsApp?: boolean;
}): Promise<{
  post: WebsitePostRecord;
  postUrl: string;
  shareQueue: WhatsAppShareHistoryRecord[];
  dispatchResults?: WhatsAppDispatchGroupResult[];
}> {
  return reqJson('/api/website/posts', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
}

export async function updateWebsitePostApi(
  id: string,
  patch: Partial<{
    category: PostCategory;
    title: string;
    description: string;
    className: string;
    subject: string;
    eventDate: string;
    publishDate: string;
    status: PostStatus;
    attachments: Array<Omit<PostAttachmentRecord, 'id' | 'createdAt' | 'postId'>>;
    selectedGroupIds: string[];
  }>
): Promise<{ post: WebsitePostRecord; postUrl: string }> {
  return reqJson(`/api/website/posts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
}

export async function deleteWebsitePostApi(id: string): Promise<void> {
  await reqJson(`/api/website/posts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export async function fetchPostShareQueueApi(postId: string): Promise<{
  post: WebsitePostRecord;
  postUrl: string;
  queue: WhatsAppShareHistoryRecord[];
}> {
  return reqJson(`/api/website/posts/${encodeURIComponent(postId)}/share-queue`, {
    headers: authHeaders(),
  });
}

export async function syncPostShareQueueApi(
  postId: string,
  groupIds: string[]
): Promise<{ postUrl: string; queue: WhatsAppShareHistoryRecord[] }> {
  return reqJson(`/api/website/posts/${encodeURIComponent(postId)}/share-queue/sync`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ groupIds }),
  });
}

export async function fetchWhatsAppGatewayStatusApi(): Promise<WhatsAppGatewayStatus> {
  const data = await reqJson<{ status: WhatsAppGatewayStatus }>(
    '/api/website/whatsapp-gateway/status',
    { headers: authHeaders() }
  );
  return data.status;
}

export async function dispatchPostToWhatsAppGroupsApi(
  postId: string,
  opts?: { shareId?: string; groupIds?: string[] }
): Promise<{
  results: WhatsAppDispatchGroupResult[];
  summary: { sentCount: number; failedCount: number; pendingCount: number };
  queue: WhatsAppShareHistoryRecord[];
}> {
  return reqJson(`/api/website/posts/${encodeURIComponent(postId)}/send-whatsapp-groups`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(opts || {}),
  });
}

export async function fetchAllShareHistoryApi(): Promise<WhatsAppShareHistoryRecord[]> {
  const data = await reqJson<{ history: WhatsAppShareHistoryRecord[] }>(
    '/api/website/share-history',
    { headers: authHeaders() }
  );
  return data.history;
}

export async function updateShareHistoryStatusApi(
  id: string,
  status: WhatsAppShareStatus,
  note?: string
): Promise<void> {
  await reqJson(`/api/website/share-history/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ status, note: note || '' }),
  });
}

export async function fetchGalleryAlbumsApi(): Promise<GalleryAlbumRecord[]> {
  const data = await reqJson<{ albums: GalleryAlbumRecord[] }>('/api/website/gallery', {
    headers: authHeaders(),
  });
  return data.albums;
}

export async function createGalleryAlbumApi(payload: {
  title: string;
  description: string;
  eventDate: string;
  status: 'Draft' | 'Published';
  photos: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    url: string;
    caption?: string;
    storageProvider?: 'imagekit' | 'turso';
  }>;
}): Promise<GalleryAlbumRecord> {
  const data = await reqJson<{ album: GalleryAlbumRecord }>('/api/website/gallery', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return data.album;
}

export async function updateGalleryAlbumApi(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    eventDate: string;
    status: 'Draft' | 'Published';
    photos: Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      caption?: string;
      storageProvider?: 'imagekit' | 'turso';
    }>;
  }>
): Promise<GalleryAlbumRecord> {
  const data = await reqJson<{ album: GalleryAlbumRecord }>(
    `/api/website/gallery/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return data.album;
}

export async function deleteGalleryAlbumApi(id: string): Promise<void> {
  await reqJson(`/api/website/gallery/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

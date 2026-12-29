import { apiRequest } from './apiClient';
import type {
  StudentAccountDirectoryEntry,
  StudentAuthUser,
  StudentChatClassmate,
  StudentChatMessage,
  StudentChatSettings,
  StudentChatType,
  StudentPortalPayload,
} from '../types/studentAuth';

/**
 * Student session token is kept strictly in JS memory (never written to localStorage/sessionStorage).
 */
let inMemoryStudentToken: string | null = null;

export function setStudentToken(token: string | null): void {
  inMemoryStudentToken = token && token.trim() ? token.trim() : null;
}

export function getStudentToken(): string | null {
  return inMemoryStudentToken;
}

async function studentRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryStudentToken) {
    headers.set('Authorization', `Bearer ${inMemoryStudentToken}`);
  }
  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string };
    throw new Error(errObj?.error || `Request failed (HTTP ${res.status}).`);
  }
  return parsed as T;
}

// ---------- Student Portal APIs ----------

export async function loginStudentApi(credentials: {
  username: string;
  password: string;
}): Promise<{ token: string; student: StudentAuthUser }> {
  const data = await studentRequest<{ token: string; student: StudentAuthUser }>(
    '/api/student-auth/login',
    {
      method: 'POST',
      body: JSON.stringify(credentials),
    }
  );
  setStudentToken(data.token);
  return data;
}

export async function logoutStudentApi(): Promise<void> {
  try {
    if (inMemoryStudentToken) {
      await studentRequest('/api/student-auth/logout', { method: 'POST' });
    }
  } finally {
    setStudentToken(null);
  }
}

export function fetchStudentPortalMeApi(): Promise<StudentPortalPayload> {
  return studentRequest<StudentPortalPayload>('/api/student-portal/me', { method: 'GET' });
}

export function updateStudentPortalProfileApi(payload: {
  phone?: string;
  bloodGroup?: string;
  address?: string;
  dob?: string;
  photoDataUrl?: string;
}): Promise<{
  ok: boolean;
  student?: StudentAuthUser;
  profile: StudentPortalPayload['profile'];
}> {
  return studentRequest('/api/student-portal/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function changeStudentPortalPasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; isCustomPassword: boolean; passwordUpdatedAt?: string }> {
  return studentRequest('/api/student-portal/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- Staff / Class Teacher / Super Admin "User" Directory APIs ----------

export interface StudentUsersDirectoryResponse {
  entries: StudentAccountDirectoryEntry[];
  availableClasses: string[];
  scope: 'ALL' | 'CLASS';
  syncedCreated: number;
  syncedUpdated: number;
}

export function fetchStudentUsersDirectoryApi(params?: {
  className?: string;
  search?: string;
}): Promise<StudentUsersDirectoryResponse> {
  const qs = new URLSearchParams();
  if (params?.className && params.className !== 'ALL') qs.set('className', params.className);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  const qStr = qs.toString();
  return apiRequest<StudentUsersDirectoryResponse>(
    `/api/student-auth/directory${qStr ? `?${qStr}` : ''}`
  );
}

export function syncStudentUsersApi(): Promise<{
  ok: boolean;
  totalStudents: number;
  created: number;
  updated: number;
}> {
  return apiRequest('/api/student-auth/sync', { method: 'POST' });
}

export function resetStudentPasswordApi(
  studentId: string,
  newPassword?: string
): Promise<{
  ok: boolean;
  studentId: string;
  username: string;
  password: string;
  isCustomPassword: boolean;
  passwordUpdatedAt?: string;
}> {
  return apiRequest(`/api/student-auth/${encodeURIComponent(studentId)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify(newPassword ? { newPassword } : {}),
  });
}

// ---------- Student Original Uploaded Marksheet File (Strict Own-File Auth) ----------

export async function fetchStudentResultPdfBlobUrlApi(id: string): Promise<{
  blobUrl: string;
  mimeType: string;
}> {
  const headers = new Headers();
  if (inMemoryStudentToken) {
    headers.set('Authorization', `Bearer ${inMemoryStudentToken}`);
  }
  const res = await fetch(`/api/student-portal/result-pdfs/${encodeURIComponent(id)}/file`, {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    let msg = `Unable to open marksheet (HTTP ${res.status}).`;
    try {
      const parsed = JSON.parse(txt) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const mimeType = res.headers.get('Content-Type') || 'application/pdf';
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, mimeType };
}

// ---------- Student Class Chat APIs (Strictly Own Class + Super Admin Permission Gate) ----------

export function fetchStudentChatStatusApi(): Promise<{
  enabled: boolean;
  className: string;
  message: string;
}> {
  return studentRequest('/api/student-chat/status', { method: 'GET' });
}

export function fetchStudentChatClassmatesApi(): Promise<{
  className: string;
  totalClassCount: number;
  classmates: Array<StudentChatClassmate & { lastText?: string; lastAt?: string }>;
}> {
  return studentRequest('/api/student-chat/classmates', { method: 'GET' });
}

export function fetchStudentChatMessagesApi(params: {
  type: StudentChatType;
  peerId?: string;
}): Promise<{
  type: StudentChatType;
  className: string;
  peerId?: string;
  messages: StudentChatMessage[];
}> {
  const qs = new URLSearchParams();
  qs.set('type', params.type);
  if (params.type === 'direct' && params.peerId) {
    qs.set('peerId', params.peerId);
  }
  return studentRequest(`/api/student-chat/messages?${qs.toString()}`, { method: 'GET' });
}

export function sendStudentChatMessageApi(payload: {
  type: StudentChatType;
  peerId?: string;
  text: string;
}): Promise<{ message: StudentChatMessage }> {
  return studentRequest('/api/student-chat/messages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- Super Admin / Class Teacher Chat Permission & Moderation APIs ----------

export interface AdminChatClassRow {
  classKey: string;
  className: string;
  enabled: boolean;
  hasOverride: boolean;
  overrideValue: boolean | null;
  messageCount: number;
}

export function fetchAdminChatSettingsApi(): Promise<{
  settings: StudentChatSettings;
  classes: AdminChatClassRow[];
}> {
  return apiRequest('/api/student-chat/admin/settings');
}

export function updateAdminChatSettingsApi(payload: {
  globalEnabled?: boolean;
  classOverrides?: Record<string, boolean | null>;
}): Promise<{ ok: boolean; settings: StudentChatSettings }> {
  return apiRequest('/api/student-chat/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminClassMessagesApi(className: string): Promise<{
  className: string;
  messages: StudentChatMessage[];
}> {
  return apiRequest(`/api/student-chat/admin/messages?className=${encodeURIComponent(className)}`);
}

export function postAdminClassGroupMessageApi(payload: {
  className: string;
  text: string;
}): Promise<{ message: StudentChatMessage }> {
  return apiRequest('/api/student-chat/admin/group-message', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminChatMessageApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/student-chat/admin/messages/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

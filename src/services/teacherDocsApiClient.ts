import { apiRequest, getAuthToken } from './apiClient';
import type {
  AnyStaffDocumentCategory,
  TeacherDocsOverviewPayload,
  TeacherDocumentRecord,
  TeacherQualificationProfile,
} from '../types/teacherDocs';

export function fetchTeacherDocsOverviewApi(): Promise<TeacherDocsOverviewPayload> {
  return apiRequest<TeacherDocsOverviewPayload>('/api/teacher-documents/overview', {
    method: 'GET',
  });
}

export function saveTeacherQualificationApi(
  teacherId: string,
  payload: {
    highestQualification: string;
    degreeDetails: string;
    pgDetails: string;
    teachingCertDetails: string;
    experienceYears: string;
    classesTaught: string;
    subjectsTaught: string;
    specialization: string;
    notes: string;
  }
): Promise<{ ok: boolean; profile: TeacherQualificationProfile }> {
  return apiRequest(`/api/teacher-documents/qualification/${encodeURIComponent(teacherId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function uploadTeacherDocumentApi(payload: {
  teacherId?: string;
  category: AnyStaffDocumentCategory;
  title: string;
  institutionOrBoard?: string;
  passingYear?: string;
  gradeOrPercentage?: string;
  fileName: string;
  fileDataUrl: string;
  notes?: string;
}): Promise<{ document: TeacherDocumentRecord }> {
  return apiRequest('/api/teacher-documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function verifyTeacherDocumentApi(
  id: string,
  verified: boolean
): Promise<{ document: TeacherDocumentRecord }> {
  return apiRequest(`/api/teacher-documents/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    body: JSON.stringify({ verified }),
  });
}

export function deleteTeacherDocumentApi(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/teacher-documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * Fetches a teacher document securely with Bearer token and returns a local object URL
 * (so private teacher certificates are never exposed via unauthenticated links).
 */
export async function fetchTeacherDocumentBlobUrl(
  id: string,
  download = false
): Promise<{ url: string; mimeType: string }> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(
    `/api/teacher-documents/${encodeURIComponent(id)}/file${download ? '?download=1' : ''}`,
    { headers }
  );
  if (!res.ok) {
    throw new Error(`Unable to open document (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  return { url, mimeType: blob.type || 'application/octet-stream' };
}

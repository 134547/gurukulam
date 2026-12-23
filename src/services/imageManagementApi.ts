import { apiRequest } from './apiClient';
import type {
  ImageAssetRecord,
  ImageCategoryRecord,
  ImageListResponse,
  ImageManagementStats,
  ImageUploadLogRecord,
  ImageUsageRecord,
} from '../types/imageManagement';

export interface ImageSearchQuery {
  search?: string;
  categoryId?: string;
  uploadedBy?: string;
  dateFrom?: string;
  dateTo?: string;
  includeDeleted?: boolean;
  page?: number;
  pageSize?: number;
}

export function fetchImagesApi(params: ImageSearchQuery = {}): Promise<ImageListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.categoryId && params.categoryId !== 'ALL') qs.set('categoryId', params.categoryId);
  if (params.uploadedBy) qs.set('uploadedBy', params.uploadedBy);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  if (params.includeDeleted) qs.set('includeDeleted', '1');
  qs.set('page', String(params.page || 1));
  qs.set('pageSize', String(params.pageSize || 18));
  return apiRequest<ImageListResponse>(`/api/images?${qs.toString()}`);
}

export function fetchImageStatsApi(): Promise<ImageManagementStats> {
  return apiRequest<ImageManagementStats>('/api/images/stats');
}

export function fetchImageCategoriesApi(): Promise<{ categories: ImageCategoryRecord[] }> {
  return apiRequest('/api/images/categories');
}

export function createImageCategoryApi(payload: {
  categoryName: string;
  description?: string;
}): Promise<{ category: ImageCategoryRecord }> {
  return apiRequest('/api/images/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadImageAssetApi(payload: {
  dataUrl: string;
  fileName: string;
  categoryId: string;
  description?: string;
  altText?: string;
  moduleName?: string;
  recordId?: string;
  usageType?: string;
}): Promise<{ asset: ImageAssetRecord; duplicate: boolean }> {
  return apiRequest('/api/images/upload', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateImageAssetApi(
  id: string,
  payload: {
    fileName?: string;
    categoryId?: string;
    description?: string;
    altText?: string;
    isActive?: boolean;
  }
): Promise<{ asset: ImageAssetRecord }> {
  return apiRequest(`/api/images/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function replaceImageAssetApi(
  id: string,
  payload: { dataUrl: string; fileName: string }
): Promise<{ asset: ImageAssetRecord }> {
  return apiRequest(`/api/images/${encodeURIComponent(id)}/replace`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function addImageUsageApi(
  imageId: string,
  payload: { moduleName: string; recordId?: string; usageType?: string }
): Promise<{ usage: ImageUsageRecord }> {
  return apiRequest(`/api/images/${encodeURIComponent(imageId)}/usage`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function removeImageUsageApi(imageId: string, usageId: string): Promise<{ ok: true }> {
  return apiRequest(`/api/images/${encodeURIComponent(imageId)}/usage/${encodeURIComponent(usageId)}`, {
    method: 'DELETE',
  });
}

export function deleteImageAssetApi(id: string): Promise<{ ok: true }> {
  return apiRequest(`/api/images/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchImageLogsApi(imageId?: string, limit = 80): Promise<{ logs: ImageUploadLogRecord[] }> {
  if (imageId) {
    return apiRequest(`/api/images/${encodeURIComponent(imageId)}/logs`);
  }
  return apiRequest(`/api/images/logs?limit=${encodeURIComponent(String(limit))}`);
}

export function migrateLegacyMediaToImageManagerApi(): Promise<{
  scanned: number;
  imported: number;
  skipped: number;
}> {
  return apiRequest('/api/images/migrate-legacy', {
    method: 'POST',
  });
}

export function exportImageBackupApi(): Promise<Record<string, unknown>> {
  return apiRequest('/api/images/backup');
}

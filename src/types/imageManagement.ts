// Shared TypeScript types & category definitions for Turso Cloud Image Management
// (Actual image binaries stay in ImageKit; Turso stores URLs, metadata, usage links, and logs.)

export interface ImageCategoryRecord {
  id: string;
  categoryName: string;
  description: string;
  createdAt: string;
  imageCount?: number;
}

export interface ImageUsageRecord {
  id: string;
  imageId: string;
  moduleName: string;
  recordId: string;
  usageType: string;
  createdAt: string;
}

export interface ImageAssetRecord {
  id: string;
  imageUrl: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  fileFormat: string;
  width: number;
  height: number;
  storageProvider: string;
  storageFileId: string;
  thumbnailUrl: string;
  uploadedBy: string;
  uploadedByRole: string;
  categoryId: string;
  categoryName?: string;
  description: string;
  altText: string;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  isDeleted: boolean;
  usageCount?: number;
  usages?: ImageUsageRecord[];
}

export interface ImageUploadLogRecord {
  id: string;
  imageId: string;
  userId: string;
  action: string;
  createdAt: string;
  fileName?: string;
}

export interface ImageManagementStats {
  totalImages: number;
  activeImages: number;
  deletedImages: number;
  inUseImages: number;
  totalBytes: number;
  categoriesCount: number;
  totalLogs: number;
  byCategory: Array<{ categoryId: string; categoryName: string; count: number }>;
}

export interface ImageListResponse {
  items: ImageAssetRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const DEFAULT_IMAGE_CATEGORIES: Array<{
  id: string;
  categoryName: string;
  description: string;
}> = [
  { id: 'cat_school_gallery', categoryName: 'School Gallery', description: 'Campus photos, buildings, and general school showcase images.' },
  { id: 'cat_hostel_gallery', categoryName: 'Hostel Gallery', description: 'Hostel rooms, dining hall, study area, and campus hostel photos.' },
  { id: 'cat_student_profiles', categoryName: 'Student Profiles', description: 'Student passport photographs and admission profile photos.' },
  { id: 'cat_teacher_profiles', categoryName: 'Teacher Profiles', description: 'Faculty profile photos and biometric/face verification references.' },
  { id: 'cat_staff_profiles', categoryName: 'Staff Profiles', description: 'Administrative, hostel warden, and support staff profile photos.' },
  { id: 'cat_school_events', categoryName: 'School Events', description: 'Annual day, cultural programs, assemblies, and celebrations.' },
  { id: 'cat_hostel_events', categoryName: 'Hostel Events', description: 'Hostel celebrations, evening activities, and residential events.' },
  { id: 'cat_sports_activities', categoryName: 'Sports Activities', description: 'Athletic meets, tournaments, yoga, and playground activities.' },
  { id: 'cat_classroom', categoryName: 'Classroom', description: 'Smart classrooms, science/computer labs, and teaching moments.' },
  { id: 'cat_documents', categoryName: 'Documents', description: 'Scanned forms, notices, Aadhaar cards, and hostel documents.' },
  { id: 'cat_certificates', categoryName: 'Certificates', description: 'Achievement certificates, transfer certificates, and awards.' },
  { id: 'cat_id_cards', categoryName: 'ID Cards', description: 'ID card backgrounds, principal signatures, and badge assets.' },
  { id: 'cat_school_logo', categoryName: 'School Logo', description: 'Official S.V.N. Gurukulam emblem, banners, and branding assets.' },
  { id: 'cat_other_images', categoryName: 'Other Images', description: 'Uncategorized or general portal images.' },
];

export const HOSTEL_CATEGORY_IDS = new Set<string>([
  'cat_hostel_gallery',
  'cat_hostel_events',
  'cat_documents',
  'cat_other_images',
]);

export function mapLegacyMediaCategoryToCategoryId(legacyCategory: string): string {
  switch (String(legacyCategory || '').toLowerCase()) {
    case 'student':
    case 'admission_photo':
      return 'cat_student_profiles';
    case 'teacher':
      return 'cat_teacher_profiles';
    case 'staff':
    case 'profile':
      return 'cat_staff_profiles';
    case 'id_card':
      return 'cat_id_cards';
    case 'hostel_photo':
      return 'cat_hostel_gallery';
    case 'hostel_document':
    case 'admission_aadhaar':
      return 'cat_documents';
    case 'site_asset':
      return 'cat_school_logo';
    default:
      return 'cat_other_images';
  }
}

export function slugifyCategoryId(name: string): string {
  const clean = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return clean ? `cat_${clean}` : '';
}

export function isSafeHttpOrRelativeImageUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://')) return true;
  if (trimmed.startsWith('/api/media/')) return true;
  return false;
}

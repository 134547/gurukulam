import fs from 'fs';
import path from 'path';
import {
  getSuperAdmin,
  getUserProfilePhoto,
  listClassAdmins,
  listTeachers,
  migrateAndPurgeLegacyProfilePhotosMap,
  readLegacySupabaseStudentsOnce,
  saveUserProfilePhoto,
  upsertTeacher,
} from '../db/schoolRepo.ts';
import {
  getHostelData,
  getIdCardData,
  getOnlineAdmissionData,
  listStoredStaffAccounts,
  mutateHostelData,
  mutateIdCardData,
  mutateOnlineAdmissionData,
  readLegacySupabaseOnlineAdmissionsOnce,
  saveStaffAccount,
} from '../db/erpRepo.ts';
import { isSupabaseConfigured } from '../db/supabaseClient.ts';
import {
  ensureTursoSchema,
  getImageFromTurso,
  isTursoConfigured,
  isTursoMediaUrl,
  logTursoMigration,
  type MediaCategory,
} from '../db/tursoMedia.ts';
import {
  ensureTursoDataTables,
  findMediaAssetUrlInTurso,
  getTursoStudentsCount,
  readOnlineAdmissionStateFromTurso,
  recordMediaAssetInTurso,
  syncOnlineAdmissionStateToTurso,
  upsertStudentsBulkInTurso,
} from '../db/tursoTables.ts';
import {
  isImageKitConfigured,
  isImageKitUrl,
  uploadImageToImageKit,
} from '../db/imagekitMedia.ts';
import { sanitizeIdCardData } from '../types/idCard.ts';
import type { OnlineAdmissionRecord } from '../types/onlineAdmission.ts';

export interface TursoDataSyncResult {
  ok: boolean;
  studentsSynced: number;
  onlineAdmissionsSynced: number;
  admissionConfigOpen: boolean;
  errorCount: number;
  errors: string[];
}

export interface ImageKitMigrationResult {
  ok: boolean;
  migratedCount: number;
  skippedCount: number;
  siteAssetsSynced: number;
  errorCount: number;
  errors: string[];
}

const CORE_SITE_ASSETS: Array<{ relPath: string; ownerRef: string; mimeType: string; fileName: string }> = [
  {
    relPath: 'public/assets/aistudio/logo_of_gurukulam_1345_e918c5d7.png',
    ownerRef: 'site:school_logo',
    mimeType: 'image/png',
    fileName: 'school-logo.png',
  },
  {
    relPath: 'public/assets/report-card/emblem.png',
    ownerRef: 'site:report_card_emblem',
    mimeType: 'image/png',
    fileName: 'report-card-emblem.png',
  },
  {
    relPath: 'public/assets/report-card/header-banner.png',
    ownerRef: 'site:report_card_header',
    mimeType: 'image/png',
    fileName: 'report-card-header.png',
  },
  {
    relPath: 'public/assets/report-card/footer-banner.png',
    ownerRef: 'site:report_card_footer',
    mimeType: 'image/png',
    fileName: 'report-card-footer.png',
  },
  {
    relPath: 'public/assets/report-card/swami.png',
    ownerRef: 'site:swami_portrait',
    mimeType: 'image/png',
    fileName: 'swami-portrait.png',
  },
];

let activeDataSyncPromise: Promise<TursoDataSyncResult> | null = null;
let activeImageKitMigrationPromise: Promise<ImageKitMigrationResult> | null = null;

async function runDataSyncInternal(_actorName: string): Promise<TursoDataSyncResult> {
  if (!isTursoConfigured()) {
    throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are not configured in server secrets yet.');
  }
  await ensureTursoDataTables();

  const errors: string[] = [];
  let studentsSynced = 0;
  let onlineAdmissionsSynced = 0;
  let admissionConfigOpen = false;

  try {
    const existingStuCount = await getTursoStudentsCount();
    if (existingStuCount === 0 && isSupabaseConfigured()) {
      const legacyStudents = await readLegacySupabaseStudentsOnce();
      if (legacyStudents.length > 0) {
        studentsSynced = await upsertStudentsBulkInTurso(legacyStudents);
      }
    } else {
      studentsSynced = existingStuCount;
    }
  } catch (err) {
    errors.push(`students: ${err instanceof Error ? err.message : 'sync failed'}`);
  }

  try {
    const existingOa = await readOnlineAdmissionStateFromTurso();
    if (!existingOa && isSupabaseConfigured()) {
      const legacyOa = await readLegacySupabaseOnlineAdmissionsOnce();
      if (legacyOa) {
        admissionConfigOpen = Boolean(legacyOa.config.isOpen);
        const res = await syncOnlineAdmissionStateToTurso(legacyOa);
        onlineAdmissionsSynced = res.syncedApplications;
      }
    } else if (existingOa) {
      admissionConfigOpen = Boolean(existingOa.config.isOpen);
      onlineAdmissionsSynced = existingOa.applications.length;
    }
  } catch (err) {
    errors.push(`online_admissions: ${err instanceof Error ? err.message : 'sync failed'}`);
  }

  return {
    ok: true,
    studentsSynced,
    onlineAdmissionsSynced,
    admissionConfigOpen,
    errorCount: errors.length,
    errors: errors.slice(0, 20),
  };
}

export function syncStudentsAndAdmissionsToTurso(actorName: string): Promise<TursoDataSyncResult> {
  if (!activeDataSyncPromise) {
    activeDataSyncPromise = runDataSyncInternal(actorName).finally(() => {
      activeDataSyncPromise = null;
    });
  }
  return activeDataSyncPromise;
}

async function runImageKitMigrationInternal(actorName: string): Promise<ImageKitMigrationResult> {
  if (!isImageKitConfigured()) {
    throw new Error(
      'ImageKit is not configured yet. Please add IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, and IMAGEKIT_URL_ENDPOINT in Settings -> Secrets.'
    );
  }

  let migratedCount = 0;
  let skippedCount = 0;
  let siteAssetsSynced = 0;
  const errors: string[] = [];

  // Cache converted legacy /api/media/<id> -> ImageKit URL so duplicates never upload twice
  const convertedCache = new Map<string, string>();

  const migrateRefToImageKit = async (
    val: string | undefined,
    category: MediaCategory,
    ownerRef: string,
    fileName: string,
    isPrivate = false
  ): Promise<string | undefined> => {
    if (!val || !val.trim()) return val;
    const trimmed = val.trim();
    if (isImageKitUrl(trimmed)) {
      skippedCount += 1;
      return trimmed;
    }
    if (convertedCache.has(trimmed)) {
      return convertedCache.get(trimmed)!;
    }

    let dataUrl = '';
    if (/^data:image\//i.test(trimmed)) {
      dataUrl = trimmed;
    } else if (isTursoMediaUrl(trimmed)) {
      const mediaId = trimmed.slice('/api/media/'.length);
      const legacyImg = await getImageFromTurso(mediaId);
      if (!legacyImg) {
        skippedCount += 1;
        return trimmed;
      }
      dataUrl = `data:${legacyImg.mimeType};base64,${legacyImg.dataBuffer.toString('base64')}`;
    } else {
      skippedCount += 1;
      return trimmed;
    }

    try {
      const ikUrl = await uploadImageToImageKit(dataUrl, {
        category,
        ownerRef,
        fileName,
        isPrivate,
      });
      if (isTursoConfigured()) {
        await recordMediaAssetInTurso({
          category,
          ownerRef,
          fileName,
          imagekitUrl: ikUrl,
          isPrivate,
        }).catch(() => {});
        try {
          const [im, types] = await Promise.all([
            import('../db/tursoImageManager.ts'),
            import('../types/imageManagement.ts'),
          ]);
          await im.registerImageAssetInTurso({
            imageUrl: ikUrl,
            fileName,
            originalFileName: fileName,
            storageProvider: 'imagekit',
            uploadedBy: actorName || 'Migration',
            uploadedByRole: 'migration',
            categoryId: types.mapLegacyMediaCategoryToCategoryId(category),
            description: `Migrated (${category})`,
            altText: fileName,
            usage: ownerRef ? { moduleName: category, recordId: ownerRef, usageType: 'migrated' } : undefined,
          });
        } catch {
          // non-blocking metadata mirror
        }
      }
      convertedCache.set(trimmed, ikUrl);
      migratedCount += 1;
      return ikUrl;
    } catch (err) {
      errors.push(`${category}:${ownerRef}: ${err instanceof Error ? err.message : 'upload failed'}`);
      return trimmed;
    }
  };

  if (isSupabaseConfigured()) {
    // 1. User profile photos (Super Admin + Class Admins + Staff accounts)
    const [superAdmin, classAdmins, staffAccounts] = await Promise.all([
      getSuperAdmin().catch(() => null),
      listClassAdmins().catch(() => []),
      listStoredStaffAccounts().catch(() => []),
    ]);
    const userIds = Array.from(
      new Set(
        [
          superAdmin?.id,
          ...classAdmins.map((a) => a.id),
          ...staffAccounts.map((s) => s.id),
        ].filter((id): id is string => Boolean(id))
      )
    );
    for (const uid of userIds) {
      const curPhoto = await getUserProfilePhoto(uid).catch(() => '');
      if (curPhoto && (isTursoMediaUrl(curPhoto) || /^data:image\//i.test(curPhoto))) {
        const nextUrl = await migrateRefToImageKit(curPhoto, 'profile', uid, `profile-${uid}`, false);
        if (nextUrl && isImageKitUrl(nextUrl)) {
          await saveUserProfilePhoto(uid, nextUrl);
        }
      }
    }

    // Also sweep legacy base64 in avatars/profile-photos.json
    try {
      const legacyRes = await migrateAndPurgeLegacyProfilePhotosMap(async (uid, rawDataUrl) => {
        const url = await migrateRefToImageKit(rawDataUrl, 'profile', uid, `profile-${uid}`, false);
        return url && isImageKitUrl(url) ? url : '';
      });
      for (const entry of legacyRes.entries) {
        await saveUserProfilePhoto(entry.userId, entry.url).catch(() => {});
      }
    } catch (err) {
      errors.push(`legacy_profile_map: ${err instanceof Error ? err.message : 'failed'}`);
    }

    // 2. Staff directory photos
    for (const staff of staffAccounts) {
      if (staff.photoDataUrl && (isTursoMediaUrl(staff.photoDataUrl) || /^data:image\//i.test(staff.photoDataUrl))) {
        const nextUrl = await migrateRefToImageKit(
          staff.photoDataUrl,
          'staff',
          staff.id,
          staff.fullName || 'staff',
          false
        );
        if (nextUrl && isImageKitUrl(nextUrl)) {
          await saveStaffAccount({ ...staff, photoDataUrl: nextUrl });
        }
      }
    }

    // 3. Teachers directory photos
    const teachers = await listTeachers().catch(() => []);
    for (const t of teachers) {
      if (t.photoDataUrl && (isTursoMediaUrl(t.photoDataUrl) || /^data:image\//i.test(t.photoDataUrl))) {
        const nextUrl = await migrateRefToImageKit(t.photoDataUrl, 'teacher', t.id, t.name || 'teacher', false);
        if (nextUrl && isImageKitUrl(nextUrl)) {
          await upsertTeacher({ ...t, photoDataUrl: nextUrl });
        }
      }
    }

    // 4. Hostel student photos & image documents
    const hostel = await getHostelData();
    const hostelPhotoMap = new Map<string, string>();
    const hostelDocMap = new Map<string, string>();
    for (const prof of hostel.profiles || []) {
      if (prof.photoDataUrl && (isTursoMediaUrl(prof.photoDataUrl) || /^data:image\//i.test(prof.photoDataUrl))) {
        const url = await migrateRefToImageKit(
          prof.photoDataUrl,
          'hostel_photo',
          prof.studentId,
          `hostel-${prof.studentId}`,
          false
        );
        if (url && isImageKitUrl(url)) hostelPhotoMap.set(prof.studentId, url);
      }
      for (const doc of prof.documents || []) {
        if (
          doc.mimeType?.startsWith('image/') &&
          doc.dataUrl &&
          (isTursoMediaUrl(doc.dataUrl) || /^data:image\//i.test(doc.dataUrl))
        ) {
          const url = await migrateRefToImageKit(
            doc.dataUrl,
            doc.category === 'Photograph' ? 'hostel_photo' : 'hostel_document',
            prof.studentId,
            doc.fileName || doc.title || 'hostel-doc',
            doc.category !== 'Photograph'
          );
          if (url && isImageKitUrl(url)) hostelDocMap.set(`${prof.studentId}:${doc.id}`, url);
        }
      }
    }
    if (hostelPhotoMap.size > 0 || hostelDocMap.size > 0) {
      await mutateHostelData((cur) => ({
        next: {
          ...cur,
          profiles: (cur.profiles || []).map((prof) => ({
            ...prof,
            photoDataUrl: hostelPhotoMap.get(prof.studentId) || prof.photoDataUrl,
            documents: (prof.documents || []).map((doc) => ({
              ...doc,
              dataUrl: hostelDocMap.get(`${prof.studentId}:${doc.id}`) || doc.dataUrl,
            })),
          })),
        },
        result: true,
      }));
    }

    // 5. ID Card principal signature & profile photos
    const idCards = await getIdCardData();
    const nextSig = await migrateRefToImageKit(
      idCards.config.principalSignatureDataUrl,
      'id_card',
      'config:principal-signature',
      'principal-signature',
      false
    );
    const idPhotoMap = new Map<string, string>();
    for (const [k, prof] of Object.entries(idCards.profiles || {})) {
      if (prof.photoDataUrl && (isTursoMediaUrl(prof.photoDataUrl) || /^data:image\//i.test(prof.photoDataUrl))) {
        const url = await migrateRefToImageKit(prof.photoDataUrl, 'id_card', k, k.replace(/[^a-zA-Z0-9_-]/g, '_'), false);
        if (url && isImageKitUrl(url)) idPhotoMap.set(k, url);
      }
    }
    if ((nextSig && isImageKitUrl(nextSig) && nextSig !== idCards.config.principalSignatureDataUrl) || idPhotoMap.size > 0) {
      await mutateIdCardData((cur) => ({
        next: sanitizeIdCardData({
          config: {
            ...cur.config,
            principalSignatureDataUrl:
              nextSig && isImageKitUrl(nextSig) ? nextSig : cur.config.principalSignatureDataUrl,
          },
          profiles: Object.fromEntries(
            Object.entries(cur.profiles || {}).map(([k, p]) => [
              k,
              idPhotoMap.has(k) ? { ...p, photoDataUrl: idPhotoMap.get(k) } : p,
            ])
          ),
        }),
        result: true,
      }));
    }

  }

  // 6. Online Admission photos & Aadhaar card scans (works directly on Turso or Supabase!)
  if (isTursoConfigured() || isSupabaseConfigured()) {
    const admData = await getOnlineAdmissionData();
    const admPatchMap = new Map<string, Partial<OnlineAdmissionRecord>>();
    for (const appRec of admData.applications || []) {
      const patch: Partial<OnlineAdmissionRecord> = {};
      const pairs: Array<[keyof OnlineAdmissionRecord, 'admission_photo' | 'admission_aadhaar', boolean]> = [
        ['studentPhotoDataUrl', 'admission_photo', false],
        ['fatherPhotoDataUrl', 'admission_photo', false],
        ['motherPhotoDataUrl', 'admission_photo', false],
        ['studentAadhaarCardDataUrl', 'admission_aadhaar', true],
        ['fatherAadhaarCardDataUrl', 'admission_aadhaar', true],
        ['motherAadhaarCardDataUrl', 'admission_aadhaar', true],
      ];
      for (const [field, cat, isPriv] of pairs) {
        const raw = appRec[field];
        if (typeof raw === 'string' && (isTursoMediaUrl(raw) || /^data:image\//i.test(raw))) {
          const url = await migrateRefToImageKit(raw, cat, `${appRec.id}:${field}`, String(field), isPriv);
          if (url && isImageKitUrl(url)) {
            (patch as Record<string, string>)[field] = url;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        admPatchMap.set(appRec.id, patch);
      }
    }
    if (admPatchMap.size > 0) {
      await mutateOnlineAdmissionData((cur) => ({
        next: {
          ...cur,
          applications: cur.applications.map((a) =>
            admPatchMap.has(a.id) ? { ...a, ...admPatchMap.get(a.id)! } : a
          ),
        },
        result: true,
      }));
    }
  }

  // Upload core school branding assets to ImageKit (deduplicated via Turso media_assets)
  const rootDir = path.resolve(process.cwd());
  for (const asset of CORE_SITE_ASSETS) {
    try {
      if (isTursoConfigured()) {
        const existingUrl = await findMediaAssetUrlInTurso('site_asset', asset.ownerRef);
        if (existingUrl && isImageKitUrl(existingUrl)) {
          skippedCount += 1;
          continue;
        }
      }
      const fullPath = path.resolve(rootDir, asset.relPath);
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) continue;
      const buf = fs.readFileSync(fullPath);
      if (!buf.length || buf.length > 4 * 1024 * 1024) continue;
      const dataUrl = `data:${asset.mimeType};base64,${buf.toString('base64')}`;
      const ikUrl = await uploadImageToImageKit(dataUrl, {
        category: 'site_asset',
        ownerRef: asset.ownerRef,
        fileName: asset.fileName,
        isPrivate: false,
      });
      if (isTursoConfigured()) {
        await recordMediaAssetInTurso({
          category: 'site_asset',
          ownerRef: asset.ownerRef,
          fileName: asset.fileName,
          imagekitUrl: ikUrl,
          isPrivate: false,
        }).catch(() => {});
      }
      siteAssetsSynced += 1;
    } catch (err) {
      errors.push(`site_asset:${asset.ownerRef}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  if (isTursoConfigured()) {
    await ensureTursoSchema().catch(() => {});
    await logTursoMigration({
      actor: actorName,
      migratedCount,
      skippedCount,
      siteAssetsSynced,
      errorCount: errors.length,
      notes: 'Migrated images to ImageKit',
    }).catch(() => {});
  }

  return {
    ok: true,
    migratedCount,
    skippedCount,
    siteAssetsSynced,
    errorCount: errors.length,
    errors: errors.slice(0, 20),
  };
}

export function migrateAllImagesToImageKit(actorName: string): Promise<ImageKitMigrationResult> {
  if (!activeImageKitMigrationPromise) {
    activeImageKitMigrationPromise = runImageKitMigrationInternal(actorName).finally(() => {
      activeImageKitMigrationPromise = null;
    });
  }
  return activeImageKitMigrationPromise;
}

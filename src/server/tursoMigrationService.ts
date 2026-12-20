import fs from 'fs';
import path from 'path';
import {
  getSuperAdmin,
  getUserProfilePhoto,
  listClassAdmins,
  listTeachers,
  migrateAndPurgeLegacyProfilePhotosMap,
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
  saveStaffAccount,
} from '../db/erpRepo.ts';
import { isSupabaseConfigured } from '../db/supabaseClient.ts';
import {
  ensureTursoSchema,
  ensureUniqueMediaByOwner,
  isTursoConfigured,
  isTursoMediaUrl,
  logTursoMigration,
  persistImageToTurso,
  type MediaCategory,
} from '../db/tursoMedia.ts';
import { sanitizeIdCardData } from '../types/idCard.ts';
import type { OnlineAdmissionRecord } from '../types/onlineAdmission.ts';

export interface TursoMigrationResult {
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
  {
    relPath: 'public/pwa-192x192.png',
    ownerRef: 'site:pwa_icon_192',
    mimeType: 'image/png',
    fileName: 'pwa-192x192.png',
  },
  {
    relPath: 'public/pwa-512x512.png',
    ownerRef: 'site:pwa_icon_512',
    mimeType: 'image/png',
    fileName: 'pwa-512x512.png',
  },
  {
    relPath: 'public/apple-touch-icon.png',
    ownerRef: 'site:apple_touch_icon',
    mimeType: 'image/png',
    fileName: 'apple-touch-icon.png',
  },
];

let activeMigrationPromise: Promise<TursoMigrationResult> | null = null;

async function runMigrationInternal(actorName: string): Promise<TursoMigrationResult> {
  if (!isTursoConfigured()) {
    throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are not configured in server secrets yet.');
  }

  await ensureTursoSchema();
  let migratedCount = 0;
  let skippedCount = 0;
  let siteAssetsSynced = 0;
  const errors: string[] = [];

  const migrateField = async (
    val: string | undefined,
    category: MediaCategory,
    ownerRef: string,
    fileName: string,
    isPrivate = false
  ): Promise<string | undefined> => {
    if (!val || !val.trim()) return val;
    if (isTursoMediaUrl(val)) {
      skippedCount += 1;
      return val;
    }
    if (!/^data:image\//i.test(val.trim())) {
      skippedCount += 1;
      return val;
    }
    try {
      const url = await persistImageToTurso(val, { category, ownerRef, fileName, isPrivate });
      if (isTursoMediaUrl(url)) {
        migratedCount += 1;
        return url;
      }
      skippedCount += 1;
      return val;
    } catch (err) {
      errors.push(`${category}:${ownerRef}: ${err instanceof Error ? err.message : 'failed'}`);
      return val;
    }
  };

  // A. Sync core school branding & PWA image assets (idempotent by owner_ref)
  const rootDir = path.resolve(process.cwd());
  for (const asset of CORE_SITE_ASSETS) {
    try {
      const fullPath = path.resolve(rootDir, asset.relPath);
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) continue;
      const buf = fs.readFileSync(fullPath);
      if (!buf.length || buf.length > 4 * 1024 * 1024) continue;
      const dataUrl = `data:${asset.mimeType};base64,${buf.toString('base64')}`;
      const res = await ensureUniqueMediaByOwner(dataUrl, {
        category: 'site_asset',
        ownerRef: asset.ownerRef,
        fileName: asset.fileName,
        isPrivate: false,
      });
      if (res.inserted) siteAssetsSynced += 1;
      else if (res.url) skippedCount += 1;
    } catch (err) {
      errors.push(`site_asset:${asset.ownerRef}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  // B. Migrate all live Supabase inline base64 images into Turso
  if (isSupabaseConfigured()) {
    // 1. User profile photos (Super Admin + Class Admins + Staff login accounts)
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
      if (curPhoto && /^data:image\//i.test(curPhoto)) {
        const nextUrl = await migrateField(curPhoto, 'profile', uid, `profile-${uid}`, false);
        if (nextUrl && isTursoMediaUrl(nextUrl)) {
          await saveUserProfilePhoto(uid, nextUrl);
        }
      }
    }

    // Also sweep every key inside legacy Supabase Storage avatars/profile-photos.json
    try {
      const legacyRes = await migrateAndPurgeLegacyProfilePhotosMap(async (uid, rawDataUrl) => {
        const url = await migrateField(rawDataUrl, 'profile', uid, `profile-${uid}`, false);
        return url && isTursoMediaUrl(url) ? url : '';
      });
      for (const entry of legacyRes.entries) {
        await saveUserProfilePhoto(entry.userId, entry.url).catch(() => {});
      }
    } catch (err) {
      errors.push(`legacy_profile_map: ${err instanceof Error ? err.message : 'failed'}`);
    }

    // 2. Staff directory photos
    for (const staff of staffAccounts) {
      if (staff.photoDataUrl && /^data:image\//i.test(staff.photoDataUrl)) {
        const nextUrl = await migrateField(
          staff.photoDataUrl,
          'staff',
          staff.id,
          staff.fullName || 'staff',
          false
        );
        if (nextUrl && isTursoMediaUrl(nextUrl)) {
          await saveStaffAccount({ ...staff, photoDataUrl: nextUrl });
        }
      }
    }

    // 3. Teachers directory photos
    const teachers = await listTeachers().catch(() => []);
    for (const t of teachers) {
      if (t.photoDataUrl && /^data:image\//i.test(t.photoDataUrl)) {
        const nextUrl = await migrateField(t.photoDataUrl, 'teacher', t.id, t.name || 'teacher', false);
        if (nextUrl && isTursoMediaUrl(nextUrl)) {
          await upsertTeacher({ ...t, photoDataUrl: nextUrl });
        }
      }
    }

    // 4. Hostel student photos & image documents
    const hostel = await getHostelData();
    const hostelPhotoMap = new Map<string, string>();
    const hostelDocMap = new Map<string, string>();
    for (const prof of hostel.profiles || []) {
      if (prof.photoDataUrl && /^data:image\//i.test(prof.photoDataUrl)) {
        const url = await migrateField(
          prof.photoDataUrl,
          'hostel_photo',
          prof.studentId,
          `hostel-${prof.studentId}`,
          false
        );
        if (url && isTursoMediaUrl(url)) hostelPhotoMap.set(prof.studentId, url);
      }
      for (const doc of prof.documents || []) {
        if (doc.mimeType?.startsWith('image/') && doc.dataUrl && /^data:image\//i.test(doc.dataUrl)) {
          const url = await migrateField(
            doc.dataUrl,
            doc.category === 'Photograph' ? 'hostel_photo' : 'hostel_document',
            prof.studentId,
            doc.fileName || doc.title || 'hostel-doc',
            doc.category !== 'Photograph'
          );
          if (url && isTursoMediaUrl(url)) hostelDocMap.set(`${prof.studentId}:${doc.id}`, url);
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
    const nextSig = await migrateField(
      idCards.config.principalSignatureDataUrl,
      'id_card',
      'config:principal-signature',
      'principal-signature',
      false
    );
    const idPhotoMap = new Map<string, string>();
    for (const [k, prof] of Object.entries(idCards.profiles || {})) {
      if (prof.photoDataUrl && /^data:image\//i.test(prof.photoDataUrl)) {
        const url = await migrateField(prof.photoDataUrl, 'id_card', k, k.replace(/[^a-zA-Z0-9_-]/g, '_'), false);
        if (url && isTursoMediaUrl(url)) idPhotoMap.set(k, url);
      }
    }
    if ((nextSig && nextSig !== idCards.config.principalSignatureDataUrl) || idPhotoMap.size > 0) {
      await mutateIdCardData((cur) => ({
        next: sanitizeIdCardData({
          config: {
            ...cur.config,
            principalSignatureDataUrl:
              nextSig && isTursoMediaUrl(nextSig) ? nextSig : cur.config.principalSignatureDataUrl,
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

    // 6. Online Admission photos & Aadhaar card scans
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
        if (typeof raw === 'string' && /^data:image\//i.test(raw)) {
          const url = await migrateField(raw, cat, `${appRec.id}:${field}`, String(field), isPriv);
          if (url && isTursoMediaUrl(url)) {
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

  if (migratedCount > 0 || siteAssetsSynced > 0 || errors.length > 0 || actorName !== 'Startup Auto-Sync') {
    await logTursoMigration({
      actor: actorName,
      migratedCount,
      skippedCount,
      siteAssetsSynced,
      errorCount: errors.length,
      notes: errors.length > 0 ? errors.slice(0, 3).join('; ') : 'Completed cleanly',
    }).catch(() => {
      // non-fatal log failure
    });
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

export function migrateAllImagesToTurso(actorName: string): Promise<TursoMigrationResult> {
  if (!activeMigrationPromise) {
    activeMigrationPromise = runMigrationInternal(actorName).finally(() => {
      activeMigrationPromise = null;
    });
  }
  return activeMigrationPromise;
}

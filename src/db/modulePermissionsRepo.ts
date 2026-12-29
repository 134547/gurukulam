import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';
import {
  DEFAULT_MODULE_PERMISSIONS,
  MODULE_PERMISSION_LIST,
  type ModulePermissionKey,
  type ModulePermissionMap,
  type StoredModulePermissions,
} from '../types/modulePermissions.ts';
import {
  getStudentChatSettings,
  updateStudentChatSettings,
} from './studentChatRepo.ts';

const STORAGE_PATH = 'erp/module-permissions.json';

let permQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = permQueue.then(task, task);
  permQueue = next.catch(() => {});
  return next;
}

function normalizePermissions(raw: Partial<StoredModulePermissions> | null | undefined): StoredModulePermissions {
  const perms: ModulePermissionMap = { ...DEFAULT_MODULE_PERMISSIONS.permissions };
  if (raw?.permissions && typeof raw.permissions === 'object') {
    for (const meta of MODULE_PERMISSION_LIST) {
      if (typeof raw.permissions[meta.key] === 'boolean') {
        perms[meta.key] = raw.permissions[meta.key];
      }
    }
  }
  return {
    permissions: perms,
    studentResultPublished:
      typeof raw?.studentResultPublished === 'boolean'
        ? raw.studentResultPublished
        : DEFAULT_MODULE_PERMISSIONS.studentResultPublished,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export async function getModulePermissions(): Promise<StoredModulePermissions> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(STORAGE_PATH);
    if (error || !data) {
      // Sync chat flag from studentChatRepo so both stay consistent
      const chatSettings = await getStudentChatSettings().catch(() => null);
      const base = normalizePermissions(null);
      if (chatSettings) base.permissions.chat = Boolean(chatSettings.globalEnabled);
      return base;
    }
    const text = await data.text();
    if (!text.trim()) return normalizePermissions(null);
    const parsed = JSON.parse(text) as unknown;
    const dec = decryptJsonAtRest<Partial<StoredModulePermissions>>(parsed, {});
    const normalized = normalizePermissions(dec);
    const chatSettings = await getStudentChatSettings().catch(() => null);
    if (chatSettings) {
      normalized.permissions.chat = Boolean(chatSettings.globalEnabled);
    }
    return normalized;
  } catch {
    return normalizePermissions(null);
  }
}

async function writeModulePermissions(state: StoredModulePermissions): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const payload = encryptJsonAtRest(state);
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(STORAGE_PATH, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

export async function updateModulePermissions(
  patch: {
    permissions?: Partial<Record<ModulePermissionKey, boolean>>;
    studentResultPublished?: boolean;
  },
  updatedBy: string
): Promise<StoredModulePermissions> {
  return enqueue(async () => {
    const current = await getModulePermissions();
    const nextPerms: ModulePermissionMap = { ...current.permissions };
    if (patch.permissions && typeof patch.permissions === 'object') {
      for (const meta of MODULE_PERMISSION_LIST) {
        if (typeof patch.permissions[meta.key] === 'boolean') {
          nextPerms[meta.key] = Boolean(patch.permissions[meta.key]);
        }
      }
    }

    // Mirror Chat ON/OFF directly to studentChatRepo so Super Admin control is single source of truth!
    if (patch.permissions && typeof patch.permissions.chat === 'boolean') {
      await updateStudentChatSettings(
        { globalEnabled: patch.permissions.chat },
        updatedBy
      );
    }

    const nextState: StoredModulePermissions = {
      permissions: nextPerms,
      studentResultPublished:
        typeof patch.studentResultPublished === 'boolean'
          ? patch.studentResultPublished
          : current.studentResultPublished,
      updatedBy,
      updatedAt: new Date().toISOString(),
    };
    await writeModulePermissions(nextState);
    return nextState;
  });
}

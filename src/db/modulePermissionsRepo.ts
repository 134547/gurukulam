import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';
import {
  DEFAULT_MODULE_PERMISSIONS,
  EXTRA_PORTAL_MODULE_CATALOG,
  MODULE_PERMISSION_LIST,
  PROTECTED_NAV_TABS,
  type CustomModulePermission,
  type ModulePermissionMap,
  type StoredModulePermissions,
} from '../types/modulePermissions.ts';
import {
  getStudentChatSettings,
  updateStudentChatSettings,
} from './studentChatRepo.ts';

const STORAGE_PATH = 'erp/module-permissions.json';
const MAX_CUSTOM_MODULES = 40;
const BUILTIN_KEYS = new Set<string>(MODULE_PERMISSION_LIST.map((m) => m.key));
const ALLOWED_EXTRA_NAVTABS = new Set<string>(EXTRA_PORTAL_MODULE_CATALOG.map((m) => m.navTabId));

let permQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = permQueue.then(task, task);
  permQueue = next.catch(() => {});
  return next;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeCustomKey(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return slug ? (slug.startsWith('custom_') ? slug : `custom_${slug}`) : '';
}

function normalizeCustomModules(raw: unknown): CustomModulePermission[] {
  if (!Array.isArray(raw)) return [];
  const seenKeys = new Set<string>();
  const out: CustomModulePermission[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomModulePermission>;
    const key = sanitizeCustomKey(String(obj.key || obj.label || ''));
    const label = sanitizeText(obj.label, 60);
    if (!key || !label || BUILTIN_KEYS.has(key) || seenKeys.has(key)) continue;
    const navTabRaw = sanitizeText(obj.navTabId, 60);
    const navTabId =
      navTabRaw && !PROTECTED_NAV_TABS.has(navTabRaw) && ALLOWED_EXTRA_NAVTABS.has(navTabRaw)
        ? navTabRaw
        : undefined;
    seenKeys.add(key);
    out.push({
      key,
      label,
      description: sanitizeText(obj.description, 160) || 'Custom module ON/OFF permission.',
      ...(navTabId ? { navTabId } : {}),
      isCustom: true,
    });
    if (out.length >= MAX_CUSTOM_MODULES) break;
  }
  return out;
}

function normalizePermissions(
  raw: Partial<StoredModulePermissions> | null | undefined
): StoredModulePermissions {
  const customModules = normalizeCustomModules(raw?.customModules);
  const perms: ModulePermissionMap = { ...DEFAULT_MODULE_PERMISSIONS.permissions };
  if (raw?.permissions && typeof raw.permissions === 'object') {
    for (const meta of MODULE_PERMISSION_LIST) {
      if (typeof raw.permissions[meta.key] === 'boolean') {
        perms[meta.key] = raw.permissions[meta.key];
      }
    }
    for (const mod of customModules) {
      if (typeof raw.permissions[mod.key] === 'boolean') {
        perms[mod.key] = raw.permissions[mod.key];
      } else {
        perms[mod.key] = true;
      }
    }
  } else {
    for (const mod of customModules) {
      perms[mod.key] = true;
    }
  }
  return {
    permissions: perms,
    customModules,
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
    permissions?: Record<string, boolean>;
    studentResultPublished?: boolean;
  },
  updatedBy: string
): Promise<StoredModulePermissions> {
  return enqueue(async () => {
    const current = await getModulePermissions();
    const customModules = current.customModules || [];
    const customKeys = new Set<string>(customModules.map((m) => m.key));
    const nextPerms: ModulePermissionMap = { ...current.permissions };
    if (patch.permissions && typeof patch.permissions === 'object') {
      for (const [k, v] of Object.entries(patch.permissions)) {
        if (typeof v !== 'boolean') continue;
        if (BUILTIN_KEYS.has(k) || customKeys.has(k)) {
          nextPerms[k] = v;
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
      customModules,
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

export async function addModulePermissionEntry(
  input: {
    label: string;
    description?: string;
    navTabId?: string;
    enabled?: boolean;
  },
  updatedBy: string
): Promise<StoredModulePermissions> {
  return enqueue(async () => {
    const current = await getModulePermissions();
    const customModules = [...(current.customModules || [])];
    if (customModules.length >= MAX_CUSTOM_MODULES) {
      throw new Error(`Maximum ${MAX_CUSTOM_MODULES} added permissions allowed.`);
    }

    const label = sanitizeText(input.label, 60);
    if (!label || label.length < 2) {
      throw new Error('Permission naam kam se kam 2 characters ka hona chahiye.');
    }

    const navTabRaw = sanitizeText(input.navTabId, 60);
    if (navTabRaw && PROTECTED_NAV_TABS.has(navTabRaw)) {
      throw new Error('Dashboard, Settings aur Profile ko lock/hide nahi kiya ja sakta.');
    }
    const navTabId =
      navTabRaw && ALLOWED_EXTRA_NAVTABS.has(navTabRaw) ? navTabRaw : undefined;

    if (navTabId) {
      const dupBuiltin = MODULE_PERMISSION_LIST.find((m) => m.navTabId === navTabId);
      if (dupBuiltin) {
        throw new Error(`"${dupBuiltin.label}" pehle se Permission list me maujood hai.`);
      }
      const dupCustom = customModules.find((m) => m.navTabId === navTabId);
      if (dupCustom) {
        throw new Error(`"${dupCustom.label}" pehle se add kiya hua hai.`);
      }
    }

    const baseKey = sanitizeCustomKey(navTabId || label);
    if (!baseKey) {
      throw new Error('Valid permission naam likhein.');
    }
    let finalKey = baseKey;
    let suffix = 2;
    const usedKeys = new Set<string>([...BUILTIN_KEYS, ...customModules.map((m) => m.key)]);
    while (usedKeys.has(finalKey)) {
      finalKey = `${baseKey.slice(0, 32)}_${suffix}`;
      suffix += 1;
    }

    const catalogMatch = navTabId
      ? EXTRA_PORTAL_MODULE_CATALOG.find((c) => c.navTabId === navTabId)
      : undefined;

    const newEntry: CustomModulePermission = {
      key: finalKey,
      label,
      description:
        sanitizeText(input.description, 160) ||
        catalogMatch?.description ||
        'Custom module ON/OFF permission.',
      ...(navTabId ? { navTabId } : {}),
      isCustom: true,
    };

    customModules.push(newEntry);
    const nextPerms: ModulePermissionMap = {
      ...current.permissions,
      [finalKey]: input.enabled !== false,
    };

    const nextState: StoredModulePermissions = {
      permissions: nextPerms,
      customModules,
      studentResultPublished: current.studentResultPublished,
      updatedBy,
      updatedAt: new Date().toISOString(),
    };
    await writeModulePermissions(nextState);
    return nextState;
  });
}

export async function removeModulePermissionEntry(
  rawKey: string,
  updatedBy: string
): Promise<StoredModulePermissions> {
  return enqueue(async () => {
    const key = sanitizeText(rawKey, 60);
    if (BUILTIN_KEYS.has(key)) {
      throw new Error('Default built-in permissions ko remove nahi kiya ja sakta (sirf ON/OFF karein).');
    }
    const current = await getModulePermissions();
    const customModules = current.customModules || [];
    const filtered = customModules.filter((m) => m.key !== key);
    if (filtered.length === customModules.length) {
      throw new Error('Added permission entry nahi mili.');
    }
    const nextPerms: ModulePermissionMap = { ...current.permissions };
    delete nextPerms[key];

    const nextState: StoredModulePermissions = {
      permissions: nextPerms,
      customModules: filtered,
      studentResultPublished: current.studentResultPublished,
      updatedBy,
      updatedAt: new Date().toISOString(),
    };
    await writeModulePermissions(nextState);
    return nextState;
  });
}

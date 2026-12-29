import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  hashPassword,
  nowLabel,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';
import {
  buildDefaultStudentPassword,
  buildUniqueStudentUsername,
} from '../types/studentAuth.ts';
import type { StudentRecord } from '../types/school.ts';

export interface StoredStudentAccount {
  studentId: string;
  username: string;
  passwordHash: string;
  /** AES-256-GCM encrypted copy of password for authorized Class Teacher / Super Admin forgot-password lookup */
  displayPasswordEnc: unknown;
  isCustomPassword: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  passwordUpdatedAt?: string;
  /** Student-editable profile fields persisted in Supabase (encrypted at rest) */
  profileOverrides?: {
    phone?: string;
    bloodGroup?: string;
    address?: string;
    dob?: string;
    updatedAt?: string;
  };
}

const STORAGE_PATH = 'erp/student-accounts.json';

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

async function readAccountsMap(): Promise<Record<string, StoredStudentAccount>> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(STORAGE_PATH);
    if (error || !data) return {};
    const text = await data.text();
    if (!text.trim()) return {};
    const parsed = JSON.parse(text) as unknown;
    const decrypted = decryptJsonAtRest<{ accounts?: Record<string, StoredStudentAccount> }>(
      parsed,
      { accounts: {} }
    );
    return decrypted?.accounts && typeof decrypted.accounts === 'object' ? decrypted.accounts : {};
  } catch {
    return {};
  }
}

async function writeAccountsMap(accounts: Record<string, StoredStudentAccount>): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const payload = encryptJsonAtRest({
    version: 1,
    updatedAt: new Date().toISOString(),
    accounts,
  });
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(STORAGE_PATH, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

export function decryptStoredStudentPassword(
  acc: StoredStudentAccount,
  fallbackStudent?: Pick<StudentRecord, 'name' | 'admissionNo'>
): string {
  const decrypted = decryptJsonAtRest<string>(acc.displayPasswordEnc, '');
  if (typeof decrypted === 'string' && decrypted.length > 0) {
    return decrypted;
  }
  if (fallbackStudent) {
    return buildDefaultStudentPassword(fallbackStudent.name, fallbackStudent.admissionNo);
  }
  return '';
}

export async function listStoredStudentAccounts(): Promise<Record<string, StoredStudentAccount>> {
  return readAccountsMap();
}

export async function getStoredStudentAccountById(
  studentId: string
): Promise<StoredStudentAccount | null> {
  const map = await readAccountsMap();
  return map[studentId] || null;
}

/**
 * Automatically ensures every student in the roster has a Supabase login account.
 * Rule: username = student's normalized name (unique), password = first 4 letters of name + first 2 chars of admissionNo.
 * Never overwrites a custom password changed by a student or admin.
 */
export async function syncStudentAccountsWithRoster(
  students: StudentRecord[]
): Promise<{ accounts: Record<string, StoredStudentAccount>; created: number; updated: number }> {
  return enqueue(async () => {
    const accounts = await readAccountsMap();
    const takenUsernames = new Set<string>();
    for (const acc of Object.values(accounts)) {
      if (acc?.username) takenUsernames.add(acc.username.toLowerCase());
    }

    let created = 0;
    let updated = 0;
    const stamp = nowLabel();

    for (const stu of students) {
      if (!stu?.id) continue;
      const existing = accounts[stu.id];
      const defaultPwd = buildDefaultStudentPassword(stu.name, stu.admissionNo);

      if (!existing) {
        const username = buildUniqueStudentUsername(stu.name, stu.admissionNo, takenUsernames);
        takenUsernames.add(username.toLowerCase());
        accounts[stu.id] = {
          studentId: stu.id,
          username,
          passwordHash: hashPassword(defaultPwd),
          displayPasswordEnc: encryptJsonAtRest(defaultPwd),
          isCustomPassword: false,
          active: stu.status !== 'Inactive',
          createdAt: stamp,
          updatedAt: stamp,
        };
        created += 1;
      } else {
        let changed = false;
        const nextActive = stu.status !== 'Inactive';
        if (existing.active !== nextActive) {
          existing.active = nextActive;
          changed = true;
        }
        // Keep auto-generated username & password synced to the first-name rule (never overwrite custom passwords)
        if (!existing.isCustomPassword) {
          const oldUsername = existing.username.toLowerCase();
          const fullConcat = String(stu.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const desiredBase = buildUniqueStudentUsername(
            stu.name,
            stu.admissionNo,
            new Set(Array.from(takenUsernames).filter((u) => u !== oldUsername))
          );
          if (
            oldUsername !== desiredBase.toLowerCase() &&
            (oldUsername === fullConcat ||
              oldUsername.startsWith(fullConcat) ||
              oldUsername.length > desiredBase.length)
          ) {
            takenUsernames.delete(oldUsername);
            existing.username = desiredBase;
            takenUsernames.add(desiredBase.toLowerCase());
            changed = true;
          }
          const curPlain = decryptStoredStudentPassword(existing);
          if (curPlain !== defaultPwd) {
            existing.passwordHash = hashPassword(defaultPwd);
            existing.displayPasswordEnc = encryptJsonAtRest(defaultPwd);
            changed = true;
          }
        }
        if (changed) {
          existing.updatedAt = stamp;
          accounts[stu.id] = existing;
          updated += 1;
        }
      }
    }

    if (created > 0 || updated > 0) {
      await writeAccountsMap(accounts);
    }

    return { accounts, created, updated };
  });
}

export async function recordStudentLoginTimestamp(studentId: string): Promise<void> {
  await enqueue(async () => {
    const accounts = await readAccountsMap();
    const existing = accounts[studentId];
    if (!existing) return;
    existing.lastLoginAt = nowLabel();
    existing.updatedAt = nowLabel();
    accounts[studentId] = existing;
    await writeAccountsMap(accounts);
  }).catch(() => {});
}

export async function setStudentAccountPassword(
  studentId: string,
  newPlainPassword: string,
  isCustom: boolean
): Promise<StoredStudentAccount | null> {
  return enqueue(async () => {
    const accounts = await readAccountsMap();
    const existing = accounts[studentId];
    if (!existing) return null;
    const stamp = nowLabel();
    existing.passwordHash = hashPassword(newPlainPassword);
    existing.displayPasswordEnc = encryptJsonAtRest(newPlainPassword);
    existing.isCustomPassword = isCustom;
    existing.passwordUpdatedAt = stamp;
    existing.updatedAt = stamp;
    accounts[studentId] = existing;
    await writeAccountsMap(accounts);
    return existing;
  });
}

export async function updateStudentProfileOverrides(
  studentId: string,
  overrides: {
    phone?: string;
    bloodGroup?: string;
    address?: string;
    dob?: string;
  }
): Promise<StoredStudentAccount | null> {
  return enqueue(async () => {
    const accounts = await readAccountsMap();
    const existing = accounts[studentId];
    if (!existing) return null;
    const stamp = nowLabel();
    existing.profileOverrides = {
      ...(existing.profileOverrides || {}),
      ...overrides,
      updatedAt: stamp,
    };
    existing.updatedAt = stamp;
    accounts[studentId] = existing;
    await writeAccountsMap(accounts);
    return existing;
  });
}

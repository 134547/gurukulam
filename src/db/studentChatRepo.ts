import crypto from 'crypto';
import { getSupabaseClient } from './supabaseClient.ts';
import {
  ensureResultPdfBucket,
  ensureSchoolInitialized,
  RESULT_PDF_BUCKET,
} from './schoolRepo.ts';
import { decryptJsonAtRest, encryptJsonAtRest } from '../server/cryptoUtil.ts';
import type { StudentChatMessage, StudentChatSettings } from '../types/studentAuth.ts';

interface StoredChatDocument {
  version: number;
  settings: StudentChatSettings;
  messages: StudentChatMessage[];
  updatedAt: string;
}

const STORAGE_PATH = 'erp/student-chat.json';
const MAX_MESSAGES = 2500;

let chatWriteQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = chatWriteQueue.then(task, task);
  chatWriteQueue = next.catch(() => {});
  return next;
}

export function normalizeChatClassKey(className: string): string {
  return String(className || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function buildGroupConversationKey(classKey: string): string {
  return `group:${classKey}`;
}

export function buildDirectConversationKey(classKey: string, idA: string, idB: string): string {
  const [first, second] = [String(idA), String(idB)].sort();
  return `dm:${classKey}:${first}__${second}`;
}

export function isChatEnabledForClass(
  settings: StudentChatSettings,
  className: string
): boolean {
  const key = normalizeChatClassKey(className);
  if (!key) return false;
  if (settings.classOverrides && Object.prototype.hasOwnProperty.call(settings.classOverrides, key)) {
    return Boolean(settings.classOverrides[key]);
  }
  return Boolean(settings.globalEnabled);
}

function defaultChatDoc(): StoredChatDocument {
  return {
    version: 1,
    settings: {
      globalEnabled: false, // Locked OFF until Super Admin explicitly enables chat!
      classOverrides: {},
    },
    messages: [],
    updatedAt: new Date().toISOString(),
  };
}

async function readChatDoc(): Promise<StoredChatDocument> {
  try {
    await ensureSchoolInitialized();
    await ensureResultPdfBucket();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage.from(RESULT_PDF_BUCKET).download(STORAGE_PATH);
    if (error || !data) return defaultChatDoc();
    const text = await data.text();
    if (!text.trim()) return defaultChatDoc();
    const parsed = JSON.parse(text) as unknown;
    const dec = decryptJsonAtRest<Partial<StoredChatDocument>>(parsed, {});
    const settings: StudentChatSettings = {
      globalEnabled: Boolean(dec?.settings?.globalEnabled),
      classOverrides:
        dec?.settings?.classOverrides && typeof dec.settings.classOverrides === 'object'
          ? { ...dec.settings.classOverrides }
          : {},
      updatedBy: dec?.settings?.updatedBy,
      updatedAt: dec?.settings?.updatedAt,
    };
    const messages = Array.isArray(dec?.messages) ? dec.messages : [];
    return {
      version: 1,
      settings,
      messages,
      updatedAt: typeof dec?.updatedAt === 'string' ? dec.updatedAt : new Date().toISOString(),
    };
  } catch {
    return defaultChatDoc();
  }
}

async function writeChatDoc(doc: StoredChatDocument): Promise<void> {
  await ensureSchoolInitialized();
  await ensureResultPdfBucket();
  const supabase = getSupabaseClient();
  const payload = encryptJsonAtRest({
    ...doc,
    updatedAt: new Date().toISOString(),
  });
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await supabase.storage.from(RESULT_PDF_BUCKET).upload(STORAGE_PATH, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw error;
}

export async function getStudentChatSettings(): Promise<StudentChatSettings> {
  const doc = await readChatDoc();
  return doc.settings;
}

export async function updateStudentChatSettings(
  next: {
    globalEnabled?: boolean;
    classOverrides?: Record<string, boolean | null>;
  },
  updatedBy: string
): Promise<StudentChatSettings> {
  return enqueue(async () => {
    const doc = await readChatDoc();
    const updatedOverrides: Record<string, boolean> = { ...(doc.settings.classOverrides || {}) };
    if (next.classOverrides && typeof next.classOverrides === 'object') {
      for (const [rawClass, val] of Object.entries(next.classOverrides)) {
        const key = normalizeChatClassKey(rawClass);
        if (!key) continue;
        if (val === null) {
          delete updatedOverrides[key];
        } else {
          updatedOverrides[key] = Boolean(val);
        }
      }
    }
    doc.settings = {
      globalEnabled:
        next.globalEnabled !== undefined ? Boolean(next.globalEnabled) : doc.settings.globalEnabled,
      classOverrides: updatedOverrides,
      updatedBy,
      updatedAt: new Date().toISOString(),
    };
    await writeChatDoc(doc);
    return doc.settings;
  });
}

export async function listConversationMessages(
  conversationKey: string,
  limit = 120
): Promise<StudentChatMessage[]> {
  const doc = await readChatDoc();
  const matched = doc.messages.filter((m) => m.conversationKey === conversationKey);
  if (matched.length <= limit) return matched;
  return matched.slice(matched.length - limit);
}

export async function listClassGroupMessageCounts(): Promise<Record<string, number>> {
  const doc = await readChatDoc();
  const counts: Record<string, number> = {};
  for (const m of doc.messages) {
    if (!m.classKey) continue;
    counts[m.classKey] = (counts[m.classKey] || 0) + 1;
  }
  return counts;
}

export async function appendChatMessage(
  input: Omit<StudentChatMessage, 'id' | 'createdAt'>
): Promise<StudentChatMessage> {
  return enqueue(async () => {
    const doc = await readChatDoc();
    const msg: StudentChatMessage = {
      ...input,
      id: `msg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      createdAt: new Date().toISOString(),
    };
    doc.messages.push(msg);
    if (doc.messages.length > MAX_MESSAGES) {
      doc.messages = doc.messages.slice(doc.messages.length - MAX_MESSAGES);
    }
    await writeChatDoc(doc);
    return msg;
  });
}

export async function deleteChatMessageById(
  id: string
): Promise<{ removed: StudentChatMessage | null }> {
  return enqueue(async () => {
    const doc = await readChatDoc();
    const idx = doc.messages.findIndex((m) => m.id === id);
    if (idx < 0) return { removed: null };
    const [removed] = doc.messages.splice(idx, 1);
    await writeChatDoc(doc);
    return { removed };
  });
}

export async function getRecentDirectPeersForStudent(
  classKey: string,
  studentId: string
): Promise<Record<string, { lastText: string; lastAt: string }>> {
  const doc = await readChatDoc();
  const prefix = `dm:${classKey}:`;
  const map: Record<string, { lastText: string; lastAt: string }> = {};
  for (const m of doc.messages) {
    if (m.chatType !== 'direct' || !m.conversationKey.startsWith(prefix)) continue;
    if (m.senderId !== studentId && m.recipientId !== studentId) continue;
    const peerId = m.senderId === studentId ? m.recipientId : m.senderId;
    if (!peerId) continue;
    map[peerId] = { lastText: m.text, lastAt: m.createdAt };
  }
  return map;
}

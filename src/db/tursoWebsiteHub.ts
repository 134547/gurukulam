import crypto from 'crypto';
import { getTursoClient } from './tursoMedia.ts';
import type {
  GalleryAlbumRecord,
  PostAttachmentRecord,
  PostCategory,
  PostStatus,
  PublicWebsiteFeed,
  PublicWebsitePost,
  WebsiteHubOverview,
  WebsitePostRecord,
  WhatsAppGroupCategory,
  WhatsAppGroupRecord,
  WhatsAppShareHistoryRecord,
  WhatsAppShareStatus,
} from '../types/websiteHub.ts';

let schemaEnsured = false;
let schemaInitPromise: Promise<void> | null = null;

// Initial 16 WhatsApp groups stored strictly server-side in the database (never bundled into client JS or public APIs)
const INITIAL_WHATSAPP_GROUPS: Array<{
  id: string;
  name: string;
  category: WhatsAppGroupCategory;
  subLabel: string;
  inviteLink: string;
  sortOrder: number;
}> = [
  {
    id: 'wag_01',
    name: 'स्वामी विवेकानंद गुरुकुलम परिवार',
    category: 'General',
    subLabel: 'General',
    inviteLink: 'https://chat.whatsapp.com/INwosrBWqxO5V6D1M85HlD',
    sortOrder: 1,
  },
  {
    id: 'wag_02',
    name: 'स्वामी विवेकानंद गुरुकुलम छात्रावास',
    category: 'Hostel',
    subLabel: 'Hostel',
    inviteLink: 'https://chat.whatsapp.com/LVfO4ijkU3IHkb7AS64CjU',
    sortOrder: 2,
  },
  {
    id: 'wag_03',
    name: 'स्वामी विवेकानंद गुरुकुलम आवासीय विद्यालय',
    category: 'School',
    subLabel: 'School',
    inviteLink: 'https://chat.whatsapp.com/H3z0Tyxx5JiA82qE3mK9zu',
    sortOrder: 3,
  },
  {
    id: 'wag_04',
    name: 'S.V.N. GURUKULUM X',
    category: 'Class-wise Groups',
    subLabel: 'Class X',
    inviteLink: 'https://chat.whatsapp.com/GVYDM0ppwxQL8OQe5xguMi',
    sortOrder: 4,
  },
  {
    id: 'wag_05',
    name: 'S.V.N. GURUKULAM IX',
    category: 'Class-wise Groups',
    subLabel: 'Class IX',
    inviteLink: 'https://chat.whatsapp.com/ER98WpBqOLO7ABrzDQ0DtL',
    sortOrder: 5,
  },
  {
    id: 'wag_06',
    name: 'S.V.N. GURUKULAM VIII',
    category: 'Class-wise Groups',
    subLabel: 'Class VIII',
    inviteLink: 'https://chat.whatsapp.com/EuFwqQGlx754vIy70ZkZo5',
    sortOrder: 6,
  },
  {
    id: 'wag_07',
    name: 'S.V.N. GURUKULAM VII',
    category: 'Class-wise Groups',
    subLabel: 'Class VII',
    inviteLink: 'https://chat.whatsapp.com/LAmPRFyIf3W41V7esfXZti',
    sortOrder: 7,
  },
  {
    id: 'wag_08',
    name: 'S.V.N. GURUKULAM VI',
    category: 'Class-wise Groups',
    subLabel: 'Class VI',
    inviteLink: 'https://chat.whatsapp.com/EBGv7i2hbjTEd4LDapcTG1',
    sortOrder: 8,
  },
  {
    id: 'wag_09',
    name: 'S.V.N. GURUKULAM V',
    category: 'Class-wise Groups',
    subLabel: 'Class V',
    inviteLink: 'https://chat.whatsapp.com/CyaLCMSZmeT5ygQhAzLRwN',
    sortOrder: 9,
  },
  {
    id: 'wag_10',
    name: 'S.V.N. GURUKULAM IV',
    category: 'Class-wise Groups',
    subLabel: 'Class IV',
    inviteLink: 'https://chat.whatsapp.com/KGY8FNNFogq7tISwQn466g',
    sortOrder: 10,
  },
  {
    id: 'wag_11',
    name: 'S.V.N. GURUKULAM III',
    category: 'Class-wise Groups',
    subLabel: 'Class III',
    inviteLink: 'https://chat.whatsapp.com/L7xNZ0BojuWLO3ao2sFv3T',
    sortOrder: 11,
  },
  {
    id: 'wag_12',
    name: 'S.V.N. GURUKULAM II',
    category: 'Class-wise Groups',
    subLabel: 'Class II',
    inviteLink: 'https://chat.whatsapp.com/KQDrzJu0APELYPVEVc7QpA',
    sortOrder: 12,
  },
  {
    id: 'wag_13',
    name: 'S.V.N. GURUKULAM I',
    category: 'Class-wise Groups',
    subLabel: 'Class I',
    inviteLink: 'https://chat.whatsapp.com/D1eG0Y8ewjCIGmkxvCfmTX',
    sortOrder: 13,
  },
  {
    id: 'wag_14',
    name: 'S.V.N GURUKULAM U.K.G.',
    category: 'Class-wise Groups',
    subLabel: 'UKG',
    inviteLink: 'https://chat.whatsapp.com/DYChKen1EAcEvVG8ZclM3T',
    sortOrder: 14,
  },
  {
    id: 'wag_15',
    name: 'S.V.N GURUKULAM L.K.G.',
    category: 'Class-wise Groups',
    subLabel: 'LKG',
    inviteLink: 'https://chat.whatsapp.com/LkWLWfNv4ggG0xyBJjQ0cU',
    sortOrder: 15,
  },
  {
    id: 'wag_16',
    name: 'S.V.N. GURUKULAM (NURSERY)',
    category: 'Class-wise Groups',
    subLabel: 'Nursery',
    inviteLink: 'https://chat.whatsapp.com/KSekdWtpn96LBeWYHtORPQ',
    sortOrder: 16,
  },
];

function nowIso(): string {
  return new Date().toISOString();
}

export function makeHubId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

export function slugifyTitle(title: string): string {
  const base = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 56);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${base || 'post'}-${rand}`;
}

export async function ensureWebsiteHubTables(): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  if (schemaEnsured) return true;
  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      await client.batch(
        [
          `CREATE TABLE IF NOT EXISTS website_hub_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
          `CREATE TABLE IF NOT EXISTS whatsapp_groups (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            sub_label TEXT NOT NULL DEFAULT '',
            invite_link TEXT NOT NULL,
            group_jid TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 100,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wag_active_cat ON whatsapp_groups (is_active, category, sort_order)`,
          `CREATE TABLE IF NOT EXISTS website_posts (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            class_name TEXT NOT NULL DEFAULT '',
            subject TEXT NOT NULL DEFAULT '',
            event_date TEXT NOT NULL DEFAULT '',
            publish_date TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Published',
            author_id TEXT NOT NULL DEFAULT '',
            author_name TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wposts_status_cat ON website_posts (status, category, publish_date DESC)`,
          `CREATE INDEX IF NOT EXISTS idx_wposts_class ON website_posts (status, class_name)`,
          `CREATE TABLE IF NOT EXISTS website_post_attachments (
            id TEXT PRIMARY KEY,
            post_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            file_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            url TEXT NOT NULL,
            caption TEXT NOT NULL DEFAULT '',
            storage_provider TEXT NOT NULL DEFAULT 'turso',
            created_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wpost_att_post ON website_post_attachments (post_id)`,
          `CREATE TABLE IF NOT EXISTS website_post_group_selections (
            id TEXT PRIMARY KEY,
            post_id TEXT NOT NULL,
            group_id TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wpost_sel_post ON website_post_group_selections (post_id)`,
          `CREATE TABLE IF NOT EXISTS whatsapp_share_history (
            id TEXT PRIMARY KEY,
            post_id TEXT NOT NULL,
            group_id TEXT NOT NULL,
            group_name TEXT NOT NULL,
            group_category TEXT NOT NULL,
            group_sub_label TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Pending',
            shared_message TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wash_post ON whatsapp_share_history (post_id)`,
          `CREATE INDEX IF NOT EXISTS idx_wash_status ON whatsapp_share_history (status, updated_at DESC)`,
          `CREATE TABLE IF NOT EXISTS website_gallery_albums (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            event_date TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Published',
            created_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wgal_status ON website_gallery_albums (status, event_date DESC)`,
          `CREATE TABLE IF NOT EXISTS website_gallery_photos (
            id TEXT PRIMARY KEY,
            album_id TEXT NOT NULL,
            file_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            url TEXT NOT NULL,
            caption TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            storage_provider TEXT NOT NULL DEFAULT 'turso',
            created_at TEXT NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_wgal_photos_album ON website_gallery_photos (album_id, sort_order)`,
          `CREATE TABLE IF NOT EXISTS website_attachment_blobs (
            id TEXT PRIMARY KEY,
            file_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            data_base64 TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`,
        ],
        'write'
      );

      // Idempotent one-time seed of the 16 provided WhatsApp groups
      const seedRes = await client.execute({
        sql: `SELECT value FROM website_hub_meta WHERE key = ?`,
        args: ['whatsapp_groups_seeded_v1'],
      });
      if (seedRes.rows.length === 0) {
        const ts = nowIso();
        const stmts = INITIAL_WHATSAPP_GROUPS.map((g) => ({
          sql: `INSERT OR IGNORE INTO whatsapp_groups
                (id, name, category, sub_label, invite_link, is_active, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          args: [g.id, g.name, g.category, g.subLabel, g.inviteLink, g.sortOrder, ts, ts],
        }));
        stmts.push({
          sql: `INSERT OR REPLACE INTO website_hub_meta (key, value, updated_at) VALUES (?, ?, ?)`,
          args: ['whatsapp_groups_seeded_v1', '1', ts],
        });
        await client.batch(stmts, 'write');
      }

      // Safe upgrade for existing whatsapp_groups tables created before group_jid existed
      try {
        await client.execute(`ALTER TABLE whatsapp_groups ADD COLUMN group_jid TEXT NOT NULL DEFAULT ''`);
      } catch {
        // column already exists
      }

      schemaEnsured = true;
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  await schemaInitPromise;
  return true;
}

function rowToGroup(r: Record<string, unknown>): WhatsAppGroupRecord {
  return {
    id: String(r.id || ''),
    name: String(r.name || ''),
    category: String(r.category || 'Other Groups') as WhatsAppGroupCategory,
    subLabel: String(r.sub_label || ''),
    inviteLink: String(r.invite_link || ''),
    groupJid: String(r.group_jid || ''),
    isActive: Number(r.is_active || 0) === 1,
    sortOrder: Number(r.sort_order || 100),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function rowToAttachment(r: Record<string, unknown>): PostAttachmentRecord {
  return {
    id: String(r.id || ''),
    postId: r.post_id ? String(r.post_id) : undefined,
    kind: String(r.kind || 'image') === 'pdf' ? 'pdf' : 'image',
    fileName: String(r.file_name || 'file'),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    sizeBytes: Number(r.size_bytes || 0),
    url: String(r.url || ''),
    caption: String(r.caption || '') || undefined,
    storageProvider: String(r.storage_provider || 'turso') === 'imagekit' ? 'imagekit' : 'turso',
    createdAt: String(r.created_at || ''),
  };
}

// ---------- BLOB STORAGE (for PDFs & Image fallback) ----------

export async function saveWebsiteBlob(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}): Promise<string> {
  const client = getTursoClient();
  if (!client) throw new Error('Database storage is not configured.');
  await ensureWebsiteHubTables();
  const id = makeHubId('wf');
  await client.execute({
    sql: `INSERT INTO website_attachment_blobs (id, file_name, mime_type, size_bytes, data_base64, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [id, input.fileName, input.mimeType, input.sizeBytes, input.base64, nowIso()],
  });
  return id;
}

export async function getWebsiteBlob(id: string): Promise<{
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
} | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `SELECT id, file_name, mime_type, size_bytes, data_base64 FROM website_attachment_blobs WHERE id = ?`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  const r = res.rows[0] as Record<string, unknown>;
  return {
    id: String(r.id || ''),
    fileName: String(r.file_name || 'file'),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    sizeBytes: Number(r.size_bytes || 0),
    dataBase64: String(r.data_base64 || ''),
  };
}

export async function isBlobAttachedToPublishedContent(blobId: string): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  await ensureWebsiteHubTables();
  const expectedPath = `/api/website/files/${blobId}`;
  const [postRes, galRes] = await Promise.all([
    client.execute({
      sql: `SELECT 1 FROM website_post_attachments a
            JOIN website_posts p ON p.id = a.post_id
            WHERE a.url = ? AND p.status = 'Published' LIMIT 1`,
      args: [expectedPath],
    }),
    client.execute({
      sql: `SELECT 1 FROM website_gallery_photos gp
            JOIN website_gallery_albums ga ON ga.id = gp.album_id
            WHERE gp.url = ? AND ga.status = 'Published' LIMIT 1`,
      args: [expectedPath],
    }),
  ]);
  return postRes.rows.length > 0 || galRes.rows.length > 0;
}

// ---------- WHATSAPP GROUPS (ADMIN ONLY) ----------

export async function listWhatsAppGroups(): Promise<WhatsAppGroupRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();
  const res = await client.execute(
    `SELECT * FROM whatsapp_groups ORDER BY sort_order ASC, created_at ASC`
  );
  return res.rows.map((r) => rowToGroup(r as Record<string, unknown>));
}

export async function createWhatsAppGroup(input: {
  name: string;
  category: WhatsAppGroupCategory;
  subLabel?: string;
  inviteLink: string;
  groupJid?: string;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<WhatsAppGroupRecord> {
  const client = getTursoClient();
  if (!client) throw new Error('Database storage is not configured.');
  await ensureWebsiteHubTables();
  const id = makeHubId('wag');
  const ts = nowIso();
  const groupJid = String(input.groupJid || '').trim();
  await client.execute({
    sql: `INSERT INTO whatsapp_groups (id, name, category, sub_label, invite_link, group_jid, is_active, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      input.name,
      input.category,
      input.subLabel || '',
      input.inviteLink,
      groupJid,
      input.isActive === false ? 0 : 1,
      Number.isFinite(input.sortOrder) ? Math.round(Number(input.sortOrder)) : 100,
      ts,
      ts,
    ],
  });
  return {
    id,
    name: input.name,
    category: input.category,
    subLabel: input.subLabel || '',
    inviteLink: input.inviteLink,
    groupJid,
    isActive: input.isActive !== false,
    sortOrder: Number.isFinite(input.sortOrder) ? Math.round(Number(input.sortOrder)) : 100,
    createdAt: ts,
    updatedAt: ts,
  };
}

export async function updateWhatsAppGroup(
  id: string,
  patch: Partial<{
    name: string;
    category: WhatsAppGroupCategory;
    subLabel: string;
    inviteLink: string;
    groupJid: string;
    isActive: boolean;
    sortOrder: number;
  }>
): Promise<WhatsAppGroupRecord | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const curRes = await client.execute({
    sql: `SELECT * FROM whatsapp_groups WHERE id = ?`,
    args: [id],
  });
  if (curRes.rows.length === 0) return null;
  const cur = rowToGroup(curRes.rows[0] as Record<string, unknown>);
  const next: WhatsAppGroupRecord = {
    ...cur,
    name: patch.name !== undefined ? patch.name : cur.name,
    category: patch.category !== undefined ? patch.category : cur.category,
    subLabel: patch.subLabel !== undefined ? patch.subLabel : cur.subLabel,
    inviteLink: patch.inviteLink !== undefined ? patch.inviteLink : cur.inviteLink,
    groupJid: patch.groupJid !== undefined ? String(patch.groupJid || '').trim() : (cur.groupJid || ''),
    isActive: patch.isActive !== undefined ? patch.isActive : cur.isActive,
    sortOrder: patch.sortOrder !== undefined ? Math.round(patch.sortOrder) : cur.sortOrder,
    updatedAt: nowIso(),
  };
  await client.execute({
    sql: `UPDATE whatsapp_groups
          SET name = ?, category = ?, sub_label = ?, invite_link = ?, group_jid = ?, is_active = ?, sort_order = ?, updated_at = ?
          WHERE id = ?`,
    args: [
      next.name,
      next.category,
      next.subLabel,
      next.inviteLink,
      next.groupJid || '',
      next.isActive ? 1 : 0,
      next.sortOrder,
      next.updatedAt,
      id,
    ],
  });
  return next;
}

export async function deleteWhatsAppGroup(id: string): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `DELETE FROM whatsapp_groups WHERE id = ?`,
    args: [id],
  });
  return (res.rowsAffected || 0) > 0;
}

// ---------- POSTS & ATTACHMENTS ----------

async function hydratePosts(rows: Array<Record<string, unknown>>, includeGroups: boolean): Promise<WebsitePostRecord[]> {
  const client = getTursoClient();
  if (!client || rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const placeholders = ids.map(() => '?').join(',');

  const attRes = await client.execute({
    sql: `SELECT * FROM website_post_attachments WHERE post_id IN (${placeholders}) ORDER BY created_at ASC`,
    args: ids,
  });
  const attMap = new Map<string, PostAttachmentRecord[]>();
  for (const raw of attRes.rows) {
    const att = rowToAttachment(raw as Record<string, unknown>);
    const pid = att.postId || '';
    if (!attMap.has(pid)) attMap.set(pid, []);
    attMap.get(pid)!.push(att);
  }

  const selMap = new Map<string, string[]>();
  if (includeGroups) {
    const selRes = await client.execute({
      sql: `SELECT post_id, group_id FROM website_post_group_selections WHERE post_id IN (${placeholders})`,
      args: ids,
    });
    for (const raw of selRes.rows) {
      const pid = String(raw.post_id || '');
      const gid = String(raw.group_id || '');
      if (!selMap.has(pid)) selMap.set(pid, []);
      selMap.get(pid)!.push(gid);
    }
  }

  return rows.map((r) => {
    const id = String(r.id || '');
    return {
      id,
      slug: String(r.slug || id),
      category: String(r.category || 'General Notice') as PostCategory,
      title: String(r.title || ''),
      description: String(r.description || ''),
      className: String(r.class_name || ''),
      subject: String(r.subject || ''),
      eventDate: String(r.event_date || ''),
      publishDate: String(r.publish_date || ''),
      status: String(r.status || 'Draft') as PostStatus,
      attachments: attMap.get(id) || [],
      selectedGroupIds: includeGroups ? selMap.get(id) || [] : [],
      authorName: String(r.author_name || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    };
  });
}

function toPublicPost(p: WebsitePostRecord): PublicWebsitePost {
  return {
    id: p.id,
    slug: p.slug,
    category: p.category,
    title: p.title,
    description: p.description,
    className: p.className,
    subject: p.subject,
    eventDate: p.eventDate,
    publishDate: p.publishDate,
    attachments: p.attachments,
    authorName: p.authorName,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function listWebsitePosts(filters?: {
  category?: string;
  status?: string;
  className?: string;
  search?: string;
  includeGroups?: boolean;
  limit?: number;
}): Promise<WebsitePostRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();
  const clauses: string[] = ['1=1'];
  const args: Array<string | number> = [];

  if (filters?.category && filters.category !== 'ALL') {
    clauses.push('category = ?');
    args.push(filters.category);
  }
  if (filters?.status && filters.status !== 'ALL') {
    clauses.push('status = ?');
    args.push(filters.status);
  }
  if (filters?.className && filters.className !== 'ALL') {
    clauses.push('UPPER(class_name) = UPPER(?)');
    args.push(filters.className);
  }
  if (filters?.search && filters.search.trim()) {
    const like = `%${filters.search.trim().toLowerCase()}%`;
    clauses.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(class_name) LIKE ?)');
    args.push(like, like, like, like);
  }
  const lim = Math.min(200, Math.max(1, filters?.limit || 120));
  args.push(lim);

  const res = await client.execute({
    sql: `SELECT * FROM website_posts WHERE ${clauses.join(' AND ')} ORDER BY publish_date DESC, created_at DESC LIMIT ?`,
    args,
  });
  return hydratePosts(res.rows as Array<Record<string, unknown>>, Boolean(filters?.includeGroups));
}

export async function getWebsitePostById(id: string): Promise<WebsitePostRecord | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `SELECT * FROM website_posts WHERE id = ?`,
    args: [id],
  });
  if (res.rows.length === 0) return null;
  const list = await hydratePosts(res.rows as Array<Record<string, unknown>>, true);
  return list[0] || null;
}

export async function getPublicPostBySlug(slug: string): Promise<PublicWebsitePost | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `SELECT * FROM website_posts WHERE slug = ? AND status = 'Published'`,
    args: [slug],
  });
  if (res.rows.length === 0) return null;
  const list = await hydratePosts(res.rows as Array<Record<string, unknown>>, false);
  return list[0] ? toPublicPost(list[0]) : null;
}

export function buildWhatsAppShareMessage(input: {
  schoolName: string;
  title: string;
  category: string;
  description: string;
  postUrl: string;
}): string {
  const shortDesc = String(input.description || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  return [
    `*${input.schoolName || 'SVN Gurukulam'}*`,
    `📌 *${input.category}*`,
    `📝 *${input.title}*`,
    shortDesc ? `${shortDesc}${input.description.length > 220 ? '...' : ''}` : '',
    `🔗 Read Full Post: ${input.postUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export async function syncPostGroupSelectionsAndQueue(input: {
  postId: string;
  groupIds: string[];
  schoolName: string;
  postUrl: string;
  updatedBy: string;
}): Promise<WhatsAppShareHistoryRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();

  const post = await getWebsitePostById(input.postId);
  if (!post) return [];

  const allGroups = await listWhatsAppGroups();
  const activeMap = new Map<string, WhatsAppGroupRecord>();
  for (const g of allGroups) activeMap.set(g.id, g);

  const cleanIds = Array.from(new Set(input.groupIds.filter((gid) => activeMap.has(gid))));
  const ts = nowIso();

  const stmts: Array<{ sql: string; args: Array<string | number> }> = [
    { sql: `DELETE FROM website_post_group_selections WHERE post_id = ?`, args: [post.id] },
  ];
  for (const gid of cleanIds) {
    stmts.push({
      sql: `INSERT INTO website_post_group_selections (id, post_id, group_id, created_at) VALUES (?, ?, ?, ?)`,
      args: [makeHubId('wps'), post.id, gid, ts],
    });
  }
  await client.batch(stmts, 'write');

  // Preserve existing statuses for already-queued groups; remove deselected pending ones; add new as Pending
  const existingRes = await client.execute({
    sql: `SELECT * FROM whatsapp_share_history WHERE post_id = ?`,
    args: [post.id],
  });
  const existingByGroup = new Map<string, Record<string, unknown>>();
  for (const row of existingRes.rows as Array<Record<string, unknown>>) {
    existingByGroup.set(String(row.group_id || ''), row);
  }

  const msg = buildWhatsAppShareMessage({
    schoolName: input.schoolName,
    title: post.title,
    category: post.category,
    description: post.description,
    postUrl: input.postUrl,
  });

  const histStmts: Array<{ sql: string; args: Array<string | number> }> = [];
  for (const gid of cleanIds) {
    const g = activeMap.get(gid)!;
    const prev = existingByGroup.get(gid);
    if (!prev) {
      histStmts.push({
        sql: `INSERT INTO whatsapp_share_history
              (id, post_id, group_id, group_name, group_category, group_sub_label, status, shared_message, note, updated_by, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, '', ?, ?)`,
        args: [makeHubId('wsh'), post.id, gid, g.name, g.category, g.subLabel, msg, input.updatedBy, ts],
      });
    } else {
      histStmts.push({
        sql: `UPDATE whatsapp_share_history
              SET group_name = ?, group_category = ?, group_sub_label = ?, shared_message = ?
              WHERE id = ?`,
        args: [g.name, g.category, g.subLabel, msg, String(prev.id)],
      });
    }
  }
  for (const [gid, prev] of existingByGroup.entries()) {
    if (!cleanIds.includes(gid) && String(prev.status || '') === 'Pending') {
      histStmts.push({
        sql: `DELETE FROM whatsapp_share_history WHERE id = ?`,
        args: [String(prev.id)],
      });
    }
  }
  if (histStmts.length > 0) {
    await client.batch(histStmts, 'write');
  }

  return getPostShareQueue(post.id);
}

export async function createWebsitePost(input: {
  category: PostCategory;
  title: string;
  description: string;
  className?: string;
  subject?: string;
  eventDate?: string;
  publishDate: string;
  status: PostStatus;
  attachments: Array<{
    kind: 'image' | 'pdf';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    url: string;
    caption?: string;
    storageProvider?: 'imagekit' | 'turso';
  }>;
  selectedGroupIds: string[];
  authorId: string;
  authorName: string;
  schoolName: string;
  buildPostUrl: (slug: string) => string;
}): Promise<WebsitePostRecord> {
  const client = getTursoClient();
  if (!client) throw new Error('Database storage is not configured.');
  await ensureWebsiteHubTables();
  const id = makeHubId('post');
  const slug = slugifyTitle(input.title);
  const ts = nowIso();

  const stmts: Array<{ sql: string; args: Array<string | number> }> = [
    {
      sql: `INSERT INTO website_posts
            (id, slug, category, title, description, class_name, subject, event_date, publish_date, status, author_id, author_name, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        slug,
        input.category,
        input.title,
        input.description,
        input.className || '',
        input.subject || '',
        input.eventDate || '',
        input.publishDate,
        input.status,
        input.authorId,
        input.authorName,
        ts,
        ts,
      ],
    },
  ];
  for (const att of input.attachments) {
    stmts.push({
      sql: `INSERT INTO website_post_attachments
            (id, post_id, kind, file_name, mime_type, size_bytes, url, caption, storage_provider, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        makeHubId('att'),
        id,
        att.kind,
        att.fileName,
        att.mimeType,
        Math.max(0, Math.round(att.sizeBytes || 0)),
        att.url,
        att.caption || '',
        att.storageProvider || 'turso',
        ts,
      ],
    });
  }
  await client.batch(stmts, 'write');

  if (input.selectedGroupIds.length > 0) {
    await syncPostGroupSelectionsAndQueue({
      postId: id,
      groupIds: input.selectedGroupIds,
      schoolName: input.schoolName,
      postUrl: input.buildPostUrl(slug),
      updatedBy: input.authorName,
    });
  }

  return (await getWebsitePostById(id))!;
}

export async function updateWebsitePost(
  id: string,
  patch: Partial<{
    category: PostCategory;
    title: string;
    description: string;
    className: string;
    subject: string;
    eventDate: string;
    publishDate: string;
    status: PostStatus;
    attachments: Array<{
      kind: 'image' | 'pdf';
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      caption?: string;
      storageProvider?: 'imagekit' | 'turso';
    }>;
    selectedGroupIds: string[];
  }>,
  meta: { updatedBy: string; schoolName: string; buildPostUrl: (slug: string) => string }
): Promise<WebsitePostRecord | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const cur = await getWebsitePostById(id);
  if (!cur) return null;

  const ts = nowIso();
  const stmts: Array<{ sql: string; args: Array<string | number> }> = [
    {
      sql: `UPDATE website_posts
            SET category = ?, title = ?, description = ?, class_name = ?, subject = ?, event_date = ?, publish_date = ?, status = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        patch.category ?? cur.category,
        patch.title ?? cur.title,
        patch.description ?? cur.description,
        patch.className ?? cur.className,
        patch.subject ?? cur.subject,
        patch.eventDate ?? cur.eventDate,
        patch.publishDate ?? cur.publishDate,
        patch.status ?? cur.status,
        ts,
        id,
      ],
    },
  ];

  if (Array.isArray(patch.attachments)) {
    stmts.push({ sql: `DELETE FROM website_post_attachments WHERE post_id = ?`, args: [id] });
    for (const att of patch.attachments) {
      stmts.push({
        sql: `INSERT INTO website_post_attachments
              (id, post_id, kind, file_name, mime_type, size_bytes, url, caption, storage_provider, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          makeHubId('att'),
          id,
          att.kind,
          att.fileName,
          att.mimeType,
          Math.max(0, Math.round(att.sizeBytes || 0)),
          att.url,
          att.caption || '',
          att.storageProvider || 'turso',
          ts,
        ],
      });
    }
  }
  await client.batch(stmts, 'write');

  if (Array.isArray(patch.selectedGroupIds)) {
    await syncPostGroupSelectionsAndQueue({
      postId: id,
      groupIds: patch.selectedGroupIds,
      schoolName: meta.schoolName,
      postUrl: meta.buildPostUrl(cur.slug),
      updatedBy: meta.updatedBy,
    });
  }

  return getWebsitePostById(id);
}

export async function deleteWebsitePost(id: string): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  await ensureWebsiteHubTables();
  const res = await client.batch(
    [
      { sql: `DELETE FROM website_post_attachments WHERE post_id = ?`, args: [id] },
      { sql: `DELETE FROM website_post_group_selections WHERE post_id = ?`, args: [id] },
      { sql: `DELETE FROM whatsapp_share_history WHERE post_id = ?`, args: [id] },
      { sql: `DELETE FROM website_posts WHERE id = ?`, args: [id] },
    ],
    'write'
  );
  return (res[3]?.rowsAffected || 0) > 0;
}

// ---------- SHARE HISTORY (ADMIN ONLY) ----------

export async function getPostShareQueue(postId: string): Promise<WhatsAppShareHistoryRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `SELECT h.*, p.slug AS post_slug, p.title AS post_title, p.category AS post_category, g.invite_link AS group_invite_link, g.group_jid AS group_jid
          FROM whatsapp_share_history h
          LEFT JOIN website_posts p ON p.id = h.post_id
          LEFT JOIN whatsapp_groups g ON g.id = h.group_id
          WHERE h.post_id = ?
          ORDER BY g.sort_order ASC, h.updated_at DESC`,
    args: [postId],
  });
  return res.rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: String(row.id || ''),
      postId: String(row.post_id || ''),
      postSlug: String(row.post_slug || ''),
      postTitle: String(row.post_title || ''),
      postCategory: String(row.post_category || 'General Notice') as PostCategory,
      groupId: String(row.group_id || ''),
      groupName: String(row.group_name || ''),
      groupCategory: String(row.group_category || 'Other Groups') as WhatsAppGroupCategory,
      groupSubLabel: String(row.group_sub_label || ''),
      groupInviteLink: row.group_invite_link ? String(row.group_invite_link) : undefined,
      groupJid: row.group_jid ? String(row.group_jid) : undefined,
      status: String(row.status || 'Pending') as WhatsAppShareStatus,
      sharedMessage: String(row.shared_message || ''),
      note: String(row.note || ''),
      updatedBy: String(row.updated_by || ''),
      updatedAt: String(row.updated_at || ''),
    };
  });
}

export async function listAllShareHistory(limit = 150): Promise<WhatsAppShareHistoryRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `SELECT h.*, p.slug AS post_slug, p.title AS post_title, p.category AS post_category, g.invite_link AS group_invite_link, g.group_jid AS group_jid
          FROM whatsapp_share_history h
          LEFT JOIN website_posts p ON p.id = h.post_id
          LEFT JOIN whatsapp_groups g ON g.id = h.group_id
          ORDER BY h.updated_at DESC
          LIMIT ?`,
    args: [Math.min(300, Math.max(1, limit))],
  });
  return res.rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: String(row.id || ''),
      postId: String(row.post_id || ''),
      postSlug: String(row.post_slug || ''),
      postTitle: String(row.post_title || ''),
      postCategory: String(row.post_category || 'General Notice') as PostCategory,
      groupId: String(row.group_id || ''),
      groupName: String(row.group_name || ''),
      groupCategory: String(row.group_category || 'Other Groups') as WhatsAppGroupCategory,
      groupSubLabel: String(row.group_sub_label || ''),
      groupInviteLink: row.group_invite_link ? String(row.group_invite_link) : undefined,
      groupJid: row.group_jid ? String(row.group_jid) : undefined,
      status: String(row.status || 'Pending') as WhatsAppShareStatus,
      sharedMessage: String(row.shared_message || ''),
      note: String(row.note || ''),
      updatedBy: String(row.updated_by || ''),
      updatedAt: String(row.updated_at || ''),
    };
  });
}

export async function updateShareHistoryStatus(input: {
  id: string;
  status: WhatsAppShareStatus;
  note?: string;
  updatedBy: string;
}): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  await ensureWebsiteHubTables();
  const res = await client.execute({
    sql: `UPDATE whatsapp_share_history SET status = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
    args: [input.status, input.note || '', input.updatedBy, nowIso(), input.id],
  });
  return (res.rowsAffected || 0) > 0;
}

// ---------- PHOTO GALLERY ----------

async function hydrateAlbums(rows: Array<Record<string, unknown>>): Promise<GalleryAlbumRecord[]> {
  const client = getTursoClient();
  if (!client || rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const placeholders = ids.map(() => '?').join(',');
  const photoRes = await client.execute({
    sql: `SELECT * FROM website_gallery_photos WHERE album_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`,
    args: ids,
  });
  const map = new Map<string, PostAttachmentRecord[]>();
  for (const raw of photoRes.rows as Array<Record<string, unknown>>) {
    const aid = String(raw.album_id || '');
    if (!map.has(aid)) map.set(aid, []);
    map.get(aid)!.push({
      id: String(raw.id || ''),
      kind: 'image',
      fileName: String(raw.file_name || 'photo'),
      mimeType: String(raw.mime_type || 'image/jpeg'),
      sizeBytes: Number(raw.size_bytes || 0),
      url: String(raw.url || ''),
      caption: String(raw.caption || '') || undefined,
      storageProvider: String(raw.storage_provider || 'turso') === 'imagekit' ? 'imagekit' : 'turso',
      createdAt: String(raw.created_at || ''),
    });
  }
  return rows.map((r) => {
    const id = String(r.id || '');
    return {
      id,
      slug: String(r.slug || id),
      title: String(r.title || ''),
      description: String(r.description || ''),
      eventDate: String(r.event_date || ''),
      status: String(r.status || 'Draft') === 'Published' ? 'Published' : 'Draft',
      photos: map.get(id) || [],
      createdBy: String(r.created_by || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    };
  });
}

export async function listGalleryAlbums(publicOnly = false): Promise<GalleryAlbumRecord[]> {
  const client = getTursoClient();
  if (!client) return [];
  await ensureWebsiteHubTables();
  const res = await client.execute(
    publicOnly
      ? `SELECT * FROM website_gallery_albums WHERE status = 'Published' ORDER BY event_date DESC, created_at DESC LIMIT 60`
      : `SELECT * FROM website_gallery_albums ORDER BY event_date DESC, created_at DESC LIMIT 120`
  );
  return hydrateAlbums(res.rows as Array<Record<string, unknown>>);
}

export async function createGalleryAlbum(input: {
  title: string;
  description: string;
  eventDate: string;
  status: 'Draft' | 'Published';
  photos: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    url: string;
    caption?: string;
    storageProvider?: 'imagekit' | 'turso';
  }>;
  createdBy: string;
}): Promise<GalleryAlbumRecord> {
  const client = getTursoClient();
  if (!client) throw new Error('Database storage is not configured.');
  await ensureWebsiteHubTables();
  const id = makeHubId('gal');
  const slug = slugifyTitle(input.title);
  const ts = nowIso();
  const stmts: Array<{ sql: string; args: Array<string | number> }> = [
    {
      sql: `INSERT INTO website_gallery_albums (id, slug, title, description, event_date, status, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, slug, input.title, input.description, input.eventDate, input.status, input.createdBy, ts, ts],
    },
  ];
  input.photos.forEach((p, idx) => {
    stmts.push({
      sql: `INSERT INTO website_gallery_photos
            (id, album_id, file_name, mime_type, size_bytes, url, caption, sort_order, storage_provider, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        makeHubId('gp'),
        id,
        p.fileName,
        p.mimeType,
        Math.max(0, Math.round(p.sizeBytes || 0)),
        p.url,
        p.caption || '',
        idx,
        p.storageProvider || 'turso',
        ts,
      ],
    });
  });
  await client.batch(stmts, 'write');
  const list = await hydrateAlbums([
    {
      id,
      slug,
      title: input.title,
      description: input.description,
      event_date: input.eventDate,
      status: input.status,
      created_by: input.createdBy,
      created_at: ts,
      updated_at: ts,
    },
  ]);
  return list[0];
}

export async function updateGalleryAlbum(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    eventDate: string;
    status: 'Draft' | 'Published';
    photos: Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
      caption?: string;
      storageProvider?: 'imagekit' | 'turso';
    }>;
  }>
): Promise<GalleryAlbumRecord | null> {
  const client = getTursoClient();
  if (!client) return null;
  await ensureWebsiteHubTables();
  const curRes = await client.execute({
    sql: `SELECT * FROM website_gallery_albums WHERE id = ?`,
    args: [id],
  });
  if (curRes.rows.length === 0) return null;
  const cur = curRes.rows[0] as Record<string, unknown>;
  const ts = nowIso();
  const stmts: Array<{ sql: string; args: Array<string | number> }> = [
    {
      sql: `UPDATE website_gallery_albums SET title = ?, description = ?, event_date = ?, status = ?, updated_at = ? WHERE id = ?`,
      args: [
        patch.title ?? String(cur.title || ''),
        patch.description ?? String(cur.description || ''),
        patch.eventDate ?? String(cur.event_date || ''),
        patch.status ?? String(cur.status || 'Draft'),
        ts,
        id,
      ],
    },
  ];
  if (Array.isArray(patch.photos)) {
    stmts.push({ sql: `DELETE FROM website_gallery_photos WHERE album_id = ?`, args: [id] });
    patch.photos.forEach((p, idx) => {
      stmts.push({
        sql: `INSERT INTO website_gallery_photos
              (id, album_id, file_name, mime_type, size_bytes, url, caption, sort_order, storage_provider, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          makeHubId('gp'),
          id,
          p.fileName,
          p.mimeType,
          Math.max(0, Math.round(p.sizeBytes || 0)),
          p.url,
          p.caption || '',
          idx,
          p.storageProvider || 'turso',
          ts,
        ],
      });
    });
  }
  await client.batch(stmts, 'write');
  const nextRes = await client.execute({
    sql: `SELECT * FROM website_gallery_albums WHERE id = ?`,
    args: [id],
  });
  const list = await hydrateAlbums(nextRes.rows as Array<Record<string, unknown>>);
  return list[0] || null;
}

export async function deleteGalleryAlbum(id: string): Promise<boolean> {
  const client = getTursoClient();
  if (!client) return false;
  await ensureWebsiteHubTables();
  const res = await client.batch(
    [
      { sql: `DELETE FROM website_gallery_photos WHERE album_id = ?`, args: [id] },
      { sql: `DELETE FROM website_gallery_albums WHERE id = ?`, args: [id] },
    ],
    'write'
  );
  return (res[1]?.rowsAffected || 0) > 0;
}

// ---------- OVERVIEW & PUBLIC FEED ----------

export async function getWebsiteHubOverview(): Promise<WebsiteHubOverview> {
  const [posts, albums, groups, history] = await Promise.all([
    listWebsitePosts({ limit: 200 }),
    listGalleryAlbums(false),
    listWhatsAppGroups(),
    listAllShareHistory(300),
  ]);
  const noticeCats = new Set<PostCategory>([
    'General Notice',
    'Parents Notice',
    'Teachers Notice',
    'School Van Notice',
    'School Event',
    'Other',
  ]);
  return {
    totalPosts: posts.length,
    publishedPosts: posts.filter((p) => p.status === 'Published').length,
    noticeCount: posts.filter((p) => noticeCats.has(p.category)).length,
    homeworkCount: posts.filter((p) => p.category === 'Homework').length,
    examCount: posts.filter((p) => p.category === 'Exam Notice').length,
    holidayCount: posts.filter((p) => p.category === 'Holiday Notice').length,
    galleryAlbums: albums.length,
    publishedAlbums: albums.filter((a) => a.status === 'Published').length,
    totalGroups: groups.length,
    activeGroups: groups.filter((g) => g.isActive).length,
    pendingShares: history.filter((h) => h.status === 'Pending').length,
    sharedCount: history.filter((h) => h.status === 'Shared').length,
    failedCount: history.filter((h) => h.status === 'Failed').length,
  };
}

export async function getPublicWebsiteFeed(): Promise<PublicWebsiteFeed> {
  const [posts, gallery] = await Promise.all([
    listWebsitePosts({ status: 'Published', includeGroups: false, limit: 120 }),
    listGalleryAlbums(true),
  ]);
  const pub = posts.map(toPublicPost);
  return {
    notices: pub.filter((p) =>
      ['General Notice', 'Parents Notice', 'Teachers Notice', 'School Van Notice', 'Other'].includes(
        p.category
      )
    ),
    homework: pub.filter((p) => p.category === 'Homework'),
    exams: pub.filter((p) => p.category === 'Exam Notice'),
    holidays: pub.filter((p) => p.category === 'Holiday Notice'),
    announcements: pub.filter((p) =>
      ['School Event', 'Holiday Notice', 'General Notice', 'Parents Notice'].includes(p.category)
    ),
    gallery,
    totalPublished: pub.length,
  };
}

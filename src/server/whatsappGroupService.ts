import type {
  PostAttachmentRecord,
  WhatsAppGatewayStatus,
  WhatsAppShareStatus,
} from '../types/websiteHub.ts';

export type WhatsAppGatewayProvider = 'webhook' | 'greenapi' | 'ultramsg' | 'evolution';

function cleanEnv(name: string): string {
  const s = (process.env[name] || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateSafeHttpsEndpoint(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (isBlockedPrivateHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isValidWhatsAppGroupJid(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return true; // optional field
  return /^[0-9][0-9-]{4,40}@g\.us$/.test(s);
}

interface ResolvedGatewayConfig {
  configured: boolean;
  provider: WhatsAppGatewayProvider;
  webhookUrl: string;
  webhookHost: string;
  token: string;
  instanceId: string;
}

function resolveGatewayConfig(): ResolvedGatewayConfig {
  const rawProvider = cleanEnv('WHATSAPP_GATEWAY_PROVIDER').toLowerCase();
  const provider: WhatsAppGatewayProvider =
    rawProvider === 'greenapi' ||
    rawProvider === 'ultramsg' ||
    rawProvider === 'evolution'
      ? rawProvider
      : 'webhook';
  const webhookUrl = cleanEnv('WHATSAPP_GROUP_WEBHOOK_URL');
  const token = cleanEnv('WHATSAPP_GROUP_WEBHOOK_TOKEN');
  const instanceId = cleanEnv('WHATSAPP_INSTANCE_ID');

  if (provider === 'greenapi') {
    const ok = Boolean(instanceId && token);
    return {
      configured: ok,
      provider,
      webhookUrl: ok
        ? `https://api.green-api.com/waInstance${encodeURIComponent(instanceId)}/sendMessage/${encodeURIComponent(token)}`
        : '',
      webhookHost: ok ? 'api.green-api.com' : '',
      token,
      instanceId,
    };
  }

  const parsed = webhookUrl ? validateSafeHttpsEndpoint(webhookUrl) : null;
  return {
    configured: Boolean(parsed),
    provider,
    webhookUrl: parsed ? parsed.toString() : '',
    webhookHost: parsed ? parsed.host : '',
    token,
    instanceId,
  };
}

export function getWhatsAppGatewayPublicStatus(counts: {
  mappedGroupsCount: number;
  totalActiveGroups: number;
}): WhatsAppGatewayStatus {
  const cfg = resolveGatewayConfig();
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    webhookHost: cfg.webhookHost,
    mappedGroupsCount: counts.mappedGroupsCount,
    totalActiveGroups: counts.totalActiveGroups,
  };
}

export async function dispatchMessageToWhatsAppGroup(input: {
  groupName: string;
  groupCategory: string;
  groupInviteLink?: string;
  groupJid?: string;
  message: string;
  postTitle: string;
  postCategory: string;
  postUrl: string;
  attachments?: PostAttachmentRecord[];
}): Promise<{ status: WhatsAppShareStatus; detail: string }> {
  const cfg = resolveGatewayConfig();
  if (!cfg.configured) {
    return {
      status: 'Pending',
      detail:
        'Auto-send gateway not configured yet (set WHATSAPP_GROUP_WEBHOOK_URL in Secrets). Use the manual Share / Open Group button below.',
    };
  }

  const jid = String(input.groupJid || '').trim();
  if (
    (cfg.provider === 'greenapi' ||
      cfg.provider === 'ultramsg' ||
      cfg.provider === 'evolution') &&
    !jid
  ) {
    return {
      status: 'Pending',
      detail:
        'Group ID (@g.us) not added for this group yet. Add Group ID in WhatsApp Groups tab for auto-send, or share manually.',
    };
  }

  if (jid && !isValidWhatsAppGroupJid(jid)) {
    return {
      status: 'Failed',
      detail: 'Invalid WhatsApp Group ID format (expected digits@g.us).',
    };
  }

  let targetUrl = cfg.webhookUrl;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  let body: Record<string, unknown>;

  if (cfg.provider === 'greenapi') {
    body = {
      chatId: jid,
      message: input.message,
    };
  } else if (cfg.provider === 'ultramsg') {
    const base = cfg.webhookUrl.replace(/\/+$/, '');
    targetUrl = `${base}/messages/chat`;
    body = {
      token: cfg.token,
      to: jid,
      body: input.message,
    };
  } else if (cfg.provider === 'evolution') {
    if (cfg.token) headers.apikey = cfg.token;
    body = {
      number: jid,
      text: input.message,
    };
  } else {
    // Generic custom HTTPS webhook (n8n, Make, Zapier, custom WhatsApp bot)
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
    body = {
      event: 'school_post_published',
      groupName: input.groupName,
      groupCategory: input.groupCategory,
      groupJid: jid,
      groupInviteLink: input.groupInviteLink || '',
      postTitle: input.postTitle,
      postCategory: input.postCategory,
      postUrl: input.postUrl,
      message: input.message,
      attachments: (input.attachments || []).map((a) => ({
        kind: a.kind,
        fileName: a.fileName,
        url: a.url,
      })),
    };
  }

  const verifiedTarget = validateSafeHttpsEndpoint(targetUrl);
  if (!verifiedTarget) {
    return {
      status: 'Failed',
      detail: 'Blocked unsafe gateway URL (must be a public https:// endpoint).',
    };
  }

  try {
    const resp = await fetch(verifiedTarget.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    if (resp.ok) {
      return {
        status: 'Shared',
        detail: `Auto-sent via ${cfg.provider} (${resp.status}).`,
      };
    }

    const errText = await resp.text().catch(() => '');
    return {
      status: 'Failed',
      detail: `Gateway returned HTTP ${resp.status}${errText ? `: ${errText.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return {
      status: 'Failed',
      detail: /timeout|abort/i.test(msg)
        ? 'Gateway request timed out after 15s.'
        : `Gateway error: ${msg.slice(0, 120)}`,
    };
  }
}

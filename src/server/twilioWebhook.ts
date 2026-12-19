import crypto from 'crypto';
import type { Request } from 'express';
import type { SmsDeliveryStatus } from '../types/erp.ts';
import { cleanEnvStr, isSafeWebhookUrl } from './smsService.ts';

export const TWILIO_WEBHOOK_PATH = '/api/sms/twilio/webhook';

export const EMPTY_TWIML_RESPONSE =
  '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const TWILIO_OUTBOUND_STATUSES = new Set([
  'queued',
  'accepted',
  'scheduled',
  'sending',
  'sent',
  'delivered',
  'undelivered',
  'failed',
  'read',
  'canceled',
]);

const TWILIO_INBOUND_STATUSES = new Set(['receiving', 'received']);

const TWILIO_STATUS_PRECEDENCE: Record<string, number> = {
  queued: 1,
  accepted: 1,
  scheduled: 1,
  sending: 2,
  sent: 3,
  delivered: 4,
  undelivered: 4,
  failed: 4,
  canceled: 4,
  read: 5,
};

const TWILIO_SID_REGEX = /^[A-Z]{2}[a-zA-Z0-9]{32}$/;
const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

export function maskPhoneForLog(raw: string | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.min(8, digits.length - 4))}${digits.slice(-4)}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Computes the official Twilio request signature (HMAC-SHA1, base64-encoded).
 * Spec: https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string | string[]>
): string {
  let payload = url;
  const sortedKeys = Object.keys(params).sort();
  for (const key of sortedKeys) {
    const val = params[key];
    if (Array.isArray(val)) {
      const sortedVals = [...val].map((v) => String(v)).sort();
      for (const item of sortedVals) {
        payload += key + item;
      }
    } else if (val !== undefined && val !== null) {
      payload += key + String(val);
    }
  }
  return crypto.createHmac('sha1', authToken).update(payload, 'utf8').digest('base64');
}

/**
 * Safely normalizes an incoming form-urlencoded webhook body into flat string/string[] fields.
 */
export function flattenTwilioParams(rawBody: unknown): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = Object.create(null);
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return out;
  }
  for (const [key, value] of Object.entries(rawBody as Record<string, unknown>)) {
    if (!key || FORBIDDEN_KEYS.has(key)) continue;
    if (Array.isArray(value)) {
      out[key] = value.map((v) => (v === null || v === undefined ? '' : String(v)));
    } else if (value === null || value === undefined) {
      out[key] = '';
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value);
    }
  }
  return out;
}

function getFirstHeaderValue(req: Request, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.split(',')[0].trim();
  if (Array.isArray(raw) && raw.length > 0) return String(raw[0]).split(',')[0].trim();
  return '';
}

function collectCandidateWebhookUrls(req: Request): string[] {
  const candidates = new Set<string>();
  const pathWithQuery = req.originalUrl || req.url || TWILIO_WEBHOOK_PATH;

  // 1. Exact configured SMS_WEBHOOK_URL (only when it targets this webhook path)
  const configured = cleanEnvStr(process.env.SMS_WEBHOOK_URL);
  if (configured && isSafeWebhookUrl(configured)) {
    try {
      const parsed = new URL(configured);
      if (parsed.pathname === req.path || parsed.pathname === TWILIO_WEBHOOK_PATH) {
        candidates.add(parsed.toString());
        if (parsed.protocol === 'http:') {
          const httpsCopy = new URL(parsed.toString());
          httpsCopy.protocol = 'https:';
          candidates.add(httpsCopy.toString());
        }
      }
    } catch {
      // Ignore malformed env URL
    }
  }

  // 2. Proxy-forwarded proto + host (Cloud Run / Vercel)
  const fwdProtoRaw = getFirstHeaderValue(req, 'x-forwarded-proto').toLowerCase();
  const fwdHost = getFirstHeaderValue(req, 'x-forwarded-host');
  const fwdProto = fwdProtoRaw === 'https' || fwdProtoRaw === 'http' ? fwdProtoRaw : 'https';
  if (fwdHost && SAFE_HOST_REGEX.test(fwdHost)) {
    candidates.add(`${fwdProto}://${fwdHost}${pathWithQuery}`);
    candidates.add(`https://${fwdHost}${pathWithQuery}`);
  }

  // 3. Express req.protocol + Host header
  const reqHost = (req.get('host') || '').trim();
  const reqProto = req.protocol === 'https' || req.protocol === 'http' ? req.protocol : 'https';
  if (reqHost && SAFE_HOST_REGEX.test(reqHost)) {
    candidates.add(`${reqProto}://${reqHost}${pathWithQuery}`);
    candidates.add(`https://${reqHost}${pathWithQuery}`);
  }

  // 4. Configured APP_URL origin + request path/query
  const appUrl = cleanEnvStr(process.env.APP_URL);
  if (appUrl) {
    try {
      const parsedApp = new URL(appUrl);
      if (parsedApp.protocol === 'https:' || parsedApp.protocol === 'http:') {
        candidates.add(`${parsedApp.origin}${pathWithQuery}`);
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return Array.from(candidates);
}

export interface TwilioSignatureCheckResult {
  valid: boolean;
  reason?: string;
}

export function verifyTwilioWebhookRequest(
  req: Request,
  authToken: string,
  params: Record<string, string | string[]>
): TwilioSignatureCheckResult {
  const sigHeader = req.get('x-twilio-signature')?.trim() || '';
  if (!sigHeader) {
    return { valid: false, reason: 'Missing X-Twilio-Signature header.' };
  }
  const candidates = collectCandidateWebhookUrls(req);
  if (candidates.length === 0) {
    return { valid: false, reason: 'Unable to determine webhook URL for signature verification.' };
  }
  for (const url of candidates) {
    const expected = computeTwilioSignature(authToken, url, params);
    if (timingSafeEqualStr(sigHeader, expected)) {
      return { valid: true };
    }
  }
  return { valid: false, reason: 'Invalid X-Twilio-Signature.' };
}

export function verifyOptionalAccountSid(payloadAccountSid: string): boolean {
  const configuredSid = cleanEnvStr(process.env.TWILIO_ACCOUNT_SID);
  if (!configuredSid || !payloadAccountSid) return true;
  return timingSafeEqualStr(payloadAccountSid.trim(), configuredSid);
}

export interface ParsedTwilioWebhook {
  ok: true;
  eventKind: 'status_callback' | 'incoming_sms';
  messageSid: string;
  accountSid: string;
  status: string;
  from: string;
  to: string;
  body: string;
  errorCode: string;
  errorMessage: string;
  numSegments: string;
}

export function parseTwilioWebhookPayload(
  params: Record<string, string | string[]>
): ParsedTwilioWebhook | { ok: false; error: string } {
  const read = (key: string): string => {
    const val = params[key];
    if (Array.isArray(val)) return (val[0] || '').trim();
    return typeof val === 'string' ? val.trim() : '';
  };

  const messageSid = read('MessageSid') || read('SmsSid');
  if (!messageSid || !TWILIO_SID_REGEX.test(messageSid)) {
    return {
      ok: false,
      error: 'Missing or invalid Twilio MessageSid/SmsSid.',
    };
  }

  const accountSid = read('AccountSid');
  const rawStatus = (read('MessageStatus') || read('SmsStatus')).toLowerCase();
  const body = read('Body').slice(0, 1600);
  const from = read('From').slice(0, 40);
  const to = read('To').slice(0, 40);
  const errorCode = read('ErrorCode').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const errorMessage = read('ErrorMessage').slice(0, 240);
  const numSegments = read('NumSegments').replace(/[^0-9]/g, '').slice(0, 8);

  const isInbound =
    TWILIO_INBOUND_STATUSES.has(rawStatus) ||
    (!rawStatus && body.length > 0);

  if (isInbound) {
    return {
      ok: true,
      eventKind: 'incoming_sms',
      messageSid,
      accountSid,
      status: rawStatus || 'received',
      from,
      to,
      body,
      errorCode,
      errorMessage,
      numSegments,
    };
  }

  if (!rawStatus || !TWILIO_OUTBOUND_STATUSES.has(rawStatus)) {
    return {
      ok: false,
      error: 'Missing or unsupported Twilio MessageStatus.',
    };
  }

  return {
    ok: true,
    eventKind: 'status_callback',
    messageSid,
    accountSid,
    status: rawStatus,
    from,
    to,
    body,
    errorCode,
    errorMessage,
    numSegments,
  };
}

export function shouldAdvanceTwilioStatus(
  currentStatus: string | undefined,
  nextStatus: string
): boolean {
  if (!currentStatus) return true;
  const curNorm = currentStatus.toLowerCase();
  const nextNorm = nextStatus.toLowerCase();
  if (curNorm === nextNorm) return true;
  const curRank = TWILIO_STATUS_PRECEDENCE[curNorm] ?? 0;
  const nextRank = TWILIO_STATUS_PRECEDENCE[nextNorm] ?? 0;
  // Never downgrade delivered/read/terminal failures back to queued/sending/sent
  return nextRank >= curRank;
}

export function mapTwilioStatusToDeliveryStatus(status: string): SmsDeliveryStatus {
  const norm = status.toLowerCase();
  if (norm === 'failed' || norm === 'undelivered' || norm === 'canceled') {
    return 'Failed';
  }
  return 'Sent';
}

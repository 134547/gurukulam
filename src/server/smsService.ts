import type { PortalSettingsConfig } from '../types/portalSettings.ts';
import type { SmsDeliveryStatus, SmsGatewayPublicStatus } from '../types/erp.ts';

type NotificationSettings = PortalSettingsConfig['notification'];

export function cleanEnvStr(val: string | undefined): string {
  const s = (val || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function normalizeSmsPhone(rawPhone: string): {
  valid: boolean;
  digits10: string;
  e164NoPlus: string;
  e164: string;
} {
  const raw = String(rawPhone || '').trim();
  if (!raw || /[A-Za-z]/.test(raw)) {
    return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
  }
  const compact = raw.replace(/[\s().-]/g, '');
  if (compact.startsWith('+')) {
    const rest = compact.slice(1);
    if (!/^[1-9]\d{7,14}$/.test(rest) || /^(\d)\1+$/.test(rest)) {
      return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
    }
    if (rest.length === 12 && rest.startsWith('91')) {
      const local = rest.slice(2);
      if (/^(\d)\1{9}$/.test(local)) {
        return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
      }
      return { valid: true, digits10: local, e164NoPlus: rest, e164: `+${rest}` };
    }
    return { valid: true, digits10: rest.slice(-10), e164NoPlus: rest, e164: `+${rest}` };
  }

  let digits = compact.replace(/\D/g, '');
  if (compact !== digits) {
    return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    const ok = /^[1-9]\d{9}$/.test(digits) && !/^(\d)\1{9}$/.test(digits);
    return ok
      ? { valid: true, digits10: digits, e164NoPlus: `91${digits}`, e164: `+91${digits}` }
      : { valid: false, digits10: '', e164NoPlus: '', e164: '' };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    const local = digits.slice(2);
    if (/^(\d)\1{9}$/.test(local)) {
      return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
    }
    return { valid: true, digits10: local, e164NoPlus: digits, e164: `+${digits}` };
  }
  if (/^[1-9]\d{10,14}$/.test(digits) && !/^(\d)\1+$/.test(digits)) {
    return { valid: true, digits10: digits.slice(-10), e164NoPlus: digits, e164: `+${digits}` };
  }
  return { valid: false, digits10: '', e164NoPlus: '', e164: '' };
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // Block private IPv4 ranges & cloud metadata 169.254.169.254
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeHttpsWebhookUrl(rawUrl: string): boolean {
  if (!isSafeWebhookUrl(rawUrl)) return false;
  try {
    return new URL(rawUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getSmsGatewayStatus(notification: NotificationSettings): SmsGatewayPublicStatus {
  const provider = notification.smsProvider || 'Fast2SMS';
  const smsApiKey = cleanEnvStr(process.env.SMS_API_KEY);
  const webhookUrl = cleanEnvStr(process.env.SMS_WEBHOOK_URL);
  const twilioSid = cleanEnvStr(process.env.TWILIO_ACCOUNT_SID);
  const twilioToken = cleanEnvStr(process.env.TWILIO_AUTH_TOKEN);
  const twilioFrom = cleanEnvStr(process.env.TWILIO_FROM_NUMBER);
  const twilioConfigured = Boolean(twilioSid && twilioToken && twilioFrom);
  const dltTemplateId = (notification.dltTemplateId || '').trim();
  const cleanSender = (notification.smsSenderId || '').replace(/[^A-Za-z0-9]/g, '');
  const msg91DltMissing =
    provider === 'MSG91' && (!dltTemplateId || cleanSender.length !== 6);

  let gatewayConfigured = false;
  let missingEnvHint = '';

  if (provider === 'Twilio') {
    gatewayConfigured = twilioConfigured;
    if (!gatewayConfigured) {
      missingEnvHint =
        'Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in Server Secrets.';
    }
  } else if (provider === 'Custom Webhook') {
    gatewayConfigured = isSafeWebhookUrl(webhookUrl);
    if (!gatewayConfigured) {
      missingEnvHint = 'Add a valid public HTTPS SMS_WEBHOOK_URL in Server Secrets.';
    }
  } else {
    gatewayConfigured = Boolean(smsApiKey);
    if (!gatewayConfigured) {
      missingEnvHint = `Add SMS_API_KEY for ${provider} in Server Secrets to send live SMS.`;
    } else if (msg91DltMissing) {
      missingEnvHint =
        'MSG91 requires an approved 6-character DLT Sender ID and DLT Template ID for India delivery. Without DLT, telecom operators silently drop the SMS (even if MSG91 returns a request ID). Switch SMS Provider to Twilio or add your DLT Template ID & 6-char Sender ID.';
    }
  }

  return {
    smsEnabled: Boolean(notification.smsEnabled),
    autoMonthlySmsEnabled: notification.autoMonthlySmsEnabled ?? true,
    autoMonthlySmsScope: notification.autoMonthlySmsScope || 'both',
    autoMonthlySmsOnlyIfPending: notification.autoMonthlySmsOnlyIfPending ?? true,
    provider,
    senderId: notification.smsSenderId || 'SVGRKL',
    gatewayConfigured,
    statusCallbackConfigured: isSafeHttpsWebhookUrl(webhookUrl),
    twilioConfigured,
    msg91DltMissing,
    missingEnvHint,
  };
}

export interface SmsDispatchResult {
  deliveryStatus: SmsDeliveryStatus;
  providerMessageId?: string;
  providerStatus?: string;
  errorDetail?: string;
}

export async function dispatchSmsViaGateway(params: {
  phone: string;
  message: string;
  notification: NotificationSettings;
  studentName?: string;
  schoolName?: string;
}): Promise<SmsDispatchResult> {
  const parsedPhone = normalizeSmsPhone(params.phone);
  if (!parsedPhone.valid) {
    return {
      deliveryStatus: 'Skipped (No Phone)',
      errorDetail:
        'Valid international (+E.164) or 10-digit parent mobile number not found.',
    };
  }

  const gatewayStatus = getSmsGatewayStatus(params.notification);
  if (!params.notification.smsEnabled) {
    return {
      deliveryStatus: 'Queued (Gateway Not Configured)',
      errorDetail: 'SMS Gateway toggle is OFF in Notification Settings.',
    };
  }
  if (!gatewayStatus.gatewayConfigured) {
    return {
      deliveryStatus: 'Queued (Gateway Not Configured)',
      errorDetail: gatewayStatus.missingEnvHint,
    };
  }

  const provider = params.notification.smsProvider || 'Fast2SMS';
  const senderId = (params.notification.smsSenderId || 'SVGRKL')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 6) || 'SVGRKL';

  try {
    if (provider === 'Fast2SMS') {
      const apiKey = cleanEnvStr(process.env.SMS_API_KEY);
      const dltTemplateId = (params.notification.dltTemplateId || '').trim();
      const body = dltTemplateId
        ? {
            route: 'dlt',
            sender_id: senderId,
            message: dltTemplateId,
            variables_values: params.message,
            flash: 0,
            numbers: parsedPhone.digits10,
          }
        : {
            route: 'q',
            message: params.message,
            language: 'english',
            flash: 0,
            numbers: parsedPhone.digits10,
          };
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        return?: boolean;
        request_id?: string;
        message?: string | string[];
      };
      if (res.ok && json.return !== false) {
        return {
          deliveryStatus: 'Sent',
          providerMessageId: json.request_id || undefined,
        };
      }
      return {
        deliveryStatus: 'Failed',
        errorDetail: Array.isArray(json.message)
          ? json.message.join(', ')
          : String(json.message || `Fast2SMS HTTP ${res.status}`),
      };
    }

    if (provider === 'MSG91') {
      const apiKey = cleanEnvStr(process.env.SMS_API_KEY);
      const dltTemplateId = (params.notification.dltTemplateId || '').trim();
      if (dltTemplateId) {
        const res = await fetch('https://control.msg91.com/api/v5/flow/', {
          method: 'POST',
          headers: {
            authkey: apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            template_id: dltTemplateId,
            sender: senderId,
            short_url: '0',
            mobiles: parsedPhone.e164NoPlus,
            message: params.message,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await res.json().catch(() => ({}))) as {
          type?: string;
          message?: string;
          request_id?: string;
        };
        if (res.ok && json.type !== 'error') {
          return { deliveryStatus: 'Sent', providerMessageId: json.request_id || json.message };
        }
        return {
          deliveryStatus: 'Failed',
          errorDetail: String(json.message || `MSG91 HTTP ${res.status}`),
        };
      }

      const formUrl = new URL('https://api.msg91.com/api/sendhttp.php');
      formUrl.searchParams.set('authkey', apiKey);
      formUrl.searchParams.set('mobiles', parsedPhone.e164NoPlus);
      formUrl.searchParams.set('message', params.message);
      formUrl.searchParams.set('sender', senderId);
      formUrl.searchParams.set('route', '4');
      formUrl.searchParams.set('country', '91');
      const res = await fetch(formUrl.toString(), { signal: AbortSignal.timeout(10_000) });
      const text = (await res.text().catch(() => '')).trim();
      if (res.ok && text && !/error|invalid/i.test(text)) {
        return {
          deliveryStatus: 'Sent',
          providerMessageId: text.slice(0, 80),
          errorDetail:
            'Warning: MSG91 DLT Template ID is missing. Indian carriers (Jio/Airtel/Vi) drop non-DLT transactional SMS even if MSG91 accepts the request. Configure DLT or switch SMS Provider to Twilio.',
        };
      }
      return {
        deliveryStatus: 'Failed',
        errorDetail: text.slice(0, 140) || `MSG91 HTTP ${res.status}`,
      };
    }

    if (provider === 'Textlocal') {
      const apiKey = cleanEnvStr(process.env.SMS_API_KEY);
      const form = new URLSearchParams({
        apikey: apiKey,
        numbers: parsedPhone.e164NoPlus,
        sender: senderId,
        message: params.message,
      });
      const res = await fetch('https://api.textlocal.in/send/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        status?: string;
        errors?: Array<{ message?: string }>;
        batch_id?: string | number;
      };
      if (res.ok && json.status === 'success') {
        return {
          deliveryStatus: 'Sent',
          providerMessageId: json.batch_id ? String(json.batch_id) : undefined,
        };
      }
      return {
        deliveryStatus: 'Failed',
        errorDetail: json.errors?.[0]?.message || `Textlocal HTTP ${res.status}`,
      };
    }

    if (provider === 'Twilio') {
      const sid = cleanEnvStr(process.env.TWILIO_ACCOUNT_SID);
      const token = cleanEnvStr(process.env.TWILIO_AUTH_TOKEN);
      const rawFrom = cleanEnvStr(process.env.TWILIO_FROM_NUMBER).replace(/[\s()-]/g, '');
      const webhookUrl = cleanEnvStr(process.env.SMS_WEBHOOK_URL);
      const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
      const form = new URLSearchParams({
        To: parsedPhone.e164,
        Body: params.message,
      });
      if (/^MG[a-fA-F0-9]{32}$/.test(rawFrom)) {
        form.set('MessagingServiceSid', rawFrom);
      } else {
        form.set('From', rawFrom.startsWith('+') ? rawFrom : `+${rawFrom.replace(/^\+/, '')}`);
      }
      if (isSafeHttpsWebhookUrl(webhookUrl)) {
        form.set('StatusCallback', webhookUrl);
      }
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(10_000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        status?: string;
        message?: string;
        code?: number | string;
      };
      if (res.ok && json.sid) {
        const twilioStatus = typeof json.status === 'string' ? json.status.toLowerCase() : 'queued';
        const errorDetail =
          json.message || json.code
            ? [json.code ? `Twilio Error ${json.code}` : '', json.message || '']
                .filter(Boolean)
                .join(': ')
                .slice(0, 200)
            : undefined;
        return {
          deliveryStatus:
            twilioStatus === 'failed' || twilioStatus === 'undelivered' || twilioStatus === 'canceled'
              ? 'Failed'
              : 'Sent',
          providerMessageId: json.sid,
          providerStatus: twilioStatus,
          errorDetail,
        };
      }
      return {
        deliveryStatus: 'Failed',
        errorDetail: [
          json.code ? `Twilio Error ${json.code}` : '',
          json.message || `Twilio HTTP ${res.status}`,
        ]
          .filter(Boolean)
          .join(': ')
          .slice(0, 220),
      };
    }

    if (provider === 'Custom Webhook') {
      const webhookUrl = cleanEnvStr(process.env.SMS_WEBHOOK_URL);
      const webhookApiKey = cleanEnvStr(process.env.SMS_API_KEY);
      if (!isSafeWebhookUrl(webhookUrl)) {
        return {
          deliveryStatus: 'Failed',
          errorDetail: 'Configured SMS_WEBHOOK_URL is not a safe public HTTP(S) URL.',
        };
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (webhookApiKey) {
        headers.Authorization = `Bearer ${webhookApiKey}`;
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: parsedPhone.e164,
          digits10: parsedPhone.digits10,
          message: params.message,
          senderId,
          dltEntityId: params.notification.dltEntityId || '',
          dltTemplateId: params.notification.dltTemplateId || '',
          studentName: params.studentName || '',
          schoolName: params.schoolName || '',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        return { deliveryStatus: 'Sent', providerMessageId: `webhook_${Date.now()}` };
      }
      return { deliveryStatus: 'Failed', errorDetail: `Webhook HTTP ${res.status}` };
    }

    return {
      deliveryStatus: 'Failed',
      errorDetail: `Unsupported SMS provider: ${provider}`,
    };
  } catch (err) {
    return {
      deliveryStatus: 'Failed',
      errorDetail: err instanceof Error ? err.message.slice(0, 160) : 'SMS gateway request failed.',
    };
  }
}

export function buildWhatsAppUrl(phoneRaw: string, message: string): string {
  const digits = String(phoneRaw || '').replace(/\D/g, '');
  if (!digits) return '';
  let e164 = digits;
  if (digits.length === 10) {
    e164 = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    e164 = `91${digits.slice(1)}`;
  }
  return `https://wa.me/${e164}?text=${encodeURIComponent(message)}`;
}

export function fmtDateShortOrDash(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d).padStart(2, '0')} ${months[(m - 1) % 12]} ${y}`;
}

export interface NormalizedSmsPhoneClient {
  valid: boolean;
  digits10: string;
  e164: string;
  error?: string;
}

export function normalizePhoneForSms(rawPhone: string): NormalizedSmsPhoneClient {
  const raw = String(rawPhone || '').trim();
  if (!raw) {
    return {
      valid: false,
      digits10: '',
      e164: '',
      error: 'Please enter a mobile number in international format (e.g. +919876543210).',
    };
  }
  if (/[A-Za-z]/.test(raw)) {
    return {
      valid: false,
      digits10: '',
      e164: '',
      error: 'Phone number cannot contain letters.',
    };
  }
  const compact = raw.replace(/[\s().-]/g, '');
  if (compact.startsWith('+')) {
    const rest = compact.slice(1);
    if (!/^[1-9]\d{7,14}$/.test(rest) || /^(\d)\1+$/.test(rest)) {
      return {
        valid: false,
        digits10: '',
        e164: '',
        error: 'Enter a valid international E.164 number (e.g. +919876543210).',
      };
    }
    if (rest.length === 12 && rest.startsWith('91')) {
      const local = rest.slice(2);
      if (/^(\d)\1{9}$/.test(local)) {
        return {
          valid: false,
          digits10: '',
          e164: '',
          error: 'Enter a valid recipient mobile number.',
        };
      }
      return { valid: true, digits10: local, e164: `+${rest}` };
    }
    return { valid: true, digits10: rest.slice(-10), e164: `+${rest}` };
  }

  let digits = compact.replace(/\D/g, '');
  if (compact !== digits) {
    return {
      valid: false,
      digits10: '',
      e164: '',
      error: 'Use digits only or start with + for international format (e.g. +919876543210).',
    };
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    if (!/^[1-9]\d{9}$/.test(digits) || /^(\d)\1{9}$/.test(digits)) {
      return {
        valid: false,
        digits10: '',
        e164: '',
        error: 'Enter a valid 10-digit mobile number or +country format.',
      };
    }
    return { valid: true, digits10: digits, e164: `+91${digits}` };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    const local = digits.slice(2);
    if (/^(\d)\1{9}$/.test(local)) {
      return {
        valid: false,
        digits10: '',
        e164: '',
        error: 'Enter a valid recipient mobile number.',
      };
    }
    return { valid: true, digits10: local, e164: `+${digits}` };
  }
  if (/^[1-9]\d{10,14}$/.test(digits) && !/^(\d)\1+$/.test(digits)) {
    return { valid: true, digits10: digits.slice(-10), e164: `+${digits}` };
  }
  return {
    valid: false,
    digits10: '',
    e164: '',
    error: 'Enter a valid phone number in international format (e.g. +919876543210) or 10-digit mobile number.',
  };
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports MacIntel with touch support
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function isMobileSmsCapableDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|IEMobile|Opera Mini|BlackBerry|Mobile/i.test(ua)) return true;
  return isIosDevice();
}

export function buildPhoneSmsHref(rawPhone: string, message: string): string {
  const parsed = normalizePhoneForSms(rawPhone);
  if (!parsed.valid) return '';
  const separator = isIosDevice() ? '&' : '?';
  return `sms:${parsed.e164}${separator}body=${encodeURIComponent(message || '')}`;
}


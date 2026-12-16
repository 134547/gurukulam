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

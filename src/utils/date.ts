// Medical Reminder — Firebase Edition (v2.0.0)
export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateISO: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO.trim());
  if (!match) {
    throw new Error(`Invalid date format: ${dateISO}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysISO(targetISO: string, baseISO: string = todayISO()): number {
  const parseUTC = (iso: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) return NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };
  const t = parseUTC(targetISO);
  const b = parseUTC(baseISO);
  if (Number.isNaN(t) || Number.isNaN(b)) return 0;
  return Math.round((t - b) / (1000 * 60 * 60 * 24));
}

export type ExpiryCategory = 'expired' | 'expiring_soon' | 'expiring' | 'safe';

export function getExpiryCategory(
  expiryISO: string,
  expiringSoonDays = 30,
  expiringDays = 60,
  baseISO: string = todayISO(),
): ExpiryCategory {
  const diff = diffDaysISO(expiryISO, baseISO);
  if (diff < 0) return 'expired';
  if (diff <= expiringSoonDays) return 'expiring_soon';
  if (diff <= expiringDays) return 'expiring';
  return 'safe';
}

export function sanitizeWhatsAppNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function renderWhatsAppTemplate(
  template: string,
  vars: {
    customer_name?: string;
    medicine_name?: string;
    refill_date?: string;
    store_name?: string;
  },
): string {
  return template
    .replace(/\{customer_name\}/g, vars.customer_name || '')
    .replace(/\{medicine_name\}/g, vars.medicine_name || '')
    .replace(/\{refill_date\}/g, vars.refill_date || '')
    .replace(/\{store_name\}/g, vars.store_name || '');
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = sanitizeWhatsAppNumber(rawPhone);
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

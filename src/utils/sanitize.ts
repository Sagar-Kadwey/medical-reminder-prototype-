// Medical Reminder — Firebase Edition (v2.0.0)
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAGS_RE = /<[^>]*>/g;
const UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi;

export function sanitizePlainText(input: string, maxLength = 500): string {
  return input
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAGS_RE, '')
    .replace(/[<>]/g, '')
    .replace(UNSAFE_SCHEME_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeMultilineText(input: string, maxLength = 1000): string {
  return input
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAGS_RE, '')
    .replace(/[<>]/g, '')
    .replace(UNSAFE_SCHEME_RE, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'prescription';
  const cleaned = base
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 100);
  return cleaned || 'prescription.img';
}

export function isValidCalendarDateISO(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return pngSig.every((byte, idx) => buffer[idx] === byte);
  }

  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    return riff === 'RIFF' && webp === 'WEBP';
  }

  return false;
}

export function safeParseOrderItems(
  itemsJson: string | null | undefined,
): Array<{ medicineName: string; quantity: number }> {
  if (!itemsJson) return [];
  try {
    const parsed = JSON.parse(itemsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { medicineName: string; quantity: number } =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.medicineName === 'string' &&
          typeof item.quantity === 'number' &&
          Number.isFinite(item.quantity),
      )
      .map((item) => ({
        medicineName: sanitizePlainText(item.medicineName, 160),
        quantity: item.quantity,
      }));
  } catch {
    return [];
  }
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_LOCAL_ASSET_RE = /^\/(src\/)?assets\/[a-zA-Z0-9_./-]+$/;

export function sanitizeHttpUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeImageSrc(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (SAFE_LOCAL_ASSET_RE.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  if (SAFE_RASTER_DATA_URI_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

export function sanitizePhoneNumber(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^0-9+\-\s()]/g, '');
  const digitsOnly = cleaned.replace(/[^0-9]/g, '');
  if (digitsOnly.length < 7) return '';
  return cleaned.slice(0, 24);
}

import { DayOfWeek, OpeningHourSlot, PublicProfile } from '../types';
import { sanitizeHttpUrl } from './sanitizeUrl';

export const DEFAULT_OPENING_HOURS: OpeningHourSlot[] = [
  { day: 'mon', label: 'Monday', open: '10:00', close: '22:30', closed: false },
  { day: 'tue', label: 'Tuesday', open: '10:00', close: '22:30', closed: false },
  { day: 'wed', label: 'Wednesday', open: '10:00', close: '22:30', closed: false },
  { day: 'thu', label: 'Thursday', open: '10:00', close: '22:30', closed: false },
  { day: 'fri', label: 'Friday', open: '10:00', close: '23:00', closed: false },
  { day: 'sat', label: 'Saturday', open: '09:30', close: '23:30', closed: false },
  { day: 'sun', label: 'Sunday', open: '09:30', close: '23:00', closed: false },
];

export const STANDARD_FACILITIES = [
  'Air Conditioned',
  'Free Wi-Fi',
  'Parking Available',
  'Outdoor Seating',
  'Family Friendly',
  'Pure Veg Available',
  'UPI & Card Accepted',
  'Takeaway Counter',
  'Live Kitchen',
  'Wheelchair Accessible',
] as const;

export const RESTAURANT_CATEGORY_TAGS = [
  'Regional Indian',
  'Cafe & Bakery',
  'Family Dining',
  'Quick Bites & Chaat',
  'Fine Dining',
  'Food Court',
  'Cloud Kitchen',
] as const;

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function getLiveOpenStatus(openingHours: OpeningHourSlot[]): {
  isOpen: boolean;
  label: string;
  detail: string;
} {
  if (!openingHours || openingHours.length === 0) {
    return { isOpen: true, label: 'Open Now', detail: 'Hours not set' };
  }

  const dayKeys: DayOfWeek[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const now = new Date();
  const todayKey = dayKeys[now.getDay()];
  const slot = openingHours.find((s) => s.day === todayKey) || openingHours[0];

  if (!slot || slot.closed) {
    return { isOpen: false, label: 'Closed Today', detail: 'Check weekly schedule' };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const openMinutes = parseTimeToMinutes(slot.open);
  const closeMinutes = parseTimeToMinutes(slot.close);

  if (openMinutes < 0 || closeMinutes < 0) {
    return { isOpen: true, label: 'Open Now', detail: `${slot.open} – ${slot.close}` };
  }

  // Handle overnight closing times (e.g. 11:00 to 01:00)
  const isOpen =
    closeMinutes >= openMinutes
      ? nowMinutes >= openMinutes && nowMinutes <= closeMinutes
      : nowMinutes >= openMinutes || nowMinutes <= closeMinutes;

  return {
    isOpen,
    label: isOpen ? 'Open Now' : 'Closed',
    detail: isOpen ? `Closes at ${slot.close}` : `Opens at ${slot.open}`,
  };
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function calculateProfileCompletion(profile: Partial<PublicProfile>): {
  percent: number;
  checks: Array<{ label: string; done: boolean }>;
} {
  const checks = [
    {
      label: 'Restaurant logo & cover banner',
      done: Boolean(profile.logoUrl && profile.coverImageUrl),
    },
    {
      label: 'Business story & tagline',
      done: Boolean((profile.description || '').trim().length >= 25),
    },
    {
      label: 'Full address & locality',
      done: Boolean((profile.address || '').trim().length >= 8 && (profile.locality || '').trim().length >= 2),
    },
    {
      label: 'Phone / WhatsApp & map directions link',
      done: Boolean((profile.contactPhone || '').trim().length >= 7 && (profile.mapsUrl || '').trim().length >= 8),
    },
    {
      label: 'Cuisines & price range',
      done: Boolean((profile.cuisines || []).length >= 1 && (profile.approxCostForTwo || 0) >= 50),
    },
    {
      label: 'Weekly opening hours configured',
      done: Boolean((profile.openingHours || []).length === 7),
    },
    {
      label: 'Facilities & gallery photos',
      done: Boolean((profile.facilities || []).length >= 2 && (profile.galleryImages || []).length >= 1),
    },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  return {
    percent: Math.round((doneCount / checks.length) * 100),
    checks,
  };
}

export function parseCoordinatesFromMapsUrl(
  rawUrl: string
): { lat: number; lng: number } | null {
  const input = (rawUrl || '').trim();
  if (!input) return null;
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];
  for (const re of patterns) {
    const m = input.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }
  return null;
}

export function buildDirectionsUrl(profile: Pick<PublicProfile, 'mapsUrl' | 'latitude' | 'longitude' | 'name' | 'address' | 'city'>): string {
  const safeMapsUrl = sanitizeHttpUrl(profile.mapsUrl);
  if (safeMapsUrl) {
    return safeMapsUrl;
  }
  if (profile.latitude !== null && profile.longitude !== null && Number.isFinite(profile.latitude) && Number.isFinite(profile.longitude)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${profile.latitude},${profile.longitude}`)}`;
  }
  const q = encodeURIComponent([profile.name, profile.address, profile.city].filter(Boolean).join(', '));
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

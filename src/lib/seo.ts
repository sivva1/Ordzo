import { PublicProfile } from '../types';
import { sanitizeImageSrc } from './sanitizeUrl';

function setOrCreateMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function setJsonLd(data: Record<string, unknown> | null) {
  const existing = document.getElementById('ordzo-jsonld');
  if (!data) {
    if (existing) existing.remove();
    return;
  }
  let script = existing as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'ordzo-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function applyPageSeo(opts: {
  title: string;
  description: string;
  canonicalPath: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogImage?: string;
  schemaJson?: Record<string, unknown> | null;
}) {
  const origin = window.location.origin;
  const canonicalUrl = `${origin}${opts.canonicalPath}`;

  document.title = opts.title;
  setOrCreateMeta('name', 'description', opts.description);
  setOrCreateMeta('name', 'robots', opts.robots);
  setOrCreateMeta('property', 'og:title', opts.title);
  setOrCreateMeta('property', 'og:description', opts.description);
  setOrCreateMeta('property', 'og:url', canonicalUrl);
  setOrCreateMeta('property', 'og:type', 'website');
  setOrCreateMeta('name', 'twitter:title', opts.title);
  setOrCreateMeta('name', 'twitter:description', opts.description);

  const safeOgImage = sanitizeImageSrc(opts.ogImage);
  if (safeOgImage && !safeOgImage.startsWith('data:')) {
    const absImg = safeOgImage.startsWith('http') ? safeOgImage : `${origin}${safeOgImage}`;
    setOrCreateMeta('property', 'og:image', absImg);
    setOrCreateMeta('name', 'twitter:image', absImg);
  }

  setCanonical(canonicalUrl);
  setJsonLd(opts.schemaJson || null);
}

export function buildRestaurantJsonLd(
  profile: PublicProfile,
  canonicalPath: string
): Record<string, unknown> {
  const origin = window.location.origin;
  const dayMap: Record<string, string> = {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
    sun: 'Sunday',
  };

  const json: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: profile.name,
    description: profile.description || profile.tagline,
    url: `${origin}${canonicalPath}`,
    servesCuisine: profile.cuisines.length > 0 ? profile.cuisines : [profile.categoryTag],
    priceRange: profile.priceRange,
    address: {
      '@type': 'PostalAddress',
      streetAddress: profile.address || profile.locality,
      addressLocality: profile.locality || profile.city,
      addressRegion: profile.city,
      addressCountry: 'IN',
    },
    openingHoursSpecification: (profile.openingHours || [])
      .filter((slot) => !slot.closed)
      .map((slot) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: dayMap[slot.day] || slot.label,
        opens: slot.open,
        closes: slot.close,
      })),
  };

  if (profile.contactPhone) {
    json.telephone = profile.contactPhone;
  }
  const safeCover = sanitizeImageSrc(profile.coverImageUrl);
  if (safeCover && !safeCover.startsWith('data:')) {
    json.image = safeCover.startsWith('http')
      ? safeCover
      : `${origin}${safeCover}`;
  }
  if (profile.latitude !== null && profile.longitude !== null) {
    json.geo = {
      '@type': 'GeoCoordinates',
      latitude: profile.latitude,
      longitude: profile.longitude,
    };
  }
  if (profile.reviewCount > 0 && profile.ratingAvg > 0) {
    json.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(profile.ratingAvg.toFixed(1)),
      reviewCount: profile.reviewCount,
    };
  }

  return json;
}

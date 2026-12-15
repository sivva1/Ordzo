import crypto from 'crypto';
import express, { Express, Request } from 'express';
import fs from 'fs';
import path from 'path';
import {
  adminActivateSubscriptionInFirestore,
  adminCreatePickupOrderInFirestore,
  extractFirestoreField,
  fetchFirestoreDoc,
  FirestoreValue,
  loadFirebaseConfig,
  queryApprovedPublicProfileBySlug,
  verifyFirebaseIdToken,
} from './firebaseServer.js';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_HOST_RE = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

const DEMO_CANONICAL_MENU: Record<
  string,
  { name: string; price: number; isAvailable: boolean; prepTimeMinutes: number }
> = {
  item_paneer_tikka: {
    name: 'Charcoal Malai Paneer Tikka',
    price: 290,
    isAvailable: true,
    prepTimeMinutes: 14,
  },
  item_butter_chicken: {
    name: 'Classic Makhani Chicken & Garlic Naan',
    price: 380,
    isAvailable: true,
    prepTimeMinutes: 18,
  },
  item_biryani_handi: {
    name: 'Earthen Pot Saffron Dum Biryani',
    price: 340,
    isAvailable: true,
    prepTimeMinutes: 20,
  },
  item_masala_dosa: {
    name: 'Mysore Ghee Roast Masala Dosa',
    price: 160,
    isAvailable: true,
    prepTimeMinutes: 10,
  },
  item_filter_coffee: {
    name: 'Coorg Estate Iced Filter Latte',
    price: 150,
    isAvailable: true,
    prepTimeMinutes: 5,
  },
  item_saffron_cheesecake: {
    name: 'Kesar Badam Baked Cheesecake',
    price: 220,
    isAvailable: true,
    prepTimeMinutes: 4,
  },
  item_tandoori_mushroom: {
    name: 'Herb-Stuffed Tandoori Mushrooms',
    price: 240,
    isAvailable: false,
    prepTimeMinutes: 12,
  },
};

const DEMO_CANONICAL_TABLES: Record<string, { tableNumber: string; qrToken: string }> = {
  tbl_1: { tableNumber: '1', qrToken: 'ordzo_t1_98f2a1' },
  tbl_2: { tableNumber: '2', qrToken: 'ordzo_t2_41c9b7' },
  tbl_3: { tableNumber: '3', qrToken: 'ordzo_t3_77d4e2' },
  tbl_4: { tableNumber: '4', qrToken: 'ordzo_t4_55a8c3' },
};

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

function stripControlChars(input: string, maxLen: number): string {
  return input.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLdStringify(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export async function injectSeoMetaIntoHtml(
  rawHtml: string,
  reqPath: string,
  baseUrl: string
): Promise<string> {
  const cleanPath = (reqPath || '/').split('?')[0].split('#')[0];
  let title = '';
  let description = '';
  let canonicalUrl = '';
  let ogImage = '';
  let jsonLdScript = '';

  const restMatch = cleanPath.match(/^\/restaurant\/([a-z0-9-]+)\/?$/i);
  if (restMatch) {
    const slug = restMatch[1].toLowerCase();
    const cfg = loadFirebaseConfig();
    const profile = cfg ? await queryApprovedPublicProfileBySlug(cfg, slug) : null;
    if (profile) {
      const place = profile.locality || profile.city || 'India';
      title = `${profile.name} (${place}) · Menu, Pickup & Table QR | Ordzo`;
      description =
        profile.tagline ||
        profile.description ||
        `Browse digital menu, opening hours, directions, and prepaid Pack & Pickup at ${profile.name} in ${place}.`;
      canonicalUrl = `${baseUrl}/restaurant/${encodeURIComponent(profile.slug)}`;
      if (profile.coverImageUrl && /^https?:\/\//i.test(profile.coverImageUrl)) {
        ogImage = profile.coverImageUrl;
      }
      const schema: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'Restaurant',
        name: profile.name,
        description,
        url: canonicalUrl,
        servesCuisine: profile.cuisines.length > 0 ? profile.cuisines : [profile.categoryTag],
        priceRange: profile.priceRange,
        address: {
          '@type': 'PostalAddress',
          streetAddress: profile.address || profile.locality,
          addressLocality: profile.locality || profile.city,
          addressRegion: profile.city,
          addressCountry: 'IN',
        },
      };
      if (profile.contactPhone) schema.telephone = profile.contactPhone;
      if (ogImage) schema.image = ogImage;
      if (profile.latitude !== null && profile.longitude !== null) {
        schema.geo = {
          '@type': 'GeoCoordinates',
          latitude: profile.latitude,
          longitude: profile.longitude,
        };
      }
      if (profile.reviewCount > 0 && profile.ratingAvg > 0) {
        schema.aggregateRating = {
          '@type': 'AggregateRating',
          ratingValue: Number(profile.ratingAvg.toFixed(1)),
          reviewCount: profile.reviewCount,
        };
      }
      jsonLdScript = `<script id="ordzo-jsonld" type="application/ld+json">${safeJsonLdStringify(schema)}</script>`;
    }
  } else if (/^\/explore\/?$/i.test(cleanPath)) {
    title = 'Explore Restaurants, Cafes & Digital Menus Near You | Ordzo';
    description =
      'Discover verified local restaurants, cafes, opening hours, customer reviews, and prepaid Pack & Pickup across Indian cities.';
    canonicalUrl = `${baseUrl}/explore`;
  }

  if (!title) return rawHtml;

  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);
  const safeCanonical = escapeHtmlAttr(canonicalUrl);

  let html = rawHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name=["']description["'][^>]*>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property=["']og:title["'][^>]*>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property=["']og:description["'][^>]*>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    );

  const extraTags = [
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    ogImage ? `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />` : '',
    jsonLdScript,
  ]
    .filter(Boolean)
    .join('\n    ');

  html = html.replace('</head>', `    ${extraTags}\n  </head>`);
  return html;
}

function resolveSafeBaseUrl(req: Request): string {
  const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = (req.get('host') || '').split(',')[0].trim();
  if (rawHost && VALID_HOST_RE.test(rawHost)) {
    return `${safeProto}://${rawHost}`;
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  return 'http://localhost:3000';
}

function getSigningSecret(): string {
  return process.env.ORDER_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
}

function getRazorpayCreds(): { keyId: string; keySecret: string; webhookSecret: string } {
  return {
    keyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '',
  };
}

function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!expectedHex || !receivedHex || expectedHex.length !== receivedHex.length) {
    return false;
  }
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(receivedHex, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function createApiApp(): Express {
  const app = express();
  const signingSecret = getSigningSecret();

  // In-memory sliding-window stores with bounded cleanup
  const processedIdempotencyKeys = new Map<string, number>();
  const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
  const recentReviewTokens = new Map<string, number>();

  function cleanupMemoryStores() {
    const now = Date.now();
    const orderCutoff = now - 60 * 60 * 1000;
    for (const [k, ts] of processedIdempotencyKeys.entries()) {
      if (ts < orderCutoff) processedIdempotencyKeys.delete(k);
    }
    for (const [k, bucket] of rateLimitBuckets.entries()) {
      if (bucket.resetAt <= now) rateLimitBuckets.delete(k);
    }
    const reviewCutoff = now - 12 * 60 * 60 * 1000;
    for (const [k, ts] of recentReviewTokens.entries()) {
      if (ts < reviewCutoff) recentReviewTokens.delete(k);
    }
  }

  function checkRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
  ): { allowed: boolean; retryAfterSec: number } {
    if (rateLimitBuckets.size > 5000) {
      cleanupMemoryStores();
    }
    const now = Date.now();
    const bucket = rateLimitBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (bucket.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }
    bucket.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    express.json({
      limit: '150kb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  // Hardened HTTP security headers (iframe-compatible for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const rzp = getRazorpayCreds();
    res.json({
      ok: true,
      service: 'ordzo-api',
      uptimeSeconds: Math.floor(process.uptime()),
      firestoreConfigured: Boolean(loadFirebaseConfig()),
      razorpayConfigured: Boolean(rzp.keyId && rzp.keySecret),
      timestamp: new Date().toISOString(),
    });
  });

  // =========================================================================
  // RAZORPAY SUBSCRIPTION BILLING (Server-Verified Orders, HMAC & Webhooks)
  // =========================================================================

  app.get('/api/razorpay/status', (_req, res) => {
    const { keyId, keySecret } = getRazorpayCreds();
    const configured = Boolean(keyId && keySecret);
    res.json({
      configured,
      keyId: configured ? keyId : '',
    });
  });

  async function resolveAuthoritativePlan(
    cfg: NonNullable<ReturnType<typeof loadFirebaseConfig>>,
    planType: 'monthly' | 'yearly'
  ): Promise<{ amountInr: number; durationDays: number; planLabel: string }> {
    let monthlyPrice = 30;
    let yearlyPrice = 365;
    try {
      const planFields = await fetchFirestoreDoc(cfg, 'platform/config');
      if (planFields) {
        const m = extractFirestoreField(planFields, 'monthlyPriceInr');
        const y = extractFirestoreField(planFields, 'yearlyPriceInr');
        if (typeof m === 'number' && m >= 1 && m <= 50000) monthlyPrice = Math.round(m);
        if (typeof y === 'number' && y >= 1 && y <= 500000) yearlyPrice = Math.round(y);
      }
    } catch {
      // Default to ₹30 / ₹365
    }
    if (planType === 'yearly') {
      return {
        amountInr: yearlyPrice,
        durationDays: 365,
        planLabel: `Annual Plan (₹${yearlyPrice}/yr)`,
      };
    }
    return {
      amountInr: monthlyPrice,
      durationDays: 30,
      planLabel: `Monthly Plan (₹${monthlyPrice}/mo)`,
    };
  }

  app.post('/api/razorpay/create-order', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const gate = checkRateLimit(`rzp_create:${clientIp}`, 15, 5 * 60_000);
      if (!gate.allowed) {
        res.status(429).json({
          error: `Too many payment requests. Please retry in ${gate.retryAfterSec}s.`,
        });
        return;
      }

      const { keyId, keySecret } = getRazorpayCreds();
      if (!keyId || !keySecret) {
        res.status(503).json({
          error:
            'Razorpay server credentials are not configured yet. Use manual UPI UTR or set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
        });
        return;
      }

      const cfg = loadFirebaseConfig();
      if (!cfg) {
        res.status(503).json({ error: 'Database configuration unavailable.' });
        return;
      }

      const authHeader = req.get('authorization') || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const user = await verifyFirebaseIdToken(cfg, idToken);
      if (!user) {
        res.status(401).json({ error: 'Authentication required. Please sign in again.' });
        return;
      }
      if (!user.emailVerified) {
        res.status(403).json({ error: 'Verified email account is required for billing.' });
        return;
      }

      const body = req.body as { restaurantId?: unknown; planType?: unknown };
      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const planType = body.planType === 'yearly' ? 'yearly' : body.planType === 'monthly' ? 'monthly' : null;

      if (!VALID_ID_RE.test(restaurantId) || !planType) {
        res.status(400).json({ error: 'Invalid restaurant or subscription plan selection.' });
        return;
      }

      const restFields = await fetchFirestoreDoc(cfg, `restaurants/${restaurantId}`, idToken);
      if (!restFields) {
        res.status(404).json({ error: 'Restaurant not found.' });
        return;
      }

      const ownerId = extractFirestoreField(restFields, 'ownerId');
      const isSuperAdmin = user.email === 'shivasainy47@gmail.com';
      if (ownerId !== user.uid && !isSuperAdmin) {
        res.status(403).json({ error: 'You do not have billing permission for this restaurant.' });
        return;
      }

      const restaurantName =
        (extractFirestoreField(restFields, 'name') as string) || 'Ordzo Partner';
      const plan = await resolveAuthoritativePlan(cfg, planType);
      const amountPaise = Math.round(plan.amountInr * 100);
      const receipt = `ordzo_${restaurantId.slice(0, 14)}_${Date.now().toString(36)}`.slice(0, 40);

      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${basicAuth}`,
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            restaurantId,
            ownerUid: user.uid,
            planType,
            amountInr: String(plan.amountInr),
          },
        }),
      });

      const rzpOrder = (await rzpRes.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!rzpRes.ok || !rzpOrder.id) {
        res.status(502).json({
          error: rzpOrder.error?.description || 'Unable to initiate Razorpay payment order.',
        });
        return;
      }

      res.json({
        orderId: rzpOrder.id,
        amountPaise: rzpOrder.amount || amountPaise,
        amountInr: plan.amountInr,
        currency: rzpOrder.currency || 'INR',
        keyId,
        planLabel: plan.planLabel,
        restaurantName,
        ownerEmail: user.email,
      });
    } catch {
      res.status(500).json({ error: 'Unable to create Razorpay order right now.' });
    }
  });

  app.post('/api/razorpay/verify-payment', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const gate = checkRateLimit(`rzp_verify:${clientIp}`, 20, 5 * 60_000);
      if (!gate.allowed) {
        res.status(429).json({ error: 'Too many verification attempts. Please wait a moment.' });
        return;
      }

      const { keyId, keySecret } = getRazorpayCreds();
      if (!keyId || !keySecret) {
        res.status(503).json({ error: 'Razorpay credentials not configured.' });
        return;
      }

      const cfg = loadFirebaseConfig();
      if (!cfg) {
        res.status(503).json({ error: 'Database configuration unavailable.' });
        return;
      }

      const authHeader = req.get('authorization') || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const user = await verifyFirebaseIdToken(cfg, idToken);
      if (!user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const body = req.body as {
        restaurantId?: unknown;
        planType?: unknown;
        razorpay_order_id?: unknown;
        razorpay_payment_id?: unknown;
        razorpay_signature?: unknown;
      };

      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const planType = body.planType === 'yearly' ? 'yearly' : body.planType === 'monthly' ? 'monthly' : null;
      const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
      const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
      const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

      if (
        !VALID_ID_RE.test(restaurantId) ||
        !planType ||
        !VALID_ID_RE.test(orderId) ||
        !VALID_ID_RE.test(paymentId) ||
        !/^[a-f0-9]{64}$/i.test(signature)
      ) {
        res.status(400).json({ error: 'Invalid Razorpay verification payload.' });
        return;
      }

      const restFields = await fetchFirestoreDoc(cfg, `restaurants/${restaurantId}`, idToken);
      if (!restFields) {
        res.status(404).json({ error: 'Restaurant not found.' });
        return;
      }
      const ownerId = extractFirestoreField(restFields, 'ownerId');
      if (ownerId !== user.uid && user.email !== 'shivasainy47@gmail.com') {
        res.status(403).json({ error: 'Unauthorized restaurant billing request.' });
        return;
      }

      // 1. Constant-time HMAC-SHA256 verification
      const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      if (!timingSafeHexEqual(expectedSignature, signature.toLowerCase())) {
        res.status(403).json({ error: 'Payment signature verification failed.' });
        return;
      }

      // 2. Authoritative server-to-server check with Razorpay REST API
      const plan = await resolveAuthoritativePlan(cfg, planType);
      const expectedPaise = Math.round(plan.amountInr * 100);
      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

      const [orderRes, paymentRes] = await Promise.all([
        fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
          headers: { Authorization: `Basic ${basicAuth}` },
        }),
        fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: `Basic ${basicAuth}` },
        }),
      ]);

      if (!orderRes.ok || !paymentRes.ok) {
        res.status(502).json({ error: 'Could not confirm payment status with Razorpay.' });
        return;
      }

      const rzpOrder = (await orderRes.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
      };
      const rzpPayment = (await paymentRes.json()) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };

      if (
        rzpOrder.notes?.restaurantId !== restaurantId ||
        rzpOrder.amount !== expectedPaise ||
        rzpPayment.order_id !== orderId ||
        rzpPayment.currency !== 'INR' ||
        rzpPayment.amount !== expectedPaise ||
        (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized')
      ) {
        res.status(403).json({ error: 'Razorpay payment details did not match this subscription order.' });
        return;
      }

      // 3. Activate directly via Service Account if configured on server
      const activation = await adminActivateSubscriptionInFirestore({
        cfg,
        restaurantId,
        amountInr: plan.amountInr,
        planLabel: plan.planLabel,
        durationDays: plan.durationDays,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
      });

      const serverProof = crypto
        .createHmac('sha256', signingSecret)
        .update(`${restaurantId}:${orderId}:${paymentId}:${plan.amountInr}`)
        .digest('hex')
        .slice(0, 16);

      res.json({
        verified: true,
        activatedDirectly: activation.activatedDirectly,
        expiresAtIso: activation.expiresAtIso,
        amountInr: plan.amountInr,
        planLabel: plan.planLabel,
        paymentId,
        orderId,
        serverProof,
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify payment right now.' });
    }
  });

  app.post('/api/razorpay/webhook', async (req, res) => {
    try {
      const { webhookSecret } = getRazorpayCreds();
      if (!webhookSecret) {
        res.status(503).json({ error: 'Webhook secret not configured.' });
        return;
      }

      const signature = req.get('x-razorpay-signature') || '';
      const rawBody = (req as RawBodyRequest).rawBody;
      if (!rawBody || !/^[a-f0-9]{64}$/i.test(signature)) {
        res.status(400).json({ error: 'Invalid webhook signature header.' });
        return;
      }

      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      if (!timingSafeHexEqual(expected, signature.toLowerCase())) {
        res.status(401).json({ error: 'Webhook signature mismatch.' });
        return;
      }

      const event = req.body as {
        event?: string;
        payload?: {
          payment?: {
            entity?: {
              id?: string;
              order_id?: string;
              amount?: number;
              currency?: string;
              status?: string;
              notes?: Record<string, string>;
            };
          };
        };
      };

      if (event.event === 'payment.captured' || event.event === 'order.paid') {
        const payment = event.payload?.payment?.entity;
        const restaurantId = payment?.notes?.restaurantId || '';
        const planType = payment?.notes?.planType === 'yearly' ? 'yearly' : 'monthly';
        const cfg = loadFirebaseConfig();
        if (
          cfg &&
          payment?.id &&
          payment?.order_id &&
          payment?.currency === 'INR' &&
          VALID_ID_RE.test(restaurantId)
        ) {
          const plan = await resolveAuthoritativePlan(cfg, planType);
          if (payment.amount === Math.round(plan.amountInr * 100)) {
            await adminActivateSubscriptionInFirestore({
              cfg,
              restaurantId,
              amountInr: plan.amountInr,
              planLabel: plan.planLabel,
              durationDays: plan.durationDays,
              razorpayOrderId: payment.order_id,
              razorpayPaymentId: payment.id,
            });
          }
        }
      }

      res.json({ received: true });
    } catch {
      res.status(500).json({ error: 'Webhook processing error.' });
    }
  });

  // =========================================================================
  // SERVER-ENFORCED WAITER CALLS & ORDER PRICING INTEGRITY
  // =========================================================================

  app.post('/api/waiter/validate', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const body = req.body as {
        restaurantId?: unknown;
        tableId?: unknown;
        tableToken?: unknown;
        reason?: unknown;
      };
      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const tableId = typeof body.tableId === 'string' ? body.tableId.trim() : '';
      const tableToken = typeof body.tableToken === 'string' ? body.tableToken.trim() : '';
      const reason =
        typeof body.reason === 'string' ? stripControlChars(body.reason, 120) : '';

      if (!VALID_ID_RE.test(restaurantId) || !VALID_ID_RE.test(tableId) || !reason) {
        res.status(400).json({ error: 'Invalid waiter request parameters.' });
        return;
      }

      if (!tableToken || tableToken.length < 8 || tableToken.length > 64 || !VALID_ID_RE.test(tableToken)) {
        res.status(403).json({ error: 'Invalid table QR token.' });
        return;
      }

      const tableGate = checkRateLimit(`waiter:${restaurantId}:${tableId}`, 1, 20_000);
      if (!tableGate.allowed) {
        res.status(429).json({
          error: `Waiter already alerted for this table. Please wait ${tableGate.retryAfterSec}s before sending another request.`,
          retryAfterSec: tableGate.retryAfterSec,
        });
        return;
      }

      const ipGate = checkRateLimit(`waiter_ip:${clientIp}`, 12, 10 * 60_000);
      if (!ipGate.allowed) {
        res.status(429).json({
          error: 'Too many service alerts from this device. Please wait a few minutes.',
          retryAfterSec: ipGate.retryAfterSec,
        });
        return;
      }

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to validate waiter request right now.' });
    }
  });

  app.post('/api/orders/prepare', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const orderGate = checkRateLimit(`order:${clientIp}`, 30, 60_000);
      if (!orderGate.allowed) {
        res.status(429).json({ error: 'Too many order requests. Please wait a moment and try again.' });
        return;
      }
      cleanupMemoryStores();

      const body = req.body as {
        restaurantId?: unknown;
        tableId?: unknown;
        tableToken?: unknown;
        idempotencyKey?: unknown;
        customerName?: unknown;
        specialInstructions?: unknown;
        applyRepeatDiscount?: unknown;
        items?: Array<{
          menuItemId?: unknown;
          quantity?: unknown;
          addedBy?: unknown;
          notes?: unknown;
        }>;
      };

      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const tableId = typeof body.tableId === 'string' ? body.tableId.trim() : '';
      const tableToken = typeof body.tableToken === 'string' ? body.tableToken.trim() : '';
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
      const customerName =
        typeof body.customerName === 'string' && stripControlChars(body.customerName, 60)
          ? stripControlChars(body.customerName, 60)
          : 'Table Guest';
      const specialInstructions =
        typeof body.specialInstructions === 'string'
          ? stripControlChars(body.specialInstructions, 300)
          : '';
      const wantsRepeatDiscount = body.applyRepeatDiscount === true;

      if (!VALID_ID_RE.test(restaurantId) || !VALID_ID_RE.test(tableId) || !VALID_ID_RE.test(idempotencyKey)) {
        res.status(400).json({ error: 'Invalid restaurant, table, or order submission identifier.' });
        return;
      }

      if (!tableToken || tableToken.length < 8 || tableToken.length > 64 || !VALID_ID_RE.test(tableToken)) {
        res.status(403).json({ error: 'Invalid or missing table QR verification token.' });
        return;
      }

      if (processedIdempotencyKeys.has(`${restaurantId}:${idempotencyKey}`)) {
        res.status(409).json({ error: 'Duplicate order submission detected. Your order has already been received.' });
        return;
      }

      if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
        res.status(400).json({ error: 'Order must include between 1 and 50 menu items.' });
        return;
      }

      let verifiedTableNumber = '';
      let verifiedDiscountPct = 0;
      let defaultPrepMinutes = 15;
      let maxItemPrep = 0;
      let totalQty = 0;

      const validatedLineItems: Array<{
        menuItemId: string;
        name: string;
        unitPrice: number;
        quantity: number;
        lineTotal: number;
        addedBy: string;
        notes: string;
      }> = [];

      if (restaurantId === 'demo_sandbox') {
        const tableInfo = DEMO_CANONICAL_TABLES[tableId];
        if (!tableInfo || tableInfo.qrToken !== tableToken) {
          res.status(403).json({ error: 'Table QR code could not be verified.' });
          return;
        }
        verifiedTableNumber = tableInfo.tableNumber;
        if (wantsRepeatDiscount) {
          verifiedDiscountPct = 10;
        }

        for (const item of body.items) {
          const menuItemId = typeof item.menuItemId === 'string' ? item.menuItemId.trim() : '';
          const quantity = typeof item.quantity === 'number' ? Math.floor(item.quantity) : 0;
          if (!VALID_ID_RE.test(menuItemId) || quantity < 1 || quantity > 50) {
            res.status(400).json({ error: 'Invalid menu item or quantity in cart.' });
            return;
          }
          const catalogItem = DEMO_CANONICAL_MENU[menuItemId];
          if (!catalogItem) {
            res.status(404).json({ error: `Menu item "${menuItemId}" no longer exists.` });
            return;
          }
          if (!catalogItem.isAvailable) {
            res.status(409).json({ error: `"${catalogItem.name}" is currently sold out.` });
            return;
          }
          const lineTotal = Number((catalogItem.price * quantity).toFixed(2));
          maxItemPrep = Math.max(maxItemPrep, catalogItem.prepTimeMinutes);
          totalQty += quantity;
          validatedLineItems.push({
            menuItemId,
            name: catalogItem.name,
            unitPrice: catalogItem.price,
            quantity,
            lineTotal,
            addedBy:
              typeof item.addedBy === 'string' && stripControlChars(item.addedBy, 40)
                ? stripControlChars(item.addedBy, 40)
                : 'Guest',
            notes: typeof item.notes === 'string' ? stripControlChars(item.notes, 160) : '',
          });
        }
      } else {
        const cfg = loadFirebaseConfig();
        if (!cfg) {
          res.status(503).json({ error: 'Server database configuration unavailable.' });
          return;
        }

        const [restaurantFields, tableFields] = await Promise.all([
          fetchFirestoreDoc(cfg, `restaurants/${restaurantId}`),
          fetchFirestoreDoc(cfg, `restaurants/${restaurantId}/tables/${tableId}`),
        ]);

        if (!restaurantFields || extractFirestoreField(restaurantFields, 'isActive') !== true) {
          res.status(403).json({ error: 'This restaurant is currently not accepting QR orders.' });
          return;
        }

        const storedToken = extractFirestoreField(tableFields || undefined, 'qrToken');
        const tableActive = extractFirestoreField(tableFields || undefined, 'isActive');
        const tableNum = extractFirestoreField(tableFields || undefined, 'tableNumber');

        if (!tableFields || tableActive !== true || storedToken !== tableToken || typeof tableNum !== 'string') {
          res.status(403).json({ error: 'Invalid or expired table QR code. Please rescan at your table.' });
          return;
        }

        verifiedTableNumber = tableNum;
        const restDefaultPrep = extractFirestoreField(restaurantFields, 'defaultPrepMinutes');
        if (typeof restDefaultPrep === 'number' && restDefaultPrep >= 1) {
          defaultPrepMinutes = restDefaultPrep;
        }

        const loyaltyEnabled = extractFirestoreField(restaurantFields, 'loyaltyEnabled') === true;
        const repeatDiscountPct = extractFirestoreField(restaurantFields, 'loyaltyRepeatDiscountPct');
        if (
          wantsRepeatDiscount &&
          loyaltyEnabled &&
          typeof repeatDiscountPct === 'number' &&
          repeatDiscountPct > 0 &&
          repeatDiscountPct <= 50
        ) {
          verifiedDiscountPct = repeatDiscountPct;
        }

        const uniqueItemIds = Array.from(
          new Set(
            body.items
              .map((i) => (typeof i.menuItemId === 'string' ? i.menuItemId.trim() : ''))
              .filter((id) => VALID_ID_RE.test(id))
          )
        );

        const menuRecords = new Map<
          string,
          { name: string; price: number; isAvailable: boolean; prepTimeMinutes: number }
        >();
        await Promise.all(
          uniqueItemIds.map(async (itemId) => {
            const fields = await fetchFirestoreDoc(cfg, `restaurants/${restaurantId}/menuItems/${itemId}`);
            if (fields) {
              const name = extractFirestoreField(fields, 'name');
              const price = extractFirestoreField(fields, 'price');
              const isAvailable = extractFirestoreField(fields, 'isAvailable');
              const prep = extractFirestoreField(fields, 'prepTimeMinutes');
              if (typeof name === 'string' && typeof price === 'number' && typeof isAvailable === 'boolean') {
                menuRecords.set(itemId, {
                  name,
                  price,
                  isAvailable,
                  prepTimeMinutes: typeof prep === 'number' && prep > 0 ? prep : defaultPrepMinutes,
                });
              }
            }
          })
        );

        for (const item of body.items) {
          const menuItemId = typeof item.menuItemId === 'string' ? item.menuItemId.trim() : '';
          const quantity = typeof item.quantity === 'number' ? Math.floor(item.quantity) : 0;
          if (!VALID_ID_RE.test(menuItemId) || quantity < 1 || quantity > 50) {
            res.status(400).json({ error: 'Invalid menu item or quantity in cart.' });
            return;
          }
          const record = menuRecords.get(menuItemId);
          if (!record) {
            res.status(404).json({ error: 'One or more dishes in your cart are no longer on the menu.' });
            return;
          }
          if (!record.isAvailable) {
            res.status(409).json({ error: `"${record.name}" was just marked sold out by the kitchen.` });
            return;
          }
          const lineTotal = Number((record.price * quantity).toFixed(2));
          maxItemPrep = Math.max(maxItemPrep, record.prepTimeMinutes);
          totalQty += quantity;
          validatedLineItems.push({
            menuItemId,
            name: record.name,
            unitPrice: record.price,
            quantity,
            lineTotal,
            addedBy:
              typeof item.addedBy === 'string' && stripControlChars(item.addedBy, 40)
                ? stripControlChars(item.addedBy, 40)
                : 'Guest',
            notes: typeof item.notes === 'string' ? stripControlChars(item.notes, 160) : '',
          });
        }
      }

      const subtotal = Number(
        validatedLineItems.reduce((acc, item) => acc + item.lineTotal, 0).toFixed(2)
      );
      const discountAmount =
        verifiedDiscountPct > 0 ? Math.round((subtotal * verifiedDiscountPct) / 100) : 0;
      const discountedSubtotal = Math.max(0, subtotal - discountAmount);
      const tax = Math.round(discountedSubtotal * 0.05);
      const total = Number((discountedSubtotal + tax).toFixed(2));
      const estimatedPrepMinutes = Math.min(
        90,
        Math.max(defaultPrepMinutes, maxItemPrep) + Math.min(8, Math.max(0, totalQty - 1))
      );
      const orderNumber = `ORD-${Math.floor(1000 + (crypto.randomBytes(2).readUInt16BE(0) % 9000))}`;

      const priceDigest = crypto
        .createHmac('sha256', signingSecret)
        .update(`${restaurantId}:${tableId}:${idempotencyKey}:${total}`)
        .digest('hex');

      processedIdempotencyKeys.set(`${restaurantId}:${idempotencyKey}`, Date.now());

      res.json({
        orderId: idempotencyKey,
        restaurantId,
        orderNumber,
        tableId,
        tableNumber: verifiedTableNumber,
        tableToken,
        customerName,
        items: validatedLineItems,
        subtotal,
        discountAmount,
        tax,
        total,
        estimatedPrepMinutes,
        specialInstructions,
        status: 'new',
        paymentStatus: 'unpaid',
        paymentMethod: 'pay_at_counter',
        priceDigest,
      });
    } catch (error) {
      console.error('Order prepare error:', error);
      res.status(500).json({ error: 'Unable to verify order pricing right now. Please try again.' });
    }
  });

  // =========================================================================
  // PREPAID PACK & PICKUP ORDERS (Mandatory Online Payment Before Kitchen)
  // =========================================================================

  function getStatelessQuoteKey(keySecret: string): string {
    return (
      process.env.ORDER_SIGNING_SECRET?.trim() ||
      (keySecret
        ? crypto.createHash('sha256').update(`ordzo_pickup_${keySecret}`).digest('hex')
        : signingSecret)
    );
  }

  function signPickupQuote(payloadObj: Record<string, unknown>, keySecret: string): string {
    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const sig = crypto
      .createHmac('sha256', getStatelessQuoteKey(keySecret))
      .update(encoded)
      .digest('hex');
    return `${encoded}.${sig}`;
  }

  function verifyPickupQuote<T>(token: string, keySecret: string): T | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !/^[a-f0-9]{64}$/i.test(sig)) return null;
    const expected = crypto
      .createHmac('sha256', getStatelessQuoteKey(keySecret))
      .update(encoded)
      .digest('hex');
    if (!timingSafeHexEqual(expected, sig.toLowerCase())) return null;
    try {
      const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
    } catch {
      return null;
    }
  }

  app.post('/api/orders/pickup/create-payment', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const gate = checkRateLimit(`pickup_create:${clientIp}`, 15, 5 * 60_000);
      if (!gate.allowed) {
        res.status(429).json({
          error: `Too many pickup checkout requests. Please wait ${gate.retryAfterSec}s.`,
        });
        return;
      }

      const body = req.body as {
        restaurantId?: unknown;
        idempotencyKey?: unknown;
        customerName?: unknown;
        customerPhone?: unknown;
        pickupSlotMinutes?: unknown;
        specialInstructions?: unknown;
        applyRepeatDiscount?: unknown;
        items?: Array<{
          menuItemId?: unknown;
          quantity?: unknown;
          addedBy?: unknown;
          notes?: unknown;
        }>;
      };

      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
      const customerName =
        typeof body.customerName === 'string' && stripControlChars(body.customerName, 60)
          ? stripControlChars(body.customerName, 60)
          : 'Pickup Guest';
      const rawPhone = typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\s+/g, '') : '';
      const customerPhone = stripControlChars(rawPhone, 20);
      const slotMinutesRaw = typeof body.pickupSlotMinutes === 'number' ? Math.round(body.pickupSlotMinutes) : 25;
      const pickupSlotMinutes = [15, 25, 40, 60].includes(slotMinutesRaw) ? slotMinutesRaw : 25;
      const specialInstructions =
        typeof body.specialInstructions === 'string'
          ? stripControlChars(body.specialInstructions, 300)
          : '';
      const wantsRepeatDiscount = body.applyRepeatDiscount === true;

      if (!VALID_ID_RE.test(restaurantId) || !VALID_ID_RE.test(idempotencyKey)) {
        res.status(400).json({ error: 'Invalid restaurant or pickup order identifier.' });
        return;
      }
      if (customerPhone.replace(/[^0-9]/g, '').length < 7) {
        res.status(400).json({ error: 'Please enter a valid phone number for pickup updates.' });
        return;
      }
      if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
        res.status(400).json({ error: 'Please add at least one dish to pack for pickup.' });
        return;
      }

      const isDemo = restaurantId === 'demo_sandbox';
      const { keyId, keySecret } = getRazorpayCreds();
      if (!isDemo && (!keyId || !keySecret)) {
        res.status(503).json({
          error:
            'Online payment gateway is not configured yet for live prepaid pickup orders.',
        });
        return;
      }

      let verifiedDiscountPct = 0;
      let defaultPrepMinutes = 15;
      let maxItemPrep = 0;
      let totalQty = 0;
      const validatedLineItems: Array<{
        menuItemId: string;
        name: string;
        unitPrice: number;
        quantity: number;
        lineTotal: number;
        addedBy: string;
        notes: string;
      }> = [];

      if (isDemo) {
        if (wantsRepeatDiscount) verifiedDiscountPct = 10;
        for (const item of body.items) {
          const menuItemId = typeof item.menuItemId === 'string' ? item.menuItemId.trim() : '';
          const quantity = typeof item.quantity === 'number' ? Math.floor(item.quantity) : 0;
          if (!VALID_ID_RE.test(menuItemId) || quantity < 1 || quantity > 50) {
            res.status(400).json({ error: 'Invalid menu item or quantity.' });
            return;
          }
          const catalogItem = DEMO_CANONICAL_MENU[menuItemId];
          if (!catalogItem) {
            res.status(404).json({ error: `Menu item "${menuItemId}" not found.` });
            return;
          }
          if (!catalogItem.isAvailable) {
            res.status(409).json({ error: `"${catalogItem.name}" is currently sold out.` });
            return;
          }
          const lineTotal = Number((catalogItem.price * quantity).toFixed(2));
          maxItemPrep = Math.max(maxItemPrep, catalogItem.prepTimeMinutes);
          totalQty += quantity;
          validatedLineItems.push({
            menuItemId,
            name: catalogItem.name,
            unitPrice: catalogItem.price,
            quantity,
            lineTotal,
            addedBy: customerName.slice(0, 40),
            notes: typeof item.notes === 'string' ? stripControlChars(item.notes, 160) : '',
          });
        }
      } else {
        const cfg = loadFirebaseConfig();
        if (!cfg) {
          res.status(503).json({ error: 'Database configuration unavailable.' });
          return;
        }
        const restaurantFields = await fetchFirestoreDoc(cfg, `restaurants/${restaurantId}`);
        if (!restaurantFields || extractFirestoreField(restaurantFields, 'isActive') !== true) {
          res.status(403).json({ error: 'This restaurant is currently not accepting online pickup orders.' });
          return;
        }
        const restDefaultPrep = extractFirestoreField(restaurantFields, 'defaultPrepMinutes');
        if (typeof restDefaultPrep === 'number' && restDefaultPrep >= 1) {
          defaultPrepMinutes = restDefaultPrep;
        }
        const loyaltyEnabled = extractFirestoreField(restaurantFields, 'loyaltyEnabled') === true;
        const repeatDiscountPct = extractFirestoreField(restaurantFields, 'loyaltyRepeatDiscountPct');
        if (
          wantsRepeatDiscount &&
          loyaltyEnabled &&
          typeof repeatDiscountPct === 'number' &&
          repeatDiscountPct > 0 &&
          repeatDiscountPct <= 50
        ) {
          verifiedDiscountPct = repeatDiscountPct;
        }

        const uniqueItemIds = Array.from(
          new Set(
            body.items
              .map((i) => (typeof i.menuItemId === 'string' ? i.menuItemId.trim() : ''))
              .filter((id) => VALID_ID_RE.test(id))
          )
        );
        const menuRecords = new Map<
          string,
          { name: string; price: number; isAvailable: boolean; prepTimeMinutes: number }
        >();
        await Promise.all(
          uniqueItemIds.map(async (itemId) => {
            const fields = await fetchFirestoreDoc(cfg, `restaurants/${restaurantId}/menuItems/${itemId}`);
            if (fields) {
              const name = extractFirestoreField(fields, 'name');
              const price = extractFirestoreField(fields, 'price');
              const isAvailable = extractFirestoreField(fields, 'isAvailable');
              const prep = extractFirestoreField(fields, 'prepTimeMinutes');
              if (typeof name === 'string' && typeof price === 'number' && typeof isAvailable === 'boolean') {
                menuRecords.set(itemId, {
                  name,
                  price,
                  isAvailable,
                  prepTimeMinutes: typeof prep === 'number' && prep > 0 ? prep : defaultPrepMinutes,
                });
              }
            }
          })
        );

        for (const item of body.items) {
          const menuItemId = typeof item.menuItemId === 'string' ? item.menuItemId.trim() : '';
          const quantity = typeof item.quantity === 'number' ? Math.floor(item.quantity) : 0;
          if (!VALID_ID_RE.test(menuItemId) || quantity < 1 || quantity > 50) {
            res.status(400).json({ error: 'Invalid menu item or quantity.' });
            return;
          }
          const record = menuRecords.get(menuItemId);
          if (!record) {
            res.status(404).json({ error: 'One or more dishes are no longer available.' });
            return;
          }
          if (!record.isAvailable) {
            res.status(409).json({ error: `"${record.name}" was just marked sold out.` });
            return;
          }
          const lineTotal = Number((record.price * quantity).toFixed(2));
          maxItemPrep = Math.max(maxItemPrep, record.prepTimeMinutes);
          totalQty += quantity;
          validatedLineItems.push({
            menuItemId,
            name: record.name,
            unitPrice: record.price,
            quantity,
            lineTotal,
            addedBy: customerName.slice(0, 40),
            notes: typeof item.notes === 'string' ? stripControlChars(item.notes, 160) : '',
          });
        }
      }

      const subtotal = Number(
        validatedLineItems.reduce((acc, item) => acc + item.lineTotal, 0).toFixed(2)
      );
      const discountAmount =
        verifiedDiscountPct > 0 ? Math.round((subtotal * verifiedDiscountPct) / 100) : 0;
      const discountedSubtotal = Math.max(0, subtotal - discountAmount);
      const tax = Math.round(discountedSubtotal * 0.05);
      const total = Number((discountedSubtotal + tax).toFixed(2));
      const amountPaise = Math.round(total * 100);
      if (amountPaise < 100) {
        res.status(400).json({ error: 'Minimum pickup order value is ₹1.' });
        return;
      }

      const estimatedPrepMinutes = Math.min(
        90,
        Math.max(defaultPrepMinutes, maxItemPrep) + Math.min(8, Math.max(0, totalQty - 1))
      );
      const effectiveMins = Math.max(pickupSlotMinutes, estimatedPrepMinutes);
      const readyDate = new Date(Date.now() + effectiveMins * 60_000);
      const readyTimeText = readyDate.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      });
      const pickupSlotLabel = `In ${pickupSlotMinutes} mins (~${readyTimeText})`;
      const pickupReadyAtIso = readyDate.toISOString();
      const orderNumber = `PKP-${Math.floor(1000 + (crypto.randomBytes(2).readUInt16BE(0) % 9000))}`;

      const quotePayload = {
        orderId: idempotencyKey,
        restaurantId,
        orderNumber,
        customerName,
        customerPhone,
        pickupSlotLabel,
        pickupReadyAtIso,
        items: validatedLineItems,
        subtotal,
        discountAmount,
        tax,
        total,
        amountPaise,
        estimatedPrepMinutes,
        specialInstructions,
        exp: Date.now() + 45 * 60_000,
      };
      const quoteToken = signPickupQuote(quotePayload, isDemo ? '' : keySecret);

      if (isDemo) {
        res.json({
          demoMode: true,
          orderId: `rzp_demo_${Date.now().toString(36)}`,
          amountPaise,
          amountInr: total,
          currency: 'INR',
          keyId: '',
          quoteToken,
          pickupSlotLabel,
          pickupReadyAtIso,
        });
        return;
      }

      const receipt = `pkp_${restaurantId.slice(0, 14)}_${Date.now().toString(36)}`.slice(0, 40);
      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${basicAuth}`,
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            restaurantId,
            orderType: 'pickup',
            idempotencyKey,
            pickupSlotMinutes: String(pickupSlotMinutes),
          },
        }),
      });

      const rzpOrder = (await rzpRes.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!rzpRes.ok || !rzpOrder.id) {
        res.status(502).json({
          error: rzpOrder.error?.description || 'Unable to start Razorpay pickup payment.',
        });
        return;
      }

      res.json({
        demoMode: false,
        orderId: rzpOrder.id,
        amountPaise: rzpOrder.amount || amountPaise,
        amountInr: total,
        currency: rzpOrder.currency || 'INR',
        keyId,
        quoteToken,
        pickupSlotLabel,
        pickupReadyAtIso,
      });
    } catch {
      res.status(500).json({ error: 'Unable to prepare online pickup payment right now.' });
    }
  });

  app.post('/api/orders/pickup/verify-payment', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const gate = checkRateLimit(`pickup_verify:${clientIp}`, 20, 5 * 60_000);
      if (!gate.allowed) {
        res.status(429).json({ error: 'Too many verification attempts. Please wait a moment.' });
        return;
      }

      const body = req.body as {
        restaurantId?: unknown;
        quoteToken?: unknown;
        isDemoMode?: unknown;
        razorpay_order_id?: unknown;
        razorpay_payment_id?: unknown;
        razorpay_signature?: unknown;
      };

      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const quoteToken = typeof body.quoteToken === 'string' ? body.quoteToken.trim() : '';
      const rzpOrderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
      const rzpPaymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
      const rzpSignature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

      const isDemo = restaurantId === 'demo_sandbox' && body.isDemoMode === true;
      const { keyId, keySecret } = getRazorpayCreds();
      if (!isDemo && (!keyId || !keySecret)) {
        res.status(503).json({ error: 'Razorpay credentials not configured.' });
        return;
      }

      const quote = verifyPickupQuote<{
        orderId: string;
        restaurantId: string;
        orderNumber: string;
        customerName: string;
        customerPhone: string;
        pickupSlotLabel: string;
        pickupReadyAtIso: string;
        items: Array<{
          menuItemId: string;
          name: string;
          unitPrice: number;
          quantity: number;
          lineTotal: number;
          addedBy: string;
          notes: string;
        }>;
        subtotal: number;
        discountAmount: number;
        tax: number;
        total: number;
        amountPaise: number;
        estimatedPrepMinutes: number;
        specialInstructions: string;
        exp: number;
      }>(quoteToken, isDemo ? '' : keySecret);

      if (!quote || quote.restaurantId !== restaurantId || Date.now() > quote.exp) {
        res.status(403).json({ error: 'Pickup quote expired or tampered. Please review your cart again.' });
        return;
      }

      if (!isDemo) {
        if (
          !VALID_ID_RE.test(rzpOrderId) ||
          !VALID_ID_RE.test(rzpPaymentId) ||
          !/^[a-f0-9]{64}$/i.test(rzpSignature)
        ) {
          res.status(400).json({ error: 'Invalid payment confirmation payload.' });
          return;
        }

        const expectedSig = crypto
          .createHmac('sha256', keySecret)
          .update(`${rzpOrderId}|${rzpPaymentId}`)
          .digest('hex');

        if (!timingSafeHexEqual(expectedSig, rzpSignature.toLowerCase())) {
          res.status(403).json({ error: 'Payment signature verification failed.' });
          return;
        }

        const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const [orderRes, paymentRes] = await Promise.all([
          fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(rzpOrderId)}`, {
            headers: { Authorization: `Basic ${basicAuth}` },
          }),
          fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(rzpPaymentId)}`, {
            headers: { Authorization: `Basic ${basicAuth}` },
          }),
        ]);

        if (!orderRes.ok || !paymentRes.ok) {
          res.status(502).json({ error: 'Unable to verify payment status with Razorpay.' });
          return;
        }

        const rzpOrder = (await orderRes.json()) as {
          amount?: number;
          notes?: Record<string, string>;
        };
        const rzpPayment = (await paymentRes.json()) as {
          order_id?: string;
          amount?: number;
          currency?: string;
          status?: string;
        };

        if (
          rzpOrder.notes?.restaurantId !== restaurantId ||
          rzpOrder.notes?.orderType !== 'pickup' ||
          rzpOrder.amount !== quote.amountPaise ||
          rzpPayment.order_id !== rzpOrderId ||
          rzpPayment.currency !== 'INR' ||
          rzpPayment.amount !== quote.amountPaise ||
          (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized')
        ) {
          res.status(403).json({ error: 'Razorpay payment did not match this pickup order.' });
          return;
        }
      }

      const priceDigest = crypto
        .createHmac('sha256', signingSecret)
        .update(`${restaurantId}:pickup:${quote.orderId}:${quote.total}:${rzpPaymentId}`)
        .digest('hex');

      const validatedOrder = {
        orderId: quote.orderId,
        restaurantId: quote.restaurantId,
        orderNumber: quote.orderNumber,
        orderType: 'pickup' as const,
        tableId: 'pickup',
        tableNumber: 'Pickup',
        tableToken: 'pickup_prepaid',
        customerName: quote.customerName,
        customerPhone: quote.customerPhone,
        pickupSlotLabel: quote.pickupSlotLabel,
        pickupReadyAtIso: quote.pickupReadyAtIso,
        items: quote.items,
        subtotal: quote.subtotal,
        discountAmount: quote.discountAmount,
        tax: quote.tax,
        total: quote.total,
        estimatedPrepMinutes: quote.estimatedPrepMinutes,
        specialInstructions: quote.specialInstructions,
        status: 'new' as const,
        paymentStatus: 'paid_verified' as const,
        paymentMethod: 'razorpay_online' as const,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        priceDigest,
      };

      let createdDirectly = false;
      if (!isDemo) {
        const cfg = loadFirebaseConfig();
        if (cfg) {
          const adminWrite = await adminCreatePickupOrderInFirestore({
            cfg,
            order: validatedOrder,
          });
          createdDirectly = adminWrite.createdDirectly;
        }
      }

      res.json({
        verified: true,
        createdDirectly,
        validatedOrder,
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify pickup payment right now.' });
    }
  });

  app.post('/api/contact', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const contactGate = checkRateLimit(`contact:${clientIp}`, 10, 60_000);
    if (!contactGate.allowed) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    const body = req.body as {
      name?: unknown;
      restaurantName?: unknown;
      phone?: unknown;
    };
    const name = typeof body.name === 'string' ? stripControlChars(body.name, 80) : '';
    const restaurantName =
      typeof body.restaurantName === 'string' ? stripControlChars(body.restaurantName, 100) : '';
    const phone = typeof body.phone === 'string' ? stripControlChars(body.phone, 24) : '';

    if (name.length < 2 || restaurantName.length < 2 || phone.length < 7) {
      res.status(400).json({ error: 'Please provide your name, restaurant name, and a valid phone number.' });
      return;
    }

    res.json({
      ok: true,
      message: `Thank you, ${name}. Our onboarding specialist will contact ${restaurantName} shortly on ${phone}.`,
    });
  });

  app.post('/api/reviews/validate', async (req, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const body = req.body as {
        restaurantId?: unknown;
        reviewerUid?: unknown;
        reviewerToken?: unknown;
        orderNumber?: unknown;
        rating?: unknown;
        comment?: unknown;
      };

      const restaurantId = typeof body.restaurantId === 'string' ? body.restaurantId.trim() : '';
      const reviewerUid = typeof body.reviewerUid === 'string' ? body.reviewerUid.trim() : '';
      const reviewerToken = typeof body.reviewerToken === 'string' ? body.reviewerToken.trim() : '';
      const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase() : '';
      const rating = typeof body.rating === 'number' ? Math.round(body.rating) : 0;
      const comment = typeof body.comment === 'string' ? stripControlChars(body.comment, 600) : '';

      if (!VALID_ID_RE.test(restaurantId) || rating < 1 || rating > 5 || comment.length < 3) {
        res.status(400).json({ error: 'Please select a star rating (1–5) and write at least a short comment.' });
        return;
      }

      const ipGate = checkRateLimit(`review:${clientIp}:${restaurantId}`, 2, 60 * 60_000);
      if (!ipGate.allowed) {
        res.status(429).json({
          error: 'You have already submitted feedback for this restaurant recently.',
          retryAfterSec: ipGate.retryAfterSec,
        });
        return;
      }

      const dupKey = `${restaurantId}:${reviewerUid || reviewerToken || clientIp}`;
      const lastTs = recentReviewTokens.get(dupKey);
      if (lastTs && Date.now() - lastTs < 12 * 60 * 60_000) {
        res.status(409).json({ error: 'A review from your device was already recorded for this outlet today.' });
        return;
      }

      let isVerifiedVisit = false;
      const cfg = loadFirebaseConfig();

      if (restaurantId.startsWith('demo_')) {
        const demoOrders = ['ORD-1039', 'ORD-1040', 'ORD-1041', 'ORD-1042'];
        if (orderNumber && demoOrders.includes(orderNumber)) {
          isVerifiedVisit = true;
        }
      } else if (cfg) {
        const profileFields = await fetchFirestoreDoc(cfg, `publicProfiles/${restaurantId}`);
        if (profileFields) {
          const ownerId = extractFirestoreField(profileFields, 'ownerId');
          if (reviewerUid && ownerId === reviewerUid) {
            res.status(403).json({ error: 'Restaurant owners cannot write customer reviews on their own listing.' });
            return;
          }
        }

        if (orderNumber && orderNumber.length >= 4 && orderNumber.length <= 24) {
          try {
            const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/restaurants/${encodeURIComponent(restaurantId)}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;
            const qRes = await fetch(runQueryUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                structuredQuery: {
                  from: [{ collectionId: 'orders' }],
                  where: {
                    fieldFilter: {
                      field: { fieldPath: 'orderNumber' },
                      op: 'EQUAL',
                      value: { stringValue: orderNumber },
                    },
                  },
                  limit: 1,
                },
              }),
            });
            if (qRes.ok) {
              const rows = (await qRes.json()) as Array<{ document?: { name?: string } }>;
              if (rows.some((r) => Boolean(r.document?.name))) {
                isVerifiedVisit = true;
              }
            }
          } catch {
            isVerifiedVisit = false;
          }
        }
      }

      recentReviewTokens.set(dupKey, Date.now());
      res.json({ ok: true, isVerifiedVisit });
    } catch {
      res.status(500).json({ error: 'Unable to validate review submission right now.' });
    }
  });

  app.get('/api/location/reverse', async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        res.status(400).json({ ok: false, error: 'Invalid coordinates' });
        return;
      }

      const clientIp = req.ip || 'unknown';
      const gate = checkRateLimit(`geo:${clientIp}`, 30, 60_000);
      if (!gate.allowed) {
        res.status(429).json({ ok: false, error: 'Too many location requests' });
        return;
      }

      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          lat.toFixed(5)
        )}&lon=${encodeURIComponent(lng.toFixed(5))}`,
        {
          headers: {
            'User-Agent': 'OrdzoApp/1.0 (+https://ordzo.in)',
            Accept: 'application/json',
          },
        }
      );

      if (!nomRes.ok) {
        res.json({ ok: false });
        return;
      }

      const data = (await nomRes.json()) as {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          municipality?: string;
          state_district?: string;
          suburb?: string;
          neighbourhood?: string;
          state?: string;
        };
      };
      const addr = data.address || {};
      const city = stripControlChars(
        addr.city || addr.town || addr.village || addr.municipality || addr.state_district || '',
        80
      );
      const locality = stripControlChars(addr.suburb || addr.neighbourhood || '', 80);

      res.json({ ok: true, city, locality });
    } catch {
      res.json({ ok: false });
    }
  });

  app.get('/api/location/approx', async (req, res) => {
    try {
      const headerCity = stripControlChars(
        decodeURIComponent(String(req.get('x-vercel-ip-city') || '')),
        80
      );
      const headerLat = Number(req.get('x-vercel-ip-latitude'));
      const headerLng = Number(req.get('x-vercel-ip-longitude'));

      if (headerCity && Number.isFinite(headerLat) && Number.isFinite(headerLng)) {
        res.json({ ok: true, city: headerCity, lat: headerLat, lng: headerLng });
        return;
      }

      const rawFwd = String(req.get('x-forwarded-for') || req.ip || '')
        .split(',')[0]
        .trim();
      const ipv4Match = /^(\d{1,3}\.){3}\d{1,3}$/.test(rawFwd);
      const isPrivateIp =
        !ipv4Match ||
        rawFwd.startsWith('127.') ||
        rawFwd.startsWith('10.') ||
        rawFwd.startsWith('192.168.') ||
        rawFwd.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(rawFwd);

      if (isPrivateIp) {
        res.json({ ok: false });
        return;
      }

      const ipRes = await fetch(`https://ipwho.is/${encodeURIComponent(rawFwd)}`);
      if (!ipRes.ok) {
        res.json({ ok: false });
        return;
      }
      const geo = (await ipRes.json()) as {
        success?: boolean;
        city?: string;
        latitude?: number;
        longitude?: number;
      };
      if (
        geo.success &&
        typeof geo.latitude === 'number' &&
        typeof geo.longitude === 'number' &&
        Number.isFinite(geo.latitude) &&
        Number.isFinite(geo.longitude)
      ) {
        res.json({
          ok: true,
          city: stripControlChars(geo.city || '', 80),
          lat: geo.latitude,
          lng: geo.longitude,
        });
        return;
      }
      res.json({ ok: false });
    } catch {
      res.json({ ok: false });
    }
  });

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolveSafeBaseUrl(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /explore',
        'Allow: /restaurant/',
        'Disallow: /api/',
        'Disallow: /dashboard',
        'Disallow: /super-admin',
        'Disallow: /onboarding',
        'Disallow: /menu/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = resolveSafeBaseUrl(req);
    const dynamicSlugs = new Set<string>();

    const cfg = loadFirebaseConfig();
    if (cfg) {
      try {
        const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;
        const qRes = await fetch(queryUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'publicProfiles' }],
              where: {
                compositeFilter: {
                  op: 'AND',
                  filters: [
                    {
                      fieldFilter: {
                        field: { fieldPath: 'published' },
                        op: 'EQUAL',
                        value: { booleanValue: true },
                      },
                    },
                    {
                      fieldFilter: {
                        field: { fieldPath: 'moderationStatus' },
                        op: 'EQUAL',
                        value: { stringValue: 'approved' },
                      },
                    },
                  ],
                },
              },
              limit: 200,
            },
          }),
        });
        if (qRes.ok) {
          const rows = (await qRes.json()) as Array<{
            document?: { fields?: Record<string, FirestoreValue> };
          }>;
          for (const r of rows) {
            const slug = extractFirestoreField(r.document?.fields, 'slug');
            if (typeof slug === 'string' && /^[a-z0-9-]+$/i.test(slug)) {
              dynamicSlugs.add(slug);
            }
          }
        }
      } catch {
        // Keep core URLs if Firestore unavailable
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'weekly' },
      { loc: `${baseUrl}/explore`, priority: '0.9', changefreq: 'daily' },
      ...Array.from(dynamicSlugs).map((slug) => ({
        loc: `${baseUrl}/restaurant/${encodeURIComponent(slug)}`,
        priority: '0.8',
        changefreq: 'daily',
      })),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(
        (u) =>
          `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(today)}</lastmod>\n    <changefreq>${escapeXml(u.changefreq)}</changefreq>\n    <priority>${escapeXml(u.priority)}</priority>\n  </url>`
      )
      .join('\n')}\n</urlset>`;

    res.type('application/xml').send(xml);
  });

  // Standalone per-restaurant & directory SSR SEO injection for production/Vercel
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    const serveSeoHtml = async (req: Request, res: express.Response, next: express.NextFunction) => {
      const candidates = [
        path.resolve(process.cwd(), 'dist', 'index.html'),
        path.resolve(process.cwd(), 'index.html'),
      ];
      const htmlPath = candidates.find((p) => fs.existsSync(p));
      if (!htmlPath) {
        next();
        return;
      }
      try {
        const raw = fs.readFileSync(htmlPath, 'utf-8');
        const injected = await injectSeoMetaIntoHtml(raw, req.path, resolveSafeBaseUrl(req));
        res.status(200).set({ 'Content-Type': 'text/html' }).send(injected);
      } catch {
        next();
      }
    };

    app.get('/restaurant/:slug', serveSeoHtml);
    app.get('/explore', serveSeoHtml);
  }

  return app;
}

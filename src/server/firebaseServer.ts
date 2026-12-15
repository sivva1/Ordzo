import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

export type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function loadFirebaseConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '../../firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf-8');
        const parsed = JSON.parse(raw) as FirebaseAppletConfig;
        if (parsed.projectId && parsed.apiKey && parsed.firestoreDatabaseId) {
          return parsed;
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

export function extractFirestoreField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string
): string | number | boolean | null {
  if (!fields || !fields[key]) return null;
  const val = fields[key];
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  return null;
}

export async function fetchFirestoreDoc(
  cfg: FirebaseAppletConfig,
  docPath: string,
  bearerToken?: string
): Promise<Record<string, FirestoreValue> | null> {
  const safeSegments = docPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${safeSegments}?key=${encodeURIComponent(cfg.apiKey)}`;
  const headers: Record<string, string> = {};
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const res = await fetch(url, { headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status})`);
  }
  const data = (await res.json()) as { fields?: Record<string, FirestoreValue> };
  return data.fields || null;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(
  cfg: FirebaseAppletConfig,
  idToken: string
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || idToken.length < 32 || idToken.length > 4096) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedServiceToken: { token: string; expiresAtMs: number } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getServiceAccountAccessToken(): Promise<string | null> {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawJson) return null;

  if (cachedServiceToken && Date.now() < cachedServiceToken.expiresAtMs - 60_000) {
    return cachedServiceToken.token;
  }

  let creds: ServiceAccountCreds;
  try {
    creds = JSON.parse(rawJson) as ServiceAccountCreds;
  } catch {
    return null;
  }
  if (!creds.client_email || !creds.private_key) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!tokenRes.ok) return null;

  const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) return null;

  cachedServiceToken = {
    token: tokenData.access_token,
    expiresAtMs: Date.now() + (tokenData.expires_in || 3600) * 1000,
  };
  return cachedServiceToken.token;
}

export async function adminActivateSubscriptionInFirestore(params: {
  cfg: FirebaseAppletConfig;
  restaurantId: string;
  amountInr: number;
  planLabel: string;
  durationDays: number;
  razorpayOrderId: string;
  razorpayPaymentId: string;
}): Promise<{ activatedDirectly: boolean; expiresAtIso: string }> {
  const accessToken = await getServiceAccountAccessToken();
  const baseFallbackExpiry = new Date(
    Date.now() + params.durationDays * 24 * 60 * 60 * 1000
  ).toISOString();

  if (!accessToken) {
    return { activatedDirectly: false, expiresAtIso: baseFallbackExpiry };
  }

  try {
    const settingsPath = `restaurants/${params.restaurantId}/private/settings`;
    const existingFields = await fetchFirestoreDoc(params.cfg, settingsPath, accessToken);
    if (!existingFields) {
      return { activatedDirectly: false, expiresAtIso: baseFallbackExpiry };
    }

    const currentExpiryRaw = extractFirestoreField(existingFields, 'subscriptionExpiryIso');
    const currentExpiryMs =
      typeof currentExpiryRaw === 'string' ? new Date(currentExpiryRaw).getTime() : 0;
    const baseMs = Number.isFinite(currentExpiryMs) && currentExpiryMs > Date.now() ? currentExpiryMs : Date.now();
    const nextExpiryIso = new Date(
      baseMs + params.durationDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const existingHistoryRaw = existingFields.paymentHistory;
    const existingList =
      existingHistoryRaw && 'arrayValue' in existingHistoryRaw
        ? existingHistoryRaw.arrayValue.values || []
        : [];

    const paymentRef = `RZP:${params.razorpayPaymentId}`;
    const alreadyRecorded = existingList.some((entry) => {
      if (!('mapValue' in entry) || !entry.mapValue.fields) return false;
      const refVal = extractFirestoreField(entry.mapValue.fields, 'reference');
      return typeof refVal === 'string' && refVal.includes(params.razorpayPaymentId);
    });

    if (alreadyRecorded) {
      return {
        activatedDirectly: true,
        expiresAtIso:
          typeof currentExpiryRaw === 'string' && currentExpiryRaw ? currentExpiryRaw : nextExpiryIso,
      };
    }

    const newEntryValue: FirestoreValue = {
      mapValue: {
        fields: {
          id: { stringValue: `pay_${Date.now().toString(36)}` },
          amountInr: { integerValue: String(Math.round(params.amountInr)) },
          planLabel: { stringValue: params.planLabel.slice(0, 60) },
          reference: { stringValue: `${paymentRef} | ${params.razorpayOrderId}`.slice(0, 80) },
          status: { stringValue: 'paid' },
          paidAtIso: { stringValue: new Date().toISOString() },
        },
      },
    };

    const nextHistoryValues = [newEntryValue, ...existingList].slice(0, 50);
    const nowIso = new Date().toISOString();
    const docPrefix = `projects/${params.cfg.projectId}/databases/${params.cfg.firestoreDatabaseId}/documents`;

    const commitUrl = `https://firestore.googleapis.com/v1/${docPrefix}:commit`;
    const commitRes = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${docPrefix}/restaurants/${params.restaurantId}`,
              fields: {
                isActive: { booleanValue: true },
                planStatus: { stringValue: 'active' },
                updatedAt: { timestampValue: nowIso },
              },
            },
            updateMask: { fieldPaths: ['isActive', 'planStatus', 'updatedAt'] },
          },
          {
            update: {
              name: `${docPrefix}/restaurants/${params.restaurantId}/private/settings`,
              fields: {
                planStatus: { stringValue: 'active' },
                subscriptionExpiryIso: { stringValue: nextExpiryIso },
                paymentHistory: { arrayValue: { values: nextHistoryValues } },
                updatedAt: { timestampValue: nowIso },
              },
            },
            updateMask: {
              fieldPaths: ['planStatus', 'subscriptionExpiryIso', 'paymentHistory', 'updatedAt'],
            },
          },
        ],
      }),
    });

    if (!commitRes.ok) {
      return { activatedDirectly: false, expiresAtIso: baseFallbackExpiry };
    }

    return { activatedDirectly: true, expiresAtIso: nextExpiryIso };
  } catch {
    return { activatedDirectly: false, expiresAtIso: baseFallbackExpiry };
  }
}

export async function adminCreatePickupOrderInFirestore(params: {
  cfg: FirebaseAppletConfig;
  order: {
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
    estimatedPrepMinutes: number;
    specialInstructions: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    priceDigest: string;
  };
}): Promise<{ createdDirectly: boolean }> {
  const accessToken = await getServiceAccountAccessToken();
  if (!accessToken) {
    return { createdDirectly: false };
  }

  try {
    const o = params.order;
    const nowIso = new Date().toISOString();
    const docPrefix = `projects/${params.cfg.projectId}/databases/${params.cfg.firestoreDatabaseId}/documents`;
    const commitUrl = `https://firestore.googleapis.com/v1/${docPrefix}:commit`;

    const itemValues: FirestoreValue[] = o.items.map((it) => ({
      mapValue: {
        fields: {
          menuItemId: { stringValue: it.menuItemId },
          name: { stringValue: it.name },
          unitPrice: { doubleValue: it.unitPrice },
          quantity: { integerValue: String(Math.round(it.quantity)) },
          lineTotal: { doubleValue: it.lineTotal },
          addedBy: { stringValue: it.addedBy || 'Pickup Guest' },
          notes: { stringValue: it.notes || '' },
        },
      },
    }));

    const commitRes = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${docPrefix}/restaurants/${o.restaurantId}/orders/${o.orderId}`,
              fields: {
                restaurantId: { stringValue: o.restaurantId },
                orderNumber: { stringValue: o.orderNumber },
                orderType: { stringValue: 'pickup' },
                tableId: { stringValue: 'pickup' },
                tableNumber: { stringValue: 'Pickup' },
                tableToken: { stringValue: 'pickup_prepaid' },
                customerName: { stringValue: o.customerName },
                customerPhone: { stringValue: o.customerPhone },
                pickupSlotLabel: { stringValue: o.pickupSlotLabel },
                pickupReadyAtIso: { stringValue: o.pickupReadyAtIso },
                items: { arrayValue: { values: itemValues } },
                subtotal: { doubleValue: o.subtotal },
                discountAmount: { doubleValue: o.discountAmount },
                tax: { doubleValue: o.tax },
                total: { doubleValue: o.total },
                estimatedPrepMinutes: { integerValue: String(Math.round(o.estimatedPrepMinutes)) },
                specialInstructions: { stringValue: o.specialInstructions },
                status: { stringValue: 'new' },
                paymentStatus: { stringValue: 'paid_verified' },
                paymentMethod: { stringValue: 'razorpay_online' },
                razorpayOrderId: { stringValue: o.razorpayOrderId },
                razorpayPaymentId: { stringValue: o.razorpayPaymentId },
                priceDigest: { stringValue: o.priceDigest },
                createdAt: { timestampValue: nowIso },
                updatedAt: { timestampValue: nowIso },
              },
            },
          },
        ],
      }),
    });

    return { createdDirectly: commitRes.ok };
  } catch {
    return { createdDirectly: false };
  }
}

export interface SeoPublicProfileSummary {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  city: string;
  locality: string;
  address: string;
  contactPhone: string;
  coverImageUrl: string;
  categoryTag: string;
  priceRange: string;
  ratingAvg: number;
  reviewCount: number;
  cuisines: string[];
  latitude: number | null;
  longitude: number | null;
}

export async function queryApprovedPublicProfileBySlug(
  cfg: FirebaseAppletConfig,
  slug: string
): Promise<SeoPublicProfileSummary | null> {
  if (!slug || !/^[a-z0-9-]{2,100}$/i.test(slug)) return null;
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
                    field: { fieldPath: 'slug' },
                    op: 'EQUAL',
                    value: { stringValue: slug.toLowerCase() },
                  },
                },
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
          limit: 1,
        },
      }),
    });
    if (!qRes.ok) return null;
    const rows = (await qRes.json()) as Array<{
      document?: { fields?: Record<string, FirestoreValue> };
    }>;
    const fields = rows.find((r) => r.document?.fields)?.document?.fields;
    if (!fields) return null;

    const cuisinesRaw = fields.cuisines;
    const cuisines =
      cuisinesRaw && 'arrayValue' in cuisinesRaw && cuisinesRaw.arrayValue.values
        ? cuisinesRaw.arrayValue.values
            .map((v) => ('stringValue' in v ? v.stringValue : ''))
            .filter(Boolean)
        : [];

    const latRaw = extractFirestoreField(fields, 'latitude');
    const lngRaw = extractFirestoreField(fields, 'longitude');

    return {
      slug: String(extractFirestoreField(fields, 'slug') || slug),
      name: String(extractFirestoreField(fields, 'name') || ''),
      tagline: String(extractFirestoreField(fields, 'tagline') || ''),
      description: String(extractFirestoreField(fields, 'description') || ''),
      city: String(extractFirestoreField(fields, 'city') || ''),
      locality: String(extractFirestoreField(fields, 'locality') || ''),
      address: String(extractFirestoreField(fields, 'address') || ''),
      contactPhone: String(extractFirestoreField(fields, 'contactPhone') || ''),
      coverImageUrl: String(extractFirestoreField(fields, 'coverImageUrl') || ''),
      categoryTag: String(extractFirestoreField(fields, 'categoryTag') || 'Restaurant'),
      priceRange: String(extractFirestoreField(fields, 'priceRange') || '₹₹'),
      ratingAvg: Number(extractFirestoreField(fields, 'ratingAvg') || 0),
      reviewCount: Number(extractFirestoreField(fields, 'reviewCount') || 0),
      cuisines,
      latitude: typeof latRaw === 'number' && Number.isFinite(latRaw) ? latRaw : null,
      longitude: typeof lngRaw === 'number' && Number.isFinite(lngRaw) ? lngRaw : null,
    };
  } catch {
    return null;
  }
}


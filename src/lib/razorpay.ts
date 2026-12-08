import { auth } from './firebase';

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpayCheckoutResponse) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export async function fetchRazorpayStatus(): Promise<{ configured: boolean; keyId: string }> {
  try {
    const res = await fetch('/api/razorpay/status');
    if (!res.ok) return { configured: false, keyId: '' };
    return (await res.json()) as { configured: boolean; keyId: string };
  } catch {
    return { configured: false, keyId: '' };
  }
}

export async function startRazorpaySubscriptionCheckout(params: {
  restaurantId: string;
  restaurantName: string;
  planType: 'monthly' | 'yearly';
  ownerPhone?: string;
}): Promise<{
  verified: boolean;
  activatedDirectly: boolean;
  expiresAtIso: string;
  amountInr: number;
  planLabel: string;
  paymentId: string;
  orderId: string;
  serverProof: string;
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first to pay via Razorpay.');
  }
  const idToken = await user.getIdToken();

  const createRes = await fetch('/api/razorpay/create-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      restaurantId: params.restaurantId,
      planType: params.planType,
    }),
  });

  const orderData = (await createRes.json()) as {
    orderId?: string;
    amountPaise?: number;
    amountInr?: number;
    currency?: string;
    keyId?: string;
    planLabel?: string;
    restaurantName?: string;
    ownerEmail?: string;
    error?: string;
  };

  if (!createRes.ok || !orderData.orderId || !orderData.keyId) {
    throw new Error(orderData.error || 'Could not initiate Razorpay checkout.');
  }

  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Unable to load Razorpay Checkout script. Check your network connection.');
  }

  const paymentResponse = await new Promise<RazorpayCheckoutResponse>((resolve, reject) => {
    const RazorpayCtor = window.Razorpay!;
    const rzp = new RazorpayCtor({
      key: orderData.keyId!,
      amount: orderData.amountPaise || (orderData.amountInr || 30) * 100,
      currency: orderData.currency || 'INR',
      name: 'Ordzo',
      description: `${orderData.planLabel || 'Ordzo Subscription'} · ${params.restaurantName}`,
      order_id: orderData.orderId!,
      prefill: {
        name: user.displayName || params.restaurantName,
        email: orderData.ownerEmail || user.email || '',
        contact: params.ownerPhone || '',
      },
      notes: {
        restaurantId: params.restaurantId,
        planType: params.planType,
      },
      theme: {
        color: '#FACC15',
      },
      handler: (resp) => resolve(resp),
      modal: {
        ondismiss: () => reject(new Error('Checkout cancelled before payment completion.')),
      },
    });
    rzp.on('payment.failed', (evt) => {
      reject(new Error(evt.error?.description || 'Razorpay payment failed.'));
    });
    rzp.open();
  });

  const freshToken = await user.getIdToken();
  const verifyRes = await fetch('/api/razorpay/verify-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${freshToken}`,
    },
    body: JSON.stringify({
      restaurantId: params.restaurantId,
      planType: params.planType,
      razorpay_order_id: paymentResponse.razorpay_order_id,
      razorpay_payment_id: paymentResponse.razorpay_payment_id,
      razorpay_signature: paymentResponse.razorpay_signature,
    }),
  });

  const verifyData = (await verifyRes.json()) as {
    verified?: boolean;
    activatedDirectly?: boolean;
    expiresAtIso?: string;
    amountInr?: number;
    planLabel?: string;
    paymentId?: string;
    orderId?: string;
    serverProof?: string;
    error?: string;
  };

  if (!verifyRes.ok || !verifyData.verified) {
    throw new Error(verifyData.error || 'Payment verification failed on server.');
  }

  return {
    verified: true,
    activatedDirectly: Boolean(verifyData.activatedDirectly),
    expiresAtIso: verifyData.expiresAtIso || '',
    amountInr: verifyData.amountInr || orderData.amountInr || 30,
    planLabel: verifyData.planLabel || orderData.planLabel || 'Monthly Plan',
    paymentId: verifyData.paymentId || paymentResponse.razorpay_payment_id,
    orderId: verifyData.orderId || paymentResponse.razorpay_order_id,
    serverProof: verifyData.serverProof || '',
  };
}

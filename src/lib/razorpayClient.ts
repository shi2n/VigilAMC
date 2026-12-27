'use client';

const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailedEvent {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, callback: (response: RazorpayFailedEvent) => void) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

/**
 * Loads Razorpay Standard Checkout script once and caches the promise.
 */
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      razorpayScriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

export interface StartRazorpayCheckoutParams {
  planId: string;
  billingCycle: 'monthly' | 'yearly';
  couponCode?: string;
  expectedAmount?: number;
  description: string;
  prefillEmail?: string;
  prefillName?: string;
  accessToken?: string;
  onOpen?: () => void;
  onSuccess: (result: {
    verified: boolean;
    order_id: string;
    payment_id: string;
    subscription?: any;
  }) => void;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

/**
 * Orchestrates Razorpay Standard Web Checkout:
 * 1. Loads checkout.js
 * 2. Calls POST /api/create-order
 * 3. Opens Razorpay checkout modal
 * 4. Sends payment response to POST /api/verify-payment
 */
export async function startRazorpayCheckout(
  params: StartRazorpayCheckoutParams
): Promise<void> {
  const scriptLoaded = await loadRazorpayScript();
  if (!scriptLoaded || !window.Razorpay) {
    params.onError(
      'Unable to load Razorpay Checkout. Check your internet connection and try again.'
    );
    return;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.accessToken) {
    headers.Authorization = `Bearer ${params.accessToken}`;
  }

  // Step 1: Create order on backend
  let orderData: {
    order_id?: string;
    amount?: number;
    currency?: string;
    key_id?: string;
    error?: string;
  };

  try {
    const orderRes = await fetch('/api/create-order', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        planId: params.planId,
        billingCycle: params.billingCycle,
        couponCode: params.couponCode || undefined,
      }),
    });
    orderData = await orderRes.json();
    if (!orderRes.ok || !orderData.order_id) {
      params.onError(
        orderData.error || 'Could not initiate payment order. Please try again.'
      );
      return;
    }
  } catch {
    params.onError(
      'Network error while creating payment order. Please check your connection and retry.'
    );
    return;
  }

  if (params.expectedAmount !== undefined &&
      (Number(orderData.amount) !== Math.round(params.expectedAmount * 100) || orderData.currency !== 'INR')) {
    params.onError('The amount changed. Reopen checkout to review the current price.');
    return;
  }

  const keyId =
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || orderData.key_id || '';
  if (!keyId) {
    params.onError(
      'Razorpay public key is missing. Contact support to complete checkout.'
    );
    return;
  }

  // Step 2: Open Razorpay Standard Checkout modal
  let settled = false;
  const rzp = new window.Razorpay({
    key: keyId,
    amount: orderData.amount,
    currency: orderData.currency || 'INR',
    name: 'VigilAMC',
    description: params.description,
    order_id: orderData.order_id,
    prefill: {
      email: params.prefillEmail || undefined,
      name: params.prefillName || undefined,
    },
    theme: {
      color: '#EA580C',
    },
    modal: {
      ondismiss: () => {
        if (!settled) {
          settled = true;
          params.onDismiss?.();
        }
      },
    },
    handler: async (response: RazorpaySuccessPayload) => {
      if (settled) return;
      settled = true;

      // Step 3: Verify HMAC-SHA256 signature on backend
      try {
        const verifyRes = await fetch('/api/verify-payment', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData.verified) {
          params.onError(
            verifyData.error ||
              'Payment signature verification failed. Your account was not charged or updated.'
          );
          return;
        }

        params.onSuccess({
          verified: true,
          order_id: verifyData.order_id || response.razorpay_order_id,
          payment_id: verifyData.payment_id || response.razorpay_payment_id,
          subscription: verifyData.subscription,
        });
      } catch {
        params.onError(
          `Network error while verifying payment (${response.razorpay_payment_id}). Please contact support before retrying.`
        );
      }
    },
  });

  rzp.on('payment.failed', (failure: RazorpayFailedEvent) => {
    if (settled) return;
    settled = true;
    const desc =
      failure?.error?.description ||
      failure?.error?.reason ||
      'Payment failed. Please try another payment method.';
    params.onError(desc);
  });

  params.onOpen?.();
  rzp.open();
}

export interface RazorpaySubscriptionSuccessPayload {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export interface StartRazorpaySubscriptionCheckoutParams {
  tier: 'basic' | 'pro' | 'max' | 'advanced';
  billingCycle?: 'monthly' | 'yearly';
  couponCode?: string;
  description: string;
  prefillEmail?: string;
  prefillPhone?: string;
  prefillName?: string;
  accessToken?: string;
  onOpen?: () => void;
  onSuccess: (result: {
    ok: boolean;
    subscription_id: string;
    payment_id: string;
  }) => void;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

/**
 * Orchestrates Razorpay Subscriptions Checkout:
 * 1. Dynamically loads https://checkout.razorpay.com/v1/checkout.js
 * 2. Calls POST /api/razorpay/create-subscription
 * 3. Opens Razorpay Checkout modal with subscription_id
 * 4. Calls POST /api/razorpay/verify on handler success
 */
export async function startRazorpaySubscriptionCheckout(
  params: StartRazorpaySubscriptionCheckoutParams
): Promise<void> {
  const scriptLoaded = await loadRazorpayScript();
  if (!scriptLoaded || !window.Razorpay) {
    params.onError(
      'Unable to load Razorpay Checkout. Check your internet connection and try again.'
    );
    return;
  }

  const normalizedTier = params.tier === 'advanced' ? 'max' : params.tier;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.accessToken) {
    headers.Authorization = `Bearer ${params.accessToken}`;
  }

  let subData: {
    subscriptionId?: string;
    keyId?: string;
    error?: string;
  };

  try {
    const subRes = await fetch('/api/razorpay/create-subscription', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        tier: normalizedTier,
        billingCycle: params.billingCycle || 'monthly',
        couponCode: params.couponCode || undefined,
      }),
    });
    subData = await subRes.json();
    if (!subRes.ok || !subData.subscriptionId) {
      params.onError(
        subData.error || 'Could not create Razorpay subscription. Please try again.'
      );
      return;
    }
  } catch {
    params.onError(
      'Network error while creating subscription. Please check your connection and retry.'
    );
    return;
  }

  const keyId =
    subData.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
  if (!keyId) {
    params.onError(
      'Razorpay public key is missing. Contact support to complete checkout.'
    );
    return;
  }

  let settled = false;
  const rzp = new window.Razorpay({
    key: keyId,
    subscription_id: subData.subscriptionId,
    name: 'VigilAMC',
    description: params.description,
    prefill: {
      email: params.prefillEmail || undefined,
      contact: params.prefillPhone || undefined,
      name: params.prefillName || undefined,
    },
    theme: {
      color: '#EA580C',
    },
    modal: {
      ondismiss: () => {
        if (!settled) {
          settled = true;
          params.onDismiss?.();
        }
      },
    },
    handler: async (response: RazorpaySubscriptionSuccessPayload) => {
      if (settled) return;
      settled = true;

      try {
        const verifyRes = await fetch('/api/razorpay/verify', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_subscription_id: response.razorpay_subscription_id,
            razorpay_signature: response.razorpay_signature,
          }),
        });

        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData.ok) {
          params.onError(
            verifyData.error ||
              'Subscription payment verification failed. Please contact support.'
          );
          return;
        }

        params.onSuccess({
          ok: true,
          subscription_id: response.razorpay_subscription_id,
          payment_id: response.razorpay_payment_id,
        });
      } catch {
        params.onError(
          `Network error while verifying subscription (${response.razorpay_payment_id}). Please contact support before retrying.`
        );
      }
    },
  });

  rzp.on('payment.failed', (failure: RazorpayFailedEvent) => {
    if (settled) return;
    settled = true;
    const desc =
      failure?.error?.description ||
      failure?.error?.reason ||
      'Subscription payment failed. Please try another payment method.';
    params.onError(desc);
  });

  params.onOpen?.();
  rzp.open();
}

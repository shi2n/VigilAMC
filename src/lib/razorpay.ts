import crypto from 'crypto';
import Razorpay from 'razorpay';
import { createClient } from '@supabase/supabase-js';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  publicKeyId: string;
}

export interface CheckoutAuthActor {
  userId: string;
  email: string;
  organizationId: string | null;
  role: string | null;
}

export type RazorpaySubscriptionTier = 'basic' | 'pro' | 'max';
export type RazorpaySubscriptionBillingCycle = 'monthly' | 'yearly';

export function normalizeSubscriptionTier(
  raw: unknown
): RazorpaySubscriptionTier | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'basic') return 'basic';
  if (val === 'pro') return 'pro';
  if (val === 'max' || val === 'advanced') return 'max';
  return null;
}

export function normalizeSubscriptionBillingCycle(
  raw: unknown
): RazorpaySubscriptionBillingCycle | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'monthly';
  }
  const val = String(raw).trim().toLowerCase();
  if (val === 'monthly') return 'monthly';
  if (val === 'yearly' || val === 'annual') return 'yearly';
  return null;
}

export function getRazorpayPlanIdForTier(
  tier: RazorpaySubscriptionTier,
  billingCycle: RazorpaySubscriptionBillingCycle = 'monthly'
): string {
  const envMap: Record<
    RazorpaySubscriptionTier,
    Record<RazorpaySubscriptionBillingCycle, { envName: string; value: string }>
  > = {
    basic: {
      monthly: {
        envName: 'RAZORPAY_PLAN_BASIC',
        value: (process.env.RAZORPAY_PLAN_BASIC || '').trim(),
      },
      yearly: {
        envName: 'RAZORPAY_PLAN_BASIC_YEARLY',
        value: (process.env.RAZORPAY_PLAN_BASIC_YEARLY || '').trim(),
      },
    },
    pro: {
      monthly: {
        envName: 'RAZORPAY_PLAN_PRO',
        value: (process.env.RAZORPAY_PLAN_PRO || '').trim(),
      },
      yearly: {
        envName: 'RAZORPAY_PLAN_PRO_YEARLY',
        value: (process.env.RAZORPAY_PLAN_PRO_YEARLY || '').trim(),
      },
    },
    max: {
      monthly: {
        envName: 'RAZORPAY_PLAN_MAX',
        value: (process.env.RAZORPAY_PLAN_MAX || '').trim(),
      },
      yearly: {
        envName: 'RAZORPAY_PLAN_MAX_YEARLY',
        value: (process.env.RAZORPAY_PLAN_MAX_YEARLY || '').trim(),
      },
    },
  };

  const entry = envMap[tier][billingCycle];
  if (!entry.value) {
    throw new Error(
      `RAZORPAY_PLAN_MISSING: Environment variable ${entry.envName} is not configured.`
    );
  }
  return entry.value;
}

export function resolveTierFromPlanId(
  planId: unknown
): RazorpaySubscriptionTier | null {
  const id = String(planId || '').trim();
  if (!id) return null;
  if (
    id === (process.env.RAZORPAY_PLAN_BASIC || '').trim() ||
    id === (process.env.RAZORPAY_PLAN_BASIC_YEARLY || '').trim()
  ) {
    return 'basic';
  }
  if (
    id === (process.env.RAZORPAY_PLAN_PRO || '').trim() ||
    id === (process.env.RAZORPAY_PLAN_PRO_YEARLY || '').trim()
  ) {
    return 'pro';
  }
  if (
    id === (process.env.RAZORPAY_PLAN_MAX || '').trim() ||
    id === (process.env.RAZORPAY_PLAN_MAX_YEARLY || '').trim()
  ) {
    return 'max';
  }
  return null;
}

export function unixSecondsToIso(value: unknown): string | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return new Date(num * 1000).toISOString();
}

export function getSupabaseAdminClient() {
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL)');
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (missing.length > 0) {
    throw new Error(
      `SUPABASE_ADMIN_CONFIG_MISSING: Missing required environment variable(s): ${missing.join(', ')}.`
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const publicKeyId = (
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    process.env.RAZORPAY_KEY_ID ||
    ''
  ).trim();

  const missing: string[] = [];
  if (!keyId) missing.push('RAZORPAY_KEY_ID');
  if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
  if (missing.length > 0) {
    throw new Error(
      `RAZORPAY_CONFIG_MISSING: Missing required environment variable(s): ${missing.join(', ')}.`
    );
  }

  return { keyId, keySecret, publicKeyId };
}

export function createRazorpayClient(): { client: Razorpay; config: RazorpayConfig } {
  const config = getRazorpayConfig();
  const client = new Razorpay({
    key_id: config.keyId,
    key_secret: config.keySecret,
  });
  return { client, config };
}

/**
 * Verifies Razorpay Standard Checkout signature using constant-time HMAC-SHA256.
 * Algorithm: HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const { keySecret } = getRazorpayConfig();
  const payload = `${params.orderId}|${params.paymentId}`;
  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(payload)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(params.signature.trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Verifies Razorpay Subscription Checkout signature using constant-time HMAC-SHA256.
 * Algorithm: HMAC-SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpaySubscriptionSignature(params: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
}): boolean {
  const { keySecret } = getRazorpayConfig();
  const payload = `${params.paymentId}|${params.subscriptionId}`;
  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(payload)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(params.signature.trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Verifies Razorpay Webhook signature (`x-razorpay-signature`) using constant-time HMAC-SHA256.
 * Algorithm: HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)
 */
export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string
): boolean {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    throw new Error(
      'RAZORPAY_WEBHOOK_SECRET_MISSING: RAZORPAY_WEBHOOK_SECRET is not configured on the server.'
    );
  }

  const trimmedSig = signature.trim();
  if (!trimmedSig) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(trimmedSig, 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Resolves the authenticated VigilAMC user from either:
 * 1. Cookie-based session (`getCurrentUser` — dashboard & SSR flows), or
 * 2. `Authorization: Bearer <supabase_access_token>` (pricing page OTP / client session).
 */
export async function resolveCheckoutActor(
  request: Request
): Promise<CheckoutAuthActor | null> {
  // 1. Try existing cookie/session authentication
  try {
    const current = await getCurrentUser(request);
    if (current?.user?.id) {
      return {
        userId: current.user.id,
        email: current.user.email || '',
        organizationId: current.organization?.id || current.profile?.organizationId || null,
        role: current.profile?.role || null,
      };
    }
  } catch {
    // Fall through to Bearer token verification
  }

  // 2. Try Supabase Bearer JWT from Authorization header
  const authHeader =
    request.headers.get('authorization') ||
    request.headers.get('Authorization') ||
    '';

  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }

  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) {
    return null;
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data?.user?.id) {
    return null;
  }

  const user = data.user;
  let profile: any = null;
  try {
    profile = await (db as any).userProfile.findUnique({
      where: { id: user.id },
      select: { organizationId: true, role: true },
    });
  } catch {
    // Profile may not exist yet for brand-new signups
  }

  return {
    userId: user.id,
    email: user.email || '',
    organizationId: profile?.organizationId || null,
    role: profile?.role || null,
  };
}

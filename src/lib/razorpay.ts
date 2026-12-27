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

export function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const publicKeyId = (
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    process.env.RAZORPAY_KEY_ID ||
    ''
  ).trim();

  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_CONFIG_MISSING: Razorpay credentials are not configured on the server.');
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

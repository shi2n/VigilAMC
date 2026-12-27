import { NextResponse } from 'next/server';
import {
  createRazorpayClient,
  getSupabaseAdminClient,
  normalizeSubscriptionTier,
  resolveCheckoutActor,
  resolveTierFromPlanId,
  unixSecondsToIso,
  verifyRazorpaySubscriptionSignature,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface VerifySubscriptionBody {
  razorpay_payment_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
  tier?: string;
}

export async function POST(request: Request) {
  try {
    // 1. Verify authenticated Supabase user
    const actor = await resolveCheckoutActor(request);
    if (!actor) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Parse & validate request fields
    let body: VerifySubscriptionBody;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON payload');
      }
      body = parsed as VerifySubscriptionBody;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    const paymentId = String(body.razorpay_payment_id || '').trim();
    const subscriptionId = String(body.razorpay_subscription_id || '').trim();
    const signature = String(body.razorpay_signature || '').trim();

    if (!paymentId || !subscriptionId || !signature) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Missing required fields: razorpay_payment_id, razorpay_subscription_id, and razorpay_signature are required.',
        },
        { status: 400 }
      );
    }

    // 3. Verify HMAC-SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, RAZORPAY_KEY_SECRET)
    const isValid = verifyRazorpaySubscriptionSignature({
      paymentId,
      subscriptionId,
      signature,
    });

    if (!isValid) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Subscription payment signature verification failed.',
        },
        { status: 400 }
      );
    }

    // 4. Fetch subscription details from Razorpay for trusted metadata
    let customerId: string | null = null;
    let currentPeriodEnd: string | null = null;
    let resolvedTier = normalizeSubscriptionTier(body.tier);

    try {
      const { client } = createRazorpayClient();
      const rzpSub: any = await client.subscriptions.fetch(subscriptionId);
      const notes = (rzpSub?.notes || {}) as Record<string, string>;

      if (notes.user_id && notes.user_id !== actor.userId && actor.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { ok: false, error: 'Subscription does not belong to the authenticated user.' },
          { status: 403 }
        );
      }

      customerId = rzpSub?.customer_id || null;
      currentPeriodEnd = unixSecondsToIso(rzpSub?.current_end);
      resolvedTier =
        normalizeSubscriptionTier(notes.tier) ||
        resolveTierFromPlanId(rzpSub?.plan_id) ||
        resolvedTier;
    } catch (fetchErr) {
      console.error('Razorpay subscription fetch error during verify:', fetchErr);
    }

    // 5. Mark subscription as 'active' in Supabase
    const supabaseAdmin = getSupabaseAdminClient();
    const upsertPayload: Record<string, unknown> = {
      user_id: actor.userId,
      razorpay_subscription_id: subscriptionId,
      subscription_status: 'active',
    };
    if (customerId) upsertPayload.razorpay_customer_id = customerId;
    if (resolvedTier) upsertPayload.plan_tier = resolvedTier;
    if (currentPeriodEnd) upsertPayload.current_period_end = currentPeriodEnd;

    const { error: dbError } = await supabaseAdmin
      .from('subscriptions')
      .upsert(upsertPayload, { onConflict: 'user_id' });

    if (dbError) {
      console.error('Supabase subscription activation error:', dbError);
      return NextResponse.json(
        {
          ok: false,
          error:
            'Payment verified, but failed to update subscription status in Supabase.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('Razorpay verify subscription error:', error);
    return NextResponse.json(
      { ok: false, error: error?.message || 'Failed to verify subscription payment.' },
      { status: 500 }
    );
  }
}

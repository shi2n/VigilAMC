import { NextResponse } from 'next/server';
import {
  createRazorpayClient,
  getRazorpayPlanIdForTier,
  getSupabaseAdminClient,
  normalizeSubscriptionBillingCycle,
  normalizeSubscriptionTier,
  resolveCheckoutActor,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CreateSubscriptionBody {
  tier?: string;
  billingCycle?: string;
  couponCode?: string | null;
}

export async function POST(request: Request) {
  try {
    // 1. Verify authenticated Supabase user
    const actor = await resolveCheckoutActor(request);
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 2. Parse request body
    let body: CreateSubscriptionBody;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON payload');
      }
      body = parsed as CreateSubscriptionBody;
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    // 3. Validate tier ('basic' | 'pro' | 'max'; also accepts 'advanced' -> 'max')
    const tier = normalizeSubscriptionTier(body.tier);
    if (!tier) {
      return NextResponse.json(
        { error: 'Invalid subscription tier. Expected basic, pro, or max.' },
        { status: 400 }
      );
    }

    // 3b. Validate billingCycle ('monthly' | 'yearly', defaulting to 'monthly')
    const billingCycle = normalizeSubscriptionBillingCycle(body.billingCycle);
    if (!billingCycle) {
      return NextResponse.json(
        { error: 'Invalid billing cycle. Expected monthly or yearly.' },
        { status: 400 }
      );
    }

    const couponCode = String(body.couponCode || '').trim().toUpperCase() || null;

    // 4. Map (tier, billingCycle) -> RAZORPAY_PLAN_* env var
    const planId = getRazorpayPlanIdForTier(tier, billingCycle);

    // 5. Create Razorpay Subscription
    const { client, config } = createRazorpayClient();
    const notes: Record<string, string> = {
      user_id: actor.userId,
      tier,
      billingCycle,
    };
    if (actor.email) {
      notes.user_email = actor.email;
    }
    if (actor.organizationId) {
      notes.organization_id = actor.organizationId;
    }
    if (couponCode) {
      notes.coupon_code = couponCode;
    }

    const subscription = await client.subscriptions.create({
      plan_id: planId,
      total_count: billingCycle === 'yearly' ? 10 : 120,
      quantity: 1,
      customer_notify: 1,
      notes,
    });

    // 6. Best-effort pre-record in Supabase `subscriptions` so webhooks can resolve user_id
    try {
      const supabaseAdmin = getSupabaseAdminClient();
      await supabaseAdmin.from('subscriptions').upsert(
        {
          user_id: actor.userId,
          razorpay_subscription_id: subscription.id,
          razorpay_customer_id: (subscription as any).customer_id || null,
          plan_tier: tier,
          subscription_status: 'inactive',
        },
        { onConflict: 'user_id' }
      );
    } catch (dbErr) {
      console.error('Non-fatal Supabase subscription pre-record error:', dbErr);
    }

    return NextResponse.json({
      subscriptionId: subscription.id,
      keyId: config.publicKeyId,
    });
  } catch (error: any) {
    console.error('Razorpay create-subscription error:', error);

    if (
      typeof error?.message === 'string' &&
      (error.message.startsWith('RAZORPAY_CONFIG_MISSING') ||
        error.message.startsWith('RAZORPAY_PLAN_MISSING'))
    ) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const statusCode = Number(error?.statusCode || error?.error?.statusCode || 0);
    if (statusCode === 401) {
      return NextResponse.json(
        { error: 'Razorpay authentication failed. Verify your API keys.' },
        { status: 401 }
      );
    }

    const message =
      error?.error?.description ||
      error?.message ||
      'Failed to create Razorpay subscription.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

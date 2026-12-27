import { NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  normalizeSubscriptionTier,
  resolveTierFromPlanId,
  unixSecondsToIso,
  verifyRazorpayWebhookSignature,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SubscriptionStatusValue = 'active' | 'past_due' | 'halted' | 'cancelled';

export async function POST(request: Request) {
  try {
    // 1. Read raw body for exact HMAC verification
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature') || '';

    let isValid = false;
    try {
      isValid = verifyRazorpayWebhookSignature(rawBody, signature);
    } catch (configErr: any) {
      console.error('Razorpay webhook config error:', configErr);
      return NextResponse.json(
        { error: configErr?.message || 'Webhook secret is not configured.' },
        { status: 500 }
      );
    }

    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid Razorpay webhook signature.' },
        { status: 400 }
      );
    }

    // 2. Parse verified webhook JSON payload
    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON webhook payload.' },
        { status: 400 }
      );
    }

    const event = String(payload?.event || '').trim();
    const subscriptionEntity = payload?.payload?.subscription?.entity;
    const razorpaySubscriptionId = String(subscriptionEntity?.id || '').trim();

    if (!razorpaySubscriptionId) {
      // Acknowledge non-subscription events cleanly so Razorpay does not retry unnecessarily
      return NextResponse.json({ received: true, ignored: true });
    }

    let nextStatus: SubscriptionStatusValue | null = null;
    if (event === 'subscription.activated' || event === 'subscription.charged') {
      nextStatus = 'active';
    } else if (event === 'subscription.pending') {
      nextStatus = 'past_due';
    } else if (event === 'subscription.halted') {
      nextStatus = 'halted';
    } else if (event === 'subscription.cancelled') {
      nextStatus = 'cancelled';
    }

    if (!nextStatus) {
      return NextResponse.json({ received: true, ignored: true, event });
    }

    const notes = (subscriptionEntity?.notes || {}) as Record<string, string>;
    const userId = String(notes.user_id || '').trim() || null;
    const customerId = String(subscriptionEntity?.customer_id || '').trim() || null;
    const planTier =
      normalizeSubscriptionTier(notes.tier) ||
      resolveTierFromPlanId(subscriptionEntity?.plan_id);
    const currentPeriodEnd = unixSecondsToIso(subscriptionEntity?.current_end);

    const updateFields: Record<string, unknown> = {
      subscription_status: nextStatus,
      razorpay_subscription_id: razorpaySubscriptionId,
    };

    if (customerId) {
      updateFields.razorpay_customer_id = customerId;
    }
    if (nextStatus === 'active') {
      if (planTier) updateFields.plan_tier = planTier;
      if (currentPeriodEnd) updateFields.current_period_end = currentPeriodEnd;
    } else if (currentPeriodEnd) {
      updateFields.current_period_end = currentPeriodEnd;
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // Update existing row by razorpay_subscription_id first
    const { data: updatedRows, error: updateError } = await supabaseAdmin
      .from('subscriptions')
      .update(updateFields)
      .eq('razorpay_subscription_id', razorpaySubscriptionId)
      .select('id');

    if (updateError) {
      console.error('Supabase webhook update error:', updateError);
      return NextResponse.json(
        { error: 'Failed to update subscription record.' },
        { status: 500 }
      );
    }

    // If no existing row matched razorpay_subscription_id, upsert by user_id from notes
    if ((!updatedRows || updatedRows.length === 0) && userId) {
      const { error: upsertError } = await supabaseAdmin
        .from('subscriptions')
        .upsert(
          {
            user_id: userId,
            plan_tier: planTier || 'basic',
            ...updateFields,
          },
          { onConflict: 'user_id' }
        );

      if (upsertError) {
        console.error('Supabase webhook upsert error:', upsertError);
        return NextResponse.json(
          { error: 'Failed to upsert subscription record.' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ received: true, event, status: nextStatus });
  } catch (error: any) {
    console.error('Razorpay webhook error:', error);
    return NextResponse.json(
      { error: error?.message || 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { matchesPlan } from '@/lib/subscriptionBilling';
import {
  createRazorpayClient, getRazorpayPlanIdForTier,
  normalizeSubscriptionBillingCycle, normalizeSubscriptionTier,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const actor = await requireAdmin(request).catch(() => null);
  if (!actor) {
    return NextResponse.json({ error: 'Sign in as an approved agency admin.' }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const tier = normalizeSubscriptionTier(body?.tier);
  const billingCycle = normalizeSubscriptionBillingCycle(body?.billingCycle);
  if (!tier || !billingCycle || body?.couponCode) {
    return NextResponse.json({ error: 'Select a valid recurring plan without a coupon.' }, { status: 400 });
  }

  try {
    const userId = actor.user.id;
    const organizationId = actor.organization.id;
    const planId = getRazorpayPlanIdForTier(tier, billingCycle);
    const { client, config } = createRazorpayClient();
    // Check the actual provider price before opening a mandate, even if env IDs were swapped.
    if (!matchesPlan(await client.plans.fetch(planId), tier, billingCycle)) {
      return NextResponse.json({ error: 'Plan price or frequency mismatch. Contact support.' }, { status: 503 });
    }

    const current = await db.razorpaySubscription.findUnique({ where: { userId } });
    if (current?.subscriptionId && current.status !== 'cancelled') {
      const prior = await client.subscriptions.fetch(current.subscriptionId);
      if (prior.status === 'created' && prior.plan_id === planId &&
          prior.notes?.organization_id === organizationId && prior.notes?.user_id === userId) {
        return NextResponse.json({ subscriptionId: prior.id, keyId: config.publicKeyId });
      }
      if (prior.status === 'created') {
        return NextResponse.json({ error: 'Another checkout is open. Complete it or wait up to 30 minutes before switching plans.' }, { status: 409 });
      }
      if (!['cancelled', 'expired', 'completed'].includes(prior.status)) {
        return NextResponse.json({ error: 'You already have a subscription. Contact support to change it.' }, { status: 409 });
      }
    }

    const subscription = await client.subscriptions.create({
      plan_id: planId, total_count: billingCycle === 'yearly' ? 10 : 120,
      quantity: 1, customer_notify: 1, expire_by: Math.floor(Date.now() / 1000) + 1800,
      notes: { user_id: userId, organization_id: organizationId, tier, billingCycle },
    });
    const record = {
      subscriptionId: subscription.id, customerId: null, tier, status: 'inactive', periodEnd: null,
    };
    // Never return a checkout ID without a durable server-side binding.
    if (current) {
      const saved = await db.razorpaySubscription.updateMany({
        where: { userId, subscriptionId: current.subscriptionId, status: current.status },
        data: record,
      });
      if (!saved.count) return NextResponse.json({ error: 'Checkout changed. Refresh and retry.' }, { status: 409 });
    } else {
      await db.razorpaySubscription.create({ data: { userId, ...record } });
    }
    return NextResponse.json({ subscriptionId: subscription.id, keyId: config.publicKeyId });
  } catch (error) {
    const missing = error instanceof Error && /^RAZORPAY_(PLAN|CONFIG)_MISSING/.test(error.message);
    console.error('Razorpay subscription creation failed', missing ? 'configuration missing' : 'provider or database error');
    return NextResponse.json({
      error: missing ? error.message : 'Unable to start a subscription. Please contact support.',
    }, { status: 503 });
  }
}

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { matchesPlan } from '@/lib/subscriptionBilling';
import {
  createRazorpayClient,
  formatSafeRazorpayError,
  getRazorpayPlanIdForTier,
  normalizeSubscriptionBillingCycle,
  normalizeSubscriptionTier,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const actor = await requireAdmin(request).catch(() => null);
  if (!actor) {
    return NextResponse.json(
      { error: 'Sign in as an agency admin to subscribe.' },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const tier = normalizeSubscriptionTier(body?.tier);
  const billingCycle = normalizeSubscriptionBillingCycle(body?.billingCycle);
  if (!tier || !billingCycle || body?.couponCode) {
    return NextResponse.json(
      { error: 'Select a valid recurring plan without a coupon.' },
      { status: 400 }
    );
  }

  try {
    const userId = actor.user.id;
    const organizationId = actor.organization.id;
    const planId = getRazorpayPlanIdForTier(tier, billingCycle);
    const { client, config } = createRazorpayClient();

    // Verify the live Razorpay plan matches our expected tier, billing cycle, and INR amount
    const fetchedPlan = await client.plans.fetch(planId);
    if (!matchesPlan(fetchedPlan, tier, billingCycle)) {
      console.error('[POST /api/razorpay/create-subscription] Plan mismatch', {
        tier,
        billingCycle,
        planId,
        providerPeriod: fetchedPlan?.period,
        providerAmount: fetchedPlan?.item?.amount,
        providerCurrency: fetchedPlan?.item?.currency,
      });
      return NextResponse.json(
        { error: 'Plan price or frequency mismatch. Contact support.' },
        { status: 503 }
      );
    }

    const current = await db.razorpaySubscription.findUnique({ where: { userId } });
    if (current?.subscriptionId && current.status !== 'cancelled') {
      let prior: any = null;
      try {
        prior = await client.subscriptions.fetch(current.subscriptionId);
      } catch (fetchErr) {
        const safeErr = formatSafeRazorpayError(fetchErr);
        console.warn('[POST /api/razorpay/create-subscription] Prior subscription fetch failed; proceeding with new checkout', {
          subscriptionId: current.subscriptionId,
          statusCode: safeErr.statusCode,
          code: safeErr.code,
        });
      }

      if (prior) {
        // Reuse the exact same unpaid pending checkout if user re-opened the same plan
        if (
          prior.status === 'created' &&
          prior.plan_id === planId &&
          prior.notes?.organization_id === organizationId &&
          prior.notes?.user_id === userId
        ) {
          return NextResponse.json({
            subscriptionId: prior.id,
            subscription_id: prior.id,
            planId,
            plan_id: planId,
            tier,
            billingCycle,
            keyId: config.publicKeyId,
          });
        }

        // Only block if there is an already-authorized / active / pending billing mandate.
        // Unpaid 'created' checkouts (dismissed modals) or halted/cancelled/expired mandates
        // can cleanly be replaced with a new subscription for the chosen plan.
        if (['active', 'authenticated', 'pending'].includes(prior.status)) {
          return NextResponse.json(
            { error: 'You already have an active subscription. Contact support to change it.' },
            { status: 409 }
          );
        }
      }
    }

    const subscription = await client.subscriptions.create({
      plan_id: planId,
      total_count: billingCycle === 'yearly' ? 10 : 120,
      quantity: 1,
      customer_notify: 1,
      expire_by: Math.floor(Date.now() / 1000) + 1800,
      notes: {
        user_id: userId,
        organization_id: organizationId,
        tier,
        billingCycle,
      },
    });

    const record = {
      subscriptionId: subscription.id,
      customerId: null,
      tier,
      status: 'inactive',
      periodEnd: null,
    };

    // Never return a checkout ID without a durable server-side binding.
    if (current) {
      const saved = await db.razorpaySubscription.updateMany({
        where: { userId, subscriptionId: current.subscriptionId, status: current.status },
        data: record,
      });
      if (!saved.count) {
        return NextResponse.json(
          { error: 'Checkout changed. Refresh and retry.' },
          { status: 409 }
        );
      }
    } else {
      await db.razorpaySubscription.create({ data: { userId, ...record } });
    }

    return NextResponse.json({
      subscriptionId: subscription.id,
      subscription_id: subscription.id,
      planId,
      plan_id: planId,
      tier,
      billingCycle,
      keyId: config.publicKeyId,
    });
  } catch (error) {
    const safe = formatSafeRazorpayError(error);
    console.error('[POST /api/razorpay/create-subscription] Failed:', {
      tier,
      billingCycle,
      statusCode: safe.statusCode,
      code: safe.code,
      description: safe.description,
      isConfigError: safe.isConfigError,
    });
    return NextResponse.json(
      {
        error: safe.isConfigError
          ? safe.description
          : `Unable to start subscription checkout: ${safe.description}`,
      },
      { status: safe.isConfigError ? 503 : safe.statusCode }
    );
  }
}

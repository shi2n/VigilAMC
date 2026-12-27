import type { Subscriptions } from 'razorpay/dist/types/subscriptions';
import type { Plans } from 'razorpay/dist/types/plans';
import { db } from '@/lib/db';
import { getAuthoritativeBaseAmount } from '@/lib/pricing';
import {
  createRazorpayClient, getRazorpayPlanIdForTier,
  type RazorpaySubscriptionTier as Tier,
  type RazorpaySubscriptionBillingCycle as Cycle,
} from '@/lib/razorpay';

export const subscriptionEvents = new Set([
  'subscription.activated', 'subscription.charged', 'subscription.pending',
  'subscription.halted', 'subscription.cancelled',
]);

function amount(tier: Tier, cycle: Cycle) {
  return getAuthoritativeBaseAmount(tier === 'max' ? 'advanced' : tier, cycle);
}

export function matchesPlan(plan: Plans.RazorPayPlans, tier: Tier, cycle: Cycle) {
  return plan.id === getRazorpayPlanIdForTier(tier, cycle)
    && plan.period === cycle && Number(plan.interval) === 1
    && plan.item.currency === 'INR' && Number(plan.item.amount) === amount(tier, cycle) * 100;
}

export function billingState(status: Subscriptions.RazorpaySubscription['status']) {
  switch (status) {
    case 'active': return { status: 'active', agency: 'ACTIVE' };
    case 'pending': return { status: 'past_due', agency: 'PAST_DUE' };
    case 'halted': return { status: 'halted', agency: 'EXPIRED' };
    case 'cancelled': return { status: 'cancelled', agency: 'CANCELLED' };
    case 'completed':
    case 'expired': return { status: 'cancelled', agency: 'EXPIRED' };
    default: return null;
  }
}

// Always reconcile the provider's current state. Razorpay retries deliveries and
// can deliver a charged event after a cancellation. Never trust browser notes.
export async function reconcileSubscription(id: string) {
  const row = await db.razorpaySubscription.findUnique({ where: { subscriptionId: id } });
  if (!row) return 'ignored';
  const { client } = createRazorpayClient();
  const sub = await client.subscriptions.fetch(id);
  const notes = sub.notes;
  const org = notes?.organization_id;
  const tier = notes?.tier;
  const cycle = notes?.billingCycle;
  if (sub.id !== id || notes?.user_id !== row.userId || typeof org !== 'string' || !org ||
      (tier !== 'basic' && tier !== 'pro' && tier !== 'max') || tier !== row.tier ||
      (cycle !== 'monthly' && cycle !== 'yearly') ||
      sub.plan_id !== getRazorpayPlanIdForTier(tier, cycle)) {
    throw new Error('Subscription metadata mismatch');
  }

  const state = billingState(sub.status);
  if (!state) return 'awaiting_activation';
  const periodEnd = sub.current_end ? new Date(sub.current_end * 1000) : row.periodEnd;
  if (state.status === 'active' && !periodEnd) throw new Error('Missing active period');

  return db.$transaction(async tx => {
    // Serialize callbacks for this agency and reject a stale snapshot after a concurrent write.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${org} FOR UPDATE`;
    const current = await tx.razorpaySubscription.findUnique({ where: { userId: row.userId } });
    if (!current || current.subscriptionId !== id) return 'ignored';
    if (current.status === state.status && current.periodEnd?.getTime() === periodEnd?.getTime()) {
      return state.status;
    }
    if (current.updatedAt.getTime() !== row.updatedAt.getTime()) throw new Error('Concurrent update');
    if (current.status === 'cancelled') return 'cancelled';

    await tx.razorpaySubscription.update({
      where: { id: row.id },
      data: { status: state.status, customerId: sub.customer_id, periodEnd: state.status === 'active' ? periodEnd : row.periodEnd },
    });
    // An abandoned mandate must never cancel an existing agency plan.
    if (state.status !== 'active' && !row.periodEnd) {
      return state.status;
    }
    const values = {
      plan: tier === 'max' ? 'ADVANCED' : tier.toUpperCase(),
      billingCycle: cycle === 'yearly' ? 'ANNUAL' : 'MONTHLY',
      amount: amount(tier, cycle), currency: 'INR', status: state.agency,
      renewalDate: periodEnd, expiresAt: periodEnd,
    };
    await tx.subscription.upsert({
      where: { organizationId: org },
      create: { organizationId: org, ...values }, update: values,
    });
    return state.status;
  });
}

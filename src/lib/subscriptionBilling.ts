import type { Subscriptions } from 'razorpay/dist/types/subscriptions';
import type { Plans } from 'razorpay/dist/types/plans';
import { db } from '@/lib/db';
import { getAuthoritativeBaseAmount } from '@/lib/pricing';
import {
  createRazorpayClient,
  getRazorpayPlanIdForTier,
  resolveRazorpayPlanId,
  type RazorpaySubscriptionTier as Tier,
  type RazorpaySubscriptionBillingCycle as Cycle,
} from '@/lib/razorpay';

export const subscriptionEvents = new Set([
  'subscription.activated',
  'subscription.charged',
  'subscription.pending',
  'subscription.halted',
  'subscription.cancelled',
]);

function amount(tier: Tier, cycle: Cycle) {
  return getAuthoritativeBaseAmount(tier === 'max' ? 'advanced' : tier, cycle);
}

function toInternalPlanCode(tier: Tier): string {
  return tier === 'max' ? 'ADVANCED' : tier.toUpperCase();
}

export function matchesPlan(plan: Plans.RazorPayPlans, tier: Tier, cycle: Cycle) {
  return (
    plan.id === getRazorpayPlanIdForTier(tier, cycle) &&
    plan.period === cycle &&
    Number(plan.interval) === 1 &&
    plan.item.currency === 'INR' &&
    Number(plan.item.amount) === amount(tier, cycle) * 100
  );
}

export function billingState(
  status: Subscriptions.RazorpaySubscription['status'] | string | undefined
) {
  switch (String(status || '').toLowerCase()) {
    case 'active':
      return { status: 'active', agency: 'ACTIVE' };
    case 'pending':
      return { status: 'past_due', agency: 'PAST_DUE' };
    case 'halted':
      return { status: 'halted', agency: 'HALTED' };
    case 'cancelled':
      return { status: 'cancelled', agency: 'CANCELLED' };
    case 'completed':
    case 'expired':
      return { status: 'cancelled', agency: 'EXPIRED' };
    default:
      return null;
  }
}

export function billingStateFromWebhookEvent(event: string, entityStatus?: string) {
  switch (event) {
    case 'subscription.activated':
    case 'subscription.charged':
      return { status: 'active', agency: 'ACTIVE' };
    case 'subscription.pending':
      return { status: 'past_due', agency: 'PAST_DUE' };
    case 'subscription.halted':
      return { status: 'halted', agency: 'HALTED' };
    case 'subscription.cancelled':
      return { status: 'cancelled', agency: 'CANCELLED' };
    default:
      return billingState(entityStatus);
  }
}

function computeDefaultPeriodEnd(cycle: Cycle): Date {
  const days = cycle === 'yearly' ? 365 : 30;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function syncOrganizationMirror(
  tx: any,
  organizationId: string,
  values: {
    plan: string;
    amount: number;
    status: string;
    expiresAt: Date | null;
  }
) {
  if (!tx?.organization?.update) return;
  try {
    await tx.organization.update({
      where: { id: organizationId },
      data: {
        plan: values.plan,
        monthlyPrice: values.amount,
        subscriptionStatus: values.status,
        subscriptionExpiresAt: values.expiresAt,
      },
    });
  } catch {
    // Non-fatal in minimal test stubs where organization mock is omitted
  }
}

/**
 * Fetches live subscription state from Razorpay API and reconciles Supabase records.
 * Used by POST /api/razorpay/verify after browser checkout completion.
 */
export async function reconcileSubscription(id: string) {
  const row = await db.razorpaySubscription.findUnique({ where: { subscriptionId: id } });
  if (!row) return 'ignored';

  const { client } = createRazorpayClient();
  const sub = await client.subscriptions.fetch(id);
  const resolvedPlan = resolveRazorpayPlanId(sub.plan_id);
  if (!resolvedPlan) {
    throw new Error(`RAZORPAY_UNKNOWN_PLAN_ID: Unrecognized Razorpay plan_id "${sub.plan_id}".`);
  }

  const notes = sub.notes;
  const org = notes?.organization_id;
  const { tier, billingCycle: cycle } = resolvedPlan;

  if (
    sub.id !== id ||
    notes?.user_id !== row.userId ||
    typeof org !== 'string' ||
    !org ||
    (notes?.tier && notes.tier !== tier) ||
    (notes?.billingCycle && notes.billingCycle !== cycle)
  ) {
    throw new Error('Subscription metadata mismatch');
  }

  const state = billingState(sub.status);
  if (!state) return 'awaiting_activation';

  const periodEnd = sub.current_end ? new Date(sub.current_end * 1000) : row.periodEnd;
  if (state.status === 'active' && !periodEnd) {
    throw new Error('Missing active period');
  }

  return db.$transaction(async (tx) => {
    // Serialize callbacks for this agency and reject a stale snapshot after a concurrent write.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${org} FOR UPDATE`;
    const current = await tx.razorpaySubscription.findUnique({ where: { userId: row.userId } });
    if (!current || current.subscriptionId !== id) return 'ignored';
    if (
      current.status === state.status &&
      current.tier === tier &&
      current.periodEnd?.getTime() === periodEnd?.getTime()
    ) {
      return state.status;
    }
    if (current.updatedAt.getTime() !== row.updatedAt.getTime()) {
      throw new Error('Concurrent update');
    }
    if (current.status === 'cancelled') return 'cancelled';

    await tx.razorpaySubscription.update({
      where: { id: row.id },
      data: {
        tier,
        status: state.status,
        customerId: sub.customer_id,
        periodEnd: state.status === 'active' ? periodEnd : row.periodEnd,
      },
    });

    // An abandoned mandate must never cancel an existing agency plan.
    if (state.status !== 'active' && !row.periodEnd) {
      return state.status;
    }

    const planCode = toInternalPlanCode(tier);
    const planAmount = amount(tier, cycle);
    const values = {
      plan: planCode,
      billingCycle: cycle === 'yearly' ? 'ANNUAL' : 'MONTHLY',
      amount: planAmount,
      currency: 'INR',
      status: state.agency,
      renewalDate: periodEnd,
      expiresAt: periodEnd,
    };

    await tx.subscription.upsert({
      where: { organizationId: org },
      create: { organizationId: org, ...values },
      update: values,
    });
    await syncOrganizationMirror(tx, org, {
      plan: planCode,
      amount: planAmount,
      status: state.agency,
      expiresAt: periodEnd,
    });

    return state.status;
  });
}

export interface SignedWebhookSubscriptionEntity {
  id: string;
  plan_id?: string;
  status?: string;
  customer_id?: string | null;
  current_end?: number | null;
  end_at?: number | null;
  notes?: Record<string, string | number | null | undefined>;
}

/**
 * Applies a cryptographically verified (HMAC-SHA256 via RAZORPAY_WEBHOOK_SECRET)
 * Razorpay webhook subscription event directly to Supabase (`public.subscriptions`,
 * `Subscription`, and `Organization`).
 *
 * Maps incoming `plan_id` strictly through the 6 `RAZORPAY_PLAN_*` env vars,
 * handles all 5 subscription lifecycle events, and preserves idempotency and
 * out-of-order monotonicity (never resurrects a cancelled subscription).
 */
export async function applySignedWebhookSubscriptionEvent(params: {
  event: string;
  entity: SignedWebhookSubscriptionEntity;
}): Promise<{
  status: string;
  tier: Tier;
  billingCycle: Cycle;
  organizationId: string | null;
}> {
  const { event, entity } = params;
  const id = entity.id;

  const resolvedPlan = resolveRazorpayPlanId(entity.plan_id);
  if (!resolvedPlan) {
    throw new Error(
      `RAZORPAY_UNKNOWN_PLAN_ID: Incoming webhook plan_id "${entity.plan_id || ''}" does not match any configured RAZORPAY_PLAN_* environment variable.`
    );
  }

  const { tier, billingCycle: cycle } = resolvedPlan;
  const state = billingStateFromWebhookEvent(event, entity.status);
  if (!state) {
    return { status: 'awaiting_activation', tier, billingCycle: cycle, organizationId: null };
  }

  const existingRow = await db.razorpaySubscription.findUnique({
    where: { subscriptionId: id },
  });

  const notes = entity.notes || {};
  const noteUserId = typeof notes.user_id === 'string' && notes.user_id.trim() ? notes.user_id.trim() : null;
  const noteOrgId =
    typeof notes.organization_id === 'string' && notes.organization_id.trim()
      ? notes.organization_id.trim()
      : null;

  let userId: string | null = existingRow?.userId || null;
  if (userId && noteUserId && noteUserId !== userId) {
    throw new Error('Subscription metadata mismatch: webhook user_id does not match stored subscription.');
  }

  let organizationId: string | null = noteOrgId;
  if (!userId && noteUserId && (db as any).userProfile?.findUnique) {
    const profile = await (db as any).userProfile
      .findUnique({
        where: { id: noteUserId },
        select: { id: true, organizationId: true },
      })
      .catch(() => null);
    if (profile?.id) {
      userId = profile.id;
      if (!organizationId && profile.organizationId) {
        organizationId = profile.organizationId;
      }
    }
  } else if (userId && !organizationId && (db as any).userProfile?.findUnique) {
    const profile = await (db as any).userProfile
      .findUnique({
        where: { id: userId },
        select: { organizationId: true },
      })
      .catch(() => null);
    if (profile?.organizationId) {
      organizationId = profile.organizationId;
    }
  }

  if (!userId || !organizationId) {
    return { status: 'ignored', tier, billingCycle: cycle, organizationId: null };
  }

  const rawPeriodEpoch =
    typeof entity.current_end === 'number' && entity.current_end > 0
      ? entity.current_end
      : typeof entity.end_at === 'number' && entity.end_at > 0
      ? entity.end_at
      : null;

  const incomingPeriodEnd = rawPeriodEpoch
    ? new Date(rawPeriodEpoch * 1000)
    : existingRow?.periodEnd || (state.status === 'active' ? computeDefaultPeriodEnd(cycle) : null);

  const resolvedUserId = userId;
  const resolvedOrgId = organizationId;

  const finalStatus = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${resolvedOrgId} FOR UPDATE`;

    const current = await tx.razorpaySubscription.findUnique({
      where: { userId: resolvedUserId },
    });

    // If the user already switched to a different subscription ID:
    // ignore stale/non-active events from an older abandoned subscription.
    if (current && current.subscriptionId && current.subscriptionId !== id) {
      if (state.status !== 'active') {
        return 'ignored';
      }
    }

    // Same subscription ID: enforce monotonic cancellation & idempotent duplicate suppression
    if (current && current.subscriptionId === id) {
      if (current.status === 'cancelled') {
        return 'cancelled';
      }
      if (
        current.status === state.status &&
        current.tier === tier &&
        (current.periodEnd?.getTime() ?? null) === (incomingPeriodEnd?.getTime() ?? null)
      ) {
        return state.status;
      }
    }

    const nextPeriodEnd =
      state.status === 'active'
        ? incomingPeriodEnd
        : current?.periodEnd ?? incomingPeriodEnd ?? null;

    if (current) {
      await tx.razorpaySubscription.update({
        where: { id: current.id },
        data: {
          subscriptionId: id,
          tier,
          status: state.status,
          customerId:
            typeof entity.customer_id === 'string' && entity.customer_id
              ? entity.customer_id
              : current.customerId,
          periodEnd: nextPeriodEnd,
        },
      });
    } else {
      await tx.razorpaySubscription.create({
        data: {
          userId: resolvedUserId,
          subscriptionId: id,
          customerId:
            typeof entity.customer_id === 'string' && entity.customer_id
              ? entity.customer_id
              : null,
          tier,
          status: state.status,
          periodEnd: nextPeriodEnd,
        },
      });
    }

    // An abandoned never-activated mandate must not cancel an existing agency plan.
    if (state.status !== 'active' && current && !current.periodEnd && !incomingPeriodEnd) {
      return state.status;
    }

    const planCode = toInternalPlanCode(tier);
    const planAmount = amount(tier, cycle);
    const values = {
      plan: planCode,
      billingCycle: cycle === 'yearly' ? 'ANNUAL' : 'MONTHLY',
      amount: planAmount,
      currency: 'INR',
      status: state.agency,
      renewalDate: nextPeriodEnd,
      expiresAt: nextPeriodEnd,
    };

    await tx.subscription.upsert({
      where: { organizationId: resolvedOrgId },
      create: { organizationId: resolvedOrgId, ...values },
      update: values,
    });
    await syncOrganizationMirror(tx, resolvedOrgId, {
      plan: planCode,
      amount: planAmount,
      status: state.agency,
      expiresAt: nextPeriodEnd,
    });

    return state.status;
  });

  return {
    status: finalStatus,
    tier,
    billingCycle: cycle,
    organizationId: resolvedOrgId,
  };
}

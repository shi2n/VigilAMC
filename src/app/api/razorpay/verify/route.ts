import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { verifyRazorpaySubscriptionSignature } from '@/lib/razorpay';
import { reconcileSubscription } from '@/lib/subscriptionBilling';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const actor = await requireAdmin(request).catch(() => null);
  if (!actor) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const paymentId = body?.razorpay_payment_id;
  const signature = body?.razorpay_signature;
  if (typeof paymentId !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
      typeof signature !== 'string' || !body?.razorpay_subscription_id) {
    return NextResponse.json({ ok: false, error: 'Invalid checkout response.' }, { status: 400 });
  }

  try {
    const record = await db.razorpaySubscription.findUnique({ where: { userId: actor.user.id } });
    const subscriptionId = record?.subscriptionId;
    if (!subscriptionId || subscriptionId !== body.razorpay_subscription_id ||
        !verifyRazorpaySubscriptionSignature({ paymentId, subscriptionId, signature })) {
      return NextResponse.json({ ok: false, error: 'Subscription verification failed.' }, { status: 400 });
    }
    const status = await reconcileSubscription(subscriptionId);
    if (status !== 'active') {
      return NextResponse.json({
        ok: false, error: 'Mandate received. Check your dashboard for activation before paying again.',
      }, { status: 202 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    console.error('Razorpay subscription verification failed');
    return NextResponse.json({
      ok: false, error: 'Could not confirm activation. Contact support before paying again.',
    }, { status: 503 });
  }
}

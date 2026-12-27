import { NextResponse } from 'next/server';
import {
  formatSafeRazorpayError,
  verifyRazorpayWebhookSignature,
} from '@/lib/razorpay';
import {
  applySignedWebhookSubscriptionEvent,
  subscriptionEvents,
  type SignedWebhookSubscriptionEntity,
} from '@/lib/subscriptionBilling';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const raw = Buffer.from(await request.arrayBuffer());
    const signature =
      request.headers.get('X-Razorpay-Signature') ||
      request.headers.get('x-razorpay-signature') ||
      '';

    if (!verifyRazorpayWebhookSignature(raw, signature)) {
      console.warn('[POST /api/webhooks/razorpay] Rejected request: invalid or missing X-Razorpay-Signature');
      return NextResponse.json(
        { error: 'Invalid Razorpay webhook signature.' },
        { status: 400 }
      );
    }

    let payload: any;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON webhook payload.' },
        { status: 400 }
      );
    }

    const event = typeof payload?.event === 'string' ? payload.event : '';
    if (!subscriptionEvents.has(event)) {
      return NextResponse.json({ received: true, ignored: true, event });
    }

    const entity = payload?.payload?.subscription?.entity as
      | SignedWebhookSubscriptionEntity
      | undefined;
    const id = entity?.id;

    if (typeof id !== 'string' || !/^sub_[a-zA-Z0-9]+$/.test(id)) {
      return NextResponse.json(
        { error: 'Missing or invalid subscription ID.' },
        { status: 400 }
      );
    }

    const result = await applySignedWebhookSubscriptionEvent({
      event,
      entity: entity!,
    });

    if (result.status === 'awaiting_activation') {
      return NextResponse.json(
        { error: 'Subscription state not yet available.' },
        { status: 503 }
      );
    }

    return NextResponse.json({
      received: true,
      event,
      status: result.status,
      tier: result.tier,
      billingCycle: result.billingCycle,
    });
  } catch (error) {
    const safe = formatSafeRazorpayError(error);
    const isUnknownPlan = safe.description.startsWith('RAZORPAY_UNKNOWN_PLAN_ID');
    console.error('[POST /api/webhooks/razorpay] Processing failed:', {
      statusCode: safe.statusCode,
      code: safe.code,
      description: safe.description,
      isConfigError: safe.isConfigError,
    });
    return NextResponse.json(
      {
        error: safe.isConfigError
          ? safe.description
          : isUnknownPlan
          ? safe.description
          : 'Webhook processing failed.',
      },
      { status: isUnknownPlan ? 400 : 503 }
    );
  }
}

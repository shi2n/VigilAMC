import { NextResponse } from 'next/server';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { reconcileSubscription, subscriptionEvents } from '@/lib/subscriptionBilling';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const raw = Buffer.from(await request.arrayBuffer());
    const signature = request.headers.get('X-Razorpay-Signature') || '';
    if (!verifyRazorpayWebhookSignature(raw, signature)) {
      return NextResponse.json({ error: 'Invalid Razorpay webhook signature.' }, { status: 400 });
    }

    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return NextResponse.json({ error: 'Invalid JSON webhook payload.' }, { status: 400 });
    }
    if (!subscriptionEvents.has(payload?.event)) {
      return NextResponse.json({ received: true, ignored: true });
    }
    const id = payload.payload?.subscription?.entity?.id;
    if (typeof id !== 'string' || !/^sub_[a-zA-Z0-9]+$/.test(id)) {
      return NextResponse.json({ error: 'Missing or invalid subscription ID.' }, { status: 400 });
    }
    const status = await reconcileSubscription(id);
    if (status === 'awaiting_activation') {
      return NextResponse.json({ error: 'Subscription state not yet available.' }, { status: 503 });
    }
    return NextResponse.json({ received: true, event: payload.event, status });
  } catch {
    // Return a retryable status. Never log a gateway error containing request credentials.
    console.error('Razorpay webhook reconciliation failed');
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 503 });
  }
}

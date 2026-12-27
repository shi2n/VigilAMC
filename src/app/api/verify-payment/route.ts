import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { ensureDefaultOrganizationForUser, logAuditActivity } from '@/lib/auth';
import { PLAN_CONFIGS, normalizePlanId } from '@/lib/plans';
import {
  addCalendarMonths,
  toDbDate,
  todayCalendarDateString,
} from '@/lib/dates';
import {
  createRazorpayClient,
  resolveCheckoutActor,
  verifyRazorpaySignature,
} from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface VerifyPaymentBody {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
}

export async function POST(request: Request) {
  try {
    // 1. Authenticate caller
    const actor = await resolveCheckoutActor(request);
    if (!actor) {
      return NextResponse.json(
        { verified: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Parse & validate required fields
    let body: VerifyPaymentBody;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON body');
      }
      body = parsed as VerifyPaymentBody;
    } catch {
      return NextResponse.json(
        { verified: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    const orderId = String(body.razorpay_order_id || '').trim();
    const paymentId = String(body.razorpay_payment_id || '').trim();
    const signature = String(body.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json(
        {
          verified: false,
          error:
            'Missing required fields: razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
        },
        { status: 400 }
      );
    }

    // 3. Verify HMAC-SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET)
    const isValid = verifyRazorpaySignature({
      orderId,
      paymentId,
      signature,
    });

    if (!isValid) {
      return NextResponse.json(
        {
          verified: false,
          error: 'Payment signature verification failed. Payment not marked as paid.',
        },
        { status: 400 }
      );
    }

    // 4. Fetch trusted order metadata from Razorpay to activate subscription if applicable
    let updatedSubscription: any = null;
    try {
      const { client } = createRazorpayClient();
      const order: any = await client.orders.fetch(orderId);
      const notes = (order?.notes || {}) as Record<string, string>;

      // Enforce order ownership unless caller is SUPER_ADMIN
      if (
        notes.userId &&
        notes.userId !== actor.userId &&
        actor.role !== 'SUPER_ADMIN'
      ) {
        return NextResponse.json(
          {
            verified: false,
            error: 'Order does not belong to the authenticated account.',
          },
          { status: 403 }
        );
      }

      if (notes.planId) {
        const canonicalPlan = normalizePlanId(notes.planId);
        const planConfig = PLAN_CONFIGS[canonicalPlan] || PLAN_CONFIGS.BASIC;
        const billingCycle =
          String(notes.billingCycle || '').toUpperCase() === 'ANNUAL'
            ? 'ANNUAL'
            : 'MONTHLY';

        let organizationId = notes.organizationId || actor.organizationId;
        if (!organizationId) {
          const org = await ensureDefaultOrganizationForUser(actor.userId, {
            name: 'My Fire Safety AMC Agency',
            email: actor.email,
          });
          organizationId = org?.id || null;
        }

        if (organizationId) {
          const todayStr = todayCalendarDateString();
          const renewalStr = addCalendarMonths(
            todayStr,
            billingCycle === 'ANNUAL' ? 12 : 1
          );
          const paidInr = Math.round(Number(order?.amount || 0) / 100);
          const displayMonthlyAmount =
            billingCycle === 'ANNUAL'
              ? planConfig.priceAnnualMonthly
              : planConfig.priceMonthly;

          updatedSubscription = await (db as any).subscription.upsert({
            where: { organizationId },
            update: {
              plan: canonicalPlan,
              billingCycle,
              status: 'ACTIVE',
              amount: paidInr > 0 ? paidInr : displayMonthlyAmount,
              currency: String(order?.currency || 'INR'),
              startedAt: toDbDate(todayStr),
              renewalDate: toDbDate(renewalStr),
              expiresAt: null,
            },
            create: {
              organizationId,
              plan: canonicalPlan,
              billingCycle,
              status: 'ACTIVE',
              amount: paidInr > 0 ? paidInr : displayMonthlyAmount,
              currency: String(order?.currency || 'INR'),
              startedAt: toDbDate(todayStr),
              renewalDate: toDbDate(renewalStr),
            },
          });

          // Increment coupon usage count if a coupon was applied
          if (notes.couponId) {
            try {
              await (db as any).coupon.update({
                where: { id: notes.couponId },
                data: { timesUsed: { increment: 1 } },
              });
            } catch (couponErr) {
              console.error('Failed to increment coupon usage after payment:', couponErr);
            }
          }

          await logAuditActivity({
            organizationId,
            userId: actor.userId,
            userEmail: actor.email,
            action: 'SUBSCRIPTION_PAYMENT_VERIFIED',
            entityType: 'Subscription',
            entityId: updatedSubscription.id,
            details: `Razorpay payment verified (${paymentId}, order ${orderId}). Activated ${planConfig.name} (${billingCycle}), paid ₹${paidInr}.`,
          });
        }
      }
    } catch (activationErr) {
      // Signature was cryptographically valid, but log activation error clearly
      console.error('Post-verification subscription activation error:', activationErr);
      return NextResponse.json(
        {
          verified: true,
          success: false,
          order_id: orderId,
          payment_id: paymentId,
          error:
            'Payment signature verified, but subscription activation encountered an issue. Please contact support with your payment ID.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      verified: true,
      success: true,
      order_id: orderId,
      payment_id: paymentId,
      subscription: updatedSubscription,
    });
  } catch (error: any) {
    console.error('Razorpay verify-payment error:', error);
    return NextResponse.json(
      {
        verified: false,
        error: error?.message || 'Failed to verify payment signature.',
      },
      { status: 500 }
    );
  }
}

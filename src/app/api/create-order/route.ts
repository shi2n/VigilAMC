import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  calculateCouponDiscount,
  getAuthoritativeBaseAmount,
  isValidBillingCycle,
  isValidPlanId,
  resolveEffectiveCouponDiscount,
  type BillingCycle,
  type CouponDiscountType,
  type SubscriptionPlanId,
} from '@/lib/pricing';
import { PLAN_CONFIGS } from '@/lib/plans';
import { createRazorpayClient, resolveCheckoutActor } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_AMOUNT_PAISE = 100; // ₹1.00 minimum per Razorpay requirement

interface CreateOrderBody {
  amount?: number;
  currency?: string;
  receipt?: string;
  planId?: string;
  billingCycle?: string;
  couponCode?: string;
}

function normalizeBillingCycle(raw?: string): BillingCycle | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'monthly') return 'monthly';
  if (val === 'yearly' || val === 'annual') return 'yearly';
  return null;
}

export async function POST(request: Request) {
  try {
    // 1. Authenticate caller
    const actor = await resolveCheckoutActor(request);
    if (!actor) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Parse request body
    let body: CreateOrderBody;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON body');
      }
      body = parsed as CreateOrderBody;
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    const currency = String(body.currency || 'INR').trim().toUpperCase();
    let amountPaise = 0;
    const notes: Record<string, string> = {
      userId: actor.userId,
      userEmail: actor.email,
    };

    if (actor.organizationId) {
      notes.organizationId = actor.organizationId;
    }

    // 3. Authoritative server-side pricing when planId is supplied
    if (body.planId) {
      const rawPlanInput = String(body.planId).trim().toLowerCase();
      const rawPlanId = rawPlanInput === 'max' ? 'advanced' : rawPlanInput;
      const billingCycle = normalizeBillingCycle(body.billingCycle) ?? 'yearly';

      let baseAmountInr = 0;
      let canonicalPlanKey = '';

      if (isValidPlanId(rawPlanId)) {
        baseAmountInr = getAuthoritativeBaseAmount(
          rawPlanId as SubscriptionPlanId,
          billingCycle
        );
        canonicalPlanKey = rawPlanId.toUpperCase();
      } else if (rawPlanId === 'enterprise') {
        baseAmountInr =
          billingCycle === 'yearly'
            ? PLAN_CONFIGS.ENTERPRISE.priceAnnualMonthly * 12
            : PLAN_CONFIGS.ENTERPRISE.priceMonthly;
        canonicalPlanKey = 'ENTERPRISE';
      } else {
        return NextResponse.json(
          { error: 'Invalid plan selected. Choose basic, pro, advanced, or enterprise.' },
          { status: 400 }
        );
      }

      if (!isValidBillingCycle(billingCycle)) {
        return NextResponse.json(
          { error: 'Invalid billing cycle. Choose monthly or yearly.' },
          { status: 400 }
        );
      }

      let discountAmountInr = 0;
      let finalAmountInr = baseAmountInr;
      const rawCouponCode = String(body.couponCode || '').trim().toUpperCase();

      if (rawCouponCode) {
        const coupon = await (db as any).coupon.findUnique({
          where: { code: rawCouponCode },
        });

        if (!coupon || !coupon.isActive) {
          return NextResponse.json(
            { error: 'Coupon code is invalid or inactive.' },
            { status: 400 }
          );
        }

        if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
          return NextResponse.json(
            { error: 'This coupon code has expired.' },
            { status: 400 }
          );
        }

        if (
          coupon.maxUses !== null &&
          coupon.maxUses !== undefined &&
          (coupon.timesUsed ?? 0) >= coupon.maxUses
        ) {
          return NextResponse.json(
            { error: 'This coupon code has reached its usage limit.' },
            { status: 400 }
          );
        }

        const discountType = String(coupon.discountType || '').toLowerCase();
        if (discountType !== 'percentage' && discountType !== 'fixed') {
          return NextResponse.json(
            { error: 'Invalid coupon configuration.' },
            { status: 400 }
          );
        }

        const cycleCheck = resolveEffectiveCouponDiscount(
          {
            code: coupon.code,
            discountValue: Number(coupon.discountValue),
            applicableCycle: coupon.applicableCycle,
            yearlyDiscountValue:
              coupon.yearlyDiscountValue !== null && coupon.yearlyDiscountValue !== undefined
                ? Number(coupon.yearlyDiscountValue)
                : null,
          },
          billingCycle
        );

        if (!cycleCheck.allowed) {
          return NextResponse.json(
            { error: cycleCheck.message, code: 'COUPON_CYCLE_MISMATCH' },
            { status: 400 }
          );
        }

        const calc = calculateCouponDiscount(
          baseAmountInr,
          discountType as CouponDiscountType,
          cycleCheck.effectiveDiscountValue
        );
        discountAmountInr = calc.discountAmount;
        finalAmountInr = calc.finalAmount;

        notes.couponId = String(coupon.id);
        notes.couponCode = String(coupon.code);
      }

      amountPaise = Math.round(finalAmountInr * 100);
      notes.planId = canonicalPlanKey;
      notes.billingCycle = billingCycle === 'yearly' ? 'ANNUAL' : 'MONTHLY';
      notes.baseAmountInr = String(baseAmountInr);
      notes.discountAmountInr = String(discountAmountInr);
      notes.finalAmountInr = String(finalAmountInr);
    } else {
      // Direct order amount in paise (e.g. API verification / custom checkout)
      const parsedAmount = Number(body.amount);
      if (!Number.isFinite(parsedAmount) || !Number.isInteger(parsedAmount)) {
        return NextResponse.json(
          { error: 'Amount must be an integer in paise.' },
          { status: 400 }
        );
      }
      amountPaise = parsedAmount;
    }

    // 4. Enforce Razorpay minimum amount (100 paise = ₹1)
    if (amountPaise === 0 && notes.couponCode) {
      return NextResponse.json(
        {
          error:
            'This coupon covers 100% of the plan cost. Activate your free access directly without Razorpay payment.',
          code: 'FREE_COUPON_REDEEM',
        },
        { status: 400 }
      );
    }

    if (amountPaise < MIN_AMOUNT_PAISE) {
      return NextResponse.json(
        { error: 'Minimum payable amount is 100 paise (₹1.00).' },
        { status: 400 }
      );
    }

    // 5. Build Razorpay-compliant receipt (max 40 chars)
    const rawReceipt = String(body.receipt || '').trim();
    const receipt = (
      rawReceipt ||
      `vigil_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
    ).slice(0, 40);

    // 6. Create order via Razorpay API
    const { client, config } = createRazorpayClient();
    const order = await client.orders.create({
      amount: amountPaise,
      currency,
      receipt,
      notes,
    });

    return NextResponse.json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
      key_id: config.publicKeyId,
    });
  } catch (error: any) {
    console.error('Razorpay create-order error:', error);

    if (typeof error?.message === 'string' && error.message.startsWith('RAZORPAY_CONFIG_MISSING')) {
      return NextResponse.json(
        { error: 'Payment gateway is not configured on the server.' },
        { status: 500 }
      );
    }

    const statusCode = Number(error?.statusCode || error?.error?.statusCode || 0);
    if (statusCode === 401) {
      return NextResponse.json(
        { error: 'Payment gateway authentication failed. Please verify Razorpay API keys.' },
        { status: 401 }
      );
    }

    const message =
      error?.error?.description ||
      error?.message ||
      'Failed to create Razorpay order.';

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

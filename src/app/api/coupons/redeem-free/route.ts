import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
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
import { PLAN_CONFIGS, normalizePlanId } from '@/lib/plans';
import {
  addCalendarMonths,
  toDbDate,
  todayCalendarDateString,
} from '@/lib/dates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface LockedCouponRow {
  id: string;
  code: string;
  discount_type: string;
  discount_value: string | number;
  applicable_cycle: string | null;
  yearly_discount_value: string | number | null;
  max_uses: number | null;
  times_used: number | null;
  expires_at: Date | string | null;
  is_active: boolean;
}

class RedeemCouponError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function POST(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (authErr: any) {
      const msg = authErr?.message || 'Unauthorized';
      const status = msg.startsWith('FORBIDDEN') ? 403 : 401;
      return NextResponse.json(
        { ok: false, error: msg.replace(/^(UNAUTHORIZED|FORBIDDEN):\s*/i, '') },
        { status }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request payload.' },
        { status: 400 }
      );
    }

    const rawPlan = String(body.planId ?? '').trim().toLowerCase();
    const normalizedPlanInput = rawPlan === 'max' ? 'advanced' : rawPlan;
    const rawCycle = String(body.billingCycle ?? 'monthly').trim().toLowerCase();
    const normalizedCycle = rawCycle === 'annual' ? 'yearly' : rawCycle;
    const normalizedCode = String(body.couponCode ?? '').trim().toUpperCase();

    if (!isValidPlanId(normalizedPlanInput)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid plan selected. Choose basic, pro, or max.' },
        { status: 400 }
      );
    }

    if (!isValidBillingCycle(normalizedCycle)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid billing cycle. Choose monthly or yearly.' },
        { status: 400 }
      );
    }

    if (!normalizedCode) {
      return NextResponse.json(
        { ok: false, error: 'Enter a valid coupon code to activate free access.' },
        { status: 400 }
      );
    }

    const planId: SubscriptionPlanId = normalizedPlanInput;
    const billingCycle: BillingCycle = normalizedCycle;
    const canonicalPlan = normalizePlanId(planId);
    const planConfig = PLAN_CONFIGS[canonicalPlan] || PLAN_CONFIGS.BASIC;
    const baseAmount = getAuthoritativeBaseAmount(planId, billingCycle);
    const organizationId = auth.organization.id;

    const todayStr = todayCalendarDateString();
    const renewalStr = addCalendarMonths(todayStr, billingCycle === 'yearly' ? 12 : 1);
    const startedAtDate = toDbDate(todayStr);
    const expiresAtDate = toDbDate(renewalStr);
    const dbBillingCycle = billingCycle === 'yearly' ? 'ANNUAL' : 'MONTHLY';

    const result = await db.$transaction(async (tx: any) => {
      // Lock the coupon row to prevent concurrent over-redemption beyond max_uses
      const rows = (await tx.$queryRaw`
        SELECT id::text AS id, code, discount_type, discount_value, applicable_cycle, yearly_discount_value, max_uses, times_used, expires_at, is_active
        FROM public.coupons
        WHERE code = ${normalizedCode}
        FOR UPDATE
      `) as LockedCouponRow[];

      const coupon = rows?.[0];
      if (!coupon || !coupon.is_active) {
        throw new RedeemCouponError(
          'Coupon code is invalid or inactive.',
          400,
          'INVALID_COUPON'
        );
      }

      if (coupon.expires_at) {
        const expMs = new Date(coupon.expires_at).getTime();
        if (!Number.isFinite(expMs) || expMs <= Date.now()) {
          throw new RedeemCouponError(
            'This coupon code has expired.',
            400,
            'COUPON_EXPIRED'
          );
        }
      }

      const timesUsed = Number(coupon.times_used ?? 0);
      if (
        coupon.max_uses !== null &&
        coupon.max_uses !== undefined &&
        timesUsed >= Number(coupon.max_uses)
      ) {
        throw new RedeemCouponError(
          'This coupon code has reached its redemption limit.',
          400,
          'COUPON_EXHAUSTED'
        );
      }

      const discountType = String(coupon.discount_type || '').toLowerCase();
      const discountValue = Number(coupon.discount_value);
      if (
        (discountType !== 'percentage' && discountType !== 'fixed') ||
        !Number.isFinite(discountValue) ||
        discountValue <= 0
      ) {
        throw new RedeemCouponError(
          'This coupon has an invalid discount configuration.',
          400,
          'INVALID_COUPON_CONFIG'
        );
      }

      const cycleCheck = resolveEffectiveCouponDiscount(
        {
          code: coupon.code,
          discountValue,
          applicableCycle: coupon.applicable_cycle,
          yearlyDiscountValue:
            coupon.yearly_discount_value !== null && coupon.yearly_discount_value !== undefined
              ? Number(coupon.yearly_discount_value)
              : null,
        },
        billingCycle
      );

      if (!cycleCheck.allowed) {
        throw new RedeemCouponError(
          cycleCheck.message,
          400,
          'COUPON_CYCLE_MISMATCH'
        );
      }

      const { discountAmount, finalAmount } = calculateCouponDiscount(
        baseAmount,
        discountType as CouponDiscountType,
        cycleCheck.effectiveDiscountValue
      );

      if (finalAmount > 0) {
        throw new RedeemCouponError(
          `This coupon reduces the price to ₹${finalAmount.toLocaleString('en-IN')}. Complete checkout via Razorpay.`,
          400,
          'PAYMENT_STILL_REQUIRED'
        );
      }

      // Prevent the same agency from redeeming the exact same free demo coupon more than once
      const priorRedemption = await tx.activityLog.findFirst({
        where: {
          organizationId,
          action: 'SUBSCRIPTION_COUPON_REDEEMED',
          entityId: coupon.id,
        },
        select: { id: true },
      });

      if (priorRedemption) {
        throw new RedeemCouponError(
          `Your agency has already redeemed coupon ${coupon.code}.`,
          409,
          'COUPON_ALREADY_REDEEMED'
        );
      }

      // Increment coupon times_used atomically
      await tx.$executeRaw`
        UPDATE public.coupons
        SET times_used = COALESCE(times_used, 0) + 1,
            updated_at = NOW()
        WHERE id = ${coupon.id}::uuid
      `;

      // Activate Subscription with explicit term expiry (1 month for monthly, 12 months for yearly)
      const subscription = await tx.subscription.upsert({
        where: { organizationId },
        update: {
          plan: canonicalPlan,
          billingCycle: dbBillingCycle,
          status: 'ACTIVE',
          amount: 0,
          currency: 'INR',
          startedAt: startedAtDate,
          renewalDate: expiresAtDate,
          expiresAt: expiresAtDate,
        },
        create: {
          organizationId,
          plan: canonicalPlan,
          billingCycle: dbBillingCycle,
          status: 'ACTIVE',
          amount: 0,
          currency: 'INR',
          startedAt: startedAtDate,
          renewalDate: expiresAtDate,
          expiresAt: expiresAtDate,
        },
      });

      // Mirror Organization subscription columns
      await tx.organization.update({
        where: { id: organizationId },
        data: {
          plan: canonicalPlan,
          monthlyPrice: 0,
          subscriptionStatus: 'ACTIVE',
          subscriptionExpiresAt: expiresAtDate,
        },
      });

      // Record durable audit log for idempotency & compliance
      await tx.activityLog.create({
        data: {
          organizationId,
          userId: auth.user.id,
          userEmail: auth.user.email,
          action: 'SUBSCRIPTION_COUPON_REDEEMED',
          entityType: 'Coupon',
          entityId: coupon.id,
          details: `Redeemed 100% coupon ${coupon.code} (saved ₹${discountAmount}) for ${planConfig.name} (${dbBillingCycle}). Active until ${renewalStr}.`,
        },
      });

      return { subscription, couponCode: coupon.code, discountAmount };
    });

    return NextResponse.json({
      ok: true,
      activated: true,
      plan: canonicalPlan,
      planName: planConfig.name,
      billingCycle,
      couponCode: result.couponCode,
      discountAmount: result.discountAmount,
      expiresAt: renewalStr,
      subscription: result.subscription,
    });
  } catch (error: any) {
    if (error instanceof RedeemCouponError) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('[POST /api/coupons/redeem-free] Error:', error);
    return NextResponse.json(
      { ok: false, error: 'Could not redeem coupon right now. Please try again.' },
      { status: 500 }
    );
  }
}
